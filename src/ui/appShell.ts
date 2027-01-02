import { inviteCode } from '../core/invite';
import { createHostPeer, connectToRoom, type HostPeer, type Link } from '../core/network';
import { RoomHost, type RoomSnapshot } from '../core/roomState';
import { onRouteChange, parseRoute, replaceRoute } from '../core/router';
import { Session } from '../core/session';
import { load, save } from '../core/storage';
import { getLang, setLang, t } from '../core/i18n';
import type { GameView, ViewContext } from '../games/common';
import { GAMES, GROUPS } from '../games/index';
import { h, keyed, textInput } from './dom';
import { errorScreen } from './errors';
import { getLook, saveLook } from '../core/profile';
import { lookEditor, settingsButton } from './profile';
import { reactions } from './reactions';
import { lobbyView } from './lobby';
import { confetti, podium, rankingList, scoreboard } from './scoreboard';

export function startApp(root: HTMLElement): void {
  let session: Session | null = null;
  let host: { room: RoomHost; peer: HostPeer } | null = null;
  let screen = '';
  let frame = 0;
  let known = new Set<string>();
  let invited = ''; // kod z linku z zaproszeniem
  let lobby: ReturnType<typeof lobbyView> | null = null;
  let game: { view: GameView; board: ReturnType<typeof scoreboard>; head: HTMLElement; timer: HTMLElement } | null = null;

  const toast = h('div', { class: 'toast', role: 'status', hidden: true });
  const stage = h('div');
  const react = reactions((emoji) => session?.send({ type: 'REACT', emoji }));
  root.append(stage, react.el, toast);
  let toastTimer = 0;
  const notify = (text: string) => {
    toast.textContent = text;
    toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => (toast.hidden = true), 3500);
  };

  function show(name: string, el: () => Node): void {
    if (screen === name) return;
    screen = name;
    react.el.hidden = !(name === 'lobby' || name === 'final' || name.startsWith('play:'));
    document.getElementById('about')?.toggleAttribute('hidden', name !== 'home');
    cancelAnimationFrame(frame);
    game?.view.destroy?.();
    game = null;
    lobby = null;
    stage.replaceChildren(el());
    window.scrollTo(0, 0);
  }

  function leave(): void {
    root.classList.remove('reconnecting');
    if (host) saveSnapshot('');
    host?.room.close();
    session?.close();
    const old = host;
    // Chwila na wysłanie ROOM_CLOSED przed zamknięciem łączy.
    if (old) setTimeout(() => old.peer.destroy(), 300);
    host = null;
    session = null;
    screen = '';
  }

  function home(): void {
    leave();
    replaceRoute('#/');
    show('home', homeScreen);
  }

  function homeScreen(): HTMLElement {
    const nick = textInput({ maxlength: 18, value: load('partyhub_nick') ?? '', placeholder: t('np. Kuba'), enterkeyhint: 'next' });
    const code = textInput({ maxlength: 5, value: invited, placeholder: 'ABCDE', class: 'codeinput', autocapitalize: 'characters' });
    const password = textInput({ type: 'password', maxlength: 30, placeholder: t('opcjonalne'), 'aria-label': 'Hasło do nowego pokoju' });
    const needNick = () => {
      if (nick.value.trim().length >= 2) {
        save('partyhub_nick', nick.value.trim());
        return true;
      }
      notify(t('Podaj nick (min. 2 znaki).'));
      nick.focus();
      return false;
    };
    const create = h('button', { class: 'primary', type: 'button' }, t('Załóż pokój'));
    create.addEventListener('click', () => {
      if (!needNick()) return;
      create.disabled = true;
      create.textContent = t('Tworzę pokój…');
      void createRoom(password.value).catch(() => {
        create.disabled = false;
        create.textContent = t('Załóż pokój');
        notify(t('Nie udało się utworzyć pokoju. Sprawdź internet.'));
      });
    });
    const joinForm = h('form', { class: 'stack' },
      !invited && h('label', { class: 'field' }, h('span', {}, t('Kod pokoju')), code),
      h('button', { type: 'submit', class: 'primary' }, t('Dołącz do pokoju')));
    joinForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const c = code.value.trim().toUpperCase();
      if (c.length < 4) return notify(t('Wpisz kod pokoju.'));
      if (needNick()) join(c);
    });
    nick.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && code.value) {
        e.preventDefault();
        joinForm.requestSubmit();
      }
    });
    // Telefon: logo, dołączanie, lista gier. Komputer: gry po lewej, dołączanie zawsze pod ręką po prawej.
    return h('main', { class: 'page home' },
      h('header', { class: 'hero' },
        h('h1', {}, h('img', { src: `${import.meta.env.BASE_URL}logo.webp`, alt: 'Pyknijmy', width: 900, height: 253 })),
        h('p', {}, t('Gry imprezowe na telefony i komputery, do 15 osób. Bez kont i instalacji.'))),
      h('div', { class: 'stack enter' },
        h('section', { class: 'card stack' },
          invited && h('p', { class: 'center invited' }, t('🎉 Masz zaproszenie do pokoju. Wpisz nick i dołącz.')),
          h('label', { class: 'field' }, h('span', {}, t('Twój nick')), nick),
          joinForm,
          invited && h('button', { type: 'button', class: 'small', onClick: () => { invited = ''; screen = ''; home(); } }, t('To nie ten pokój')),
          h('details', { class: 'profile' }, h('summary', {}, t('🎨 Mój wygląd')), lookEditor(getLook(), saveLook))),
        !invited && h('section', { class: 'card stack' }, h('div', { class: 'muted center' }, t('albo załóż własny pokój')), create,
          h('details', {}, h('summary', {}, t('🔒 Pokój z hasłem')), password)),
        h('div', { class: 'row middle' }, settingsButton(),
          h('button', { type: 'button', class: 'small', lang: getLang() === 'pl' ? 'en' : 'pl', onClick: () => { setLang(getLang() === 'pl' ? 'en' : 'pl'); screen = ''; home(); } },
            getLang() === 'pl' ? 'English' : 'Polski'))),
      h('div', { class: 'shelf' }, GROUPS.map((group) => h('section', {},
        h('h2', {}, t(group.name)),
        h('ul', { class: 'catalog' }, group.games.map((id) => GAMES[id]).map((g) =>
          h('li', { class: g.theme },
            h('span', { class: 'game-icon emoji', 'aria-hidden': 'true' }, g.icon),
            h('strong', {}, g.name), h('span', {}, g.blurb), h('small', {}, t('od {n} graczy', g.minPlayers)))))))),
      h('footer', { class: 'muted center' }, 'Słownik: ',
        h('a', { href: 'https://sjp.pl/sl/growy/', target: '_blank', rel: 'noopener' }, 'SJP.PL'),
        ' (CC BY 4.0) · Font: Nunito (OFL) · ',
        h('a', { href: `${import.meta.env.BASE_URL}zrodla/` }, t('Źródła i autorzy zdjęć')), ' · © 2026 F4ntis'));
  }

  async function createRoom(password: string, snapshot?: RoomSnapshot): Promise<void> {
    let room: RoomHost | null = null;
    const peer = await createHostPeer((l) => room!.accept(l), snapshot?.roomCode, undefined, (online) =>
      notify(online ? 'Połączono z serwerem. Nowi gracze mogą dołączać.' : 'Brak łączności z serwerem: gra trwa, ale nowi gracze nie dołączą.'));
    room = new RoomHost(peer.code, password);
    if (snapshot) room.restore(snapshot);
    room.notice = notify;
    host = { room, peer };
    const local = room;
    session = new Session(peer.code, (handlers) => {
      // Lokalne łącze: ta sama serializacja co w sieci, dostarczanie w mikrozadaniu.
      const toClient: Link = {
        send: (m) => {
          const raw = JSON.stringify(m);
          queueMicrotask(() => handlers.onData(raw));
        },
        close: () => {}
      };
      const server = local.accept(toClient, true);
      return Promise.resolve({
        send: (m) => {
          const raw = JSON.stringify(m);
          queueMicrotask(() => server.onData(raw));
        },
        close: () => {}
      });
    }, true);
    attach(session);
    void keepAwake();
  }

  function join(code: string, password = ''): void {
    invited = '';
    leave();
    replaceRoute('#/lobby');
    session = new Session(code, (handlers) => connectToRoom(code, handlers), false, password);
    attach(session);
  }

  function attach(s: Session): void {
    if (!s.isHost) save('partyhub_last_room', s.roomCode);
    s.onChange = () => s === session && render(s);
    s.onReaction = (id, emoji) => s === session && react.show(s.state?.players.find((p) => p.id === id), emoji);
    s.onSuggestion = (id, gameId) => {
      const nick = s.state?.players.find((p) => p.id === id)?.nick;
      if (s === session && nick) notify(`💡 ${nick} proponuje: ${GAMES[gameId].name}`);
    };
    void s.start();
  }

  function render(s: Session): void {
    // Przed każdym wyjściem z funkcji: inaczej ekran błędu zostaje nieklikalny.
    root.classList.toggle('reconnecting', s.status === 'reconnecting');
    if (s.status === 'error') {
      screen = '';
      show('error', () => errorScreen(s.error ?? 'NETWORK', {
        home: () => home(),
        retry: () => join(s.roomCode),
        password: (value) => join(s.roomCode, value)
      }));
      return;
    }
    const state = s.state;
    if (s.status === 'connecting' || !state) {
      show('connecting', () => h('main', { class: 'page narrow' }, h('div', { class: 'card stack center' },
        h('div', { class: 'spinner' }), h('p', {}, 'Łączenie z pokojem...'), h('button', { onClick: () => home() }, 'Anuluj'))));
      return;
    }
    if (s.status === 'reconnecting') notify('Utracono połączenie. Próba powrotu...');

    if (state.phase === 'lobby') {
      replaceRoute('#/lobby');
      const joined = state.players.filter((p) => screen === 'lobby' && !known.has(p.id));
      if (joined.length) notify(`${joined.map((p) => p.nick).join(', ')} dołącza do pokoju 👋`);
      known = new Set(state.players.map((p) => p.id));
      show('lobby', () => (lobby = lobbyView(s, () => {
        if (!s.isHost) {
          save('partyhub_last_room', '');
          s.leaveRoom();
          session = null;
        }
        home();
      })).el);
      lobby!.update(state);
      return;
    }

    const id = state.settings.gameId;
    replaceRoute(`#/play/${id}`);
    if (state.phase === 'scoreboard') {
      screen = '';
      show('final', () => h('main', { class: 'page narrow stack' },
        confetti(),
        h('h1', { class: 'center' }, '🏆 Wyniki'),
        GAMES[id].score && podium(state.players, id),
        h('section', { class: 'card' }, GAMES[id].score ? rankingList(state.players, id) : h('p', { class: 'big' }, 'Koniec gry!')),
        s.isHost
          ? h('div', { class: 'row' },
              h('button', { class: 'primary', onClick: () => s.send({ type: 'START_GAME' }) }, 'Zagraj ponownie'),
              h('button', { onClick: () => s.send({ type: 'BACK_TO_LOBBY' }) }, 'Wróć do lobby'))
          : h('p', { class: 'center muted' }, 'Czekamy na Hosta…')));
      return;
    }

    show(`play:${id}`, () => {
      const view = GAMES[id].view();
      const board = scoreboard();
      const head = h('div');
      const timer = h('div', { class: 'timer', 'aria-label': 'Pozostały czas' });
      const fill = h('i');
      const bar = h('div', { class: 'timebar', 'aria-hidden': 'true' }, fill);
      let stageKey = '';
      let total = 1;
      game = { view, board, head, timer };
      const tickTimer = () => {
        const ms = s.remainingMs();
        const hidden = id === 'bomba-jklm' && s.state?.phase === 'playing';
        // Fazy „bez limitu” (Impostor na żywo) nie pokazują zegara.
        const endless = ms > 3_600_000;
        timer.hidden = bar.hidden = endless;
        const text = hidden ? '💣' : String(Math.ceil(ms / 1000));
        if (timer.textContent !== text) timer.textContent = text;
        const key = `${s.state?.roundId}:${(s.state?.gamePublic as { stage?: string } | null)?.stage}`;
        if (key !== stageKey) {
          stageKey = key;
          total = 1;
        }
        total = Math.max(total, ms);
        const urgent = !hidden && ms > 0 && ms < 5500 && s.state?.phase !== 'preload' && s.state?.phase !== 'reveal';
        timer.classList.toggle('urgent', urgent);
        bar.classList.toggle('urgent', urgent);
        bar.classList.toggle('unknown', hidden);
        fill.style.transform = `scaleX(${hidden ? 1 : ms / total})`;
        frame = requestAnimationFrame(tickTimer);
      };
      frame = requestAnimationFrame(tickTimer);
      const def = GAMES[id];
      return h('div', { class: `play play-${id} ${def.theme}` },
        h('header', { class: 'topbar' }, head, timer, bar),
        h('main', { class: 'page stack' },
          view.el,
          h('details', { class: 'card rules' }, h('summary', {}, 'Jak grać?'), h('ul', {}, def.rules.map((r) => h('li', {}, r))))),
        board.el);
    });

    const g = game!;
    g.view.el.classList.toggle('spectating', !!state.spectators?.includes(s.playerId));
    keyed(g.head, [state.roundIndex, state.totalRounds], () => [
      h('strong', {}, h('span', { class: 'emoji', 'aria-hidden': 'true' }, GAMES[id].icon), GAMES[id].name), h('div', { class: 'muted' }, state.totalRounds ? `${id === 'teleturniej' ? 'Pytanie' : id === 'bazgroly' ? 'Tura' : 'Runda'} ${state.roundIndex}/${state.totalRounds}` : id === 'szyfranci' ? 'Gra drużynowa' : `${id === 'popsauce-jklm' ? 'Pytanie' : 'Rozdanie'} ${state.roundIndex}`),
      h('div', { class: 'top-actions' }, settingsButton(),
        s.isHost && h('button', { class: 'small end-game', onClick: () => { if (confirm('Przerwać grę i wrócić do lobby?')) s.send({ type: 'BACK_TO_LOBBY' }); } }, 'Zakończ', h('span', { class: 'wide' }, ' grę')))
    ]);
    g.board.update(state.players, s.playerId, id);
    // Stan prywatny musi pochodzić z tej samej rundy co publiczny.
    if (s.privateState?.roundId !== state.roundId) return;
    const ctx: ViewContext = {
      me: s.playerId,
      isHost: s.isHost,
      state,
      priv: s.privateState.gamePrivate,
      remainingMs: () => s.remainingMs(),
      action: (a, p) => {
        s.action(a, p);
        if (!s.isHost) markSent(state.stateVersion);
      },
      imageReady: (roundId) => s.send({ type: 'IMAGE_READY', roundId }),
      draw: { send: (op) => s.sendDraw(op), subscribe: (listener) => s.onDraw(listener) }
    };
    if (sent && state.stateVersion !== sent.version) clearSent();
    g.view.update(ctx);
  }

  /* Gość czeka na odpowiedź Hosta: kliknięty przycisk od razu pokazuje, że akcja poszła. */
  let clicked: { button: Element; at: number } | null = null;
  let sent: { button: Element; version: number; timer: number } | null = null;
  document.addEventListener('click', (e) => {
    const button = (e.target as Element).closest?.('button');
    if (button) clicked = { button, at: performance.now() };
  }, true);
  function clearSent(): void {
    if (!sent) return;
    clearTimeout(sent.timer);
    sent.button.classList.remove('sending');
    sent = null;
  }
  function markSent(version: number): void {
    if (!clicked || performance.now() - clicked.at > 50) return;
    clearSent();
    clicked.button.classList.add('sending');
    // Odrzucona akcja nie zmienia stanu, więc znacznik schodzi też po czasie.
    sent = { button: clicked.button, version, timer: window.setTimeout(clearSent, 1500) };
  }

  let wakeHooked = false;
  async function keepAwake(): Promise<void> {
    const request = async () => {
      try {
        if (host && document.visibilityState === 'visible') await navigator.wakeLock?.request('screen');
      } catch {
        /* brak wsparcia lub odmowa */
      }
    };
    if (!wakeHooked) {
      wakeHooked = true;
      document.addEventListener('visibilitychange', () => void request());
    }
    await request();
  }

  /** Odświeżenie karty Hosta: pokój, gracze i wyniki wracają pod tym samym kodem. */
  function saveHost(): void {
    if (host) saveSnapshot(JSON.stringify(host.room.snapshot()));
  }
  window.addEventListener('pagehide', () => {
    if (!host) return;
    saveHost();
    host.peer.destroy();
  });
  // Powrót z pamięci „wstecz/dalej”: peer już nie istnieje, więc ładujemy stronę od nowa.
  window.addEventListener('pageshow', (e) => {
    if (e.persisted) location.reload();
  });
  window.addEventListener('beforeunload', (e) => {
    if (host) e.preventDefault();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') saveHost();
    else if (!host) session?.resume();
  });
  window.addEventListener('online', () => !host && session?.resume());

  // Link z zaproszeniem: z zapisanym nickiem wchodzimy od razu, bez niego pytamy tylko o nick.
  function route(): void {
    const { path, params } = parseRoute();
    const invite = path.startsWith('/j/') || params.has('code');
    const code = invite ? inviteCode(path, params) : '';
    if (session && code === session.roomCode) return replaceRoute('#/lobby');
    if (session && !invite && path !== '/') return;
    if (invite || path === '/') {
      saveSnapshot('');
      if (!code) {
        home();
        if (invite) notify('Ten link z zaproszeniem jest niepełny.');
        return;
      }
      if ((load('partyhub_nick') ?? '').trim().length >= 2) return join(code);
      invited = code;
      return home();
    }
    const snapshot = readSnapshot();
    if (snapshot) {
      show('restoring', () => h('main', { class: 'page narrow' }, h('div', { class: 'card stack center' },
        h('div', { class: 'spinner' }), h('p', {}, 'Przywracam pokój…'))));
      // Nieudana próba nie kasuje zapisu — Host sam decyduje, czy porzucić pokój.
      return void createRoom(snapshot.password, snapshot).catch(() => show('restore-failed', () =>
        h('main', { class: 'page narrow' }, h('div', { class: 'card stack center', role: 'alert' },
          h('p', { class: 'big' }, 'Nie udało się przywrócić pokoju.'),
          h('button', { class: 'primary', onClick: () => { screen = ''; route(); } }, 'Spróbuj ponownie'),
          h('button', { onClick: () => { saveSnapshot(''); home(); } }, 'Porzuć pokój')))));
    }
    // Odświeżenie karty gracza: wracamy do ostatnio zapamiętanego pokoju.
    const last = load('partyhub_last_room');
    if (last && load('partyhub_nick')) return join(last);
    home();
  }

  onRouteChange(route);
  route();
}

const HOST_KEY = 'pyknijmy_host';
function saveSnapshot(value: string): void {
  try {
    if (value) sessionStorage.setItem(HOST_KEY, value);
    else sessionStorage.removeItem(HOST_KEY);
  } catch {
    /* tryb prywatny */
  }
}
function readSnapshot(): RoomSnapshot | null {
  try {
    return JSON.parse(sessionStorage.getItem(HOST_KEY) ?? 'null') as RoomSnapshot | null;
  } catch {
    return null;
  }
}
