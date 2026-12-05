import { NextResponse } from "next/server";
import { verifyCustomerFromRequest } from "@/lib/firebase/auth-server";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { calculateVerifiedOrderPricing } from "@/lib/order-pricing";
import { createVerifiedOrderInDb } from "@/lib/order-create";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const ip = getClientIp(request);
  const rl = checkRateLimit(`orders:${ip}`, { limit: 15, windowMs: 60_000 });
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many order attempts. Please wait a minute." },
      { status: 429 }
    );
  }

  const customer = await verifyCustomerFromRequest(request);
  if (!customer) {
    return NextResponse.json(
      { error: "Please sign in to place an order." },
      { status: 401 }
    );
  }

  try {
    const body = await request.json();
    const {
      customer_name,
      phone,
      email,
      address,
      notes,
      items,
      coupon_code,
      save_address,
    } = body;

    const cleanName = typeof customer_name === "string" ? customer_name.trim() : "";
    const cleanPhone = typeof phone === "string" ? phone.trim() : "";
    const cleanEmail = typeof email === "string" ? email.trim() : "";
    const phoneDigits = cleanPhone.replace(/\D/g, "");

    if (
      !cleanName ||
      cleanName.length > 100 ||
      phoneDigits.length < 10 ||
      phoneDigits.length > 15
    ) {
      return NextResponse.json(
        { error: "Valid full name and 10-15 digit phone number are required" },
        { status: 400 }
      );
    }

    if (
      cleanEmail &&
      (cleanEmail.length > 150 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail))
    ) {
      return NextResponse.json(
        { error: "Please enter a valid email address" },
        { status: 400 }
      );
    }

    const street = typeof address?.street === "string" ? address.street.trim() : "";
    const city = typeof address?.city === "string" ? address.city.trim() : "";
    const state = typeof address?.state === "string" ? address.state.trim() : "";
    const pincode = typeof address?.pincode === "string" ? address.pincode.trim() : "";
    const landmark =
      typeof address?.landmark === "string"
        ? address.landmark.trim().slice(0, 200)
        : "";

    if (
      !street ||
      street.length > 250 ||
      !city ||
      city.length > 100 ||
      !state ||
      state.length > 100 ||
      !/^\d{6}$/.test(pincode)
    ) {
      return NextResponse.json(
        {
          error:
            "Complete delivery address (street, city, state, and 6-digit pincode) is required",
        },
        { status: 400 }
      );
    }

    const pricing = await calculateVerifiedOrderPricing({ items, coupon_code });
    if (!pricing.ok) {
      return NextResponse.json({ error: pricing.error }, { status: 400 });
    }

    const cleanNotes = typeof notes === "string" ? notes.trim().slice(0, 500) : "";

    const { orderId, orderPayload } = await createVerifiedOrderInDb({
      userId: customer.uid,
      userEmail: customer.email || "",
      customer_name: cleanName,
      phone: cleanPhone,
      email: cleanEmail || customer.email || "",
      address: { street, city, state, pincode, landmark },
      notes: cleanNotes,
      sanitizedItems: pricing.sanitizedItems,
      subtotalAmount: pricing.subtotalAmount,
      appliedCouponCode: pricing.appliedCouponCode,
      discountAmount: pricing.discountAmount,
      deliveryCharge: pricing.deliveryCharge,
      totalAmount: pricing.totalAmount,
      save_address: Boolean(save_address),
      payment_method: "cod",
      payment_status: "cod",
    });

    return NextResponse.json(
      {
        success: true,
        orderId,
        data: { id: orderId, ...orderPayload },
      },
      { status: 201 }
    );
  } catch (err: any) {
    console.error("Order creation error:", err);
    return NextResponse.json(
      { error: err?.message || "Failed to place order" },
      { status: 500 }
    );
  }
}
