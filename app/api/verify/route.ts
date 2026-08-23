import { NextRequest, NextResponse } from "next/server";

// Checks a passcode the user typed against the server-side ACCESS_CODE.
// This is the "log in" step - after this succeeds, the client stores the
// code (in sessionStorage) and sends it as a header on every later API
// call, where each route checks it again independently (see lib/accessCode.ts).
export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  const provided = body?.code;
  const required = process.env.ACCESS_CODE;

  if (!required) {
    return NextResponse.json(
      { ok: false, error: "ACCESS_CODE is not configured on the server." },
      { status: 500 }
    );
  }
  return NextResponse.json({ ok: provided === required });
}
