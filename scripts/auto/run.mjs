// Uruchamiane przez .github/workflows/auto.yml: dokłada porcję treści z queue.json i sprawdza zdjęcia.
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { take } from './lib.mjs';

const root = new URL('../../', import.meta.url).pathname;
const read = (p) => readFileSync(root + p, 'utf8');
const UA = { 'User-Agent': 'PyknijmyBot/1.0 (https://github.com/F4ntis/Pyknijmy)' };
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
const PER_SET = 2, QUESTIONS = 3;

/** true: działa, false: na pewno nie ma, null: chwilowy błąd. */
async function alive(img) {
  await sleep(250); // bez zasypywania serwerów
  try {
    const wp = img.startsWith('wp:');
    const url = wp ? `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(img.slice(3).replaceAll(' ', '_'))}` : img;
    const res = await fetch(url, { method: wp ? 'GET' : 'HEAD', headers: UA, signal: AbortSignal.timeout(15000) });
    if (res.status === 404) return false;
    if (!res.ok) return null;
    return wp ? Boolean((await res.json()).thumbnail?.source) : true;
  } catch {
    return null;
  }
}

const queue = JSON.parse(read('scripts/auto/queue.json'));
const kto = JSON.parse(read('public/data/kto-to.json'));
const report = [];

for (const [set, entries] of Object.entries(queue.kto)) {
  const cards = entries.map(([name, article]) => ({ name, img: `wp:${article}` }));
  const { added, rest } = await take(cards, kto.sets[set], PER_SET, (c) => c.name, (c) => alive(c.img));
  queue.kto[set] = rest.map((c) => [c.name, c.img.slice(3)]);
  if (added.length) report.push(`+ ${set}: ${added.map((c) => c.name).join(', ')}`);
}

let popsauce = false;
for (const [pack, entries] of Object.entries(queue.popsauce)) {
  const path = `scripts/popsauce/${pack}.txt`;
  const lines = read(path).trimEnd().split('\n');
  const answer = (line) => line.split('|')[1]?.split(';')[0];
  const { added, rest } = await take(entries, lines, QUESTIONS, answer, () => true);
  queue.popsauce[pack] = rest;
  if (added.length) {
    writeFileSync(root + path, `${lines.join('\n')}\n`);
    report.push(`+ ${pack}: ${added.map(answer).join(', ')}`);
    popsauce = true;
  }
}

writeFileSync(root + 'public/data/kto-to.json', `${JSON.stringify(kto, null, 1)}\n`);
writeFileSync(root + 'scripts/auto/queue.json', `${JSON.stringify(queue, null, 1)}\n`);
if (popsauce) execSync('npm run -s data:popsauce', { cwd: root, stdio: 'inherit' });

// Martwe zdjęcia tylko zgłaszamy — usunięcie karty to decyzja człowieka.
const dead = [];
let unknown = 0;
for (const [set, cards] of Object.entries(kto.sets)) {
  for (const card of cards) {
    if (!/^(wp:|https:)/.test(card.img ?? '')) continue;
    const ok = await alive(card.img);
    if (ok === false) dead.push(`- ${set}: ${card.name} (${card.img})`);
    if (ok === null) unknown++;
  }
}
report.push(dead.length ? `Niedziałające zdjęcia (${dead.length}):\n${dead.join('\n')}` : 'Nie znaleziono martwych zdjęć.');
if (unknown) report.push(`Nie udało się sprawdzić: ${unknown}.`);
console.log(report.join('\n'));
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${report.join('\n\n')}\n`);
