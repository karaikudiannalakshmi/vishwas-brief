import { NextRequest } from "next/server";

// A lightweight shared-passcode gate instead of real accounts - there's no
// database here to hold user records, so this is the whole access-control
// story: everyone in the circle knows one passcode, set as ACCESS_CODE in
// the server environment. Every API route checks it server-side (not just
// the page UI), so the passcode is what's actually protecting your Indian
// Kanoon / Anthropic API budget from a leaked link.
export function isAuthorized(req: NextRequest): boolean {
  const required = process.env.ACCESS_CODE;
  if (!required) {
    // No passcode configured - fail closed rather than silently open.
    return false;
  }
  const provided = req.headers.get("x-access-code");
  return provided === required;
}
