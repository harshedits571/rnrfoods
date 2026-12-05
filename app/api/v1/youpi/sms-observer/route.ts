import { NextResponse } from "next/server";
import { checkRateLimit, getClientIp, rateLimitResponse } from "@/lib/rate-limit";
import {
  getYoupiGatewayConfig,
  recordManualOrSmsAlert,
} from "@/lib/youpi-gateway";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const ip = getClientIp(request);
  const rl = checkRateLimit(`youpi-sms:${ip}`, { limit: 60, windowMs: 60_000 });
  if (!rl.allowed) return rateLimitResponse(rl.retryAfterSeconds);

  try {
    const cfg = await getYoupiGatewayConfig();
    if (!cfg.sms_observer_enabled) {
      return NextResponse.json(
        { error: "SMS Observer is disabled in Admin." },
        { status: 403 }
      );
    }

    const secret =
      request.headers.get("x-observer-secret") ||
      request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ||
      "";
    if (!cfg.observer_secret || secret !== cfg.observer_secret) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json();
    const rawText = String(body?.text || body?.body || body?.message || "").trim();
    const sender = String(body?.sender || "").trim();

    if (!rawText) {
      return NextResponse.json({ error: "Missing SMS text" }, { status: 400 });
    }

    const res = await recordManualOrSmsAlert({
      source: "sms",
      rawText,
      sender,
    });

    return NextResponse.json({ ok: true, ...res });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Failed to process SMS alert" },
      { status: 500 }
    );
  }
}
