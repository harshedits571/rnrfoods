import { NextResponse } from "next/server";
import { addDoc, collection, doc, getDoc } from "firebase/firestore";
import { db } from "@/lib/firebase/config";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

const escHtml = (v: unknown) =>
  String(v ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");

async function sendTelegramBulkAlert(payload: Record<string, any>) {
  try {
    const settingsSnap = await getDoc(doc(db, "site_settings", "homepage"));
    const settings = settingsSnap.exists() ? settingsSnap.data() : {};
    const botToken =
      settings.telegram_bot_token || process.env.TELEGRAM_BOT_TOKEN;
    const chatId = settings.telegram_chat_id || process.env.TELEGRAM_CHAT_ID;
    if (!botToken || !chatId) return;

    const text = [
      `📦 <b>NEW BULK INQUIRY — RNRFoods</b>`,
      `━━━━━━━━━━━━━━━━━━`,
      `👤 <b>Contact:</b> ${escHtml(payload.contact_name)}`,
      payload.business_name
        ? `🏢 <b>Business:</b> ${escHtml(payload.business_name)}`
        : null,
      `📞 <b>Phone:</b> <code>${escHtml(payload.phone)}</code>`,
      payload.email ? `✉️ <b>Email:</b> ${escHtml(payload.email)}` : null,
      payload.city ? `📍 <b>City:</b> ${escHtml(payload.city)}` : null,
      ``,
      `🌶️ <b>REQUIREMENT</b>`,
      `• <b>Products:</b> ${escHtml(payload.products_needed)}`,
      payload.estimated_quantity
        ? `• <b>Est. Quantity:</b> ${escHtml(payload.estimated_quantity)}`
        : null,
      payload.message ? `\n📝 <i>${escHtml(payload.message)}</i>` : null,
    ]
      .filter((l) => l !== null)
      .join("\n");

    await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: chatId, text, parse_mode: "HTML" }),
    });
  } catch {
    // non-blocking
  }
}

export async function POST(request: Request) {
  const ip = getClientIp(request);
  const rl = checkRateLimit(`bulk:${ip}`, { limit: 10, windowMs: 60_000 });
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many requests. Please try again shortly." },
      { status: 429 }
    );
  }

  try {
    const body = await request.json();
    const str = (v: unknown, max: number) =>
      typeof v === "string" ? v.trim().slice(0, max) : "";

    const business_name = str(body?.business_name, 150);
    const contact_name = str(body?.contact_name, 100);
    const phone = str(body?.phone, 20);
    const email = str(body?.email, 150);
    const city = str(body?.city, 100);
    const products_needed = str(body?.products_needed, 500);
    const estimated_quantity = str(body?.estimated_quantity, 100);
    const message = str(body?.message, 2000);

    const phoneDigits = phone.replace(/\D/g, "");
    if (!contact_name || phoneDigits.length < 10 || phoneDigits.length > 15 || !products_needed) {
      return NextResponse.json(
        { error: "Valid contact name, 10-15 digit phone, and products needed are required" },
        { status: 400 }
      );
    }

    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return NextResponse.json(
        { error: "Please provide a valid email address" },
        { status: 400 }
      );
    }

    const payload = {
      business_name,
      contact_name,
      phone,
      email,
      city,
      products_needed,
      estimated_quantity,
      message,
      status: "new",
      created_at: new Date().toISOString(),
    };

    const docRef = await addDoc(collection(db, "bulk_inquiries"), payload);
    await sendTelegramBulkAlert(payload);

    return NextResponse.json(
      { success: true, id: docRef.id, data: payload },
      { status: 201 }
    );
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Failed to submit bulk inquiry" },
      { status: 500 }
    );
  }
}
