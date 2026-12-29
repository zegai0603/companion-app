import { defineSecret } from "firebase-functions/params";
import * as logger from "firebase-functions/logger";

const botToken = defineSecret("TELEGRAM_BOT_TOKEN");
const chatId = defineSecret("TELEGRAM_DAILY_TODO_CHAT_ID");
/** Firebase Auth UID of the one account Telegram and the assistant serve. */
export const ownerId = defineSecret("TELEGRAM_DAILY_TODO_USER_ID");
export const telegramSecrets = [botToken, chatId, ownerId];

export function telegramText(value: string, limit: number): string {
  // Truncate before escaping so neither HTML entities nor emoji get split.
  const clipped = value.length > limit ?
    value.slice(0, limit - 1).replace(/[\uD800-\uDBFF]$/, "") + "…" : value;
  return clipped.replace(/&/g, "&amp;").replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function isTelegramConfigured(): boolean {
  if (botToken.value() && /^-?\d+$/.test(chatId.value())) return true;
  logger.error("Telegram configuration is missing or invalid.");
  return false;
}

/** Makes one attempt. Callers must not retry: a timeout may have delivered. */
export async function sendTelegramMessage(text: string): Promise<boolean> {
  if (!isTelegramConfigured()) return false;
  try {
    const response = await fetch(
      `https://api.telegram.org/bot${botToken.value()}/sendMessage`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chat_id: chatId.value(), text, parse_mode: "HTML",
          link_preview_options: { is_disabled: true },
        }),
        signal: AbortSignal.timeout(20000),
      }
    );
    const body = await response.json() as { ok?: boolean };
    return response.ok && body.ok === true;
  } catch {
    // Never log the exception: fetch errors can contain the secret-bearing URL.
    return false;
  }
}
