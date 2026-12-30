import { inviteHash } from '../core/invite';
import type { GameId, PublicRoomState } from '../core/contracts';
import type { Session } from '../core/session';
import { dataUrl } from '../games/common';
import { GAMES, GROUPS } from '../games/index';
import type { PackIndex } from '../games/wiedza/popsauce';
import type { PmSets } from '../games/slowne/panstwaMiasta';
import { getLook, saveLook, TITLES } from '../core/profile';
import { load, save } from '../core/storage';
import { t } from '../core/i18n';
import { chip, h, keyed, textInput } from './dom';
import { gameSettings, type Catalog } from './gameSettings';
import { lookEditor, settingsButton } from './profile';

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
  const start = h('div', { class: 'startbar' });
  const controls = gameSettings(session);
  const options = h('div', { class: 'stack' });
  const set = (gameId: GameId) => session.send({ type: 'UPDATE_SETTINGS', settings: { gameId } });

  // Ustawienia w wysuwanym panelu: na komputerze z boku, na telefonie od dołu.
  const drawerTitle = h('h2', {});
  const drawerStart = h('div', { class: 'drawer-foot' });
  const drawer = h('dialog', { class: 'drawer', 'aria-label': 'Ustawienia gry' },
    h('div', { class: 'drawer-head' }, drawerTitle,
      h('button', { type: 'button', class: 'small', onClick: () => drawer.close() }, '✕ Zamknij')),
    h('div', { class: 'drawer-body stack' }, rules, options), drawerStart);
  drawer.addEventListener('click', (e) => e.target === drawer && drawer.close());
  const openDrawer = () => { if (!drawer.open) drawer.showModal(); };

  let filter = 'all';
  const filters = h('div', { class: 'wrap filters', role: 'group', 'aria-label': 'Filtr gier' });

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
      h('section', { class: 'card stack pick' }, h('h2', {}, isHost ? t('Wybierz grę') : t('Gra wybrana przez Hosta')), isHost ? null : hint, filters, games),
      start),
    drawer);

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
    const connected = state.players.filter((p) => p.connected);
    const count = connected.length;
    keyed(filters, [filter, count], () => [['all', 'Wszystkie'], ['us', `Dla nas (${count})`], ...GROUPS.map((g) => [g.id, g.name])].map(([id, label]) =>
      h('button', { type: 'button', class: filter === id ? 'selected' : '', 'aria-pressed': String(filter === id), onClick: () => { filter = id!; render(); } }, label!)));
    const visible = (id: GameId) => filter === 'all' || id === s.gameId ||
      (filter === 'us' ? GAMES[id].minPlayers <= count : GROUPS.find((g) => g.id === filter)!.games.includes(id));
    keyed(games, [s.gameId, filter, count], () => GROUPS.flatMap((g) => g.games).filter(visible).map((id) => {
      const def = GAMES[id];
      const missing = def.minPlayers > count;
      return h('button', {
        type: 'button', class: `game ${def.theme}${s.gameId === id ? ' selected' : ''}${missing ? ' waiting' : ''}`,
        'aria-pressed': String(s.gameId === id), title: isHost ? def.blurb : 'Zaproponuj tę grę Hostowi',
        onClick: () => {
          if (!isHost) return session.send({ type: 'SUGGEST', gameId: id });
          set(id);
          openDrawer();
        }
      },
        h('span', { class: 'game-icon emoji', 'aria-hidden': 'true' }, def.icon),
        h('span', { class: 'game-text' }, h('strong', {}, def.name), missing ? h('small', {}, t('od {n} graczy', def.minPlayers)) : null));
    }));
    const def = GAMES[s.gameId];
    el.className = `page lobby ${def.theme}`;
    drawerTitle.textContent = `${def.icon} ${def.name}`;
    keyed(rules, s.gameId, () => [h('p', { class: 'blurb' }, def.blurb), h('details', {}, h('summary', {}, 'Zasady'), h('ul', {}, def.rules.map((r) => h('li', {}, r))))]);
    keyed(options, [s, catalog, ['szyfranci', 'kto-to', 'kopanka'].includes(s.gameId) ? state.players.map((p) => [p.id, p.nick]) : null], () => controls(state, catalog));
    const blocked = count < def.minPlayers ? t('Potrzeba min. {n} graczy', def.minPlayers) : def.canStart?.(connected.map((p) => p.id), s) ? t('Potrzeba min. {n} graczy', 2) : null;
    const startButton = () => isHost
      ? h('button', { type: 'button', class: 'primary go', disabled: Boolean(blocked), onClick: () => session.send({ type: 'START_GAME' }) }, blocked ?? `Start! ${def.icon}`)
      : h('p', { class: 'center muted' }, t('Czekamy, aż Host wystartuje grę…'));
    keyed(start, [s.gameId, count, blocked], () => [
      h('div', { class: 'chosen' }, h('strong', {}, `${def.icon} ${def.name}`), h('span', { class: 'muted' }, def.blurb)),
      h('button', { type: 'button', class: 'open-settings', onClick: openDrawer }, isHost ? '⚙️ Ustawienia' : '⚙️ Zasady i ustawienia'),
      startButton()
    ]);
    keyed(drawerStart, [s.gameId, count, blocked], () => [startButton()]);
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
