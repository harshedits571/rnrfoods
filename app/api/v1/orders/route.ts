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

    const cleanName = typeof customer_name === "string" ? customer_name.trim() : "";
    const cleanPhone = typeof phone === "string" ? phone.trim() : "";
    const cleanEmail = typeof email === "string" ? email.trim() : "";
    const phoneDigits = cleanPhone.replace(/\D/g, "");

    if (!cleanName || cleanName.length > 100 || phoneDigits.length < 10 || phoneDigits.length > 15) {
      return NextResponse.json(
        { error: "Valid full name and 10-15 digit phone number are required" },
        { status: 400 }
      );
    }

    if (cleanEmail && (cleanEmail.length > 150 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail))) {
      return NextResponse.json(
        { error: "Please enter a valid email address" },
        { status: 400 }
      );
    }

    const street = typeof address?.street === "string" ? address.street.trim() : "";
    const city = typeof address?.city === "string" ? address.city.trim() : "";
    const state = typeof address?.state === "string" ? address.state.trim() : "";
    const pincode = typeof address?.pincode === "string" ? address.pincode.trim() : "";
    const landmark = typeof address?.landmark === "string" ? address.landmark.trim().slice(0, 200) : "";

    if (
      !street || street.length > 250 ||
      !city || city.length > 100 ||
      !state || state.length > 100 ||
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

    if (!Array.isArray(items) || items.length === 0 || items.length > 50) {
      return NextResponse.json(
        { error: "Your cart must contain between 1 and 50 items" },
        { status: 400 }
      );
    }

    // Verify item quantities and authoritative prices from Firestore
    const sanitizedItems: {
      productId: string;
      slug: string;
      name: string;
      weight: string;
      price: number;
      quantity: number;
      image: string;
    }[] = [];

    for (const item of items) {
      const productId = String(item?.productId || item?.id || "").trim();
      const slug = String(item?.slug || "").trim();
      const weight = String(item?.weight || "Default").trim();
      const quantity = Number(item?.quantity);

      if (!productId || !Number.isInteger(quantity) || quantity < 1 || quantity > 100) {
        return NextResponse.json(
          { error: "Invalid item or quantity in cart" },
          { status: 400 }
        );
      }

      let verifiedPrice = 0;
      let verifiedName = String(item?.name || "Product").trim().slice(0, 150);
      let verifiedImage = String(item?.image || "").trim().slice(0, 500);

      if (productId.startsWith("combo-")) {
        const comboId = productId.slice(6);
        const comboSnap = await getDoc(doc(db, "combos", comboId));
        if (!comboSnap.exists()) {
          return NextResponse.json(
            { error: `Combo item "${verifiedName}" is no longer available` },
            { status: 400 }
          );
        }
        const comboData = comboSnap.data();
        verifiedPrice = Number(comboData.combo_price);
        if (comboData.name) verifiedName = `${String(comboData.name)} (Combo)`;
        if (comboData.image_url) verifiedImage = String(comboData.image_url);
      } else {
        const prodSnap = await getDoc(doc(db, "products", productId));
        if (!prodSnap.exists()) {
          return NextResponse.json(
            { error: `Product "${verifiedName}" was not found` },
            { status: 400 }
          );
        }
        const prodData = prodSnap.data();
        const variants: any[] = Array.isArray(prodData.variants) ? prodData.variants : [];
        const matchedVariant =
          variants.find(
            (v) => String(v?.weight || "").trim().toLowerCase() === weight.toLowerCase()
          ) || (variants.length === 1 ? variants[0] : null);

        verifiedPrice = matchedVariant
          ? Number(matchedVariant.price)
          : Number(prodData.price);
        if (prodData.name) verifiedName = String(prodData.name);
        if (!verifiedImage && Array.isArray(prodData.images) && prodData.images[0]) {
          verifiedImage = String(prodData.images[0]);
        }
      }

      if (!Number.isFinite(verifiedPrice) || verifiedPrice <= 0) {
        return NextResponse.json(
          { error: `Invalid price for "${verifiedName}"` },
          { status: 400 }
        );
      }

      sanitizedItems.push({
        productId,
        slug,
        name: verifiedName,
        weight,
        price: verifiedPrice,
        quantity,
        image: verifiedImage,
      });
    }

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
      street,
      city,
      state,
      pincode,
      landmark,
    };

    const cleanNotes = typeof notes === "string" ? notes.trim().slice(0, 500) : "";

    const orderPayload = {
      user_id: customer.uid,
      customer_name: cleanName,
      phone: cleanPhone,
      email: cleanEmail || customer.email || "",
      address: cleanAddress,
      notes: cleanNotes,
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
                  name: cleanName,
                  phone: cleanPhone,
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
