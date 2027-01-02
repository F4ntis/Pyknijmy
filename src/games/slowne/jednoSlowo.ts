import { normalizePL } from '../../core/normalize';
import { chip, h, keyed, textInput } from '../../ui/dom';
import { BasePlugin, fetchJson, nameOf, playerOf, points, shuffle, type GameDef, type GameView, type ViewContext } from '../common';

const TIMES = { preload: 2000, clue: 60_000, guess: 60_000, reveal: 7000 };
const key = (s: string): string => normalizePL(s, true);

interface Clue {
  id: string;
  text: string;
  /** Powtórzona podpowiedź — zgadujący jej nie widzi. */
  dup: boolean;
}
interface Pub {
  stage: 'preload' | 'clue' | 'guess' | 'reveal' | 'scoreboard';
  guesserId: string;
  submitted: number;
  writers: number;
  clues: Clue[];
  word: string | null;
  guess: string | null;
  ok: boolean;
  solved: number;
}
interface Priv {
  word: string | null;
  clue: string | null;
}

export class JednoSlowo extends BasePlugin<Pub, Priv> {
  id = 'jedno-slowo' as const;
  private all: string[] = [];
  private deck: string[] = [];
  private stage: Pub['stage'] = 'preload';
  private order: string[] = [];
  private turn = -1;
  private guesser = '';
  private word = '';
  private clues = new Map<string, string>();
  private guess: string | null = null;
  private ok = false;
  private solved = 0;

  protected setup(pool: unknown): void {
    this.all = pool as string[];
    this.order = shuffle(this.ids);
    this.startRound(1);
  }

  private startRound(round: number): void {
    this.order.push(...this.admit());
    if (round > this.rounds || this.present().length < 3) return this.go('scoreboard');
    this.roundNo = round;
    do this.turn = (this.turn + 1) % this.order.length;
    while (this.away.has(this.order[this.turn]));
    this.guesser = this.order[this.turn];
    if (!this.deck.length) this.deck = shuffle(this.all);
    this.word = this.deck.pop()!;
    this.clues.clear();
    this.guess = null;
    this.ok = false;
    this.go('preload');
  }

  private go(stage: Pub['stage']): void {
    this.stage = stage;
    if (stage === 'scoreboard') this.setPhase('scoreboard');
    else this.setPhase(stage === 'preload' || stage === 'reveal' ? stage : 'playing', TIMES[stage]);
  }

  onTimerEnd(): void {
    if (this.stage === 'preload') this.go('clue');
    else if (this.stage === 'clue') this.go('guess');
    else if (this.stage === 'guess') this.go('reveal');
    else if (this.stage === 'reveal') this.startRound(this.roundNo + 1);
  }

  private writers(): string[] {
    return this.present().filter((id) => id !== this.guesser && this.ids.includes(id));
  }

  private listed(): Clue[] {
    const count = new Map<string, number>();
    for (const text of this.clues.values()) count.set(key(text), (count.get(key(text)) ?? 0) + 1);
    return [...this.clues].map(([id, text]) => ({ id, text, dup: count.get(key(text))! > 1 }));
  }

  private checkClues(): void {
    if (this.stage === 'clue' && this.writers().every((id) => this.clues.has(id))) this.go('guess');
  }

  onPlayerAction(playerId: string, action: string, payload: unknown): boolean {
    const text = String((payload as { text?: unknown } | null)?.text ?? '').trim().slice(0, 24);
    if (this.stage === 'clue' && action === 'clue') {
      if (!this.writers().includes(playerId) || !text || /\s/.test(text)) return false;
      // Samo hasło (albo jego część) to nie podpowiedź.
      const a = key(text);
      const b = key(this.word);
      if (a === b || (a.length >= 4 && b.includes(a)) || (b.length >= 4 && a.includes(b))) return false;
      this.clues.set(playerId, text);
      this.checkClues();
      return true;
    }
    if (this.stage !== 'guess' || playerId !== this.guesser) return false;
    if (action !== 'pass' && (action !== 'guess' || !text)) return false;
    this.guess = action === 'pass' ? null : text;
    this.ok = this.guess !== null && key(this.guess) === key(this.word);
    if (this.ok) {
      this.solved++;
      this.award(this.guesser, { points: 1 });
      for (const c of this.listed()) if (!c.dup) this.award(c.id, { points: 1 });
    }
    this.go('reveal');
    return true;
  }

  override onPlayerLeave(playerId: string): void {
    super.onPlayerLeave(playerId);
    if (playerId === this.guesser && ['preload', 'clue', 'guess'].includes(this.stage)) this.go('reveal');
    else this.checkClues();
  }

