// Pobiera screeny darmowych gier z Wikimedia Commons do paczki „Wolne gry”.
// Przyjmuje tylko CC0, domenę publiczną, CC BY i CC BY-SA. Autor i licencja trafiają do paczki
// i pokazują się w grze po zakończeniu rundy.
// Użycie: npm run data:commons && npm run data:popsauce
import { mkdirSync, rmSync, writeFileSync, readFileSync, realpathSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const API = 'https://commons.wikimedia.org/w/api.php';
const HEADERS = { 'User-Agent': 'Pyknijmy/1.0 (https://github.com/F4ntis/Pyknijmy)' };
const EXT = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' };

export const isFree = (license) => /^(cc0|pd|pd-[\w-]+|cc-by(-sa)?-\d\.\d(-[a-z]+)?)$/i.test(license ?? '');
const plain = (html) => String(html ?? '').replace(/<[^>]*>/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();

/** Z odpowiedzi API wybiera pliki, których wolno użyć. */
export function pickFiles(response) {
  return Object.values(response?.query?.pages ?? {}).flatMap((page) => {
    const info = page.imageinfo?.[0];
    const meta = info?.extmetadata ?? {};
    const code = meta.License?.value;
    const author = plain(meta.Artist?.value);
    if (!info || !EXT[info.mime] || !isFree(code)) return [];
    // CC BY wymaga podania autora — bez niego pliku nie bierzemy.
    if (/^cc-by/i.test(code) && !author) return [];
    return [{
      url: info.thumburl ?? info.url, ext: EXT[info.mime], page: info.descriptionurl,
      author: (author || 'autor nieznany').slice(0, 120), license: plain(meta.LicenseShortName?.value) || code
    }];
  });
}

async function main() {
  const dir = new URL('popsauce/', import.meta.url);
  const games = JSON.parse(readFileSync(new URL('wolne_gry.config.json', dir), 'utf8'));
  const found = [];
  for (const g of games) {
    const query = new URLSearchParams({
      action: 'query', format: 'json', generator: 'categorymembers', gcmtitle: g.category, gcmtype: 'file', gcmlimit: '50',
      prop: 'imageinfo', iiprop: 'url|mime|extmetadata', iiurlwidth: '800'
    });
    const res = await fetch(`${API}?${query}`, { headers: HEADERS });
    if (!res.ok) throw new Error(`Commons: HTTP ${res.status}`);
    const files = pickFiles(await res.json()).slice(0, g.limit ?? 4);
    console.log(`${g.answer}: ${files.length}`);
    if (!files.length) console.warn(`  brak plików — sprawdź nazwę kategorii „${g.category}”`);
    for (const f of files) found.push({ ...f, answer: g.answer, aliases: g.aliases ?? [] });
  }
  if (!found.length) throw new Error('Nic nie pobrano; poprzednia paczka zostaje bez zmian.');
  const images = [];
  for (const f of found) {
    const res = await fetch(f.url, { headers: HEADERS });
    if (!res.ok) throw new Error(`${f.url}: HTTP ${res.status}`);
    images.push({ ...f, data: Buffer.from(await res.arrayBuffer()) });
  }
  const out = new URL('wolne/', dir);
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out);
  const list = images.map(({ data, url: _url, ext, page, ...item }, i) => {
    writeFileSync(new URL(`${i}.${ext}`, out), data);
    return { ...item, file: `${i}.${ext}`, sourceUrl: page };
  });
  writeFileSync(new URL('wolne.json', dir), JSON.stringify(list, null, 1));
  console.log(`Zapisano ${list.length} screenów. Teraz: npm run data:popsauce`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) await main();
