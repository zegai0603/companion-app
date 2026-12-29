import { useCallback, useEffect, useRef, useState } from "react";
import { deleteDoc, doc, serverTimestamp, setDoc } from "firebase/firestore";
import type { Messaging } from "firebase/messaging";
import { app, db } from "../firebaseConfig";
import { queueWrite } from "./localSaves";
import { readPreference, writePreference } from "./preferences";
import type { AppLanguage } from "./i18n";

/**
 * Due-soon task reminders delivered as web push through Firebase Cloud Messaging.
 * Each device that turns reminders on gets a `users/{uid}/pushDevices/{deviceId}`
 * document holding its FCM token, its due-soon window and the app language.
 * The 08:00 scheduled function in `functions/src/taskReminders.ts` reads them.
 */

/** Days ahead a task's due date may be and still count as due soon. 0 = today only. */
export const REMINDER_WINDOWS = [0, 1, 3, 7] as const;
export type ReminderWindow = (typeof REMINDER_WINDOWS)[number];
export const DEFAULT_REMINDER_WINDOW: ReminderWindow = 1;

export const isReminderWindow = (value: unknown): value is ReminderWindow =>
  REMINDER_WINDOWS.includes(value as ReminderWindow);

/**
 * checking: still probing the browser
 * needs-install: iPhone / iPad Safari tab; web push only works from the Home Screen app
 * unsupported: no web push in this browser
 * blocked: the person denied notification permission
 * off / on: ready
 */
export type ReminderStatus = "checking" | "needs-install" | "unsupported" | "blocked" | "off" | "on";

interface StoredReminderState {
  deviceId: string;
  enabled: boolean;
  windowDays: ReminderWindow;
}

const STORAGE_KEY = "task-reminders";
const SERVICE_WORKER_URL = "/firebase-messaging-sw.js";
const SERVICE_WORKER_SCOPE = "/firebase-cloud-messaging-push-scope";

const newDeviceId = (): string =>
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

const readStored = (): StoredReminderState => {
  const stored = readPreference<Partial<StoredReminderState>>(STORAGE_KEY, {});
  return {
    deviceId: typeof stored.deviceId === "string" && stored.deviceId ? stored.deviceId : newDeviceId(),
    enabled: stored.enabled === true,
    windowDays: isReminderWindow(stored.windowDays) ? stored.windowDays : DEFAULT_REMINDER_WINDOW,
  };
};

