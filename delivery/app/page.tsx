"use client";

import { useState, useEffect, useMemo, useRef } from "react";
import { toast } from "sonner";
import {
  Truck,
  FlaskConical,
  AlertTriangle,
  UserPlus,
  Phone,
  MapPin,
  CheckCircle2,
  Clock,
  LogOut,
  Plus,
  Trash2,
  Navigation,
  MessageCircle,
  Lock,
  Search,
  Package,
  Store,
  QrCode,
  Send,
} from "lucide-react";
import { ParcelQrScannerModal } from "@/components/ParcelQrScannerModal";
import {
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
} from "firebase/firestore";
import { db } from "@/lib/firebase/config";
import {
  DEFAULT_DELIVERY_CONFIG,
  type DeliveryConfig,
  markOnlineOrderDispatched,
  markOnlineOrderDelivered,
  markWholesaleOrderDispatched,
  markWholesaleOrderDelivered,
  createFreeSampleFromDelivery,
  createFieldLogFromDelivery,
} from "@/lib/firebase/db";

type TabKey = "deliveries" | "samples" | "issues" | "inquiries";

function extractAddressStrings(addr: any): string[] {
  if (!addr) return [];
  if (typeof addr === "string") return [addr];
  if (typeof addr === "object") {
    return [
      addr.street,
      addr.landmark,
      addr.city,
      addr.state,
      addr.pincode,
      addr.zip,
      addr.postal_code,
    ].filter(Boolean);
  }
  return [];
}

function formatAddressText(o: any): string {
  const raw = o.address || o.shipping_address || o.customer_address;
  if (!raw) return [o.city, o.pincode].filter(Boolean).join(", ");
  if (typeof raw === "string") return [raw, o.city, o.pincode].filter(Boolean).join(", ");
  return [
    raw.street,
    raw.landmark,
    raw.city || o.city,
    raw.state,
    raw.pincode || o.pincode,
  ]
    .filter(Boolean)
    .join(", ");
}

function matchesCity(item: any, city: string, pincodes: string[]) {
  const c = city.trim().toLowerCase();
  const pins = pincodes
    .map((p) => p.replace(/\s+/g, "").toLowerCase())
    .filter(Boolean);
  if (!c && pins.length === 0) return true;

  const parts = [
    item.city,
    item.pincode,
    ...extractAddressStrings(item.address),
    ...extractAddressStrings(item.shipping_address),
    ...extractAddressStrings(item.customer_address),
  ].filter(Boolean);

  const haystack = parts.join(" ").toLowerCase();
  const compactHaystack = haystack.replace(/\s+/g, "");

  if (c && haystack.includes(c)) return true;
  if (pins.some((p) => compactHaystack.includes(p))) return true;
  return false;
}

