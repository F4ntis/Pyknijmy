/** Krótki opis hasła z polskiej Wikipedii — pomoc dla głosujących, nie werdykt. */
export async function describe(word: string): Promise<string | null> {
  const title = word.trim().replace(/\s+/g, '_');
  if (!title || /[/?#]/.test(title)) return null;
  try {
    const res = await fetch(`https://pl.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title)}`, { signal: AbortSignal.timeout(3500) });
    if (res.status === 404) return 'Brak artykułu w Wikipedii.';
    if (!res.ok) return null;
    const page = (await res.json()) as { description?: string; extract?: string };
    const text = page.description || page.extract || '';
    return text ? (text.length > 140 ? `${text.slice(0, 140)}…` : text) : null;
  } catch {
    return null;
  }
}
