// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { ownTurn } from '../src/core/network';
import { GAMES, GROUPS } from '../src/games/index';

describe('lobby', () => {
  it('każda gra jest w dokładnie jednej grupie', () => {
    expect(GROUPS.flatMap((g) => g.games).sort()).toEqual(Object.keys(GAMES).sort());
  });
});

describe('własny przekaźnik', () => {
  it('dochodzi tylko z kompletem danych', () => {
    expect(ownTurn({})).toEqual([]);
    expect(ownTurn({ VITE_TURN_URLS: 'turn:a:3478' })).toEqual([]);
    expect(ownTurn({ VITE_TURN_URLS: 'turn:a:80, turn:a:443', VITE_TURN_USERNAME: 'u', VITE_TURN_CREDENTIAL: 'c' }))
      .toEqual([{ urls: ['turn:a:80', 'turn:a:443'], username: 'u', credential: 'c' }]);
  });
});
