import { NextResponse } from "next/server";
import { verifyCustomerFromRequest } from "@/lib/firebase/auth-server";
import { checkRateLimit, getClientIp, rateLimitResponse } from "@/lib/rate-limit";
import { createVerifiedOrderInDb } from "@/lib/order-create";
import {
  checkGmailObserverForSession,
  checkStoredBankAlertForSession,
  claimYoupiSessionProcessing,
  getYoupiGatewayConfig,
  getYoupiSession,
  incrementAccountDailyCount,
  updateYoupiSession,
} from "@/lib/youpi-gateway";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const ip = getClientIp(request);
  const rl = checkRateLimit(`youpi-verify:${ip}`, {
    limit: 60,
    windowMs: 60_000,
  });
  if (!rl.allowed) return rateLimitResponse(rl.retryAfterSeconds);

  const customer = await verifyCustomerFromRequest(request);
  if (!customer) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { searchParams } = new URL(request.url);
    const ref = (searchParams.get("ref") || "").trim();
    if (!ref || ref.includes("/")) {
      return NextResponse.json(
        { error: "Missing payment reference" },
        { status: 400 }
      );
    }

    const session = await getYoupiSession(ref);
    if (!session) {
      return NextResponse.json(
        { error: "Payment session not found" },
        { status: 404 }
      );
    }

    if (session.userId !== customer.uid) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    if (session.fulfilled && session.orderId) {
      return NextResponse.json({
        status: "SUCCESS",
        orderId: session.orderId,
        totalAmount: session.totalAmount,
      });
    }

    if (session.status === "CANCELLED" || session.status === "REJECTED") {
      return NextResponse.json({
        status: "FAILED",
        error: "Payment was cancelled or rejected.",
      });
    }

    const isExpired =
      session.expires_at && new Date(session.expires_at).getTime() < Date.now();
    if (isExpired && session.status === "ACTIVE") {
      await updateYoupiSession(ref, { status: "EXPIRED" }).catch(() => {});
      return NextResponse.json({
        status: "FAILED",
        error: "Payment timer expired. Please try again from checkout.",
      });
    }

    let matched = session.status === "ADMIN_APPROVED";
    let matchedUtr: string | null = session.transactionId || null;
    let matchedSource = session.status === "ADMIN_APPROVED" ? "admin" : "";

    if (!matched && session.mode === "external" && session.youpiPaymentId) {
      const cfg = await getYoupiGatewayConfig();
      if (cfg.youpi_api_url && cfg.youpi_merchant_id && cfg.youpi_merchant_key) {
        const apiUrl = cfg.youpi_api_url.replace(/\/+$/, "");
        const extRes = await fetch(
          `${apiUrl}/api/v1/payments/${encodeURIComponent(session.youpiPaymentId)}`,
          {
            headers: {
              "X-Merchant-Id": cfg.youpi_merchant_id.trim(),
              "X-Merchant-Key": cfg.youpi_merchant_key.trim(),
            },
            cache: "no-store",
          }
        );
        if (extRes.ok) {
          const extData = await extRes.json().catch(() => ({}));
          const extStatus = String(extData.status || "").toUpperCase();
          const extInternal = String(extData.internalStatus || "").toUpperCase();
          if (
            extStatus === "SUCCESS" ||
            extStatus === "OBSERVED_SUCCESS" ||
            extStatus === "RECONCILED" ||
            extStatus === "ADMIN_APPROVED" ||
            extInternal === "OBSERVED_SUCCESS" ||
            extInternal === "RECONCILED" ||
            extInternal === "ADMIN_APPROVED" ||
            String(extData.settlementState || "").toUpperCase() === "SETTLED"
          ) {
            matched = true;
            matchedUtr = session.youpiPaymentId;
            matchedSource = `youpi_pg:${extData.verificationTag || extStatus}`;
          } else if (
            extStatus === "FAILED" ||
            extStatus === "EXPIRED" ||
            extStatus === "CANCELLED"
          ) {
            await updateYoupiSession(ref, { status: extStatus }).catch(() => {});
            return NextResponse.json({
              status: "FAILED",
              error: `Payment ${extStatus.toLowerCase()} on YOUPI PG.`,
            });
          } else {
            return NextResponse.json({
              status: "PENDING",
              session: {
                amount: session.totalAmount,
                upi_id: session.upi_id || "YOUPI-PG",
                merchant_name: session.merchant_name || "RNRFoods",
                qrImage: "",
                upiUri: "",
                links: { gpay: "", phonepe: "", paytm: "", bhim: "" },
                expires_at: session.expires_at,
                externalCheckoutUrl: session.youpiCheckoutUrl || "",
              },
            });
          }
        }
      }
    }

    if (!matched && session.mode !== "external") {
      const storedMatch = await checkStoredBankAlertForSession({
        sessionId: ref,
        expectedAmountPaise: session.expectedAmountPaise,
        sessionCreatedAtIso: session.created_at,
      });
      if (storedMatch.matched) {
        matched = true;
        matchedUtr = storedMatch.utr || null;
        matchedSource = "sms_or_manual";
      }
    }

    if (!matched && session.mode !== "external") {
      const cfg = await getYoupiGatewayConfig();
      if (cfg.gmail_observer_enabled) {
        const gmailMatch = await checkGmailObserverForSession({
          sessionId: ref,
          expectedAmountPaise: session.expectedAmountPaise,
          sessionCreatedAtIso: session.created_at,
        });
        if (gmailMatch.matched) {
          matched = true;
          matchedUtr = gmailMatch.utr || null;
          matchedSource = "gmail";
        }
      }
    }

    if (!matched) {
      return NextResponse.json({
        status: "PENDING",
        session: {
          amount: session.totalAmount,
          upi_id: session.upi_id,
          merchant_name: session.merchant_name,
          qrImage: session.qrImage,
          upiUri: session.upiUri,
          links: session.links,
          expires_at: session.expires_at,
        },
      });
    }

    const claimed = await claimYoupiSessionProcessing(ref);

    if (!claimed) {
      const latest = await getYoupiSession(ref);
      return NextResponse.json({
        status: latest?.fulfilled ? "SUCCESS" : "PENDING",
        orderId: latest?.orderId || null,
        totalAmount: session.totalAmount,
      });
    }

    const txnId = matchedUtr || ref;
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
      payment_ref_id: ref,
      payment_transaction_id: txnId,
    });

    await updateYoupiSession(ref, {
      status: "OBSERVED_SUCCESS",
      fulfilled: true,
      processing: false,
      orderId,
      transactionId: txnId,
      verified_by: matchedSource,
      fulfilled_at: new Date().toISOString(),
    });

    if (session.account_id) {
      await incrementAccountDailyCount(String(session.account_id)).catch(() => {});
    }

    return NextResponse.json({
      status: "SUCCESS",
      orderId,
      totalAmount: session.totalAmount,
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Payment verification failed" },
      { status: 500 }
    );
  }
}

export async function DELETE(request: Request) {
  const customer = await verifyCustomerFromRequest(request);
  if (!customer) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    const { searchParams } = new URL(request.url);
    const ref = (searchParams.get("ref") || "").trim();
    if (!ref) return NextResponse.json({ ok: false }, { status: 400 });
    const session = await getYoupiSession(ref);
    if (!session || session.userId !== customer.uid) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    if (!session.fulfilled) {
      await updateYoupiSession(ref, { status: "CANCELLED" });
    }
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}
