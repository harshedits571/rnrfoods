"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Star, ShieldCheck, Loader2 } from "lucide-react";

type ProductReview = {
  id: string;
  name: string;
  rating: number;
  comment: string;
  verified_purchase: boolean;
  created_at: string;
};

export default function ProductReviews({
  productId,
  productName,
}: {
  productId: string;
  productName: string;
}) {
  const [reviews, setReviews] = useState<ProductReview[]>([]);
  const [averageRating, setAverageRating] = useState(0);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const params = new URLSearchParams();
    if (productId) params.set("productId", productId);
    if (productName) params.set("productName", productName);

    fetch(`/api/v1/reviews/product?${params.toString()}`, {
      cache: "no-store",
    })
      .then((r) => r.json())
      .then((data) => {
        if (Array.isArray(data?.reviews)) {
          setReviews(data.reviews);
          setAverageRating(Number(data.averageRating) || 0);
        }
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [productId, productName]);

  return (
    <section className="max-w-[1440px] mx-auto px-4 sm:px-8 lg:px-12 py-10 border-t border-[#e5e5e5]">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6">
        <div>
          <h2 className="text-lg sm:text-2xl font-medium uppercase tracking-tight text-[#111111]">
            Verified Customer Reviews
          </h2>
          <p className="text-xs text-[#707072] mt-1">
            Reviews from customers who purchased &amp; received {productName}.{" "}
            <Link href="/account" className="underline text-[#111111] font-medium">
              Review from your delivered orders
            </Link>
          </p>
        </div>

        {reviews.length > 0 && (
          <div className="flex items-center gap-2 text-xs font-semibold text-[#111111]">
            <div className="flex">
              {[...Array(5)].map((_, i) => (
                <Star
                  key={i}
                  className={`w-4 h-4 ${
                    i < Math.round(averageRating)
                      ? "fill-current text-[#111111]"
                      : "text-[#cacacb]"
                  }`}
                />
              ))}
            </div>
            <span>
              {averageRating} / 5.0 ({reviews.length}{" "}
              {reviews.length === 1 ? "review" : "reviews"})
            </span>
          </div>
        )}
      </div>

      {loading ? (
        <div className="flex justify-center py-8">
          <Loader2 className="w-5 h-5 animate-spin text-[#111111]" />
        </div>
      ) : reviews.length === 0 ? (
        <div className="bg-[#f9f9f9] border border-dashed border-[#cacacb] p-8 text-center">
          <p className="text-sm font-semibold text-[#111111]">
            No reviews for {productName} yet.
          </p>
          <p className="text-xs text-[#707072] mt-1">
            Once your order is delivered, you can rate and review this product from your{" "}
            <Link href="/account" className="underline text-[#111111] font-medium">
              Account Delivery History
            </Link>
            .
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {reviews.map((r) => (
            <div
              key={r.id}
              className="bg-[#f5f5f5] border border-[#e5e5e5] p-5 flex flex-col justify-between space-y-4"
            >
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex">
                    {[...Array(5)].map((_, i) => (
                      <Star
                        key={i}
                        className={`w-3.5 h-3.5 ${
                          i < r.rating
                            ? "fill-current text-[#111111]"
                            : "text-[#cacacb]"
                        }`}
                      />
                    ))}
                  </div>
                  <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#007d48]">
                    <ShieldCheck className="w-3.5 h-3.5" /> Verified Purchase
                  </span>
                </div>
                <p className="text-xs sm:text-sm text-[#39393b] leading-relaxed">
                  &ldquo;{r.comment}&rdquo;
                </p>
              </div>

              <div className="pt-3 border-t border-[#cacacb] flex items-center justify-between text-[11px]">
                <span className="font-semibold text-[#111111]">{r.name}</span>
                <span className="text-[#707072]">
                  {new Date(r.created_at).toLocaleDateString("en-IN", {
                    day: "numeric",
                    month: "short",
                    year: "numeric",
                  })}
                </span>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
