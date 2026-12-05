import { NextResponse } from "next/server";
import { doc, getDoc, runTransaction } from "firebase/firestore";
import { db } from "@/lib/firebase/config";
import { checkRateLimit, getClientIp, rateLimitResponse } from "@/lib/rate-limit";
import { getYoupiPayment, verifyYoupiWebhook } from "@/lib/youpi-client";
import { createVerifiedOrderInDb } from "@/lib/order-create";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const ip = getClientIp(request);
  const rl = checkRateLimit(`youpi-webhook:${ip}`, {
    limit: 60,
    windowMs: 60_000,
  });
  if (!rl.allowed) return rateLimitResponse(rl.retryAfterSeconds);

  try {
    const rawBody = await request.text();
    const sig = request.headers.get("x-gateway-signature") || "";
    const ts = request.headers.get("x-gateway-timestamp");

    const check = verifyYoupiWebhook(rawBody, sig, ts);
    if (!check.verified || !check.event?.orderId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const orderRefId = String(check.event.orderId);
    const sessionRef = doc(db, "payment_sessions", orderRefId);
    const sessionSnap = await getDoc(sessionRef);
    if (!sessionSnap.exists()) {
      return NextResponse.json({ ok: true });
    }

    const session = sessionSnap.data();
    if (session.fulfilled) {
      return NextResponse.json({ ok: true });
    }

    const paymentId = String(
      check.event.paymentId || session.gatewayPaymentId || ""
    );
    if (!paymentId) {
      return NextResponse.json({ ok: true });
    }

    const gatewayPayment = await getYoupiPayment(paymentId);
    const isPaid =
      gatewayPayment.status === "SUCCESS" ||
      gatewayPayment.status === "OBSERVED_SUCCESS";
    const amountMatches =
      Number(gatewayPayment.amountPaise) === Number(session.expectedAmountPaise);

    if (!isPaid || !amountMatches) {
      return NextResponse.json({ ok: true, status: gatewayPayment.status });
    }

    const claimed = await runTransaction(db, async (tx) => {
      const snap = await tx.get(sessionRef);
      if (!snap.exists() || snap.data().fulfilled || snap.data().processing) {
        return false;
      }
      tx.update(sessionRef, { processing: true });
      return true;
    });

    if (!claimed) {
      return NextResponse.json({ ok: true });
    }

    const txnId =
      gatewayPayment.utr ||
      gatewayPayment.transactionId ||
      gatewayPayment.paymentId;

    const { orderId } = await createVerifiedOrderInDb({
      userId: session.userId,
      userEmail: session.userEmail,
      customer_name: session.customer_name,
      phone: session.phone,
      email: session.email,
      address: session.address,
      notes: session.notes,
      sanitizedItems: session.sanitizedItems,
      subtotalAmount: session.subtotalAmount,
      appliedCouponCode: session.appliedCouponCode,
      discountAmount: session.discountAmount,
      deliveryCharge: session.deliveryCharge,
      totalAmount: session.totalAmount,
      save_address: session.save_address,
      payment_method: "youpi",
      payment_status: "paid",
      payment_ref_id: orderRefId,
      payment_transaction_id: txnId,
    });

    await runTransaction(db, async (tx) => {
      tx.update(sessionRef, {
        fulfilled: true,
        processing: false,
        orderId,
        transactionId: txnId,
        fulfilled_at: new Date().toISOString(),
      });
    });

    return NextResponse.json({ ok: true, orderId });
  } catch (err: any) {
    console.error("YOUPI webhook error:", err);
    return NextResponse.json(
      { error: err?.message || "Webhook failed" },
      { status: 500 }
    );
  }
}
