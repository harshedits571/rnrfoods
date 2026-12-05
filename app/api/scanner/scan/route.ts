import { NextResponse } from "next/server";
import { collection, doc, getDoc, getDocs, updateDoc } from "firebase/firestore";
import { db } from "@/lib/admin/firebase/config";
import { findProductVariantByBarcode } from "@/lib/admin/barcode";
import { getScanSession, type ScanEvent } from "@/lib/admin/scanner-store";
import { checkRateLimit, getClientIp, rateLimitResponse } from "@/lib/rate-limit";

export async function POST(request: Request) {
  const ip = getClientIp(request);
  const rl = checkRateLimit(`scanner-scan:${ip}`, { limit: 120, windowMs: 60_000 });
  if (!rl.allowed) return rateLimitResponse(rl.retryAfterSeconds);

  try {
    const { sessionId, pairKey, code, quantity, forceConfirm } =
      await request.json();
    if (!sessionId || !pairKey || !code) {
      return NextResponse.json(
        { error: "Missing sessionId, pairKey, or code" },
        { status: 400 }
      );
    }

    const session = getScanSession(String(sessionId));
    if (!session) {
      return NextResponse.json(
        { error: "Scan session expired or not found" },
        { status: 404 }
      );
    }

    if (session.pair_key !== pairKey) {
      return NextResponse.json({ error: "Invalid pairing key" }, { status: 403 });
    }

    const trimmedCode = String(code).trim();
    const eventId = `evt_${Date.now().toString(36)}_${Math.random()
      .toString(36)
      .slice(2, 6)}`;

    // Handle Box Delivery Label QR scan (supports /box/<id> URL, RNR-BOX:<id>, or legacy JSON)
    let boxOrderId: string | null = null;
    if (trimmedCode.startsWith("{")) {
      try {
        const parsed = JSON.parse(trimmedCode);
        if (parsed?.type === "RNR_BOX" && parsed?.orderId) {
          boxOrderId = String(parsed.orderId);
        }
      } catch {
        // not JSON
      }
    } else if (/^RNR-BOX:(.+)$/i.test(trimmedCode)) {
      boxOrderId = trimmedCode.replace(/^RNR-BOX:/i, "").trim();
    } else {
      const boxUrlMatch = trimmedCode.match(/\/box\/([A-Za-z0-9_-]+)/);
      if (boxUrlMatch?.[1]) {
        boxOrderId = boxUrlMatch[1];
      }
    }

    if (
      boxOrderId &&
      (session.mode === "box_dispatch" || session.mode === "pack_verify")
    ) {
      const orderRef = doc(db, "orders", boxOrderId);
      const orderSnap = await getDoc(orderRef);
      if (!orderSnap.exists()) {
        return NextResponse.json(
          { error: `Order #${boxOrderId} not found` },
          { status: 404 }
        );
      }
      const orderData = orderSnap.data();
      if (
        orderData.status === "ready_for_dispatch" ||
        orderData.status === "dispatched" ||
        orderData.status === "delivered"
      ) {
        const msg = `ALREADY READY/DISPATCHED! Box #${boxOrderId} (${orderData.customer_name || ""}) was already scanned.`;
        const dupEvent: ScanEvent = {
          id: eventId,
          code: boxOrderId,
          product_id: boxOrderId,
          product_name: String(orderData.customer_name || ""),
          weight_label: "",
          price: Number(orderData.total_amount) || 0,
          stock_quantity: 0,
          variant_index: 0,
          quantity: Number(orderData.total_items) || 1,
          mode: session.mode,
          verify_status: "overpacked",
          message: msg,
          created_at: new Date().toISOString(),
        };
        session.events.push(dupEvent);
        return NextResponse.json(
          { ok: false, verifyStatus: "overpacked", error: msg, item: dupEvent },
          { status: 409 }
        );
      }

      const now = new Date().toISOString();
      await updateDoc(orderRef, {
        status: "ready_for_dispatch",
        ready_for_dispatch_at: now,
      });

      const totalUnits = Array.isArray(orderData.items)
        ? orderData.items.reduce(
            (s: number, it: any) => s + (Number(it.quantity) || 1),
            0
          )
        : Number(orderData.total_items) || 1;

      const msg = `Ready for Delivery: #${boxOrderId} — ${orderData.customer_name || "Customer"} (${totalUnits} pcs)`;
      const boxEvent: ScanEvent = {
        id: eventId,
        code: boxOrderId,
        product_id: boxOrderId,
        product_name: String(orderData.customer_name || "Customer"),
        weight_label: `${totalUnits} pcs`,
        price: Number(orderData.total_amount) || 0,
        stock_quantity: 0,
        variant_index: 0,
        quantity: totalUnits,
        mode: session.mode,
        verify_status: "box_dispatched",
        message: msg,
        created_at: now,
      };
      session.events.push(boxEvent);
      return NextResponse.json({
        ok: true,
        eventId,
        verifyStatus: "box_dispatched",
        item: boxEvent,
      });
    }

    if (session.mode === "box_dispatch") {
      return NextResponse.json(
        {
          error:
            "Please scan a Box Delivery Label QR code (not a product barcode).",
        },
        { status: 422 }
      );
    }

    if (session.mode === "capture") {
      const eventPayload: ScanEvent = {
        id: eventId,
        code: trimmedCode,
        product_id: "",
        product_name: "Captured Barcode",
        weight_label: "",
        price: 0,
        stock_quantity: 0,
        variant_index: 0,
        quantity: 1,
        mode: "capture",
        created_at: new Date().toISOString(),
      };
      session.events.push(eventPayload);
      return NextResponse.json({
        ok: true,
        eventId,
        item: eventPayload,
      });
    }

    const prodSnap = await getDocs(collection(db, "products"));
    const products = prodSnap.docs.map((d) => ({
      id: d.id,
      name: String(d.data().name ?? ""),
      slug: String(d.data().slug ?? ""),
      variants: Array.isArray(d.data().variants) ? d.data().variants : [],
    }));

    const match = findProductVariantByBarcode(products, trimmedCode);
    if (!match) {
      return NextResponse.json(
        { error: `No product found for barcode: ${trimmedCode}` },
        { status: 404 }
      );
    }

    const qty = Math.max(1, parseInt(String(quantity ?? "1"), 10) || 1);

    if (session.mode === "pack_verify") {
      const expected = Array.isArray(session.expected_items)
        ? session.expected_items
        : [];
      const orderLabel = session.active_order_id
        ? `#${session.active_order_id}`
        : "active order";

      const norm = (s: string) => s.trim().toLowerCase();
      const targetIdx = expected.findIndex(
        (ei) =>
          (ei.productId && ei.productId === match.product.id && norm(ei.weight) === norm(match.variant.weight_label)) ||
          (norm(ei.name) === norm(match.product.name) && norm(ei.weight) === norm(match.variant.weight_label))
      );

      if (targetIdx === -1) {
        const msg = `WRONG ITEM! ${match.product.name} (${match.variant.weight_label}) is NOT in ${orderLabel}`;
        const errEvent: ScanEvent = {
          id: eventId,
          code: match.barcode,
          product_id: match.product.id,
          product_name: match.product.name,
          weight_label: match.variant.weight_label,
          price: Number(match.variant.price) || 0,
          stock_quantity: Number(match.variant.stock_quantity) || 0,
          variant_index: match.variantIndex,
          quantity: qty,
          mode: "pack_verify",
          verify_status: "wrong_item",
          message: msg,
          created_at: new Date().toISOString(),
        };
        session.events.push(errEvent);
        return NextResponse.json(
          { ok: false, verifyStatus: "wrong_item", error: msg, item: errEvent },
          { status: 422 }
        );
      }

      const targetItem = expected[targetIdx];
      if (targetItem.packed >= targetItem.quantity) {
        const msg = `ALREADY PACKED! ${match.product.name} (${match.variant.weight_label}) already has ${targetItem.packed}/${targetItem.quantity}`;
        const overEvent: ScanEvent = {
          id: eventId,
          code: match.barcode,
          product_id: match.product.id,
          product_name: match.product.name,
          weight_label: match.variant.weight_label,
          price: Number(match.variant.price) || 0,
          stock_quantity: Number(match.variant.stock_quantity) || 0,
          variant_index: match.variantIndex,
          quantity: qty,
          mode: "pack_verify",
          verify_status: "overpacked",
          message: msg,
          created_at: new Date().toISOString(),
        };
        session.events.push(overEvent);
        return NextResponse.json(
          { ok: false, verifyStatus: "overpacked", error: msg, item: overEvent },
          { status: 409 }
        );
      }

      const nextPacked = Math.min(targetItem.quantity, targetItem.packed + qty);
      const remaining = targetItem.quantity - targetItem.packed;

      // Multi-quantity prompt: if order requires > 1 unit remaining and not yet confirmed on phone
      if (remaining > 1 && !forceConfirm) {
        const promptItem: ScanEvent = {
          id: eventId,
          code: match.barcode,
          product_id: match.product.id,
          product_name: match.product.name,
          weight_label: match.variant.weight_label,
          price: Number(match.variant.price) || 0,
          stock_quantity: Number(match.variant.stock_quantity) || 0,
          variant_index: match.variantIndex,
          quantity: remaining,
          mode: "pack_verify",
          verify_status: "matched",
          message: `Order needs ${remaining} pcs of ${match.product.name} (${match.variant.weight_label})`,
          created_at: new Date().toISOString(),
        };
        return NextResponse.json({
          ok: true,
          needsQtyConfirm: true,
          required: targetItem.quantity,
          packed: targetItem.packed,
          remaining,
          item: promptItem,
        });
      }

      targetItem.packed = nextPacked;
      const msg = `Packed: ${match.product.name} (${match.variant.weight_label}) [${nextPacked}/${targetItem.quantity}]`;

      const okEvent: ScanEvent = {
        id: eventId,
        code: match.barcode,
        product_id: match.product.id,
        product_name: match.product.name,
        weight_label: match.variant.weight_label,
        price: Number(match.variant.price) || 0,
        stock_quantity: Number(match.variant.stock_quantity) || 0,
        variant_index: match.variantIndex,
        quantity: qty,
        mode: "pack_verify",
        verify_status: "matched",
        message: msg,
        created_at: new Date().toISOString(),
      };
      session.events.push(okEvent);
      return NextResponse.json({
        ok: true,
        eventId,
        verifyStatus: "matched",
        item: okEvent,
        packed: nextPacked,
        required: targetItem.quantity,
      });
    }

    const eventPayload: ScanEvent = {
      id: eventId,
      code: match.barcode,
      product_id: match.product.id,
      product_name: match.product.name,
      weight_label: match.variant.weight_label,
      price: Number(match.variant.price) || 0,
      stock_quantity: Number(match.variant.stock_quantity) || 0,
      variant_index: match.variantIndex,
      quantity: qty,
      mode: session.mode,
      created_at: new Date().toISOString(),
    };

    session.events.push(eventPayload);

    return NextResponse.json({
      ok: true,
      eventId,
      item: eventPayload,
    });
  } catch (error: any) {
    return NextResponse.json(
      { error: error?.message || "Failed to process scan" },
      { status: 500 }
    );
  }
}
