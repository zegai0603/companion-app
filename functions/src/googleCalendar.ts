// One-way publishing of Sophos events to a "Sophos" calendar in the user's
// Google account. Sophos stays the place to add and edit: each sync writes
// the event's current Firestore state over the Google copy.
//
// The refresh token lives in googleCalendarLinks/{uid}, which the security
// rules hide from every client. The app reads only
// users/{uid}/integrations/googleCalendar.
import { createHash, randomBytes } from "node:crypto";
import { defineSecret } from "firebase-functions/params";
import { HttpsError, onCall, onRequest } from "firebase-functions/v2/https";
import { onDocumentWritten } from "firebase-functions/v2/firestore";
import { getFirestore, Timestamp } from "firebase-admin/firestore";
import * as logger from "firebase-functions/logger";
import {
  CalendarEvent,
  addDays,
  occurrenceDays,
  validateEvent,
  wallToDate,
} from "./shared/calendar";

const clientId = defineSecret("GOOGLE_CALENDAR_CLIENT_ID");
const clientSecret = defineSecret("GOOGLE_CALENDAR_CLIENT_SECRET");
const secrets = [clientId, clientSecret];
const REGION = "asia-southeast1";
const TIME_ZONE = "Asia/Kuala_Lumpur";
// Only calendars this app creates, and their events: nothing else is visible.
const SCOPE = "https://www.googleapis.com/auth/calendar.app.created";
const API = "https://www.googleapis.com/calendar/v3";
const STATE_MINUTES = 15;
const RETRY_MS = 24 * 60 * 60_000;
const ALL_DAY_REMINDER_MINUTES = 9 * 60;
const WEEKDAYS = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];

interface Link {
  refreshToken?: string;
  calendarId?: string;
  state?: string;
  stateExpiresAt?: Timestamp;
}

/** Errors worth retrying: Google's rate limits and outages. */
class TransientError extends Error {}
/** The user revoked access or deleted the calendar: stop until reconnected. */
class LinkBrokenError extends Error {}

const db = () => getFirestore();
const linkRef = (uid: string) => db().doc(`googleCalendarLinks/${uid}`);
const statusRef = (uid: string) =>
  db().doc(`users/${uid}/integrations/googleCalendar`);
const project = () => process.env.GCLOUD_PROJECT ?? "your-project-id";
const redirectUri = () =>
  `https://${REGION}-${project()}.cloudfunctions.net/googleCalendarCallback`;
const appUrl = () => `https://${project()}.web.app/dashboard?open=calendar`;

const setStatus = (uid: string, connected: boolean, error: string | null) =>
  statusRef(uid).set({ connected, error, updatedAt: Timestamp.now() });

// --- Mapping -----------------------------------------------------------------

/** Google ids allow only base32hex characters; hex is a subset of it. */
export const googleEventId = (eventId: string): string =>
  createHash("sha256").update(eventId).digest("hex").slice(0, 40);

const compact = (wall: string): string =>
  wall.replace(/[-:]/g, "") + (wall.length > 10 ? "00" : "");

const time = (event: CalendarEvent, wall: string) => event.allDay ?
  { date: wall } : { dateTime: `${wall}:00`, timeZone: TIME_ZONE };

