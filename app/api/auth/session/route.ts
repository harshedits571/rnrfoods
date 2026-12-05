import { NextResponse } from "next/server";
import {
  ADMIN_COOKIE_NAME,
  isEmailAuthorizedAdmin,
  verifyFirebaseIdToken,
} from "@/lib/admin/auth/admin-guard";
import { checkRateLimit, getClientIp } from "@/lib/admin/rate-limit";

export async function POST(request: Request) {
  const ip = getClientIp(request);
  const rl = checkRateLimit(`admin-login:${ip}`, {
    limit: 15,
    windowMs: 60_000,
  });
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many login attempts. Please wait a minute." },
      { status: 429 }
    );
  }

  try {
    const { token } = await request.json();
    if (!token || typeof token !== "string") {
      return NextResponse.json({ error: "Missing token" }, { status: 400 });
    }

    const verified = await verifyFirebaseIdToken(token);
    if (!verified) {
      return NextResponse.json(
        { error: "Invalid authentication token" },
        { status: 401 }
      );
    }

    if (!isEmailAuthorizedAdmin(verified.email)) {
      return NextResponse.json(
        {
          error:
            "Access denied. This account is not authorized for admin access.",
        },
        { status: 403 }
      );
    }

    const res = NextResponse.json({ ok: true, email: verified.email });
    res.cookies.set(ADMIN_COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60,
      secure: process.env.NODE_ENV === "production",
    });
    return res;
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }
}

export async function DELETE() {
  const res = NextResponse.json({ ok: true });
  res.cookies.set(ADMIN_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 0,
    secure: process.env.NODE_ENV === "production",
  });
  return res;
}
