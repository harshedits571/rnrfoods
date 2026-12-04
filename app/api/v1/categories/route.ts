import { NextResponse } from "next/server";
import { fetchAllCategories } from "@/lib/firebase/storefront";
import { cachedFetch } from "@/lib/cache";
import { checkRateLimit, getClientIp, rateLimitResponse } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const ip = getClientIp(request);
  const rl = checkRateLimit(`pub:categories:${ip}`, { limit: 60, windowMs: 60_000 });
  if (!rl.allowed) return rateLimitResponse(rl.retryAfterSeconds);

  try {
    const categories = await cachedFetch("v1:categories", 30_000, fetchAllCategories);
    return NextResponse.json(categories, {
      headers: {
        "Cache-Control": "public, s-maxage=30, stale-while-revalidate=60",
      },
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err.message || "Failed to fetch categories" },
      { status: 500 }
    );
  }
}
