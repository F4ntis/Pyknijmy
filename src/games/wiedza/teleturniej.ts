import { play } from '../../core/sound';
import '../../styles/plansze.css';
import { h, keyed, muteButton, textInput } from '../../ui/dom';
import { BasePlugin, fetchJson, nameOf, playerOf, points, shuffle, type GameDef, type GameView, type ViewContext } from '../common';
import { isCorrect, pickQuiz, rankCloser, speedPoints, streakFactor, type NumberQuestion, type Question, type Quiz } from './quiz';

const TIMES = { intro: 4000, abcd: 15_000, closer: 25_000, answer: 12_000, bet: 12_000, wager: 20_000, reveal: 6500, podium: 6000, after: 8000 };
/** Co tyle odsłania się kolejne słowo pytania. */
const WORD_MS = 420;
/** Tyle Host czeka na inne zgłoszenia, zanim wybierze najszybsze. */
const BUZZ_WINDOW_MS = 300;
const MIN_REACTION_MS = 150;

export const ROUNDS = [
  { name: 'ABCD na czas', rule: 'Odpowiadają wszyscy. Trudniejsze i szybsze odpowiedzi dają więcej.' },
  { name: 'Odsłaniane pytanie', rule: 'Zgłoś się i wpisz odpowiedź. Im wcześniej, tym więcej; błąd to -100.' },
  { name: 'Bliżej wygrywa', rule: 'Podaj liczbę. Punktują najbliżsi: 200, 120 i 60.' },
  { name: 'Finał: stawka', rule: 'Znasz kategorię — obstaw punkty przed trudnym pytaniem.' }
];

type Lamp = 'idle' | 'ready' | 'good' | 'bad' | 'buzz';
interface Pub {
  stage: 'intro' | 'bet' | 'playing' | 'answer' | 'reveal' | 'podium' | 'scoreboard';
  round: number;
  no: number;
  of: number;
  category: string;
  level: number;
  question: string | null;
  options: string[] | null;
  /** Po odsłonięciu: poprawna odpowiedź i wyjaśnienie. */
  answer: string | null;
  note: string | null;
  unit: string | null;
  guesses: [string, number][];
  buzzer: string | null;
  desks: { id: string; score: number; lamp: Lamp; delta: number; streak: number }[];
}
interface Priv {
  choice: number | null;
  guess: number | null;
  locked: boolean;
  stake: number | null;
  stakes: number[];
}

/** Pytania już zadane w tej karcie (u Hosta), żeby kolejne gry ich nie powtarzały. */
const used = new Set<string>();

export class Teleturniej extends BasePlugin<Pub, Priv> {
  id = 'teleturniej' as const;
  private quiz!: Quiz;
  private plan: { kind: number; n: number }[] = [];
  private step = 0;
  private per = 5;
  private stage: Pub['stage'] = 'intro';
  private options: string[] = [];
  private words: string[] = [];
  private shown = 0;
  private nextWordAt = 0;
  private claims: { id: string; t: number }[] = [];
  private claimsUntil = 0;
  private askedAt = 0;
  private buzzer: string | null = null;
  private scores = new Map<string, number>();
  private pending = new Map<string, number>();
  private deltas = new Map<string, number>();
  private choices = new Map<string, number>();
  private guesses = new Map<string, number>();
  private stakes = new Map<string, number>();
  private streaks = new Map<string, number>();
  private locked = new Set<string>();

  protected setup(pool: unknown): void {
    this.per = [3, 5, 8].includes(this.settings.roundsCount) ? this.settings.roundsCount : 5;
    this.quiz = pickQuiz(pool as { questions: Question[]; numbers: NumberQuestion[] }, this.settings, this.per, used);
    this.plan = this.settings.ttRounds.flatMap((kind) => Array.from({ length: this.per }, (_, n) => ({ kind, n })));
    this.rounds = this.plan.length;
    this.prepare(0);
  }

