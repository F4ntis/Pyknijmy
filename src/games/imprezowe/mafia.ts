import { chip, h, keyed } from '../../ui/dom';
import { BasePlugin, playerOf, points, shuffle, type GameDef, type GameView, type ViewContext } from '../common';

export const MAFIA_TIMES = { preload: 8000, night: 40_000, nightMin: 12_000, vote: 45_000, verdict: 7000 };
const NO_LIMIT = 86_400_000;

export type Role = 'mafia' | 'doctor' | 'detective' | 'civilian';
type Stage = 'preload' | 'night' | 'day' | 'vote' | 'verdict' | 'reveal' | 'scoreboard';
interface Dead {
  id: string;
  role: Role;
}
interface Pub {
  stage: Stage;
  day: number;
  participants: string[];
  alive: string[];
  dead: Dead[];
  /** Ofiara ostatniej nocy albo głosowania; null = nikt nie zginął. */
  last: Dead | null;
  voted: number;
  winner: 'town' | 'mafia' | null;
  roles: [string, Role][] | null;
}
interface Priv {
  role: Role | null;
  mates: string[];
  /** Mafia: typy wspólników. */
  matePicks: [string, string][];
  pick: string | null;
  checks: [string, boolean][];
}

/** 1 mafiozo na 5–7 graczy, 2 na 8–11, 3 od 12. */
export const mafiaCount = (players: number): number => Math.max(1, Math.floor(players / 4));

/** Najczęściej wskazany; `null` przy braku głosów. Remis: `onTie`. */
function top(votes: string[], onTie: (tied: string[]) => string | null): string | null {
  const n = new Map<string, number>();
  for (const v of votes) n.set(v, (n.get(v) ?? 0) + 1);
  const best = Math.max(0, ...n.values());
  const tied = [...n].filter(([, c]) => c === best).map(([id]) => id);
  return tied.length > 1 ? onTie(tied) : (tied[0] ?? null);
}

export class Mafia extends BasePlugin<Pub, Priv> {
  id = 'mafia' as const;
  private stage: Stage = 'preload';
  private participants: string[] = [];
  private roles = new Map<string, Role>();
  private alive = new Set<string>();
  private dead: Dead[] = [];
  private last: Dead | null = null;
  private day = 0;
  private picks = new Map<string, string>();
  private checks: [string, boolean][] = [];
  private winner: Pub['winner'] = null;

  protected setup(): void {
    this.startMatch(1);
  }

  private startMatch(round: number): void {
    this.admit();
    this.participants = this.present();
    if (round > this.rounds || this.participants.length < 5) return this.go('scoreboard');
    this.roundNo = round;
    const order = shuffle(this.participants);
    const mafia = mafiaCount(order.length);
    this.roles = new Map(order.map((id, i) => [id, i < mafia ? 'mafia' : i === mafia ? 'doctor' : i === mafia + 1 && order.length >= 6 ? 'detective' : 'civilian']));
    this.alive = new Set(this.participants);
    this.dead = [];
    this.last = null;
    this.day = 0;
    this.picks.clear();
    this.checks = [];
    this.winner = null;
    this.go('preload');
  }

  private go(stage: Stage): void {
    this.stage = stage;
    if (stage === 'scoreboard') this.setPhase('scoreboard');
    else if (stage === 'preload') this.setPhase('preload', MAFIA_TIMES.preload);
    else if (stage === 'night') {
      this.day++;
      this.picks.clear();
      this.setPhase('playing', MAFIA_TIMES.night);
    } else if (stage === 'day') this.setPhase('playing', this.settings.mafiaTalkSec * 1000);
    else if (stage === 'vote') {
      this.picks.clear();
      this.setPhase('voting', MAFIA_TIMES.vote);
    } else this.setPhase('reveal', stage === 'verdict' ? MAFIA_TIMES.verdict : NO_LIMIT);
  }

  onTimerEnd(): void {
    if (this.stage === 'preload') this.go('night');
    else if (this.stage === 'night') this.resolveNight();
    else if (this.stage === 'day') this.go('vote');
    else if (this.stage === 'vote') this.resolveVote();
    else if (this.stage === 'verdict') this.go('night');
  }

