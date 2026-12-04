import { NextResponse } from "next/server";
import { fetchAllProducts } from "@/lib/firebase/storefront";
import { cachedFetch } from "@/lib/cache";
import { checkRateLimit, getClientIp, rateLimitResponse } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const ip = getClientIp(request);
  const rl = checkRateLimit(`pub:products:${ip}`, { limit: 60, windowMs: 60_000 });
  if (!rl.allowed) return rateLimitResponse(rl.retryAfterSeconds);

  try {
    const products = await cachedFetch("v1:products", 30_000, fetchAllProducts);
    return NextResponse.json(products, {
      headers: {
        "Cache-Control": "public, s-maxage=30, stale-while-revalidate=60",
      },
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err.message || "Failed to fetch products" },
      { status: 500 }
    );
  }
}
