// Turns any error from the API (or the network) into a sentence an admin can
// act on. apiFetch attaches the HTTP status; status 0 means the request never
// reached the server.

/** Fired by apiFetch on a 401 so AuthContext can sign out and say why. */
export const SESSION_EXPIRED_EVENT = "seatpass:session-expired";

export const NETWORK_ERROR_MESSAGE =
  "Can't reach SeatPass. Check your internet connection and try again.";

type ApiError = Error & { status?: number };

function statusOf(err: unknown): number | undefined {
  return typeof err === "object" && err !== null && "status" in err
    ? (err as ApiError).status
    : undefined;
}

/** Whether the server's own message is worth showing as is (it explains a
 *  validation or business rule rather than a generic HTTP reason). */
function hasUsefulMessage(err: unknown): err is Error {
  if (!(err instanceof Error) || !err.message) return false;
  const generic = ["Bad Request", "Unprocessable Entity", "Conflict", "Not Found", "Failed to fetch"];
  return !generic.includes(err.message);
}

/**
 * A friendly message for a failed request.
 *
 * `action` says what failed, e.g. "Couldn't save the bus"; the reason follows.
 */
export function friendlyError(err: unknown, action: string): string {
  const status = statusOf(err);
  if (status === 0 || (err instanceof TypeError && /fetch|network/i.test(err.message))) {
    return `${action}. ${NETWORK_ERROR_MESSAGE}`;
  }
  switch (status) {
    case 401:
      return "Your session has expired. Please sign in again.";
    case 403:
      return `${action}. Your account doesn't have permission to do this.`;
    case 404:
      return `${action}. It may have been deleted. Refresh the page and try again.`;
    case 429:
      return `${action}. Too many requests; wait a moment and try again.`;
  }
  if (status !== undefined && status >= 500) {
    return `${action}. Something went wrong on our side; please try again in a moment.`;
  }
  if (hasUsefulMessage(err)) {
    return `${action}: ${err.message}`;
  }
  return `${action}. Please try again.`;
}

/** What to tell someone whose sign-in failed. Supabase reports the reason as
 *  an error `code` (and `status`); a failed request has status 0 or no
 *  response at all. Wrong email and wrong password are deliberately the same
 *  message, so the form doesn't reveal which emails have accounts. */
export function signInErrorMessage(err: unknown): string {
  const e = (typeof err === "object" && err !== null ? err : {}) as {
    code?: string;
    status?: number;
    name?: string;
    message?: string;
  };
  if (e.name === "AuthRetryableFetchError" || e.status === 0 || err instanceof TypeError) {
    return NETWORK_ERROR_MESSAGE;
  }
  switch (e.code) {
    case "invalid_credentials":
      return "Incorrect email or password. Check both and try again.";
    case "email_not_confirmed":
      return "This email address hasn't been confirmed yet. Open the confirmation email from SeatPass first.";
    case "user_banned":
      return "This account has been suspended. Contact a SeatPass admin.";
    case "over_request_rate_limit":
    case "over_email_send_rate_limit":
      return "Too many sign-in attempts. Wait a few minutes and try again.";
  }
  if (e.status === 429) return "Too many sign-in attempts. Wait a few minutes and try again.";
  if (e.status !== undefined && e.status >= 500) {
    return "Sign-in is unavailable right now. Please try again in a moment.";
  }
  return "Incorrect email or password. Check both and try again.";
}

export const MFA_WRONG_CODE_MESSAGE =
  "That code didn't work. Check the time on your phone is set automatically, then try the newest code.";

/** What to tell someone whose authenticator-app (TOTP) step failed. Supabase
 *  reports a wrong or stale code as `mfa_verification_failed` (or an expired
 *  challenge), and too many tries as a 429 / rate-limit code. */
export function mfaErrorMessage(err: unknown): string {
  const e = (typeof err === "object" && err !== null ? err : {}) as {
    code?: string;
    status?: number;
    name?: string;
    message?: string;
  };
  if (e.name === "AuthRetryableFetchError" || e.status === 0 || err instanceof TypeError) {
    return NETWORK_ERROR_MESSAGE;
  }
  if (
    e.status === 429 ||
    e.code === "over_request_rate_limit" ||
    (typeof e.code === "string" && /^mfa_.*rate_limit/.test(e.code))
  ) {
    return "Too many attempts. Wait a minute, then try the newest code from your app.";
  }
  if (
    e.code === "mfa_verification_failed" ||
    e.code === "mfa_challenge_expired" ||
    /invalid totp/i.test(e.message ?? "")
  ) {
    return MFA_WRONG_CODE_MESSAGE;
  }
  return e.message || "Two-factor sign-in didn't work. Please try again.";
}
