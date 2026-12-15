import { MetadataRoute } from 'next'

// ─── Website mission W6 / D6 ─────────────────────────────────────
// The practitioner directory was advertised here at priority 0.9, changeFrequency
// daily — the strongest discovery signal on the site — while the Founder has
// withdrawn public directory discovery. The entry is removed. The URL still
// resolves, so no inbound link breaks; the page itself carries noindex.

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    {
      url: 'https://natural-intelligence.uk',
      lastModified: new Date(),
      changeFrequency: 'weekly',
      priority: 1,
    },
    {
      url: 'https://natural-intelligence.uk/impact',
      lastModified: new Date(),
      changeFrequency: 'monthly' as const,
      priority: 0.8,
    },
    {
      url: 'https://natural-intelligence.uk/ni-care',
      lastModified: new Date(),
      changeFrequency: 'monthly' as const,
      priority: 0.9,
    },
    {
      url: 'https://natural-intelligence.uk/membership',
      lastModified: new Date(),
      changeFrequency: 'monthly' as const,
      priority: 0.9,
    },
    {
      url: 'https://natural-intelligence.uk/workshops',
      lastModified: new Date(),
      changeFrequency: 'weekly',
      priority: 0.8,
    },
    {
      url: 'https://natural-intelligence.uk/workshops/from-stressed-to-steady-oct-2026',
      lastModified: new Date(),
      changeFrequency: 'weekly',
      priority: 0.7,
    },
    {
      url: 'https://natural-intelligence.uk/resources',
      lastModified: new Date(),
      changeFrequency: 'weekly',
      priority: 0.7,
    },
    {
      url: 'https://natural-intelligence.uk/apply',
      lastModified: new Date(),
      changeFrequency: 'monthly',
      priority: 0.6,
    },
  ]
}
