import { NextResponse } from "next/server";
import { fetchSiteSettings } from "@/lib/firebase/storefront";
import { cachedFetch } from "@/lib/cache";
import { checkRateLimit, getClientIp, rateLimitResponse } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const ip = getClientIp(request);
  const rl = checkRateLimit(`pub:settings:${ip}`, { limit: 60, windowMs: 60_000 });
  if (!rl.allowed) return rateLimitResponse(rl.retryAfterSeconds);

  const settings = await cachedFetch("v1:site-settings", 30_000, fetchSiteSettings);
  return NextResponse.json(
    {
      free_delivery_threshold: settings.free_delivery_threshold ?? 1000,
      delivery_charge: settings.delivery_charge ?? 60,
    },
    {
      headers: {
        "Cache-Control": "public, s-maxage=30, stale-while-revalidate=60",
      },
    }
  );
}
