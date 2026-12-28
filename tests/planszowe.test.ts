// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { canMove, Chinczyk } from '../src/games/chinczyk';
import type { PlayerPublic, RoomSettings } from '../src/core/contracts';
import { defaultSettings } from '../src/core/roomState';
import { Blackjack, handValue, payout } from '../src/games/blackjack';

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
