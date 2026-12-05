import { doc, getDoc, runTransaction, setDoc } from "firebase/firestore";
import { db } from "@/lib/firebase/config";
import { computeGstInvoiceTotals, DEFAULT_BILLING_SETTINGS } from "@/lib/gst";
import { sendOrderPlacedEmail } from "@/lib/order-email";
import type { SanitizedOrderItem } from "@/lib/order-pricing";

const escHtml = (v: unknown) =>
  String(v ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");

async function sendTelegramOrderAlert(
  orderId: string,
  order: Record<string, any>
) {
  try {
    const settingsSnap = await getDoc(doc(db, "site_settings", "homepage"));
    const settings = settingsSnap.exists() ? settingsSnap.data() : {};
    const botToken =
      settings.telegram_bot_token || process.env.TELEGRAM_BOT_TOKEN;
    const chatId = settings.telegram_chat_id || process.env.TELEGRAM_CHAT_ID;
    if (!botToken || !chatId) return;

    const itemLines = (order.items || [])
      .map(
        (i: any, idx: number) =>
          `${idx + 1}. <b>${escHtml(i.name)}</b> (${escHtml(i.weight)})\n   Qty: ${i.quantity} × ₹${i.price} = <b>₹${i.price * i.quantity}</b>`
      )
      .join("\n");

    const a = order.address || {};
    const addrLines = [
      a.street ? escHtml(a.street) : null,
      a.landmark ? `Near ${escHtml(a.landmark)}` : null,
      `${escHtml(a.city)}, ${escHtml(a.state)} - <b>${escHtml(a.pincode)}</b>`,
    ]
      .filter(Boolean)
      .join("\n");

    const timeStr = new Date(order.created_at || Date.now()).toLocaleString(
      "en-IN",
      {
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      }
    );

    const text = [
      `🛒 <b>NEW ORDER RECEIVED — RNRFoods</b>`,
      `━━━━━━━━━━━━━━━━━━`,
      `🆔 <b>Order ID:</b> <code>#${escHtml(orderId)}</code>`,
      `📅 <b>Time:</b> ${escHtml(timeStr)}`,
      ``,
      `👤 <b>CUSTOMER DETAILS</b>`,
      `• <b>Name:</b> ${escHtml(order.customer_name)}`,
      `• <b>Phone:</b> <code>${escHtml(order.phone)}</code>`,
      order.email ? `• <b>Email:</b> ${escHtml(order.email)}` : null,
      ``,
      `📍 <b>DELIVERY ADDRESS</b>`,
      addrLines,
      ``,
      `📦 <b>ORDERED ITEMS (${order.total_items || order.items?.length || 0})</b>`,
      itemLines,
      ``,
      `💰 <b>BILLING SUMMARY</b>`,
      `• Subtotal: ₹${order.subtotal_amount ?? order.total_amount}`,
      order.discount_amount > 0
        ? `• Coupon (<code>${escHtml(order.coupon_code)}</code>): -₹${order.discount_amount}`
        : null,
      `• Delivery: ${order.delivery_charge === 0 ? "FREE" : `₹${order.delivery_charge}`}`,
      `━━━━━━━━━━━━━━━━━━`,
      `💵 <b>GRAND TOTAL: ₹${order.total_amount}</b>`,
      `💳 <b>Payment:</b> ${
        order.payment_method === "youpi"
          ? `Online UPI Paid via YOUPI (Txn: <code>${escHtml(order.payment_transaction_id)}</code>)`
          : "Cash on Delivery (COD)"
      }`,
      order.notes ? `\n📝 <i>Note: ${escHtml(order.notes)}</i>` : null,
    ]
      .filter((line) => line !== null)
      .join("\n");

    await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: chatId, text, parse_mode: "HTML" }),
    });
  } catch (err) {
    console.error("Telegram alert failed:", err);
  }
}

