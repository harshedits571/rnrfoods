import {
  restGetDocument,
  restListCollection,
} from "./firestore-rest";

export type ProductSpecsData = {
  details_summary?: string;
  form?: string;
  storage?: string;
  shelf_life?: string;
  certification?: string;
  origin_text?: string;
  manufactured_by?: string;
  sensory_text?: string;
  sensory_tags?: string[];
  shipping_text?: string;
  guarantee_text?: string;
};

export type FormattedProduct = {
  id: string;
  name: string;
  slug: string;
  description: string;
  longDescription?: string;
  isNew: boolean;
  isBestSeller: boolean;
  is_bestseller?: boolean;
  is_featured?: boolean;
  is_in_stock?: boolean;
  is_sale?: boolean;
  price: number;
  originalPrice?: number;
  category: string;
  category_id?: string;
  category_slug?: string;
  image_url: string;
  images: string[];
  variants: { id?: string; size: string; price: number; stock?: number }[];
  specs?: ProductSpecsData;
};

export async function fetchAllCategories() {
  try {
    const docs = await restListCollection("categories", 200);
    return docs
      .map((data) => ({
        id: data.id,
        name: data.name ?? "",
        slug: data.slug ?? "",
        image_url: data.image_url ?? null,
        description: data.description ?? null,
      }))
      .sort((a, b) => a.name.localeCompare(b.name));
  } catch (error) {
    console.error("Error fetching categories from Firestore:", error);
    return [];
  }
}

function formatProductDoc(
  id: string,
  p: Record<string, any>,
  categoryMap: Map<string, { id: string; name: string; slug: string }>
): FormattedProduct {
  const rawVariants: any[] = Array.isArray(p.variants) ? p.variants : [];
  const prices = rawVariants
    .map((v) => Number(v.price) || 0)
    .filter((pr) => pr > 0);
  const lowestPrice = prices.length > 0 ? Math.min(...prices) : 0;
  const images: string[] = Array.isArray(p.images) ? p.images : [];
  const defaultImg =
    images[0] ||
    "https://images.unsplash.com/photo-1596040033229-a9821ebd058d?auto=format&fit=crop&q=80&w=600";
  const cat = p.category_id ? categoryMap.get(p.category_id) : undefined;

  return {
    id,
    name: p.name ?? "",
    slug: p.slug ?? "",
    description: p.description || "",
    longDescription: p.long_description || "",
    isNew: false,
    isBestSeller: Boolean(p.is_bestseller),
    is_bestseller: Boolean(p.is_bestseller),
    is_featured: Boolean(p.is_featured),
    is_in_stock: p.is_in_stock !== false,
    is_sale: false,
    price: lowestPrice,
    originalPrice:
      lowestPrice > 0 ? Math.round(lowestPrice * 1.15) : undefined,
    category: cat?.name || cat?.slug || "Pure Spices",
    category_id: p.category_id ?? undefined,
    category_slug: cat?.slug || "",
    image_url: defaultImg,
    images: images.length > 0 ? images : [defaultImg],
    variants: rawVariants.map((v, idx) => ({
      id: v.id || `${id}-v-${idx}`,
      size: v.weight_label || v.size || "Default",
      price: Number(v.price) || 0,
      stock: v.stock_quantity ?? v.stock ?? 0,
    })),
    specs: p.specs ?? undefined,
  };
}

export async function fetchAllProducts(): Promise<FormattedProduct[]> {
  try {
    const [productsDocs, categoriesDocs] = await Promise.all([
      restListCollection("products", 300),
      restListCollection("categories", 200),
    ]);

    const categoryMap = new Map<
      string,
      { id: string; name: string; slug: string }
    >();
    categoriesDocs.forEach((data) => {
      categoryMap.set(data.id, {
        id: data.id,
        name: data.name ?? "",
        slug: data.slug ?? "",
      });
    });

    return productsDocs
      .sort((a, b) =>
        String(b.created_at || "").localeCompare(String(a.created_at || ""))
      )
      .map((d) => formatProductDoc(d.id, d, categoryMap));
  } catch (error) {
    console.error("Error fetching products from Firestore:", error);
    return [];
  }
}

export async function fetchProductBySlug(
  slug: string
): Promise<FormattedProduct | null> {
  try {
    const all = await fetchAllProducts();
    return all.find((p) => p.slug === slug) || null;
  } catch (error) {
    console.error(`Error fetching product with slug "${slug}":`, error);
    return null;
  }
}

export type SiteSettings = {
  hero_title: string;
  hero_heading: string;
  hero_description: string;
  hero_image_url: string;
  hero_cta_text: string;
  hero_cta_link: string;
  whatsapp_cta_text: string;
  free_delivery_threshold?: number;
  delivery_charge?: number;
};

export const DEFAULT_SITE_SETTINGS: SiteSettings = {
  hero_title: "Pure Ground Spices.",
  hero_heading: "Uncompromised Aroma.",
  hero_description:
    "Single-origin handpicked spices, stone-ground with traditional patience in Malegaon & Nashik. No preservatives, zero artificial colors, 100% authentic flavor.",
  hero_image_url: "/hero-spice-bg.jpg",
  hero_cta_text: "Shop All Masalas",
  hero_cta_link: "/products",
  whatsapp_cta_text: "Order on WhatsApp",
};

export async function fetchSiteSettings(): Promise<SiteSettings> {
  try {
    const docData = await restGetDocument("site_settings", "homepage");
    if (!docData) return DEFAULT_SITE_SETTINGS;
    return { ...DEFAULT_SITE_SETTINGS, ...docData } as SiteSettings;
  } catch (error) {
    console.error("Error fetching site settings from Firestore:", error);
    return DEFAULT_SITE_SETTINGS;
  }
}
