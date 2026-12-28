// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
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
