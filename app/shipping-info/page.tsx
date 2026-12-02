import Link from 'next/link';

export const metadata = {
  title: 'Shipping & Delivery Info | RNRFoods',
  description: 'Shipping, dispatch, and delivery guidelines for RNRFoods Spices & Masalas.',
};

export default function ShippingInfoPage() {
  return (
    <div className="min-h-screen bg-white pb-24 select-none">
      <div className="bg-[#f5f5f5] border-b border-[#e5e5e5] py-12 sm:py-16 mb-12">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-8 lg:px-12">
          <nav className="text-xs text-[#707072] mb-3 flex items-center gap-1.5">
            <Link href="/" className="hover:text-[#111111] transition-colors">Home</Link>
            <span>/</span>
            <span className="text-[#111111] font-medium">Shipping & Delivery</span>
          </nav>
          <span className="text-xs uppercase font-semibold tracking-widest text-[#707072] block mb-2">
            Logistics & Delivery
          </span>
          <h1 className="font-display text-4xl sm:text-6xl uppercase tracking-tight text-[#111111] leading-none">
            Shipping & Delivery
          </h1>
        </div>
      </div>

      <div className="max-w-4xl mx-auto px-4 sm:px-8">
        <div className="bg-white border border-[#cacacb] p-8 sm:p-12 text-xs sm:text-sm text-[#39393b] leading-relaxed space-y-6">
          <p>
            <strong className="text-[#111111]">RNRFoods</strong> supplies freshly ground spices and authentic masalas directly to retail households, restaurants, caterers, and wholesale distributors across India.
          </p>

          <div className="h-[1px] bg-[#e5e5e5]" />

          <h2 className="text-base font-semibold uppercase tracking-tight text-[#111111]">
            1. Retail & Household Orders
          </h2>
          <p>
            Orders placed on our website are reviewed and confirmed promptly by our dispatch team. Once confirmed, parcels are packed in moisture-sealed pouches and dispatched within <strong>24–48 hours</strong>. Standard delivery takes <strong>2 to 4 business days</strong> within the home state and <strong>4 to 7 business days</strong> across other Indian states.
          </p>

          <h2 className="text-base font-semibold uppercase tracking-tight text-[#111111]">
            2. Delivery Charges & Free Delivery
          </h2>
          <p>
            Applicable delivery charges (and any active Free Delivery threshold) are displayed automatically at checkout before you place your order.
          </p>

          <h2 className="text-base font-semibold uppercase tracking-tight text-[#111111]">
            3. Wholesale & Bulk Freight
          </h2>
          <p>
            Bulk orders submitted via our <Link href="/bulk-orders" className="underline font-semibold text-[#111111]">Bulk Orders</Link> page are freshly milled and packed in commercial cartons or bulk bags, with a typical lead time of <strong>3 to 5 business days</strong> via regional transport carriers.
          </p>

          <h2 className="text-base font-semibold uppercase tracking-tight text-[#111111]">
            4. Live Order Tracking
          </h2>
          <p>
            Signed-in customers can track their live order status (<strong>Pending → Confirmed → Dispatched → Delivered</strong>) anytime from <Link href="/account" className="underline font-semibold text-[#111111]">My Account</Link>.
          </p>

          <div className="h-[1px] bg-[#e5e5e5]" />

          <p className="text-xs text-[#707072]">
            Need help with a shipment? Visit our <Link href="/contact" className="underline text-[#111111]">Contact & Support</Link> page.
          </p>
        </div>
      </div>
    </div>
  );
}
