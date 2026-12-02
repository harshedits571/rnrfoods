import { NextResponse } from "next/server";
import { restListCollection } from "@/lib/firebase/firestore-rest";
import { cachedFetch } from "@/lib/cache";
import { checkRateLimit, getClientIp, rateLimitResponse } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const ip = getClientIp(request);
  const rl = checkRateLimit(`pub:coupons:${ip}`, { limit: 60, windowMs: 60_000 });
  if (!rl.allowed) return rateLimitResponse(rl.retryAfterSeconds);

  try {
    const coupons = await cachedFetch("v1:coupons", 30_000, async () => {
      const docs = await restListCollection("coupons", 100);
      const now = Date.now();
      return docs
        .filter((c) => c.is_active === true)
        .filter((c) => {
          if (!c.expires_at) return true;
          const exp = new Date(c.expires_at);
          exp.setHours(23, 59, 59, 999);
          return exp.getTime() >= now;
        })
        .map((c) => ({
          id: c.id,
          code: c.code,
          discount_type: c.discount_type,
          discount_value: Number(c.discount_value) || 0,
          min_order_amount: Number(c.min_order_amount) || 0,
          description: c.description || "",
          expires_at: c.expires_at || null,
        }))
        .sort((a, b) => a.min_order_amount - b.min_order_amount);
    });

    return NextResponse.json(coupons, {
      headers: {
        "Cache-Control": "public, s-maxage=30, stale-while-revalidate=60",
      },
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Failed to load coupons" },
      { status: 500 }
    );
  }
}