  private withRole(role: Role): string[] {
    return [...this.alive].filter((id) => this.roles.get(id) === role);
  }

  private kill(id: string | null): void {
    this.last = id ? { id, role: this.roles.get(id)! } : null;
    if (!id) return;
    this.alive.delete(id);
    this.dead.push(this.last!);
  }

  /** `true` = gra rozstrzygnięta. */
  private finished(): boolean {
    const mafia = this.withRole('mafia').length;
    if (mafia && mafia < this.alive.size - mafia) return false;
    this.winner = mafia ? 'mafia' : 'town';
    for (const [id, role] of this.roles) if ((role === 'mafia') === (this.winner === 'mafia')) this.award(id, { points: 1 });
    this.go('reveal');
    return true;
  }

  private resolveNight(): void {
    const target = top(this.withRole('mafia').flatMap((id) => this.picks.get(id) ?? []), (tied) => shuffle(tied)[0]);
    const saved = this.withRole('doctor').some((id) => this.picks.get(id) === target);
    this.kill(saved ? null : target);
    if (!this.finished()) this.go('day');
  }

  private resolveVote(): void {
    // Pusty wybór = „nikogo”.
    this.kill(top([...this.picks.values()], () => null) || null);
    if (!this.finished()) this.go('verdict');
  }

  /** Noc kończy się, gdy wszyscy z akcją wybrali, ale nie od razu — żeby tempo nic nie zdradzało. */
  private checkNight(): void {
    const actors = [...this.alive].filter((id) => this.roles.get(id) !== 'civilian' && !this.away.has(id));
    if (!actors.every((id) => this.picks.has(id))) return;
    const elapsed = MAFIA_TIMES.night - this.getRemainingMs();
    this.setPhase('playing', Math.min(this.getRemainingMs(), Math.max(1500, MAFIA_TIMES.nightMin - elapsed)));
  }

  private checkVote(): void {
    if ([...this.alive].every((id) => this.away.has(id) || this.picks.has(id))) this.resolveVote();
  }

  onPlayerAction(playerId: string, action: string, payload: unknown): boolean {
    const host = playerId === this.hostId;
    if (host && this.stage === 'reveal' && action === 'next') {
      this.startMatch(this.roundNo + 1);
      return true;
    }
    if (host && this.stage === 'day' && action === 'skip') {
      this.go('vote');
      return true;
    }
    if (!this.alive.has(playerId)) return false;
    const target = String((payload as { id?: unknown } | null)?.id ?? '');
    if (this.stage === 'vote' && action === 'vote') {
      if (target !== '' && (target === playerId || !this.alive.has(target))) return false;
      this.picks.set(playerId, target);
      this.checkVote();
      return true;
    }
    if (this.stage !== 'night' || action !== 'night' || !this.alive.has(target)) return false;
    const role = this.roles.get(playerId)!;
    if (role === 'civilian') return false;
    if (role === 'mafia' && this.roles.get(target) === 'mafia') return false;
    if (role === 'detective') {
      // Jedno sprawdzenie na noc.
      if (target === playerId || this.picks.has(playerId)) return false;
      this.checks.push([target, this.roles.get(target) === 'mafia']);
    }
    this.picks.set(playerId, target);
    this.checkNight();
    return true;
  }

  override onPlayerLeave(playerId: string): void {
    super.onPlayerLeave(playerId);
    if (this.stage === 'vote') this.checkVote();
    else if (this.stage === 'night') this.checkNight();
  }

  getPublicView(): Pub {
    return {
      stage: this.stage,
      day: this.day,
      participants: this.participants,
      alive: this.participants.filter((id) => this.alive.has(id)),
      dead: this.dead,
      last: this.last,
      // W nocy licznik zdradzałby, kto już działał.
      voted: this.stage === 'vote' ? this.picks.size : 0,
      winner: this.winner,
      roles: this.stage === 'reveal' ? [...this.roles] : null
    };
  }

