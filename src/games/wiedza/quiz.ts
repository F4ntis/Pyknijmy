/** Czysta logika Teleturnieju: dobór pytań, sprawdzanie odpowiedzi i punkty. */
import type { RoomSettings } from '../../core/contracts';
import { levenshtein, normalizePL } from '../../core/normalize';

export interface Question {
  c: string;
  q: string;
  /** Pierwsza odpowiedź jest poprawna. */
  a: string[];
  /** Trudność 1–3. */
  d: number;
  e?: string;
  /** Inne uznawane zapisy przy wpisywaniu. */
  al?: string[];
  /** 1 = bez wariantów nie da się odpowiedzieć. */
  o?: 1;
}
export interface NumberQuestion {
  c: string;
  q: string;
  n: number;
  u?: string;
  d: number;
  e?: string;
}
/** Pytania dla każdego z czterech rodzajów rund. */
export type Quiz = [Question[], Question[], NumberQuestion[], Question[]];

const LEVELS: Record<RoomSettings['ttLevel'], number[]> = { easy: [1, 2], mixed: [1, 2, 3], hard: [2, 3] };

function random<T>(list: T[]): T {
  return list[Math.floor(Math.random() * list.length)];
}

/** Losuje najpierw kategorię, potem pytanie — duże kategorie nie zdominują gry. */
function draw<T extends { c: string; q: string }>(pool: T[], n: number, used: Set<string>): T[] {
  let fresh = pool.filter((x) => !used.has(x.q));
  if (fresh.length < n) {
    for (const x of pool) used.delete(x.q);
    fresh = [...pool];
  }
  const out: T[] = [];
  while (out.length < n && fresh.length) {
    const category = random([...new Set(fresh.map((x) => x.c))]);
    const item = random(fresh.filter((x) => x.c === category));
    fresh.splice(fresh.indexOf(item), 1);
    used.add(item.q);
    out.push(item);
  }
  return out;
}

export function pickQuiz(
  data: { questions: Question[]; numbers: NumberQuestion[] },
  settings: Pick<RoomSettings, 'ttLevel' | 'ttRounds' | 'selectedCategories'>,
  per: number,
  used: Set<string>
): Quiz {
  const levels = LEVELS[settings.ttLevel];
  const chosen = settings.selectedCategories;
  /** Gdy filtr zostawia za mało pytań, kolejno go luzujemy. */
  const pool = <T extends { c: string; d: number }>(all: T[], wanted: number[]): T[] => {
    const inCategory = all.filter((x) => !chosen.length || chosen.includes(x.c));
    const exact = inCategory.filter((x) => wanted.includes(x.d));
    return exact.length >= per ? exact : inCategory.length >= per ? inCategory : all;
  };
  const take = (round: number) => settings.ttRounds.includes(round);
  return [
    take(0) ? draw(pool(data.questions, levels), per, used) : [],
    take(1) ? draw(pool(data.questions.filter((q) => !q.o), levels), per, used) : [],
    take(2) ? draw(pool(data.numbers, levels), per, used) : [],
    take(3) ? draw(pool(data.questions, [3]), per, used) : []
  ];
}

const fold = (s: string): string => normalizePL(s, true).replace(/^(w|we|na|nad|z|ze) /, '');

export function isCorrect(guess: string, q: Pick<Question, 'a' | 'al'>): boolean {
  const g = fold(guess);
  if (!g) return false;
  const accepted = [q.a[0], ...(q.al ?? [])].map(fold);
  if (accepted.includes(g)) return true;
  // Literówka nie może trafić w jeden z błędnych wariantów.
  if (q.a.slice(1).some((x) => fold(x) === g)) return false;
  return accepted.some((a) => a.length >= 5 && !/\d/.test(a) && levenshtein(a, g) <= 1);
}

export const speedPoints = (level: number, timeLeft: number): number => level * 100 + Math.round(level * 50 * Math.max(0, Math.min(1, timeLeft)));

export const streakFactor = (streak: number): number => (streak >= 3 ? 1.5 : streak === 2 ? 1.2 : 1);

/** 200 / 120 / 60 dla trzech najbliższych odległości; za trafienie co do joty +100. */
export function rankCloser(guesses: Map<string, number>, answer: number): [string, number][] {
  const distances = [...new Set([...guesses.values()].map((v) => Math.abs(v - answer)))].sort((a, b) => a - b).slice(0, 3);
  return [...guesses].flatMap(([id, v]): [string, number][] => {
    const place = distances.indexOf(Math.abs(v - answer));
    return place < 0 ? [] : [[id, [200, 120, 60][place] + (v === answer ? 100 : 0)]];
  });
}
