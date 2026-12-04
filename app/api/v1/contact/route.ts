import { NextResponse } from 'next/server';
import { addDoc, collection } from 'firebase/firestore';
import { db } from '@/lib/firebase/config';
import { checkRateLimit, getClientIp } from '@/lib/rate-limit';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const ip = getClientIp(request);
  const rl = checkRateLimit(`contact:${ip}`, { limit: 10, windowMs: 60_000 });
  if (!rl.allowed) {
    return NextResponse.json(
      { error: 'Too many requests. Please wait a minute.' },
      { status: 429 }
    );
  }
  try {
    const body = await request.json();
    const name = typeof body?.name === "string" ? body.name.trim() : "";
    const phone = typeof body?.phone === "string" ? body.phone.trim() : "";
    const email = typeof body?.email === "string" ? body.email.trim() : "";
    const subject = typeof body?.subject === "string" ? body.subject.trim() : "";
    const message = typeof body?.message === "string" ? body.message.trim() : "";

    const phoneDigits = phone.replace(/\D/g, "");
    if (!name || name.length > 100 || phoneDigits.length < 10 || phoneDigits.length > 15 || message.length < 3 || message.length > 2000) {
      return NextResponse.json(
        { error: 'Please provide a valid name, 10-15 digit phone number, and message (3-2000 characters)' },
        { status: 400 }
      );
    }

    if (email && (email.length > 150 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) {
      return NextResponse.json(
        { error: 'Please provide a valid email address' },
        { status: 400 }
      );
    }

    const payload = {
      name,
      phone,
      email,
      subject: (subject || 'General Inquiry').slice(0, 150),
      message,
      is_read: false,
      created_at: new Date().toISOString(),
    };

    const docRef = await addDoc(collection(db, 'contact_queries'), payload);
    return NextResponse.json(
      { success: true, data: { id: docRef.id, ...payload } },
      { status: 201 }
    );
  } catch (err: any) {
    console.error('Contact API error:', err);
    return NextResponse.json({ error: err.message || 'Internal Server Error' }, { status: 500 });
  }
}
