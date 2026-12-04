import { NextResponse } from "next/server";
import { collection, getDocs, query, where, limit } from "firebase/firestore";
import { db } from "@/lib/firebase/config";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const ip = getClientIp(request);
  const rl = checkRateLimit(`coupon:${ip}`, { limit: 25, windowMs: 60_000 });
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many attempts. Please wait a minute." },
      { status: 429 }
    );
  }

  try {
    const { code, subtotal } = await request.json();
    const cleanCode = typeof code === "string" ? code.trim().toUpperCase().slice(0, 50) : "";
    const orderSubtotal = Number(subtotal);

    if (!cleanCode) {
      return NextResponse.json(
        { error: "Please enter a coupon code" },
        { status: 400 }
      );
    }

    if (!Number.isFinite(orderSubtotal) || orderSubtotal < 0) {
      return NextResponse.json(
        { error: "Invalid order subtotal" },
        { status: 400 }
      );
    }

    const snap = await getDocs(
      query(collection(db, "coupons"), where("code", "==", cleanCode), limit(1))
    );

    if (snap.empty) {
      return NextResponse.json(
        { error: "Invalid coupon code" },
        { status: 404 }
      );
    }

    const coupon = snap.docs[0].data();
    if (coupon.is_active === false) {
      return NextResponse.json(
        { error: "This coupon is no longer active" },
        { status: 400 }
      );
    }

    if (coupon.expires_at) {
      const exp = new Date(coupon.expires_at);
      exp.setHours(23, 59, 59, 999);
      if (exp < new Date()) {
        return NextResponse.json(
          { error: "This coupon has expired" },
          { status: 400 }
        );
      }
    }

    const minAmount = Number(coupon.min_order_amount) || 0;
    if (orderSubtotal < minAmount) {
      return NextResponse.json(
        { error: `Minimum order of ₹${minAmount} required for this coupon` },
        { status: 400 }
      );
    }

    const discountValue = Number(coupon.discount_value) || 0;
    const discountAmount =
      coupon.discount_type === "fixed"
        ? Math.min(orderSubtotal, discountValue)
        : Math.min(
            orderSubtotal,
            Math.round((orderSubtotal * discountValue) / 100)
          );

    return NextResponse.json({
      valid: true,
      code: cleanCode,
      discount_type: coupon.discount_type,
      discount_value: discountValue,
      discount_amount: discountAmount,
      description: coupon.description || "",
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Failed to validate coupon" },
      { status: 500 }
    );
  }
}
