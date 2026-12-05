import { NextResponse } from "next/server";
import { getScanSession } from "@/lib/admin/scanner-store";
import { checkRateLimit, getClientIp, rateLimitResponse } from "@/lib/rate-limit";

export async function POST(request: Request) {
  const ip = getClientIp(request);
  const rl = checkRateLimit(`scanner-pair:${ip}`, { limit: 15, windowMs: 60_000 });
  if (!rl.allowed) return rateLimitResponse(rl.retryAfterSeconds);

  try {
    const { sessionId, pairKey } = await request.json();
    if (!sessionId || !pairKey) {
      return NextResponse.json(
        { error: "Missing sessionId or pairKey" },
        { status: 400 }
      );
    }

    const session = getScanSession(String(sessionId));
    if (!session) {
      return NextResponse.json(
        { error: "Scan session expired or not found. Please refresh the desktop QR code." },
        { status: 404 }
      );
    }

    if (session.pair_key !== pairKey) {
      return NextResponse.json({ error: "Invalid pairing key" }, { status: 403 });
    }

    session.paired = true;

    return NextResponse.json({
      ok: true,
      mode: session.mode,
    });
  } catch (error: any) {
    return NextResponse.json(
      { error: error?.message || "Failed to pair scanner" },
      { status: 500 }
    );
  }
}
