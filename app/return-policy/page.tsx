import Link from 'next/link';

export const metadata = {
  title: 'Return, Cancellation & Replacement Policy | RNRFoods',
  description: 'Return, order cancellation, and replacement policy for RNRFoods Spices & Masalas.',
};

export default function ReturnPolicyPage() {
  return (
    <div className="min-h-screen bg-white pb-24 select-none">
      <div className="bg-[#f5f5f5] border-b border-[#e5e5e5] py-12 sm:py-16 mb-12">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-8 lg:px-12">
          <nav className="text-xs text-[#707072] mb-3 flex items-center gap-1.5">
            <Link href="/" className="hover:text-[#111111] transition-colors">Home</Link>
            <span>/</span>
            <span className="text-[#111111] font-medium">Returns & Replacements</span>
          </nav>
          <span className="text-xs uppercase font-semibold tracking-widest text-[#707072] block mb-2">
            Quality Assurance
          </span>
          <h1 className="font-display text-4xl sm:text-6xl uppercase tracking-tight text-[#111111] leading-none">
            Returns & Replacements
          </h1>
        </div>
      </div>

      <div className="max-w-4xl mx-auto px-4 sm:px-8">
        <div className="bg-white border border-[#cacacb] p-8 sm:p-12 text-xs sm:text-sm text-[#39393b] leading-relaxed space-y-6">
          <p>
            At <strong className="text-[#111111]">RNRFoods</strong>, all spices and masalas are consumable, aroma-sealed food products. Our cancellation and replacement rules are designed to maintain strict food hygiene and safety standards.
          </p>

          <div className="h-[1px] bg-[#e5e5e5]" />

          <h2 className="text-base font-semibold uppercase tracking-tight text-[#111111]">
            1. Order Cancellation (Before Confirmation)
          </h2>
          <p>
            You can cancel your order directly from <Link href="/account" className="underline font-semibold text-[#111111]">My Account</Link> as long as the order status is <strong>Pending</strong>. Once an order is <strong>Confirmed</strong> or <strong>Dispatched</strong>, it cannot be cancelled online.
          </p>

          <h2 className="text-base font-semibold uppercase tracking-tight text-[#111111]">
            2. Damaged, Defective, or Incorrect Items
          </h2>
          <p>
            If your parcel arrives with physical seal damage, torn outer packaging, or an incorrect product/weight variant, please report the issue within <strong>48 hours</strong> of delivery with your Order ID and a clear photo.
          </p>

          <h2 className="text-base font-semibold uppercase tracking-tight text-[#111111]">
            3. Free Replacement Guarantee
          </h2>
          <p>
            Once verified by our quality team, <strong className="text-[#111111]">RNRFoods</strong> will dispatch a free replacement batch promptly at no extra shipping cost.
          </p>

          <h2 className="text-base font-semibold uppercase tracking-tight text-[#111111]">
            4. Opened Consumables
          </h2>
          <p>
            Unsealed or opened food packages cannot be returned once opened due to FSSAI food safety regulations.
          </p>

          <div className="h-[1px] bg-[#e5e5e5]" />

          <p className="text-xs text-[#707072]">
            For replacement assistance, reach out via our <Link href="/contact" className="underline text-[#111111]">Contact & Support</Link> page with your Order ID.
          </p>
        </div>
      </div>
    </div>
  );
}
