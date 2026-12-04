import { NextResponse } from "next/server";
import { doc, getDoc, setDoc } from "firebase/firestore";
import { db } from "@/lib/firebase/config";
import { verifyCustomerFromRequest } from "@/lib/firebase/auth-server";
import { checkRateLimit, getClientIp, rateLimitResponse } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

const DOC_ID = "website_reviews_v1";

export type WebsiteReview = {
  id: string;
  user_id: string;
  name: string;
  rating: number;
  comment: string;
  created_at: string;
};

async function getReviewsList(): Promise<WebsiteReview[]> {
  const snap = await getDoc(doc(db, "site_settings", DOC_ID));
  if (!snap.exists()) return [];
  const items = snap.data()?.items;
  return Array.isArray(items) ? items : [];
}

export async function GET(request: Request) {
  const ip = getClientIp(request);
  const rl = checkRateLimit(`pub:rev-web:${ip}`, { limit: 60, windowMs: 60_000 });
  if (!rl.allowed) return rateLimitResponse(rl.retryAfterSeconds);

  try {
    const reviews = await getReviewsList();
    const count = reviews.length;
    const averageRating =
      count > 0
        ? Number(
            (
              reviews.reduce((s, r) => s + (Number(r.rating) || 5), 0) / count
            ).toFixed(1)
          )
        : 0;
    const publicReviews = reviews.map(({ user_id: _uid, ...rest }) => rest);
    return NextResponse.json(
      { reviews: publicReviews, count, averageRating },
      { headers: { "Cache-Control": "public, s-maxage=20, stale-while-revalidate=40" } }
    );
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const ip = getClientIp(request);
  const rl = checkRateLimit(`post:rev-web:${ip}`, { limit: 5, windowMs: 60_000 });
  if (!rl.allowed) return rateLimitResponse(rl.retryAfterSeconds);

  const customer = await verifyCustomerFromRequest(request);
  if (!customer) {
    return NextResponse.json(
      { error: "Please sign in to submit a review." },
      { status: 401 }
    );
  }

  try {
    const body = await request.json();
    const rawRating = Number(body.rating);
    const rating = Number.isFinite(rawRating)
      ? Math.min(5, Math.max(1, Math.round(rawRating)))
      : 5;
    const comment = typeof body.comment === "string" ? body.comment.trim() : "";
    let profileName = "";
    try {
      const userSnap = await getDoc(doc(db, "users", customer.uid));
      if (userSnap.exists()) {
        const u = userSnap.data();
        profileName = String(u.full_name || u.name || u.displayName || "").trim();
      }
    } catch {
      // ignore
    }

    const name =
      (typeof body.name === "string" ? body.name.trim().slice(0, 80) : "") ||
      profileName ||
      "Customer";

    if (comment.length < 3 || comment.length > 1000) {
      return NextResponse.json(
        { error: "Review must be between 3 and 1000 characters." },
        { status: 400 }
      );
    }

    const existing = await getReviewsList();
    const newReview: WebsiteReview = {
      id: `wr_${Date.now().toString(36)}_${Math.random()
        .toString(36)
        .slice(2, 6)}`,
      user_id: customer.uid,
      name,
      rating,
      comment,
      created_at: new Date().toISOString(),
    };

    const next = [newReview, ...existing];
    await setDoc(
      doc(db, "site_settings", DOC_ID),
      { items: next, updated_at: new Date().toISOString() },
      { merge: true }
    );

    return NextResponse.json({ ok: true, review: newReview }, { status: 201 });
  } catch (error: any) {
    return NextResponse.json(
      { error: error?.message || "Failed to submit review" },
      { status: 500 }
    );
  }
}