function recurrence(event: CalendarEvent): string[] {
  const repeat = event.repeat;
  if (!repeat) return [];
  const startDay = event.start.slice(0, 10);
  const parts = [
    `FREQ=${repeat.frequency.toUpperCase()}`,
    `INTERVAL=${Math.max(1, Math.floor(repeat.interval) || 1)}`,
  ];
  if (repeat.frequency === "weekly" && repeat.weekdays.length) {
    parts.push(`BYDAY=${repeat.weekdays.map((day) => WEEKDAYS[day]).join(",")}`);
  }
  if ((repeat.frequency === "monthly" || repeat.frequency === "yearly") &&
    repeat.nth) {
    const weekday = WEEKDAYS[new Date(`${startDay}T00:00Z`).getUTCDay()];
    if (repeat.frequency === "yearly") {
      parts.push(`BYMONTH=${Number(startDay.slice(5, 7))}`);
    }
    parts.push(`BYDAY=${repeat.nth}${weekday}`);
  }
  if (repeat.until) {
    // Sophos's until is the last start day; Google wants UTC for timed rules.
    parts.push("UNTIL=" + (event.allDay ? compact(repeat.until) :
      wallToDate(`${repeat.until}T23:59`).toISOString()
        .replace(/[-:]/g, "").slice(0, 15) + "Z"));
  }
  // Google always shows the first start; Sophos does not when it breaks the rule.
  const firstDay = occurrenceDays({ ...event, exceptions: [] }, startDay)
    .next().value;
  const excluded = [...event.exceptions];
  if (firstDay !== startDay) excluded.push(startDay);
  const exdates = excluded.sort().map((day) => event.allDay ?
    `EXDATE;VALUE=DATE:${compact(day)}` :
    `EXDATE;TZID=${TIME_ZONE}:${compact(`${day}${event.start.slice(10)}`)}`);
  return [`RRULE:${parts.join(";")}`, ...exdates];
}

function reminders(event: CalendarEvent) {
  let minutes = event.reminderMinutes;
  // Sophos reminds about all-day events at 09:00; Google counts from midnight.
  if (minutes !== null && event.allDay) {
    minutes = minutes >= ALL_DAY_REMINDER_MINUTES ?
      minutes - ALL_DAY_REMINDER_MINUTES : null;
  }
  return {
    useDefault: false,
    overrides: minutes === null ? [] : [{ method: "popup", minutes }],
  };
}

export function toGoogleEvent(event: CalendarEvent): Record<string, unknown> {
  return {
    id: googleEventId(event.id),
    status: "confirmed",
    summary: event.title,
    description: event.note,
    location: event.location,
    start: time(event, event.start),
    // Sophos's all-day end is the last day; Google's is the day after.
    end: time(event, event.allDay ? addDays(event.end, 1) : event.end),
    recurrence: recurrence(event),
    reminders: reminders(event),
  };
}

// --- Google API ----------------------------------------------------------------

const tokenCache = new Map<string, { token: string; expiresAt: number }>();

async function tokenRequest(body: Record<string, string>) {
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: clientId.value(),
      client_secret: clientSecret.value(),
      ...body,
    }),
  });
  const data = await response.json().catch(() => ({})) as
    Record<string, string | number>;
  if (response.ok) return data;
  if (data.error === "invalid_grant") {
    throw new LinkBrokenError("Google access was revoked.");
  }
  throw new TransientError(`Token request failed: ${response.status}`);
}

async function accessToken(uid: string, refreshToken: string) {
  const cached = tokenCache.get(uid);
  if (cached && cached.expiresAt > Date.now() + 60_000) return cached.token;
  const data = await tokenRequest({
    grant_type: "refresh_token", refresh_token: refreshToken,
  });
  const token = String(data.access_token);
  tokenCache.set(uid, {
    token, expiresAt: Date.now() + Number(data.expires_in ?? 0) * 1000,
  });
  return token;
}