  private get kind(): number {
    return this.plan[this.step].kind;
  }

  private get current(): Question & NumberQuestion {
    const { kind, n } = this.plan[this.step];
    return this.quiz[kind][n] as Question & NumberQuestion;
  }

  private go(stage: Pub['stage'], ms: number): void {
    this.stage = stage;
    this.setPhase(stage === 'intro' ? 'preload' : stage === 'reveal' || stage === 'podium' ? 'reveal' : stage === 'scoreboard' ? 'scoreboard' : 'playing', ms);
  }

  private prepare(step: number): void {
    if (step >= this.plan.length) return this.go('scoreboard', 0);
    this.admit();
    this.step = step;
    this.roundNo = step + 1;
    this.options = this.current.a ? shuffle(this.current.a) : [];
    this.words = this.current.q.split(' ');
    this.shown = 0;
    this.choices.clear();
    this.guesses.clear();
    this.stakes.clear();
    this.deltas.clear();
    this.pending.clear();
    this.locked.clear();
    this.claims = [];
    this.buzzer = null;
    if (this.plan[step].n === 0) this.go('intro', TIMES.intro);
    else this.begin();
  }

  private begin(): void {
    if (this.kind === 3) return this.go('bet', TIMES.bet);
    this.askedAt = performance.now();
    if (this.kind === 1) {
      this.shown = 1;
      this.nextWordAt = this.askedAt + WORD_MS;
    }
    this.go('playing', this.kind === 0 ? TIMES.abcd : this.kind === 2 ? TIMES.closer : this.words.length * WORD_MS + TIMES.after);
  }

  override tick(): boolean {
    if (this.kind !== 1 || this.stage !== 'playing') return false;
    const now = performance.now();
    if (this.claims.length && now >= this.claimsUntil) {
      this.takeBuzz();
      return true;
    }
    if (this.claims.length || this.shown >= this.words.length || now < this.nextWordAt) return false;
    this.shown++;
    this.nextWordAt = now + WORD_MS;
    return true;
  }

  /** Wygrywa najkrótszy czas reakcji zmierzony na ekranie gracza, nie najszybsze łącze. */
  private takeBuzz(): void {
    this.buzzer = this.claims.sort((a, b) => a.t - b.t)[0].id;
    this.claims = [];
    this.go('answer', TIMES.answer);
  }

  private stakesFor(id: string): number[] {
    const max = Math.max(this.scores.get(id) ?? 0, 500);
    return [100, Math.round(max / 2), max];
  }

  private change(id: string, delta: number): void {
    this.scores.set(id, (this.scores.get(id) ?? 0) + delta);
    this.deltas.set(id, (this.deltas.get(id) ?? 0) + delta);
    this.award(id, { points: delta });
  }

  /** Dobra odpowiedź przedłuża serię i korzysta z jej mnożnika. */
  private correct(id: string, base: number): void {
    const streak = (this.streaks.get(id) ?? 0) + 1;
    this.streaks.set(id, streak);
    this.change(id, Math.round(base * streakFactor(streak)));
  }

  private reveal(): void {
    if (this.kind === 0) {
      // Punkty dopiero teraz: wcześniej tabela wyników zdradzałaby poprawną odpowiedź.
      for (const id of this.ids) {
        const points = this.pending.get(id);
        if (points === undefined) this.streaks.set(id, 0);
        else this.correct(id, points);
      }
    } else if (this.kind === 2) {
      for (const [id, pts] of rankCloser(this.guesses, this.current.n)) this.change(id, pts);
    } else if (this.kind === 3) {
      for (const [id, stake] of this.stakes) this.change(id, this.options[this.choices.get(id) ?? -1] === this.current.a[0] ? stake : -stake);
    }
    this.go('reveal', TIMES.reveal);
  }

