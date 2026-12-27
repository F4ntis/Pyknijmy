import { chip, h, keyed } from '../ui/dom';
import { BasePlugin, fetchJson, playerOf, points, shuffle, type GameDef, type GameView } from './common';
import { timePoints } from './popsauce';

const TIMES = { preload: 2000, playing: 15_000, reveal: 7000 };

export interface Statement {
  /** Zdanie do oceny. */
  s: string;
  /** Czy jest prawdziwe. */
  t: boolean;
  /** Wyjaśnienie pokazywane po odpowiedzi. */
  e: string;
  /** Artykuł polskiej Wikipedii, gdzie można to sprawdzić. */
  w: string;
}

interface Pub {
  stage: 'preload' | 'playing' | 'reveal' | 'scoreboard';
  text: string | null;
  answered: string[];
  result: { truth: boolean; why: string; article: string; picks: [string, boolean, number][] } | null;
}
interface Priv {
  pick: boolean | null;
}

export class PrawdaFalsz extends BasePlugin<Pub, Priv> {
  id = 'prawda-falsz' as const;
  private all: Statement[] = [];
  private deck: Statement[] = [];
  private item!: Statement;
  private picks = new Map<string, { pick: boolean; value: number }>();

  protected setup(pool: unknown): void {
    this.all = pool as Statement[];
    this.deck = shuffle(this.all);
    this.startRound(1);
  }

  private startRound(round: number): void {
    if (round > this.rounds) return this.setPhase('scoreboard');
    this.admit();
    this.roundNo = round;
    if (!this.deck.length) this.deck = shuffle(this.all);
    this.item = this.deck.pop()!;
    this.picks.clear();
    this.setPhase('preload', TIMES.preload);
  }

  onTimerEnd(): void {
    if (this.phase === 'preload') this.setPhase('playing', TIMES.playing);
    else if (this.phase === 'playing') this.reveal();
    else if (this.phase === 'reveal') this.startRound(this.roundNo + 1);
  }

  onPlayerAction(playerId: string, action: string, payload: unknown): boolean {
    const pick = (payload as { pick?: unknown } | null)?.pick;
    // Jedna odpowiedź na rundę.
    if (this.phase !== 'playing' || action !== 'pick' || typeof pick !== 'boolean' || !this.ids.includes(playerId) || this.picks.has(playerId)) return false;
    this.picks.set(playerId, { pick, value: pick === this.item.t ? timePoints(this.getRemainingMs(), TIMES.playing) : 0 });
    this.checkDone();
    return true;
  }

  private checkDone(): void {
    if (this.phase === 'playing' && this.present().every((id) => this.picks.has(id))) this.reveal();
  }

  private reveal(): void {
    for (const [id, p] of this.picks) if (p.value) this.award(id, { points: p.value });
    this.setPhase('reveal', TIMES.reveal);
  }

  override onPlayerLeave(playerId: string): void {
    super.onPlayerLeave(playerId);
    this.checkDone();
  }

  getPublicView(): Pub {
    const show = this.phase === 'reveal';
    return {
      stage: this.phase as Pub['stage'],
      text: this.phase === 'playing' || show ? this.item.s : null,
      answered: [...this.picks.keys()],
      result: show ? { truth: this.item.t, why: this.item.e, article: this.item.w, picks: [...this.picks].map(([id, p]) => [id, p.pick, p.value]) } : null
    };
  }

  getPrivateView(playerId: string): Priv {
    return { pick: this.picks.get(playerId)?.pick ?? null };
  }
}

const NAMES = ['❌ Fałsz', '✔ Prawda'];

function view(): GameView {
  const el = h('div', { class: 'stack' });
  return {
    el,
    update(ctx) {
      const pub = ctx.state.gamePublic as Pub;
      const priv = ctx.priv as Priv;
      keyed(el, [pub, priv, ctx.state.players.map((p) => p.nick)], () => {
        if (pub.stage === 'preload') return [h('p', { class: 'big' }, 'Następne zdanie…')];
        const r = pub.result;
        const button = (value: boolean) =>
          h('button', { type: 'button', class: `tf ${value ? 'yes' : 'no'}${priv.pick === value ? ' selected' : ''}`, disabled: !!r || priv.pick !== null, onClick: () => ctx.action('pick', { pick: value }) }, NAMES[Number(value)]);
        return [
          h('figure', { class: 'card quote' }, h('blockquote', {}, pub.text ?? '')),
          h('div', { class: 'tf-row' }, button(true), button(false)),
          !r && h('p', { class: 'center muted' }, `Odpowiedzieli: ${pub.answered.length}`),
          r && h('div', { class: 'card stack center' },
            h('p', { class: 'big' }, `To ${r.truth ? 'prawda' : 'fałsz'}`),
            h('p', {}, r.why),
            h('a', { class: 'source', href: `https://pl.wikipedia.org/wiki/${encodeURIComponent(r.article.replaceAll(' ', '_'))}`, target: '_blank', rel: 'noopener noreferrer' }, 'Sprawdź w Wikipedii')),
          r && h('ul', { class: 'list' }, r.picks.map(([id, pick, value]) =>
            h('li', {}, chip(playerOf(ctx.state, id)), ` ${NAMES[Number(pick)]} +${value}`)))
        ];
      });
    }
  };
}

export const prawdaFalsz: GameDef = {
  id: 'prawda-falsz',
  name: 'Prawda czy fałsz',
  blurb: 'Jedno zdanie, dwa przyciski i kto szybszy.',
  icon: '⚖️',
  theme: 'g-pf',
  score: points,
  rules: ['Przeczytaj zdanie i wybierz: prawda czy fałsz. Masz 15 sekund.', 'Im szybciej dobrze odpowiesz, tym więcej punktów (15–6). Zła odpowiedź to 0.', 'Po rundzie zobaczysz wyjaśnienie i link do źródła.'],
  minPlayers: 1,
  defaultRounds: 10,
  defaultCategories: [],
  load: async () => (await fetchJson<{ items: Statement[] }>('prawda-falsz.json')).items,
  create: () => new PrawdaFalsz(),
  view
};
