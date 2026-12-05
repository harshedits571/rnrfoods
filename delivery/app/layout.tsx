import type { Metadata, Viewport } from "next";
import { Toaster } from "sonner";
import "./globals.css";

export const metadata: Metadata = {
  title: "RNRFoods Delivery & Field App",
  description:
    "City deliveries, free samples, expired stock pickups, complaints & shop inquiries for RNRFoods.",
  icons: {
    icon: "/logo.png",
    apple: "/logo.png",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased bg-[#F7F7F8] text-[#111111]">
        {children}
        <Toaster position="top-center" richColors />
      </body>
    </html>
  );
}
