import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { verifyCustomerFromRequest } from "@/lib/firebase/auth-server";
import { checkRateLimit, getClientIp, rateLimitResponse } from "@/lib/rate-limit";
import { calculateVerifiedOrderPricing } from "@/lib/order-pricing";
import {
  buildUpiDeepLinks,
  buildUpiUri,
  createYoupiSession,
  generateUpiQrDataUrl,
  getYoupiGatewayConfig,
  selectAvailableReceivingAccount,
} from "@/lib/youpi-gateway";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const ip = getClientIp(request);
  const rl = checkRateLimit(`youpi-create:${ip}`, {
    limit: 15,
    windowMs: 60_000,
  });
  if (!rl.allowed) return rateLimitResponse(rl.retryAfterSeconds);

  const customer = await verifyCustomerFromRequest(request);
  if (!customer) {
    return NextResponse.json(
      { error: "Please sign in to pay online." },
      { status: 401 }
    );
  }

  try {
    const cfg = await getYoupiGatewayConfig();
    if (!cfg.enabled) {
      return NextResponse.json(
        { error: "Online UPI Gateway is currently disabled in Admin." },
        { status: 400 }
      );
    }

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

    const cleanName =
      typeof customer_name === "string" ? customer_name.trim() : "";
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
      (cleanEmail.length > 150 ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail))
    ) {
      return NextResponse.json(
        { error: "Please enter a valid email address" },
        { status: 400 }
      );
    }

    const street =
      typeof address?.street === "string" ? address.street.trim() : "";
    const city = typeof address?.city === "string" ? address.city.trim() : "";
    const state =
      typeof address?.state === "string" ? address.state.trim() : "";
    const pincode =
      typeof address?.pincode === "string" ? address.pincode.trim() : "";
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

    const expectedAmountPaise = Math.round(pricing.totalAmount * 100);
    const paymentRefId = `youpi_${randomUUID().replace(/-/g, "").slice(0, 18)}`;
    const createdAt = new Date().toISOString();

    if (
      cfg.youpi_mode === "external" &&
      cfg.youpi_api_url?.trim() &&
      cfg.youpi_merchant_id?.trim() &&
      cfg.youpi_merchant_key?.trim()
    ) {

      const apiUrl = cfg.youpi_api_url.replace(/\/+$/, "");
      const storefrontOrigin =
        process.env.NEXT_PUBLIC_STOREFRONT_URL?.replace(/\/+$/, "") ||
        "http://localhost:3000";

      const youpiRes = await fetch(`${apiUrl}/api/v1/payments`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Merchant-Id": cfg.youpi_merchant_id.trim(),
          "X-Merchant-Key": cfg.youpi_merchant_key.trim(),
          "Idempotency-Key": paymentRefId,
        },
        body: JSON.stringify({
          orderId: paymentRefId,
          amount: pricing.totalAmount,
          currency: "INR",
          returnUrl: `${storefrontOrigin}/pay/${encodeURIComponent(paymentRefId)}`,
          customer: {
            fullName: cleanName,
            phoneNumber: cleanPhone,
          },
          metadata: {
            source: "rnrfoods",
            paymentRefId,
          },
        }),
      });

      const youpiData = await youpiRes.json().catch(() => ({}));
      if (!youpiRes.ok || !youpiData?.checkoutUrl || !youpiData?.paymentId) {
        return NextResponse.json(
          {
            error:
              youpiData?.error ||
              youpiData?.message ||
              "YOUPI PG server returned an error. Make sure YOUPI PG is running on port 6100.",
          },
          { status: youpiRes.status >= 400 ? youpiRes.status : 502 }
        );
      }

      await createYoupiSession({
        paymentRefId,
        mode: "external",
        youpiPaymentId: youpiData.paymentId,
        youpiCheckoutUrl: youpiData.checkoutUrl,
        userId: customer.uid,
        userEmail: customer.email || "",
        customer_name: cleanName,
        phone: cleanPhone,
        email: cleanEmail || customer.email || "",
        address: { street, city, state, pincode, landmark },
        notes: typeof notes === "string" ? notes.trim().slice(0, 500) : "",
        save_address: Boolean(save_address),
        sanitizedItems: pricing.sanitizedItems,
        subtotalAmount: pricing.subtotalAmount,
        appliedCouponCode: pricing.appliedCouponCode,
        discountAmount: pricing.discountAmount,
        deliveryCharge: pricing.deliveryCharge,
        totalAmount: pricing.totalAmount,
        expectedAmountPaise,
        upi_id: "YOUPI-PG",
        merchant_name: cfg.merchant_name || "RNRFoods",
        status: "ACTIVE",
        fulfilled: false,
        orderId: null,
        created_at: createdAt,
        expires_at: new Date(Date.now() + 30 * 60_000).toISOString(),
      });

      return NextResponse.json({
        checkoutUrl: youpiData.checkoutUrl,
        paymentRefId,
      });
    }

    const slot = await selectAvailableReceivingAccount(cfg);
    if (!slot.ok) {
      return NextResponse.json(
        { error: slot.error },
        { status: slot.retryAfterSeconds ? 429 : 400 }
      );
    }

    const payWindowSec = Math.max(120, Math.min(600, Number(cfg.pay_window_seconds || 300)));
    const expiresAt = new Date(Date.now() + payWindowSec * 1000).toISOString();

    const upiUri = buildUpiUri({
      vpa: slot.account.upi_id.trim(),
      merchantName: cfg.merchant_name || "RNRFoods",
      amountRupees: pricing.totalAmount,
      tr: paymentRefId,
      tn: `RNRFoods ${paymentRefId}`,
    });
    const qrImage = await generateUpiQrDataUrl(upiUri);
    const links = buildUpiDeepLinks(upiUri);

    await createYoupiSession({
      paymentRefId,
      userId: customer.uid,
      userEmail: customer.email || "",
      customer_name: cleanName,
      phone: cleanPhone,
      email: cleanEmail || customer.email || "",
      address: { street, city, state, pincode, landmark },
      notes: typeof notes === "string" ? notes.trim().slice(0, 500) : "",
      save_address: Boolean(save_address),
      sanitizedItems: pricing.sanitizedItems,
      subtotalAmount: pricing.subtotalAmount,
      appliedCouponCode: pricing.appliedCouponCode,
      discountAmount: pricing.discountAmount,
      deliveryCharge: pricing.deliveryCharge,
      totalAmount: pricing.totalAmount,
      expectedAmountPaise,
      account_id: slot.account.id,
      upi_id: slot.account.upi_id.trim(),
      merchant_name: cfg.merchant_name || "RNRFoods",
      upiUri,
      qrImage,
      links,
      status: "ACTIVE",
      fulfilled: false,
      orderId: null,
      created_at: createdAt,
      expires_at: expiresAt,
    });

    return NextResponse.json({
      checkoutUrl: `/pay/${encodeURIComponent(paymentRefId)}`,
      paymentRefId,
    });
  } catch (err: any) {
    console.error("YOUPI create session error:", err);
    return NextResponse.json(
      { error: err?.message || "Failed to start UPI payment" },
      { status: 500 }
    );
  }
}
