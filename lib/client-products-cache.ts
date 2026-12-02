let inflightPromise: Promise<any[]> | null = null;
let cachedData: any[] | null = null;
let cachedAt = 0;
const TTL_MS = 30_000;

/**
 * Deduplicates simultaneous /api/v1/products fetches on the client
 * (e.g. RelatedProducts + OtherCategoryProducts on the same page).
 */
export async function getClientProducts(): Promise<any[]> {
  const now = Date.now();
  if (cachedData && now - cachedAt < TTL_MS) {
    return cachedData;
  }
  if (inflightPromise) {
    return inflightPromise;
  }

  inflightPromise = fetch("/api/v1/products")
    .then(async (res) => {
      if (!res.ok) return [];
      const data = await res.json();
      if (Array.isArray(data)) {
        cachedData = data;
        cachedAt = Date.now();
        return data;
      }
      return [];
    })
    .finally(() => {
      inflightPromise = null;
    });

  return inflightPromise;
}
