// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PROTOCOL_VERSION, type ServerMessage } from '../src/core/contracts';
import { RoomHost } from '../src/core/roomState';

const rooms: RoomHost[] = [];
afterEach(() => rooms.splice(0).forEach((r) => r.close()));

function room(password = '') {
  const r = new RoomHost('ABCDE', password);
  rooms.push(r);
  return r;
}
const uuid = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
function join(r: Host, n: number, extra: Record<string, unknown> = {}, isHost = false) {
  const got: ServerMessage[] = [];
  const handlers = r.accept({ send: (m) => got.push(m as ServerMessage), close: () => {} }, isHost);
  const send = (m: unknown) => handlers.onData(JSON.stringify(m));
  send({ type: 'HELLO', protocolVersion: PROTOCOL_VERSION, playerId: uuid(n), sessionToken: `token-token-token-${n}`, nick: `Gracz${n}`, ...extra });
  const welcome = got.find((m) => m.type === 'WELCOME') as Extract<ServerMessage, { type: 'WELCOME' }> | undefined;
  return { got, send, handlers, welcome };
}

describe('dołączanie i powrót', () => {
  it('wpuszcza gracza i sprawdza hasło', () => {
    const r = room('tajne');
    join(r, 1, {}, true);
    expect(join(r, 2, { password: 'złe' }).welcome).toBeUndefined();
    expect(join(r, 2, { password: 'tajne' }).welcome?.publicState.players).toHaveLength(2);
  });

  it('po rozłączeniu wraca na to samo miejsce, a z cudzym tokenem nie', () => {
    const r = room();
    join(r, 1, {}, true);
    const first = join(r, 2);
    first.handlers.onClose();
    expect(join(r, 2, { sessionToken: 'obcy-token-obcy-token' }).welcome).toBeUndefined();
    const back = join(r, 2).welcome!.publicState.players;
    expect(back).toHaveLength(2);
    expect(back[1]).toMatchObject({ nick: 'Gracz2', connected: true });
  });

  it('po odświeżeniu Hosta zachowuje graczy, hasło i kod', () => {
    const old = room('tajne');
    join(old, 1, {}, true);
    join(old, 2, { password: 'tajne' });
    const saved = JSON.parse(JSON.stringify(old.snapshot()));
    const fresh = room(saved.password);
    fresh.restore(saved);
    const host = join(fresh, 1, {}, true).welcome!.publicState;
    expect(host.roomCode).toBe('ABCDE');
    expect(host.players.map((p) => p.connected)).toEqual([true, false]);
    expect(join(fresh, 2).welcome?.publicState.players).toHaveLength(2);
  });

  it('spóźniony gracz wchodzi w trakcie gry jako widz', async () => {
    const r = room();
    const host = join(r, 1, {}, true);
    join(r, 2);
    join(r, 3);
    host.send({ type: 'UPDATE_SETTINGS', settings: { gameId: 'poker-holdem' } });
    host.send({ type: 'START_GAME' });
    await vi.waitFor(() => expect(host.got.some((m) => m.type === 'PRIVATE_STATE')).toBe(true));
    const late = join(r, 4);
    expect(late.welcome?.publicState.phase).not.toBe('lobby');
    expect(late.welcome?.publicState.spectators).toContain(uuid(4));
  });
});