  onTimerEnd(): void {
    if (this.stage === 'intro') this.begin();
    else if (this.stage === 'bet') {
      this.askedAt = performance.now();
      this.go('playing', TIMES.wager);
    } else if (this.stage === 'playing') {
      // Dzwonek w ostatnich 300 ms też się liczy.
      if (this.claims.length) this.takeBuzz();
      else this.reveal();
    }
    else if (this.stage === 'answer') this.miss(this.buzzer!);
    else if (this.stage === 'reveal') {
      const last = this.plan[this.step].n === this.per - 1;
      if (last && this.step + 1 < this.plan.length) this.go('podium', TIMES.podium);
      else this.prepare(this.step + 1);
    } else if (this.stage === 'podium') this.prepare(this.step + 1);
  }

  /** Błąd przy odsłanianym pytaniu: minus punkty i pytanie wraca do pozostałych. */
  private miss(id: string): void {
    this.change(id, -100);
    this.streaks.set(id, 0);
    this.locked.add(id);
    this.buzzer = null;
    if (this.present().every((p) => this.locked.has(p))) return this.reveal();
    this.nextWordAt = performance.now() + WORD_MS;
    this.go('playing', (this.words.length - this.shown) * WORD_MS + TIMES.after);
  }

  private checkAll(): void {
    const all = this.present();
    const answered = this.kind === 2 ? this.guesses : this.choices;
    if (this.stage === 'bet' && all.every((id) => this.stakes.has(id))) {
      this.askedAt = performance.now();
      this.go('playing', TIMES.wager);
    } else if (this.stage === 'playing' && this.kind !== 1 && all.every((id) => answered.has(id))) this.reveal();
    else if (this.stage === 'playing' && this.kind === 1 && all.every((id) => this.locked.has(id))) this.reveal();
  }

  onPlayerAction(playerId: string, action: string, payload: unknown): boolean {
    if (!this.ids.includes(playerId)) return false;
    const data = (payload ?? {}) as { v?: unknown; t?: unknown; text?: unknown };
    const v = Number(data.v);
    if (action === 'stake' && this.stage === 'bet' && !this.stakes.has(playerId)) {
      const stake = this.stakesFor(playerId)[v];
      if (stake === undefined) return false;
      this.stakes.set(playerId, stake);
      this.checkAll();
      return true;
    }
    if (action === 'buzz' && this.kind === 1 && this.stage === 'playing' && !this.locked.has(playerId)) {
      const t = Number(data.t);
      const now = performance.now();
      // Czas z telefonu nie może być ujemny, „natychmiastowy” ani dłuższy niż u Hosta.
      if (!(t >= MIN_REACTION_MS && t <= now - this.askedAt + 500) || this.claims.some((c) => c.id === playerId)) return false;
      if (!this.claims.length) this.claimsUntil = now + BUZZ_WINDOW_MS;
      this.claims.push({ id: playerId, t });
      return false;
    }
    if (action === 'type' && this.stage === 'answer' && playerId === this.buzzer) {
      if (!isCorrect(String(data.text ?? '').slice(0, 60), this.current)) this.miss(playerId);
      else {
        this.correct(playerId, 100 + Math.round(200 * (1 - this.shown / this.words.length)));
        this.go('reveal', TIMES.reveal);
      }
      return true;
    }
    if (this.stage !== 'playing') return false;
    if (action === 'guess' && this.kind === 2 && !this.guesses.has(playerId)) {
      if (!Number.isFinite(v) || data.v === '' || Math.abs(v) > 1e12) return false;
      this.guesses.set(playerId, v);
      this.checkAll();
      return true;
    }
    if (action !== 'answer' || (this.kind !== 0 && this.kind !== 3) || !Number.isInteger(v) || v < 0 || v > 3 || this.choices.has(playerId)) return false;
    this.choices.set(playerId, v);
    if (this.kind === 0 && this.options[v] === this.current.a[0]) {
      this.pending.set(playerId, speedPoints(this.current.d, this.getRemainingMs() / TIMES.abcd));
    }
    this.checkAll();
    return true;
  }

