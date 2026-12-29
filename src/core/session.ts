import { PROTOCOL_VERSION, type ClientMessage, type DrawOp, type ErrorCode, type GameId, type PrivatePlayerState, type PublicRoomState, type ServerMessage } from './contracts';
import { ConnectError, type ConnectFailure, type ConnectionHandlers, type Link } from './network';
import { getLook } from './profile';
import { identity, load, save } from './storage';
import { ClockSync, Deadline } from './timer';

export type SessionError = ErrorCode | ConnectFailure | 'KICKED';
export type SessionStatus = 'connecting' | 'connected' | 'reconnecting' | 'error';
const RETRY_S = [1, 2, 3, 5, 5, 8, 8, 10, 10, 15, 15, 20, 20];

export type Connector = (handlers: ConnectionHandlers) => Promise<Link>;

/** Strona klienta. Host używa tej samej klasy przez łącze lokalne. */
export class Session {
  status: SessionStatus = 'connecting';
  error: SessionError | null = null;
  state: PublicRoomState | null = null;
  privateState: PrivatePlayerState | null = null;
  readonly playerId: string;
  onChange: () => void = () => {};
  onReaction: (playerId: string, emoji: number) => void = () => {};
  onSuggestion: (playerId: string, gameId: GameId) => void = () => {};

  private link: Link | null = null;
  private clock = new ClockSync();
  private deadline = new Deadline();
  private heartbeat = 0;
  private closed = false;
  private retries = 0;
  private retryTimer = 0;
  /** Próby powrotu się wyczerpały (to nie to samo co zamknięcie pokoju przez Hosta). */
  private gaveUp = false;
  private unanswered = 0;
  private connecting = false;
  private syncRequested = false;
  private drawing: { roundId: string; ops: DrawOp[] } = { roundId: '', ops: [] };
  private drawListener: ((ops: DrawOp[], reset: boolean) => void) | null = null;

  constructor(
    readonly roomCode: string,
    private connector: Connector,
    readonly isHost: boolean,
    private password = ''
  ) {
    this.playerId = identity().playerId;
  }

  async start(): Promise<void> {
    if (this.connecting) return;
    this.connecting = true;
    try {
      await this.open();
    } finally {
      this.connecting = false;
    }
  }

  /** Po odblokowaniu telefonu, powrocie do karty albo odzyskaniu sieci. */
  resume(): void {
    if (this.closed || this.connecting) return;
    this.unanswered = 0;
    if (this.status === 'reconnecting') {
      // Nie czekamy do końca odstępu.
      clearTimeout(this.retryTimer);
      this.retries = 0;
      void this.start();
    } else if (this.status === 'error') {
      if (!this.gaveUp && this.error !== 'NETWORK' && this.error !== 'NAT_TIMEOUT') return;
      this.gaveUp = false;
      this.retries = 0;
      void this.start();
    } else this.ping();
  }

  private async open(): Promise<void> {
    this.status = this.state ? 'reconnecting' : 'connecting';
    this.error = null;
    this.onChange();
    try {
      const link = await this.connector({
        onData: (raw) => this.receive(raw),
        onClose: () => this.lost()
      });
      if (this.closed) return link.close();
      this.link = link;
      const color = load('partyhub_color');
      this.send({
        type: 'HELLO',
        protocolVersion: PROTOCOL_VERSION,
        ...identity(),
        nick: load('partyhub_nick') ?? 'Gracz',
        preferredColorIndex: color === null ? undefined : Number(color),
        password: this.password || undefined,
        look: getLook()
      });
      for (let i = 0; i < 5; i++) setTimeout(() => this.ping(), i * 120);
      clearInterval(this.heartbeat);
      this.unanswered = 0;
      // Host może zniknąć po cichu; liczymy pingi bez odpowiedzi (uśpiony telefon ich nie nalicza).
      this.heartbeat = window.setInterval(() => {
        if (!this.isHost && ++this.unanswered > 3) {
          this.link?.close();
          return this.lost();
        }
        this.ping();
      }, 5000);
    } catch (e) {
      if (this.closed) return;
      const reason = e instanceof ConnectError ? e.reason : 'NETWORK';
      // Ponawiamy po tej funkcji, żeby `connecting` było już zwolnione (retry ma opóźnienie).
      if (this.state) this.retry();
      else this.fail(reason);
    }
  }

  send(message: ClientMessage): void {
    this.link?.send(message);
  }

  action(action: string, payload?: unknown): void {
    if (this.state) this.send({ type: 'GAME_ACTION', roundId: this.state.roundId, action, payload });
  }

  sendDraw(op: DrawOp): void {
    if (this.state) this.send({ type: 'DRAW', roundId: this.state.roundId, op });
  }

