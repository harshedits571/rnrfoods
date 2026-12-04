import type { Metadata } from "next";
import { Inter, Bebas_Neue } from "next/font/google";
import "./globals.css";
import Navbar from "../components/layout/Navbar";
import Footer from "../components/layout/Footer";
import WhatsAppFloat from "../components/shared/WhatsAppFloat";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-sans",
  display: "swap",
});

const bebasNeue = Bebas_Neue({
  weight: "400",
  subsets: ["latin"],
  variable: "--font-display",
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL('https://RNRFoods.com'),
  title: "RNRFoods — Pure Spices & Authentic Masala | Handpicked",
  description: "Buy pure, fresh ground masala and spices online. 45-year legacy of uncompromised spice purity. Order directly on WhatsApp — fast delivery across India.",
  keywords: [
    "masala manufacturer in malegaon", "masala supplier in malegaon", "spice powder supplier malegaon",
    "buy masala online malegaon", "RNRFoods malegaon", "masala home delivery malegaon",
    "wholesale masala dealer malegaon", "pure spice powder malegaon", "masala manufacturer bhaygaon shiwar",
    "fresh ground masala malegaon", "masala manufacturer in nashik", "spice supplier nashik district",
    "masala powder manufacturer nashik", "wholesale masala supplier nashik", "best masala brand in nashik",
    "turmeric powder supplier nashik", "garam masala manufacturer nashik", "chilli powder supplier nashik",
    "masala manufacturer malegaon nashik maharashtra", "spice manufacturer nashik maharashtra",
    "pure masala supplier maharashtra", "masala home delivery nashik", "masala distributor nashik maharashtra",
    "pooja special masala", "upwas masala powder", "winter special masala blend",
    "powder special masala", "box masala products india", "pure turmeric powder without colour",
    "chemical free masala powder", "handpicked spice powder india", "fresh ground garam masala india",
    "masala pouch manufacturer nashik", "masala wholesale dealer nashik", "spice supplier for small restaurants nashik",
    "masala supplier for caterers malegaon", "bulk masala powder nashik", "spice supplier for hotels nashik",
    "masala manufacturer for retailers maharashtra", "wholesale spice powder supplier nashik district",
    "RNRFoods products", "fssai certified masala manufacturer malegaon",
    "45 year old masala company nashik", "pure masala without preservatives nashik", "RNRFoods malegaon"
  ],
  icons: {
    icon: '/logo.png',
    apple: '/logo.png',
  },
  openGraph: {
    images: ['/logo.png']
  }
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning className="scroll-smooth">
      <head>
        {/* Google tag (gtag.js) */}
        <script async src="https://www.googletagmanager.com/gtag/js?id=G-2ZWTLN58G2"></script>
        <script
          dangerouslySetInnerHTML={{
            __html: `
              window.dataLayer = window.dataLayer || [];
              function gtag(){dataLayer.push(arguments);}
              gtag('js', new Date());
              gtag('config', 'G-2ZWTLN58G2');
            `
          }}
        />
        <script
          type="application/ld+json"
          suppressHydrationWarning
          dangerouslySetInnerHTML={{
            __html: JSON.stringify([
              {
                "@context": "https://schema.org",
                "@type": ["Organization", "LocalBusiness"],
                "name": "RNRFoods",
                "alternateName": ["RNRFoods", "RNRFoods"],
                "url": "https://RNRFoods.com",
                "logo": "https://RNRFoods.com/logo.png",
                "image": "https://RNRFoods.com/logo.png",
                "description": "RNRFoods (RNRFoods) is a premium masala manufacturer and spice supplier based in Malegaon, Nashik, Maharashtra. A 45-year-old company providing pure spice powder, pooja special masala, winter special masala blend, and wholesale masala delivery without preservatives.",
                "foundingDate": "1979",
                "slogan": "Pure, Fresh, Handpicked Spices",
                "address": {
                  "@type": "PostalAddress",
                  "streetAddress": "RS No 763B, Plot No 4 Manjunatha Nelya, Shabari nagar, A Block",
                  "addressLocality": "Ranebennur",
                  "addressRegion": "Karnataka",
                  "postalCode": "581115",
                  "addressCountry": "IN"
                },
                "geo": {
                  "@type": "GeoCoordinates",
                  "latitude": "20.5539",
                  "longitude": "74.5298"
                },
                "areaServed": {
                  "@type": "GeoCircle",
                  "geoMidpoint": {
                    "@type": "GeoCoordinates",
                    "latitude": "20.5539",
                    "longitude": "74.5298"
                  },
                  "geoRadius": "500000"
                },
                "telephone": ["+91 9686496501", "+91 9657586213"],
                "priceRange": "₹",
                "sameAs": [
                  "https://instagram.com/gravitate_Masala",
                  "https://facebook.com/Gravitate_Masala",
                  "https://www.indiamart.com/gurukrupaguruhoudyog/"
                ],
                "hasOfferCatalog": {
                  "@type": "OfferCatalog",
                  "name": "Spices and Masalas",
                  "itemListElement": [
                    {
                      "@type": "OfferCatalog",
                      "name": "Pooja Special Masala"
                    },
                    {
                      "@type": "OfferCatalog",
                      "name": "Winter Special Masala Blend"
                    },
                    {
                      "@type": "OfferCatalog",
                      "name": "Pure Turmeric Powder"
                    }
                  ]
                }
              },
              {
                "@context": "https://schema.org",
                "@type": "WebSite",
                "name": "RNRFoods",
                "url": "https://RNRFoods.com",
                "description": "Best masala brand in Nashik offering online masala order delivery.",
                "publisher": {
                  "@id": "https://RNRFoods.com/#organization"
                }
              }
            ])
          }}
        />
      </head>
      <body
        suppressHydrationWarning
        className={`${inter.variable} ${bebasNeue.variable} font-sans bg-white text-[#111111] antialiased min-h-screen flex flex-col selection:bg-[#111111] selection:text-white`}
      >
        <Navbar />
        <main className="flex-1">
          {children}
        </main>
        <Footer />
        <WhatsAppFloat />
      </body>
    </html>
  );
}
