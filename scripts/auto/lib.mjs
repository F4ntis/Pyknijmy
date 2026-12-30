/** Dopisuje do `target` pierwsze `limit` pozycji z `queue`, których jeszcze tam nie ma.
 *  check: true = dopisz, false = wyrzuć (zepsute), null = nie wiadomo (zostaje w kolejce). */
export async function take(queue, target, limit, key, check) {
  const have = new Set(target.map(key));
  const added = [], rest = [];
  for (const entry of queue) {
    if (have.has(key(entry))) continue;
    const ok = added.length < limit ? await check(entry) : null;
    if (ok) { added.push(entry); have.add(key(entry)); }
    else if (ok === null) rest.push(entry);
  }
  target.push(...added);
  return { added, rest };
}

/** Z odpowiedzi API Wikipedii (formatversion=2) robi wpisy { tytuł: [miniatura, fotografia?] | null }. */
export function pageImages(titles, query) {
  const step = (list, t) => list?.find((r) => r.from === t)?.to ?? t;
  const out = {};
  for (const title of titles) {
    const name = step(query.redirects, step(query.normalized, title));
    const page = query.pages.find((p) => p.title === name);
    if (!page) continue;
    out[title] = page.thumbnail ? [page.thumbnail.source, /\.jpe?g($|\?)/i.test(page.original?.source ?? '') ? 1 : 0] : null;
  }
  return out;
}

/** Projekt i nazwa pliku z adresu zdjęcia Wikimedia, np. ['commons', 'Chess.jpg']. */
export function wikiFile(url) {
  const m = /\/wikipedia\/(\w+)\/(?:thumb\/)?[0-9a-f]\/[0-9a-f]{2}\/([^/?]+)/.exec(url);
  return m ? [m[1], decodeURIComponent(m[2])] : null;
}

// Nie na karty w grze imprezowej: miejsca pamięci, teorie spiskowe, numery katalogowe.
const SKIP = /auschwitz|majdanek|treblinka|hiroshima|genbaku|robben island|gorée|black knight|^S\/\d/i;

/** Z odpowiedzi Wikidata (SPARQL JSON) robi karty [polska nazwa, tytuł w angielskiej Wikipedii]. */
export function wikidataCards(json) {
  const seen = new Set();
  const out = [];
  for (const { pl, article } of json.results.bindings) {
    const title = article.value;
    const name = (pl?.value ?? title).replace(/\s*\(.*\)$/, '');
    if (name.length > 30 || seen.has(title) || SKIP.test(title) || SKIP.test(name)) continue;
    seen.add(title);
    out.push([name[0].toLocaleUpperCase('pl') + name.slice(1), title]);
  }
  return out;
}

const plain = (s) => s.toLowerCase().replace(/\s*\(.*\)$/, '').replaceAll('’', "'").replace(/\biii\b/g, '3').replace(/\bii\b/g, '2');

/** Odrzuca kandydatów, którzy już są: ta sama nazwa lub tytuł artykułu, także sam początek przed dwukropkiem. */
export function unseen(candidates, cards) {
  const have = new Set(cards.flatMap((c) => [c.name, c.img?.startsWith('wp:') ? c.img.slice(3) : c.name].map(plain)));
  return candidates.filter(([name, article]) => [name, article].flatMap((s) => [plain(s), plain(s).split(':')[0]]).every((s) => !have.has(s)));
}
