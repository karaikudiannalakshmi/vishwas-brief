import { NextRequest, NextResponse } from "next/server";
import { checkCredentials, parseAuthorizedUsers } from "@/lib/accessCode";

// Checks an email + passcode the user typed against the server-side
// AUTHORIZED_USERS list. After this succeeds, the client stores both (in
// sessionStorage) and sends them as headers on every later API call, where
// each route checks them again independently (see lib/accessCode.ts).
export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  const email = body?.email || "";
  const passcode = body?.passcode || "";

  if (parseAuthorizedUsers().length === 0) {
    return NextResponse.json(
      { ok: false, error: "AUTHORIZED_USERS is not configured on the server." },
      { status: 500 }
    );
  }

  const user = checkCredentials(email, passcode);
  if (!user) {
    return NextResponse.json({ ok: false, error: "Email or passcode not recognised." });
  }
  return NextResponse.json({ ok: true, name: user.name || null });
}
