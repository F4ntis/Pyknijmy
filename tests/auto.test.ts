import { describe, expect, it } from 'vitest';
import { pageImages, take } from '../scripts/auto/lib.mjs';

describe('automat treści', () => {
  it('dokłada limit nowych, pomija powtórki i zepsute, resztę zostawia w kolejce', async () => {
    const target = ['a'];
    const check = async (x: string) => (x === 'zepsute' ? false : x === 'timeout' ? null : true);
    const { added, rest } = await take(['a', 'zepsute', 'timeout', 'b', 'b', 'c', 'd'], target, 2, (x: string) => x, check);
    expect(added).toEqual(['b', 'c']);
    expect(rest).toEqual(['timeout', 'd']);
    expect(target).toEqual(['a', 'b', 'c']);
  });
});

describe('adresy zdjęć', () => {
  it('wiąże odpowiedź z tytułem przez przekierowania i odróżnia brak zdjęcia od braku odpowiedzi', () => {
    const query = {
      redirects: [{ from: 'Orca', to: 'Killer whale' }],
      pages: [
        { title: 'Killer whale', thumbnail: { source: 't' }, original: { source: 'x.JPG' } },
        { title: 'Pusta' },
      ],
    };
    expect(pageImages(['Orca', 'Pusta', 'Nieznana'], query)).toEqual({ Orca: ['t', 1], Pusta: null });
  });
});
