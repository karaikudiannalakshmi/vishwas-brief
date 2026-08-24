import { NextRequest } from "next/server";

// Per-user access control without a database: a list of "email:passcode"
// pairs (optionally ":Display Name") lives in one server env var,
// AUTHORIZED_USERS. Format, comma-separated:
//   ramesh@example.com:blue-tiger-42:Ramesh
//   priya@example.com:violet-otter-19:Priya
// Add or remove a line and redeploy to add/revoke one person, without
// touching anyone else's credentials.

export type AuthorizedUser = { email: string; passcode: string; name?: string };

export function parseAuthorizedUsers(): AuthorizedUser[] {
  const raw = process.env.AUTHORIZED_USERS || "";
  return raw
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean)
    .map((entry) => {
      const [email, passcode, name] = entry.split(":").map((s) => s?.trim());
      return { email: (email || "").toLowerCase(), passcode: passcode || "", name };
    })
    .filter((u) => u.email && u.passcode);
}

export function checkCredentials(email: string, passcode: string): AuthorizedUser | null {
  const users = parseAuthorizedUsers();
  const match = users.find(
    (u) => u.email === email.trim().toLowerCase() && u.passcode === passcode
  );
  return match || null;
}

// Every API route calls this - it's what's actually protecting your Indian
// Kanoon / Anthropic API budget from a leaked link, not just the page UI.
export function isAuthorized(req: NextRequest): boolean {
  const email = req.headers.get("x-user-email") || "";
  const passcode = req.headers.get("x-access-code") || "";
  if (!email || !passcode) return false;
  return checkCredentials(email, passcode) !== null;
}
