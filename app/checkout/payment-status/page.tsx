"use client";

import { useEffect, useState, Suspense } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { onAuthStateChanged } from "firebase/auth";
import { auth } from "@/lib/firebase/config";
import { useCartStore } from "@/lib/store/cartStore";
import { CheckCircle2, Loader2, XCircle, ArrowRight } from "lucide-react";

function PaymentStatusInner() {
  const searchParams = useSearchParams();
  const ref = searchParams.get("ref") || "";
  const { clearCart } = useCartStore();

  const [state, setState] = useState<"checking" | "success" | "failed">(
    "checking"
  );
  const [orderId, setOrderId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string>(
    "Payment was not completed or cancelled."
  );

  useEffect(() => {
    if (!ref) {
      setState("failed");
      setErrorMsg("Missing payment reference.");
      return;
    }

    let cancelled = false;
    let attempts = 0;

    const unsub = onAuthStateChanged(auth, async (user) => {
      if (!user) {
        if (!cancelled) {
          setState("failed");
          setErrorMsg("Please sign in to verify your payment.");
        }
        return;
      }

      const poll = async () => {
        if (cancelled) return;
        attempts += 1;
        try {
          const token = await user.getIdToken();
          const res = await fetch(
            `/api/v1/youpi/verify?ref=${encodeURIComponent(ref)}`,
            {
              headers: { Authorization: `Bearer ${token}` },
            }
          );
          const data = await res.json();
          if (cancelled) return;

          if (res.ok && data.status === "SUCCESS" && data.orderId) {
            setOrderId(data.orderId);
            setState("success");
            clearCart();
            return;
          }

          if (data.status === "PENDING" && attempts < 12) {
            setTimeout(poll, 2500);
            return;
          }

          setState("failed");
          setErrorMsg(
            data.error ||
              "Payment could not be confirmed. No order was placed."
          );
        } catch {
          if (attempts < 6 && !cancelled) {
            setTimeout(poll, 2500);
          } else if (!cancelled) {
            setState("failed");
          }
        }
      };

      poll();
    });

    return () => {
      cancelled = true;
      unsub();
    };
  }, [ref, clearCart]);

  return (
    <div className="min-h-[70vh] bg-white flex items-center justify-center px-4 py-16">
      <div className="max-w-md w-full bg-[#f5f5f5] border border-[#cacacb] p-8 text-center space-y-5">
        {state === "checking" && (
          <>
            <Loader2 className="w-10 h-10 animate-spin mx-auto text-[#111111]" />
            <h1 className="text-xl font-semibold text-[#111111]">
              Verifying Your Payment...
            </h1>
            <p className="text-xs text-[#707072] leading-relaxed">
              Please wait while we confirm your UPI payment directly with the
              payment gateway. Do not close this page.
            </p>
          </>
        )}

        {state === "success" && (
          <>
            <CheckCircle2 className="w-12 h-12 mx-auto text-[#007d48]" />
            <h1 className="text-2xl font-semibold text-[#111111]">
              Payment Confirmed &amp; Order Placed!
            </h1>
            <p className="text-sm text-[#39393b]">
              Your Order ID is{" "}
              <strong className="font-mono text-[#111111]">#{orderId}</strong>.
              We have sent your order confirmation to your email.
            </p>
            <div className="pt-2 flex flex-col gap-2">
              <Link
                href="/account"
                className="w-full inline-flex items-center justify-center gap-2 bg-[#111111] text-white text-xs font-semibold py-3.5 rounded-full hover:bg-black"
              >
                <span>Track My Order</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
              <Link
                href="/products"
                className="text-xs text-[#707072] underline py-2"
              >
                Continue Shopping
              </Link>
            </div>
          </>
        )}

        {state === "failed" && (
          <>
            <XCircle className="w-12 h-12 mx-auto text-[#d30005]" />
            <h1 className="text-2xl font-semibold text-[#111111]">
              Payment Not Completed
            </h1>
            <p className="text-xs text-[#707072] leading-relaxed">
              {errorMsg} Your cart items are still saved.
            </p>
            <div className="pt-2 flex flex-col gap-2">
              <Link
                href="/checkout"
                className="w-full inline-flex items-center justify-center gap-2 bg-[#111111] text-white text-xs font-semibold py-3.5 rounded-full hover:bg-black"
              >
                <span>Return to Checkout &amp; Try Again</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

export default function PaymentStatusPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-[60vh] flex items-center justify-center">
          <Loader2 className="w-8 h-8 animate-spin text-[#111111]" />
        </div>
      }
    >
      <PaymentStatusInner />
    </Suspense>
  );
}