const isAppleMobile = (): boolean =>
  /iPad|iPhone|iPod/.test(navigator.userAgent) ||
  (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

const isStandalone = (): boolean =>
  window.matchMedia?.("(display-mode: standalone)").matches ||
  (navigator as Navigator & { standalone?: boolean }).standalone === true;

const describePlatform = (): string => {
  if (isAppleMobile()) return "ios";
  if (/Android/i.test(navigator.userAgent)) return "android";
  return "desktop";
};

const probeSupport = async (): Promise<"supported" | "needs-install" | "unsupported"> => {
  const hasWebPush =
    "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  if (!hasWebPush) return isAppleMobile() && !isStandalone() ? "needs-install" : "unsupported";
  try {
    const { isSupported } = await import("firebase/messaging");
    return (await isSupported()) ? "supported" : "unsupported";
  } catch {
    return "unsupported";
  }
};

let messagingInstance: Messaging | null = null;

const getDeviceToken = async (): Promise<string> => {
  const { getMessaging, getToken } = await import("firebase/messaging");
  const registration = await navigator.serviceWorker.register(SERVICE_WORKER_URL, {
    scope: SERVICE_WORKER_SCOPE,
  });
  messagingInstance = messagingInstance ?? getMessaging(app);
  const token = await getToken(messagingInstance, { serviceWorkerRegistration: registration });
  if (!token) throw new Error("No push token");
  return token;
};

export interface ForegroundReminder {
  title: string;
  body: string;
}

export interface TaskReminders {
  status: ReminderStatus;
  windowDays: ReminderWindow;
  busy: boolean;
  enable: () => Promise<boolean>;
  disable: () => Promise<void>;
  setWindowDays: (windowDays: ReminderWindow) => Promise<void>;
}

/**
 * Owns this device's reminder registration. Lives in the dashboard shell so the
 * token is refreshed on every visit and pushes that arrive while the app is open
 * reach `onForeground` (the browser does not show those itself).
 */
export const useTaskReminders = ({
  uid,
  isPreview,
  language,
  onForeground,
}: {
  uid: string | null;
  isPreview: boolean;
  language: AppLanguage;
  onForeground: (reminder: ForegroundReminder) => void;
}): TaskReminders => {
  const [stored, setStored] = useState<StoredReminderState>(readStored);
  const [support, setSupport] = useState<"checking" | "supported" | "needs-install" | "unsupported">(
    isPreview ? "supported" : "checking"
  );
  const [permission, setPermission] = useState<NotificationPermission>(() =>
    typeof Notification === "undefined" ? "default" : Notification.permission
  );
  const [busy, setBusy] = useState(false);
  const foregroundRef = useRef(onForeground);
  foregroundRef.current = onForeground;

  const persist = useCallback((next: StoredReminderState) => {
    setStored(next);
    writePreference(STORAGE_KEY, next);
  }, []);

  const deviceRef = useCallback(
    (deviceId: string) => (uid ? doc(db, "users", uid, "pushDevices", deviceId) : null),
    [uid]
  );

  const writeDevice = useCallback(
    (token: string, windowDays: ReminderWindow, deviceId: string) => {
      const ref = deviceRef(deviceId);
      if (!ref) return;
      queueWrite(setDoc(
        ref,
        {
          token,
          windowDays,
          language,
          origin: window.location.origin,
          platform: describePlatform(),
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      ));
    },
    [deviceRef, language]
  );

  useEffect(() => {
    if (isPreview) return;
    let cancelled = false;
    void probeSupport().then((result) => {
      if (!cancelled) setSupport(result);
    });
    return () => {
      cancelled = true;
    };
  }, [isPreview]);

  // Keep the token, window and language current on every visit, and drop the
  // registration if notification permission was taken away in settings.
  useEffect(() => {
    if (isPreview || support !== "supported" || !uid || !stored.enabled) return;
    if (Notification.permission !== "granted") {
      setPermission(Notification.permission);
      const ref = deviceRef(stored.deviceId);
      if (ref) void deleteDoc(ref).catch(() => undefined);
      persist({ ...stored, enabled: false });
      return;
    }
    let cancelled = false;
    let unsubscribe: (() => void) | undefined;
    void (async () => {
      try {
        // Listen before fetching the token: getToken can need the network, onMessage does not.
        const { getMessaging, onMessage } = await import("firebase/messaging");
        if (cancelled) return;
        messagingInstance = messagingInstance ?? getMessaging(app);
        unsubscribe = onMessage(messagingInstance, (payload) => {
          const title = payload.notification?.title;
          if (title) foregroundRef.current({ title, body: payload.notification?.body ?? "" });
        });
        const token = await getDeviceToken();
        if (!cancelled) writeDevice(token, stored.windowDays, stored.deviceId);
      } catch {
        // Offline or the push service is unreachable; the next visit retries.
      }
    })();
    return () => {
      cancelled = true;
      unsubscribe?.();
    };
  }, [deviceRef, isPreview, persist, stored, support, uid, writeDevice]);

  const enable = useCallback(async (): Promise<boolean> => {
    if (isPreview) {
      persist({ ...stored, enabled: true });
      return true;
    }
    // getToken needs the push service; fail fast instead of hanging offline.
    if (!uid || support !== "supported" || !navigator.onLine) return false;
    setBusy(true);
    try {
      const result = await Notification.requestPermission();
      setPermission(result);
      if (result !== "granted") return false;
      const token = await getDeviceToken();
      writeDevice(token, stored.windowDays, stored.deviceId);
      persist({ ...stored, enabled: true });
      return true;
    } catch {
      return false;
    } finally {
      setBusy(false);
    }
  }, [isPreview, persist, stored, support, uid, writeDevice]);

  const disable = useCallback(async () => {
    persist({ ...stored, enabled: false });
    if (isPreview) return;
    const ref = deviceRef(stored.deviceId);
    if (ref) queueWrite(deleteDoc(ref));
    if (messagingInstance) {
      const { deleteToken } = await import("firebase/messaging");
      // The server drops tokens that stop working, so a failed delete is harmless.
      await deleteToken(messagingInstance).catch(() => undefined);
    }
  }, [deviceRef, isPreview, persist, stored]);

  const setWindowDays = useCallback(
    async (windowDays: ReminderWindow) => {
      persist({ ...stored, windowDays });
    },
    [persist, stored]
  );

  let status: ReminderStatus;
  if (support !== "supported") status = support;
  else if (stored.enabled) status = "on";
  else if (permission === "denied") status = "blocked";
  else status = "off";

  return { status, windowDays: stored.windowDays, busy, enable, disable, setWindowDays };
};
