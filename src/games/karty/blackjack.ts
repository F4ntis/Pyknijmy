import { chip, h, keyed } from '../../ui/dom';
import { BasePlugin, playerOf, shuffle, type GameDef, type GameView } from '../common';
import { card } from './poker';

const TIMES = { bet: 20_000, act: 30_000, reveal: 8000 };
export const BETS = [10, 50, 100, 250];
const START = 1000;

/** Karta 0–51: ranga = c % 13 (0 = „2”, 12 = as). */
export function handValue(cards: number[]): number {
  let total = 0;
  let aces = 0;
  for (const c of cards) {
    const r = c % 13;
    total += r === 12 ? 11 : Math.min(10, r + 2);
    if (r === 12) aces++;
  }
  while (total > 21 && aces--) total -= 10;
  return total;
}
const natural = (cards: number[]) => cards.length === 2 && handValue(cards) === 21;

/** Ile żetonów wraca do gracza (stawka już pobrana). */
export function payout(hand: number[], dealer: number[], bet: number): number {
  const p = handValue(hand);
  const d = handValue(dealer);
  if (p > 21) return 0;
  if (natural(hand)) return natural(dealer) ? bet : bet + Math.floor(bet * 1.5);
  if (natural(dealer)) return 0;
  if (d > 21 || p > d) return bet * 2;
  return p === d ? bet : 0;
}

interface Hand {
  bet: number;
  cards: number[];
  done: boolean;
  won: number;
}
interface Pub {
  stage: 'preload' | 'playing' | 'reveal' | 'scoreboard';
  step: 'bet' | 'act' | 'end';
  dealer: (number | null)[];
  seats: { id: string; chips: number; bet: number; cards: number[]; done: boolean; won: number }[];
}
interface Priv {
  canDouble: boolean;
}

export class Blackjack extends BasePlugin<Pub, Priv> {
  id = 'blackjack' as const;
  private chips = new Map<string, number>();
  private reported = new Map<string, number>();
  private hands = new Map<string, Hand>();
  private dealer: number[] = [];
  private deck: number[] = [];
  private step: Pub['step'] = 'bet';

  protected setup(): void {
    for (const id of this.ids) this.chips.set(id, START);
    this.report();
    this.startRound(1);
  }

  private report(): void {
    for (const [id, v] of this.chips) {
      const diff = v - (this.reported.get(id) ?? 0);
      if (diff) this.award(id, { chips: diff });
      this.reported.set(id, v);
    }
  }

  private startRound(round: number): void {
    if (round > this.rounds) return this.setPhase('scoreboard');
    for (const id of this.admit()) this.chips.set(id, START);
    // Spłukany dostaje 100 na dalszą grę.
    for (const id of this.ids) if (this.chips.get(id)! < BETS[0]) this.chips.set(id, 100);
    this.report();
    this.roundNo = round;
    this.hands.clear();
    this.dealer = [];
    this.step = 'bet';
    this.setPhase('playing', TIMES.bet);
  }

  private draw(): number {
    // Sześć talii, tasowane po zużyciu.
    if (!this.deck.length) this.deck = shuffle(Array.from({ length: 312 }, (_, i) => i % 52));
    return this.deck.pop()!;
  }

  private place(id: string, bet: number): void {
    this.chips.set(id, this.chips.get(id)! - bet);
    this.hands.set(id, { bet, cards: [], done: false, won: 0 });
  }

  private deal(): void {
    for (const id of this.present()) if (!this.hands.has(id)) this.place(id, BETS[0]);
    this.report();
    if (!this.hands.size) return this.setPhase('scoreboard');
    for (const hand of this.hands.values()) {
      hand.cards = [this.draw(), this.draw()];
      hand.done = natural(hand.cards);
    }
    this.dealer = [this.draw(), this.draw()];
    this.step = 'act';
    this.setPhase('playing', TIMES.act);
    this.checkDone();
  }

  private checkDone(): void {
    if (this.phase !== 'playing') return;
    if (this.step === 'bet') {
      if (this.present().every((id) => this.hands.has(id))) this.deal();
    } else if ([...this.hands].every(([id, hand]) => hand.done || this.away.has(id))) this.settle();
  }

  private settle(): void {
    // Krupier dobiera do 17, o ile ktoś nie spalił.
    if ([...this.hands.values()].some((x) => handValue(x.cards) <= 21)) while (handValue(this.dealer) < 17) this.dealer.push(this.draw());
    for (const [id, hand] of this.hands) {
      const back = payout(hand.cards, this.dealer, hand.bet);
      hand.won = back - hand.bet;
      this.chips.set(id, this.chips.get(id)! + back);
    }
    this.report();
    this.step = 'end';
    this.setPhase('reveal', TIMES.reveal);
  }

  onTimerEnd(): void {
    if (this.phase === 'reveal') this.startRound(this.roundNo + 1);
    else if (this.step === 'bet') this.deal();
    else this.settle();
  }

