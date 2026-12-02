"use client";

import { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { onAuthStateChanged, type User } from "firebase/auth";
import { auth } from "@/lib/firebase/config";
import { useAutoRefresh } from "@/lib/use-auto-refresh";
import {
  Loader2,
  MapPin,
  Package,
  Plus,
  ShoppingBag,
  Trash2,
  User as UserIcon,
  CheckCircle2,
  Clock,
  Truck,
  Star,
} from "lucide-react";

type Order = {
  id: string;
  customer_name: string;
  phone: string;
  address?: {
    street: string;
    city: string;
    state: string;
    pincode: string;
    landmark?: string;
  };
  items: { productId?: string; name: string; weight: string; price: number; quantity: number }[];
  total_amount: number;
  discount_amount?: number;
  delivery_charge?: number;
  status: string;
  created_at: string;
};

type SavedAddress = {
  id: string;
  label?: string;
  name: string;
  phone: string;
  street: string;
  city: string;
  state: string;
  pincode: string;
  landmark?: string;
};

const TRACK_STEPS = ["pending", "confirmed", "dispatched", "delivered"];

const STATUS_STEP_INDEX: Record<string, number> = {
  pending: 0,
  confirmed: 1,
  packed: 1,
  ready_for_dispatch: 1,
  dispatched: 2,
  delivered: 3,
};

export default function AccountPage() {
  const router = useRouter();
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<"orders" | "addresses">("orders");

  const [orders, setOrders] = useState<Order[]>([]);
  const [orderCategory, setOrderCategory] = useState<
    "active" | "completed" | "cancelled" | "all"
  >("active");
  const [orderCounts, setOrderCounts] = useState({
    active: 0,
    completed: 0,
    cancelled: 0,
    all: 0,
  });
  const [orderPage, setOrderPage] = useState(1);
  const [hasMoreOrders, setHasMoreOrders] = useState(false);
  const [loadingMoreOrders, setLoadingMoreOrders] = useState(false);
  const [addresses, setAddresses] = useState<SavedAddress[]>([]);

  const [showAddForm, setShowAddForm] = useState(false);
  const [newAddr, setNewAddr] = useState({
    label: "Home",
    name: "",
    phone: "",
    street: "",
    city: "",
    state: "",
    pincode: "",
    landmark: "",
  });
  const [savingAddr, setSavingAddr] = useState(false);
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const [confirmCancelId, setConfirmCancelId] = useState<string | null>(null);
  const [reviewedKeys, setReviewedKeys] = useState<Set<string>>(() => new Set());
  const [reviewModal, setReviewModal] = useState<{
    orderId: string;
    productId: string;
    productName: string;
  } | null>(null);
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewComment, setReviewComment] = useState("");
  const [submittingReview, setSubmittingReview] = useState(false);
  const [reviewError, setReviewError] = useState("");
  const [actionError, setActionError] = useState<string | null>(null);

  const fetchOrdersPage = useCallback(
    async (
      currentUser: User,
      category: "active" | "completed" | "cancelled" | "all",
      page: number,
      append: boolean
    ) => {
      if (append) setLoadingMoreOrders(true);
      try {
        const token = await currentUser.getIdToken();
        const res = await fetch(
          `/api/v1/my-orders?category=${category}&page=${page}&limit=10`,
          { headers: { Authorization: `Bearer ${token}` } }
        );
        const data = await res.json();
        if (data && Array.isArray(data.orders)) {
          setOrders((prev) =>
            append ? [...prev, ...data.orders] : data.orders
          );
          if (data.counts) setOrderCounts(data.counts);
          setHasMoreOrders(Boolean(data.hasMore));
          setOrderPage(page);
        }
      } finally {
        setLoadingMoreOrders(false);
      }
    },
    []
  );

  const loadAccountData = useCallback(
    async (currentUser: User) => {
      try {
        const token = await currentUser.getIdToken();
        const [, profRes, revRes] = await Promise.all([
          fetchOrdersPage(currentUser, "active", 1, false),
          fetch("/api/v1/profile", {
            headers: { Authorization: `Bearer ${token}` },
          }),
          fetch("/api/v1/reviews/product?mine=1", {
            headers: { Authorization: `Bearer ${token}` },
          }),
        ]);
        const profData = await profRes.json();
        if (profData && Array.isArray(profData.addresses)) {
          setAddresses(profData.addresses);
        }
        const revData = await revRes.json().catch(() => ({}));
        if (Array.isArray(revData?.reviews)) {
          setReviewedKeys(
            new Set(
              revData.reviews.map(
                (r: any) =>
                  `${r.order_id}::${String(r.product_name || "").toLowerCase()}`
              )
            )
          );
        }
      } catch {
        // ignore
      } finally {
        setLoading(false);
      }
    },
    [fetchOrdersPage]
  );

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (currentUser) => {
      if (!currentUser) {
        router.replace("/login?next=/account");
        return;
      }
      setUser(currentUser);
      setNewAddr((prev) => ({
        ...prev,
        name: prev.name || currentUser.displayName || "",
      }));
      loadAccountData(currentUser);
    });
    return () => unsub();
  }, [router, loadAccountData]);

  // Live auto-refresh customer orders so status updates appear without manual refresh
  useAutoRefresh(
    () => {
      if (user && tab === "orders" && orderPage === 1) {
        fetchOrdersPage(user, orderCategory, 1, false);
      }
    },
    20000,
    Boolean(user)
  );

  const handleSaveAddress = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setSavingAddr(true);
    try {
      const updated = [
        { id: String(Date.now()), ...newAddr },
        ...addresses,
      ];
      const token = await user.getIdToken();
      const res = await fetch("/api/v1/profile", {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ addresses: updated }),
      });
      if (res.ok) {
        setAddresses(updated);
        setShowAddForm(false);
        setNewAddr({
          label: "Home",
          name: user.displayName || "",
          phone: "",
          street: "",
          city: "",
          state: "",
          pincode: "",
          landmark: "",
        });
      }
    } finally {
      setSavingAddr(false);
    }
  };

  const handleCancelOrder = async (orderId: string) => {
    if (!user) return;
    setActionError(null);
    setCancellingId(orderId);
    try {
      const token = await user.getIdToken();
      const res = await fetch(`/api/v1/my-orders/${orderId}/cancel`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (!res.ok) {
        setActionError(data.error || "Could not cancel order");
        setConfirmCancelId(null);
        return;
      }
      setOrders((prev) =>
        prev.map((o) =>
          o.id === orderId ? { ...o, status: "cancelled" } : o
        )
      );
      setConfirmCancelId(null);
    } finally {
      setCancellingId(null);
    }
  };

  const handleDeleteAddress = async (id: string) => {
    if (!user) return;
    const updated = addresses.filter((a) => a.id !== id);
    const token = await user.getIdToken();
    const res = await fetch("/api/v1/profile", {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ addresses: updated }),
    });
    if (res.ok) setAddresses(updated);
  };

  if (loading) {
    return (
      <div className="min-h-[70vh] flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-[#111111]" />
      </div>
    );
  }

  if (!user) return null;

  return (
    <div className="min-h-screen bg-white py-10 pb-20">
      <div className="max-w-5xl mx-auto px-4 sm:px-8 space-y-8">
        {/* Profile Header */}
        <div className="bg-[#f5f5f5] border border-[#e5e5e5] p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="w-12 h-12 rounded-full bg-[#111111] text-white flex items-center justify-center">
              <UserIcon className="w-5 h-5" />
            </div>
            <div>
              <h1 className="font-display text-3xl uppercase text-[#111111] leading-none">
                {user.displayName || "My Account"}
              </h1>
              <p className="text-xs text-[#707072] mt-1">{user.email}</p>
            </div>
          </div>

          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setTab("orders")}
              className={`px-4 py-2 rounded-full text-xs font-semibold transition ${
                tab === "orders"
                  ? "bg-[#111111] text-white"
                  : "bg-white border border-[#d4d4d4] text-[#111111]"
              }`}
            >
              My Orders ({orderCounts.all})
            </button>
            <button
              type="button"
              onClick={() => setTab("addresses")}
              className={`px-4 py-2 rounded-full text-xs font-semibold transition ${
                tab === "addresses"
                  ? "bg-[#111111] text-white"
                  : "bg-white border border-[#d4d4d4] text-[#111111]"
              }`}
            >
              Saved Addresses ({addresses.length})
            </button>
          </div>
        </div>

        {/* Orders Tab */}
        {tab === "orders" && (
          <div className="space-y-4">
            {/* Order Category Pills (avoids loading hundreds of old orders at once) */}
            <div className="flex flex-wrap gap-2">
              {(
                [
                  { id: "active", label: `Active (${orderCounts.active})` },
                  { id: "completed", label: `Completed (${orderCounts.completed})` },
                  { id: "cancelled", label: `Cancelled (${orderCounts.cancelled})` },
                  { id: "all", label: `All (${orderCounts.all})` },
                ] as const
              ).map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => {
                    setOrderCategory(c.id);
                    if (user) fetchOrdersPage(user, c.id, 1, false);
                  }}
                  className={`px-4 py-1.5 rounded-full text-xs font-semibold transition ${
                    orderCategory === c.id
                      ? "bg-[#111111] text-white"
                      : "bg-[#f5f5f5] text-[#4b4b4d] hover:bg-[#e5e5e5]"
                  }`}
                >
                  {c.label}
                </button>
              ))}
            </div>

            {actionError && (
              <div className="p-3.5 bg-red-50 border border-red-200 text-xs text-[#d30005] flex items-center justify-between">
                <span>{actionError}</span>
                <button
                  type="button"
                  onClick={() => setActionError(null)}
                  className="font-semibold underline ml-4"
                >
                  Dismiss
                </button>
              </div>
            )}
            {orders.length === 0 ? (
              <div className="border border-[#e5e5e5] p-12 text-center">
                <ShoppingBag className="w-10 h-10 text-[#707072] mx-auto mb-3" />
                <p className="text-sm font-semibold text-[#111111]">
                  No orders yet
                </p>
                <p className="text-xs text-[#707072] mt-1 mb-5">
                  When you place an order, you can track its status right here.
                </p>
                <Link
                  href="/products"
                  className="inline-flex px-6 py-2.5 bg-[#111111] text-white rounded-full text-xs font-semibold"
                >
                  Browse Products
                </Link>
              </div>
            ) : (
              orders.map((order) => {
                const currentStep =
                  STATUS_STEP_INDEX[order.status] ??
                  TRACK_STEPS.indexOf(order.status);
                const isCancelled = order.status === "cancelled";

                return (
                  <div
                    key={order.id}
                    className="border border-[#e5e5e5] p-6 space-y-5"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-[#f0f0f0]">
                      <div className="flex items-center gap-3">
                        <span className="font-mono text-xs font-bold bg-[#f5f5f5] px-2.5 py-1 text-[#111111]">
                          #{order.id}
                        </span>
                        <span className="text-xs text-[#707072] flex items-center gap-1">
                          <Clock className="w-3.5 h-3.5" />
                          {new Date(order.created_at).toLocaleDateString("en-IN", {
                            day: "numeric",
                            month: "short",
                            year: "numeric",
                          })}
                        </span>
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="text-sm font-bold text-[#111111]">
                          Total: ₹{order.total_amount}
                        </span>
                        {order.status === "pending" && (
                          <button
                            type="button"
                            onClick={() => setConfirmCancelId(order.id)}
                            disabled={cancellingId === order.id}
                            className="px-3 py-1.5 border border-red-200 bg-red-50 hover:bg-red-100 text-[#d30005] text-xs font-semibold rounded-full transition disabled:opacity-50"
                          >
                            Cancel Order
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Active Order Tracking Bar */}
                    {isCancelled ? (
                      <div className="bg-red-50 border border-red-200 px-4 py-2.5 text-xs font-semibold text-[#d30005]">
                        Order Cancelled
                      </div>
                    ) : (
                      <div className="grid grid-cols-4 gap-2">
                        {TRACK_STEPS.map((step, idx) => {
                          const done = idx <= currentStep;
                          return (
                            <div key={step} className="space-y-1.5">
                              <div
                                className={`h-1.5 rounded-full ${
                                  done ? "bg-[#007d48]" : "bg-[#e5e5e5]"
                                }`}
                              />
                              <div className="flex items-center gap-1 text-[11px] font-semibold capitalize">
                                {idx === 2 ? (
                                  <Truck
                                    className={`w-3 h-3 ${
                                      done ? "text-[#007d48]" : "text-[#9e9ea0]"
                                    }`}
                                  />
                                ) : idx === 3 ? (
                                  <CheckCircle2
                                    className={`w-3 h-3 ${
                                      done ? "text-[#007d48]" : "text-[#9e9ea0]"
                                    }`}
                                  />
                                ) : (
                                  <Package
                                    className={`w-3 h-3 ${
                                      done ? "text-[#007d48]" : "text-[#9e9ea0]"
                                    }`}
                                  />
                                )}
                                <span
                                  className={
                                    done ? "text-[#111111]" : "text-[#9e9ea0]"
                                  }
                                >
                                  {idx === 1 && order.status === "packed"
                                    ? "Packed"
                                    : idx === 1 &&
                                      order.status === "ready_for_dispatch"
                                    ? "Ready to Ship"
                                    : step}
                                </span>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs pt-2">
                      <div>
                        <p className="font-semibold text-[#111111] mb-1">
                          Items Ordered
                        </p>
                        <ul className="space-y-2 text-[#4b4b4d]">
                          {(order.items || []).map((item, i) => {
                            const revKey = `${order.id}::${String(
                              item.name || ""
                            ).toLowerCase()}`;
                            const alreadyReviewed = reviewedKeys.has(revKey);
                            return (
                              <li
                                key={i}
                                className="flex flex-wrap items-center justify-between gap-2"
                              >
                                <span>
                                  {item.name} ({item.weight}) × {item.quantity} — ₹
                                  {item.price * item.quantity}
                                </span>
                                {order.status === "delivered" &&
                                  (alreadyReviewed ? (
                                    <span className="text-[11px] font-semibold text-[#007d48]">
                                      Reviewed ✓
                                    </span>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setReviewError("");
                                        setReviewRating(5);
                                        setReviewComment("");
                                        setReviewModal({
                                          orderId: order.id,
                                          productId: item.productId || "",
                                          productName: item.name,
                                        });
                                      }}
                                      className="inline-flex items-center gap-1 px-2.5 py-1 border border-[#111111] text-[#111111] hover:bg-[#111111] hover:text-white text-[10px] font-semibold rounded-full transition"
                                    >
                                      <Star className="w-3 h-3" /> Write Review
                                    </button>
                                  ))}
                              </li>
                            );
                          })}
                        </ul>
                      </div>
                      {order.address && (
                        <div>
                          <p className="font-semibold text-[#111111] mb-1">
                            Delivery Address
                          </p>
                          <p className="text-[#4b4b4d]">
                            {order.address.street}, {order.address.city},{" "}
                            {order.address.state} - {order.address.pincode}
                          </p>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })
            )}

            {hasMoreOrders && user && (
              <div className="flex justify-center pt-2">
                <button
                  type="button"
                  disabled={loadingMoreOrders}
                  onClick={() =>
                    fetchOrdersPage(user, orderCategory, orderPage + 1, true)
                  }
                  className="px-6 py-2.5 bg-[#f5f5f5] hover:bg-[#e5e5e5] text-[#111111] rounded-full text-xs font-semibold transition"
                >
                  {loadingMoreOrders ? "Loading..." : "Load More Orders"}
                </button>
              </div>
            )}
          </div>
        )}

        {/* Addresses Tab */}
        {tab === "addresses" && (
          <div className="space-y-4">
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setShowAddForm(!showAddForm)}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#111111] text-white rounded-full text-xs font-semibold"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add New Address</span>
              </button>
            </div>

            {showAddForm && (
              <form
                onSubmit={handleSaveAddress}
                className="border border-[#e5e5e5] p-6 space-y-4 bg-[#fafafa]"
              >
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <input
                    type="text"
                    required
                    value={newAddr.label}
                    onChange={(e) =>
                      setNewAddr({ ...newAddr, label: e.target.value })
                    }
                    placeholder="Label (Home / Office)"
                    className="px-3 py-2 bg-white border border-[#d4d4d4] text-xs"
                  />
                  <input
                    type="text"
                    required
                    value={newAddr.name}
                    onChange={(e) =>
                      setNewAddr({ ...newAddr, name: e.target.value })
                    }
                    placeholder="Full Name *"
                    className="px-3 py-2 bg-white border border-[#d4d4d4] text-xs"
                  />
                  <input
                    type="tel"
                    required
                    value={newAddr.phone}
                    onChange={(e) =>
                      setNewAddr({ ...newAddr, phone: e.target.value })
                    }
                    placeholder="Phone Number *"
                    className="px-3 py-2 bg-white border border-[#d4d4d4] text-xs"
                  />
                </div>
                <input
                  type="text"
                  required
                  value={newAddr.street}
                  onChange={(e) =>
                    setNewAddr({ ...newAddr, street: e.target.value })
                  }
                  placeholder="Street / House No. / Area *"
                  className="w-full px-3 py-2 bg-white border border-[#d4d4d4] text-xs"
                />
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
                  <input
                    type="text"
                    required
                    value={newAddr.city}
                    onChange={(e) =>
                      setNewAddr({ ...newAddr, city: e.target.value })
                    }
                    placeholder="City *"
                    className="px-3 py-2 bg-white border border-[#d4d4d4] text-xs"
                  />
                  <input
                    type="text"
                    required
                    value={newAddr.state}
                    onChange={(e) =>
                      setNewAddr({ ...newAddr, state: e.target.value })
                    }
                    placeholder="State *"
                    className="px-3 py-2 bg-white border border-[#d4d4d4] text-xs"
                  />
                  <input
                    type="text"
                    required
                    value={newAddr.pincode}
                    onChange={(e) =>
                      setNewAddr({ ...newAddr, pincode: e.target.value })
                    }
                    placeholder="Pincode *"
                    className="px-3 py-2 bg-white border border-[#d4d4d4] text-xs"
                  />
                  <input
                    type="text"
                    value={newAddr.landmark}
                    onChange={(e) =>
                      setNewAddr({ ...newAddr, landmark: e.target.value })
                    }
                    placeholder="Landmark"
                    className="px-3 py-2 bg-white border border-[#d4d4d4] text-xs"
                  />
                </div>
                <button
                  type="submit"
                  disabled={savingAddr}
                  className="px-6 py-2.5 bg-[#111111] text-white rounded-full text-xs font-semibold"
                >
                  {savingAddr ? "Saving..." : "Save Address"}
                </button>
              </form>
            )}

            {addresses.length === 0 ? (
              <div className="border border-[#e5e5e5] p-10 text-center text-xs text-[#707072]">
                <MapPin className="w-8 h-8 mx-auto mb-2 text-[#9e9ea0]" />
                No saved addresses yet.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {addresses.map((addr) => (
                  <div
                    key={addr.id}
                    className="border border-[#e5e5e5] p-5 flex justify-between items-start gap-4 text-xs"
                  >
                    <div className="space-y-1">
                      <span className="inline-block px-2 py-0.5 bg-[#f5f5f5] font-semibold text-[#111111] text-[10px] uppercase">
                        {addr.label || "Saved"}
                      </span>
                      <p className="font-semibold text-[#111111]">
                        {addr.name} • {addr.phone}
                      </p>
                      <p className="text-[#4b4b4d]">
                        {addr.street}
                        {addr.landmark ? `, ${addr.landmark}` : ""}, {addr.city}
                        , {addr.state} - {addr.pincode}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDeleteAddress(addr.id)}
                      className="p-1.5 text-[#707072] hover:text-[#d30005]"
                      title="Delete address"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* In-app Product Review Modal (Delivered Orders) */}
      {reviewModal && user && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setReviewError("");
              setSubmittingReview(true);
              try {
                const token = await user.getIdToken();
                const res = await fetch("/api/v1/reviews/product", {
                  method: "POST",
                  headers: {
                    "Content-Type": "application/json",
                    Authorization: `Bearer ${token}`,
                  },
                  body: JSON.stringify({
                    orderId: reviewModal.orderId,
                    productId: reviewModal.productId,
                    productName: reviewModal.productName,
                    name: user.displayName || "",
                    rating: reviewRating,
                    comment: reviewComment,
                  }),
                });
                const data = await res.json();
                if (!res.ok) throw new Error(data.error || "Failed to submit review");
                const revKey = `${reviewModal.orderId}::${reviewModal.productName.toLowerCase()}`;
                setReviewedKeys((prev) => new Set(prev).add(revKey));
                setReviewModal(null);
              } catch (err: any) {
                setReviewError(err?.message || "Failed to submit review");
              } finally {
                setSubmittingReview(false);
              }
            }}
            className="bg-white border border-[#e5e5e5] max-w-md w-full p-6 sm:p-8 shadow-xl space-y-4"
          >
            <div>
              <p className="text-[10px] font-bold uppercase tracking-wider text-[#707072]">
                Verified Purchase Review • Order #{reviewModal.orderId}
              </p>
              <h2 className="font-display text-2xl uppercase text-[#111111] mt-1">
                {reviewModal.productName}
              </h2>
            </div>

            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-[#4b4b4d]">Rating:</span>
              <div className="flex items-center gap-1">
                {[1, 2, 3, 4, 5].map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setReviewRating(n)}
                    className="p-0.5"
                    aria-label={`Rate ${n} stars`}
                  >
                    <Star
                      className={`w-5 h-5 ${
                        n <= reviewRating
                          ? "text-[#111111] fill-current"
                          : "text-[#cacacb]"
                      }`}
                    />
                  </button>
                ))}
              </div>
            </div>

            <textarea
              required
              rows={3}
              value={reviewComment}
              onChange={(e) => setReviewComment(e.target.value)}
              placeholder="How was the aroma, freshness, and taste of this product?"
              className="w-full px-3.5 py-2.5 border border-[#e5e5e5] text-xs sm:text-sm focus:outline-none focus:border-[#111111]"
            />

            {reviewError && (
              <p className="text-xs text-[#d30005] font-semibold">{reviewError}</p>
            )}

            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 pt-2">
              <button
                type="button"
                disabled={submittingReview}
                onClick={() => setReviewModal(null)}
                className="px-5 py-2.5 border border-[#d4d4d4] hover:bg-[#f5f5f5] text-[#111111] text-xs font-semibold rounded-full transition"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submittingReview}
                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-[#111111] hover:bg-[#222222] text-white text-xs font-semibold rounded-full transition disabled:opacity-60"
              >
                {submittingReview && (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                )}
                Submit Review
              </button>
            </div>
          </form>
        </div>
      )}

      {/* In-app Cancel Order Confirmation Modal */}
      {confirmCancelId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs">
          <div className="bg-white border border-[#e5e5e5] max-w-md w-full p-6 sm:p-8 shadow-xl space-y-4">
            <h2 className="font-display text-2xl uppercase text-[#111111]">
              Cancel Order #{confirmCancelId}?
            </h2>
            <p className="text-xs text-[#707072] leading-relaxed">
              Are you sure you want to cancel this order? Once cancelled, this action cannot be undone.
            </p>
            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 pt-2">
              <button
                type="button"
                disabled={cancellingId === confirmCancelId}
                onClick={() => setConfirmCancelId(null)}
                className="px-5 py-2.5 border border-[#d4d4d4] hover:bg-[#f5f5f5] text-[#111111] text-xs font-semibold rounded-full transition"
              >
                Keep Order
              </button>
              <button
                type="button"
                disabled={cancellingId === confirmCancelId}
                onClick={() => handleCancelOrder(confirmCancelId)}
                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-[#d30005] hover:bg-red-700 text-white text-xs font-semibold rounded-full transition disabled:opacity-60"
              >
                {cancellingId === confirmCancelId && (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                )}
                <span>
                  {cancellingId === confirmCancelId
                    ? "Cancelling..."
                    : "Yes, Cancel Order"}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
