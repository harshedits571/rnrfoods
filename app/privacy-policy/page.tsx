import Link from 'next/link';

export const metadata = {
  title: 'Privacy Policy | RNRFoods',
  description: 'Privacy Policy and customer data protection terms for RNRFoods.',
};

export default function PrivacyPolicyPage() {
  return (
    <div className="min-h-screen bg-white pb-24 select-none">
      <div className="bg-[#f5f5f5] border-b border-[#e5e5e5] py-12 sm:py-16 mb-12">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-8 lg:px-12">
          <nav className="text-xs text-[#707072] mb-3 flex items-center gap-1.5">
            <Link href="/" className="hover:text-[#111111] transition-colors">Home</Link>
            <span>/</span>
            <span className="text-[#111111] font-medium">Privacy Policy</span>
          </nav>
          <span className="text-xs uppercase font-semibold tracking-widest text-[#707072] block mb-2">
            Legal & Compliance
          </span>
          <h1 className="font-display text-4xl sm:text-6xl uppercase tracking-tight text-[#111111] leading-none">
            Privacy Policy
          </h1>
        </div>
      </div>

      <div className="max-w-4xl mx-auto px-4 sm:px-8">
        <div className="bg-white border border-[#cacacb] p-8 sm:p-12 text-xs sm:text-sm text-[#39393b] leading-relaxed space-y-6">
          <p>
            At <strong className="text-[#111111]">RNRFoods</strong>, we value the trust you place in us and are committed to protecting your personal information. This policy explains how we collect, use, and safeguard your data.
          </p>

          <div className="h-[1px] bg-[#e5e5e5]" />

          <h2 className="text-base font-semibold uppercase tracking-tight text-[#111111]">
            1. Information We Collect
          </h2>
          <p>
            When you create an account, place an order, or submit an inquiry, we collect your name, email address, phone number, and delivery address. We do not collect or store sensitive banking passwords or card numbers on our servers.
          </p>

          <h2 className="text-base font-semibold uppercase tracking-tight text-[#111111]">
            2. How We Use Your Information
          </h2>
          <p>
            Your information is used strictly to verify and confirm your orders, generate GST tax invoices, save your preferred delivery addresses for faster checkout, and provide order tracking and customer support.
          </p>

          <h2 className="text-base font-semibold uppercase tracking-tight text-[#111111]">
            3. Third-Party Sharing
          </h2>
          <p>
            We never sell, rent, or trade your personal information. Your delivery name, phone number, and address are shared solely with our delivery/courier partners for physical parcel fulfillment.
          </p>

          <h2 className="text-base font-semibold uppercase tracking-tight text-[#111111]">
            4. Account & Data Control (DPDP Act, 2023)
          </h2>
          <p>
            You can view your order history and manage or delete your saved addresses anytime from your <Link href="/account" className="underline font-semibold text-[#111111]">My Account</Link> page. Under India&apos;s Digital Personal Data Protection (DPDP) Act, 2023, you may also request access, correction, or deletion of your personal data, or withdraw promotional email consent via the unsubscribe link or by emailing us.
          </p>

          <h2 className="text-base font-semibold uppercase tracking-tight text-[#111111]">
            5. Grievance Officer (Consumer Protection E-Commerce Rules, 2020)
          </h2>
          <div className="bg-[#f5f5f5] border border-[#e5e5e5] p-4 space-y-1 text-xs">
            <p><strong className="text-[#111111]">Entity:</strong> RNRFoods Spices &amp; Masalas (FSSAI Lic. No. 11521023000342)</p>
            <p><strong className="text-[#111111]">Grievance Officer:</strong> Customer Care &amp; Compliance Desk, RNRFoods</p>
            <p><strong className="text-[#111111]">Registered Address:</strong> RS No 763B, Plot No 4 Manjunatha Nelya, Shabari nagar, A Block, Ranebennur - 581115, Karnataka, India</p>
            <p><strong className="text-[#111111]">Email:</strong> rnrfoods.vd@gmail.com | <strong className="text-[#111111]">Phone:</strong> +91 96864 96501</p>
            <p className="text-[#707072] pt-1">All grievances are acknowledged within 48 hours and resolved within 30 days of receipt.</p>
          </div>

          <div className="h-[1px] bg-[#e5e5e5]" />

          <p className="text-xs text-[#707072]">
            For privacy questions, contact <strong className="text-[#111111]">RNRFoods</strong> via our <Link href="/contact" className="underline text-[#111111]">Contact Page</Link>.
          </p>
        </div>
      </div>
    </div>
  );
}
