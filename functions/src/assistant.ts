import { defineSecret } from "firebase-functions/params";
import { HttpsError, onCall } from "firebase-functions/v2/https";
import * as logger from "firebase-functions/logger";
import {
  ASSISTANT_SCHEMA,
  AssistantReply,
  assistantInstructions,
  sanitizeAssistantReply,
} from "./shared/assistant";
import { wallTime } from "./shared/calendar";
import { ownerId } from "./telegram";

// The key must come from a Google Cloud project without billing: that is what
// keeps usage on Gemini's free tier, since this Firebase project is on Blaze.
const geminiKey = defineSecret("GEMINI_API_KEY");
const DEFAULT_MODEL = "gemini-3.5-flash-lite";
const MAX_AUDIO_CHARS = 3_000_000;
const MAX_TEXT_CHARS = 2000;
const AUDIO_TYPES: Record<string, string> = {
  "audio/webm": "audio/webm",
  "audio/ogg": "audio/ogg",
  // Safari records AAC in an MP4 container, which Gemini lists as M4A.
  "audio/mp4": "audio/m4a",
};

interface GeminiResponse {
  candidates?: Array<{
    content?: { parts?: Array<{ text?: string; thought?: boolean }> };
  }>;
}

function inputPart(data: unknown): Record<string, unknown> {
  const { audio, mimeType, text } =
    (data ?? {}) as Record<string, unknown>;
  if (typeof text === "string" && text.trim() &&
    text.length <= MAX_TEXT_CHARS) {
    return { text: text.trim() };
  }
  if (typeof audio === "string" && audio && audio.length <= MAX_AUDIO_CHARS &&
    /^[A-Za-z0-9+/]+={0,2}$/.test(audio) &&
    typeof mimeType === "string" && mimeType in AUDIO_TYPES) {
    return { inlineData: { mimeType: AUDIO_TYPES[mimeType], data: audio } };
  }
  throw new HttpsError("invalid-argument", "Send a short recording or text.");
}

export const assistant = onCall({
  region: "asia-southeast1",
  secrets: [geminiKey, ownerId],
  minInstances: 0,
  maxInstances: 1,
  timeoutSeconds: 60,
  memory: "256MiB",
}, async (request): Promise<AssistantReply> => {
  if (!request.auth) {
    throw new HttpsError("unauthenticated", "Sign in to use the assistant.");
  }
  // Sign-up is open, so only the owner may spend the free Gemini quota.
  if (!ownerId.value() || request.auth.uid !== ownerId.value()) {
    throw new HttpsError("permission-denied", "Not available to this account.");
  }
  // Sent when the sheet opens, so the cold start overlaps with speaking.
  if ((request.data as { ping?: unknown } | null)?.ping === true) {
    return { transcript: "", actions: [], unsupported: [] };
  }
  const part = inputPart(request.data);
  const now = wallTime(Date.now());
  const model = process.env.GEMINI_MODEL || DEFAULT_MODEL;

  let response: Response;
  try {
    response = await fetch(
      "https://generativelanguage.googleapis.com/v1beta/models/" +
      `${encodeURIComponent(model)}:generateContent`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": geminiKey.value(),
        },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: assistantInstructions(now) }] },
          contents: [{ role: "user", parts: [part] }],
          generationConfig: {
            temperature: 0,
            maxOutputTokens: 8192,
            responseMimeType: "application/json",
            responseJsonSchema: ASSISTANT_SCHEMA,
          },
        }),
        signal: AbortSignal.timeout(45_000),
      });
  } catch {
    throw new HttpsError("unavailable", "The assistant could not be reached.");
  }
  if (!response.ok) {
    // Log the status only: the request holds the user's words.
    logger.error("Gemini request failed.", { status: response.status, model });
    throw response.status === 429 ?
      new HttpsError("resource-exhausted", "The free limit was reached.") :
      new HttpsError("unavailable", "The assistant could not be reached.");
  }
  try {
    const body = await response.json() as GeminiResponse;
    const output = (body.candidates?.[0]?.content?.parts ?? [])
      .filter((item) => !item.thought).map((item) => item.text ?? "").join("");
    return sanitizeAssistantReply(JSON.parse(output), now.slice(0, 10));
  } catch {
    logger.error("Gemini returned an unreadable reply.", { model });
    throw new HttpsError("unavailable", "The assistant could not be reached.");
  }
});
