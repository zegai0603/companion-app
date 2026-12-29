import type { Translate } from "@/lib/i18n";

const errorCode = (error: unknown): string =>
  typeof error === "object" && error !== null && "code" in error
    ? String((error as { code?: unknown }).code)
    : "";

/** Plain-language messages for Firebase Authentication error codes. */
export const getAuthErrorMessage = (error: unknown, t: Translate): string => {
  switch (errorCode(error)) {
    case "auth/invalid-credential":
    case "auth/invalid-login-credentials":
    case "auth/user-not-found":
    case "auth/wrong-password":
      return t("Email or password is incorrect.");
    case "auth/too-many-requests":
      return t("Too many attempts. Wait a few minutes, then try again.");
    case "auth/network-request-failed":
      return t("Could not connect. Check your connection and try again.");
    case "auth/email-already-in-use":
      return t("An account with this email already exists. Sign in instead.");
    case "auth/weak-password":
      return t("Use a password with at least 6 characters.");
    case "auth/invalid-email":
    case "auth/missing-email":
      return t("Enter a valid email address.");
    case "auth/missing-password":
      return t("Enter your password.");
    case "auth/user-disabled":
      return t("This account has been turned off.");
    default:
      return t("Something went wrong. Try again.");
  }
};

export const isUnknownUserError = (error: unknown): boolean => errorCode(error) === "auth/user-not-found";
