// Publishing Sophos events to Google Calendar (functions/src/googleCalendar.ts).
import { useEffect, useState } from "react";
import { doc, onSnapshot } from "firebase/firestore";
import { getFunctions, httpsCallable } from "firebase/functions";
import { auth, db } from "../firebaseConfig";

export interface GoogleCalendarStatus {
  connected: boolean;
  error: string | null;
}

const callable = <Out>(name: string) =>
  httpsCallable<void, Out>(getFunctions(auth.app, "asia-southeast1"), name);

/** Live status; null until it loads or when signed out. */
export function useGoogleCalendarStatus(): GoogleCalendarStatus | null {
  const [status, setStatus] = useState<GoogleCalendarStatus | null>(null);
  const userId = auth.currentUser?.uid;
  useEffect(() => {
    if (!userId) return;
    return onSnapshot(doc(db, "users", userId, "integrations", "googleCalendar"),
      (snapshot) => setStatus({ connected: false, error: null, ...snapshot.data() } as GoogleCalendarStatus),
      () => setStatus(null));
  }, [userId]);
  return status;
}

/** Sends the browser to Google's consent screen; Google returns to the Calendar. */
export async function connectGoogleCalendar(): Promise<void> {
  const { data } = await callable<{ url: string }>("googleCalendarConnect")();
  window.location.assign(data.url);
}

export async function disconnectGoogleCalendar(): Promise<void> {
  await callable<void>("googleCalendarDisconnect")();
}