  onDraw(listener: (ops: DrawOp[], reset: boolean) => void): () => void {
    this.drawListener = listener;
    if (this.drawing.roundId === this.state?.roundId) listener(this.drawing.ops, true);
    return () => (this.drawListener = null);
  }

  remainingMs(): number {
    return this.deadline.remaining();
  }

  /** Świadome wyjście: Host od razu usuwa gracza z listy. */
  leaveRoom(): void {
    if (this.closed) return;
    this.send({ type: 'LEAVE' });
    this.closed = true;
    clearInterval(this.heartbeat);
    const link = this.link;
    this.link = null;
    // Chwila na wysłanie wiadomości przed zamknięciem łącza.
    setTimeout(() => link?.close(), 300);
  }

  close(): void {
    this.closed = true;
    clearInterval(this.heartbeat);
    this.link?.close();
    this.link = null;
  }

  private ping(): void {
    this.send({ type: 'PING', clientSentAt: performance.now() });
  }

  private fail(error: SessionError): void {
    this.status = 'error';
    this.error = error;
    clearInterval(this.heartbeat);
    this.link?.close();
    this.link = null;
    this.onChange();
  }

  private lost(): void {
    if (this.closed || this.status === 'error') return;
    this.link = null;
    clearInterval(this.heartbeat);
    if (this.state) this.retry();
    else this.fail('NAT_TIMEOUT');
  }

  /** Rosnące odstępy, razem ok. 2 minut. */
  private retry(): void {
    if (this.retries >= RETRY_S.length) {
      this.gaveUp = true;
      return this.fail('HOST_CLOSED');
    }
    const wait = RETRY_S[this.retries++] * 1000;
    this.status = 'reconnecting';
    this.onChange();
    clearTimeout(this.retryTimer);
    this.retryTimer = window.setTimeout(() => {
      if (!this.closed) void this.start();
    }, wait);
  }

  private receive(raw: string): void {
    let msg: ServerMessage;
    try {
      msg = JSON.parse(raw) as ServerMessage;
    } catch {
      return;
    }
    switch (msg.type) {
      case 'WELCOME':
      case 'SYNC_FULL': {
        this.retries = 0;
        this.syncRequested = false;
        this.status = 'connected';
        this.privateState = msg.privateState;
        this.apply(msg.publicState);
        const me = msg.publicState.players.find((p) => p.id === this.playerId);
        if (me) {
          save('partyhub_nick', me.nick.replace(/ \d+$/, ''));
          save('partyhub_color', String(me.colorIndex));
        }
        break;
      }
      case 'STATE_PATCH': {
        const prev = this.state;
        if (prev && msg.stateVersion <= prev.stateVersion) return;
        if (prev && msg.stateVersion > prev.stateVersion + 1) {
          if (!this.syncRequested) this.send({ type: 'REQUEST_SYNC', lastVersion: prev.stateVersion });
          this.syncRequested = true;
          return;
        }
        this.apply(msg.publicState);
        break;
      }
      case 'PRIVATE_STATE':
        this.privateState = msg.privateState;
        break;
      case 'DRAW': {
        const reset = !!msg.reset || msg.roundId !== this.drawing.roundId;
        if (reset) this.drawing = { roundId: msg.roundId, ops: [] };
        this.drawing.ops.push(...msg.ops);
        // Widok czyści tablicę sam przy nowej rundzie; `reset` tylko przy pełnej historii.
        this.drawListener?.(msg.ops, !!msg.reset);
        return;
      }
      case 'GAME_FRAME':
        if (!this.state || this.state.roundId !== msg.roundId) return;
        this.state = { ...this.state, gamePublic: msg.gamePublic };
        break;
      case 'REACTION':
        this.onReaction(msg.playerId, msg.emoji);
        return;
      case 'SUGGESTION':
        this.onSuggestion(msg.playerId, msg.gameId);
        return;
      case 'PONG':
        this.unanswered = 0;
        this.clock.sample(msg.clientSentAt, msg.hostNow);
        return;
      case 'ERROR':
        if (['ROOM_FULL', 'VERSION_MISMATCH', 'INVALID_TOKEN', 'WRONG_PASSWORD', 'GAME_IN_PROGRESS'].includes(msg.code)) {
          this.fail(msg.code);
        }
        return;
      case 'ROOM_CLOSED':
        this.fail(msg.reason === 'KICKED' ? 'KICKED' : 'HOST_CLOSED');
        return;
    }
    this.onChange();
  }

  private apply(state: PublicRoomState): void {
    this.state = state;
    this.deadline.set(state.remainingMs - this.clock.latency());
  }
}
