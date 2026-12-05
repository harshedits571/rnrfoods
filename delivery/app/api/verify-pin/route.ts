import { NextResponse } from "next/server";
import { doc, getDoc } from "firebase/firestore";
import { db } from "@/lib/firebase/config";
import { DEFAULT_DELIVERY_CONFIG } from "@/lib/firebase/db";

const attempts = new Map<string, { count: number; resetAt: number }>();

function checkPinRateLimit(ip: string): boolean {
  const now = Date.now();
  const entry = attempts.get(ip);
  if (!entry || entry.resetAt <= now) {
    attempts.set(ip, { count: 1, resetAt: now + 60_000 });
    return true;
  }
  if (entry.count >= 10) return false;
  entry.count += 1;
  return true;
}

export async function POST(request: Request) {
  const ip =
    request.headers.get("cf-connecting-ip")?.trim() ||
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    "unknown";

  if (!checkPinRateLimit(ip)) {
    return NextResponse.json(
      { error: "Too many PIN attempts. Please wait a minute." },
      { status: 429 }
    );
  }

  try {
    const { pin } = await request.json();
    const snap = await getDoc(doc(db, "site_settings", "delivery_config_v1"));
    const data = snap.exists() ? snap.data() : {};
    const expectedPin = String(
      data?.access_pin || DEFAULT_DELIVERY_CONFIG.access_pin
    ).trim();

    if (String(pin || "").trim() !== expectedPin) {
      return NextResponse.json(
        { error: "Invalid delivery PIN" },
        { status: 401 }
      );
    }

    return NextResponse.json({
      ok: true,
      city: data?.city || DEFAULT_DELIVERY_CONFIG.city,
      pincodes: Array.isArray(data?.pincodes)
        ? data.pincodes
        : DEFAULT_DELIVERY_CONFIG.pincodes,
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Verification failed" },
      { status: 500 }
    );
  }
}
