// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { canMove, Chinczyk, hops } from '../src/games/plansze/chinczyk';
import { deck, Zrzutka } from '../src/games/karty/zrzutka';
import { judge, Literki } from '../src/games/slowne/literki';
import { Fortuna, FORTUNA_THEMES, squareName, walk } from '../src/games/plansze/fortuna';
import { Kopanka } from '../src/games/plansze/kopanka';
import { botInput, mover, movePlayer, step } from '../src/games/plansze/kopankaEngine';
import type { PlayerPublic, RoomSettings } from '../src/core/contracts';
import { defaultSettings } from '../src/core/roomState';
import { PrawdaFalsz } from '../src/games/wiedza/prawdaFalsz';
import { Blackjack, handValue, payout } from '../src/games/karty/blackjack';

const ids = (n: number) => Array.from({ length: n }, (_, i) => `p${i}`);
const players = (n: number) => ids(n).map((id, i) => ({ id, isHost: i === 0 }) as PlayerPublic);
const settings = (patch: Partial<RoomSettings> = {}): RoomSettings => ({ ...defaultSettings(), roundsCount: 1, ...patch });

describe('Blackjack', () => {
  it('liczy asy i wypłaca', () => {
    expect(handValue([12, 12, 7])).toBe(21); // A, A, 9
    expect(payout([12, 11], [8, 9], 100)).toBe(250); // blackjack vs 19
    expect(payout([8, 9], [8, 9], 100)).toBe(100);
    expect(payout([8, 9, 5], [8, 9], 100)).toBe(0);
  });
  it('cała runda: stawki, decyzje, rozliczenie bez zakrytej karty w trakcie', () => {
    const g = new Blackjack();
    g.init(players(2), settings(), null);
    for (const id of ids(2)) expect(g.onPlayerAction(id, 'bet', { bet: 100 })).toBe(true);
    if (g.getPublicView().step === 'act') {
      expect(g.getPublicView().dealer[1]).toBeNull();
      for (const id of ids(2)) g.onPlayerAction(id, 'stand', null);
    }
    expect(g.getPublicView().step).toBe('end');
    for (const s of g.getPublicView().seats) expect(s.chips).toBe(1000 + s.won);
    g.onTimerEnd();
    expect(g.getPhase()).toBe('scoreboard');
  });
});

describe('Chińczyk', () => {
  it('wyjście po szóstce, zbicie i blokada własnego pola', () => {
    expect(canMove([-1, -1, -1, -1], 0, 5)).toBeNull();
    expect(canMove([0, -1, -1, -1], 1, 6)).toBeNull();
    expect(canMove([41, -1, -1, -1], 0, 3)).toBeNull();
    const dice = [6, 3, 6, 3];
    const g = new Chinczyk(() => dice.shift() ?? 1);
    g.init(players(2), settings(), null);
    g.onPlayerAction('p0', 'roll', null);
    g.onPlayerAction('p0', 'move', { pawn: 0 }); // wyjście
    g.onPlayerAction('p0', 'roll', null);
    g.onPlayerAction('p0', 'move', { pawn: 0 });
    expect(g.getPublicView().seats[0].pawns[0]).toBe(3);
    expect(g.getPublicView().turn).toBe('p1');
    expect(g.onPlayerAction('p0', 'roll', null)).toBe(false);
  });
  it('gra bez udziału ludzi kończy się zwycięzcą', () => {
    let n = 12345;
    const g = new Chinczyk(() => 1 + Math.floor((n = (n * 48271 + 1) % 2147483647) / 2147483647 * 6));
    g.init(players(4), settings(), null);
    for (let i = 0; i < 20000 && g.getPhase() !== 'scoreboard'; i++) g.onTimerEnd();
    expect(g.getPhase()).toBe('scoreboard');
  });
});

