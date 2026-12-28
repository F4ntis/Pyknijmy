// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PROTOCOL_VERSION } from '../src/core/contracts';
import { ConnectError } from '../src/core/network';
import { RoomHost } from '../src/core/roomState';
import { Session } from '../src/core/session';

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('połączenia', () => {
  it('po utracie łącza próbuje coraz rzadziej, a powrót do karty wznawia po rezygnacji', async () => {
    vi.useFakeTimers();
    let attempts = 0;
    let drop = () => {};
    let up = true;
    const s = new Session('ABCDE', (handlers) => {
      attempts++;
      drop = handlers.onClose;
      return up ? Promise.resolve({ send: () => {}, close: () => {} }) : Promise.reject(new ConnectError('NETWORK'));
    }, false);
    await s.start();
    s.state = { roundId: 'r_00' } as never;
    up = false;
    drop();
    await vi.advanceTimersByTimeAsync(30_000);
    expect(s.status).toBe('reconnecting');
    await vi.advanceTimersByTimeAsync(200_000);
    expect(s.status).toBe('error');
    up = true;
    const before = attempts;
    s.resume();
    await vi.advanceTimersByTimeAsync(10);
    expect(attempts).toBe(before + 1);
    s.close();
  });

  it('Host po uśpieniu nie odłącza graczy od razu', () => {
    let now = 1000;
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    const room = new RoomHost('ABCDE');
    const link = { send: () => {}, close: () => {} };
    const hello = { type: 'HELLO', protocolVersion: PROTOCOL_VERSION, playerId: '11111111-1111-1111-1111-111111111111', sessionToken: 'x'.repeat(20), nick: 'Ala' };
    room.accept(link).onData(JSON.stringify(hello));
    const inner = room as unknown as { tick(): void; players: { connected: boolean }[] };
    now += 100;
    inner.tick();
    now += 60_000;
    inner.tick();
    expect(inner.players[0].connected).toBe(true);
    for (let i = 0; i < 300; i++) {
      now += 100;
      inner.tick();
    }
    expect(inner.players[0].connected).toBe(false);
    room.close();
  });
});