  getPrivateView(playerId: string): Priv {
    const role = this.participants.includes(playerId) ? (this.roles.get(playerId) ?? null) : null;
    const mates = role === 'mafia' ? this.participants.filter((id) => id !== playerId && this.roles.get(id) === 'mafia') : [];
    return {
      role,
      mates,
      matePicks: this.stage === 'night' ? mates.flatMap((id) => (this.picks.has(id) ? [[id, this.picks.get(id)!] as [string, string]] : [])) : [],
      pick: this.picks.get(playerId) ?? null,
      checks: role === 'detective' ? this.checks : []
    };
  }
}

const ROLES: Record<Role, { name: string; icon: string; task: string }> = {
  mafia: { name: 'Mafia', icon: '🔪', task: 'W nocy wybieracie ofiarę. W dzień udawajcie niewinnych.' },
  doctor: { name: 'Lekarz', icon: '💉', task: 'W nocy ratujesz jedną osobę (możesz siebie).' },
  detective: { name: 'Detektyw', icon: '🔎', task: 'W nocy sprawdzasz, czy ktoś należy do mafii.' },
  civilian: { name: 'Mieszkaniec', icon: '🏠', task: 'Znajdź mafię i wygłosuj ją w dzień.' }
};
const NIGHT_ASK: Partial<Record<Role, string>> = { mafia: 'Kogo atakujecie?', doctor: 'Kogo ratujesz?', detective: 'Kogo sprawdzasz?' };

/** Rola widoczna tylko podczas przytrzymania — w nocy ktoś może zerkać w ekran. */
function roleCard(priv: Priv, nick: (id: string) => string): HTMLElement {
  const cover = () => h('div', {}, '👁️ Przytrzymaj, aby zobaczyć rolę');
  const content = h('div', { class: 'center' }, cover());
  const card = h('button', { class: 'card secret', type: 'button' }, content);
  const show = () => {
    const r = ROLES[priv.role!];
    content.replaceChildren(
      h('div', { class: 'word' }, `${r.icon} ${r.name}`),
      h('div', { class: 'muted' }, r.task),
      ...(priv.mates.length ? [h('div', {}, `Wspólnicy: ${priv.mates.map(nick).join(', ')}`)] : []),
      ...priv.checks.map(([id, bad]) => h('div', {}, `${nick(id)}: ${bad ? '🔪 mafia' : '✔ nie mafia'}`)));
  };
  const hide = () => content.replaceChildren(cover());
  card.addEventListener('pointerdown', show);
  for (const ev of ['pointerup', 'pointerleave', 'pointercancel', 'blur']) card.addEventListener(ev, hide);
  card.addEventListener('keydown', (e) => (e.key === ' ' || e.key === 'Enter') && show());
  card.addEventListener('keyup', hide);
  card.addEventListener('contextmenu', (e) => e.preventDefault());
  return card;
}

