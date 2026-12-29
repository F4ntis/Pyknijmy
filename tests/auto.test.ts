import { describe, expect, it } from 'vitest';
import { take } from '../scripts/auto/lib.mjs';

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
