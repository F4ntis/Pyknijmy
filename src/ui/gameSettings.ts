import type { PublicRoomState, RoomSettings } from '../core/contracts';
import type { Session } from '../core/session';
import { KTO_SETS } from '../games/imprezowe/ktoTo';
import { FORTUNA_THEMES } from '../games/plansze/fortuna';
import { ALPHABET, type PmSets } from '../games/slowne/panstwaMiasta';
import type { PackIndex } from '../games/wiedza/popsauce';
import { ROUNDS as TT_ROUNDS } from '../games/wiedza/teleturniej';
import { TEAM_NAMES, teamsOf } from '../games/teams';
import { chip, h, textInput } from './dom';

export interface Catalog {
  categories: { id: string; name: string; isSpecial?: boolean }[];
  packs: PackIndex['packs'];
  pm: PmSets['sets'];
  /** Kategorie pytań Teleturnieju. */
  tt: string[];
}

/** Przyciski ustawień wybranej gry. Gość widzi je, ale nie może klikać. */
export function gameSettings(session: Session): (state: PublicRoomState, catalog: Catalog) => HTMLElement[] {
  let state: PublicRoomState;
  let catalog: Catalog;
  const isHost = session.isHost;
  const custom = textInput({ maxlength: 30, placeholder: 'Własna kategoria…', 'aria-label': 'Własna kategoria', enterkeyhint: 'done' });
  const customAdd = h('button', { type: 'submit' }, 'Dodaj');
  const customForm = h('form', { class: 'row' }, custom, customAdd);
  const customHead = h('strong', {}, '✏️ Twoja własna kategoria');
  const customChips = h('div', { class: 'wrap' });
  const customBox = h('div', { class: 'own-cat stack' }, customHead, customForm, customChips);
  customForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const v = custom.value.trim();
    if (v) set({ selectedCategories: [...state.settings.selectedCategories, v] });
    custom.value = '';
    custom.focus();
  });
  const set = (settings: Partial<RoomSettings>) => session.send({ type: 'UPDATE_SETTINGS', settings });

  const choice = (label: string, active: boolean, onClick: () => void) =>
    h('button', { type: 'button', class: active ? 'selected' : '', 'aria-pressed': String(active), disabled: !isHost, onClick }, label);
  const group = (title: string, ...items: HTMLElement[]) => h('div', {}, h('div', { class: 'muted' }, title), h('div', { class: 'wrap' }, items));
  const toggleIn = (list: string[], v: string) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

  /** Skład dwóch drużyn; `withBoss` — Szyfranci mają szefów. */
  function teamPicker(s: RoomSettings, withBoss: boolean): HTMLElement[] {
    const { teams, bosses } = teamsOf(state.players.map((p) => p.id), s);
    const mine = teams[1].includes(session.playerId) ? 1 : 0;
    const join = (team: 0 | 1, boss: boolean, target = session.playerId) => session.send({ type: 'SET_TEAM', targetPlayerId: target, team, boss });
    return [
      h('div', { class: 'teams' }, ([0, 1] as const).map((t) =>
        h('div', { class: 'card stack center' },
          h('strong', {}, TEAM_NAMES[t]),
          teams[t].map((id) => h('div', { class: 'row member' },
            chip(state.players.find((p) => p.id === id), withBoss && id === bosses[t] ? '🔑' : null),
            isHost && h('button', { type: 'button', class: 'small', title: 'Przenieś do drugiej drużyny', 'aria-label': 'Przenieś', onClick: () => join((1 - t) as 0 | 1, false, id) }, '⇄'))),
          h('button', { type: 'button', class: 'small', disabled: teams[t].includes(session.playerId), onClick: () => join(t, false) }, 'Dołączam')))),
      h('div', { class: 'wrap middle' },
        withBoss && h('button', { type: 'button', disabled: bosses[mine] === session.playerId, onClick: () => join(mine, true) }, '🔑 Zostaję szefem'),
        isHost && h('button', { type: 'button', onClick: () => session.send({ type: 'SHUFFLE_TEAMS' }) }, '🎲 Losuj drużyny'))
    ];
  }

  function settingsControls(s: RoomSettings): HTMLElement[] {
    const rounds = (values: number[]) => group('Liczba rund', ...values.map((n) => choice(String(n), s.roundsCount === n, () => set({ roundsCount: n }))));
    const cats = (title: string, items: { id: string; name: string }[]) =>
      group(title, ...items.map((c) => choice('isSpecial' in c && c.isSpecial ? `⭐ ${c.name} (PL Specjalna)` : c.name, s.selectedCategories.includes(c.id), () => set({ selectedCategories: toggleIn(s.selectedCategories, c.id) }))));
    switch (s.gameId) {
      case 'czolko':
        return [
          group('Tryb', choice('Na żywo', s.czolkoMode === 'live', () => set({ czolkoMode: 'live' })),
            choice('Online (pytania na ekranie)', s.czolkoMode === 'online', () => set({ czolkoMode: 'online' }))),
          rounds([1, 3, 5]),
          group('Karty', choice('Hasła', !s.czolkoImages, () => set({ czolkoImages: false })), choice('Obrazki', s.czolkoImages, () => set({ czolkoImages: true }))),
          s.czolkoImages
            ? group('Zestaw obrazków', ...KTO_SETS.map(([id, label]) => choice(label, s.ktoSet === id, () => set({ ktoSet: id }))))
            : cats('Kategorie', catalog.categories)
        ];
      case 'impostor':
        return [
          cats('Kategorie', catalog.categories),
          rounds([1, 3, 5, 10]),
          group('Impostorzy', ...([1, 2, 3] as const).map((n) => choice(String(n), s.impostorCount === n, () => set({ impostorCount: n })))),
          group('Tryb hasła', choice('Klasyczny', !s.impostorPairMode, () => set({ impostorPairMode: false })),
            choice('Podobne słowo', s.impostorPairMode, () => set({ impostorPairMode: true }))),
          group('Głosowanie', choice('Przy stole', !s.impostorPhoneVote, () => set({ impostorPhoneVote: false })),
            choice('Na telefonach', s.impostorPhoneVote, () => set({ impostorPhoneVote: true })))
        ];
      case 'panstwa-miasta': {
        const own = s.selectedCategories.filter((c) => !catalog.pm.some((x) => x.categories.includes(c)));
        const all = [...new Set([...catalog.pm.flatMap((x) => x.categories), ...own])];
        const full = s.selectedCategories.length >= 12;
        custom.disabled = customAdd.disabled = full;
        custom.placeholder = full ? 'Masz już 12 kategorii' : 'np. Coś w plecaku';
        customChips.replaceChildren(...own.map((c) => choice(`${c} ✕`, true, () => set({ selectedCategories: toggleIn(s.selectedCategories, c) }))));
        return [
          ...(isHost ? [customBox] : []),
          group('Zestawy', ...catalog.pm.map((x) => choice(x.name, x.categories.join() === s.selectedCategories.join(), () => set({ selectedCategories: x.categories })))),
          cats('Kategorie (maks. 12)', all.map((c) => ({ id: c, name: c }))),
          rounds([1, 3, 5, 10]),
          group('Remis w głosowaniu', choice('Decyduje Host', s.pmTieRule === 'host', () => set({ pmTieRule: 'host' })),
            choice('Potrzebna większość ✔', s.pmTieRule === 'majority-yes', () => set({ pmTieRule: 'majority-yes' }))),
          group('Wykluczone litery', ...ALPHABET.map((l) => choice(l, s.pmExcludedLetters.includes(l), () => set({ pmExcludedLetters: toggleIn(s.pmExcludedLetters, l) }))))
        ];
      }
      case 'bomba-jklm':
        return [
          group('Tryb słów', ...([['easy', 'Łatwy'], ['normal', 'Normalny'], ['hard', 'Trudny']] as const).map(([v, l]) =>
            choice(l, s.bombMode === v, () => set({ bombMode: v })))),
          group('Życia', ...([2, 3, 4] as const).map((n) => choice(String(n), s.bombLives === n, () => set({ bombLives: n })))),
          rounds([1, 2, 3]),
          group('Polskie znaki', choice('Wymagane', !s.bombAllowNoDiacritics, () => set({ bombAllowNoDiacritics: false })),
            choice('Dozwolone bez', s.bombAllowNoDiacritics, () => set({ bombAllowNoDiacritics: true })))
        ];
      case 'popsauce-jklm':
        return [
          cats('Kategorie', catalog.packs),
          group('Szybki wybór', choice('Wszystkie', s.selectedCategories.length === catalog.packs.length, () => set({ selectedCategories: catalog.packs.map((p) => p.id) })),
            choice('Żadne', !s.selectedCategories.length, () => set({ selectedCategories: [] }))),
          group('Poziom', ...([['ambitious', 'Ambitny'], ['all', 'Wszystkie'], ['mainstream', 'Mainstream'], ['easy', 'Łatwy'], ['medium', 'Średni'], ['hard', 'Trudny']] as const).map(([v, l]) =>
            choice(l, s.popsauceLevel === v, () => set({ popsauceLevel: v })))),
          group('Gramy do (pkt)', ...[30, 50, 100, 150, 200, 300].map((n) => choice(String(n), s.popsauceTarget === n, () => set({ popsauceTarget: n })))),
          group('Podpowiedzi', choice('Włączone', s.popsauceHints, () => set({ popsauceHints: true })),
            choice('Wyłączone', !s.popsauceHints, () => set({ popsauceHints: false }))),
          group('Punktacja', choice('Wg szybkości', s.popsauceScoring === 'speed-rank', () => set({ popsauceScoring: 'speed-rank' })),
            choice('Tylko pierwszy', s.popsauceScoring === 'first-only', () => set({ popsauceScoring: 'first-only' }))),
          group('Odpowiedzi', choice('Wpisywanie', s.imageMode === 'text', () => set({ imageMode: 'text' })),
            choice('ABCD', s.imageMode === 'abcd', () => set({ imageMode: 'abcd' })))
        ];
      case 'szyfranci':
        return [
          ...teamPicker(s, true),
          group('Czas na ruch', ...([60, 90, 120, 0] as const).map((n) => choice(n ? `${n} s` : 'Bez limitu', s.szTurnSec === n, () => set({ szTurnSec: n }))))
        ];
      case 'kto-to':
        return [
          group('Zestaw kart', ...KTO_SETS.map(([id, label]) => choice(label, s.ktoSet === id, () => set({ ktoSet: id })))),
          rounds([1, 3, 5]),
          ...teamPicker(s, false)
        ];
      case 'mafia':
        return [
          group('Czas na dyskusję', ...([60, 120, 180] as const).map((n) => choice(`${n / 60} min`, s.mafiaTalkSec === n, () => set({ mafiaTalkSec: n })))),
          rounds([1, 3, 5])
        ];
      case 'blackjack':
        return [rounds([5, 10, 15])];
      case 'chinczyk':
        return [];
      case 'zrzutka':
        return [rounds([1, 3, 5])];
      case 'literki':
        return [];
      case 'fortuna':
        return [group('Motyw planszy', ...FORTUNA_THEMES.map(([v, l]) => choice(l, s.fortunaTheme === v, () => set({ fortunaTheme: v })))), group('Liczba okrążeń', ...[6, 10, 15].map((n) => choice(String(n), s.roundsCount === n, () => set({ roundsCount: n }))))];
      case 'kopanka':
        return [
          group('Do ilu goli', ...[3, 5, 7].map((n) => choice(String(n), s.roundsCount === n, () => set({ roundsCount: n })))),
          group('Boty dopełniają drużyny', ...([0, 1, 2, 3] as const).map((n) => choice(n ? `${n} na ${n}` : 'Bez botów', s.kopankaBots === n, () => set({ kopankaBots: n })))),
          ...teamPicker(s, false)
        ];
      case 'prawda-falsz':
        return [
          group('Zdania', choice('Piszecie sami', s.pfOwn, () => set({ pfOwn: true, roundsCount: 1 })), choice('Gotowe', !s.pfOwn, () => set({ pfOwn: false, roundsCount: 10 }))),
          s.pfOwn
            ? group('Ile razy każdy pisze', ...[1, 2, 3].map((n) => choice(String(n), ([1, 2, 3].includes(s.roundsCount) ? s.roundsCount : 1) === n, () => set({ roundsCount: n }))))
            : rounds([10, 15, 20])
        ];
      case 'jedno-slowo':
        return [rounds([5, 10, 15])];
      case 'bazgroly':
        return [
          group('Ile razy każdy rysuje', ...[1, 2, 3].map((n) => choice(String(n), s.roundsCount === n, () => set({ roundsCount: n })))),
          group('Czas na rysunek', ...([45, 60, 80] as const).map((n) => choice(`${n} s`, s.bzDrawSec === n, () => set({ bzDrawSec: n })))),
          group('Limit tur w grze', ...([0, 6, 10] as const).map((n) => choice(n ? String(n) : 'Bez limitu', s.bzMaxTurns === n, () => set({ bzMaxTurns: n }))))
        ];
      case 'teleturniej': {
        const all = catalog.tt;
        const on = s.selectedCategories.length ? s.selectedCategories : all;
        return [
          group('Rundy', ...TT_ROUNDS.map((r, i) => choice(r.name, s.ttRounds.includes(i), () => set({ ttRounds: s.ttRounds.includes(i) ? s.ttRounds.filter((x) => x !== i) : [...s.ttRounds, i] })))),
          group('Pytań w rundzie', ...[3, 5, 8].map((n) => choice(String(n), s.roundsCount === n, () => set({ roundsCount: n })))),
          group('Trudność', ...([['easy', 'Lżejsza'], ['mixed', 'Mieszana'], ['hard', 'Trudna']] as const).map(([v, l]) =>
            choice(l, s.ttLevel === v, () => set({ ttLevel: v })))),
          group('Kategorie', ...all.map((c) => choice(c, on.includes(c), () => set({ selectedCategories: toggleIn(on, c) }))))
        ];
      }
      case 'poker-holdem':
        return [
          group('Żetony na start', ...([500, 1000, 2000] as const).map((n) => choice(n.toLocaleString('pl-PL'), s.pokerStack === n, () => set({ pokerStack: n })))),
          group('Ciemne', ...([5, 10, 25] as const).map((n) => choice(`${n}/${n * 2}`, s.pokerBlind === n, () => set({ pokerBlind: n })))),
          group('Stół', ...([['green', '🟢 Klasyczny'], ['blue', '🔵 Nocny'], ['red', '🔴 Bordowy']] as const).map(([v, l]) =>
            choice(l, s.pokerTheme === v, () => set({ pokerTheme: v }))))
        ];
    }
  }

  return (next, cat) => {
    state = next;
    catalog = cat;
    return settingsControls(next.settings);
  };
}
