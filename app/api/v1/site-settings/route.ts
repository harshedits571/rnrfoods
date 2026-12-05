import { NextResponse } from "next/server";
import { fetchSiteSettings } from "@/lib/firebase/storefront";
import { cachedFetch } from "@/lib/cache";
import { checkRateLimit, getClientIp, rateLimitResponse } from "@/lib/rate-limit";
import { isSelfHostedYoupiReady } from "@/lib/youpi-gateway";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const ip = getClientIp(request);
  const rl = checkRateLimit(`pub:settings:${ip}`, { limit: 60, windowMs: 60_000 });
  if (!rl.allowed) return rateLimitResponse(rl.retryAfterSeconds);

  const [settings, upiReady] = await Promise.all([
    cachedFetch("v1:site-settings", 30_000, fetchSiteSettings),
    isSelfHostedYoupiReady().catch(() => false),
  ]);

  return NextResponse.json(
    {
      free_delivery_threshold: settings.free_delivery_threshold ?? 1000,
      delivery_charge: settings.delivery_charge ?? 60,
      upi_enabled: upiReady,
    },
    {
      headers: {
        "Cache-Control": "no-store",
      },
    }
  );
}
