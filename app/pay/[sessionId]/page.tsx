"use client";

import { useEffect, useState, use } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { onAuthStateChanged } from "firebase/auth";
import { auth } from "@/lib/firebase/config";
import { useCartStore } from "@/lib/store/cartStore";
import {
  CheckCircle2,
  Clock,
  Loader2,
  ShieldCheck,
  XCircle,
  ArrowRight,
  Copy,
} from "lucide-react";

type SessionInfo = {
  amount: number;
  upi_id: string;
  merchant_name: string;
  qrImage: string;
  upiUri: string;
  links: { gpay: string; phonepe: string; paytm: string; bhim: string };
  expires_at: string;
  externalCheckoutUrl?: string;
};

export default function YoupiPayPage({
  params,
}: {
  params: Promise<{ sessionId: string }>;
}) {
  const { sessionId } = use(params);
  const router = useRouter();
  const { clearCart } = useCartStore();

  const [status, setStatus] = useState<"loading" | "pending" | "success" | "failed">(
    "loading"
  );
  const [session, setSession] = useState<SessionInfo | null>(null);
  const [orderId, setOrderId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState("");
  const [secondsLeft, setSecondsLeft] = useState(300);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const unsub = onAuthStateChanged(auth, async (user) => {
      if (!user) {
        if (!cancelled) {
          setStatus("failed");
          setErrorMsg("Please sign in to complete your payment.");
        }
        return;
      }

      const poll = async () => {
        if (cancelled) return;
        try {
          const token = await user.getIdToken();
          const res = await fetch(
            `/api/v1/youpi/verify?ref=${encodeURIComponent(sessionId)}`,
            { headers: { Authorization: `Bearer ${token}` } }
          );
          const data = await res.json();
          if (cancelled) return;

          if (res.ok && data.status === "SUCCESS" && data.orderId) {
            setOrderId(data.orderId);
            setStatus("success");
            clearCart();
            return;
          }

          if (data.status === "FAILED" || !res.ok) {
            setStatus("failed");
            setErrorMsg(
              data.error || "Payment expired or cancelled. No order was placed."
            );
            return;
          }

          if (data.session) {
            setSession(data.session);
            setStatus("pending");
          }

          timer = setTimeout(poll, 3500);
        } catch {
          if (!cancelled) {
            timer = setTimeout(poll, 4000);
          }
        }
      };

      poll();
    });

    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
      unsub();
    };
  }, [sessionId, clearCart]);

  useEffect(() => {
    if (!session?.expires_at || status !== "pending") return;
    const tick = () => {
      const rem = Math.max(
        0,
        Math.floor((new Date(session.expires_at).getTime() - Date.now()) / 1000)
      );
      setSecondsLeft(rem);
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [session?.expires_at, status]);

  const handleCancel = async () => {
    try {
      const user = auth.currentUser;
      if (user) {
        const token = await user.getIdToken();
        await fetch(`/api/v1/youpi/verify?ref=${encodeURIComponent(sessionId)}`, {
          method: "DELETE",
          headers: { Authorization: `Bearer ${token}` },
        });
      }
    } catch {
      // ignore
    }
    router.push("/checkout");
  };

  const mins = String(Math.floor(secondsLeft / 60)).padStart(2, "0");
  const secs = String(secondsLeft % 60).padStart(2, "0");

  return (
    <div className="min-h-[80vh] bg-[#f7f7f8] flex items-center justify-center px-4 py-12">
      <div className="max-w-md w-full bg-white border border-[#e5e5e5] rounded-2xl shadow-sm overflow-hidden">
        {/* Header */}
        <div className="bg-[#111111] text-white px-6 py-4 flex items-center justify-between">
          <div>
            <div className="font-bold text-base tracking-tight">
              {session?.merchant_name || "RNRFoods"} UPI Pay
            </div>
            <div className="text-[11px] text-zinc-400">
              0% Fee · Direct Bank Settlement
            </div>
          </div>
          {status === "pending" && (
            <div className="flex items-center gap-1.5 bg-white/10 px-3 py-1 rounded-full text-xs font-mono font-bold">
              <Clock className="w-3.5 h-3.5 text-emerald-400" />
              {mins}:{secs}
            </div>
          )}
        </div>

        <div className="p-6">
          {status === "loading" && (
            <div className="py-12 text-center space-y-3">
              <Loader2 className="w-8 h-8 animate-spin mx-auto text-[#111111]" />
              <p className="text-xs text-[#707072]">Loading UPI Checkout...</p>
            </div>
          )}

          {status === "pending" && session && (
            <div className="space-y-5 text-center">
              <div>
                <div className="text-xs uppercase tracking-wider text-[#707072] font-semibold">
                  Amount to Pay
                </div>
                <div className="text-3xl font-extrabold text-[#111111] mt-0.5">
                  ₹{Number(session.amount).toLocaleString("en-IN")}
                </div>
              </div>

              {session.externalCheckoutUrl ? (
                <div className="space-y-4 py-4">
                  <p className="text-xs text-[#555]">
                    Complete your payment on the YOUPI PG Checkout Portal. This page will automatically confirm your order once payment succeeds.
                  </p>
                  <a
                    href={session.externalCheckoutUrl}
                    className="inline-flex items-center justify-center gap-2 bg-[#007d48] text-white px-5 py-3 rounded-xl text-sm font-bold hover:bg-[#006338]"
                  >
                    Open YOUPI PG Checkout
                    <ArrowRight className="w-4 h-4" />
                  </a>
                </div>
              ) : (
                <>
                  <div className="inline-block p-3 bg-white border border-[#e5e5e5] rounded-2xl">
                    <img
                      src={session.qrImage}
                      alt="Scan to pay via UPI"
                      className="w-52 h-52 mx-auto"
                    />
                  </div>

                  <div className="flex items-center justify-center gap-2 text-xs text-[#555]">
                    <span>
                      UPI ID:{" "}
                      <strong className="text-[#111111]">{session.upi_id}</strong>
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard.writeText(session.upi_id);
                        setCopied(true);
                        setTimeout(() => setCopied(false), 1500);
                      }}
                      className="p-1 rounded hover:bg-[#f5f5f5]"
                      title="Copy UPI ID"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                    {copied && (
                      <span className="text-[10px] text-[#007d48] font-bold">
                        Copied
                      </span>
                    )}
                  </div>

                  {/* 1-Tap UPI App Deep Links */}
                  <div className="grid grid-cols-2 gap-2 text-xs font-bold">
                    <a
                      href={session.links.gpay}
                      className="py-2.5 px-3 rounded-xl border border-[#e5e5e5] bg-[#fafafa] hover:bg-[#f0f0f0] text-[#111111]"
                    >
                      Google Pay
                    </a>
                    <a
                      href={session.links.phonepe}
                      className="py-2.5 px-3 rounded-xl border border-[#e5e5e5] bg-[#fafafa] hover:bg-[#f0f0f0] text-[#111111]"
                    >
                      PhonePe
                    </a>
                    <a
                      href={session.links.paytm}
                      className="py-2.5 px-3 rounded-xl border border-[#e5e5e5] bg-[#fafafa] hover:bg-[#f0f0f0] text-[#111111]"
                    >
                      Paytm
                    </a>
                    <a
                      href={session.links.bhim}
                      className="py-2.5 px-3 rounded-xl border border-[#e5e5e5] bg-[#fafafa] hover:bg-[#f0f0f0] text-[#111111]"
                    >
                      Any UPI App
                    </a>
                  </div>
                </>
              )}

              {/* Live Bank Observer Status */}
              <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3 flex items-center justify-center gap-2 text-xs text-[#007d48] font-medium">
                <Loader2 className="w-4 h-4 animate-spin flex-shrink-0" />
                <span>
                  Waiting for automatic bank credit confirmation... Do not close
                  this window.
                </span>
              </div>

              <div className="flex items-center justify-center gap-1.5 text-[11px] text-[#707072]">
                <ShieldCheck className="w-3.5 h-3.5 text-[#007d48]" />
                <span>Order is confirmed automatically as soon as payment is received</span>
              </div>

              <button
                type="button"
                onClick={handleCancel}
                className="text-xs text-[#707072] underline hover:text-[#111111]"
              >
                Cancel &amp; Return to Checkout
              </button>
            </div>
          )}

          {status === "success" && (
            <div className="py-4 text-center space-y-4">
              <CheckCircle2 className="w-12 h-12 mx-auto text-[#007d48]" />
              <h1 className="text-2xl font-bold text-[#111111]">
                Payment Received &amp; Order Placed!
              </h1>
              <p className="text-sm text-[#555]">
                Your Order ID is{" "}
                <strong className="font-mono text-[#111111]">#{orderId}</strong>.
                Your receipt has been emailed to you.
              </p>
              <Link
                href="/account"
                className="w-full inline-flex items-center justify-center gap-2 bg-[#111111] text-white text-xs font-bold py-3.5 rounded-full hover:bg-black"
              >
                <span>Track My Order</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
          )}

          {status === "failed" && (
            <div className="py-4 text-center space-y-4">
              <XCircle className="w-12 h-12 mx-auto text-[#d30005]" />
              <h1 className="text-xl font-bold text-[#111111]">
                Payment Not Completed
              </h1>
              <p className="text-xs text-[#707072] leading-relaxed">
                {errorMsg}
              </p>
              <Link
                href="/checkout"
                className="w-full inline-flex items-center justify-center gap-2 bg-[#111111] text-white text-xs font-bold py-3.5 rounded-full hover:bg-black"
              >
                <span>Return to Checkout</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