async function google(
  token: string, method: string, path: string, body?: unknown
): Promise<Response> {
  const response = await fetch(`${API}${path}`, {
    method,
    headers: {
      "Authorization": `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (response.status === 401) {
    throw new LinkBrokenError("Google access was revoked.");
  }
  if (response.status === 429 || response.status >= 500 ||
    (response.status === 403 &&
      /rateLimit/i.test(await response.clone().text()))) {
    throw new TransientError(`Google returned ${response.status}.`);
  }
  return response;
}

/** Makes the Google copy match the event's current Firestore state. */
async function syncEvent(
  uid: string, link: Link, eventId: string
): Promise<void> {
  if (!link.refreshToken || !link.calendarId) return;
  const token = await accessToken(uid, link.refreshToken);
  const calendar = `/calendars/${encodeURIComponent(link.calendarId)}/events`;
  const id = googleEventId(eventId);
  const snapshot = await db().doc(`users/${uid}/events/${eventId}`).get();
  const event = snapshot.exists ?
    { ...snapshot.data(), id: eventId } as CalendarEvent : null;

  if (!event || validateEvent(event)) {
    const response = await google(token, "DELETE", `${calendar}/${id}`);
    if (response.status === 404 && !(await calendarExists(token, link))) {
      throw new LinkBrokenError("The Sophos calendar was deleted in Google.");
    }
    // 404 and 410 mean the copy is already gone.
    if (!response.ok && response.status !== 404 && response.status !== 410) {
      throw new Error(`Google delete failed: ${response.status}`);
    }
    return;
  }

  const body = toGoogleEvent(event);
  // Updating also restores a copy that was deleted earlier.
  let response = await google(token, "PUT", `${calendar}/${id}`, body);
  if (response.status === 404) {
    if (!(await calendarExists(token, link))) {
      throw new LinkBrokenError("The Sophos calendar was deleted in Google.");
    }
    response = await google(token, "POST", calendar, body);
  }
  if (!response.ok) {
    // Logged without the body, which holds the user's event text.
    throw new Error(`Google save failed: ${response.status}`);
  }
}

async function calendarExists(token: string, link: Link): Promise<boolean> {
  const response = await google(token, "GET",
    `/calendars/${encodeURIComponent(link.calendarId ?? "")}`);
  return response.ok;
}

async function breakLink(uid: string, error: unknown): Promise<void> {
  logger.warn("Google Calendar link stopped.", {
    uid, reason: (error as Error).message,
  });
  await linkRef(uid).delete();
  tokenCache.delete(uid);
  await setStatus(uid, false,
    "Google Calendar was disconnected. Connect it again to keep publishing.");
}

async function runSync(uid: string, work: () => Promise<void>) {
  try {
    await work();
  } catch (error) {
    if (error instanceof LinkBrokenError) return breakLink(uid, error);
    // Thrown so that Cloud Functions retries the write later.
    throw error;
  }
}

// --- Functions -------------------------------------------------------------------

/** Starts the Google sign-in that grants access to the Sophos calendar. */
export const googleCalendarConnect = onCall(
  { region: REGION, secrets },
  async (request): Promise<{ url: string }> => {
    if (!request.auth) {
      throw new HttpsError("unauthenticated", "Sign in first.");
    }
    const state = randomBytes(24).toString("hex");
    await linkRef(request.auth.uid).set({
      state,
      stateExpiresAt: Timestamp.fromMillis(Date.now() + STATE_MINUTES * 60_000),
    }, { merge: true });
    const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
    url.search = new URLSearchParams({
      client_id: clientId.value(),
      redirect_uri: redirectUri(),
      response_type: "code",
      scope: SCOPE,
      access_type: "offline",
      // Asked every time so Google always returns a refresh token.
      prompt: "consent",
      state,
    }).toString();
    return { url: url.toString() };
  });

/** Google sends the user here after sign-in. */
export const googleCalendarCallback = onRequest(
  { region: REGION, secrets },
  async (request, response) => {
    const state = String(request.query.state ?? "");
    const code = String(request.query.code ?? "");
    const back = () => response.redirect(303, appUrl());
    if (!/^[0-9a-f]{48}$/.test(state)) {
      response.status(400).send("Invalid request.");
      return;
    }
    const match = await db().collection("googleCalendarLinks")
      .where("state", "==", state).limit(1).get();
    const doc = match.docs[0];
    const link = doc?.data() as Link | undefined;
    if (!doc || !link?.stateExpiresAt ||
      link.stateExpiresAt.toMillis() < Date.now()) {
      response.status(400).send("This sign-in link expired. Try again.");
      return;
    }
    const uid = doc.id;
    if (!code) {
      // The user cancelled on Google's screen; keep any earlier link as is.
      await doc.ref.update({ state: null, stateExpiresAt: null });
      return back();
    }
    try {
      const tokens = await tokenRequest({
        grant_type: "authorization_code", code, redirect_uri: redirectUri(),
      });
      const refreshToken = String(tokens.refresh_token ?? "");
      if (!refreshToken) throw new Error("Google returned no refresh token.");
      const token = String(tokens.access_token);
      tokenCache.set(uid, {
        token,
        expiresAt: Date.now() + Number(tokens.expires_in ?? 0) * 1000,
      });
      let calendarId = link.calendarId;
      if (!calendarId || !(await calendarExists(token, { calendarId }))) {
        const created = await google(token, "POST", "/calendars", {
          summary: "Sophos", timeZone: TIME_ZONE,
        });
        if (!created.ok) {
          throw new Error(`Calendar create failed: ${created.status}`);
        }
        calendarId = String((await created.json()).id);
      }
      // A new calendarId starts the full publish in publishAllOnConnect.
      await doc.ref.set({
        refreshToken, calendarId, state: null, stateExpiresAt: null,
        connectedAt: Timestamp.now(),
      });
      await setStatus(uid, true, null);
    } catch (error) {
      logger.error("Google Calendar connect failed.", {
        uid, reason: (error as Error).message,
      });
      await doc.ref.update({ state: null, stateExpiresAt: null });
      await setStatus(uid, false,
        "Google Calendar could not be connected. Try again.");
    }
    back();
  });

/** Publishes every existing event once a calendar is linked. */
export const publishAllOnConnect = onDocumentWritten({
  document: "googleCalendarLinks/{uid}",
  region: REGION,
  secrets,
  timeoutSeconds: 540,
  retry: true,
}, async (event) => {
  if (Date.now() - Date.parse(event.time) > RETRY_MS) return;
  const before = event.data?.before.data() as Link | undefined;
  const after = event.data?.after.data() as Link | undefined;
  if (!after?.calendarId || !after.refreshToken ||
    before?.refreshToken === after.refreshToken) return;
  const uid = event.params.uid;
  // A retry may come after the user disconnected or connected again.
  const link = (await linkRef(uid).get()).data() as Link | undefined;
  if (link?.refreshToken !== after.refreshToken) return;
  const events = await db().collection(`users/${uid}/events`).select().get();
  await runSync(uid, async () => {
    let failure: unknown;
    for (const item of events.docs) {
      try {
        await syncEvent(uid, link, item.id);
      } catch (error) {
        if (error instanceof LinkBrokenError ||
          error instanceof TransientError) throw error;
        // One event Google refuses must not hold back the rest.
        failure = error;
      }
    }
    if (failure) throw failure;
  });
});

/** Copies each event change to Google. */
export const publishEventToGoogle = onDocumentWritten({
  document: "users/{uid}/events/{eventId}",
  region: REGION,
  secrets,
  retry: true,
}, async (event) => {
  const uid = event.params.uid;
  // Retries stop after a day; a later edit publishes the event again anyway.
  if (Date.now() - Date.parse(event.time) > RETRY_MS) return;
  const linkDoc = await linkRef(uid).get();
  const link = linkDoc.data() as Link | undefined;
  if (!link?.refreshToken) return;
  const before = event.data?.before.data() as CalendarEvent | undefined;
  const after = event.data?.after.data() as CalendarEvent | undefined;
  const id = event.params.eventId;
  // Reminder bookkeeping rewrites events without changing what Google shows.
  if (before && after &&
    JSON.stringify(toGoogleEvent({ ...before, id })) ===
    JSON.stringify(toGoogleEvent({ ...after, id }))) return;
  await runSync(uid, () => syncEvent(uid, link, id));
});

/** Stops publishing and removes the Sophos calendar from Google. */
export const googleCalendarDisconnect = onCall(
  { region: REGION, secrets },
  async (request): Promise<void> => {
    if (!request.auth) {
      throw new HttpsError("unauthenticated", "Sign in first.");
    }
    const uid = request.auth.uid;
    const link = (await linkRef(uid).get()).data() as Link | undefined;
    if (link?.refreshToken) {
      try {
        const token = await accessToken(uid, link.refreshToken);
        if (link.calendarId) {
          await google(token, "DELETE",
            `/calendars/${encodeURIComponent(link.calendarId)}`);
        }
        await fetch("https://oauth2.googleapis.com/revoke", {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({ token: link.refreshToken }),
        });
      } catch (error) {
        // Disconnecting must still work when Google access is already gone.
        logger.warn("Google cleanup failed.", {
          uid, reason: (error as Error).message,
        });
      }
    }
    await linkRef(uid).delete();
    tokenCache.delete(uid);
    await setStatus(uid, false, null);
  });
