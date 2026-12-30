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
    out[title] = page.thumbnail ? [page.thumbnail.source, /\.jpe?g$/i.test(page.original?.source ?? '') ? 1 : 0] : null;
  }
  return out;
}
