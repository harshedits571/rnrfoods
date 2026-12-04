"use client";

import { useState } from "react";
import { Boxes, CheckCircle2, Loader2, ArrowRight } from "lucide-react";

export default function BulkOrdersPage() {
  const [form, setForm] = useState({
    business_name: "",
    contact_name: "",
    phone: "",
    email: "",
    city: "",
    products_needed: "",
    estimated_quantity: "",
    message: "",
  });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await fetch("/api/v1/bulk-orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to submit inquiry");
      setSubmitted(true);
    } catch (err: any) {
      setError(err?.message || "Something went wrong");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-white py-12 px-4 sm:px-8">
      <div className="max-w-3xl mx-auto">
        <div className="mb-8">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#707072] mb-2">
            <Boxes className="w-4 h-4" /> Wholesale & B2B
          </span>
          <h1 className="font-display text-4xl sm:text-5xl uppercase tracking-tight text-[#111111]">
            Bulk Order Inquiry
          </h1>
          <p className="text-sm text-[#707072] mt-2">
            Ordering for a restaurant, catering service, supermarket, or wholesale distribution? Submit your requirements and our team will share custom wholesale pricing.
          </p>
        </div>

        {submitted ? (
          <div className="border border-[#e5e5e5] bg-[#fafafa] p-8 sm:p-10 text-center space-y-4">
            <CheckCircle2 className="w-12 h-12 text-[#007d48] mx-auto" />
            <h2 className="font-display text-3xl uppercase text-[#111111]">
              Bulk Inquiry Received!
            </h2>
            <p className="text-sm text-[#707072] max-w-md mx-auto">
              Thank you, {form.contact_name}. Our wholesale manager will contact you on {form.phone} with a custom quote shortly.
            </p>
          </div>
        ) : (
          <form
            onSubmit={handleSubmit}
            className="border border-[#e5e5e5] p-6 sm:p-8 space-y-4 bg-[#fafafa]"
          >
            {error && (
              <div className="p-3 bg-red-50 border border-red-200 text-xs text-[#d30005]">
                {error}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-[#4b4b4d] mb-1.5">
                  Contact Person Name *
                </label>
                <input
                  type="text"
                  required
                  value={form.contact_name}
                  onChange={(e) =>
                    setForm({ ...form, contact_name: e.target.value })
                  }
                  className="w-full px-3.5 py-2.5 bg-white border border-[#d4d4d4] text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-[#4b4b4d] mb-1.5">
                  Business / Restaurant Name
                </label>
                <input
                  type="text"
                  value={form.business_name}
                  onChange={(e) =>
                    setForm({ ...form, business_name: e.target.value })
                  }
                  className="w-full px-3.5 py-2.5 bg-white border border-[#d4d4d4] text-sm"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-[#4b4b4d] mb-1.5">
                  Phone Number *
                </label>
                <input
                  type="tel"
                  required
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  className="w-full px-3.5 py-2.5 bg-white border border-[#d4d4d4] text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-[#4b4b4d] mb-1.5">
                  Email
                </label>
                <input
                  type="email"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  className="w-full px-3.5 py-2.5 bg-white border border-[#d4d4d4] text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-[#4b4b4d] mb-1.5">
                  City / State
                </label>
                <input
                  type="text"
                  value={form.city}
                  onChange={(e) => setForm({ ...form, city: e.target.value })}
                  className="w-full px-3.5 py-2.5 bg-white border border-[#d4d4d4] text-sm"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-[#4b4b4d] mb-1.5">
                  Products Needed *
                </label>
                <input
                  type="text"
                  required
                  value={form.products_needed}
                  onChange={(e) =>
                    setForm({ ...form, products_needed: e.target.value })
                  }
                  placeholder="e.g. Turmeric Powder, Chilli Powder, Garam Masala"
                  className="w-full px-3.5 py-2.5 bg-white border border-[#d4d4d4] text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-[#4b4b4d] mb-1.5">
                  Estimated Quantity (kg / packs)
                </label>
                <input
                  type="text"
                  value={form.estimated_quantity}
                  onChange={(e) =>
                    setForm({ ...form, estimated_quantity: e.target.value })
                  }
                  placeholder="e.g. 50 kg per month"
                  className="w-full px-3.5 py-2.5 bg-white border border-[#d4d4d4] text-sm"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-[#4b4b4d] mb-1.5">
                Additional Notes
              </label>
              <textarea
                rows={3}
                value={form.message}
                onChange={(e) => setForm({ ...form, message: e.target.value })}
                className="w-full px-3.5 py-2.5 bg-white border border-[#d4d4d4] text-sm"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center justify-center gap-2 bg-[#111111] hover:bg-black text-white text-xs font-semibold px-8 h-12 rounded-full transition"
            >
              {submitting ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <>
                  <span>Submit Bulk Inquiry</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
