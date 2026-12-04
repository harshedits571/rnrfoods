import { NextResponse } from "next/server";
import { doc, getDoc, setDoc } from "firebase/firestore";
import { db } from "@/lib/firebase/config";
import { verifyCustomerFromRequest } from "@/lib/firebase/auth-server";
import { checkRateLimit, getClientIp, rateLimitResponse } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

const DOC_ID = "product_reviews_v1";

export type ProductReview = {
  id: string;
  user_id: string;
  order_id: string;
  product_id: string;
  product_name: string;
  name: string;
  rating: number;
  comment: string;
  verified_purchase: boolean;
  created_at: string;
};

async function getAllProductReviews(): Promise<ProductReview[]> {
  const snap = await getDoc(doc(db, "site_settings", DOC_ID));
  if (!snap.exists()) return [];
  const items = snap.data()?.items;
  return Array.isArray(items) ? items : [];
}

export async function GET(request: Request) {
  const ip = getClientIp(request);
  const rl = checkRateLimit(`pub:rev-prod:${ip}`, { limit: 60, windowMs: 60_000 });
  if (!rl.allowed) return rateLimitResponse(rl.retryAfterSeconds);

  try {
    const { searchParams } = new URL(request.url);
    const productId = (searchParams.get("productId") || "").trim();
    const productName = (searchParams.get("productName") || "").trim().toLowerCase();
    const mine = searchParams.get("mine") === "1";

    const all = await getAllProductReviews();

    if (mine) {
      const customer = await verifyCustomerFromRequest(request);
      if (!customer) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
      }
      const myReviews = all.filter((r) => r.user_id === customer.uid);
      return NextResponse.json({ reviews: myReviews });
    }

    const filtered = all.filter((r) => {
      if (productId && r.product_id === productId) return true;
      if (productName && r.product_name.toLowerCase() === productName) return true;
      return false;
    });

    const count = filtered.length;
    const averageRating =
      count > 0
        ? Number(
            (
              filtered.reduce((s, r) => s + (Number(r.rating) || 5), 0) / count
            ).toFixed(1)
          )
        : 0;

    const publicReviews = filtered.map(({ user_id: _uid, order_id: _oid, ...rest }) => rest);
    return NextResponse.json({ reviews: publicReviews, count, averageRating });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const ip = getClientIp(request);
  const rl = checkRateLimit(`post:rev-prod:${ip}`, { limit: 5, windowMs: 60_000 });
  if (!rl.allowed) return rateLimitResponse(rl.retryAfterSeconds);

  const customer = await verifyCustomerFromRequest(request);
  if (!customer) {
    return NextResponse.json(
      { error: "Please sign in to submit a product review." },
      { status: 401 }
    );
  }

  try {
    const body = await request.json();
    const orderId = String(body.orderId || "").trim();
    const productId = String(body.productId || "").trim();
    const productName = String(body.productName || "").trim();
    const rawRating = Number(body.rating);
    const rating = Number.isFinite(rawRating)
      ? Math.min(5, Math.max(1, Math.round(rawRating)))
      : 5;
    const comment = typeof body.comment === "string" ? body.comment.trim() : "";

    if (!orderId || (!productId && !productName)) {
      return NextResponse.json(
        { error: "Missing order or product details" },
        { status: 400 }
      );
    }
    if (comment.length < 3 || comment.length > 1000) {
      return NextResponse.json(
        { error: "Review must be between 3 and 1000 characters." },
        { status: 400 }
      );
    }

    // Verify the order belongs to this user, is delivered, and contains the product
    const orderSnap = await getDoc(doc(db, "orders", orderId));
    if (!orderSnap.exists()) {
      return NextResponse.json({ error: "Order not found" }, { status: 404 });
    }
    const orderData = orderSnap.data();
    if (orderData.user_id !== customer.uid) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    if (orderData.status !== "delivered") {
      return NextResponse.json(
        { error: "You can only review a product after your order is delivered." },
        { status: 400 }
      );
    }

    const orderItems: any[] = Array.isArray(orderData.items)
      ? orderData.items
      : [];
    const matchedItem = orderItems.find(
      (it) =>
        (productId && it.productId === productId) ||
        (productName &&
          String(it.name || "").toLowerCase() === productName.toLowerCase())
    );
    if (!matchedItem) {
      return NextResponse.json(
        { error: "This product was not found in your delivered order." },
        { status: 400 }
      );
    }

    const existing = await getAllProductReviews();
    const alreadyReviewed = existing.some(
      (r) =>
        r.user_id === customer.uid &&
        r.order_id === orderId &&
        ((productId && r.product_id === productId) ||
          r.product_name.toLowerCase() ===
            String(matchedItem.name || productName).toLowerCase())
    );
    if (alreadyReviewed) {
      return NextResponse.json(
        { error: "You have already reviewed this product for this order." },
        { status: 409 }
      );
    }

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

    const reviewerName =
      String(body.name || "").trim() ||
      profileName ||
      String(orderData.customer_name || "").trim() ||
      "Verified Buyer";

    const newReview: ProductReview = {
      id: `pr_${Date.now().toString(36)}_${Math.random()
        .toString(36)
        .slice(2, 6)}`,
      user_id: customer.uid,
      order_id: orderId,
      product_id: productId || String(matchedItem.productId || ""),
      product_name: String(matchedItem.name || productName),
      name: reviewerName,
      rating,
      comment,
      verified_purchase: true,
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
      { error: error?.message || "Failed to submit product review" },
      { status: 500 }
    );
  }
}