  getPublicView(): Pub {
    const done = this.stage === 'reveal';
    return {
      stage: this.stage,
      guesserId: this.guesser,
      submitted: this.clues.size,
      writers: this.writers().length,
      clues: done ? this.listed() : this.stage === 'guess' ? this.listed().filter((c) => !c.dup) : [],
      word: done ? this.word : null,
      guess: done ? this.guess : null,
      ok: this.ok,
      solved: this.solved
    };
  }

  getPrivateView(playerId: string): Priv {
    const writer = playerId !== this.guesser && this.ids.includes(playerId);
    return { word: writer && this.stage !== 'preload' ? this.word : null, clue: this.clues.get(playerId) ?? null };
  }
}

function view(): GameView {
  const info = h('div', { class: 'stack' });
  const input = textInput({ maxlength: 24, placeholder: 'Jedno słowo…', 'aria-label': 'Słowo' });
  const send = h('button', { class: 'primary', type: 'submit' }, 'Wyślij');
  const form = h('form', { class: 'row answer' }, input, send);
  const el = h('div', { class: 'stack' }, info, form);
  let ctx: ViewContext;
  let round = '';
  let stage = '';

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const pub = ctx.state.gamePublic as Pub;
    const text = input.value.trim();
    if (!text) return;
    ctx.action(pub.stage === 'guess' ? 'guess' : 'clue', { text });
    if (pub.stage === 'guess') input.value = '';
  });

  return {
    el,
    update(next) {
      ctx = next;
      const pub = ctx.state.gamePublic as Pub;
      const priv = ctx.priv as Priv;
      if (round !== ctx.state.roundId || stage !== pub.stage) {
        round = ctx.state.roundId;
        stage = pub.stage;
        input.value = '';
      }
      const guessing = pub.guesserId === ctx.me;
      form.hidden = !((pub.stage === 'clue' && priv.word !== null) || (pub.stage === 'guess' && guessing));
      send.textContent = pub.stage === 'guess' ? 'Zgaduję' : 'Wyślij';
      keyed(info, [ctx.state.roundId, pub, priv, ctx.isHost], () => {
        const who = h('div', { class: 'center' }, 'Zgaduje: ', chip(playerOf(ctx.state, pub.guesserId)));
        const solved = h('p', { class: 'center muted' }, `Odgadnięte hasła: ${pub.solved}`);
        const word = priv.word !== null && h('p', { class: 'big' }, priv.word);
        if (pub.stage === 'preload') return [who, h('p', { class: 'big' }, 'Losuję hasło…'), solved];
        if (pub.stage === 'clue') {
          return [
            who,
            word || h('p', { class: 'big' }, guessing ? 'Czekaj na podpowiedzi — nie zaglądaj innym!' : 'Obserwujesz tę rundę.'),
            word && h('p', { class: 'center' }, priv.clue ? `Twoja podpowiedź: ${priv.clue} (możesz zmienić)` : 'Napisz jedno słowo (nie samo hasło). Takie same podpowiedzi znikną!'),
            h('p', { class: 'center muted' }, `Podpowiedzi: ${pub.submitted}/${pub.writers}`)
          ];
        }
        const cards = h('div', { class: 'wrap middle' }, pub.clues.map((c) =>
          h('div', { class: `card center clue${c.dup ? ' dup' : ''}` }, h('strong', {}, c.text), pub.stage === 'reveal' && h('small', { class: 'muted' }, nameOf(ctx.state, c.id)))));
        if (pub.stage === 'guess') {
          return [
            who,
            word,
            h('p', { class: 'big' }, guessing ? 'Jakie to hasło?' : `${nameOf(ctx.state, pub.guesserId)} zgaduje…`),
            pub.clues.length ? cards : h('p', { class: 'center' }, 'Wszystkie podpowiedzi się powtórzyły!'),
            guessing && h('button', { type: 'button', onClick: () => ctx.action('pass') }, 'Pas')
          ];
        }
        return [
          h('p', { class: 'big' }, pub.ok ? '🎉 Zgadnięte!' : '🙈 Nie tym razem'),
          h('p', { class: 'center' }, 'Hasło: ', h('strong', {}, pub.word ?? ''), pub.guess ? ` · odpowiedź: ${pub.guess}` : ''),
          cards,
          solved
        ];
      });
    }
  };
}

export const jednoSlowo: GameDef = {
  id: 'jedno-slowo',
  name: 'Jedno słowo',
  blurb: 'Podpowiadacie po jednym słowie — powtórki znikają.',
  icon: '💡',
  theme: 'g-slowo',
  score: points,
  rules: ['Jedna osoba zgaduje, reszta widzi hasło i pisze po jednym słowie.', 'Takie same podpowiedzi są ukrywane.', 'Trafienie: punkt dla zgadującego i autorów widocznych podpowiedzi.'],
  minPlayers: 3,
  defaultRounds: 10,
  defaultCategories: [],
  load: async () => (await fetchJson<{ words: string[] }>('szyfranci/slowa.json')).words,
  create: () => new JednoSlowo(),
  view
};
