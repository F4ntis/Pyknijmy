import { vibrate } from '../../core/profile';
import { levenshtein, normalizePL } from '../../core/normalize';
import { chip, h, keyed, textInput } from '../../ui/dom';
import { BasePlugin, loadWords, playerOf, shuffle, type GameDef, type GameView, type ViewContext, type Word } from '../common';
import { loadCards, picture, type Card } from './ktoTo';

const TURN_MS = 180_000;
/** W trybie online pisanie trwa dłużej niż mówienie. */
const ONLINE_TURN_MS = 240_000;
const REPLIES = ['Tak', 'Nie', 'Nie wiem', 'Blisko'];

/** Hasło na czole: tekst z kategorią albo obrazek z podpisem. */
export interface Head extends Word {
  img?: string;
  emoji?: string;
}

interface Pub {
  stage: 'preload' | 'playing' | 'reveal' | 'scoreboard';
  n: number;
  online: boolean;
  seats: { id: string; solved: boolean; yes: number; skip: number }[];
  needed: number;
  asks: Ask[];
  /** Wszystkie hasła — dopiero po rundzie. */
  revealed: Record<string, Head>;
}
interface Ask {
  i: number;
  by: string;
  text: string;
  /** Liczba odpowiedzi: Tak / Nie / Nie wiem / Blisko. */
  tally: number[];
}
interface Priv {
  /** Cudze hasła; własne dopiero po odgadnięciu. */
  heads: Record<string, Head>;
}

class Czolko extends BasePlugin<Pub, Priv> {
  id = 'czolko' as const;
  private all: Head[] = [];
  private deck: Head[] = [];
  private heads = new Map<string, Head>();
  private solved = new Set<string>();
  private votes = { correct: new Map<string, Set<string>>(), skip: new Map<string, Set<string>>() };
  private asks: { by: string; text: string; replies: Map<string, number> }[] = [];
  private nextAskAt = new Map<string, number>();
  /** Rośnie przy każdej rundzie, żeby spóźnione kliknięcia nie trafiały w nową. */
  private n = 0;

  protected setup(pool: unknown): void {
    this.all = pool as Head[];
    this.startRound(1);
  }

  private startRound(round: number): void {
    this.admit();
    if (round > this.rounds || this.present().length < 2) return this.setPhase('scoreboard');
    this.roundNo = round;
    this.n++;
    this.heads.clear();
    this.solved.clear();
    this.votes.correct.clear();
    this.votes.skip.clear();
    this.asks = [];
    for (const id of this.ids) this.deal(id);
    this.setPhase('preload', 3000);
  }

  private deal(id: string): void {
    if (!this.deck.length) this.deck = shuffle(this.all);
    this.heads.set(id, this.deck.pop()!);
    this.votes.correct.delete(id);
    this.votes.skip.delete(id);
  }

  private needed(target: string): number {
    return Math.floor(this.present().filter((id) => id !== target).length / 2) + 1;
  }

  private correct(id: string): void {
    this.solved.add(id);
    this.award(id, { guessed: 1 });
    this.checkDone();
  }

  private checkDone(): void {
    if (this.phase === 'playing' && this.present().every((id) => this.solved.has(id) || !this.heads.has(id))) this.setPhase('reveal', 10_000);
  }

  /** Strzał: po normalizacji, z tolerancją jednej literówki. */
  private matches(text: string, answer: string): boolean {
    const g = normalizePL(text.replace(/[?!.]+$/, '').replace(/^(czy (to )?(jestem )?)/i, ''), true);
    const word = normalizePL(answer, true);
    return g === word || (word.length >= 5 && levenshtein(g, word) <= 1);
  }

  private online(playerId: string, action: string, data: { text?: unknown; i?: unknown; v?: unknown }): boolean {
    if (action === 'ask') {
      const text = String(data.text ?? '').replace(/\s+/g, ' ').trim().slice(0, 60);
      const head = this.heads.get(playerId);
      if (!head || this.solved.has(playerId) || !text || performance.now() < (this.nextAskAt.get(playerId) ?? 0)) return false;
      this.nextAskAt.set(playerId, performance.now() + 700);
      if (this.matches(text, head.word)) this.correct(playerId);
      else {
        this.asks.push({ by: playerId, text, replies: new Map() });
        if (this.asks.length > 60) this.asks.shift();
      }
      return true;
    }
    const ask = this.asks[Number(data.i)];
    const v = Number(data.v);
    if (!ask || ask.by === playerId || !Number.isInteger(v) || v < 0 || v >= REPLIES.length) return false;
    ask.replies.set(playerId, v);
    return true;
  }

