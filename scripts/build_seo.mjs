// Statyczne podstrony gier dla wyszukiwarek: public/<slug>/index.html + sitemap.xml.
// Uruchomienie: npm run data:seo
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const root = new URL('..', import.meta.url).pathname;
const BASE = 'https://f4ntis.github.io/Pyknijmy/';
const pages = JSON.parse(readFileSync(`${root}scripts/seo_pages.json`, 'utf8'));
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const list = (tag, items) => `<${tag}>${items.map((i) => `<li>${esc(i)}</li>`).join('')}</${tag}>`;
const today = new Date().toISOString().slice(0, 10);

for (const p of pages) {
  const url = `${BASE}${p.slug}/`;
  const ld = [
    { '@context': 'https://schema.org', '@type': 'VideoGame', name: p.name, url, description: p.desc, inLanguage: 'pl', gamePlatform: 'Przeglądarka', applicationCategory: 'Game', offers: { '@type': 'Offer', price: '0', priceCurrency: 'PLN' } },
    { '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: p.faq.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) }
  ];
  const html = `<!doctype html>
<html lang="pl">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(p.title)} | Pyknijmy</title>
<meta name="description" content="${esc(p.desc)}">
<link rel="canonical" href="${url}">
<meta property="og:type" content="website">
<meta property="og:locale" content="pl_PL">
<meta property="og:site_name" content="Pyknijmy">
<meta property="og:title" content="${esc(p.title)}">
<meta property="og:description" content="${esc(p.desc)}">
<meta property="og:url" content="${url}">
<meta property="og:image" content="${BASE}og-image.png">
<link rel="icon" href="../favicon.svg" type="image/svg+xml">
<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>
<style>body{font-family:system-ui,sans-serif;line-height:1.65;color:#0f172a;max-width:68ch;margin:0 auto;padding:24px 16px}h1{line-height:1.2}a{color:#4338ca}.play{display:inline-block;background:#4338ca;color:#fff;padding:14px 24px;border-radius:14px;text-decoration:none;font-weight:700}footer{margin-top:48px;border-top:1px solid #ddd6fe;padding-top:16px;color:#475569}</style>
</head>
<body>
<main>
<h1>${esc(p.h1)}</h1>
${p.intro.map((t) => `<p>${esc(t)}</p>`).join('\n')}
<p><a class="play" href="../">Zagraj w Pyknijmy</a></p>
<h2>Zasady</h2>
${list('ol', p.rules)}
<h2>Wskazówki</h2>
${list('ul', p.tips)}
<h2>Częste pytania</h2>
${p.faq.map(([q, a]) => `<h3>${esc(q)}</h3>\n<p>${esc(a)}</p>`).join('\n')}
<h2>Inne gry</h2>
<ul>${pages.filter((o) => o !== p).map((o) => `<li><a href="../${o.slug}/">${esc(o.h1)}</a></li>`).join('')}</ul>
</main>
<footer>© 2026 F4ntis · <a href="../">Pyknijmy</a></footer>
</body>
</html>
`;
  mkdirSync(`${root}public/${p.slug}`, { recursive: true });
  writeFileSync(`${root}public/${p.slug}/index.html`, html);
  console.log(p.slug, html.match(/<main>[\s\S]*<\/main>/)[0].replace(/<[^>]+>/g, ' ').split(/\s+/).filter(Boolean).length);
}

const urls = [BASE, ...pages.map((p) => `${BASE}${p.slug}/`)];
writeFileSync(`${root}public/sitemap.xml`, `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((u) => `  <url><loc>${u}</loc><lastmod>${today}</lastmod></url>`).join('\n')}
</urlset>
`);
