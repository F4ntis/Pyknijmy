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
