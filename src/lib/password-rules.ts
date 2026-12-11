/** Same rule as the mobile sign-up form and the backend's change-password
 *  (NIST SP 800-63B-4): 12 to 72 characters, no composition rules, and not
 *  the account's email. The backend also rejects passwords found in known
 *  data breaches. */
export function passwordProblem(password: string, email?: string | null): string | null {
  // Count characters, not UTF-16 units, so an emoji counts once.
  const length = Array.from(password).length;
  if (length < 12) return "Use at least 12 characters.";
  if (length > 72) return "Use 72 characters or fewer.";
  if (email && password.toLowerCase() === email.trim().toLowerCase()) {
    return "Don't use your email as your password.";
  }
  return null;
}
