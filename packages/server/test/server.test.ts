import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { WebSocket } from 'ws';
import { createGameServer } from '../src/index.js';

function listenServer(handle: ReturnType<typeof createGameServer>): Promise<number> {
  return new Promise((resolve) => {
    handle.server.listen(0, '127.0.0.1', () => {
      const addr = handle.server.address();
      resolve(typeof addr === 'object' && addr ? addr.port : 0);
    });
  });
}

function connectWs(url: string): Promise<{ ws: WebSocket; first: any }> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    ws.once('error', reject);
    ws.once('message', (data) => {
      resolve({ ws, first: JSON.parse(data.toString('utf8')) });
    });
  });
}

function nextMessage(ws: WebSocket): Promise<any> {
  return new Promise((resolve) => {
    ws.once('message', (data) => resolve(JSON.parse(data.toString('utf8'))));
  });
}

describe('Сервер «Шакала»', () => {
  const cleanups: Array<() => Promise<void>> = [];

  afterEach(async () => {
    while (cleanups.length) {
      await cleanups.pop()!();
    }
  });

  it('полный сетевой цикл: комнаты, WS, зритель, переподключение, рестарт и платформа', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'jackal-srv-'));
    const secret = 'test-platform-secret';
    let srv = createGameServer({ dir, secret, publicURL: 'http://localhost:3013' });
    cleanups.push(async () => {
      await srv.close();
      rmSync(dir, { recursive: true, force: true });
    });

    const port = await listenServer(srv);
    const base = `http://127.0.0.1:${port}`;

    // 1. /health и /games/jackal/create
    const health = await fetch(`${base}/health`);
    expect(health.status).toBe(200);
    expect(await health.json()).toEqual({ ok: true });

    const created = await fetch(`${base}/games/jackal/create`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ numPlayers: 2 }),
    });
    expect(created.status).toBe(200);
    const { matchID } = (await created.json()) as { matchID: string };
    expect(matchID).toMatch(/^[a-f0-9]{16}$/);

    // 2. Занимаем места
    const seat0Res = await fetch(`${base}/api/${matchID}/seat`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ seat: 0, name: 'Аня', color: 'red' }),
    });
    const seat0 = (await seat0Res.json()) as { key: string };
    expect(seat0Res.status).toBe(200);

    const seat1Res = await fetch(`${base}/api/${matchID}/seat`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ seat: 1, name: 'Боря', color: 'yellow' }),
    });
    const seat1 = (await seat1Res.json()) as { key: string };
    expect(seat1Res.status).toBe(200);

    // 3. Подключаем двух игроков и зрителя по WebSocket
    const c0 = await connectWs(`ws://127.0.0.1:${port}/ws?match=${matchID}&key=${seat0.key}`);
    const c1 = await connectWs(`ws://127.0.0.1:${port}/ws?match=${matchID}&key=${seat1.key}`);
    const watcher = await connectWs(`ws://127.0.0.1:${port}/ws?match=${matchID}`);

    expect(c0.first.seat).toBe(0);
    expect(c1.first.seat).toBe(1);
    expect(watcher.first.seat).toBeNull();

    // Хозяин запускает партию
    const waitStart0 = nextMessage(c0.ws);
    const waitStart1 = nextMessage(c1.ws);
    const waitStartW = nextMessage(watcher.ws);
    const startRes = await fetch(`${base}/api/${matchID}/start`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${seat0.key}` },
      body: JSON.stringify({}),
    });
    expect(startRes.status).toBe(200);

    const [s0, s1, sw] = await Promise.all([waitStart0, waitStart1, waitStartW]);
    expect(s0.game.currentSeat).toBe(0);
    expect(s1.game.legalActions.length).toBe(0);
    expect(sw.game.legalActions.length).toBe(0);
    // Скрытые клетки скрыты для всех и для зрителя
    for (const tile of Object.values(sw.game.tiles) as any[]) {
      expect(tile.closed).toBe(true);
      expect(tile.kind).toBeUndefined();
    }

    // 4. Игрок 0 делает ход по WS
    const waitMove1 = nextMessage(c1.ws);
    const waitMoveW = nextMessage(watcher.ws);
    const waitMove0 = nextMessage(c0.ws);
    c0.ws.send(
      JSON.stringify({
        type: 'action',
        revision: s0.revision,
        action: { type: 'move', pirate: 0, to: [1, 6], withCoin: false },
      }),
    );
    const [move0, move1, moveW] = await Promise.all([waitMove0, waitMove1, waitMoveW]);
    let m0 = move0;
    let m1 = move1;
    let mw = moveW;

    // Клетка (1,6) может оказаться стрелкой, конём или самолётом —
    // тогда сначала завершаем обязательный выбор, чтобы проверить передачу хода.
    if (m0.game.pending) {
      const next0 = nextMessage(c0.ws);
      const next1 = nextMessage(c1.ws);
      const nextW = nextMessage(watcher.ws);
      const to = m0.game.pending.options[0];
      c0.ws.send(
        JSON.stringify({
          type: 'action',
          revision: m0.revision,
          action: { type: 'choose', to },
        }),
      );
      [m0, m1, mw] = await Promise.all([next0, next1, nextW]);
    }

    expect(m0.game.currentSeat).toBe(1);
    expect(m1.game.tiles['1,6'].closed).toBe(false);
    expect(mw.game.tiles['1,6'].closed).toBe(false);
    expect(m0.canUndo).toBe(true);

    // 5. Переподключение игрока 0
    c0.ws.close();
    const c0Re = await connectWs(`ws://127.0.0.1:${port}/ws?match=${matchID}&key=${seat0.key}`);
    expect(c0Re.first.revision).toBe(m0.revision);
    expect(c0Re.first.game.currentSeat).toBe(1);
    c0Re.ws.close();
    c1.ws.close();
    watcher.ws.close();

    // 6. Перезапуск сервера: партия переживает рестарт
    await srv.close();
    srv = createGameServer({ dir, secret, publicURL: 'http://localhost:3013' });
    const port2 = await listenServer(srv);
    const base2 = `http://127.0.0.1:${port2}`;

    const metaRes = await fetch(`${base2}/games/jackal/${matchID}`);
    expect(metaRes.status).toBe(200);
    const meta = (await metaRes.json()) as any;
    expect(meta.players.map((p: any) => p.name)).toEqual(['Аня', 'Боря']);

    const viewAfterRestart = await fetch(`${base2}/api/${matchID}/view`, {
      headers: { authorization: `Bearer ${seat0.key}` },
    });
    const viewJson = (await viewAfterRestart.json()) as any;
    expect(viewJson.revision).toBe(m0.revision);
    expect(viewJson.game.tiles['1,6'].closed).toBe(false);

    // 7. Маршруты /platform: без секрета 403, с секретом leave и delete
    const noSecret = await fetch(`${base2}/platform/matches/${matchID}/leave`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ playerName: 'Боря' }),
    });
    expect(noSecret.status).toBe(403);

    const leaveOk = await fetch(`${base2}/platform/matches/${matchID}/leave`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-platform-secret': secret },
      body: JSON.stringify({ playerName: 'боря' }),
    });
    expect(leaveOk.status).toBe(200);
    expect(await leaveOk.json()).toEqual({ left: 1 });

    const delNoSecret = await fetch(`${base2}/platform/matches/${matchID}`, { method: 'DELETE' });
    expect(delNoSecret.status).toBe(403);

    const delOk = await fetch(`${base2}/platform/matches/${matchID}`, {
      method: 'DELETE',
      headers: { 'x-platform-secret': secret },
    });
    expect(delOk.status).toBe(200);

    const afterDel = await fetch(`${base2}/games/jackal/${matchID}`);
    expect(afterDel.status).toBe(404);
  }, 30000);
});
