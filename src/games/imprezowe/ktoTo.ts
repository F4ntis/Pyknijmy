import { chip, h, keyed, textInput } from '../../ui/dom';
import { BasePlugin, dataUrl, fetchJson, playerOf, points, shuffle, type GameDef, type GameView, type ViewContext } from '../common';
import { imageUrls } from '../wiedza/popsauce';
import { TEAM_NAMES, teamsOf } from '../teams';

/** Gra toczy się przy stole lub przez rozmowę — bez zegara. */
const NO_LIMIT = 86_400_000;
export const BOARD_SIZE = 24;

// Najpierw zestawy ze zdjęciami, potem grafiki z gier i komiksów.
export const KTO_SETS = [
  ['owoce', '🍎 Owoce i warzywa'],
  ['zwierzaki', '🐾 Zwierzaki'],
  ['rasy', '🐶 Psy i koty'],
  ['zabytki', '🏰 Zabytki'],
  ['kosmos', '🪐 Kosmos'],
  ['dinozaury', '🦖 Dinozaury'],
  ['gry', '🕹️ Gry komputerowe'],
  ['brainrot', '🧠 Brainrot'],
  ['minecraft', '⛏️ Minecraft'],
  ['pokemony', '⚡ Pokémony'],
  ['superbohaterowie', '🦸 Superbohaterowie'],
  ['postacie_z_gier', '🎮 Postacie z gier'],
  ['lol', '⚔️ League of Legends'],
  ['dota', '🛡️ Dota 2'],
  ['flagi', '🏳️ Flagi'],
  ['marki', '🏷️ Marki']
] as const;

export interface Card {
  name: string;
  emoji?: string;
  /** Adres https albo plik w public/data/. */
  img?: string;
}

interface Pub {
  stage: 'play' | 'reveal' | 'scoreboard';
  cards: Card[];
  teams: [string[], string[]];
  turn: 0 | 1;
  log: { team: 0 | 1; text: string; yes: boolean | null }[];
  /** Po zakończeniu rundy: obie sekretne karty i wynik. */
  result: { winner: 0 | 1; guess: number; correct: boolean; secrets: [number, number] } | null;
}
interface Priv {
  team: 0 | 1 | null;
  /** Karta mojej drużyny — zgaduje ją przeciwnik. */
  mine: number | null;
}

export class KtoTo extends BasePlugin<Pub, Priv> {
  id = 'kto-to' as const;
  private all: Card[] = [];
  private cards: Card[] = [];
  private teams: [string[], string[]] = [[], []];
  private secrets: [number, number] = [0, 1];
  private turn: 0 | 1 = 0;
  private log: Pub['log'] = [];
  private result: Pub['result'] = null;
  private stage: Pub['stage'] = 'play';

  protected setup(pool: unknown): void {
    this.all = pool as Card[];
    this.startRound(1);
  }

  private startRound(round: number): void {
    this.admit();
    const playing = this.present();
    if (round > this.rounds || playing.length < 2) {
      this.stage = 'scoreboard';
      return this.setPhase('scoreboard');
    }
    this.roundNo = round;
    this.teams = teamsOf(playing, this.settings).teams;
    // Ręczny wybór mógł wrzucić wszystkich do jednej drużyny.
    for (const t of [0, 1] as const) if (!this.teams[t].length) this.teams[t].push(this.teams[t ? 0 : 1].pop()!);
    this.cards = shuffle(this.all).slice(0, BOARD_SIZE);
    const [a, b] = shuffle(this.cards.map((_, i) => i));
    this.secrets = [a, b];
    this.turn = ((round - 1) % 2) as 0 | 1;
    this.log = [];
    this.result = null;
    this.stage = 'play';
    this.setPhase('playing', NO_LIMIT);
  }

  onTimerEnd(): void {}

  private teamOf(id: string): 0 | 1 | null {
    return this.teams[0].includes(id) ? 0 : this.teams[1].includes(id) ? 1 : null;
  }

  onPlayerAction(playerId: string, action: string, payload: unknown): boolean {
    if (this.stage === 'reveal' && action === 'next' && playerId === this.hostId) {
      this.startRound(this.roundNo + 1);
      return true;
    }
    const team = this.teamOf(playerId);
    if (this.stage !== 'play' || team === null) return false;
    const data = (payload ?? {}) as { text?: unknown; yes?: unknown; card?: unknown };
    const open = this.log.at(-1)?.yes === null ? this.log.at(-1)! : null;
    if (action === 'answer') {
      if (team === this.turn || !open || typeof data.yes !== 'boolean') return false;
      open.yes = data.yes;
      return true;
    }
    if (team !== this.turn) return false;
    if (action === 'ask') {
      const text = String(data.text ?? '').trim().slice(0, 80);
      if (!text || open) return false;
      this.log.push({ team, text, yes: null });
      return true;
    }
    if (action === 'end') {
      this.turn = team ? 0 : 1;
      if (open) this.log.pop();
      return true;
    }
    if (action !== 'guess' || !Number.isInteger(data.card) || !this.cards[data.card as number]) return false;
    const correct = data.card === this.secrets[team ? 0 : 1];
    const winner = correct ? team : team ? 0 : 1;
    this.result = { winner, guess: data.card as number, correct, secrets: this.secrets };
    for (const id of this.teams[winner]) this.award(id, { points: 1 });
    this.stage = 'reveal';
    this.setPhase('reveal', NO_LIMIT);
    return true;
  }