  override onPlayerRejoin(playerId: string): void {
    super.onPlayerRejoin(playerId);
    // Po odświeżeniu licznik reakcji startuje od nowa, więc w tym pytaniu bez dzwonka.
    if (this.kind === 1 && (this.stage === 'playing' || this.stage === 'answer')) this.locked.add(playerId);
  }

  override onPlayerLeave(playerId: string): void {
    super.onPlayerLeave(playerId);
    this.claims = this.claims.filter((c) => c.id !== playerId);
    if (this.stage === 'answer' && playerId === this.buzzer) this.miss(playerId);
    else this.checkAll();
  }

  private lamp(id: string): Lamp {
    if (this.stage === 'reveal') {
      const delta = this.deltas.get(id) ?? 0;
      return delta > 0 ? 'good' : delta < 0 ? 'bad' : 'idle';
    }
    if (this.buzzer === id) return 'buzz';
    if (this.locked.has(id)) return 'bad';
    return this.choices.has(id) || this.guesses.has(id) || (this.stage === 'bet' && this.stakes.has(id)) ? 'ready' : 'idle';
  }

  getPublicView(): Pub {
    const q = this.current;
    const asked = this.stage === 'playing' || this.stage === 'answer' || this.stage === 'reveal';
    const reveal = this.stage === 'reveal';
    return {
      stage: this.stage,
      round: this.kind,
      no: this.plan[this.step].n + 1,
      of: this.per,
      category: q.c,
      level: q.d,
      question: !asked ? null : this.kind === 1 && !reveal ? this.words.slice(0, this.shown).join(' ') : q.q,
      options: asked && (this.kind === 0 || this.kind === 3) ? this.options : null,
      answer: !reveal ? null : this.kind === 2 ? `${q.n.toLocaleString('pl-PL', { useGrouping: Math.abs(q.n) >= 10_000 })}${q.u ? ` ${q.u}` : ''}` : q.a[0],
      note: reveal ? (q.e ?? null) : null,
      unit: this.kind === 2 ? (q.u ?? null) : null,
      guesses: reveal ? [...this.guesses] : [],
      buzzer: this.buzzer,
      desks: this.ids.map((id) => ({
        id,
        score: this.scores.get(id) ?? 0,
        lamp: this.lamp(id),
        delta: reveal ? (this.deltas.get(id) ?? 0) : 0,
        streak: this.streaks.get(id) ?? 0
      }))
    };
  }

  getPrivateView(playerId: string): Priv {
    return {
      choice: this.choices.get(playerId) ?? null,
      guess: this.guesses.get(playerId) ?? null,
      locked: this.locked.has(playerId),
      stake: this.stakes.get(playerId) ?? null,
      stakes: this.stakesFor(playerId)
    };
  }
}



