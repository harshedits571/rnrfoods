import Link from 'next/link';

export const metadata = {
  title: 'Terms of Sale & Service | RNRFoods',
  description: 'Terms of Sale, delivery terms, and commercial conditions for RNRFoods.',
};

export default function TermsOfServicePage() {
  return (
    <div className="min-h-screen bg-white pb-24 select-none">
      <div className="bg-[#f5f5f5] border-b border-[#e5e5e5] py-12 sm:py-16 mb-12">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-8 lg:px-12">
          <nav className="text-xs text-[#707072] mb-3 flex items-center gap-1.5">
            <Link href="/" className="hover:text-[#111111] transition-colors">Home</Link>
            <span>/</span>
            <span className="text-[#111111] font-medium">Terms of Sale & Service</span>
          </nav>
          <span className="text-xs uppercase font-semibold tracking-widest text-[#707072] block mb-2">
            Legal & Compliance
          </span>
          <h1 className="font-display text-4xl sm:text-6xl uppercase tracking-tight text-[#111111] leading-none">
            Terms of Sale &amp; Service
          </h1>
        </div>
      </div>

      <div className="max-w-4xl mx-auto px-4 sm:px-8">
        <div className="bg-white border border-[#cacacb] p-8 sm:p-12 text-xs sm:text-sm text-[#39393b] leading-relaxed space-y-6">
          <p>
            Welcome to <strong className="text-[#111111]">RNRFoods</strong>. By accessing our website, creating an account, or placing retail or wholesale orders, you agree to the following Terms of Sale &amp; Service.
          </p>

          <div className="h-[1px] bg-[#e5e5e5]" />

          <h2 className="text-base font-semibold uppercase tracking-tight text-[#111111]">
            1. Ordering &amp; Confirmation
          </h2>
          <p>
            All purchases require a registered customer sign-in. Once an order is placed at checkout, our team reviews availability, confirms the order directly with you via phone/WhatsApp, and issues an official GST invoice.
          </p>

          <h2 className="text-base font-semibold uppercase tracking-tight text-[#111111]">
            2. Pricing, Discounts &amp; GST
          </h2>
          <p>
            All listed prices are in Indian Rupees (INR ₹). Applicable coupon discounts and delivery charges are calculated transparently at checkout. GST invoices are generated in accordance with Indian GST regulations.
          </p>

          <h2 className="text-base font-semibold uppercase tracking-tight text-[#111111]">
            3. Delivery Terms &amp; Cancellation
          </h2>
          <p>
            Customers may cancel pending orders from <Link href="/account" className="underline font-semibold text-[#111111]">My Account</Link> prior to confirmation. Delivery timelines are estimates provided by our courier partners and may vary slightly by region.
          </p>

          <h2 className="text-base font-semibold uppercase tracking-tight text-[#111111]">
            4. Natural Product Variations
          </h2>
          <p>
            Because <strong className="text-[#111111]">RNRFoods</strong> spices are 100% natural and free from artificial dyes, slight variations in color shade and aroma intensity may occur between seasonal agricultural harvests.
          </p>

          <h2 className="text-base font-semibold uppercase tracking-tight text-[#111111]">
            5. Wholesale Commercial Terms
          </h2>
          <p>
            Bulk orders submitted via <Link href="/bulk-orders" className="underline font-semibold text-[#111111]">Bulk Orders</Link> are governed by custom quotations, batch milling schedules, and mutually agreed transport terms.
          </p>

          <h2 className="text-base font-semibold uppercase tracking-tight text-[#111111]">
            6. Grievance Redressal &amp; Governing Law
          </h2>
          <p>
            In compliance with the Consumer Protection (E-Commerce) Rules, 2020 and FSSAI guidelines (Lic. No. 11521023000342), any complaints regarding orders, packaging, or refunds can be sent to our Grievance Officer at <strong>rnrfoods.vd@gmail.com</strong> or <strong>+91 96864 96501</strong>. Complaints are acknowledged within 48 hours and resolved within 30 days. These terms are governed by the laws of India.
          </p>

          <div className="h-[1px] bg-[#e5e5e5]" />

          <p className="text-xs text-[#707072]">
            For legal or commercial inquiries, please reach out via our <Link href="/contact" className="underline text-[#111111]">Contact Page</Link>.
          </p>
        </div>
      </div>
    </div>
  );
}
