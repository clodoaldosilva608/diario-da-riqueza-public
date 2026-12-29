import type { MetadataRoute } from 'next';

const BASE = 'https://diariodariqueza.vercel.app';

/** Sitemap para indexação — o app é uma SPA em "/", com páginas legais estáticas. */
export default function sitemap(): MetadataRoute.Sitemap {
  // Data estável da release (não muda a cada request — SEO/cache honestos).
  const lastModified = new Date('2026-12-29T00:00:00.000Z');
  return [
    {
      url: BASE,
      lastModified,
      changeFrequency: 'weekly',
      priority: 1,
    },
    {
      url: `${BASE}/planos`,
      lastModified,
      changeFrequency: 'monthly',
      priority: 0.8,
    },
    {
      url: `${BASE}/privacidade`,
      lastModified,
      changeFrequency: 'yearly',
      priority: 0.5,
    },
    {
      url: `${BASE}/termos`,
      lastModified,
      changeFrequency: 'yearly',
      priority: 0.5,
    },
  ];
}
