import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const pages = JSON.parse(readFileSync('scripts/seo_pages.json', 'utf8')) as { slug: string; h1: string }[];
const sitemap = readFileSync('public/sitemap.xml', 'utf8');
const home = readFileSync('index.html', 'utf8');

describe('podstrony dla wyszukiwarek', () => {
  it('mają unikalny h1, canonical, 300–600 słów i są w sitemapie', () => {
    expect(new Set(pages.map((p) => p.h1)).size).toBe(8);
    for (const p of pages) {
      const html = readFileSync(`public/${p.slug}/index.html`, 'utf8');
      const url = `https://f4ntis.github.io/Pyknijmy/${p.slug}/`;
      expect(html.match(/<h1>/g)).toHaveLength(1);
      expect(html).toContain(`<link rel="canonical" href="${url}">`);
      expect(sitemap).toContain(`<loc>${url}</loc>`);
      expect(home).toContain(`./${p.slug}/`);
      const text = html.match(/<main>[\s\S]*<\/main>/)![0].replace(/<[^>]+>/g, ' ');
      const words = text.split(/\s+/).filter(Boolean).length;
      expect(words).toBeGreaterThanOrEqual(300);
      expect(words).toBeLessThanOrEqual(600);
      expect(() => JSON.parse(html.match(/ld\+json">([\s\S]*?)<\/script>/)![1])).not.toThrow();
    }
  });
});
