import { chip, h, keyed, textInput } from '../../ui/dom';
import { BasePlugin, fetchJson, playerOf, points, shuffle, type GameDef, type GameView } from '../common';
import { timePoints } from './popsauce';

const TIMES = { preload: 2000, playing: 15_000, reveal: 7000, write: 60_000, guess: 30_000 };
/** Punkty autora za każdą zmyloną osobę. */
const FOOLED = 5;
const MAX_TEXT = 140;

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
  stage: 'preload' | 'write' | 'playing' | 'reveal' | 'scoreboard';
  /** Autor zdania w trybie „piszecie sami”, inaczej `null`. */
  author: string | null;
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
  private order: string[] = [];
  private author: string | null = null;
  private writing = false;
  private picks = new Map<string, { pick: boolean; value: number }>();

  protected setup(pool: unknown): void {
    this.all = pool as Statement[];
    this.deck = shuffle(this.all);
    this.order = shuffle(this.ids);
    this.startRound(1);
  }

  private get own(): boolean {
    return this.settings.pfOwn;
  }

  private startRound(round: number): void {
    this.order.push(...this.admit());
    const cycles = [1, 2, 3].includes(this.rounds) ? this.rounds : 1;
    const total = this.own ? this.order.length * cycles : this.rounds;
    if (round > total) return this.setPhase('scoreboard');
    this.roundNo = round;
    this.picks.clear();
    if (this.own) {
      this.author = this.order[(round - 1) % this.order.length];
      // Nieobecny autor traci swoją kolej.
      if (this.away.has(this.author)) return this.startRound(round + 1);
      this.writing = true;
      return this.setPhase('playing', TIMES.write);
    }
    if (!this.deck.length) this.deck = shuffle(this.all);
    this.item = this.deck.pop()!;
    this.setPhase('preload', TIMES.preload);
  }

  onTimerEnd(): void {
    if (this.writing) this.startRound(this.roundNo + 1);
    else if (this.phase === 'preload') this.setPhase('playing', TIMES.playing);
    else if (this.phase === 'playing') this.reveal();
    else if (this.phase === 'reveal') this.startRound(this.roundNo + 1);
  }

  onPlayerAction(playerId: string, action: string, payload: unknown): boolean {
    const p = (payload ?? {}) as { pick?: unknown; text?: unknown; truth?: unknown };
    if (action === 'write') {
      const text = String(p.text ?? '').trim().slice(0, MAX_TEXT);
      if (!this.writing || playerId !== this.author || text.length < 3 || typeof p.truth !== 'boolean') return false;
      this.item = { s: text, t: p.truth, e: '', w: '' };
      this.writing = false;
      this.setPhase('playing', TIMES.guess);
      return true;
    }
    const pick = p.pick;
    // Jedna odpowiedź na rundę.
    if (this.phase !== 'playing' || this.writing || action !== 'pick' || typeof pick !== 'boolean' || !this.ids.includes(playerId) || playerId === this.author || this.picks.has(playerId)) return false;
    this.picks.set(playerId, { pick, value: pick === this.item.t ? timePoints(this.getRemainingMs(), this.own ? TIMES.guess : TIMES.playing) : 0 });
    this.checkDone();
    return true;
  }

  private checkDone(): void {
    if (this.phase === 'playing' && !this.writing && this.present().every((id) => id === this.author || this.picks.has(id))) this.reveal();
  }

  private reveal(): void {
    for (const [id, p] of this.picks) if (p.value) this.award(id, { points: p.value });
    const fooled = [...this.picks.values()].filter((p) => p.pick !== this.item.t).length;
    if (this.author && fooled) this.award(this.author, { points: fooled * FOOLED });
    this.setPhase('reveal', TIMES.reveal);
  }

  override onPlayerLeave(playerId: string): void {
    super.onPlayerLeave(playerId);
    if (this.writing && playerId === this.author) return this.startRound(this.roundNo + 1);
    this.checkDone();
  }

  getPublicView(): Pub {
    const show = this.phase === 'reveal';
    return {
      stage: this.writing ? 'write' : (this.phase as Pub['stage']),
      author: this.author,
      text: (this.phase === 'playing' && !this.writing) || show ? this.item.s : null,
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
  // Pole poza przerysowaniem, żeby nie gubić wpisanego tekstu.
  const input = textInput({ maxlength: MAX_TEXT, placeholder: 'np. Widziałem żyrafę na rowerze', 'aria-label': 'Twoje zdanie' });
  let round = '';
  return {
    el,
    update(ctx) {
      const pub = ctx.state.gamePublic as Pub;
      const priv = ctx.priv as Priv;
      if (round !== ctx.state.roundId + pub.author) {
        round = ctx.state.roundId + pub.author;
        input.value = '';
      }
      keyed(el, [pub, priv, ctx.state.players.map((p) => p.nick)], () => {
        if (pub.stage === 'preload') return [h('p', { class: 'big' }, 'Następne zdanie…')];
        const writer = pub.author ? playerOf(ctx.state, pub.author) : undefined;
        const mine = pub.author === ctx.me;
        if (pub.stage === 'write') {
          if (!mine) return [h('p', { class: 'big center' }, chip(writer), ' pisze zdanie…'), h('p', { class: 'center muted' }, 'Zaraz zgadniecie, czy to prawda.')];
          const send = (truth: boolean) => {
            if (input.value.trim().length < 3) return input.focus();
            ctx.action('write', { text: input.value, truth });
          };
          return [
            h('p', { class: 'big center' }, 'Twoja kolej: napisz zdanie'),
            h('p', { class: 'center muted' }, 'Coś o sobie, o świecie albo kompletną bzdurę. Potem zaznacz, czy to prawda.'),
            input,
            h('div', { class: 'tf-row' }, h('button', { type: 'button', class: 'tf yes', onClick: () => send(true) }, 'To prawda'),
              h('button', { type: 'button', class: 'tf no', onClick: () => send(false) }, 'To fałsz'))
          ];
        }
        const r = pub.result;
        const button = (value: boolean) =>
          h('button', { type: 'button', class: `tf ${value ? 'yes' : 'no'}${priv.pick === value ? ' selected' : ''}`, disabled: !!r || mine || priv.pick !== null, onClick: () => ctx.action('pick', { pick: value }) }, NAMES[Number(value)]);
        return [
          h('figure', { class: 'card quote' }, h('blockquote', {}, pub.text ?? '')),
          writer ? h('p', { class: 'center' }, 'Napisał(a): ', chip(writer), mine && !r ? ' — czekaj, aż reszta odpowie.' : '') : null,
          h('div', { class: 'tf-row' }, button(true), button(false)),
          !r && h('p', { class: 'center muted' }, `Odpowiedzieli: ${pub.answered.length}`),
          r && h('div', { class: 'card stack center' },
            h('p', { class: 'big' }, `To ${r.truth ? 'prawda' : 'fałsz'}`),
            r.why ? h('p', {}, r.why) : null,
            r.article ? h('a', { class: 'source', href: `https://pl.wikipedia.org/wiki/${encodeURIComponent(r.article.replaceAll(' ', '_'))}`, target: '_blank', rel: 'noopener noreferrer' }, 'Sprawdź w Wikipedii') : null),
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
  blurb: 'Jedno pisze zdanie, reszta zgaduje: prawda czy blef?',
  icon: '⚖️',
  theme: 'g-pf',
  score: points,
  rules: ['Piszecie sami: autor ma minutę na zdanie i zaznacza, czy jest prawdziwe. Reszta ma 30 sekund na odpowiedź.', 'Dobra odpowiedź to 15–6 punktów, zależnie od tempa. Autor dostaje 5 za każdą zmyloną osobę.', 'Gotowe zdania: 15 sekund na odpowiedź, a po rundzie wyjaśnienie i link do źródła.'],
  minPlayers: 1,
  defaultRounds: 1,
  defaultCategories: [],
  load: async () => (await fetchJson<{ items: Statement[] }>('prawda-falsz.json')).items,
  canStart: (ids, s) => (s.pfOwn && ids.length < 2 ? 'Do pisania zdań potrzeba co najmniej 2 graczy.' : null),
  create: () => new PrawdaFalsz(),
  view
};