  getPublicView(): Pub {
    return { stage: this.stage, cards: this.cards, teams: this.teams, turn: this.turn, log: this.log.slice(-6), result: this.result };
  }

  getPrivateView(playerId: string): Priv {
    const team = this.teamOf(playerId);
    return { team, mine: team === null ? null : this.secrets[team] };
  }
}

export function picture(card: Card): HTMLElement {
  // Karta obrazkowa bez wczytanego zdjęcia pokazuje inicjał, nie emotkę.
  const fallback = () => card.emoji
    ? h('span', { class: 'kto-emoji emoji', 'aria-hidden': 'true' }, card.emoji)
    : h('span', { class: 'kto-missing', 'aria-hidden': 'true' }, card.name.charAt(0));
  if (!card.img) return fallback();
  const src = card.img.startsWith('https://') || card.img.startsWith('wp:') ? card.img : dataUrl(card.img);
  const image = (url: string) => {
    const img = h('img', { class: 'kto-img', src: url, alt: '', loading: 'lazy', referrerpolicy: 'no-referrer' });
    img.addEventListener('error', () => img.replaceWith(fallback()));
    return img;
  };
  if (!card.img.startsWith('wp:')) return image(src);
  const placeholder = fallback();
  void imageUrls(card.img, true).then(([url]) => url && placeholder.replaceWith(image(url)));
  return placeholder;
}

