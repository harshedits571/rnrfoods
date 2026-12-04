import { NextResponse } from "next/server";
import { doc, getDoc, setDoc } from "firebase/firestore";
import { db } from "@/lib/firebase/config";
import { verifyCustomerFromRequest } from "@/lib/firebase/auth-server";
import { checkRateLimit, getClientIp, rateLimitResponse } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const ip = getClientIp(request);
  const rl = checkRateLimit(`get-profile:${ip}`, { limit: 30, windowMs: 60_000 });
  if (!rl.allowed) return rateLimitResponse(rl.retryAfterSeconds);

  const customer = await verifyCustomerFromRequest(request);
  if (!customer) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const snap = await getDoc(doc(db, "customer_profiles", customer.uid));
    if (!snap.exists()) {
      return NextResponse.json({ addresses: [] });
    }
    return NextResponse.json({
      addresses: snap.data().addresses || [],
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Failed to load profile" },
      { status: 500 }
    );
  }
}

export async function PUT(request: Request) {
  const ip = getClientIp(request);
  const rl = checkRateLimit(`put-profile:${ip}`, { limit: 15, windowMs: 60_000 });
  if (!rl.allowed) return rateLimitResponse(rl.retryAfterSeconds);

  const customer = await verifyCustomerFromRequest(request);
  if (!customer) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await request.json();
    if (!Array.isArray(body?.addresses)) {
      return NextResponse.json(
        { error: "Invalid addresses format" },
        { status: 400 }
      );
    }
    const str = (v: unknown, max: number) =>
      typeof v === "string" ? v.trim().slice(0, max) : "";
    const addresses = body.addresses.slice(0, 10).map((a: any) => ({
      id: str(a?.id, 60) || String(Date.now()),
      label: str(a?.label, 40) || "Home",
      name: str(a?.name, 100),
      phone: str(a?.phone, 20),
      street: str(a?.street, 250),
      city: str(a?.city, 100),
      state: str(a?.state, 100),
      pincode: str(a?.pincode, 10),
      landmark: str(a?.landmark, 200),
    }));
    await setDoc(
      doc(db, "customer_profiles", customer.uid),
      {
        uid: customer.uid,
        email: customer.email,
        addresses,
        updated_at: new Date().toISOString(),
      },
      { merge: true }
    );
    return NextResponse.json({ addresses });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Failed to update profile" },
      { status: 500 }
    );
  }
}
