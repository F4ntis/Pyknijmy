import { inviteHash } from '../core/invite';
import { KTO_SETS } from '../games/imprezowe/ktoTo';
import { FORTUNA_THEMES } from '../games/plansze/fortuna';
import type { GameId, PublicRoomState, RoomSettings } from '../core/contracts';
import type { Session } from '../core/session';
import { dataUrl } from '../games/common';
import { GAMES } from '../games/index';
import { ROUNDS as TT_ROUNDS } from '../games/wiedza/teleturniej';
import type { PackIndex } from '../games/wiedza/popsauce';
import { TEAM_NAMES, teamsOf } from '../games/teams';
import { ALPHABET, type PmSets } from '../games/slowne/panstwaMiasta';
import { getLook, saveLook, TITLES } from '../core/profile';
import { load, save } from '../core/storage';
import { t } from '../core/i18n';
import { chip, h, keyed, textInput } from './dom';
import { lookEditor, settingsButton } from './profile';

interface Catalog {
  categories: { id: string; name: string; isSpecial?: boolean }[];
  packs: PackIndex['packs'];
  pm: PmSets['sets'];
  /** Kategorie pytań Teleturnieju. */
  tt: string[];
}

async function loadCatalog(): Promise<Catalog> {
  const get = async <T>(p: string, fallback: T): Promise<T> => {
    try {
      const r = await fetch(dataUrl(p));
      return r.ok ? ((await r.json()) as T) : fallback;
    } catch {
      return fallback;
    }
  };
  const [a, b, c, d] = await Promise.all([
    get<{ categories: Catalog['categories'] }>('index.json', { categories: [] }),
    get<PackIndex>('popsauce/index.json', { packs: [] }),
    get<PmSets>('kategorie_pm.json', { sets: [] }),
    get<{ questions: { c: string }[] }>('teleturniej/pytania.json', { questions: [] })
  ]);
  return { categories: a.categories, packs: b.packs, pm: c.sets, tt: [...new Set(d.questions.map((q) => q.c))] };
}

