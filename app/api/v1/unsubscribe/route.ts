import crypto from "crypto";
import { NextResponse } from "next/server";
import { doc, getDoc, setDoc } from "firebase/firestore";
import { db } from "@/lib/firebase/config";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

function getUnsubSecret(): string {
  return (
    process.env.UNSUBSCRIBE_SECRET ||
    process.env.RESEND_API_KEY ||
    process.env.GMAIL_APP_PASSWORD ||
    process.env.SMTP_PASS ||
    "rnrfoods-unsub-key"
  );
}

function verifyToken(email: string, token: string): boolean {
  const expected = crypto
    .createHmac("sha256", getUnsubSecret())
    .update(email.trim().toLowerCase())
    .digest("hex")
    .slice(0, 24);
  return expected === token;
}

function renderHtml(title: string, message: string) {
  return `<!DOCTYPE html>
<html>
<head><meta charset="utf-8" /><meta name="viewport" content="width=device-width,initial-scale=1.0" /><title>${title}</title></head>
<body style="font-family:Arial,sans-serif;background:#f4f4f5;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;padding:20px;">
  <div style="background:#fff;border:1px solid #e5e5e5;border-radius:16px;padding:28px;max-width:440px;width:100%;text-align:center;">
    <h2 style="margin:0 0 10px;color:#111;">${title}</h2>
    <p style="margin:0;color:#555;font-size:14px;line-height:1.6;">${message}</p>
  </div>
</body>
</html>`;
}

export async function GET(request: Request) {
  const ip = getClientIp(request);
  const rl = checkRateLimit(`unsub:${ip}`, { limit: 20, windowMs: 60_000 });
  if (!rl.allowed) {
    return new NextResponse("Too many requests", { status: 429 });
  }

  try {
    const { searchParams } = new URL(request.url);
    const email = (searchParams.get("e") || "").trim().toLowerCase();
    const token = (searchParams.get("t") || "").trim();

    if (!email || !token || !verifyToken(email, token)) {
      return new NextResponse(
        renderHtml(
          "Invalid Unsubscribe Link",
          "This unsubscribe link is invalid or expired."
        ),
        { status: 400, headers: { "Content-Type": "text/html; charset=utf-8" } }
      );
    }

    const ref = doc(db, "site_settings", "email_unsubscribes_v1");
    const snap = await getDoc(ref);
    const existing: string[] =
      snap.exists() && Array.isArray(snap.data()?.emails)
        ? snap.data().emails
        : [];

    if (!existing.includes(email)) {
      await setDoc(
        ref,
        {
          emails: [...existing, email],
          updated_at: new Date().toISOString(),
        },
        { merge: true }
      );
    }

    return new NextResponse(
      renderHtml(
        "Unsubscribed",
        `<strong>${email.replace(/</g, "&lt;")}</strong> has been removed from RNRFoods promotional emails.`
      ),
      { status: 200, headers: { "Content-Type": "text/html; charset=utf-8" } }
    );
  } catch {
    return new NextResponse(
      renderHtml("Error", "Could not process your request right now."),
      { status: 500, headers: { "Content-Type": "text/html; charset=utf-8" } }
    );
  }
}
