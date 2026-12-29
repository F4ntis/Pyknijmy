import { describe, expect, it } from 'vitest';
import { PokerHand } from '../src/games/karty/pokerEngine';

const deck = () => Array.from({ length: 52 }, (_, i) => i);
const players = (...stacks: number[]) => stacks.map((stack, i) => ({ id: `p${i}`, stack }));

describe('PokerHand', () => {
  it('pobiera ciemne i zaczyna licytację', () => {
    const h = new PokerHand(players(1000, 1000, 1000), 0, 10, deck());
    expect(h.pot).toBe(30);
    expect(h.turn).toBe(0);
  });

  it('po pasach pulę bierze ostatni gracz i żetony się zgadzają', () => {
    const h = new PokerHand(players(1000, 1000, 1000), 0, 10, deck());
    expect(h.act('p0', 'fold')).toBe(true);
    expect(h.act('p1', 'fold')).toBe(true);
    expect(h.turn).toBe(-1);
    expect(h.seats.reduce((s, x) => s + x.stack, 0)).toBe(3000);
    expect(h.seats[2].stack).toBe(1010);
  });

  it('nie przyjmuje ruchu poza kolejką', () => {
    const h = new PokerHand(players(1000, 1000, 1000), 0, 10, deck());
    expect(h.act('p1', 'fold')).toBe(false);
  });

  it('przy różnych all-inach nie gubi żetonów', () => {
    const h = new PokerHand(players(100, 500, 1000), 0, 10, deck());
    for (let i = 0; i < 20 && h.turn >= 0; i++) {
      const { id } = h.seats[h.turn];
      const legal = h.legal(id)!;
      if (legal.canRaise) h.act(id, 'raise', legal.maxTo);
      else h.act(id, legal.canCheck ? 'check' : 'call');
    }
    expect(h.turn).toBe(-1);
    expect(h.board).toHaveLength(5);
    expect(h.seats.reduce((s, x) => s + x.stack, 0)).toBe(1600);
  });
});
