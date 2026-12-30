// Uruchamiane przez .github/workflows/auto.yml: dokłada porcję treści z queue.json i sprawdza zdjęcia.
import { appendFileSync, existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { pageImages, take, wikidataCards, wikiFile } from './lib.mjs';

const root = new URL('../../', import.meta.url).pathname;
const read = (p) => readFileSync(root + p, 'utf8');
const UA = { 'User-Agent': 'PyknijmyBot/1.0 (https://github.com/F4ntis/Pyknijmy)' };
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
const PER_SET = 200, QUESTIONS = 200;
// Zwierzęta i zabytki z kolejki trafiają też do PopSauce.
const ALSO_POPSAUCE = { zwierzaki: ['zwierzeta', '🐾'], zabytki: ['zabytki', '🏛️'] };

/** true: działa, false: na pewno nie ma, null: chwilowy błąd. */
async function alive(url) {
  await sleep(250); // bez zasypywania serwerów
  try {
    const res = await fetch(url, { method: 'HEAD', headers: UA, signal: AbortSignal.timeout(15000) });
    return res.status === 404 ? false : res.ok ? true : null;
  } catch {
    return null;
  }
}

/** Uzupełnia `saved` o brakujące tytuły, po 40 w jednym zapytaniu. */
async function resolve(titles, saved) {
  const todo = [...new Set(titles)].filter((t) => saved[t] === undefined);
  for (let i = 0; i < todo.length; i += 40) {
    const batch = todo.slice(i, i + 40);
    const params = new URLSearchParams({ action: 'query', format: 'json', formatversion: '2', redirects: '1', prop: 'pageimages', piprop: 'thumbnail|original', pithumbsize: '330', pilicense: 'any', pilimit: '50', titles: batch.join('|') });
    for (let attempt = 0; attempt < 4; attempt++) {
      await sleep(1000);
      const res = await fetch(`https://en.wikipedia.org/w/api.php?${params}`, { headers: UA, signal: AbortSignal.timeout(30000) }).catch(() => null);
      if (res?.ok) {
        Object.assign(saved, pageImages(batch, (await res.json()).query));
        break;
      }
      await sleep(Number(res?.headers.get('retry-after') ?? 15) * 1000);
    }
  }
}

// Gdy kolejka zestawu jest pusta, nowe pozycje podpowiada Wikidata: od najbardziej znanych
// (liczba wersji językowych). `min` odcina rzeczy, których nikt przy stole nie rozpozna.
const DISCOVER = {
  rasy: { min: 15, where: '?item wdt:P31 wd:Q39367.' },
  zabytki: { min: 40, where: '?item wdt:P1435 wd:Q9259.' },
  kosmos: { min: 30, where: '?item wdt:P31/wdt:P279* wd:Q2537.' },
  gry: { min: 25, where: '?item wdt:P31 wd:Q7889; wdt:P577 ?date. FILTER(YEAR(?date) >= 2020)', anyName: true, anyImage: true },
};
const NEW_PER_SET = 50;

async function discover({ min, where, anyName }) {
  const pl = '?item rdfs:label ?pl. FILTER(LANG(?pl) = "pl")';
  const query = `SELECT DISTINCT ?pl ?article ?n WHERE { ${where} ?item wikibase:sitelinks ?n. FILTER(?n >= ${min})
    ${anyName ? `OPTIONAL { ${pl} }` : pl}
    ?page schema:about ?item; schema:isPartOf <https://en.wikipedia.org/>; schema:name ?article. } ORDER BY DESC(?n) LIMIT 400`;
  await sleep(2000);
  try {
    const res = await fetch(`https://query.wikidata.org/sparql?${new URLSearchParams({ query, format: 'json' })}`, { headers: UA, signal: AbortSignal.timeout(70000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return wikidataCards(await res.json());
  } catch (e) {
    report.push(`Wikidata: ${e.message}`);
    return [];
  }
}

/** Autor i licencja każdego zdjęcia z Wikimedia, dla strony /zrodla/. */
async function credit(saved, credits) {
  const files = [...new Set(Object.values(saved).filter(Boolean).map(([url]) => wikiFile(url)?.[1]))]
    .filter((f) => f && !credits[f]);
  const text = (field) => (field?.value ?? '').replace(/<[^>]*>/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim().slice(0, 120);
  for (let i = 0; i < files.length; i += 40) {
    const params = new URLSearchParams({ action: 'query', format: 'json', formatversion: '2', prop: 'imageinfo', iiprop: 'extmetadata', iiextmetadatafilter: 'Artist|LicenseShortName', titles: files.slice(i, i + 40).map((f) => `File:${f}`).join('|') });
    await sleep(1000);
    const res = await fetch(`https://en.wikipedia.org/w/api.php?${params}`, { headers: UA, signal: AbortSignal.timeout(30000) }).catch(() => null);
    if (!res?.ok) { await sleep(Number(res?.headers.get('retry-after') ?? 15) * 1000); continue; }
    for (const page of (await res.json()).query.pages) {
      const meta = page.imageinfo?.[0]?.extmetadata;
      if (meta) credits[page.title.replace(/^File:/, '').replaceAll(' ', '_')] = [text(meta.Artist), text(meta.LicenseShortName)];
    }
  }
}

const queue = JSON.parse(read('scripts/auto/queue.json'));
const kto = JSON.parse(read('public/data/kto-to.json'));
const report = [];

const packs = JSON.parse(read('scripts/auto/queue.json')).popsauce;
const refs = readdirSync(root + 'scripts/popsauce').filter((f) => f.endsWith('.txt'))
  .flatMap((f) => [...read(`scripts/popsauce/${f}`).matchAll(/\|wp:([^|\n]+)/g)].map((m) => m[1].trim()));
const saved = existsSync(root + 'public/data/wp-img.json') ? JSON.parse(read('public/data/wp-img.json')) : {};
await resolve([
  ...refs,
  ...Object.values(kto.sets).flat().filter((c) => c.img?.startsWith('wp:')).map((c) => c.img.slice(3)),
  ...Object.values(queue.kto).flat().map(([, article]) => article),
], saved);
const known = new Set(Object.values(kto.sets).flat().map((c) => c.img));
const fresh = {};
for (const [set, rule] of Object.entries(DISCOVER)) {
  if (queue.kto[set]?.length) continue;
  const names = new Set(kto.sets[set].map((c) => c.name.toLowerCase()));
  const cards = (await discover(rule)).filter(([name, article]) => !names.has(name.toLowerCase()) && !known.has(`wp:${article}`));
  await resolve(cards.map(([, article]) => article), saved);
  // Poza grami tylko fotografie (JPG), nie mapki i rysunki.
  fresh[set] = cards.filter(([, article]) => saved[article] && (rule.anyImage || saved[article][1])).slice(0, NEW_PER_SET);
  queue.kto[set] = fresh[set];
  report.push(`Wikidata ${set}: nowych kandydatów ${cards.length}, ze zdjęciem ${fresh[set].length}`);
}
const found = (article) => (saved[article] === undefined ? null : Boolean(saved[article]));

// Karty bez zdjęcia w artykule pokazywałyby literę — wypadają.
for (const [set, cards] of Object.entries(kto.sets)) {
  const kept = cards.filter((c) => !(c.img?.startsWith('wp:') && saved[c.img.slice(3)] === null));
  if (kept.length < cards.length) report.push(`- ${set}: bez zdjęcia: ${cards.filter((c) => !kept.includes(c)).map((c) => c.name).join(', ')}`);
  kto.sets[set] = kept;
}

for (const [set, entries] of Object.entries(queue.kto)) {
  const cards = entries.map(([name, article]) => ({ name, img: `wp:${article}` }));
  const { added, rest } = await take(cards, kto.sets[set], PER_SET, (c) => c.name, (c) => found(c.img.slice(3)));
  queue.kto[set] = rest.map((c) => [c.name, c.img.slice(3)]);
  if (added.length) report.push(`+ ${set}: ${added.length}`);
  const [pack, emoji] = ALSO_POPSAUCE[set] ?? [];
  if (pack) (packs[pack] ??= []).push(...added.filter((c) => saved[c.img.slice(3)][1]).map((c) => `1|${c.name}|${emoji}|${c.img}`));
}
queue.popsauce = packs;

let popsauce = false;
for (const [pack, entries] of Object.entries(queue.popsauce)) {
  const path = `scripts/popsauce/${pack}.txt`;
  const lines = read(path).trimEnd().split('\n');
  const answer = (line) => line.split('|')[1]?.split(';')[0];
  const { added, rest } = await take(entries, lines, QUESTIONS, answer, () => true);
  queue.popsauce[pack] = rest;
  if (added.length) {
    writeFileSync(root + path, `${lines.join('\n')}\n`);
    report.push(`+ PopSauce ${pack}: ${added.length}`);
    popsauce = true;
  }
}

const creditsPath = 'public/data/credits.json';
const credits = existsSync(root + creditsPath) ? JSON.parse(read(creditsPath)) : {};
await credit(saved, credits);
writeFileSync(root + creditsPath, `${JSON.stringify(credits)}\n`);
writeFileSync(root + 'public/data/wp-img.json', `${JSON.stringify(saved)}\n`);
writeFileSync(root + 'public/data/kto-to.json', `${JSON.stringify(kto, null, 1)}\n`);
writeFileSync(root + 'scripts/auto/queue.json', `${JSON.stringify(queue, null, 1)}\n`);
if (popsauce) execSync('npm run -s data:popsauce', { cwd: root, stdio: 'inherit' });

// Martwe zdjęcia tylko zgłaszamy — usunięcie karty to decyzja człowieka.
const dead = [];
let unknown = 0;
for (const [set, cards] of Object.entries(kto.sets)) {
  for (const card of cards) {
    if (!card.img?.startsWith('https:')) continue;
    const ok = await alive(card.img);
    if (ok === false) dead.push(`- ${set}: ${card.name} (${card.img})`);
    if (ok === null) unknown++;
  }
}
report.push(dead.length ? `Niedziałające zdjęcia (${dead.length}):\n${dead.join('\n')}` : 'Nie znaleziono martwych zdjęć.');
if (unknown) report.push(`Nie udało się sprawdzić: ${unknown}.`);
console.log(report.join('\n'));
// Logów Actions nie widać bez logowania, więc ostatni raport zostaje też w repozytorium.
writeFileSync(root + 'scripts/auto/report.txt', `${report.join('\n')}\n`);
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${report.join('\n\n')}\n`);
