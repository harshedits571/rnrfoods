"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { Gift, ShoppingCart, ArrowRight, Check, Loader2 } from "lucide-react";
import { auth } from "@/lib/firebase/config";
import { useCartStore } from "@/lib/store/cartStore";

type Combo = {
  id: string;
  name: string;
  slug: string;
  description: string;
  image_url: string;
  items: {
    product_id: string;
    product_name: string;
    weight: string;
    quantity: number;
    unit_price: number;
  }[];
  regular_price: number;
  combo_price: number;
};

export default function CombosPage() {
  const router = useRouter();
  const addItem = useCartStore((s) => s.addItem);
  const [combos, setCombos] = useState<Combo[]>([]);
  const [loading, setLoading] = useState(true);
  const [addedId, setAddedId] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/v1/combos")
      .then((r) => r.json())
      .then((d) => {
        if (Array.isArray(d)) setCombos(d);
      })
      .finally(() => setLoading(false));
  }, []);

  const addComboToCart = (combo: Combo) => {
    const packSummary = (combo.items || [])
      .map((i) => `${i.product_name} ${i.weight}`)
      .slice(0, 3)
      .join(" + ");
    addItem({
      productId: `combo-${combo.id}`,
      slug: `combos`,
      name: `${combo.name} (Combo)`,
      weight: packSummary || "Combo Pack",
      price: combo.combo_price,
      image: combo.image_url || "",
    });
  };

  return (
    <div className="min-h-screen bg-white pb-20">
      <div className="bg-[#f5f5f5] border-b border-[#e5e5e5] py-12 sm:py-16 mb-10">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-8 lg:px-12">
          <span className="inline-flex items-center gap-1.5 text-xs uppercase font-semibold tracking-widest text-[#707072] mb-2">
            <Gift className="w-4 h-4" /> Value Bundles &amp; Offers
          </span>
          <h1 className="font-display text-4xl sm:text-6xl uppercase tracking-tight text-[#111111] leading-none">
            RNRFoods Combo Packs
          </h1>
          <p className="text-sm text-[#707072] mt-2 max-w-xl">
            Curated spice bundles at special offer prices. Stock your kitchen with authentic masalas and save more.
          </p>
        </div>
      </div>

      <div className="max-w-[1440px] mx-auto px-4 sm:px-8 lg:px-12">
        {loading ? (
          <div className="flex justify-center py-24">
            <Loader2 className="w-8 h-8 animate-spin text-[#111111]" />
          </div>
        ) : combos.length === 0 ? (
          <div className="border border-[#e5e5e5] p-12 text-center max-w-lg mx-auto">
            <Gift className="w-10 h-10 text-[#707072] mx-auto mb-3" />
            <h2 className="font-display text-2xl uppercase text-[#111111]">
              New Combo Offers Coming Soon
            </h2>
            <p className="text-xs text-[#707072] mt-1">
              Check back shortly for our bundled spice packs.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
            {combos.map((combo) => {
              const savings = Math.max(
                0,
                combo.regular_price - combo.combo_price
              );
              const pct =
                combo.regular_price > 0
                  ? Math.round((savings / combo.regular_price) * 100)
                  : 0;

              return (
                <div
                  key={combo.id}
                  className="border border-[#e5e5e5] bg-white flex flex-col justify-between"
                >
                  <div>
                    <div className="relative h-64 bg-[#f5f5f5] border-b border-[#e5e5e5]">
                      {combo.image_url ? (
                        <Image
                          src={combo.image_url}
                          alt={combo.name}
                          fill
                          className="object-contain p-4"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center">
                          <Gift className="w-12 h-12 text-[#9e9ea0]" />
                        </div>
                      )}
                      {savings > 0 && (
                        <span className="absolute top-3 left-3 bg-[#007d48] text-white text-[11px] font-bold px-3 py-1 rounded-full">
                          SAVE ₹{savings} ({pct}% OFF)
                        </span>
                      )}
                    </div>

                    <div className="p-6 space-y-3">
                      <h2 className="font-display text-2xl uppercase text-[#111111] leading-tight">
                        {combo.name}
                      </h2>
                      {combo.description && (
                        <p className="text-xs text-[#707072]">
                          {combo.description}
                        </p>
                      )}

                      <div className="bg-[#fafafa] border border-[#f0f0f0] p-3 space-y-1">
                        <p className="text-[10px] font-bold uppercase tracking-wider text-[#707072]">
                          What&apos;s Included:
                        </p>
                        {(combo.items || []).map((item, idx) => (
                          <p key={idx} className="text-xs text-[#111111]">
                            • {item.product_name} ({item.weight}) × {item.quantity}
                          </p>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className="p-6 pt-0 space-y-4">
                    <div className="flex items-baseline gap-3">
                      <span className="text-2xl font-bold text-[#111111]">
                        ₹{combo.combo_price}
                      </span>
                      {combo.regular_price > combo.combo_price && (
                        <span className="text-sm text-[#707072] line-through">
                          ₹{combo.regular_price}
                        </span>
                      )}
                    </div>

                    <div className="flex gap-2.5">
                      <button
                        type="button"
                        onClick={() => {
                          addComboToCart(combo);
                          if (!auth.currentUser) {
                            router.push("/login?next=/checkout");
                            return;
                          }
                          router.push("/checkout");
                        }}
                        className="flex-1 inline-flex items-center justify-center gap-1.5 bg-[#111111] hover:bg-black text-white text-xs font-semibold h-11 rounded-full transition"
                      >
                        <span>Buy Now</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          addComboToCart(combo);
                          setAddedId(combo.id);
                          setTimeout(() => setAddedId(null), 1500);
                        }}
                        className="px-4 bg-[#f5f5f5] hover:bg-[#e5e5e5] text-[#111111] text-xs font-semibold h-11 rounded-full inline-flex items-center gap-1.5 transition"
                      >
                        {addedId === combo.id ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-[#007d48]" />
                            <span>Added</span>
                          </>
                        ) : (
                          <>
                            <ShoppingCart className="w-3.5 h-3.5" />
                            <span>Add</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
