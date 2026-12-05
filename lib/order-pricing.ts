import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  where,
} from "firebase/firestore";
import { db } from "@/lib/firebase/config";

export type SanitizedOrderItem = {
  productId: string;
  slug: string;
  name: string;
  weight: string;
  price: number;
  quantity: number;
  image: string;
};

export async function calculateVerifiedOrderPricing(params: {
  items: unknown;
  coupon_code?: unknown;
}): Promise<
  | {
      ok: true;
      sanitizedItems: SanitizedOrderItem[];
      subtotalAmount: number;
      appliedCouponCode: string | null;
      discountAmount: number;
      deliveryCharge: number;
      totalAmount: number;
    }
  | { ok: false; error: string }
> {
  const { items, coupon_code } = params;
  if (!Array.isArray(items) || items.length === 0 || items.length > 50) {
    return {
      ok: false,
      error: "Your cart must contain between 1 and 50 items",
    };
  }

  const sanitizedItems: SanitizedOrderItem[] = [];
  const norm = (val: unknown) =>
    String(val ?? "").replace(/\s+/g, "").toLowerCase();

  for (const item of items) {
    const productId = String((item as any)?.productId || (item as any)?.id || "").trim();
    const slug = String((item as any)?.slug || "").trim();
    const weight = String((item as any)?.weight || "Default").trim();
    const quantity = Number((item as any)?.quantity);

    if (
      !productId ||
      productId.includes("/") ||
      !Number.isInteger(quantity) ||
      quantity < 1 ||
      quantity > 100
    ) {
      return { ok: false, error: "Invalid item or quantity in cart" };
    }

    let verifiedPrice = 0;
    let verifiedName = String((item as any)?.name || "Product").trim().slice(0, 150);
    let verifiedImage = String((item as any)?.image || "").trim().slice(0, 500);

    if (productId.startsWith("combo-")) {
      const comboId = productId.slice(6);
      const comboSnap = await getDoc(doc(db, "combos", comboId));
      if (!comboSnap.exists()) {
        return {
          ok: false,
          error: `Combo item "${verifiedName}" is no longer available`,
        };
      }
      const comboData = comboSnap.data();
      verifiedPrice = Number(comboData.combo_price);
      if (comboData.name) verifiedName = `${String(comboData.name)} (Combo)`;
      if (comboData.image_url) verifiedImage = String(comboData.image_url);
    } else {
      const prodSnap = await getDoc(doc(db, "products", productId));
      if (!prodSnap.exists()) {
        return { ok: false, error: `Product "${verifiedName}" was not found` };
      }
      const prodData = prodSnap.data();
      const variants: any[] = Array.isArray(prodData.variants)
        ? prodData.variants
        : [];
      const targetWeight = norm(weight);
      const matchedVariant =
        variants.find((v) => {
          const vw = norm(v?.weight || v?.size || v?.label);
          return vw && vw === targetWeight;
        }) || (variants.length === 1 ? variants[0] : null);

      verifiedPrice = matchedVariant
        ? Number(matchedVariant.price)
        : Number(prodData.price ?? variants[0]?.price);
      if (prodData.name) verifiedName = String(prodData.name);
      if (!verifiedImage && Array.isArray(prodData.images) && prodData.images[0]) {
        verifiedImage = String(prodData.images[0]);
      }
    }

    if (!Number.isFinite(verifiedPrice) || verifiedPrice <= 0) {
      return { ok: false, error: `Invalid price for "${verifiedName}"` };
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

  let appliedCouponCode: string | null = null;
  let discountAmount = 0;
  if (coupon_code && typeof coupon_code === "string" && coupon_code.trim()) {
    const cleanCode = coupon_code.trim().toUpperCase().slice(0, 50);
    const couponSnap = await getDocs(
      query(collection(db, "coupons"), where("code", "==", cleanCode), limit(1))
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
            : Math.min(subtotalAmount, Math.round((subtotalAmount * val) / 100));
      }
    }
  }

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

  return {
    ok: true,
    sanitizedItems,
    subtotalAmount,
    appliedCouponCode,
    discountAmount,
    deliveryCharge,
    totalAmount,
  };
}