  onPlayerAction(playerId: string, action: string, payload: unknown): boolean {
    const data = (payload ?? {}) as { n?: unknown; id?: unknown; text?: unknown; i?: unknown; v?: unknown };
    if (this.phase !== 'playing' || data.n !== this.n || !this.ids.includes(playerId)) return false;
    if (this.settings.czolkoMode === 'online' && (action === 'ask' || action === 'reply')) return this.online(playerId, action, data);
    if (action !== 'correct' && action !== 'skip') return false;
    // O cudzym haśle decyduje Host albo większość pozostałych.
    const target = String(data.id);
    if (target === playerId || !this.heads.has(target) || this.solved.has(target)) return false;
    if (playerId !== this.hostId) {
      const set = this.votes[action].get(target) ?? new Set<string>();
      set.add(playerId);
      this.votes[action].set(target, set);
      this.votes[action === 'correct' ? 'skip' : 'correct'].get(target)?.delete(playerId);
      if (set.size < this.needed(target)) return true;
    }
    if (action === 'correct') this.correct(target);
    else this.deal(target);
    return true;
  }

  onTimerEnd(): void {
    if (this.phase === 'preload') this.setPhase('playing', this.settings.czolkoMode === 'online' ? ONLINE_TURN_MS : TURN_MS);
    else if (this.phase === 'playing') this.setPhase('reveal', 10_000);
    else if (this.phase === 'reveal') this.startRound(this.roundNo + 1);
  }

  override onPlayerLeave(playerId: string): void {
    super.onPlayerLeave(playerId);
    this.checkDone();
  }

  getPublicView(): Pub {
    return {
      stage: this.phase as Pub['stage'],
      n: this.n,
      online: this.settings.czolkoMode === 'online',
      seats: [...this.heads.keys()].map((id) => ({ id, solved: this.solved.has(id), yes: this.votes.correct.get(id)?.size ?? 0, skip: this.votes.skip.get(id)?.size ?? 0 })),
      needed: Math.floor((this.present().length - 1) / 2) + 1,
      asks: this.asks.map((a, i) => ({ i, by: a.by, text: a.text, tally: REPLIES.map((_, v) => [...a.replies.values()].filter((x) => x === v).length) })),
      revealed: this.phase === 'reveal' ? Object.fromEntries(this.heads) : {}
    };
  }

  getPrivateView(playerId: string): Priv {
    if (this.phase !== 'playing') return { heads: {} };
    return { heads: Object.fromEntries([...this.heads].filter(([id]) => id !== playerId || this.solved.has(id))) };
  }
}

export { Czolko };

