// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { isCorrect, pickQuiz, rankCloser, speedPoints, streakFactor } from '../src/games/wiedza/quiz';
import { tally } from '../src/games/imprezowe/impostor';
import { isFree, pickFiles } from '../scripts/commons_screeny.mjs';
import data from '../public/data/teleturniej/pytania.json';

describe('Teleturniej', () => {
  it('daje więcej punktów za trudniejsze i szybsze odpowiedzi', () => {
    expect(speedPoints(3, 0.5)).toBeGreaterThan(speedPoints(1, 0.5));
    expect(speedPoints(2, 0.9)).toBeGreaterThan(speedPoints(2, 0.1));
    expect([streakFactor(1), streakFactor(2), streakFactor(3)]).toEqual([1, 1.2, 1.5]);
  });

  it('uznaje literówkę i brak przyimka, ale nie błędną opcję', () => {
    const q = { a: ['W Wieliczce', 'W Kłodawie'] };
    expect(isCorrect('wieliczce', q)).toBe(true);
    expect(isCorrect('Wieliczcee', q)).toBe(true);
    expect(isCorrect('Kłodawie', q)).toBe(false);
    expect(isCorrect('', q)).toBe(false);
  });

  it('w „Bliżej wygrywa” najwyżej stawia najbliższy wynik', () => {
    const ranked = rankCloser(new Map([['a', 1400], ['b', 1410], ['c', 2000]]), 1410);
    expect(Object.fromEntries(ranked)).toEqual({ b: 300, a: 120, c: 60 });
  });

  it('losuje komplet rund bez powtórek', () => {
    const [abcd, reveal, closer, final] = pickQuiz(data as never, { ttLevel: 'mixed', ttRounds: [0, 1, 2, 3], selectedCategories: [] }, 5, new Set());
    const texts = [...abcd, ...reveal, ...closer, ...final].map((q) => q.q);
    expect(new Set(texts).size).toBe(texts.length);
    expect(abcd).toHaveLength(5);
    expect(closer).toHaveLength(5);
    expect(reveal.some((q) => q.o)).toBe(false);
  });

  it('każde pytanie ma cztery różne odpowiedzi i poziom 1–3', () => {
    for (const q of data.questions) {
      expect(new Set(q.a).size, q.q).toBe(4);
      expect([1, 2, 3], q.q).toContain(q.d);
    }
    expect(new Set(data.questions.map((q) => q.q)).size).toBe(data.questions.length);
    expect(data.questions.length).toBeGreaterThanOrEqual(800);
  });
});

describe('Impostor', () => {
  it('wskazuje najczęściej wybranych', () => {
    expect(tally([['a'], ['a'], ['b']], 1)).toEqual(['a']);
  });
});

describe('Wolne gry', () => {
  it('przepuszcza tylko wolne licencje', () => {
    for (const ok of ['cc0', 'pd', 'cc-by-4.0', 'cc-by-sa-3.0', 'cc-by-sa-3.0-de']) expect(isFree(ok), ok).toBe(true);
    for (const no of ['cc-by-nc-4.0', 'cc-by-nd-4.0', 'gpl', '', undefined]) expect(isFree(no), String(no)).toBe(false);
  });

  it('odrzuca CC BY bez autora i czyści HTML z nazwiska', () => {
    const page = (License: string, Artist: string) => ({
      imageinfo: [{ url: 'u', mime: 'image/png', descriptionurl: 'd', extmetadata: { License: { value: License }, Artist: { value: Artist } } }]
    });
    const files = pickFiles({ query: { pages: { 1: page('cc-by-4.0', ''), 2: page('cc-by-4.0', '<a href="#">Ala</a>') } } });
    expect(files.map((f) => f.author)).toEqual(['Ala']);
  });
});