function view(): GameView {
  const desks = h('div', { class: 'desks' });
  const head = h('div', { class: 'tt-head' });
  const question = h('div', { class: 'tt-board question', 'aria-live': 'polite' });
  const body = h('div', { class: 'stack' });
  const el = h('div', { class: 'stack studio' }, head, question, body, desks, muteButton());
  let ctx: ViewContext;
  let last = '';
  let seen = { round: '', at: 0 };
  // Komputer: odpowiedzi 1–4 lub A–D, spacja zgłasza.
  const onKey = (e: KeyboardEvent) => {
    if (!el.isConnected) return document.removeEventListener('keydown', onKey);
    if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || (e.target as Element).closest?.('input, textarea, select, dialog')) return;
    const at = '1234'.indexOf(e.key) >= 0 ? '1234'.indexOf(e.key) : 'abcd'.indexOf(e.key.toLowerCase());
    const target = e.key === ' ' ? body.querySelector<HTMLButtonElement>('.buzz') : at >= 0 ? body.querySelectorAll<HTMLButtonElement>('.quizopts button')[at] : null;
    if (!target || target.disabled) return;
    e.preventDefault();
    target.click();
  };
  document.addEventListener('keydown', onKey);

  return {
    el,
    update(next) {
      ctx = next;
      const pub = ctx.state.gamePublic as Pub;
      const priv = ctx.priv as Priv;
      const id = ctx.state.roundId;
      // Czas reakcji liczymy od chwili, gdy pytanie pojawiło się na TYM ekranie.
      if (pub.question && seen.round !== id) seen = { round: id, at: performance.now() };
      const now = `${id}:${pub.stage}:${pub.buzzer}`;
      if (now !== last) {
        last = now;
        const me = pub.desks.find((d) => d.id === ctx.me);
        if (pub.stage === 'intro' || pub.stage === 'answer') play('turn');
        else if (pub.stage === 'reveal' && me) play(me.delta > 0 ? 'good' : me.delta < 0 ? 'bad' : 'tick');
      }
      const names = ctx.state.players.map((p) => [p.nick, p.colorIndex]);
      desks.style.setProperty('--cols', String(Math.max(2, Math.ceil(pub.desks.length / 2))));
      desks.style.setProperty('--all', String(Math.max(2, pub.desks.length)));
      keyed(desks, [pub.desks, names], () => pub.desks.map((d) => {
        const p = playerOf(ctx.state, d.id);
        return h('div', { class: `desk ${d.lamp}${d.id === ctx.me ? ' me' : ''}` },
          h('span', { class: 'lamp', 'aria-hidden': 'true' }),
          d.delta !== 0 && h('span', { class: 'delta' }, d.delta > 0 ? `+${d.delta}` : d.delta),
          h('div', { class: `front c${p?.colorIndex ?? 0}` }, h('strong', { class: 'score' }, d.score), h('span', {}, `${d.streak > 1 ? `🔥${d.streak} ` : ''}${p?.nick ?? '—'}`)));
      }));

      const round = ROUNDS[pub.round];
      keyed(head, [pub.round, pub.no, pub.of, pub.category, pub.level], () => [
        h('strong', {}, round.name),
        h('span', { class: 'tt-cat' }, `${pub.category} ${'★'.repeat(pub.level)}`),
        h('div', { class: 'tt-steps', role: 'img', 'aria-label': `Pytanie ${pub.no} z ${pub.of}` },
          Array.from({ length: pub.of }, (_, i) => h('i', { class: i + 1 < pub.no ? 'done' : i + 1 === pub.no ? 'now' : '' })))
      ]);
      // Żarówki na planszy: po odsłonięciu świecą wynikiem tego gracza.
      const mine = pub.stage === 'reveal' ? pub.desks.find((d) => d.id === ctx.me)?.delta ?? 0 : 0;
      const missed = pub.stage === 'reveal' && priv.choice !== null && pub.options?.[priv.choice] !== pub.answer;
      el.dataset.result = mine > 0 ? 'good' : mine < 0 || missed ? 'bad' : '';
      question.hidden = !pub.question;
      question.textContent = pub.question ?? '';

      // Nicki poza kluczem w trakcie pytania: inaczej czyjaś zmiana czyści wpisywaną odpowiedź.
      const typing = pub.stage === 'playing' || pub.stage === 'answer';
      keyed(body, [id, pub.stage, pub.buzzer, priv, pub.answer, typing ? null : names], () => {
        if (pub.stage === 'intro') return [h('div', { class: 'tt-board stack center title-card' }, h('p', { class: 'big' }, round.name), h('p', {}, round.rule))];
        if (pub.stage === 'podium') {
          return [h('div', { class: 'tt-board stack center title-card' }, h('p', { class: 'big' }, 'Po rundzie prowadzą:'),
            [...pub.desks].sort((a, b) => b.score - a.score).slice(0, 3).map((d, i) =>
              h('p', {}, `${'🥇🥈🥉'.slice(i * 2, i * 2 + 2)} ${nameOf(ctx.state, d.id)} — ${d.score} pkt`)))];
        }
        if (pub.stage === 'bet') {
          return [h('p', { class: 'big' }, `Kategoria: ${pub.category}`),
            h('div', { class: 'row' }, priv.stakes.map((s, v) =>
              h('button', { type: 'button', class: priv.stake === s ? 'selected' : '', disabled: priv.stake !== null, onClick: () => ctx.action('stake', { v }) }, `${s} pkt`)))];
        }
        const out: (Node | false)[] = [];
        if (pub.answer !== null) {
          out.push(h('p', { class: 'big' }, `✔ ${pub.answer}`));
          if (pub.note) out.push(h('p', { class: 'center muted' }, pub.note));
        }
        if (pub.round === 1 && pub.stage === 'playing') {
          out.push(h('button', { type: 'button', class: 'primary buzz', disabled: priv.locked, onClick: (e: Event) => {
            (e.target as HTMLButtonElement).disabled = true;
            ctx.action('buzz', { t: Math.round(performance.now() - seen.at) });
          } }, priv.locked ? 'Już próbowałeś' : '🔔 Zgłaszam się'));
        }
        if (pub.round === 1 && pub.stage === 'answer') {
          if (pub.buzzer !== ctx.me) out.push(h('p', { class: 'center' }, `Odpowiada ${nameOf(ctx.state, pub.buzzer!)}…`));
          else {
            const input = textInput({ maxlength: 60, placeholder: 'Twoja odpowiedź…', 'aria-label': 'Odpowiedź', enterkeyhint: 'send' });
            out.push(h('form', { class: 'row answer', onSubmit: (e: Event) => { e.preventDefault(); if (input.value.trim()) ctx.action('type', { text: input.value }); } },
              input, h('button', { class: 'primary', type: 'submit' }, 'Odpowiadam')));
            queueMicrotask(() => input.focus());
          }
        }
        if (pub.round === 2 && pub.stage === 'playing') {
          if (priv.guess !== null) out.push(h('p', { class: 'center' }, `Twój typ: ${priv.guess}. Czekamy na resztę…`));
          else {
            const input = textInput({ type: 'number', step: 'any', inputmode: 'decimal', placeholder: pub.unit ?? 'Liczba', 'aria-label': 'Twoja liczba' });
            out.push(h('form', { class: 'row answer', onSubmit: (e: Event) => { e.preventDefault(); if (input.value !== '') ctx.action('guess', { v: Number(input.value) }); } },
              input, h('button', { class: 'primary', type: 'submit' }, 'Typuję')));
          }
        }
        if (pub.round === 2 && pub.stage === 'reveal') {
          out.push(h('ul', { class: 'list' }, pub.guesses.map(([pid, n]) => h('li', {}, `${nameOf(ctx.state, pid)}: ${n}`))));
        }
        if (pub.options) {
          out.push(h('div', { class: 'quizopts' }, pub.options.map((o, v) =>
            h('button', {
              type: 'button',
              class: pub.answer === o ? 'right' : priv.choice === v ? (pub.answer === null ? 'selected' : 'wrong') : '',
              disabled: pub.stage !== 'playing' || priv.choice !== null,
              onClick: () => ctx.action('answer', { v })
            }, h('b', { class: 'letter-badge' }, 'ABCD'[v]), h('span', {}, o)))));
        }
        return out.filter(Boolean) as Node[];
      });
    }
  };
}

export const teleturniej: GameDef = {
  id: 'teleturniej',
  name: 'Teleturniej',
  blurb: 'ABCD, odsłaniane pytania, „bliżej wygrywa” i finał na stawkę.',
  score: points,
  icon: '📺',
  theme: 'g-teleturniej',
  rules: ROUNDS.map((r) => `${r.name} — ${r.rule}`),
  minPlayers: 2,
  defaultRounds: 5,
  defaultCategories: [],
  load: () => fetchJson<{ questions: Question[]; numbers: NumberQuestion[] }>('teleturniej/pytania.json'),
  create: () => new Teleturniej(),
  view
};