export default function DeliveryAppPage() {
  const [staffName, setStaffName] = useState("");
  const [pinInput, setPinInput] = useState("");
  const [isAuthenticated, setIsAuthenticated] = useState(false);

  const [config, setConfig] = useState<DeliveryConfig>(DEFAULT_DELIVERY_CONFIG);
  const [activeTab, setActiveTab] = useState<TabKey>("deliveries");
  const [deliveryFilter, setDeliveryFilter] = useState<
    "ready" | "dispatched" | "delivered" | "all"
  >("ready");
  const [search, setSearch] = useState("");
  const [showScanner, setShowScanner] = useState(false);

  // Live Firestore state
  const [onlineOrders, setOnlineOrders] = useState<any[]>([]);
  const [wholesaleOrders, setWholesaleOrders] = useState<any[]>([]);
  const [wholesalers, setWholesalers] = useState<any[]>([]);
  const [catalogProducts, setCatalogProducts] = useState<any[]>([]);
  const [samples, setSamples] = useState<any[]>([]);
  const [fieldLogs, setFieldLogs] = useState<any[]>([]);

  // Delivery detail modal / swipe-to-deliver
  const [deliveringItem, setDeliveringItem] = useState<any | null>(null);
  const [deliveryNote, setDeliveryNote] = useState("");
  const [swipeProgress, setSwipeProgress] = useState(0);
  const [swipeOffset, setSwipeOffset] = useState(0);
  const [isSwiping, setIsSwiping] = useState(false);
  const swipeTrackRef = useRef<HTMLDivElement | null>(null);
  const swipeStartXRef = useRef<number | null>(null);
  const swipeMaxRef = useRef<number>(0);
  const [submitting, setSubmitting] = useState(false);

  // Sample form
  const [sampleForm, setSampleForm] = useState({
    shop_name: "",
    contact_name: "",
    phone: "",
    address: "",
    follow_up_date: "",
    notes: "",
  });
  const [sampleItems, setSampleItems] = useState([
    { name: "", weight: "100g", quantity: 1 },
  ]);

  // Expired / Complaint form
  const [issueMode, setIssueMode] = useState<"expired_collection" | "complaint">(
    "expired_collection"
  );
  const [issueForm, setIssueForm] = useState({
    shop_name: "",
    contact_name: "",
    phone: "",
    address: "",
    product_name: "",
    batch_no: "",
    expiry_date: "",
    quantity: 1,
    category: "Quality / Packaging",
    severity: "medium" as "low" | "medium" | "high",
    notes: "",
  });

  // Inquiry form
  const [inquiryForm, setInquiryForm] = useState({
    shop_name: "",
    contact_name: "",
    phone: "",
    address: "",
    follow_up_date: "",
    notes: "",
  });

  // Restore saved session
  useEffect(() => {
    try {
      const saved = localStorage.getItem("rnr_delivery_staff");
      if (saved) {
        const parsed = JSON.parse(saved);
        if (
          parsed?.name &&
          typeof parsed?.expiresAt === "number" &&
          parsed.expiresAt > Date.now()
        ) {
          setStaffName(parsed.name);
          setIsAuthenticated(true);
        } else {
          localStorage.removeItem("rnr_delivery_staff");
        }
      }
    } catch {
      // ignore
    }
  }, []);

  // Listen to Delivery Config even before login
  useEffect(() => {
    const unsub = onSnapshot(
      doc(db, "site_settings", "delivery_config_v1"),
      (snap) => {
        if (snap.exists()) {
          setConfig({
            ...DEFAULT_DELIVERY_CONFIG,
            ...(snap.data() as Partial<DeliveryConfig>),
          });
        }
      }
    );
    return () => unsub();
  }, []);

  // Real-time listeners once authenticated
  useEffect(() => {
    if (!isAuthenticated) return;

    const unsubOrders = onSnapshot(
      query(collection(db, "orders"), orderBy("created_at", "desc"), limit(150)),
      (snap) => {
        setOnlineOrders(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
      }
    );

    const unsubWholesale = onSnapshot(
      doc(db, "site_settings", "wholesale_orders_v1"),
      (snap) => {
        const items = snap.data()?.items;
        setWholesaleOrders(Array.isArray(items) ? items : []);
      }
    );

    const unsubWholesalers = onSnapshot(
      doc(db, "site_settings", "wholesalers_v1"),
      (snap) => {
        const items = snap.data()?.items;
        setWholesalers(Array.isArray(items) ? items : []);
      }
    );

    const unsubProducts = onSnapshot(collection(db, "products"), (snap) => {
      setCatalogProducts(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
    });

    const unsubSamples = onSnapshot(
      doc(db, "site_settings", "free_samples_v1"),
      (snap) => {
        const items = snap.data()?.items;
        setSamples(Array.isArray(items) ? items : []);
      }
    );

    const unsubLogs = onSnapshot(
      doc(db, "site_settings", "delivery_field_logs_v1"),
      (snap) => {
        const items = snap.data()?.items;
        setFieldLogs(Array.isArray(items) ? items : []);
      }
    );

    return () => {
      unsubOrders();
      unsubWholesale();
      unsubWholesalers();
      unsubProducts();
      unsubSamples();
      unsubLogs();
    };
  }, [isAuthenticated]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!staffName.trim()) {
      toast.error("Please enter your name");
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch("/api/verify-pin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pin: pinInput.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data.error || "Invalid delivery PIN");
        return;
      }
      localStorage.setItem(
        "rnr_delivery_staff",
        JSON.stringify({
          name: staffName.trim(),
          expiresAt: Date.now() + 12 * 60 * 60 * 1000,
        })
      );
      setIsAuthenticated(true);
      toast.success(`Welcome, ${staffName.trim()}!`);
    } catch {
      toast.error("Unable to verify PIN. Check connection.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleLogout = () => {
    localStorage.removeItem("rnr_delivery_staff");
    setIsAuthenticated(false);
    setPinInput("");
  };

  const cityDeliveries = useMemo(() => {
    const online = onlineOrders
      .filter(
        (o) =>
          [
            "packed",
            "ready_for_dispatch",
            "ready_for_pickup",
            "dispatched",
            "delivered",
          ].includes(String(o.status || "").toLowerCase()) &&
          matchesCity(o, config.city, config.pincodes)
      )
      .map((o) => ({
        kind: "online" as const,
        id: o.id,
        title: o.customer_name || "Customer",
        subtitle: `Online Order #${String(o.id).slice(-6).toUpperCase()}`,
        phone: o.customer_phone || "",
        address: formatAddressText(o),
        items: Array.isArray(o.items) ? o.items : [],
        amount: Number(o.total_amount || 0),
        payment_method: o.payment_method || "",
        status: String(o.status || "packed").toLowerCase(),
        delivered_by: o.delivered_by || "",
        delivery_note: o.delivery_note || "",
        created_at: o.created_at || "",
      }));

    const wholesale = wholesaleOrders
      .filter(
        (w) =>
          [
            "packed",
            "ready_for_dispatch",
            "ready_for_pickup",
            "out_for_delivery",
            "dispatched",
            "delivered",
          ].includes(String(w.delivery_status || "").toLowerCase()) &&
          matchesCity(w, config.city, config.pincodes)
      )
      .map((w) => ({
        kind: "wholesale" as const,
        id: w.id,
        title: w.shop_name || w.wholesaler_name || "Wholesaler",
        subtitle: `B2B Order${w.invoice_number ? ` · ${w.invoice_number}` : ""}`,
        phone: w.phone || "",
        address: formatAddressText(w),
        items: Array.isArray(w.items) ? w.items : [],
        amount: Number(w.total_amount || 0),
        payment_method: w.payment_status || "unpaid",
        status: String(w.delivery_status || "packed").toLowerCase(),
        delivered_by: w.delivered_by || "",
        delivery_note: w.delivery_note || "",
        created_at: w.created_at || "",
      }));

    return [...wholesale, ...online]
      .filter((d) => {
        if (deliveryFilter === "ready") {
          return (
            d.status === "packed" ||
            d.status === "ready_for_dispatch" ||
            d.status === "ready_for_pickup"
          );
        }
        if (deliveryFilter === "dispatched") {
          return d.status === "dispatched" || d.status === "out_for_delivery";
        }
        if (deliveryFilter === "delivered") return d.status === "delivered";
        return true;
      })
      .filter((d) => {
        if (!search.trim()) return true;
        const q = search.toLowerCase();
        return (
          d.title.toLowerCase().includes(q) ||
          d.phone.toLowerCase().includes(q) ||
          d.address.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
  }, [
    onlineOrders,
    wholesaleOrders,
    config.city,
    config.pincodes,
    deliveryFilter,
    search,
  ]);

  const handleManualDispatch = async (d: {
    kind: "online" | "wholesale";
    id: string;
    title: string;
  }) => {
    setSubmitting(true);
    try {
      if (d.kind === "online") {
        await markOnlineOrderDispatched(d.id, staffName);
      } else {
        await markWholesaleOrderDispatched(d.id, staffName);
      }
      toast.success(`${d.title} marked as Dispatched!`);
    } catch (err: any) {
      toast.error(err.message || "Failed to mark dispatched");
    } finally {
      setSubmitting(false);
    }
  };

  const handleQrDispatch = async (rawText: string) => {
    setShowScanner(false);
    const cleaned = rawText.trim();
    if (!cleaned) return;

    // Extract orderId from URL (.../box/<id>), RNR-BOX:<id>, or raw ID
    let extractedId = cleaned;
    if (cleaned.includes("/box/")) {
      extractedId = cleaned.split("/box/").pop()?.split(/[?#]/)[0] || cleaned;
    } else if (cleaned.startsWith("RNR-BOX:")) {
      extractedId = cleaned.replace("RNR-BOX:", "").trim();
    }
    const needle = extractedId.toLowerCase();

    const matchedOnline = onlineOrders.find(
      (o) =>
        String(o.id).toLowerCase() === needle ||
        String(o.id).toLowerCase().endsWith(needle)
    );
    if (matchedOnline) {
      if (matchedOnline.status === "delivered") {
        toast.info("This order is already marked Delivered.");
        return;
      }
      try {
        await markOnlineOrderDispatched(matchedOnline.id, staffName);
        toast.success(
          `Dispatched! ${matchedOnline.customer_name || "Customer"} (#${String(matchedOnline.id).slice(-6).toUpperCase()})`
        );
        setDeliveryFilter("dispatched");
      } catch (err: any) {
        toast.error(err.message || "Failed to dispatch order");
      }
      return;
    }

    const matchedWholesale = wholesaleOrders.find(
      (w) =>
        String(w.id).toLowerCase() === needle ||
        String(w.id).toLowerCase().endsWith(needle)
    );
    if (matchedWholesale) {
      if (matchedWholesale.delivery_status === "delivered") {
        toast.info("This wholesale order is already marked Delivered.");
        return;
      }
      try {
        await markWholesaleOrderDispatched(matchedWholesale.id, staffName);
        toast.success(
          `Dispatched! ${matchedWholesale.shop_name || matchedWholesale.wholesaler_name}`
        );
        setDeliveryFilter("dispatched");
      } catch (err: any) {
        toast.error(err.message || "Failed to dispatch wholesale order");
      }
      return;
    }

    toast.error(`Parcel not found for QR: ${extractedId}`);
  };

  const handleConfirmDelivered = async () => {
    if (!deliveringItem) return;
    setSubmitting(true);
    try {
      if (deliveringItem.kind === "online") {
        await markOnlineOrderDelivered(
          deliveringItem.id,
          staffName,
          deliveryNote
        );
      } else {
        await markWholesaleOrderDelivered(
          deliveringItem.id,
          staffName,
          deliveryNote
        );
      }
      toast.success("Marked as Delivered! Admin updated.");
      setDeliveringItem(null);
      setDeliveryNote("");
      setSwipeProgress(0);
      setSwipeOffset(0);
    } catch (err: any) {
      toast.error(err.message || "Failed to update delivery");
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveSample = async (e: React.FormEvent) => {
    e.preventDefault();
    const validProducts = sampleItems.filter((p) => p.name.trim());
    if (!sampleForm.shop_name.trim() || !sampleForm.phone.trim()) {
      toast.error("Shop/Customer name and phone are required");
      return;
    }
    if (validProducts.length === 0) {
      toast.error("Please add at least one sample product");
      return;
    }
    setSubmitting(true);
    try {
      await createFreeSampleFromDelivery({
        shop_name: sampleForm.shop_name.trim(),
        contact_name:
          sampleForm.contact_name.trim() || sampleForm.shop_name.trim(),
        phone: sampleForm.phone.trim(),
        city: config.city,
        address: sampleForm.address.trim(),
        products: validProducts,
        given_date: new Date().toISOString().slice(0, 10),
        follow_up_date: sampleForm.follow_up_date || "",
        given_by: staffName,
        status: "pending_followup",
        notes: sampleForm.notes.trim(),
      });
      toast.success("Sample saved & synced to Admin!");
      setSampleForm({
        shop_name: "",
        contact_name: "",
        phone: "",
        address: "",
        follow_up_date: "",
        notes: "",
      });
      setSampleItems([{ name: "", weight: "100g", quantity: 1 }]);
    } catch (err: any) {
      toast.error(err.message || "Failed to save sample");
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveIssue = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!issueForm.shop_name.trim()) {
      toast.error("Shop / Customer name is required");
      return;
    }
    if (issueMode === "expired_collection" && !issueForm.product_name.trim()) {
      toast.error("Please enter the expired product name");
      return;
    }
    if (issueMode === "complaint" && !issueForm.notes.trim()) {
      toast.error("Please enter complaint details");
      return;
    }
    setSubmitting(true);
    try {
      await createFieldLogFromDelivery({
        type: issueMode,
        shop_name: issueForm.shop_name.trim(),
        contact_name:
          issueForm.contact_name.trim() || issueForm.shop_name.trim(),
        phone: issueForm.phone.trim(),
        city: config.city,
        address: issueForm.address.trim(),
        product_name:
          issueMode === "expired_collection"
            ? issueForm.product_name.trim()
            : "",
        batch_no:
          issueMode === "expired_collection" ? issueForm.batch_no.trim() : "",
        expiry_date:
          issueMode === "expired_collection" ? issueForm.expiry_date : "",
        quantity:
          issueMode === "expired_collection"
            ? Number(issueForm.quantity || 1)
            : undefined,
        category: issueMode === "complaint" ? issueForm.category : undefined,
        severity: issueMode === "complaint" ? issueForm.severity : undefined,
        notes: issueForm.notes.trim(),
        logged_by: staffName,
        status: issueMode === "expired_collection" ? "collected" : "open",
      });
      toast.success(
        issueMode === "expired_collection"
          ? "Expired stock pickup logged!"
          : "Complaint recorded & sent to Admin!"
      );
      setIssueForm({
        shop_name: "",
        contact_name: "",
        phone: "",
        address: "",
        product_name: "",
        batch_no: "",
        expiry_date: "",
        quantity: 1,
        category: "Quality / Packaging",
        severity: "medium",
        notes: "",
      });
    } catch (err: any) {
      toast.error(err.message || "Failed to save log");
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveInquiry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inquiryForm.shop_name.trim() || !inquiryForm.phone.trim()) {
      toast.error("Shop name and phone number are required");
      return;
    }
    setSubmitting(true);
    try {
      await createFieldLogFromDelivery({
        type: "inquiry",
        shop_name: inquiryForm.shop_name.trim(),
        contact_name:
          inquiryForm.contact_name.trim() || inquiryForm.shop_name.trim(),
        phone: inquiryForm.phone.trim(),
        city: config.city,
        address: inquiryForm.address.trim(),
        follow_up_date: inquiryForm.follow_up_date,
        notes: inquiryForm.notes.trim(),
        logged_by: staffName,
        status: "new",
      });
      toast.success("Shop inquiry saved & synced to Admin!");
      setInquiryForm({
        shop_name: "",
        contact_name: "",
        phone: "",
        address: "",
        follow_up_date: "",
        notes: "",
      });
    } catch (err: any) {
      toast.error(err.message || "Failed to save inquiry");
    } finally {
      setSubmitting(false);
    }
  };

  const fillWholesalerToIssue = (whId: string) => {
    const w = wholesalers.find((x) => x.id === whId);
    if (!w) return;
    setIssueForm((prev) => ({
      ...prev,
      shop_name: w.shop_name || "",
      contact_name: w.contact_name || "",
      phone: w.phone || "",
      address: w.address || "",
    }));
  };

  // ── Login Screen ─────────────────────────────────────────────────────────────
  if (!isAuthenticated) {
    return (
      <div className="min-h-screen flex items-center justify-center px-4 py-10 bg-[#F7F7F8]">
        <div className="w-full max-w-sm bg-white border border-[#EAEAEA] rounded-3xl p-6 shadow-sm space-y-6">
          <div className="flex flex-col items-center text-center">
            <img
              src="/logo.png"
              alt="RNRFoods"
              className="w-16 h-16 object-contain rounded-2xl border border-[#EAEAEA] p-1.5 mb-3"
            />
            <h1 className="text-xl font-bold text-[#111111]">
              RNRFoods Delivery App
            </h1>
            <p className="text-xs text-[#707072] mt-1">
              {config.city} City Deliveries & Field Visits
            </p>
          </div>

          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-[#444] mb-1">
                Your Name
              </label>
              <input
                type="text"
                required
                value={staffName}
                onChange={(e) => setStaffName(e.target.value)}
                placeholder="e.g. Ravi / Veeresh"
                className="w-full px-3.5 py-2.5 text-sm border border-[#E5E5E5] rounded-xl focus:outline-none focus:border-[#111111]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#444] mb-1">
                Delivery Access PIN
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-[#888] absolute left-3.5 top-3" />
                <input
                  type="password"
                  inputMode="numeric"
                  required
                  value={pinInput}
                  onChange={(e) => setPinInput(e.target.value)}
                  placeholder="Enter PIN"
                  className="w-full pl-10 pr-3.5 py-2.5 text-sm border border-[#E5E5E5] rounded-xl focus:outline-none focus:border-[#111111]"
                />
              </div>
            </div>

            <button
              type="submit"
              className="w-full py-3 bg-[#111111] text-white text-sm font-bold rounded-xl hover:bg-black transition"
            >
              Start Delivery Shift
            </button>
          </form>
        </div>
      </div>
    );
  }

  const readyStatuses = ["packed", "ready_for_dispatch", "ready_for_pickup"];
  const readyCount = [
    ...onlineOrders.filter(
      (o) =>
        readyStatuses.includes(String(o.status || "").toLowerCase()) &&
        matchesCity(o, config.city, config.pincodes)
    ),
    ...wholesaleOrders.filter(
      (w) =>
        readyStatuses.includes(String(w.delivery_status || "").toLowerCase()) &&
        matchesCity(w, config.city, config.pincodes)
    ),
  ].length;

  const dispatchedCount = [
    ...onlineOrders.filter(
      (o) =>
        o.status === "dispatched" &&
        matchesCity(o, config.city, config.pincodes)
    ),
    ...wholesaleOrders.filter(
      (w) =>
        (w.delivery_status === "dispatched" ||
          w.delivery_status === "out_for_delivery") &&
        matchesCity(w, config.city, config.pincodes)
    ),
  ].length;

  return (
    <div className="min-h-screen pb-24 max-w-2xl mx-auto">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 bg-white border-b border-[#EAEAEA] px-4 py-3 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <img
            src="/logo.png"
            alt="RNRFoods"
            className="w-9 h-9 object-contain rounded-xl border border-[#EAEAEA] p-0.5"
          />
          <div>
            <div className="flex items-center gap-1.5">
              <span className="font-bold text-sm text-[#111111]">
                RNRFoods Delivery
              </span>
              <span className="px-2 py-0.5 text-[10px] font-bold rounded-full bg-emerald-50 text-[#007D48]">
                {config.city}
              </span>
            </div>
            <p className="text-[11px] text-[#707072]">Staff: {staffName}</p>
          </div>
        </div>
        <button
          onClick={handleLogout}
          className="p-2 rounded-xl border border-[#EAEAEA] text-[#555] hover:bg-[#F5F5F5]"
          title="End Shift / Logout"
        >
          <LogOut className="w-4 h-4" />
        </button>
      </header>

      {/* Main Content */}
      <main className="p-4 space-y-4">
        {/* ── TAB 1: CITY DELIVERIES ───────────────────────────────────────── */}
        {activeTab === "deliveries" && (
          <div className="space-y-3">
            {/* Scan Parcel QR Button */}
            <button
              onClick={() => setShowScanner(true)}
              className="w-full py-3 px-4 rounded-2xl bg-[#111111] text-white text-sm font-bold flex items-center justify-center gap-2 shadow-sm"
            >
              <QrCode className="w-4 h-4" />
              Scan Parcel QR to Mark Dispatched
            </button>

            <div className="flex items-center gap-2 overflow-x-auto pb-1">
              {(["ready", "dispatched", "delivered", "all"] as const).map(
                (f) => (
                  <button
                    key={f}
                    onClick={() => setDeliveryFilter(f)}
                    className={`px-3.5 py-1.5 rounded-full text-xs font-bold capitalize whitespace-nowrap transition ${
                      deliveryFilter === f
                        ? "bg-[#111111] text-white"
                        : "bg-white border border-[#EAEAEA] text-[#555]"
                    }`}
                  >
                    {f === "ready"
                      ? `Ready (${readyCount})`
                      : f === "dispatched"
                      ? `Dispatched (${dispatchedCount})`
                      : f}
                  </button>
                )
              )}
            </div>

            <div className="flex items-center gap-2 bg-white border border-[#EAEAEA] rounded-2xl px-3.5 py-2.5">
              <Search className="w-4 h-4 text-[#888]" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search customer, shop, phone, area..."
                className="flex-1 text-sm bg-transparent outline-none"
              />
            </div>

            {cityDeliveries.length === 0 ? (
              <div className="bg-white border border-[#EAEAEA] rounded-2xl p-8 text-center text-sm text-[#707072]">
                No {deliveryFilter === "all" ? "" : deliveryFilter} deliveries in{" "}
                {config.city}.
              </div>
            ) : (
              cityDeliveries.map((d) => (
                <div
                  key={`${d.kind}-${d.id}`}
                  className="bg-white border border-[#EAEAEA] rounded-2xl p-4 space-y-3 shadow-sm"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                            d.kind === "wholesale"
                              ? "bg-indigo-50 text-indigo-700"
                              : "bg-sky-50 text-sky-700"
                          }`}
                        >
                          {d.kind === "wholesale" ? "Wholesaler" : "Customer"}
                        </span>
                        <span className="text-xs text-[#707072]">
                          {d.subtitle}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setDeliveringItem(d);
                          setDeliveryNote("");
                          setSwipeProgress(0);
                        }}
                        className="text-left group"
                      >
                        <h3 className="font-bold text-base text-[#111111] mt-1 group-hover:underline flex items-center gap-1.5">
                          <span>{d.title}</span>
                          <span className="text-[11px] font-semibold text-[#707072]">
                            · View Details →
                          </span>
                        </h3>
                      </button>
                    </div>

                    <div className="text-right">
                      <div className="font-bold text-base text-[#111111]">
                        ₹{d.amount.toLocaleString("en-IN")}
                      </div>
                      <span
                        className={`inline-flex items-center gap-1 text-[10px] font-bold uppercase px-2 py-0.5 rounded-full ${
                          d.status === "delivered"
                            ? "bg-emerald-50 text-[#007D48]"
                            : "bg-amber-50 text-amber-700"
                        }`}
                      >
                        {d.status === "delivered" ? (
                          <CheckCircle2 className="w-3 h-3" />
                        ) : (
                          <Clock className="w-3 h-3" />
                        )}
                        {d.status}
                      </span>
                    </div>
                  </div>

                  {d.address && (
                    <div className="flex items-start gap-2 text-xs text-[#444] bg-[#F8F8F9] p-2.5 rounded-xl">
                      <MapPin className="w-4 h-4 text-[#707072] flex-shrink-0 mt-0.5" />
                      <span>{d.address}</span>
                    </div>
                  )}

                  {d.items.length > 0 && (
                    <div className="text-xs text-[#555] space-y-1 border-t border-[#F0F0F0] pt-2">
                      {d.items.map((it: any, i: number) => (
                        <div key={i} className="flex justify-between">
                          <span>
                            {it.name || it.product_name}{" "}
                            {it.weight ? `(${it.weight})` : ""}
                          </span>
                          <span className="font-semibold">
                            × {it.quantity || it.qty || 1}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Action buttons */}
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    {d.phone && (
                      <a
                        href={`tel:${d.phone}`}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-50 text-[#007D48] text-xs font-bold"
                      >
                        <Phone className="w-3.5 h-3.5" /> Call
                      </a>
                    )}
                    {d.phone && (
                      <a
                        href={`https://wa.me/91${d.phone.replace(/\D/g, "").slice(-10)}`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-green-50 text-green-700 text-xs font-bold"
                      >
                        <MessageCircle className="w-3.5 h-3.5" /> WhatsApp
                      </a>
                    )}
                    {(d.status === "packed" ||
                      d.status === "ready_for_dispatch" ||
                      d.status === "ready_for_pickup") && (
                      <button
                        onClick={() => handleManualDispatch(d)}
                        disabled={submitting}
                        className="ml-auto inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-purple-600 text-white text-xs font-bold"
                      >
                        <Send className="w-3.5 h-3.5" /> Mark Dispatched
                      </button>
                    )}

                    {(d.status === "dispatched" ||
                      d.status === "out_for_delivery") && (
                      <button
                        onClick={() => {
                          setDeliveringItem(d);
                          setDeliveryNote("");
                          setSwipeProgress(0);
                        }}
                        className="ml-auto inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#111111] text-white text-xs font-bold"
                      >
                        View Details &amp; Deliver →
                      </button>
                    )}
                  </div>

                  {d.status === "delivered" && d.delivered_by && (
                    <div className="text-[11px] text-[#007D48] font-medium">
                      Delivered by {d.delivered_by}
                      {d.delivery_note ? ` — "${d.delivery_note}"` : ""}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        )}

        {/* ── TAB 2: GIVE SAMPLES ──────────────────────────────────────────── */}
        {activeTab === "samples" && (
          <div className="space-y-4">
            <form
              onSubmit={handleSaveSample}
              className="bg-white border border-[#EAEAEA] rounded-2xl p-4 space-y-3"
            >
              <h2 className="font-bold text-base text-[#111111]">
                Record Free Sample Given
              </h2>
              <p className="text-xs text-[#707072]">
                Updates Admin → Free Samples in real time.
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  required
                  placeholder="Shop / Customer Name *"
                  value={sampleForm.shop_name}
                  onChange={(e) =>
                    setSampleForm({ ...sampleForm, shop_name: e.target.value })
                  }
                  className="px-3 py-2.5 text-sm border border-[#E5E5E5] rounded-xl"
                />
                <input
                  type="text"
                  placeholder="Contact Person Name"
                  value={sampleForm.contact_name}
                  onChange={(e) =>
                    setSampleForm({
                      ...sampleForm,
                      contact_name: e.target.value,
                    })
                  }
                  className="px-3 py-2.5 text-sm border border-[#E5E5E5] rounded-xl"
                />
                <input
                  type="tel"
                  required
                  placeholder="Phone Number *"
                  value={sampleForm.phone}
                  onChange={(e) =>
                    setSampleForm({ ...sampleForm, phone: e.target.value })
                  }
                  className="px-3 py-2.5 text-sm border border-[#E5E5E5] rounded-xl"
                />
                <input
                  type="text"
                  placeholder="Area / Address"
                  value={sampleForm.address}
                  onChange={(e) =>
                    setSampleForm({ ...sampleForm, address: e.target.value })
                  }
                  className="px-3 py-2.5 text-sm border border-[#E5E5E5] rounded-xl"
                />
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-[#444]">
                    Sample Products Given
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setSampleItems([
                        ...sampleItems,
                        { name: "", weight: "100g", quantity: 1 },
                      ])
                    }
                    className="inline-flex items-center gap-1 text-xs font-bold text-[#111111]"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add Product
                  </button>
                </div>

                {sampleItems.map((item, idx) => (
                  <div key={idx} className="grid grid-cols-12 gap-2">
                    <input
                      list="rnr-products-list"
                      placeholder="Product name *"
                      value={item.name}
                      onChange={(e) => {
                        const next = [...sampleItems];
                        next[idx].name = e.target.value;
                        setSampleItems(next);
                      }}
                      className="col-span-6 px-3 py-2 text-sm border border-[#E5E5E5] rounded-xl"
                    />
                    <input
                      placeholder="Weight"
                      value={item.weight}
                      onChange={(e) => {
                        const next = [...sampleItems];
                        next[idx].weight = e.target.value;
                        setSampleItems(next);
                      }}
                      className="col-span-3 px-2.5 py-2 text-sm border border-[#E5E5E5] rounded-xl"
                    />
                    <input
                      type="number"
                      min={1}
                      value={item.quantity}
                      onChange={(e) => {
                        const next = [...sampleItems];
                        next[idx].quantity = Number(e.target.value || 1);
                        setSampleItems(next);
                      }}
                      className="col-span-2 px-2 py-2 text-sm border border-[#E5E5E5] rounded-xl"
                    />
                    {sampleItems.length > 1 && (
                      <button
                        type="button"
                        onClick={() =>
                          setSampleItems(sampleItems.filter((_, i) => i !== idx))
                        }
                        className="col-span-1 flex items-center justify-center text-red-500"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                ))}
                <datalist id="rnr-products-list">
                  {catalogProducts.map((p) => (
                    <option key={p.id} value={p.name} />
                  ))}
                </datalist>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] text-[#707072] mb-1">
                    Follow-up Date (optional)
                  </label>
                  <input
                    type="date"
                    value={sampleForm.follow_up_date}
                    onChange={(e) =>
                      setSampleForm({
                        ...sampleForm,
                        follow_up_date: e.target.value,
                      })
                    }
                    className="w-full px-3 py-2 text-sm border border-[#E5E5E5] rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-[#707072] mb-1">
                    Notes
                  </label>
                  <input
                    type="text"
                    placeholder="Feedback or remarks..."
                    value={sampleForm.notes}
                    onChange={(e) =>
                      setSampleForm({ ...sampleForm, notes: e.target.value })
                    }
                    className="w-full px-3 py-2 text-sm border border-[#E5E5E5] rounded-xl"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-3 bg-[#111111] text-white text-sm font-bold rounded-xl"
              >
                {submitting ? "Saving..." : "Save Sample Entry"}
              </button>
            </form>

            {/* Recent Samples */}
            <div className="space-y-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#707072]">
                Recent Samples ({samples.length})
              </h3>
              {samples.slice(0, 8).map((s) => (
                <div
                  key={s.id}
                  className="bg-white border border-[#EAEAEA] rounded-2xl p-3 text-xs space-y-1"
                >
                  <div className="flex justify-between font-bold text-[#111111]">
                    <span>{s.shop_name}</span>
                    <span>{s.given_date}</span>
                  </div>
                  <div className="text-[#555]">
                    {s.phone} ·{" "}
                    {(s.products || [])
                      .map((p: any) => `${p.name} (${p.weight} ×${p.quantity})`)
                      .join(", ")}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ── TAB 3: EXPIRED PICKUPS & COMPLAINTS ──────────────────────────── */}
        {activeTab === "issues" && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={() => setIssueMode("expired_collection")}
                className={`py-2.5 px-3 rounded-xl text-xs font-bold border ${
                  issueMode === "expired_collection"
                    ? "bg-[#111111] text-white border-[#111111]"
                    : "bg-white border-[#EAEAEA] text-[#555]"
                }`}
              >
                Expired Stock Pickup
              </button>
              <button
                onClick={() => setIssueMode("complaint")}
                className={`py-2.5 px-3 rounded-xl text-xs font-bold border ${
                  issueMode === "complaint"
                    ? "bg-[#111111] text-white border-[#111111]"
                    : "bg-white border-[#EAEAEA] text-[#555]"
                }`}
              >
                Log Complaint
              </button>
            </div>

            <form
              onSubmit={handleSaveIssue}
              className="bg-white border border-[#EAEAEA] rounded-2xl p-4 space-y-3"
            >
              {wholesalers.length > 0 && (
                <select
                  defaultValue=""
                  onChange={(e) => fillWholesalerToIssue(e.target.value)}
                  className="w-full px-3 py-2.5 text-sm border border-[#E5E5E5] rounded-xl bg-white"
                >
                  <option value="">Quick-pick Wholesaler (optional)</option>
                  {wholesalers.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.shop_name} ({w.phone})
                    </option>
                  ))}
                </select>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  required
                  placeholder="Shop / Customer Name *"
                  value={issueForm.shop_name}
                  onChange={(e) =>
                    setIssueForm({ ...issueForm, shop_name: e.target.value })
                  }
                  className="px-3 py-2.5 text-sm border border-[#E5E5E5] rounded-xl"
                />
                <input
                  type="tel"
                  placeholder="Phone Number"
                  value={issueForm.phone}
                  onChange={(e) =>
                    setIssueForm({ ...issueForm, phone: e.target.value })
                  }
                  className="px-3 py-2.5 text-sm border border-[#E5E5E5] rounded-xl"
                />
              </div>

              {issueMode === "expired_collection" ? (
                <div className="grid grid-cols-2 gap-3">
                  <input
                    list="rnr-products-list"
                    required
                    placeholder="Expired Product *"
                    value={issueForm.product_name}
                    onChange={(e) =>
                      setIssueForm({
                        ...issueForm,
                        product_name: e.target.value,
                      })
                    }
                    className="col-span-2 px-3 py-2.5 text-sm border border-[#E5E5E5] rounded-xl"
                  />
                  <input
                    type="text"
                    placeholder="Batch No"
                    value={issueForm.batch_no}
                    onChange={(e) =>
                      setIssueForm({ ...issueForm, batch_no: e.target.value })
                    }
                    className="px-3 py-2.5 text-sm border border-[#E5E5E5] rounded-xl"
                  />
                  <input
                    type="number"
                    min={1}
                    placeholder="Qty Collected"
                    value={issueForm.quantity}
                    onChange={(e) =>
                      setIssueForm({
                        ...issueForm,
                        quantity: Number(e.target.value || 1),
                      })
                    }
                    className="px-3 py-2.5 text-sm border border-[#E5E5E5] rounded-xl"
                  />
                  <div className="col-span-2">
                    <label className="block text-[11px] text-[#707072] mb-1">
                      Expiry Date on Packet
                    </label>
                    <input
                      type="date"
                      value={issueForm.expiry_date}
                      onChange={(e) =>
                        setIssueForm({
                          ...issueForm,
                          expiry_date: e.target.value,
                        })
                      }
                      className="w-full px-3 py-2 text-sm border border-[#E5E5E5] rounded-xl"
                    />
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-3">
                  <select
                    value={issueForm.category}
                    onChange={(e) =>
                      setIssueForm({ ...issueForm, category: e.target.value })
                    }
                    className="px-3 py-2.5 text-sm border border-[#E5E5E5] rounded-xl bg-white"
                  >
                    <option>Quality / Packaging</option>
                    <option>Damaged Stock</option>
                    <option>Missing Item</option>
                    <option>Billing / Rate Issue</option>
                    <option>Delivery Delay</option>
                    <option>Other</option>
                  </select>
                  <select
                    value={issueForm.severity}
                    onChange={(e) =>
                      setIssueForm({
                        ...issueForm,
                        severity: e.target.value as any,
                      })
                    }
                    className="px-3 py-2.5 text-sm border border-[#E5E5E5] rounded-xl bg-white"
                  >
                    <option value="low">Low Priority</option>
                    <option value="medium">Medium Priority</option>
                    <option value="high">High Priority</option>
                  </select>
                </div>
              )}

              <textarea
                rows={3}
                placeholder={
                  issueMode === "expired_collection"
                    ? "Replacement or billing adjustment note..."
                    : "Describe the customer/shop complaint *"
                }
                value={issueForm.notes}
                onChange={(e) =>
                  setIssueForm({ ...issueForm, notes: e.target.value })
                }
                className="w-full px-3 py-2.5 text-sm border border-[#E5E5E5] rounded-xl"
              />

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-3 bg-[#111111] text-white text-sm font-bold rounded-xl"
              >
                {submitting
                  ? "Saving..."
                  : issueMode === "expired_collection"
                  ? "Log Expired Collection"
                  : "Submit Complaint"}
              </button>
            </form>

            {/* Recent Logs */}
            <div className="space-y-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#707072]">
                Recent Pickups & Complaints
              </h3>
              {fieldLogs
                .filter((l) => l.type !== "inquiry")
                .slice(0, 8)
                .map((l) => (
                  <div
                    key={l.id}
                    className="bg-white border border-[#EAEAEA] rounded-2xl p-3 text-xs space-y-1"
                  >
                    <div className="flex justify-between font-bold">
                      <span>{l.shop_name}</span>
                      <span className="uppercase text-[10px] px-2 py-0.5 rounded-full bg-amber-50 text-amber-800">
                        {l.status}
                      </span>
                    </div>
                    <div className="text-[#555]">
                      {l.type === "expired_collection"
                        ? `Expired: ${l.product_name} × ${l.quantity || 1}`
                        : `Complaint (${l.category}): ${l.notes}`}
                    </div>
                  </div>
                ))}
            </div>
          </div>
        )}

        {/* ── TAB 4: SHOP INQUIRIES / LEADS ────────────────────────────────── */}
        {activeTab === "inquiries" && (
          <div className="space-y-4">
            <form
              onSubmit={handleSaveInquiry}
              className="bg-white border border-[#EAEAEA] rounded-2xl p-4 space-y-3"
            >
              <h2 className="font-bold text-base text-[#111111]">
                New Shop / Customer Inquiry
              </h2>
              <p className="text-xs text-[#707072]">
                Save shop contact details for future follow-up or wholesale
                conversion.
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  required
                  placeholder="Shop / Business Name *"
                  value={inquiryForm.shop_name}
                  onChange={(e) =>
                    setInquiryForm({
                      ...inquiryForm,
                      shop_name: e.target.value,
                    })
                  }
                  className="px-3 py-2.5 text-sm border border-[#E5E5E5] rounded-xl"
                />
                <input
                  type="text"
                  placeholder="Owner / Contact Name"
                  value={inquiryForm.contact_name}
                  onChange={(e) =>
                    setInquiryForm({
                      ...inquiryForm,
                      contact_name: e.target.value,
                    })
                  }
                  className="px-3 py-2.5 text-sm border border-[#E5E5E5] rounded-xl"
                />
                <input
                  type="tel"
                  required
                  placeholder="Phone Number *"
                  value={inquiryForm.phone}
                  onChange={(e) =>
                    setInquiryForm({ ...inquiryForm, phone: e.target.value })
                  }
                  className="px-3 py-2.5 text-sm border border-[#E5E5E5] rounded-xl"
                />
                <input
                  type="text"
                  placeholder="Area / Address"
                  value={inquiryForm.address}
                  onChange={(e) =>
                    setInquiryForm({ ...inquiryForm, address: e.target.value })
                  }
                  className="px-3 py-2.5 text-sm border border-[#E5E5E5] rounded-xl"
                />
              </div>

              <div>
                <label className="block text-[11px] text-[#707072] mb-1">
                  Next Follow-up Date (optional)
                </label>
                <input
                  type="date"
                  value={inquiryForm.follow_up_date}
                  onChange={(e) =>
                    setInquiryForm({
                      ...inquiryForm,
                      follow_up_date: e.target.value,
                    })
                  }
                  className="w-full px-3 py-2 text-sm border border-[#E5E5E5] rounded-xl"
                />
              </div>

              <textarea
                rows={3}
                placeholder="Interested masalas, shop size, or visit notes..."
                value={inquiryForm.notes}
                onChange={(e) =>
                  setInquiryForm({ ...inquiryForm, notes: e.target.value })
                }
                className="w-full px-3 py-2.5 text-sm border border-[#E5E5E5] rounded-xl"
              />

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-3 bg-[#111111] text-white text-sm font-bold rounded-xl"
              >
                {submitting ? "Saving..." : "Save Shop Inquiry"}
              </button>
            </form>

            <div className="space-y-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#707072]">
                Recent Shop Inquiries
              </h3>
              {fieldLogs
                .filter((l) => l.type === "inquiry")
                .slice(0, 8)
                .map((l) => (
                  <div
                    key={l.id}
                    className="bg-white border border-[#EAEAEA] rounded-2xl p-3 text-xs space-y-1"
                  >
                    <div className="flex justify-between font-bold">
                      <span>{l.shop_name}</span>
                      <span className="uppercase text-[10px] px-2 py-0.5 rounded-full bg-blue-50 text-blue-700">
                        {l.status}
                      </span>
                    </div>
                    <div className="text-[#555]">
                      {l.contact_name} · {l.phone}
                    </div>
                    {l.notes && <div className="text-[#707072]">{l.notes}</div>}
                  </div>
                ))}
            </div>
          </div>
        )}
      </main>

      {/* Full Order Detail Screen with Swipe-to-Deliver */}
      {deliveringItem && (
        <div className="fixed inset-0 z-50 bg-[#F7F7F8] flex flex-col overflow-y-auto">
          <div className="sticky top-0 z-10 bg-white border-b border-[#EAEAEA] px-4 py-3 flex items-center justify-between">
            <button
              type="button"
              onClick={() => {
                setDeliveringItem(null);
                setSwipeProgress(0);
                setSwipeOffset(0);
              }}
              className="text-sm font-bold text-[#111111] flex items-center gap-1.5"
            >
              ← Back to Deliveries
            </button>
            <span className="text-xs font-bold uppercase px-2.5 py-1 rounded-full bg-amber-50 text-amber-700">
              {deliveringItem.status}
            </span>
          </div>

          <div className="max-w-xl w-full mx-auto p-4 space-y-4 flex-1 pb-10">
            {/* Customer & Amount Card */}
            <div className="bg-white border border-[#EAEAEA] rounded-2xl p-4 space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                      deliveringItem.kind === "wholesale"
                        ? "bg-indigo-50 text-indigo-700"
                        : "bg-sky-50 text-sky-700"
                    }`}
                  >
                    {deliveringItem.kind === "wholesale"
                      ? "Wholesaler"
                      : "Customer"}
                  </span>
                  <h2 className="font-bold text-xl text-[#111111] mt-1.5">
                    {deliveringItem.title}
                  </h2>
                  <p className="text-xs text-[#707072] mt-0.5">
                    {deliveringItem.subtitle}
                  </p>
                </div>
                <div className="text-right">
                  <div className="text-[11px] font-semibold text-[#707072] uppercase">
                    Amount
                  </div>
                  <div className="font-bold text-xl text-[#111111]">
                    ₹{deliveringItem.amount.toLocaleString("en-IN")}
                  </div>
                </div>
              </div>

              {deliveringItem.phone && (
                <div className="pt-2 border-t border-[#F0F0F0] flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-[11px] font-semibold text-[#707072]">
                      Phone Number
                    </div>
                    <div className="font-bold text-sm text-[#111111]">
                      {deliveringItem.phone}
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <a
                      href={`tel:${deliveringItem.phone}`}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-50 text-[#007D48] text-xs font-bold"
                    >
                      <Phone className="w-3.5 h-3.5" /> Call
                    </a>
                    <a
                      href={`https://wa.me/91${deliveringItem.phone.replace(/\D/g, "").slice(-10)}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-green-50 text-green-700 text-xs font-bold"
                    >
                      <MessageCircle className="w-3.5 h-3.5" /> WhatsApp
                    </a>
                  </div>
                </div>
              )}

              {deliveringItem.address && (
                <div className="pt-2 border-t border-[#F0F0F0]">
                  <div className="text-[11px] font-semibold text-[#707072] mb-1">
                    Full Delivery Address
                  </div>
                  <div className="flex items-start gap-2 text-sm text-[#222] bg-[#F8F8F9] p-3 rounded-xl">
                    <MapPin className="w-4 h-4 text-[#707072] flex-shrink-0 mt-0.5" />
                    <span>{deliveringItem.address}</span>
                  </div>
                </div>
              )}
            </div>

            {/* Items List */}
            {deliveringItem.items?.length > 0 && (
              <div className="bg-white border border-[#EAEAEA] rounded-2xl p-4 space-y-2.5">
                <div className="text-xs font-bold uppercase tracking-wider text-[#707072]">
                  Items in Package ({deliveringItem.items.length})
                </div>
                <div className="divide-y divide-[#F0F0F0]">
                  {deliveringItem.items.map((it: any, i: number) => (
                    <div
                      key={i}
                      className="py-2 flex items-center justify-between text-sm"
                    >
                      <span className="font-medium text-[#111111]">
                        {it.name || it.product_name}{" "}
                        {it.weight ? (
                          <span className="text-[#707072]">({it.weight})</span>
                        ) : (
                          ""
                        )}
                      </span>
                      <span className="font-bold text-[#111111]">
                        × {it.quantity || it.qty || 1}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Action Area */}
            {(deliveringItem.status === "packed" ||
              deliveringItem.status === "ready_for_dispatch" ||
              deliveringItem.status === "ready_for_pickup") && (
              <button
                type="button"
                disabled={submitting}
                onClick={async () => {
                  await handleManualDispatch(deliveringItem);
                  setDeliveringItem(null);
                }}
                className="w-full py-3.5 rounded-2xl bg-purple-600 text-white text-sm font-bold flex items-center justify-center gap-2"
              >
                <Send className="w-4 h-4" /> Mark Dispatched
              </button>
            )}

            {(deliveringItem.status === "dispatched" ||
              deliveringItem.status === "out_for_delivery") && (
              <div className="bg-white border border-[#EAEAEA] rounded-2xl p-4 space-y-4">
                <div>
                  <label className="block text-xs font-bold text-[#555] mb-1.5">
                    Delivery Note (Optional)
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Received by Ramesh / Cash paid"
                    value={deliveryNote}
                    onChange={(e) => setDeliveryNote(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm border border-[#E5E5E5] rounded-xl"
                  />
                </div>

                {/* Real Draggable Circle Swipe-to-Confirm */}
                <div>
                  <div
                    ref={swipeTrackRef}
                    className="relative h-14 rounded-full bg-[#E8F5EE] border-2 border-[#007D48]/30 overflow-hidden select-none flex items-center justify-center"
                  >
                    <div
                      className="absolute inset-y-0 left-0 bg-[#007D48]/20 pointer-events-none"
                      style={{
                        width: `${swipeOffset + 52}px`,
                        transition: isSwiping ? "none" : "width 200ms ease",
                      }}
                    />
                    <span className="text-xs font-bold uppercase tracking-wider text-[#007D48] pointer-events-none pl-10">
                      {submitting
                        ? "Updating Delivery..."
                        : swipeProgress >= 88
                        ? "Release to Mark Delivered!"
                        : "Slide Circle to Deliver →"}
                    </span>
                    <div
                      role="slider"
                      aria-label="Slide circle right to mark delivered"
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={swipeProgress}
                      onPointerDown={(e) => {
                        if (submitting) return;
                        e.currentTarget.setPointerCapture(e.pointerId);
                        const trackWidth =
                          swipeTrackRef.current?.clientWidth || 280;
                        swipeMaxRef.current = Math.max(1, trackWidth - 56);
                        swipeStartXRef.current = e.clientX;
                        setIsSwiping(true);
                      }}
                      onPointerMove={(e) => {
                        if (swipeStartXRef.current === null || submitting) return;
                        const max = swipeMaxRef.current || 1;
                        const dx = e.clientX - swipeStartXRef.current;
                        const clamped = Math.max(0, Math.min(max, dx));
                        setSwipeOffset(clamped);
                        setSwipeProgress(Math.round((clamped / max) * 100));
                      }}
                      onPointerUp={() => {
                        if (swipeStartXRef.current === null) return;
                        const max = swipeMaxRef.current || 1;
                        const reached = swipeOffset / max >= 0.88;
                        swipeStartXRef.current = null;
                        setIsSwiping(false);
                        if (reached && !submitting) {
                          setSwipeOffset(max);
                          setSwipeProgress(100);
                          handleConfirmDelivered();
                        } else {
                          setSwipeOffset(0);
                          setSwipeProgress(0);
                        }
                      }}
                      onPointerCancel={() => {
                        swipeStartXRef.current = null;
                        setIsSwiping(false);
                        setSwipeOffset(0);
                        setSwipeProgress(0);
                      }}
                      style={{
                        transform: `translateX(${swipeOffset}px)`,
                        transition: isSwiping ? "none" : "transform 200ms ease",
                      }}
                      className="absolute left-1 top-1 w-11 h-11 rounded-full bg-[#007D48] text-white shadow-md flex items-center justify-center touch-none cursor-grab active:cursor-grabbing select-none"
                    >
                      <CheckCircle2 className="w-5 h-5" />
                    </div>
                  </div>
                  <p className="text-[11px] text-[#707072] text-center mt-1.5">
                    Drag the green circle all the way to the right
                  </p>
                </div>
              </div>
            )}

            {deliveringItem.status === "delivered" && (
              <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4 text-center text-sm font-bold text-[#007D48]">
                ✓ Delivered
                {deliveringItem.delivered_by
                  ? ` by ${deliveringItem.delivered_by}`
                  : ""}
                {deliveringItem.delivery_note
                  ? ` — "${deliveringItem.delivery_note}"`
                  : ""}
              </div>
            )}
          </div>
        </div>
      )}

      <ParcelQrScannerModal
        open={showScanner}
        onClose={() => setShowScanner(false)}
        onScanCode={handleQrDispatch}
      />

      {/* Bottom Mobile Navigation */}
      <nav className="fixed bottom-0 inset-x-0 z-40 bg-white border-t border-[#EAEAEA] px-2 py-1.5">
        <div className="max-w-2xl mx-auto grid grid-cols-4 gap-1">
          {[
            { key: "deliveries" as const, label: "Deliveries", icon: Truck },
            { key: "samples" as const, label: "Samples", icon: FlaskConical },
            {
              key: "issues" as const,
              label: "Expired/Issues",
              icon: AlertTriangle,
            },
            { key: "inquiries" as const, label: "Inquiries", icon: UserPlus },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                onClick={() => setActiveTab(tab.key)}
                className={`flex flex-col items-center justify-center py-1.5 rounded-xl text-[11px] font-bold transition ${
                  active ? "text-[#111111] bg-[#F3F3F5]" : "text-[#707072]"
                }`}
              >
                <Icon className="w-5 h-5 mb-0.5" />
                {tab.label}
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