function view(): GameView {
  const el = h('div', { class: 'stack' });
  const render = (ctx: ViewContext) => {
    const pub = ctx.state.gamePublic as Pub;
    const priv = ctx.priv as Priv;
    const nick = (id: string) => playerOf(ctx.state, id)?.nick ?? '—';
    const alive = pub.alive.includes(ctx.me);
    const choose = (ids: string[], action: string, note?: (id: string) => string) =>
      h('div', { class: 'grid' }, ids.map((id) =>
        h('button', { type: 'button', class: priv.pick === id ? 'selected' : '', onClick: () => ctx.action(action, { id }) },
          chip(playerOf(ctx.state, id)), note?.(id) ? h('small', {}, ` ${note(id)}`) : null)));
    const graves = pub.dead.length > 0 && h('p', { class: 'center muted' }, `Nie żyją: ${pub.dead.map((d) => `${nick(d.id)} (${ROLES[d.role].name})`).join(', ')}`);
    const mine = priv.role ? roleCard(priv, nick) : h('p', { class: 'center' }, 'Obserwujesz tę grę.');
    keyed(el, [ctx.state.roundId, pub, priv, ctx.isHost, pub.participants.map(nick)], () => {
      if (pub.stage === 'preload') return [h('p', { class: 'big' }, 'Sprawdź swoją rolę'), mine];
      if (pub.stage === 'night') {
        const ask = priv.role && alive ? NIGHT_ASK[priv.role] : undefined;
        const targets = priv.role === 'mafia'
          ? pub.alive.filter((id) => id !== ctx.me && !priv.mates.includes(id))
          : priv.role === 'detective' ? pub.alive.filter((id) => id !== ctx.me) : pub.alive;
        return [
          h('p', { class: 'big' }, `🌙 Noc ${pub.day} — nie zdradzaj się`),
          mine,
          ask
            ? h('div', { class: 'card stack' }, h('strong', {}, ask),
                choose(targets, 'night', (id) => priv.matePicks.filter(([, t]) => t === id).map(([m]) => `← ${nick(m)}`).join(' ')))
            : h('p', { class: 'center muted' }, alive ? 'Miasto śpi…' : 'Nie żyjesz — nie podpowiadaj.'),
          graves
        ];
      }
      if (pub.stage === 'day' || pub.stage === 'vote') {
        const news = pub.last ? `Tej nocy ginie ${nick(pub.last.id)} — ${ROLES[pub.last.role].name}.` : 'Tej nocy nikt nie zginął.';
        return [
          h('p', { class: 'big' }, pub.stage === 'day' ? `☀️ Dzień ${pub.day}: dyskutujcie` : '🗳️ Kogo wyrzucacie?'),
          pub.stage === 'day' && h('p', { class: 'center' }, news),
          mine,
          pub.stage === 'vote' && alive && h('div', { class: 'card stack' },
            choose(pub.alive.filter((id) => id !== ctx.me), 'vote'),
            h('button', { type: 'button', class: priv.pick === '' ? 'selected' : '', onClick: () => ctx.action('vote', { id: '' }) }, 'Nikogo')),
          pub.stage === 'vote' && h('p', { class: 'center muted' }, `Oddane głosy: ${pub.voted}/${pub.alive.length}`),
          !alive && priv.role && h('p', { class: 'center muted' }, 'Nie żyjesz — nie podpowiadaj.'),
          pub.stage === 'day' && ctx.isHost && h('button', { type: 'button', onClick: () => ctx.action('skip') }, 'Przejdź do głosowania'),
          graves
        ];
      }
      if (pub.stage === 'verdict') {
        return [
          h('p', { class: 'big' }, pub.last ? `Wyrzucacie: ${nick(pub.last.id)}` : 'Nikt nie odpada'),
          pub.last && h('p', { class: 'center' }, `To był(a): ${ROLES[pub.last.role].icon} ${ROLES[pub.last.role].name}`)
        ];
      }
      return [
        h('p', { class: 'big' }, pub.winner === 'mafia' ? '🔪 Wygrywa mafia' : '🎉 Wygrywa miasto'),
        h('ul', { class: 'list' }, (pub.roles ?? []).map(([id, role]) => h('li', {}, chip(playerOf(ctx.state, id)), ` ${ROLES[role].icon} ${ROLES[role].name}`))),
        ctx.isHost && h('button', { type: 'button', class: 'primary', onClick: () => ctx.action('next') }, 'Dalej')
      ];
    });
  };
  return { el, update: render };
}

export const mafia: GameDef = {
  id: 'mafia',
  name: 'Mafia',
  blurb: 'Nocą giną mieszkańcy, w dzień szukacie winnych.',
  icon: '🔪',
  theme: 'g-mafia',
  score: points,
  rules: ['Noc: mafia wybiera ofiarę, lekarz ratuje, detektyw sprawdza.', 'Dzień: rozmawiacie na żywo, potem głosujecie na telefonach. Remis = nikt nie odpada.', 'Miasto wygrywa, gdy wyłapie mafię; mafia, gdy jest ich tylu co reszty.'],
  minPlayers: 5,
  defaultRounds: 1,
  defaultCategories: [],
  load: async () => null,
  create: () => new Mafia(),
  view
};