function view(): GameView {
  const info = h('div', { class: 'stack' });
  const board = h('div', { class: 'kto-board' });
  const question = textInput({ maxlength: 80, placeholder: 'Pytanie na tak/nie…', 'aria-label': 'Pytanie' });
  const ask = h('form', { class: 'row answer' }, question, h('button', { class: 'primary', type: 'submit' }, 'Zapytaj'));
  const actions = h('div', { class: 'stack' });
  const el = h('div', { class: 'stack' }, info, ask, board, actions);
  const down = new Set<number>(); // skreślone karty — tylko na tym telefonie
  let guessing = false;
  let armed = -1;
  let round = '';
  let ctx: ViewContext;

  ask.addEventListener('submit', (e) => {
    e.preventDefault();
    if (!question.value.trim()) return;
    ctx.action('ask', { text: question.value.trim() });
    question.value = '';
  });

  const draw = () => {
    const pub = ctx.state.gamePublic as Pub;
    const priv = ctx.priv as Priv;
    const myTurn = pub.stage === 'play' && priv.team === pub.turn;
    const open = pub.log.at(-1)?.yes === null ? pub.log.at(-1)! : null;
    if (!myTurn) guessing = false;
    const names = pub.teams.map((t) => t.map((id) => playerOf(ctx.state, id)?.nick));
    ask.hidden = !myTurn || !!open;

    keyed(info, [ctx.state.roundId, pub.stage, pub.turn, pub.log, pub.result, priv, names], () => {
      const card = (i: number, label: string) => h('div', { class: 'card stack center kto-secret' }, h('span', { class: 'muted' }, label), picture(pub.cards[i]), h('strong', {}, pub.cards[i].name));
      if (pub.stage === 'reveal') {
        const r = pub.result!;
        return [
          h('p', { class: 'big' }, `${r.correct ? '🎉' : '🙈'} Wygrywają ${TEAM_NAMES[r.winner]}`),
          h('p', { class: 'center' }, `${TEAM_NAMES[pub.turn]} strzelali: ${pub.cards[r.guess].name} — ${r.correct ? 'trafione' : 'pudło'}.`),
          h('div', { class: 'row kto-secrets' }, r.secrets.map((s, t) => card(s, TEAM_NAMES[t])))
        ];
      }
      return [
        h('p', { class: 'big' }, myTurn ? 'Wasz ruch — pytajcie' : `Ruch: ${TEAM_NAMES[pub.turn]}`),
        h('div', { class: 'row kto-teams' }, pub.teams.map((t, i) =>
          h('div', { class: `card stack center${i === pub.turn ? ' selected' : ''}` }, h('strong', {}, TEAM_NAMES[i]), t.map((id) => chip(playerOf(ctx.state, id)))))),
        priv.mine !== null ? card(priv.mine, 'Wasza tajna karta (przeciwnik zgaduje)') : h('p', { class: 'center' }, 'Obserwujesz tę rundę.'),
        pub.log.length > 0 && h('ul', { class: 'list' }, pub.log.map((q) =>
          h('li', {}, h('strong', {}, `${TEAM_NAMES[q.team]}: `), `${q.text} → `, q.yes === null ? '…' : q.yes ? 'TAK' : 'NIE'))),
        open && priv.team !== null && priv.team !== pub.turn && h('div', { class: 'row' },
          h('button', { type: 'button', class: 'primary', onClick: () => ctx.action('answer', { yes: true }) }, '👍 Tak'),
          h('button', { type: 'button', onClick: () => ctx.action('answer', { yes: false }) }, '👎 Nie'))
      ];
    });

    board.hidden = pub.stage !== 'play';
    board.classList.toggle('guessing', guessing);
    keyed(board, [ctx.state.roundId, pub.cards, [...down], guessing, armed], () => pub.cards.map((c, i) =>
      h('button', {
        type: 'button',
        class: `kto-card${down.has(i) ? ' down' : ''}${armed === i ? ' selected' : ''}`,
        'aria-pressed': String(down.has(i)),
        onClick: () => {
          if (!guessing) {
            if (!down.delete(i)) down.add(i);
          } else if (armed === i) {
            guessing = false;
            armed = -1;
            ctx.action('guess', { card: i });
          } else armed = i; // dwa stuknięcia, żeby nie strzelić przypadkiem
          draw();
        }
      }, picture(c), h('span', {}, armed === i ? 'Na pewno?' : c.name))));

    keyed(actions, [pub.stage, myTurn, guessing, ctx.isHost], () => {
      if (pub.stage === 'reveal') {
        return [ctx.isHost ? h('button', { type: 'button', class: 'primary', onClick: () => ctx.action('next') }, 'Następna runda') : h('p', { class: 'center muted' }, 'Host rozpocznie kolejną rundę.')];
      }
      return [
        h('p', { class: 'center muted' }, guessing ? 'Stuknij dwa razy w kartę przeciwnika. Pudło = przegrana!' : 'Stuknij kartę, żeby ją skreślić (tylko u Ciebie).'),
        myTurn && h('div', { class: 'row' },
          h('button', { type: 'button', onClick: () => { guessing = !guessing; armed = -1; draw(); } }, guessing ? 'Anuluj zgadywanie' : '🎯 Zgaduję!'),
          h('button', { type: 'button', class: 'primary', onClick: () => ctx.action('end') }, 'Koniec tury'))
      ];
    });
  };

  return {
    el,
    update(next) {
      ctx = next;
      if (round !== ctx.state.roundId) {
        round = ctx.state.roundId;
        down.clear();
        guessing = false;
        armed = -1;
      }
      draw();
    }
  };
}

export async function loadCards(set: string, limit = BOARD_SIZE): Promise<Card[]> {
  if (set === 'pokemony' || set === 'superbohaterowie' || set === 'postacie_z_gier') {
    const file = await fetchJson<{ items: { answer: string; pokemon?: number; remote?: string }[] }>(`popsauce/${set}.json`);
    const raw = 'https://raw.githubusercontent.com/';
    const cards = file.items.map((it) => ({
      name: it.answer,
      img: it.pokemon
        ? `${raw}PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${it.pokemon}.png`
        : it.remote?.startsWith('amiibo:') ? `${raw}N3evin/AmiiboAPI/master/images/icon_${it.remote.slice(7)}.png`
        : it.remote?.startsWith('hero:') ? `${raw}akabab/superhero-api/master/api/images/md/${it.remote.slice(5)}` : undefined
    }));
    return shuffle(cards.filter((c) => c.img)).slice(0, limit);
  }
  const file = await fetchJson<{ sets: Record<string, Card[]> }>('kto-to.json');
  return file.sets[set] ?? file.sets.minecraft;
}

export const ktoTo: GameDef = {
  id: 'kto-to',
  name: 'Zgadnij kto to?',
  blurb: 'Dwie drużyny, 24 karty i pytania na tak/nie.',
  icon: '❓',
  theme: 'g-ktoto',
  score: points,
  rules: ['Każda drużyna dostaje tajną kartę.', 'W swojej turze zadajecie pytanie na tak/nie (na głos albo w polu) i skreślacie karty.', 'Zgadnięcie karty przeciwnika wygrywa, pudło przegrywa.'],
  minPlayers: 2,
  defaultRounds: 3,
  defaultCategories: [],
  load: (s) => loadCards(s.ktoSet),
  create: () => new KtoTo(),
  view
};
