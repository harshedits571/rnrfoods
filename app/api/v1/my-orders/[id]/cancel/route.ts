import { NextResponse } from "next/server";
import { doc, getDoc, updateDoc } from "firebase/firestore";
import { db } from "@/lib/firebase/config";
import { verifyCustomerFromRequest } from "@/lib/firebase/auth-server";
import { checkRateLimit, getClientIp, rateLimitResponse } from "@/lib/rate-limit";
import { sendOrderCancelledEmail } from "@/lib/order-email";

export const dynamic = "force-dynamic";

const escHtml = (v: unknown) =>
  String(v ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");

async function sendTelegramCancelAlert(orderId: string, customerName: string) {
  try {
    const settingsSnap = await getDoc(doc(db, "site_settings", "homepage"));
    const settings = settingsSnap.exists() ? settingsSnap.data() : {};
    const botToken =
      settings.telegram_bot_token || process.env.TELEGRAM_BOT_TOKEN;
    const chatId = settings.telegram_chat_id || process.env.TELEGRAM_CHAT_ID;
    if (!botToken || !chatId) return;

    const text = [
      `❌ <b>ORDER CANCELLED — RNRFoods</b>`,
      `━━━━━━━━━━━━━━━━━━`,
      `🆔 <b>Order ID:</b> <code>#${escHtml(orderId)}</code>`,
      `👤 <b>Customer:</b> ${escHtml(customerName)}`,
      `📌 <i>Customer cancelled this pending order from their account.</i>`,
    ].join("\n");

    await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: chatId,
        text,
        parse_mode: "HTML",
      }),
    });
  } catch {
    // non-blocking
  }
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const ip = getClientIp(request);
  const rl = checkRateLimit(`cancel-order:${ip}`, { limit: 10, windowMs: 60_000 });
  if (!rl.allowed) return rateLimitResponse(rl.retryAfterSeconds);

  const customer = await verifyCustomerFromRequest(request);
  if (!customer) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { id } = await params;
    const orderRef = doc(db, "orders", id);
    const snap = await getDoc(orderRef);

    if (!snap.exists()) {
      return NextResponse.json({ error: "Order not found" }, { status: 404 });
    }

    const order = snap.data();
    if (order.user_id !== customer.uid) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    if (order.status !== "pending") {
      return NextResponse.json(
        {
          error:
            "This order can no longer be cancelled because it has already been " +
            order.status +
            ".",
        },
        { status: 400 }
      );
    }

    await updateDoc(orderRef, {
      status: "cancelled",
      cancelled_at: new Date().toISOString(),
      cancelled_by: "customer",
    });

    await sendTelegramCancelAlert(id, order.customer_name || customer.email);
    await sendOrderCancelledEmail(id, order);

    return NextResponse.json({ success: true, status: "cancelled" });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Failed to cancel order" },
      { status: 500 }
    );
  }
}
