import { NextResponse } from "next/server";
import { collection, getDocs, query, where } from "firebase/firestore";
import { db } from "@/lib/firebase/config";
import { verifyCustomerFromRequest } from "@/lib/firebase/auth-server";
import { checkRateLimit, getClientIp, rateLimitResponse } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const ip = getClientIp(request);
  const rl = checkRateLimit(`my-orders:${ip}`, { limit: 30, windowMs: 60_000 });
  if (!rl.allowed) return rateLimitResponse(rl.retryAfterSeconds);

  const customer = await verifyCustomerFromRequest(request);
  if (!customer) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { searchParams } = new URL(request.url);
    const category = searchParams.get("category") || "active"; // active | completed | cancelled | all
    const page = Math.max(1, Number(searchParams.get("page") || 1));
    const pageSize = Math.min(25, Math.max(5, Number(searchParams.get("limit") || 10)));

    const snap = await getDocs(
      query(collection(db, "orders"), where("user_id", "==", customer.uid))
    );

    const allOrders = snap.docs
      .map((d) => ({ id: d.id, ...d.data() }) as any)
      .sort((a, b) =>
        String(b.created_at || "").localeCompare(String(a.created_at || ""))
      );

    const counts = {
      active: allOrders.filter((o) =>
        [
          "pending",
          "confirmed",
          "packed",
          "ready_for_dispatch",
          "dispatched",
        ].includes(o.status)
      ).length,
      completed: allOrders.filter((o) => o.status === "delivered").length,
      cancelled: allOrders.filter((o) => o.status === "cancelled").length,
      all: allOrders.length,
    };

    let filtered = allOrders;
    if (category === "active") {
      filtered = allOrders.filter((o) =>
        [
          "pending",
          "confirmed",
          "packed",
          "ready_for_dispatch",
          "dispatched",
        ].includes(o.status)
      );
    } else if (category === "completed") {
      filtered = allOrders.filter((o) => o.status === "delivered");
    } else if (category === "cancelled") {
      filtered = allOrders.filter((o) => o.status === "cancelled");
    }

    const start = (page - 1) * pageSize;
    const paginated = filtered.slice(start, start + pageSize);
    const hasMore = start + pageSize < filtered.length;

    return NextResponse.json({
      orders: paginated,
      counts,
      hasMore,
      totalFiltered: filtered.length,
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Failed to load orders" },
      { status: 500 }
    );
  }
}