  onPlayerAction(playerId: string, action: string, payload: unknown): boolean {
    if (this.phase !== 'playing' || !this.ids.includes(playerId)) return false;
    const hand = this.hands.get(playerId);
    if (this.step === 'bet') {
      const bet = Number((payload as { bet?: unknown } | null)?.bet);
      if (action !== 'bet' || hand || !BETS.includes(bet) || bet > this.chips.get(playerId)!) return false;
      this.place(playerId, bet);
      this.report();
    } else {
      if (!hand || hand.done) return false;
      if (action === 'hit') {
        hand.cards.push(this.draw());
        hand.done = handValue(hand.cards) >= 21;
      } else if (action === 'stand') hand.done = true;
      else if (action === 'double' && this.canDouble(playerId)) {
        this.chips.set(playerId, this.chips.get(playerId)! - hand.bet);
        hand.bet *= 2;
        hand.cards.push(this.draw());
        hand.done = true;
        this.report();
      } else return false;
    }
    this.checkDone();
    return true;
  }

  private canDouble(id: string): boolean {
    const hand = this.hands.get(id);
    return this.step === 'act' && !!hand && !hand.done && hand.cards.length === 2 && this.chips.get(id)! >= hand.bet;
  }

  override onPlayerLeave(playerId: string): void {
    super.onPlayerLeave(playerId);
    this.checkDone();
  }

  getPublicView(): Pub {
    return {
      stage: this.phase as Pub['stage'],
      step: this.step,
      // Druga karta krupiera jest zakryta aż do rozliczenia.
      dealer: this.step === 'end' ? this.dealer : this.dealer.length ? [this.dealer[0], null] : [],
      seats: this.ids.map((id) => {
        const x = this.hands.get(id);
        return { id, chips: this.chips.get(id)!, bet: x?.bet ?? 0, cards: x?.cards ?? [], done: x?.done ?? false, won: x?.won ?? 0 };
      })
    };
  }

  getPrivateView(playerId: string): Priv {
    return { canDouble: this.canDouble(playerId) };
  }
}

function view(): GameView {
  const el = h('div', { class: 'stack' });
  return {
    el,
    update(ctx) {
      const pub = ctx.state.gamePublic as Pub;
      const priv = ctx.priv as Priv;
      keyed(el, [pub, priv, ctx.state.players.map((p) => p.nick)], () => {
        const mine = pub.seats.find((s) => s.id === ctx.me);
        const known = pub.dealer.filter((c): c is number => c !== null);
        return [
          h('div', { class: 'card stack center' }, h('strong', {}, `Krupier${known.length ? `: ${handValue(known)}` : ''}`),
            h('div', { class: 'phand middle' }, pub.dealer.length ? pub.dealer.map(card) : [card(null), card(null)])),
          h('ul', { class: 'list' }, pub.seats.map((s) => h('li', { class: 'card stack center' },
            h('div', {}, chip(playerOf(ctx.state, s.id)), ` ${s.chips} żetonów`, s.bet ? ` · stawka ${s.bet}` : ''),
            s.cards.length ? h('div', { class: 'phand middle' }, s.cards.map(card), h('strong', {}, String(handValue(s.cards)))) : null,
            pub.step === 'end' && s.bet ? h('strong', {}, s.won > 0 ? `+${s.won}` : s.won < 0 ? String(s.won) : 'remis') : null))),
          mine && pub.step === 'bet' && !mine.bet && h('div', { class: 'stack' }, h('p', { class: 'center' }, 'Postaw żetony'),
            h('div', { class: 'wrap middle' }, BETS.map((b) => h('button', { type: 'button', class: 'primary', disabled: b > mine.chips, onClick: () => ctx.action('bet', { bet: b }) }, String(b))))),
          mine && pub.step === 'act' && mine.cards.length > 0 && !mine.done && h('div', { class: 'row' },
            h('button', { type: 'button', class: 'primary', onClick: () => ctx.action('hit') }, 'Dobieram'),
            h('button', { type: 'button', onClick: () => ctx.action('stand') }, 'Pas'),
            priv.canDouble && h('button', { type: 'button', onClick: () => ctx.action('double') }, 'Podwajam'))
        ];
      });
    }
  };
}

export const blackjack: GameDef = {
  id: 'blackjack',
  name: 'Blackjack',
  blurb: 'Oczko przeciw krupierowi na żetony do zabawy.',
  icon: '♠️',
  theme: 'g-bj',
  score: { value: (s) => s.chips ?? 0, format: (s) => (s.chips ?? 0).toLocaleString('pl-PL') },
  rules: ['Zbierz bliżej 21 niż krupier, ale nie więcej.', 'Figury to 10, as to 1 albo 11. Blackjack płaci 3:2.', 'Krupier dobiera do 17. Możesz podwoić stawkę na dwóch pierwszych kartach.', 'Żetony są tylko do zabawy.'],
  minPlayers: 1,
  defaultRounds: 10,
  defaultCategories: [],
  load: async () => null,
  create: () => new Blackjack(),
  view
};
