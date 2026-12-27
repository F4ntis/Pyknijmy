// @vitest-environment happy-dom
import { pickTrack } from '../src/games/popsauce';
import { describe, expect, it } from 'vitest';
import type { PlayerPublic, RoomSettings } from '../src/core/contracts';
import { inviteCode, inviteHash } from '../src/core/invite';
import { defaultSettings } from '../src/core/roomState';
import { parseRoute } from '../src/core/router';
import { Bomba } from '../src/games/bomba';
import { Impostor } from '../src/games/impostor';
import { JednoSlowo } from '../src/games/jednoSlowo';
import { KtoTo } from '../src/games/ktoTo';
import { Mafia, mafiaCount } from '../src/games/mafia';
import { votingMs } from '../src/games/panstwaMiasta';

const ids = (n: number) => Array.from({ length: n }, (_, i) => `p${i}`);
const players = (n: number) => ids(n).map((id, i) => ({ id, isHost: i === 0 }) as PlayerPublic);
const settings = (patch: Partial<RoomSettings> = {}): RoomSettings => ({ ...defaultSettings(), roundsCount: 1, ...patch });

function mafia(n: number) {
  const g = new Mafia();
  g.init(players(n), settings(), null);
  const role = (r: string) => ids(n).filter((id) => g.getPrivateView(id).role === r);
  g.onTimerEnd(); // preload -> noc
  return { g, role };
}

describe('Mafia', () => {
  it('rozdaje role i nie zdradza ich w stanie publicznym', () => {
    const { g, role } = mafia(8);
    expect(mafiaCount(8)).toBe(2);
    expect(role('mafia')).toHaveLength(2);
    expect(role('doctor')).toHaveLength(1);
    expect(role('detective')).toHaveLength(1);
    expect(g.getPublicView().roles).toBeNull();
  });

  it('lekarz ratuje ofiarę, a detektyw dostaje wynik', () => {
    const { g, role } = mafia(6);
    const [boss] = role('mafia');
    const [victim] = role('civilian');
    g.onPlayerAction(boss, 'night', { id: victim });
    g.onPlayerAction(role('doctor')[0], 'night', { id: victim });
    g.onPlayerAction(role('detective')[0], 'night', { id: boss });
    g.onTimerEnd();
    expect(g.getPublicView()).toMatchObject({ stage: 'day', last: null });
    expect(g.getPrivateView(role('detective')[0]).checks).toEqual([[boss, true]]);
  });

  it('miasto wygrywa po wygłosowaniu mafii i dostaje punkty', () => {
    const { g, role } = mafia(5);
    const [boss] = role('mafia');
    g.onTimerEnd(); // noc bez ofiary
    g.onTimerEnd(); // dzień -> głosowanie
    for (const id of ids(5)) g.onPlayerAction(id, 'vote', { id: id === boss ? '' : boss });
    expect(g.getPublicView().winner).toBe('town');
    expect(Object.keys(g.consumeScoreDelta())).toHaveLength(4);
  });

  it('mafia wygrywa, gdy jest jej tylu co reszty', () => {
    const { g, role } = mafia(5);
    const [boss] = role('mafia');
    for (let night = 0; night < 3; night++) {
      const victim = g.getPublicView().alive.find((id) => id !== boss)!;
      g.onPlayerAction(boss, 'night', { id: victim });
      g.onTimerEnd(); // koniec nocy
      if (g.getPublicView().winner) break;
      g.onTimerEnd(); // dzień
      g.onTimerEnd(); // głosowanie bez głosów
      g.onTimerEnd(); // werdykt
    }
    expect(g.getPublicView().winner).toBe('mafia');
  });
});

describe('Zgadnij kto to?', () => {
  const start = () => {
    const g = new KtoTo();
    g.init(players(2), settings(), Array.from({ length: 30 }, (_, i) => ({ name: `k${i}` })));
    return g;
  };

  it('daje 24 karty i różne sekrety', () => {
    const g = start();
    expect(g.getPublicView().cards).toHaveLength(24);
    expect(g.getPrivateView('p0').mine).not.toBe(g.getPrivateView('p1').mine);
  });

  it('trafienie wygrywa, pudło przegrywa, obcy ruch odrzucony', () => {
    const hit = start();
    expect(hit.onPlayerAction('p1', 'guess', { card: 0 })).toBe(false);
    hit.onPlayerAction('p0', 'guess', { card: hit.getPrivateView('p1').mine });
    expect(hit.getPublicView().result).toMatchObject({ winner: 0, correct: true });
    const miss = start();
    miss.onPlayerAction('p0', 'guess', { card: miss.getPrivateView('p0').mine });
    expect(miss.getPublicView().result).toMatchObject({ winner: 1, correct: false });
  });
});

