import { NextResponse } from "next/server";
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  runTransaction,
  setDoc,
  where,
} from "firebase/firestore";
import { db } from "@/lib/firebase/config";
import { verifyCustomerFromRequest } from "@/lib/firebase/auth-server";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import {
  computeGstInvoiceTotals,
  DEFAULT_BILLING_SETTINGS,
} from "@/lib/gst";

export const dynamic = "force-dynamic";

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

export async function POST(request: Request) {
  const ip = getClientIp(request);
  const rl = checkRateLimit(`orders:${ip}`, { limit: 15, windowMs: 60_000 });
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many order attempts. Please wait a minute." },
      { status: 429 }
    );
  }

  // Mandatory login check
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

    if (!customer_name?.trim() || !phone?.trim()) {
      return NextResponse.json(
        { error: "Full name and phone number are required" },
        { status: 400 }
      );
    }

    if (
      !address ||
      !address.street?.trim() ||
      !address.city?.trim() ||
      !address.state?.trim() ||
      !address.pincode?.trim()
    ) {
      return NextResponse.json(
        {
          error:
            "Complete delivery address (street, city, state, pincode) is required",
        },
        { status: 400 }
      );
    }

    if (!Array.isArray(items) || items.length === 0) {
      return NextResponse.json(
        { error: "Your cart is empty" },
        { status: 400 }
      );
    }

    const sanitizedItems = items.map((item: any) => ({
      productId: String(item.productId || item.id || ""),
      slug: String(item.slug || ""),
      name: String(item.name || "Product"),
      weight: String(item.weight || "Default"),
      price: Number(item.price) || 0,
      quantity: Math.max(1, Number(item.quantity) || 1),
      image: String(item.image || ""),
    }));

    const subtotalAmount = sanitizedItems.reduce(
      (sum, item) => sum + item.price * item.quantity,
      0
    );

    // Server-side coupon validation
    let appliedCouponCode: string | null = null;
    let discountAmount = 0;
    if (coupon_code && typeof coupon_code === "string" && coupon_code.trim()) {
      const cleanCode = coupon_code.trim().toUpperCase();
      const couponSnap = await getDocs(
        query(
          collection(db, "coupons"),
          where("code", "==", cleanCode),
          limit(1)
        )
      );
      if (!couponSnap.empty) {
        const coupon = couponSnap.docs[0].data();
        const minAmt = Number(coupon.min_order_amount) || 0;
        const notExpired =
          !coupon.expires_at ||
          new Date(coupon.expires_at).setHours(23, 59, 59, 999) >= Date.now();
        if (
          coupon.is_active !== false &&
          notExpired &&
          subtotalAmount >= minAmt
        ) {
          appliedCouponCode = cleanCode;
          const val = Number(coupon.discount_value) || 0;
          discountAmount =
            coupon.discount_type === "fixed"
              ? Math.min(subtotalAmount, val)
              : Math.min(
                  subtotalAmount,
                  Math.round((subtotalAmount * val) / 100)
                );
        }
      }
    }

    // Server-side delivery calculation
    const settingsSnap = await getDoc(doc(db, "site_settings", "homepage"));
    const settings = settingsSnap.exists() ? settingsSnap.data() : {};
    const freeThreshold = Number(settings.free_delivery_threshold ?? 1000);
    const standardDelivery = Number(settings.delivery_charge ?? 60);
    const discountedSubtotal = Math.max(0, subtotalAmount - discountAmount);
    const deliveryCharge =
      freeThreshold === 0 || discountedSubtotal >= freeThreshold
        ? 0
        : standardDelivery;

    const totalAmount = discountedSubtotal + deliveryCharge;

    const cleanAddress = {
      street: address.street.trim(),
      city: address.city.trim(),
      state: address.state.trim(),
      pincode: address.pincode.trim(),
      landmark: address.landmark?.trim() || "",
    };

    const orderPayload = {
      user_id: customer.uid,
      customer_name: customer_name.trim(),
      phone: phone.trim(),
      email: email?.trim() || customer.email || "",
      address: cleanAddress,
      notes: notes?.trim() || "",
      items: sanitizedItems,
      total_items: sanitizedItems.reduce((s, i) => s + i.quantity, 0),
      subtotal_amount: subtotalAmount,
      coupon_code: appliedCouponCode,
      discount_amount: discountAmount,
      delivery_charge: deliveryCharge,
      total_amount: totalAmount,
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

    // Auto-generate GST Invoice for this order
    try {
      const billingSnap = await getDoc(doc(db, "site_settings", "billing"));
      const billingSettings = billingSnap.exists()
        ? { ...DEFAULT_BILLING_SETTINGS, ...billingSnap.data() }
        : DEFAULT_BILLING_SETTINGS;

      const prefix = billingSettings.invoice_prefix || "INV-";
      const invoiceNumber = `${prefix}${orderId}`;
      const gstCalc = computeGstInvoiceTotals({
        items: sanitizedItems.map((i) => ({
          name: i.name,
          weight: i.weight,
          hsn: billingSettings.default_hsn || "0910",
          quantity: i.quantity,
          rate: i.price,
          gst_rate: Number(billingSettings.default_gst_rate ?? 5),
        })),
        customerState: cleanAddress.state,
        companyState: billingSettings.state,
        taxInclusive: billingSettings.tax_inclusive !== false,
        defaultHsn: billingSettings.default_hsn,
        defaultGstRate: Number(billingSettings.default_gst_rate ?? 5),
        discountAmount,
        deliveryCharge,
      });

      await setDoc(doc(db, "invoices", invoiceNumber), {
        invoice_number: invoiceNumber,
        order_id: orderId,
        user_id: customer.uid,
        source: "auto",
        payment_status: "unpaid",
        customer_name: orderPayload.customer_name,
        customer_phone: orderPayload.phone,
        customer_email: orderPayload.email,
        customer_gstin: "",
        customer_state: cleanAddress.state,
        customer_address: cleanAddress,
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

    // Optionally save address to customer profile
    if (save_address) {
      try {
        const profRef = doc(db, "customer_profiles", customer.uid);
        const profSnap = await getDoc(profRef);
        const existing: any[] = profSnap.exists()
          ? profSnap.data().addresses || []
          : [];
        const alreadyExists = existing.some(
          (a) =>
            a.street === cleanAddress.street &&
            a.pincode === cleanAddress.pincode
        );
        if (!alreadyExists) {
          await setDoc(
            profRef,
            {
              uid: customer.uid,
              email: customer.email,
              addresses: [
                {
                  id: String(Date.now()),
                  label: "Saved Address",
                  name: customer_name.trim(),
                  phone: phone.trim(),
                  ...cleanAddress,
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