export function lobbyView(session: Session, exit: () => void): { el: HTMLElement; update(state: PublicRoomState): void } {
  let catalog: Catalog = { categories: [], packs: [], pm: [], tt: [] };
  let state: PublicRoomState;
  const isHost = session.isHost;

  // Kod domyślnie ukryty, żeby nie było go widać np. na streamie.
  let shown = load('pyknijmy_showcode') === '1';
  const codeText = h('div', { class: 'code' });
  const toggle = h('button', { type: 'button' });
  const showCode = () => {
    codeText.textContent = shown ? session.roomCode : '•••••';
    toggle.textContent = shown ? t('🙈 Ukryj kod') : t('👁 Pokaż kod');
  };
  toggle.addEventListener('click', () => {
    shown = !shown;
    save('pyknijmy_showcode', shown ? '1' : '0');
    showCode();
  });
  showCode();
  const copy = h('button', { type: 'button' }, t('📋 Kopiuj kod'));
  copy.addEventListener('click', () => {
    void navigator.clipboard?.writeText(session.roomCode).then(() => (copy.textContent = t('Skopiowano ✔')));
  });
  // Link zawiera kod, więc kopiujemy go bez pokazywania na ekranie.
  const invite = h('button', { type: 'button', class: 'primary' }, t('🔗 Kopiuj link do pokoju'));
  invite.addEventListener('click', () => {
    const url = `${location.origin}${location.pathname}${inviteHash(session.roomCode)}`;
    const manual = () => void prompt('Skopiuj link:', url);
    if (!navigator.clipboard) return manual();
    void navigator.clipboard.writeText(url).then(() => {
      invite.textContent = t('Link skopiowany ✔');
      setTimeout(() => (invite.textContent = t('🔗 Kopiuj link do pokoju')), 2000);
    }, manual);
  });
  const heading = h('h2', {}, t('Gracze'));
  const rules = h('div', { class: 'rules-box' });

  const nick = textInput({ maxlength: 18, 'aria-label': t('Twój nick'), enterkeyhint: 'done' });
  const nickForm = h('form', { class: 'row' }, nick, h('button', { type: 'submit' }, t('Zmień nick')));
  nickForm.addEventListener('submit', (e) => {
    e.preventDefault();
    session.send({ type: 'SET_PROFILE', nick: nick.value });
    nick.blur();
  });

  const players = h('div', { class: 'roster' });
  const colors = h('div', { class: 'colors' });
  const games = h('div', { class: 'grid games' });
  const hint = h('p', { class: 'muted suggest-hint' }, '💡 Stuknij grę, żeby zaproponować ją Hostowi.');
  const options = h('div', { class: 'stack' });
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
  const start = h('div', { class: 'stack' });

  const profile = h('details', { class: 'card profile' },
    h('summary', {}, t('🎨 Mój wygląd')),
    h('div', { class: 'stack' }, nickForm, h('div', { class: 'muted' }, t('Kolor')), colors,
      lookEditor(getLook(), (look) => {
        saveLook(look);
        const me = state.players.find((p) => p.id === session.playerId);
        if (me) session.send({ type: 'SET_PROFILE', nick: me.nick, look });
      })));

  const el = h('main', { class: 'page lobby' },
    h('div', { class: 'stack side' },
      h('section', { class: 'card stack center roomcode' },
        h('div', { class: 'muted' }, t('Kod pokoju')), codeText, h('div', { class: 'wrap middle' }, toggle, copy), invite),
      h('section', { class: 'card stack people' }, heading, players),
      profile,
      h('div', { class: 'row middle tools' }, settingsButton(),
        h('button', { type: 'button', class: 'exit', onClick: () => {
          if (!isHost || confirm(t('Wyjść? Twoje wyjście zamknie pokój dla wszystkich.'))) exit();
        } }, t('🚪 Wyjdź')))),
    h('div', { class: 'stack main' },
      h('section', { class: 'card stack pick' }, h('h2', {}, isHost ? t('Wybierz grę') : t('Gra wybrana przez Hosta')), isHost ? null : hint, games, rules, options),
      start));
  start.className = 'startbar';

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
        return [group('Motyw planszy', ...FORTUNA_THEMES.map(([v, l]) => choice(l, s.fortunaTheme === v, () => set({ fortunaTheme: v })))), group('Liczba okrążeń', ...[8, 12, 15].map((n) => choice(String(n), s.roundsCount === n, () => set({ roundsCount: n }))))];
      case 'kopanka':
        return [group('Do ilu goli', ...[3, 5, 7].map((n) => choice(String(n), s.roundsCount === n, () => set({ roundsCount: n })))), ...teamPicker(s, false)];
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

  function render(): void {
    const s = state.settings;
    const me = state.players.find((p) => p.id === session.playerId);
    if (me && document.activeElement !== nick) nick.value = me.nick;
    keyed(players, state.players, () => state.players.map((p) =>
      h('div', { class: 'member-card' }, h('div', { class: 'who' }, chip(p, p.isHost ? h('span', { title: 'Host' }, '👑') : null),
          TITLES[p.title] ? h('small', { class: 'muted' }, TITLES[p.title]) : null),
        isHost && !p.isHost && h('button', { class: 'small', 'aria-label': `Usuń gracza ${p.nick}`, onClick: () => session.send({ type: 'KICK_PLAYER', targetPlayerId: p.id }) }, '✕ Usuń'))));
    const taken = state.players.filter((p) => p.id !== session.playerId).map((p) => p.colorIndex);
    keyed(colors, [taken, me?.colorIndex], () => Array.from({ length: 15 }, (_, i) =>
      h('button', {
        type: 'button',
        class: `swatch c${i}${me?.colorIndex === i ? ' mine' : ''}`,
        'aria-label': `Kolor ${i + 1}`,
        disabled: taken.includes(i),
        onClick: () => session.send({ type: 'PICK_COLOR', colorIndex: i })
      }, me?.colorIndex === i ? '✔' : '')));
    heading.textContent = `${t('Gracze')} (${state.players.length}/15)`;
    keyed(games, s.gameId, () => (Object.keys(GAMES) as GameId[]).map((id) =>
      h('button', { type: 'button', class: `game ${GAMES[id].theme}${s.gameId === id ? ' selected' : ''}`, 'aria-pressed': String(s.gameId === id), title: isHost ? '' : 'Zaproponuj tę grę Hostowi', onClick: () => (isHost ? set({ gameId: id }) : session.send({ type: 'SUGGEST', gameId: id })) },
        h('span', { class: 'game-icon emoji', 'aria-hidden': 'true' }, GAMES[id].icon),
        h('span', { class: 'game-text' }, h('strong', {}, GAMES[id].name), h('span', {}, GAMES[id].blurb)))));
    keyed(rules, s.gameId, () => [h('p', { class: 'blurb' }, GAMES[s.gameId].blurb), h('details', {}, h('summary', {}, `Zasady: ${GAMES[s.gameId].name}`), h('ul', {}, GAMES[s.gameId].rules.map((r) => h('li', {}, r))))]);
    keyed(options, [s, catalog, ['szyfranci', 'kto-to', 'kopanka'].includes(s.gameId) ? state.players.map((p) => [p.id, p.nick]) : null], () => settingsControls(s));
    const def = GAMES[s.gameId];
    el.className = `page lobby ${def.theme}`;
    const count = state.players.filter((p) => p.connected).length;
    keyed(start, [s.gameId, count], () => [
      isHost
        ? h('button', { class: 'primary', disabled: count < def.minPlayers, onClick: () => session.send({ type: 'START_GAME' }) },
            count < def.minPlayers ? t('Potrzeba min. {n} graczy', def.minPlayers) : `Start! ${def.icon}`)
        : h('p', { class: 'center muted' }, t('Czekamy, aż Host wystartuje grę…'))
    ]);
  }

  void loadCatalog().then((c) => {
    catalog = c;
    if (state) render();
  });

  return {
    el,
    update(next) {
      state = next;
      render();
    }
  };
}