describe('Jedno słowo', () => {
  it('ukrywa powtórki i punktuje tylko widoczne podpowiedzi', () => {
    const g = new JednoSlowo();
    g.init(players(4), settings(), ['zamek']);
    g.onTimerEnd();
    const guesser = g.getPublicView().guesserId;
    const [a, b, c] = ids(4).filter((id) => id !== guesser);
    expect(g.getPrivateView(guesser).word).toBeNull();
    expect(g.onPlayerAction(a, 'clue', { text: 'Zamek' })).toBe(false);
    g.onPlayerAction(a, 'clue', { text: 'król' });
    g.onPlayerAction(b, 'clue', { text: 'Krol' });
    g.onPlayerAction(c, 'clue', { text: 'klucz' });
    expect(g.getPublicView().clues.map((x) => x.text)).toEqual(['klucz']);
    g.onPlayerAction(guesser, 'guess', { text: 'zamek' });
    expect(Object.keys(g.consumeScoreDelta()).sort()).toEqual([guesser, c].sort());
  });
});

describe('poprawki', () => {
  it('Państwa-Miasta: więcej czasu na ocenianie przy większej grupie', () => {
    expect(votingMs(4)).toBe(45_000);
    expect(votingMs(15)).toBeGreaterThan(votingMs(8));
  });

  it('Impostor w trybie pary nie zna swojej roli, a punkty są przyznawane', () => {
    const g = new Impostor();
    g.init(players(4), settings({ impostorPairMode: true }), [{ word: 'kot', pair: 'pies', category: 'x' }]);
    g.onTimerEnd();
    const views = ids(4).map((id) => g.getPrivateView(id));
    expect(views.every((v) => v.impostor === null)).toBe(true);
    const imp = ids(4)[views.findIndex((v) => v.word === 'pies')];
    g.onPlayerAction('p0', 'verdict', { accused: [imp] });
    expect(g.getPublicView()).toMatchObject({ stage: 'guess', result: { word: '' } });
    g.onPlayerAction('p0', 'guess', { ok: true });
    expect(Object.keys(g.consumeScoreDelta())).toHaveLength(4);
  });

  it('Bomba: dobre słowo nie zapala lontu od nowa', () => {
    const g = new Bomba();
    const dict = { find: (w: string) => w };
    const sub = [{ sub: 'a', count: 1 }];
    g.init(players(3), settings(), { dict, pools: { easy: sub, medium: sub, hard: sub } });
    g.onTimerEnd();
    const before = g.getRemainingMs();
    g.onPlayerAction(g.getPublicView().activeId, 'submit', { text: 'mama' });
    expect(g.getRemainingMs()).toBeLessThanOrEqual(Math.max(before, 5000) + 5);
  });
});

describe('link z zaproszeniem', () => {
  it('nie pokazuje kodu i odczytuje go z powrotem', () => {
    for (const code of ['ABCDE', 'Z9Q2', 'H94FF']) {
      const hash = inviteHash(code);
      expect(hash.toUpperCase()).not.toContain(code);
      const { path, params } = parseRoute(hash);
      expect(inviteCode(path, params)).toBe(code);
    }
    expect(inviteCode('/j/%%%', new URLSearchParams())).toBe('');
    expect(inviteCode('/', new URLSearchParams('code=abcde'))).toBe('ABCDE');
  });
});

describe('muzyka w PopSauce', () => {
  const track = (artistName: string, trackName: string, host = 'audio-ssl.itunes.apple.com') => ({ artistName, trackName, previewUrl: `https://${host}/a.m4a` });

  it('bierze tylko nagranie z właściwym wykonawcą i tytułem z domeny Apple', () => {
    const good = track('Lady Pank', 'Mniej niż zero (Remastered)');
    expect(pickTrack([track('Inny zespół', 'Mniej niż zero'), track('Lady Pank', 'Kryzysowa narzeczona'), good], 'Lady Pank', 'Mniej niż zero')).toBe(good);
    expect(pickTrack([track('Lady Pank', 'Mniej niż zero', 'zla.example.com')], 'Lady Pank', 'Mniej niż zero')).toBeNull();
  });
});
