import { MetadataRoute } from 'next';
import { fetchAllProducts } from '@/lib/firebase/storefront';

export const dynamic = 'force-dynamic';

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const baseUrl = process.env.NEXT_PUBLIC_SITE_URL || 'https://rnrfoods.com';

  const staticRoutes = [
    '',
    '/about',
    '/products',
    '/combos',
    '/bulk-orders',
    '/contact',
    '/privacy-policy',
    '/return-policy',
    '/shipping-info',
    '/terms-of-service',
    '/fssai-compliance',
  ].map((route) => ({
    url: `${baseUrl}${route}`,
    lastModified: new Date(),
    changeFrequency: 'weekly' as const,
    priority: route === '' ? 1 : 0.8,
  }));

  let dynamicRoutes: MetadataRoute.Sitemap = [];
  try {
    const products = await fetchAllProducts();
    dynamicRoutes = products.map((product) => ({
      url: `${baseUrl}/products/${product.slug}`,
      lastModified: new Date(),
      changeFrequency: 'weekly' as const,
      priority: 0.9,
    }));
  } catch (error) {
    console.error('Failed to fetch products for sitemap', error);
  }

  return [...staticRoutes, ...dynamicRoutes];
}