describe('Zrzutka', () => {
  it('talia ma 116 kart, a ręce są prywatne', () => {
    expect(deck()).toHaveLength(116);
    const g = new Zrzutka();
    g.init(players(3), settings(), null);
    expect(g.getPrivateView('p0').hand).toHaveLength(7);
    expect(g.getPrivateView('p1').playable).toEqual([]);
    expect(JSON.stringify(g.getPublicView())).not.toContain('"hand"');
  });
  it('da się dograć partię do końca', () => {
    const g = new Zrzutka();
    g.init(players(3), settings(), null);
    for (let i = 0; i < 3000 && g.getPhase() === 'playing'; i++) {
      const turn = g.getPublicView().turn;
      const priv = g.getPrivateView(turn);
      if (priv.playable.length) g.onPlayerAction(turn, 'play', { id: priv.playable[0], color: 1, target: ids(3).find((id) => id !== turn) });
      else g.onPlayerAction(turn, priv.drew ? 'pass' : 'draw', null);
    }
    expect(g.getPublicView().winner).not.toBeNull();
  });
});

describe('Zrzutka — nowe zasady', () => {
  const card = (id: number, color: number, v: string) => ({ id, color, v });
  /** Ustawia ręce i stos na sztywno. */
  const rig = (hands: ReturnType<typeof card>[][]) => {
    const g = new Zrzutka();
    g.init(players(hands.length), settings(), null);
    const inner = g as unknown as { hands: Map<string, unknown>; used: unknown[]; color: number; turn: number };
    inner.hands = new Map(hands.map((cards, i) => [`p${i}`, [...cards]]));
    inner.used = [card(999, 0, '5')];
    inner.color = 0;
    inner.turn = 0;
    return g;
  };
  it('dobieranie się kumuluje, a bez przebicia bierze się wszystko', () => {
    const g = rig([[card(1, 0, '+2'), card(2, 1, '1')], [card(3, 1, '+2'), card(4, 1, '1')], [card(5, 0, '9'), card(6, 0, '8')]]);
    g.onPlayerAction('p0', 'play', { id: 1 });
    g.onPlayerAction('p1', 'play', { id: 3 });
    expect(g.getPublicView().pending).toBe(4);
    expect(g.getPrivateView('p2').playable).toEqual([]); // zwykła karta nie przebija
    g.onPlayerAction('p2', 'draw', null);
    expect(g.getPrivateView('p2').hand).toHaveLength(6);
    expect(g.getPublicView()).toMatchObject({ pending: 0, turn: 'p0' });
  });
  it('zrzut wyrzuca cały kolor i może wygrać', () => {
    const g = rig([[card(1, 0, 'dump'), card(2, 0, '1'), card(3, 0, '+2')], [card(4, 1, '1')]]);
    g.onPlayerAction('p0', 'play', { id: 1 });
    expect(g.getPublicView()).toMatchObject({ winner: 'p0', pending: 0 });
  });
  it('zamiana wymaga celu i wymienia ręce', () => {
    const g = rig([[card(1, 4, 'swap'), card(2, 1, '1'), card(3, 1, '2')], [card(4, 2, '3')]]);
    expect(g.onPlayerAction('p0', 'play', { id: 1, color: 2 })).toBe(false);
    expect(g.onPlayerAction('p0', 'play', { id: 1, color: 2, target: 'p1' })).toBe(true);
    expect(g.getPrivateView('p0').hand.map((c) => c.id)).toEqual([4]);
    expect(g.getPrivateView('p1').hand).toHaveLength(2);
  });
});

