"use client";

import React, { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import { Star, MessageSquarePlus, Loader2, X } from "lucide-react";
import { onAuthStateChanged, type User } from "firebase/auth";
import { auth } from "@/lib/firebase/config";

type WebsiteReview = {
  id: string;
  name: string;
  rating: number;
  comment: string;
  created_at: string;
};

export default function Testimonials() {
  const [user, setUser] = useState<User | null>(null);
  const [reviews, setReviews] = useState<WebsiteReview[]>([]);
  const [averageRating, setAverageRating] = useState(0);
  const [loading, setLoading] = useState(true);

  const [showForm, setShowForm] = useState(false);
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [successMsg, setSuccessMsg] = useState("");

  const loadReviews = useCallback(async () => {
    try {
      const res = await fetch("/api/v1/reviews/website", { cache: "no-store" });
      const data = await res.json();
      if (res.ok && Array.isArray(data.reviews)) {
        setReviews(data.reviews);
        setAverageRating(Number(data.averageRating) || 0);
      }
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadReviews();
    const unsub = onAuthStateChanged(auth, (u) => setUser(u));
    return () => unsub();
  }, [loadReviews]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setError("");
    setSuccessMsg("");
    setSubmitting(true);
    try {
      const token = await user.getIdToken();
      const res = await fetch("/api/v1/reviews/website", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          rating,
          comment,
          name: user.displayName || user.email?.split("@")[0] || "Customer",
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to submit review");

      setReviews((prev) => [data.review, ...prev]);
      setComment("");
      setRating(5);
      setShowForm(false);
      setSuccessMsg("Thank you! Your review has been published.");
      await loadReviews();
    } catch (err: any) {
      setError(err?.message || "Failed to submit review");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="py-12 sm:py-16 bg-white border-b border-[#e5e5e5]">
      <div className="container mx-auto px-4 sm:px-8 lg:px-12 max-w-[1440px]">
        {/* Section Header */}
        <div className="mb-8 pb-4 border-b border-[#cacacb] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h2 className="text-xl sm:text-2xl md:text-3xl font-medium tracking-tight uppercase text-[#111111]">
              Customer Reviews &amp; Feedback
            </h2>
            <p className="text-xs text-[#707072] mt-1">
              Genuine reviews from signed-in RNRFoods customers
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {reviews.length > 0 && (
              <div className="flex items-center gap-1.5 text-xs text-[#111111] font-semibold">
                <div className="flex text-[#111111]">
                  {[...Array(5)].map((_, i) => (
                    <Star
                      key={i}
                      className={`w-3.5 h-3.5 ${
                        i < Math.round(averageRating)
                          ? "fill-current"
                          : "text-[#cacacb]"
                      }`}
                    />
                  ))}
                </div>
                <span>
                  {averageRating} / 5.0 ({reviews.length})
                </span>
              </div>
            )}

            {user ? (
              <button
                type="button"
                onClick={() => {
                  setShowForm((s) => !s);
                  setError("");
                  setSuccessMsg("");
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#111111] hover:bg-[#222222] text-white text-xs font-semibold rounded-full transition"
              >
                <MessageSquarePlus className="w-3.5 h-3.5" />
                Write a Review
              </button>
            ) : (
              <Link
                href="/login?next=/"
                className="inline-flex items-center gap-1.5 px-4 py-2 border border-[#111111] text-[#111111] hover:bg-[#111111] hover:text-white text-xs font-semibold rounded-full transition"
              >
                <MessageSquarePlus className="w-3.5 h-3.5" />
                Sign in to Write a Review
              </Link>
            )}
          </div>
        </div>

        {successMsg && (
          <div className="mb-6 px-4 py-3 bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold">
            {successMsg}
          </div>
        )}

        {/* Signed-in Website Review Form */}
        {showForm && user && (
          <form
            onSubmit={handleSubmit}
            className="mb-8 bg-[#f9f9f9] border border-[#e5e5e5] p-5 sm:p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <p className="text-xs font-bold uppercase tracking-wider text-[#111111]">
                Share Your Experience with RNRFoods
              </p>
              <button
                type="button"
                onClick={() => setShowForm(false)}
                className="text-[#707072] hover:text-[#111111]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-[#4b4b4d]">
                Your Rating:
              </span>
              <div className="flex items-center gap-1">
                {[1, 2, 3, 4, 5].map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setRating(n)}
                    className="p-0.5"
                    aria-label={`Rate ${n} stars`}
                  >
                    <Star
                      className={`w-5 h-5 ${
                        n <= rating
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
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              placeholder="Write your feedback about our website, spice quality, or service..."
              className="w-full px-3.5 py-2.5 bg-white border border-[#e5e5e5] text-sm focus:outline-none focus:border-[#111111]"
            />

            {error && <p className="text-xs text-[#d30005] font-semibold">{error}</p>}

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowForm(false)}
                className="px-4 py-2 border border-[#e5e5e5] text-xs font-semibold rounded-full"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center gap-1.5 px-5 py-2 bg-[#111111] text-white text-xs font-semibold rounded-full disabled:opacity-60"
              >
                {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                Submit Review
              </button>
            </div>
          </form>
        )}

        {/* Genuine Reviews Grid */}
        {loading ? (
          <div className="flex justify-center py-12">
            <Loader2 className="w-6 h-6 animate-spin text-[#111111]" />
          </div>
        ) : reviews.length === 0 ? (
          <div className="bg-[#f9f9f9] border border-dashed border-[#cacacb] p-10 text-center">
            <p className="text-sm font-semibold text-[#111111]">
              No customer reviews yet.
            </p>
            <p className="text-xs text-[#707072] mt-1">
              Be the first signed-in customer to share your genuine feedback about RNRFoods.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-6">
            {reviews.map((item, idx) => (
              <motion.div
                key={item.id}
                initial={{ opacity: 0, y: 15 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ delay: idx * 0.05, duration: 0.35 }}
                className="bg-[#f5f5f5] p-5 sm:p-7 flex flex-col justify-between rounded-none border border-[#e5e5e5]"
              >
                <div>
                  <div className="flex text-[#111111] mb-4">
                    {[...Array(5)].map((_, s) => (
                      <Star
                        key={s}
                        className={`w-3.5 h-3.5 ${
                          s < (Number(item.rating) || 5)
                            ? "fill-current"
                            : "text-[#cacacb]"
                        }`}
                      />
                    ))}
                  </div>

                  <p className="text-xs sm:text-sm text-[#39393b] leading-relaxed mb-6 font-normal">
                    &ldquo;{item.comment}&rdquo;
                  </p>
                </div>

                <div className="pt-4 border-t border-[#cacacb] flex items-center justify-between">
                  <p className="text-xs font-semibold text-[#111111] leading-tight">
                    {item.name}
                  </p>
                  <p className="text-[11px] text-[#707072]">
                    {new Date(item.created_at).toLocaleDateString("en-IN", {
                      day: "numeric",
                      month: "short",
                      year: "numeric",
                    })}
                  </p>
                </div>
              </motion.div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
