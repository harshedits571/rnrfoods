import { NextResponse } from "next/server";
import { restListCollection } from "@/lib/firebase/firestore-rest";
import { cachedFetch } from "@/lib/cache";
import { checkRateLimit, getClientIp, rateLimitResponse } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const ip = getClientIp(request);
  const rl = checkRateLimit(`pub:combos:${ip}`, { limit: 60, windowMs: 60_000 });
  if (!rl.allowed) return rateLimitResponse(rl.retryAfterSeconds);

  try {
    const combos = await cachedFetch("v1:combos", 30_000, async () => {
      const docs = await restListCollection("combos", 100);
      return docs
        .filter((d) => d.is_active === true)
        .sort((a, b) =>
          String(b.created_at || "").localeCompare(String(a.created_at || ""))
        );
    });
    return NextResponse.json(combos, {
      headers: {
        "Cache-Control": "public, s-maxage=30, stale-while-revalidate=60",
      },
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Failed to load combo packs" },
      { status: 500 }
    );
  }
}