describe('Literki', () => {
  const empty = () => Array(225).fill(null) as (null | { ch: string; blank: boolean })[];
  const word = (from: number, text: string, step = 1) => [...text].map((ch, k) => ({ i: from + k * step, ch, blank: false }));
  const dict = (w: string) => ['kot', 'oko', 'to'].includes(w);
  it('pierwsze słowo przez środek, liczy premię słowną', () => {
    expect(judge(empty(), word(0, 'kot'), dict)).toHaveProperty('error');
    // k=2 o=1 t=2, środek 2W
    expect(judge(empty(), word(111, 'kot'), dict)).toEqual({ score: 10, words: ['kot'] });
  });
  it('dostawianie w pionie, dziury i obce słowa', () => {
    const board = empty();
    for (const t of word(111, 'kot')) board[t.i] = t;
    expect(judge(board, word(127, 'ko', 15), dict)).toMatchObject({ words: ['oko'] });
    expect(judge(board, word(0, 'to'), dict)).toHaveProperty('error');
    expect(judge(board, word(127, 'x', 15), () => false)).toHaveProperty('error');
    expect(judge(board, [{ i: 82, ch: 't', blank: false }, { i: 127, ch: 'o', blank: false }], dict)).toHaveProperty('error');
  });
  it('worek ma 100 płytek, stojaki są prywatne', () => {
    const g = new Literki();
    g.init(players(2), settings(), () => true);
    expect(g.getPublicView().bag).toBe(86);
    expect(g.getPrivateView('p0').rack).toHaveLength(7);
    for (let i = 0; i < 4; i++) g.onPlayerAction(g.getPublicView().turn, 'pass', null);
    expect(g.getPhase()).toBe('scoreboard');
  });
});

describe('Fortuna', () => {
  const game = (dice: number[], n = 2) => {
    const g = new Fortuna(() => dice.shift() ?? 1);
    g.init(players(n), settings({ roundsCount: 8 }), null);
    return g;
  };
  it('kupno i czynsz', () => {
    const g = game([1, 3, 1, 3]); // obaj na polu 4 (cena 100)
    g.onPlayerAction('p0', 'roll', null);
    expect(g.getPublicView().step).toBe('buy');
    g.onPlayerAction('p0', 'buy', null);
    g.onPlayerAction('p1', 'roll', null);
    expect(g.getPublicView().seats.map((s) => s.cash)).toEqual([1200 - 100 + 20, 1200 - 20]);
  });
  it('rezygnacja otwiera licytację, wygrywa najwyższa oferta', () => {
    const g = game([1, 3], 3);
    g.onPlayerAction('p0', 'roll', null);
    g.onPlayerAction('p0', 'skip', null);
    expect(g.getPublicView().step).toBe('auction');
    expect(g.onPlayerAction('p1', 'bid', { amount: 5 })).toBe(false);
    expect(g.onPlayerAction('p1', 'bid', { amount: 50 })).toBe(true);
    expect(g.onPlayerAction('p2', 'bid', { amount: 5000 })).toBe(false);
    g.onPlayerAction('p2', 'pass', null);
    g.onPlayerAction('p0', 'pass', null);
    const v = g.getPublicView();
    expect([v.owners[4], v.seats[1].cash, v.step, v.turn]).toEqual(['p1', 1150, 'roll', 'p1']);
  });
  it('handel zamienia pole za gotówkę tylko po zgodzie drugiej strony', () => {
    const g = game([1, 3, 2, 3]);
    g.onPlayerAction('p0', 'roll', null);
    g.onPlayerAction('p0', 'buy', null);
    g.onPlayerAction('p1', 'roll', null);
    g.onPlayerAction('p1', 'buy', null);
    expect(g.onPlayerAction('p0', 'offer', { to: 'p1', give: [5], get: [] })).toBe(false); // nie twoje pole
    expect(g.onPlayerAction('p0', 'offer', { to: 'p1', give: [], get: [5], giveCash: 300 })).toBe(true);
    expect(g.onPlayerAction('p0', 'accept', null)).toBe(false);
    const before = g.getPublicView().seats.map((s) => s.cash);
    g.onPlayerAction('p1', 'accept', null);
    const v = g.getPublicView();
    expect(v.owners[5]).toBe('p0');
    expect(v.seats.map((s) => s.cash)).toEqual([before[0] - 300, before[1] + 300]);
    expect(v.step).toBe('roll');
  });
  it('gra zawsze się kończy, a gotówka nie schodzi poniżej zera', () => {
    for (let seed = 1; seed <= 20; seed++) {
      let n = seed;
      const rnd = () => (n = (n * 48271) % 2147483647) / 2147483647;
      const g = new Fortuna(() => 1 + Math.floor(rnd() * 6), () => Math.floor(rnd() * 8));
      g.init(players(8), settings({ roundsCount: 15 }), null);
      for (let i = 0; i < 6000 && g.getPhase() === 'playing'; i++) {
        const v = g.getPublicView();
        if (v.step === 'auction') g.onPlayerAction(`p${Math.floor(rnd() * 8)}`, rnd() < 0.5 ? 'pass' : 'bid', { amount: v.auction!.bid + 50 });
        if (v.step === 'buy') g.onPlayerAction(v.turn, rnd() < 0.7 ? 'buy' : 'skip', null);
        else if (v.buildable.length) g.onPlayerAction(v.turn, 'build', { i: v.buildable[0] });
        else if (v.step !== 'auction' || rnd() < 0.2) g.onTimerEnd();
        for (const s of g.getPublicView().seats) expect(s.cash).toBeGreaterThanOrEqual(0);
      }
      expect(g.getPhase()).toBe('scoreboard');
    }
  });
});

