"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { onAuthStateChanged, type User } from "firebase/auth";
import { auth } from "@/lib/firebase/config";
import { useCartStore, type CartItem } from "@/lib/store/cartStore";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Loader2,
  MapPin,
  MessageSquare,
  Phone,
  ShieldCheck,
  ShoppingBag,
  Tag,
  Truck,
  User as UserIcon,
  X,
} from "lucide-react";
import { buildWhatsAppLink } from "@/lib/whatsapp";

type SavedAddress = {
  id: string;
  label?: string;
  name?: string;
  phone?: string;
  street: string;
  city: string;
  state: string;
  pincode: string;
  landmark?: string;
};

type ConfirmedOrder = {
  id: string;
  customer_name: string;
  phone: string;
  email: string;
  address: {
    street: string;
    city: string;
    state: string;
    pincode: string;
    landmark?: string;
  };
  items: CartItem[];
  subtotal_amount: number;
  discount_amount: number;
  delivery_charge: number;
  coupon_code?: string | null;
  total_amount: number;
};

export default function CheckoutPage() {
  const router = useRouter();
  const [isMounted, setIsMounted] = useState(false);
  const { items, clearCart, getTotalItems, getCartTotal } = useCartStore();

  const [user, setUser] = useState<User | null>(null);
  const [authChecking, setAuthChecking] = useState(true);

  const [savedAddresses, setSavedAddresses] = useState<SavedAddress[]>([]);
  const [saveAddress, setSaveAddress] = useState(true);
  const [acceptedPolicy, setAcceptedPolicy] = useState(false);

  const [customerName, setCustomerName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [street, setStreet] = useState("");
  const [city, setCity] = useState("");
  const [stateName, setStateName] = useState("");
  const [pincode, setPincode] = useState("");
  const [landmark, setLandmark] = useState("");
  const [notes, setNotes] = useState("");

  // Coupons & delivery
  const [freeThreshold, setFreeThreshold] = useState(1000);
  const [standardDelivery, setStandardDelivery] = useState(60);
  const [availableCoupons, setAvailableCoupons] = useState<
    {
      id: string;
      code: string;
      discount_type: "percentage" | "fixed";
      discount_value: number;
      min_order_amount: number;
      description?: string;
    }[]
  >([]);
  const [showCoupons, setShowCoupons] = useState(false);
  const [couponInput, setCouponInput] = useState("");
  const [appliedCoupon, setAppliedCoupon] = useState<{
    code: string;
    discount_amount: number;
    description?: string;
  } | null>(null);
  const [couponLoading, setCouponLoading] = useState(false);
  const [couponError, setCouponError] = useState<string | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [upiEnabled, setUpiEnabled] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState<"cod" | "youpi">("cod");
  const [confirmedOrder, setConfirmedOrder] = useState<ConfirmedOrder | null>(
    null
  );

  useEffect(() => {
    setIsMounted(true);

    fetch("/api/v1/site-settings", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => {
        if (d && !d.error) {
          setFreeThreshold(Number(d.free_delivery_threshold ?? 1000));
          setStandardDelivery(Number(d.delivery_charge ?? 60));
          setUpiEnabled(Boolean(d.upi_enabled));
        }
      })
      .catch(() => { });

    fetch("/api/v1/coupons")
      .then((r) => r.json())
      .then((d) => {
        if (Array.isArray(d)) setAvailableCoupons(d);
      })
      .catch(() => { });

    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      setUser(currentUser);
      setAuthChecking(false);

      if (!currentUser) {
        router.replace("/login?next=/checkout");
        return;
      }

      if (currentUser.displayName) {
        setCustomerName((prev) => prev || currentUser.displayName || "");
      }
      if (currentUser.email) {
        setEmail((prev) => prev || currentUser.email || "");
      }

      try {
        const token = await currentUser.getIdToken();
        const res = await fetch("/api/v1/profile", {
          headers: { Authorization: `Bearer ${token}` },
        });
        const data = await res.json();
        if (res.ok && Array.isArray(data.addresses) && data.addresses.length > 0) {
          setSavedAddresses(data.addresses);
          const first = data.addresses[0];
          setCustomerName((p) => p || first.name || "");
          setPhone((p) => p || first.phone || "");
          setStreet((p) => p || first.street || "");
          setCity((p) => p || first.city || "");
          setStateName((p) => p || first.state || "");
          setPincode((p) => p || first.pincode || "");
          setLandmark((p) => p || first.landmark || "");
        }
      } catch {
        // ignore
      }
    });

    return () => unsubscribe();
  }, [router]);

  if (!isMounted || authChecking) {
    return (
      <div className="min-h-screen bg-white pt-24 flex items-center justify-center">
        <div className="w-8 h-8 border-2 border-[#111111] border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (!user) {
    return null;
  }

  const totalItems = getTotalItems();
  const subtotal = getCartTotal();
  const discountAmount = appliedCoupon?.discount_amount || 0;
  const discountedSubtotal = Math.max(0, subtotal - discountAmount);
  const deliveryCharge =
    freeThreshold === 0 || discountedSubtotal >= freeThreshold
      ? 0
      : standardDelivery;
  const finalTotal = discountedSubtotal + deliveryCharge;
  const amountForFreeDelivery = Math.max(0, freeThreshold - discountedSubtotal);

  const handleApplyCoupon = async (overrideCode?: string) => {
    setCouponError(null);
    const codeToUse = (overrideCode ?? couponInput).trim();
    if (!codeToUse) return;
    setCouponLoading(true);
    try {
      const res = await fetch("/api/v1/coupons/validate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: codeToUse, subtotal }),
      });
      const data = await res.json();
      if (!res.ok) {
        setCouponError(data.error || "Invalid coupon");
        setAppliedCoupon(null);
      } else {
        setAppliedCoupon({
          code: data.code,
          discount_amount: data.discount_amount,
          description: data.description,
        });
        setCouponInput(data.code);
        setShowCoupons(false);
      }
    } catch {
      setCouponError("Could not validate coupon");
    } finally {
      setCouponLoading(false);
    }
  };

  const applySavedAddress = (addr: SavedAddress) => {
    if (addr.name) setCustomerName(addr.name);
    if (addr.phone) setPhone(addr.phone);
    setStreet(addr.street);
    setCity(addr.city);
    setStateName(addr.state);
    setPincode(addr.pincode);
    setLandmark(addr.landmark || "");
  };

  const handlePlaceOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!acceptedPolicy) {
      setError("Please accept the Terms of Sale, Privacy Policy, and Return Policy to place your order.");
      return;
    }
    setSubmitting(true);

    try {
      const token = await user.getIdToken();
      const orderBody = {
        customer_name: customerName,
        phone,
        email,
        address: {
          street,
          city,
          state: stateName,
          pincode,
          landmark,
        },
        notes,
        items,
        coupon_code: appliedCoupon?.code || null,
        save_address: saveAddress,
      };

      if (paymentMethod === "youpi") {
        const payRes = await fetch("/api/v1/youpi/create", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify(orderBody),
        });
        const payData = await payRes.json();
        if (!payRes.ok || !payData.checkoutUrl) {
          throw new Error(payData.error || "Could not start YOUPI payment");
        }
        window.location.href = payData.checkoutUrl;
        return;
      }

      const res = await fetch("/api/v1/orders", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(orderBody),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Could not place your order");
      }

      setConfirmedOrder({
        id: data.orderId,
        customer_name: customerName.trim(),
        phone: phone.trim(),
        email: email.trim(),
        address: {
          street: street.trim(),
          city: city.trim(),
          state: stateName.trim(),
          pincode: pincode.trim(),
          landmark: landmark.trim(),
        },
        items: [...items],
        subtotal_amount: data.data?.subtotal_amount ?? subtotal,
        discount_amount: data.data?.discount_amount ?? discountAmount,
        delivery_charge: data.data?.delivery_charge ?? deliveryCharge,
        coupon_code: data.data?.coupon_code ?? appliedCoupon?.code ?? null,
        total_amount: data.data?.total_amount ?? finalTotal,
      });
      clearCart();
    } catch (err: any) {
      setError(err?.message || "Something went wrong. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  if (confirmedOrder) {
    const waPhone = process.env.NEXT_PUBLIC_WHATSAPP_NUMBER || "919686496501";
    const itemLines = confirmedOrder.items
      .map(
        (i) =>
          `• ${i.name} (${i.weight}) x ${i.quantity} = ₹${i.price * i.quantity}`
      )
      .join("\n");
    const waMessage = `Hello, I just placed an order!\n\nOrder ID: #${confirmedOrder.id}\nName: ${confirmedOrder.customer_name}\nPhone: ${confirmedOrder.phone}\nAddress: ${confirmedOrder.address.street}, ${confirmedOrder.address.city}, ${confirmedOrder.address.state} - ${confirmedOrder.address.pincode}\n\nItems:\n${itemLines}\n\nTotal: ₹${confirmedOrder.total_amount}`;
    const waLink = buildWhatsAppLink(waPhone, waMessage);

    return (
      <div className="min-h-screen bg-white py-12 px-4 sm:px-8">
        <div className="max-w-2xl mx-auto border border-[#e5e5e5] bg-[#fafafa] p-8 sm:p-10">
          <div className="w-14 h-14 bg-emerald-50 border border-emerald-200 rounded-full flex items-center justify-center mb-5">
            <CheckCircle2 className="w-7 h-7 text-[#007d48]" />
          </div>

          <h1 className="font-display text-4xl uppercase tracking-tight text-[#111111]">
            Order Received!
          </h1>
          <p className="text-sm text-[#707072] mt-2">
            Thank you,{" "}
            <span className="font-semibold text-[#111111]">
              {confirmedOrder.customer_name}
            </span>
            . We have received your order details and will contact you shortly on{" "}
            <span className="font-semibold text-[#111111]">
              {confirmedOrder.phone}
            </span>{" "}
            to confirm delivery.
          </p>

          <div className="mt-6 bg-white border border-[#e5e5e5] p-5 space-y-3 text-xs">
            <div className="flex justify-between items-center border-b border-[#f0f0f0] pb-2.5">
              <span className="text-[#707072] uppercase tracking-wider font-semibold">
                Order ID
              </span>
              <span className="font-mono font-semibold text-[#111111]">
                #{confirmedOrder.id}
              </span>
            </div>
            <div>
              <span className="text-[#707072] uppercase tracking-wider font-semibold block mb-1">
                Delivery Address
              </span>
              <p className="text-[#111111]">
                {confirmedOrder.address.street}
                {confirmedOrder.address.landmark
                  ? `, ${confirmedOrder.address.landmark}`
                  : ""}
                , {confirmedOrder.address.city}, {confirmedOrder.address.state} -{" "}
                {confirmedOrder.address.pincode}
              </p>
            </div>
            <div className="border-t border-[#f0f0f0] pt-3 space-y-1.5">
              {confirmedOrder.items.map((item) => (
                <div key={item.id} className="flex justify-between text-[#111111]">
                  <span>
                    {item.name} ({item.weight}) × {item.quantity}
                  </span>
                  <span className="font-medium">
                    ₹{item.price * item.quantity}
                  </span>
                </div>
              ))}
              {confirmedOrder.discount_amount > 0 && (
                <div className="flex justify-between text-[#007d48]">
                  <span>Discount ({confirmedOrder.coupon_code})</span>
                  <span>-₹{confirmedOrder.discount_amount}</span>
                </div>
              )}
              <div className="flex justify-between text-[#707072]">
                <span>Delivery</span>
                <span>
                  {confirmedOrder.delivery_charge === 0
                    ? "FREE"
                    : `₹${confirmedOrder.delivery_charge}`}
                </span>
              </div>
              <div className="flex justify-between font-semibold text-sm text-[#111111] border-t border-[#e5e5e5] pt-2 mt-2">
                <span>Total Amount</span>
                <span>₹{confirmedOrder.total_amount}</span>
              </div>
            </div>
          </div>

          <div className="mt-6 flex flex-col sm:flex-row gap-3">
            <Link
              href="/account"
              className="flex-1 inline-flex items-center justify-center gap-2 bg-[#111111] hover:bg-black text-white text-xs font-medium h-12 rounded-full px-6 transition-all"
            >
              <span>Track Order in My Account</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
            <a
              href={waLink}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center justify-center gap-2 bg-white border border-[#cacacb] hover:bg-[#f5f5f5] text-[#111111] text-xs font-medium h-12 rounded-full px-6 transition-all"
            >
              <MessageSquare className="w-4 h-4" />
              <span>WhatsApp</span>
            </a>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-white pt-6 pb-20">
      {/* Header */}
      <div className="bg-[#f5f5f5] border-b border-[#e5e5e5] mb-8">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-8 lg:px-12 py-8 flex flex-col sm:flex-row sm:items-baseline justify-between gap-4">
          <div>
            <h1 className="font-display text-4xl sm:text-5xl uppercase tracking-tight text-[#111111] leading-none">
              Checkout
            </h1>
            <p className="text-xs text-[#707072] mt-1.5">
              Enter your contact and delivery details. No online payment required — we will call you to confirm.
            </p>
          </div>
          <Link
            href="/cart"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#111111] hover:underline"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Bag</span>
          </Link>
        </div>
      </div>

      <div className="max-w-[1440px] mx-auto px-4 sm:px-8 lg:px-12">
        {items.length === 0 ? (
          <div className="border border-[#cacacb] p-12 sm:p-16 text-center max-w-lg mx-auto mt-8">
            <div className="w-16 h-16 bg-[#f5f5f5] rounded-full flex items-center justify-center mx-auto mb-4">
              <ShoppingBag className="w-8 h-8 text-[#707072]" />
            </div>
            <h2 className="font-display text-3xl uppercase text-[#111111] mb-2">
              Your Bag is Empty
            </h2>
            <p className="text-xs text-[#707072] mb-6">
              Add some fresh spices to your bag before checking out.
            </p>
            <Link
              href="/products"
              className="inline-flex items-center gap-2 bg-[#111111] hover:bg-black text-white font-medium text-xs rounded-full px-8 py-3.5 transition-all"
            >
              <span>Explore Masalas</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        ) : (
          <form
            onSubmit={handlePlaceOrder}
            className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12"
          >
            {/* Left Column: Customer & Address Form */}
            <div className="lg:col-span-7 space-y-6">
              <div className="flex items-center justify-between bg-[#f5f5f5] border border-[#e5e5e5] px-4 py-3 text-xs">
                <div className="flex items-center gap-2 text-[#111111]">
                  <ShieldCheck className="w-4 h-4 text-[#007d48]" />
                  <span>
                    Signed in as{" "}
                    <span className="font-semibold">
                      {user.displayName || user.email}
                    </span>
                  </span>
                </div>
                <Link href="/account" className="font-semibold underline">
                  My Account
                </Link>
              </div>

              {savedAddresses.length > 0 && (
                <div className="border border-[#e5e5e5] p-4 space-y-2.5">
                  <p className="text-xs font-semibold uppercase tracking-wider text-[#111111]">
                    Use Saved Address
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {savedAddresses.map((addr) => (
                      <button
                        key={addr.id}
                        type="button"
                        onClick={() => applySavedAddress(addr)}
                        className="text-left p-3 border border-[#e5e5e5] hover:border-[#111111] bg-[#fafafa] text-xs transition"
                      >
                        <p className="font-semibold text-[#111111]">
                          {addr.name || "Saved Address"}
                        </p>
                        <p className="text-[#707072] truncate">
                          {addr.street}, {addr.city} - {addr.pincode}
                        </p>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {error && (
                <div className="p-3.5 bg-red-50 border border-red-200 text-xs text-[#d30005]">
                  {error}
                </div>
              )}

              {/* Contact Info */}
              <div className="border border-[#e5e5e5] p-6 space-y-4">
                <div className="flex items-center gap-2 pb-3 border-b border-[#e5e5e5]">
                  <UserIcon className="w-4 h-4 text-[#111111]" />
                  <h2 className="font-sans font-semibold text-sm uppercase tracking-wider text-[#111111]">
                    1. Customer Details
                  </h2>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-wider text-[#4b4b4d] mb-1.5">
                      Full Name *
                    </label>
                    <input
                      type="text"
                      required
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      placeholder="e.g. Rajesh Sharma"
                      className="w-full px-3.5 py-2.5 bg-[#fafafa] border border-[#d4d4d4] text-sm text-[#111111] focus:outline-none focus:border-[#111111] focus:bg-white transition"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-wider text-[#4b4b4d] mb-1.5">
                      Phone Number *
                    </label>
                    <div className="relative">
                      <Phone className="w-3.5 h-3.5 text-[#707072] absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="tel"
                        required
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="+91 98765 43210"
                        className="w-full pl-9 pr-3.5 py-2.5 bg-[#fafafa] border border-[#d4d4d4] text-sm text-[#111111] focus:outline-none focus:border-[#111111] focus:bg-white transition"
                      />
                    </div>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-[#4b4b4d] mb-1.5">
                    Email Address (Optional)
                  </label>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full px-3.5 py-2.5 bg-[#fafafa] border border-[#d4d4d4] text-sm text-[#111111] focus:outline-none focus:border-[#111111] focus:bg-white transition"
                  />
                </div>
              </div>

              {/* Delivery Address */}
              <div className="border border-[#e5e5e5] p-6 space-y-4">
                <div className="flex items-center gap-2 pb-3 border-b border-[#e5e5e5]">
                  <MapPin className="w-4 h-4 text-[#111111]" />
                  <h2 className="font-sans font-semibold text-sm uppercase tracking-wider text-[#111111]">
                    2. Delivery Address
                  </h2>
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-[#4b4b4d] mb-1.5">
                    House / Flat No., Building & Street Address *
                  </label>
                  <textarea
                    rows={2}
                    required
                    value={street}
                    onChange={(e) => setStreet(e.target.value)}
                    placeholder="e.g. Flat 302, Sai Krupa Residency, MG Road"
                    className="w-full px-3.5 py-2.5 bg-[#fafafa] border border-[#d4d4d4] text-sm text-[#111111] focus:outline-none focus:border-[#111111] focus:bg-white transition"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-wider text-[#4b4b4d] mb-1.5">
                      City *
                    </label>
                    <input
                      type="text"
                      required
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      placeholder="Nashik"
                      className="w-full px-3.5 py-2.5 bg-[#fafafa] border border-[#d4d4d4] text-sm text-[#111111] focus:outline-none focus:border-[#111111] focus:bg-white transition"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-wider text-[#4b4b4d] mb-1.5">
                      State *
                    </label>
                    <input
                      type="text"
                      required
                      value={stateName}
                      onChange={(e) => setStateName(e.target.value)}
                      placeholder="Maharashtra"
                      className="w-full px-3.5 py-2.5 bg-[#fafafa] border border-[#d4d4d4] text-sm text-[#111111] focus:outline-none focus:border-[#111111] focus:bg-white transition"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-wider text-[#4b4b4d] mb-1.5">
                      Pincode *
                    </label>
                    <input
                      type="text"
                      required
                      value={pincode}
                      onChange={(e) => setPincode(e.target.value)}
                      placeholder="422001"
                      className="w-full px-3.5 py-2.5 bg-[#fafafa] border border-[#d4d4d4] text-sm text-[#111111] focus:outline-none focus:border-[#111111] focus:bg-white transition"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-wider text-[#4b4b4d] mb-1.5">
                      Landmark (Optional)
                    </label>
                    <input
                      type="text"
                      value={landmark}
                      onChange={(e) => setLandmark(e.target.value)}
                      placeholder="Near City Center Mall"
                      className="w-full px-3.5 py-2.5 bg-[#fafafa] border border-[#d4d4d4] text-sm text-[#111111] focus:outline-none focus:border-[#111111] focus:bg-white transition"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-wider text-[#4b4b4d] mb-1.5">
                      Order Notes (Optional)
                    </label>
                    <input
                      type="text"
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="Call before delivery"
                      className="w-full px-3.5 py-2.5 bg-[#fafafa] border border-[#d4d4d4] text-sm text-[#111111] focus:outline-none focus:border-[#111111] focus:bg-white transition"
                    />
                  </div>
                </div>

                <label className="flex items-center gap-2 text-xs text-[#4b4b4d] cursor-pointer pt-1">
                  <input
                    type="checkbox"
                    checked={saveAddress}
                    onChange={(e) => setSaveAddress(e.target.checked)}
                    className="w-4 h-4 accent-[#111111]"
                  />
                  Save this address to my account for faster checkout next time
                </label>
              </div>
            </div>

            {/* Right Column: Order Summary */}
            <div className="lg:col-span-5">
              <div className="bg-[#f5f5f5] p-6 sm:p-8 border border-[#e5e5e5] space-y-5 sticky top-24">
                <h2 className="font-sans font-semibold text-sm uppercase tracking-wider text-[#111111]">
                  Order Summary ({totalItems}{" "}
                  {totalItems === 1 ? "item" : "items"})
                </h2>

                {freeThreshold > 0 && (
                  <div className="bg-white border border-[#e5e5e5] p-3 text-xs flex items-center gap-2">
                    <Truck className="w-4 h-4 text-[#007d48] shrink-0" />
                    {amountForFreeDelivery === 0 ? (
                      <span className="text-[#007d48] font-medium">
                        You unlocked FREE delivery!
                      </span>
                    ) : (
                      <span className="text-[#4b4b4d]">
                        Add <strong className="text-[#111111]">₹{amountForFreeDelivery}</strong> more for{" "}
                        <strong className="text-[#007d48]">FREE delivery</strong> (above ₹{freeThreshold})
                      </span>
                    )}
                  </div>
                )}

                <div className="divide-y divide-[#e5e5e5] max-h-64 overflow-y-auto pr-1">
                  {items.map((item) => (
                    <div key={item.id} className="py-3 flex gap-3 items-center">
                      <div className="relative w-14 h-14 bg-white border border-[#e5e5e5] flex-shrink-0">
                        {item.image ? (
                          <Image
                            src={item.image}
                            alt={item.name}
                            fill
                            className="object-contain p-1"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center">
                            <ShoppingBag className="w-4 h-4 text-[#707072]" />
                          </div>
                        )}
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-medium text-[#111111] truncate">
                          {item.name}
                        </p>
                        <p className="text-[11px] text-[#707072]">
                          {item.weight} × {item.quantity}
                        </p>
                      </div>
                      <span className="text-xs font-semibold text-[#111111]">
                        ₹{item.price * item.quantity}
                      </span>
                    </div>
                  ))}
                </div>

                {/* Coupon Code */}
                <div className="border-t border-[#cacacb] pt-4 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs font-semibold uppercase tracking-wider text-[#4b4b4d] flex items-center gap-1.5">
                      <Tag className="w-3.5 h-3.5" /> Have a Coupon Code?
                    </label>
                    {availableCoupons.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setShowCoupons((prev) => !prev)}
                        className="text-xs font-semibold text-[#111111] underline hover:opacity-75"
                      >
                        {showCoupons
                          ? "Hide Coupons"
                          : `View Coupons (${availableCoupons.length})`}
                      </button>
                    )}
                  </div>

                  {appliedCoupon ? (
                    <div className="flex items-center justify-between bg-emerald-50 border border-emerald-200 px-3 py-2 text-xs">
                      <span className="font-semibold text-[#007d48]">
                        {appliedCoupon.code} applied (-₹{appliedCoupon.discount_amount})
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setAppliedCoupon(null);
                          setCouponInput("");
                        }}
                        className="text-[#707072] hover:text-[#111111]"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  ) : (
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={couponInput}
                        onChange={(e) =>
                          setCouponInput(e.target.value.toUpperCase())
                        }
                        placeholder="Enter coupon code"
                        className="flex-1 px-3 py-2 bg-white border border-[#d4d4d4] text-xs uppercase font-mono focus:outline-none focus:border-[#111111]"
                      />
                      <button
                        type="button"
                        onClick={() => handleApplyCoupon()}
                        disabled={couponLoading}
                        className="px-4 py-2 bg-[#111111] text-white text-xs font-semibold hover:bg-black transition disabled:opacity-60"
                      >
                        {couponLoading ? "..." : "Apply"}
                      </button>
                    </div>
                  )}

                  {showCoupons && availableCoupons.length > 0 && (
                    <div className="bg-white border border-[#d4d4d4] p-2.5 space-y-2 max-h-60 overflow-y-auto">
                      {availableCoupons.map((c) => {
                        const eligible = subtotal >= c.min_order_amount;
                        const estDiscount =
                          c.discount_type === "fixed"
                            ? Math.min(subtotal, c.discount_value)
                            : Math.min(
                              subtotal,
                              Math.round((subtotal * c.discount_value) / 100)
                            );
                        const shortfall = Math.max(0, c.min_order_amount - subtotal);

                        return (
                          <div
                            key={c.id}
                            className={`p-2.5 border flex items-center justify-between gap-2 text-xs transition ${eligible
                                ? "border-[#007d48]/40 bg-emerald-50/40"
                                : "border-[#e5e5e5] bg-[#f5f5f5] opacity-60"
                              }`}
                          >
                            <div className="min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="font-mono font-bold text-[#111111]">
                                  {c.code}
                                </span>
                                <span
                                  className={`font-semibold ${eligible ? "text-[#007d48]" : "text-[#707072]"
                                    }`}
                                >
                                  {c.discount_type === "fixed"
                                    ? `₹${c.discount_value} OFF`
                                    : `${c.discount_value}% OFF`}
                                </span>
                              </div>
                              {c.description && (
                                <p className="text-[11px] text-[#707072] truncate">
                                  {c.description}
                                </p>
                              )}
                              <p
                                className={`text-[11px] mt-0.5 ${eligible ? "text-[#007d48] font-medium" : "text-[#707072]"
                                  }`}
                              >
                                {eligible
                                  ? `Eligible! You save ₹${estDiscount}`
                                  : `Add ₹${shortfall} more to unlock (Min ₹${c.min_order_amount})`}
                              </p>
                            </div>

                            <button
                              type="button"
                              disabled={!eligible || couponLoading}
                              onClick={() => handleApplyCoupon(c.code)}
                              className={`px-3 py-1.5 text-[11px] font-semibold shrink-0 transition ${eligible
                                  ? "bg-[#111111] hover:bg-black text-white"
                                  : "bg-[#e5e5e5] text-[#9e9ea0] cursor-not-allowed"
                                }`}
                            >
                              {appliedCoupon?.code === c.code ? "Applied" : "Apply"}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {couponError && (
                    <p className="text-[11px] text-[#d30005]">{couponError}</p>
                  )}
                </div>

                <div className="space-y-2 text-xs border-t border-[#cacacb] pt-4">
                  <div className="flex justify-between text-[#707072]">
                    <span>Subtotal</span>
                    <span className="text-[#111111] font-medium">
                      ₹{subtotal}
                    </span>
                  </div>
                  {discountAmount > 0 && (
                    <div className="flex justify-between text-[#007d48]">
                      <span>Coupon Discount</span>
                      <span>-₹{discountAmount}</span>
                    </div>
                  )}
                  <div className="flex justify-between text-[#707072]">
                    <span>Delivery</span>
                    <span
                      className={
                        deliveryCharge === 0
                          ? "text-[#007d48] font-medium"
                          : "text-[#111111] font-medium"
                      }
                    >
                      {deliveryCharge === 0 ? "FREE" : `₹${deliveryCharge}`}
                    </span>
                  </div>
                </div>

                <div className="flex justify-between items-baseline text-base font-medium text-[#111111] border-t border-[#cacacb] pt-4">
                  <span>Total</span>
                  <span className="text-xl font-semibold">₹{finalTotal}</span>
                </div>

                {/* Payment Method Selection */}
                <div className="border-t border-[#cacacb] pt-4 space-y-2.5">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-[#111111]">
                    Payment Method
                  </div>
                  <div className="grid grid-cols-1 gap-2">
                    <label
                      className={`flex items-center justify-between p-3 border text-xs cursor-pointer transition ${
                        paymentMethod === "cod"
                          ? "border-[#111111] bg-white font-semibold"
                          : "border-[#cacacb] bg-[#fafafa] text-[#555]"
                      }`}
                    >
                      <span className="flex items-center gap-2">
                        <input
                          type="radio"
                          name="paymentMethod"
                          checked={paymentMethod === "cod"}
                          onChange={() => setPaymentMethod("cod")}
                          className="accent-[#111111]"
                        />
                        Cash on Delivery (COD)
                      </span>
                      <span className="text-[10px] uppercase text-[#707072]">
                        Pay at Doorstep
                      </span>
                    </label>

                    {upiEnabled && (
                      <label
                        className={`flex items-center justify-between p-3 border text-xs cursor-pointer transition ${
                          paymentMethod === "youpi"
                            ? "border-[#111111] bg-white font-semibold"
                            : "border-[#cacacb] bg-[#fafafa] text-[#555]"
                        }`}
                      >
                        <span className="flex items-center gap-2">
                          <input
                            type="radio"
                            name="paymentMethod"
                            checked={paymentMethod === "youpi"}
                            onChange={() => setPaymentMethod("youpi")}
                            className="accent-[#111111]"
                          />
                          Pay Online via UPI (0% Fee — Instant Bank Verify)
                        </span>
                        <span className="text-[10px] font-bold text-[#007d48] uppercase">
                          0% Fee
                        </span>
                      </label>
                    )}
                  </div>
                </div>

                <label className="flex items-start gap-2.5 text-xs text-[#4b5563] cursor-pointer select-none pt-1">
                  <input
                    type="checkbox"
                    required
                    checked={acceptedPolicy}
                    onChange={(e) => setAcceptedPolicy(e.target.checked)}
                    className="mt-0.5 w-4 h-4 accent-[#111111] flex-shrink-0"
                  />
                  <span>
                    I accept the{" "}
                    <Link href="/terms-of-service" target="_blank" className="underline text-[#111111] font-medium">
                      Terms of Sale
                    </Link>
                    ,{" "}
                    <Link href="/privacy-policy" target="_blank" className="underline text-[#111111] font-medium">
                      Privacy Policy
                    </Link>
                    ,{" "}
                    <Link href="/shipping-info" target="_blank" className="underline text-[#111111] font-medium">
                      Shipping Info
                    </Link>
                    , and{" "}
                    <Link href="/return-policy" target="_blank" className="underline text-[#111111] font-medium">
                      Return Policy
                    </Link>
                    .
                  </span>
                </label>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full flex items-center justify-center gap-2 bg-[#111111] hover:bg-black disabled:opacity-60 active:scale-95 text-white font-medium text-sm h-14 rounded-full transition-all"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Placing Order...</span>
                    </>
                  ) : (
                    <>
                      <span>Place Order (₹{finalTotal})</span>
                      <ArrowRight className="w-4 h-4" />
                    </>
                  )}
                </button>

                <p className="text-[11px] text-center text-[#707072] leading-relaxed">
                  No online payment required right now. Our team will contact you on your phone number to confirm your order.
                </p>
              </div>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