function view(): GameView {
  const body = h('div', { class: 'stack' });
  // Notatnik zostaje tylko na tym urządzeniu i przetrwa odświeżenia ekranu.
  const notes = h('textarea', { rows: 4, 'aria-label': 'Notatnik' });
  const notebook = h('div', { class: 'card stack' },
    h('div', { class: 'row between' }, h('strong', {}, '📝 Notatnik'),
      h('button', { class: 'small', type: 'button', onClick: () => (notes.value = '') }, 'Wyczyść')),
    notes);
  // Pole pytania żyje poza `body`, żeby nie tracić tekstu przy odświeżeniach.
  const ask = textInput({ maxlength: 60, placeholder: 'Zadaj pytanie lub strzelaj…', 'aria-label': 'Pytanie' });
  const askForm = h('form', { class: 'row answer' }, ask, h('button', { class: 'primary', type: 'submit' }, 'Wyślij'));
  const el = h('div', { class: 'stack' }, body, askForm, notebook);
  let ctx: ViewContext;
  askForm.addEventListener('submit', (e) => {
    e.preventDefault();
    if (!ask.value.trim()) return;
    ctx.action('ask', { n: (ctx.state.gamePublic as Pub).n, text: ask.value });
    ask.value = '';
  });
  let notesRound = '';
  return {
    el,
    update(next) {
      ctx = next;
      const pub = ctx.state.gamePublic as Pub;
      const priv = ctx.priv as Priv;
      const me = pub.seats.find((s) => s.id === ctx.me);
      if (notesRound !== ctx.state.roundId) {
        notesRound = ctx.state.roundId;
        notes.value = '';
        ask.value = '';
        vibrate();
      }
      const guessing = pub.stage === 'playing' && !!me && !me.solved;
      askForm.hidden = !(pub.online && guessing);
      notebook.hidden = !guessing;
      keyed(body, [pub, priv, ctx.isHost, ctx.state.players.map((p) => p.nick)], () => {
        const nick = (id: string) => playerOf(ctx.state, id)?.nick ?? '?';
        const face = (head: Head) => [head.img || head.emoji ? picture({ name: head.word, img: head.img, emoji: head.emoji }) : null,
          h('div', { class: 'word' }, head.word), h('div', { class: 'muted' }, head.category)];
        if (pub.stage === 'preload') return [h('p', { class: 'big' }, 'Każdy dostaje hasło na czoło…'), h('p', { class: 'center muted' }, 'Widzisz hasła wszystkich — oprócz swojego.')];
        const seats = pub.seats.map((seat) => {
          const mine = seat.id === ctx.me;
          const head = pub.stage === 'reveal' ? pub.revealed[seat.id] : priv.heads[seat.id];
          const vote = (action: 'correct' | 'skip') => () => ctx.action(action, { n: pub.n, id: seat.id });
          return h('div', { class: `card stack center seat${mine ? ' guesser' : ''}${seat.solved ? ' solved' : ''}` },
            chip(playerOf(ctx.state, seat.id), seat.solved ? '✔' : null),
            head ? face(head) : h('div', { class: 'word' }, '❓'),
            pub.stage === 'playing' && !mine && !seat.solved && ctx.state.players.some((p) => p.id === ctx.me) && h('div', { class: 'row middle' },
              h('button', { type: 'button', class: 'small primary', onClick: vote('correct') }, ctx.isHost ? 'Zgadł' : `Zgadł ${seat.yes}/${pub.needed}`),
              h('button', { type: 'button', class: 'small', onClick: vote('skip') }, ctx.isHost ? 'Zmień' : `Zmień ${seat.skip}/${pub.needed}`)));
        });
        return [
          h('p', { class: 'center' }, pub.stage === 'reveal' ? 'Koniec rundy' : me?.solved ? 'Masz to! Pomagaj reszcie.' : pub.online ? 'Pytaj i strzelaj w polu poniżej.' : 'Zadawaj pytania na głos i zgaduj, kim jesteś.'),
          h('div', { class: 'seats' }, seats),
          pub.online && pub.stage === 'playing' && h('div', { class: 'stack' }, [...pub.asks].reverse().slice(0, 12).map((a) =>
            h('div', { class: 'card stack ask' },
              h('strong', {}, `${nick(a.by)}: ${a.text}`),
              a.by === ctx.me
                ? h('div', { class: 'muted' }, REPLIES.map((r, v) => (a.tally[v] ? `${r}: ${a.tally[v]}` : '')).filter(Boolean).join(', ') || 'Czekam na odpowiedzi…')
                : h('div', { class: 'replies' }, REPLIES.map((r, v) =>
                    h('button', { type: 'button', class: 'small', onClick: () => ctx.action('reply', { n: pub.n, i: a.i, v }) }, a.tally[v] ? `${r} ${a.tally[v]}` : r))))))
        ];
      });
    }
  };
}

export const czolko: GameDef = {
  id: 'czolko',
  name: 'Czółko',
  blurb: 'Każdy ma hasło na czole i widzi wszystkie oprócz swojego.',
  score: { value: (s) => s.guessed ?? 0, format: (s) => `${s.guessed ?? 0} zgadnięte` },
  icon: '🙈',
  theme: 'g-czolko',
  rules: ['Każdy dostaje hasło i widzi hasła innych, a swojego nie.', 'Zadawaj pytania na tak/nie i zgadnij, kim jesteś.', 'Trafienie zatwierdza Host albo większość; „Zmień” daje graczowi nowe hasło.', 'Na żywo runda trwa 3 minuty, online 4. Za każde odgadnięte hasło jest punkt.'],
  minPlayers: 2,
  defaultRounds: 3,
  defaultCategories: ['polskie_filmy_i_seriale', 'polska_popkultura_i_memy', 'polskie_jedzenie', 'gry_komputerowe', 'filmy_i_seriale_swiat', 'zwierzeta', 'postacie_z_gier', 'postacie_z_filmow', 'memy_i_powiedzonka'],
  load: async (s): Promise<Head[]> => {
    if (!s.czolkoImages) return loadWords(s.selectedCategories);
    const cards: Card[] = await loadCards(s.ktoSet, 200);
    return cards.map((c) => ({ word: c.name, category: 'Obrazki', img: c.img, emoji: c.emoji }));
  },
  create: () => new Czolko(),
  view
};