export async function createVerifiedOrderInDb(params: {
  userId: string;
  userEmail?: string;
  customer_name: string;
  phone: string;
  email: string;
  address: {
    street: string;
    city: string;
    state: string;
    pincode: string;
    landmark: string;
  };
  notes: string;
  sanitizedItems: SanitizedOrderItem[];
  subtotalAmount: number;
  appliedCouponCode: string | null;
  discountAmount: number;
  deliveryCharge: number;
  totalAmount: number;
  save_address?: boolean;
  payment_method: "cod" | "youpi";
  payment_status: "cod" | "paid";
  payment_ref_id?: string | null;
  payment_transaction_id?: string | null;
}) {
  const orderPayload = {
    user_id: params.userId,
    customer_name: params.customer_name,
    phone: params.phone,
    email: params.email || params.userEmail || "",
    address: params.address,
    notes: params.notes,
    items: params.sanitizedItems,
    total_items: params.sanitizedItems.reduce((s, i) => s + i.quantity, 0),
    subtotal_amount: params.subtotalAmount,
    coupon_code: params.appliedCouponCode,
    discount_amount: params.discountAmount,
    delivery_charge: params.deliveryCharge,
    total_amount: params.totalAmount,
    payment_method: params.payment_method,
    payment_status: params.payment_status,
    payment_ref_id: params.payment_ref_id || null,
    payment_transaction_id: params.payment_transaction_id || null,
    status: "pending",
    created_at: new Date().toISOString(),
  };

  const counterRef = doc(db, "counters", "orders");
  const orderId = await runTransaction(db, async (transaction) => {
    const counterSnap = await transaction.get(counterRef);
    const lastNumber = counterSnap.exists()
      ? Number(counterSnap.data().lastOrderNumber) || 0
      : 0;
    const nextNumber = lastNumber + 1;
    const formattedId = String(nextNumber).padStart(5, "0");

    transaction.set(
      counterRef,
      { lastOrderNumber: nextNumber },
      { merge: true }
    );
    transaction.set(doc(db, "orders", formattedId), {
      ...orderPayload,
      order_number: nextNumber,
    });

    return formattedId;
  });

  // Auto-generate GST Invoice
  try {
    const billingSnap = await getDoc(doc(db, "site_settings", "billing"));
    const billingSettings = billingSnap.exists()
      ? { ...DEFAULT_BILLING_SETTINGS, ...billingSnap.data() }
      : DEFAULT_BILLING_SETTINGS;

    const prefix = billingSettings.invoice_prefix || "INV-";
    const invoiceNumber = `${prefix}${orderId}`;
    const gstCalc = computeGstInvoiceTotals({
      items: params.sanitizedItems.map((i) => ({
        name: i.name,
        weight: i.weight,
        hsn: billingSettings.default_hsn || "0910",
        quantity: i.quantity,
        rate: i.price,
        gst_rate: Number(billingSettings.default_gst_rate ?? 5),
      })),
      customerState: params.address.state,
      companyState: billingSettings.state,
      taxInclusive: billingSettings.tax_inclusive !== false,
      defaultHsn: billingSettings.default_hsn,
      defaultGstRate: Number(billingSettings.default_gst_rate ?? 5),
      discountAmount: params.discountAmount,
      deliveryCharge: params.deliveryCharge,
    });

    await setDoc(doc(db, "invoices", invoiceNumber), {
      invoice_number: invoiceNumber,
      order_id: orderId,
      user_id: params.userId,
      source: "auto",
      payment_status: params.payment_status === "paid" ? "paid" : "unpaid",
      payment_mode:
        params.payment_method === "youpi"
          ? `YOUPI UPI (${params.payment_transaction_id || "Paid"})`
          : "Cash on Delivery",
      customer_name: orderPayload.customer_name,
      customer_phone: orderPayload.phone,
      customer_email: orderPayload.email,
      customer_gstin: "",
      customer_state: params.address.state,
      customer_address: params.address,
      notes: orderPayload.notes,
      ...gstCalc,
      created_at: orderPayload.created_at,
    });

    await setDoc(
      doc(db, "orders", orderId),
      { invoice_id: invoiceNumber },
      { merge: true }
    );
  } catch (invErr) {
    console.error("Auto GST invoice generation failed:", invErr);
  }

  // Optionally save address
  if (params.save_address) {
    try {
      const profRef = doc(db, "customer_profiles", params.userId);
      const profSnap = await getDoc(profRef);
      const existing: any[] = profSnap.exists()
        ? profSnap.data().addresses || []
        : [];
      const alreadyExists = existing.some(
        (a) =>
          a.street === params.address.street &&
          a.pincode === params.address.pincode
      );
      if (!alreadyExists) {
        await setDoc(
          profRef,
          {
            uid: params.userId,
            email: params.userEmail || params.email,
            addresses: [
              {
                id: String(Date.now()),
                label: "Saved Address",
                name: params.customer_name,
                phone: params.phone,
                ...params.address,
              },
              ...existing,
            ].slice(0, 5),
            updated_at: new Date().toISOString(),
          },
          { merge: true }
        );
      }
    } catch {
      // non-blocking
    }
  }

  await sendTelegramOrderAlert(orderId, orderPayload);
  await sendOrderPlacedEmail(orderId, orderPayload);

  return { orderId, orderPayload };
}