describe('Kopanka', () => {
  it('piłka wpada do bramki tylko w jej świetle', () => {
    const shoot = (y: number) => {
      const ball = { x: 98, y, vx: 60, vy: 0 };
      let goal = null;
      for (let i = 0; i < 60 && goal === null; i++) goal = step([], ball);
      return goal;
    };
    expect(shoot(30)).toBe(0);
    expect(shoot(5)).toBeNull();
  });
  it('gol liczy się drużynie, mecz kończy się po limicie', () => {
    let now = 0;
    const g = new Kopanka(() => now);
    g.init(players(2), settings({ roundsCount: 1 }), null);
    g.onTimerEnd();
    // p0 biegnie prawym skrótem i kopie piłkę do bramki po prawej.
    g.onPlayerAction('p0', 'move', { x: 1, y: 0, kick: true });
    for (let i = 0; i < 100 && g.getPhase() === 'playing'; i++) {
      now += 100;
      g.onPlayerAction('p1', 'move', { x: 0, y: -1 });
      g.tick();
    }
    expect(g.getPublicView().score).toEqual([1, 0]);
    expect(g.getPhase()).toBe('scoreboard');
  });
  it('sprint zużywa kondycję i jest szybszy', () => {
    const run = (sprint: boolean) => {
      const p = { ...mover('a'), x: 10, y: 30 };
      for (let i = 0; i < 60; i++) movePlayer(p, { x: 1, y: 0, kick: false, sprint });
      return p;
    };
    expect(run(true).x).toBeGreaterThan(run(false).x + 4);
    expect(run(true).stamina).toBeLessThan(0.6);
  });
  it('strzał w biegu w bok podkręca piłkę w stronę biegu', () => {
    const p = { ...mover('a'), x: 30, y: 30, vy: 20, input: { x: 0, y: 1, kick: true, sprint: false } };
    const ball = { x: 33.6, y: 30.6, vx: 0, vy: 0, spin: 0 };
    step([p], ball);
    expect(ball.spin).toBeGreaterThan(0);
  });
  it('jednoczesny strzał z dwóch stron nie faworyzuje nikogo', () => {
    const at = (id: string, x: number) => ({ ...mover(id), x, y: 30, input: { x: 0, y: 0, kick: true, sprint: false } });
    for (const list of [[at('a', 46.2), at('b', 53.8)], [at('b', 53.8), at('a', 46.2)]]) {
      const ball = { x: 50, y: 30, vx: 0, vy: 0, spin: 0 };
      step(list, ball);
      expect(Math.abs(ball.vx)).toBeLessThan(1);
    }
  });
  it('słupek odbija piłkę', () => {
    const ball = { x: 97, y: 19, vx: 60, vy: 0 };
    for (let i = 0; i < 10; i++) step([], ball);
    expect(ball.vx).toBeLessThan(0);
  });
  it('bot za piłką biegnie do niej, przed piłką ją obchodzi', () => {
    const at = (x: number) => botInput({ ...mover('bot'), x, y: 30 }, 0, true, 0, { x: 50, y: 30, vx: 0, vy: 0 });
    expect(at(30).x).toBeGreaterThan(0);
    expect(Math.abs(at(60).y)).toBeGreaterThan(0.3);
  });
  it('sam gracz z botami: boty grają i mecz się kończy, przy remisie złoty gol', () => {
    let now = 0;
    const g = new Kopanka(() => now, () => 0.5);
    g.init(players(1), settings({ roundsCount: 3, kopankaBots: 2 }), null);
    g.onTimerEnd();
    expect(g.getPublicView().players).toHaveLength(4);
    for (let i = 0; i < 1800 && g.getPhase() === 'playing'; i++) {
      now += 100;
      g.tick();
    }
    const [a, b] = g.getPublicView().score;
    expect(a + b).toBeGreaterThan(0);
    if (g.getPhase() === 'playing') {
      g.onTimerEnd();
      expect(g.getPhase()).toBe(a === b ? 'playing' : 'scoreboard');
    }
  });
});

