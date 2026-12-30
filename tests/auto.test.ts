import { describe, expect, it } from 'vitest';
import { pageImages, take, unseen, wikidataCards, wikiFile } from '../scripts/auto/lib.mjs';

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
        { title: 'Killer whale', thumbnail: { source: 't' }, original: { source: 'x.JPG?utm_source=a' } },
        { title: 'Pusta' },
      ],
    };
    expect(pageImages(['Orca', 'Pusta', 'Nieznana'], query)).toEqual({ Orca: ['t', 1], Pusta: null });
  });
});

describe('nowe źródła', () => {
  it('czyta nazwę pliku z adresu miniatury i oryginału', () => {
    expect(wikiFile('https://thumb.wikimedia.org/wikipedia/commons/thumb/6/6f/Chess%2C_set.jpg/330px-x.jpg?a=1')).toEqual(['commons', 'Chess,_set.jpg']);
    expect(wikiFile('https://upload.wikimedia.org/wikipedia/en/a/ab/Cover.png')).toEqual(['en', 'Cover.png']);
    expect(wikiFile('images/a.webp')).toBeNull();
  });
  it('robi karty z Wikidata: polska nazwa albo tytuł, bez dopisków i powtórek', () => {
    const row = (article: string, pl?: string) => ({ article: { value: article }, ...(pl ? { pl: { value: pl } } : {}) });
    expect(wikidataCards({ results: { bindings: [row('Pug', 'mops'), row('Pug', 'mops'), row('Hades (video game)'), row('X', 'a'.repeat(31)), row('Auschwitz concentration camp', 'Auschwitz-Birkenau'), row('S/2004 S 6')] } }))
      .toEqual([['Mops', 'Pug'], ['Hades', 'Hades (video game)']]);
  });
});

it('nie dodaje tej samej gry pod inną nazwą', () => {
  const have = [{ name: 'Wiedźmin 3', img: 'https://x' }, { name: "Baldur's Gate 3", img: 'https://x' }, { name: 'Mops', img: 'wp:Pug' }];
  const got = unseen([['Wiedźmin 3: Dziki Gon', 'The Witcher 3: Wild Hunt'], ['Baldur’s Gate III', "Baldur's Gate 3"], ['Piesek', 'Pug'], ['Hades', 'Hades (video game)']], have);
  expect(got).toEqual([['Hades', 'Hades (video game)']]);
});
