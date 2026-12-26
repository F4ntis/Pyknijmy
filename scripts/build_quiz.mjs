// Dokłada pytania ze zbiorów danych: world-countries (ODbL) i tablica pierwiastków.
// Pytania z tego skryptu mają `g: 1`; ponowne uruchomienie je zastępuje. `npm run data:quiz`
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const countries = createRequire(import.meta.url)('world-countries');
const path = new URL('../public/data/teleturniej/pytania.json', import.meta.url);
const data = JSON.parse(readFileSync(path, 'utf8'));
const region = new Intl.DisplayNames('pl', { type: 'region' });
const FIX = { CI: 'Wybrzeże Kości Słoniowej', MM: 'Mjanma' };
const name = (c) => FIX[c.cca2] ?? region.of(c.cca2);

// Stałe ziarno: ten sam wynik przy każdym uruchomieniu.
let seed = 7;
const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
const shuffle = (list) => list.map((v) => [rnd(), v]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);

const real = countries.filter((c) => c.independent);
const by3 = new Map(real.map((c) => [c.cca3, c]));
const KNOWN = new Set('PL DE FR IT ES GB US RU CN JP UA CZ GR BR CA AU SE NO SK LT CH AT NL BE PT HU TR EG IN MX AR'.split(' '));
const questions = [];
const numbers = [];
const add = (c, q, a, d, more = {}) => questions.push({ c, q, a, d, ...more, g: 1 });

// --- Sąsiedzi ---
for (const c of real) {
  const near = c.borders.map((b) => by3.get(b)).filter(Boolean);
  if (!near.length) continue;
  const far = shuffle(real.filter((x) => x !== c && x.region === c.region && !c.borders.includes(x.cca3))).slice(0, 3);
  if (far.length < 3) continue;
  const right = shuffle(near)[0];
  add('Geografia', `Które z tych państw ma granicę lądową z państwem: ${name(c)}?`, [name(right), ...far.map(name)],
    KNOWN.has(c.cca2) ? 2 : 3, { o: 1, e: `Sąsiedzi (${name(c)}): ${near.map(name).join(', ')}.` });
}

// --- Dostęp do morza ---
for (const c of shuffle(real.filter((x) => x.landlocked))) {
  const sea = shuffle(real.filter((x) => !x.landlocked && x.region === c.region)).slice(0, 3);
  if (sea.length === 3) add('Geografia', `Które z tych państw nie ma dostępu do morza: ${shuffle([c, ...sea]).map(name).join(', ')}?`, [name(c), ...sea.map(name)], KNOWN.has(c.cca2) ? 1 : 2, { o: 1 });
}

// --- Powierzchnia: porównujemy tylko wyraźne różnice ---
const bySize = shuffle(real.filter((c) => c.area > 20_000));
for (let i = 0; i + 3 < bySize.length && questions.length < 300; i++) {
  const four = bySize.slice(i, i + 4).sort((a, b) => b.area - a.area);
  if (four[0].area < four[1].area * 1.3) continue;
  add('Geografia', `Które z tych państw ma największą powierzchnię: ${shuffle(four).map(name).join(', ')}?`, four.map(name), 2, { o: 1 });
}

// --- Pierwiastki ---
const ELEMENTS = 'H Wodór 1;He Hel 2;Li Lit 3;Be Beryl 4;B Bor 5;C Węgiel 6;N Azot 7;O Tlen 8;F Fluor 9;Ne Neon 10;Na Sód 11;Mg Magnez 12;Al Glin 13;Si Krzem 14;P Fosfor 15;S Siarka 16;Cl Chlor 17;Ar Argon 18;K Potas 19;Ca Wapń 20;Ti Tytan 22;V Wanad 23;Cr Chrom 24;Mn Mangan 25;Fe Żelazo 26;Co Kobalt 27;Ni Nikiel 28;Cu Miedź 29;Zn Cynk 30;As Arsen 33;Br Brom 35;Kr Krypton 36;Sr Stront 38;Ag Srebro 47;Sn Cyna 50;Sb Antymon 51;I Jod 53;Xe Ksenon 54;Ba Bar 56;W Wolfram 74;Pt Platyna 78;Au Złoto 79;Hg Rtęć 80;Pb Ołów 82;Bi Bizmut 83;Rn Radon 86;Ra Rad 88;U Uran 92;Pu Pluton 94'
  .split(';').map((e) => { const [s, n, z] = e.split(' '); return { s, n, z: Number(z) }; });
const EASY = new Set('H He C N O Fe Au Ag Cu Na Ca'.split(' '));
for (const e of ELEMENTS) {
  const others = shuffle(ELEMENTS.filter((x) => x !== e)).slice(0, 3);
  add('Nauka', `Który pierwiastek chemiczny ma symbol ${e.s}?`, [e.n, ...others.map((x) => x.n)], EASY.has(e.s) ? 1 : e.z > 30 ? 3 : 2, { al: e.n === 'Glin' ? ['Aluminium'] : undefined });
  add('Nauka', `Jaki symbol chemiczny ma pierwiastek ${e.n.toLowerCase()}?`, [e.s, ...others.map((x) => x.s)], EASY.has(e.s) ? 1 : e.z > 30 ? 3 : 2, { o: 1 });
  if (e.z >= 3 && e.z <= 30) numbers.push({ c: 'Nauka', q: `Jaką liczbę atomową ma ${e.n.toLowerCase()}?`, n: e.z, d: e.z > 10 ? 3 : 2, g: 1 });
}

const have = new Set(data.questions.filter((q) => !q.g).map((q) => q.q));
data.questions = [...data.questions.filter((q) => !q.g), ...questions.filter((q) => !have.has(q.q))];
data.numbers = [...data.numbers.filter((q) => !q.g), ...numbers];
writeFileSync(path, JSON.stringify(data));
const d = [1, 2, 3].map((n) => data.questions.filter((q) => q.d === n).length);
console.log(`pytania: ${data.questions.length} (d1/d2/d3: ${d.join('/')}), liczbowe: ${data.numbers.length}`);