describe('Prawda czy fałsz — piszecie sami', () => {
  it('autor pisze, reszta zgaduje, autor punktuje za zmylonych', () => {
    const g = new PrawdaFalsz();
    g.init(players(3), settings({ roundsCount: 1, pfOwn: true }), []);
    const author = g.getPublicView().author!;
    const others = ids(3).filter((id) => id !== author);
    expect(g.getPublicView().stage).toBe('write');
    expect(g.onPlayerAction(others[0], 'write', { text: 'abc', truth: true })).toBe(false);
    expect(g.onPlayerAction(author, 'write', { text: 'Mam trzy koty', truth: false })).toBe(true);
    expect(g.onPlayerAction(author, 'pick', { pick: false })).toBe(false);
    for (const id of others) g.onPlayerAction(id, 'pick', { pick: true });
    expect(g.getPublicView().result!.truth).toBe(false);
    for (let i = 0; i < 2; i++) {
      g.onTimerEnd();
      g.onTimerEnd(); // autor nic nie napisał
    }
    expect(g.getPhase()).toBe('scoreboard');
  });
});

describe('Pionki na planszy', () => {
  it('idą pole po polu, a zbicie i karta to jeden skok', () => {
    expect(hops(0, 2, 5, 0)).toHaveLength(3);
    expect(hops(0, 7, -1, 0)).toHaveLength(1);
    expect(walk(22, 3, 5)).toEqual([23, 0, 1, 2, 3]);
    expect(walk(10, 8, 5)).toEqual([8]);
  });
});

describe('Obrazki i motywy', () => {
  it('zestawy „kto to” to same obrazki, a każdy motyw Fortuny ma komplet pól', async () => {
    const { sets } = (await import('../public/data/kto-to.json')).default as { sets: Record<string, { name: string; img?: string; emoji?: string }[]> };
    for (const [set, cards] of Object.entries(sets)) {
      expect(cards.length, set).toBeGreaterThanOrEqual(16);
      expect(new Set(cards.map((c) => c.name)).size, set).toBe(cards.length);
      expect(cards.every((c) => c.img && !c.emoji), set).toBe(true);
    }
    for (const [theme] of FORTUNA_THEMES) for (let i = 0; i < 24; i++) expect(squareName(theme, i), `${theme} ${i}`).toBeTruthy();
  });
});
