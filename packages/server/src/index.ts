import {
  apply,
  DEFAULT_COLORS,
  result,
  setup,
  view,
  type GameAction,
  type GameState,
  type PlayerColor,
} from '@jackal/engine';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import {
  closeSync,
  createReadStream,
  existsSync,
  fsyncSync,
  mkdirSync,
  openSync,
  readFileSync,
  realpathSync,
  renameSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { extname, isAbsolute, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocket, WebSocketServer } from 'ws';

const GAME_ID = 'jackal';
const BODY_LIMIT = 16384;
const VALID_COLORS = new Set<PlayerColor>(['red', 'yellow', 'black', 'white']);

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
};

export interface SeatRecord {
  id: number;
  name?: string;
  color?: PlayerColor;
  keyHash?: string;
}

export interface MatchRecord {
  id: string;
  revision: number;
  players: SeatRecord[];
  game: GameState | null;
  previousGame?: GameState;
}

export interface ServerOptions {
  dir?: string;
  dist?: string;
  secret?: string;
  publicURL?: string;
}

const hashKey = (value: string): string => createHash('sha256').update(value).digest('hex');

function safeEqualSecret(value: unknown, expected: string): boolean {
  if (typeof value !== 'string' || !expected) return false;
  const a = Buffer.from(hashKey(value), 'hex');
  const b = Buffer.from(hashKey(expected), 'hex');
  return timingSafeEqual(a, b);
}

const token = (bytes = 32): string => randomBytes(bytes).toString('hex');

const normalizeName = (value: unknown): string =>
  typeof value === 'string'
    ? [...value.normalize('NFC').replace(/[\p{Cc}\p{Cf}<>]/gu, '').replace(/\s+/gu, ' ').trim()]
        .slice(0, 40)
        .join('')
    : '';

const fold = (value: string): string => value.toLocaleLowerCase('ru');

class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

const fail = (status: number, message: string): HttpError => new HttpError(status, message);

function send(res: ServerResponse, status: number, value: unknown): void {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(JSON.stringify(value));
}

async function parseBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  if (Number(req.headers['content-length']) > BODY_LIMIT) {
    req.resume();
    throw fail(413, 'Запрос слишком большой');
  }
  const ct = req.headers['content-type']?.split(';')[0].trim().toLowerCase();
  if (ct !== 'application/json') {
    req.resume();
    throw fail(415, 'Требуется JSON');
  }
  let size = 0;
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += buf.length;
    if (size > BODY_LIMIT) {
      req.resume();
      throw fail(413, 'Запрос слишком большой');
    }
    chunks.push(buf);
  }
  let value: unknown;
  try {
    value = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw fail(400, 'Некорректный JSON');
  }
  if (!value || Array.isArray(value) || typeof value !== 'object') {
    throw fail(400, 'Требуется объект JSON');
  }
  return value as Record<string, unknown>;
}

function defaultClientDir(): string {
  const here = fileURLToPath(new URL('.', import.meta.url));
  const candidates = [
    resolve(here, '../../../dist/client'),
    resolve(here, '../../client/dist'),
    resolve(here, '../dist/client'),
    resolve(process.cwd(), 'dist/client'),
    resolve(process.cwd(), 'packages/client/dist'),
  ];
  return candidates.find((p) => existsSync(p)) ?? candidates[1];
}

function seatFromKey(key: string | null | undefined, match: MatchRecord): number | null {
  if (!key || !/^[a-f0-9]{64}$/.test(key)) return null;
  const digest = Buffer.from(hashKey(key), 'hex');
  const found = match.players.find(
    (p) => p.keyHash && timingSafeEqual(digest, Buffer.from(p.keyHash, 'hex')),
  );
  return found ? found.id : null;
}

function bearerSeat(req: IncomingMessage, match: MatchRecord): number | null {
  const m = /^Bearer ([a-f0-9]{64})$/.exec(req.headers.authorization || '');
  return m ? seatFromKey(m[1], match) : null;
}

function publicPlayers(match: MatchRecord): Array<{ id: number; name?: string }> {
  return match.players.map(({ id, name }) => (name ? { id, name } : { id }));
}

function lobbyPlayers(match: MatchRecord): Array<{ id: number; name?: string; color?: PlayerColor }> {
  return match.players.map(({ id, name, color }) => ({
    id,
    ...(name ? { name } : {}),
    ...(color ? { color } : {}),
  }));
}

function nextAvailableColor(match: MatchRecord, excludeSeat?: number): PlayerColor {
  const taken = new Set(
    match.players.filter((p) => p.id !== excludeSeat && p.color).map((p) => p.color!),
  );
  return DEFAULT_COLORS.find((c) => !taken.has(c)) ?? DEFAULT_COLORS[0];
}

export interface JackalServerHandle {
  server: Server;
  wss: WebSocketServer;
  close: () => Promise<void>;
}

export function createGameServer(options: ServerOptions = {}): JackalServerHandle {
  const dir = options.dir || process.env.MATCHES_DIR || resolve('data/matches');
  const dist = options.dist || defaultClientDir();
  const secret = options.secret ?? process.env.PLATFORM_SECRET;
  const publicURL = options.publicURL ?? process.env.PUBLIC_URL;

  const allowedOrigins = new Set<string>([
    'http://localhost:5173',
    'http://127.0.0.1:5173',
    'http://localhost:3013',
    'http://127.0.0.1:3013',
  ]);
  if (publicURL) {
    try {
      allowedOrigins.add(new URL(publicURL).origin);
    } catch {
      // ignore invalid PUBLIC_URL
    }
  }

  mkdirSync(dir, { recursive: true });

  interface WsSub {
    ws: WebSocket;
    matchId: string;
    key: string | null;
    lastActionAt: number;
  }
  const subscribers = new Map<string, Set<WsSub>>();

  const filePath = (id: string): string => resolve(dir, `${id}.json`);

  const load = (id: string): MatchRecord | null => {
    try {
      return JSON.parse(readFileSync(filePath(id), 'utf8')) as MatchRecord;
    } catch (err: unknown) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') return null;
      throw err;
    }
  };

  function buildClientPayload(match: MatchRecord, seat: number | null) {
    return {
      type: 'state',
      matchID: match.id,
      players: lobbyPlayers(match),
      seat,
      revision: match.revision,
      canUndo: seat !== null && Boolean(match.previousGame) && !(match.game && result(match.game)),
      game: match.game ? view(match.game, seat === null ? null : String(seat)) : null,
    };
  }

  function broadcast(match: MatchRecord): void {
    const subs = subscribers.get(match.id);
    if (!subs) return;
    for (const sub of subs) {
      if (sub.ws.readyState !== WebSocket.OPEN) continue;
      const seat = seatFromKey(sub.key, match);
      try {
        sub.ws.send(JSON.stringify(buildClientPayload(match, seat)));
      } catch {
        // socket closing
      }
    }
  }

  function persist(match: MatchRecord): void {
    const target = filePath(match.id);
    const tmp = `${target}.${token(8)}.tmp`;
    const fd = openSync(tmp, 'wx', 0o600);
    try {
      try {
        writeFileSync(fd, JSON.stringify(match));
        fsyncSync(fd);
      } finally {
        closeSync(fd);
      }
      renameSync(tmp, target);
    } catch (err) {
      try {
        unlinkSync(tmp);
      } catch {
        // ignore cleanup error
      }
      throw err;
    }
    broadcast(match);
  }

  function createMatch(numPlayers: number): MatchRecord {
    if (!Number.isInteger(numPlayers) || numPlayers < 2 || numPlayers > 4) {
      throw fail(400, 'Нужно от 2 до 4 игроков');
    }
    let id: string;
    do {
      id = token(8);
    } while (load(id));
    const match: MatchRecord = {
      id,
      revision: 0,
      players: Array.from({ length: numPlayers }, (_, seat) => ({ id: seat })),
      game: null,
    };
    persist(match);
    return match;
  }

  function applyGameAction(match: MatchRecord, seat: number, action: GameAction, revision: unknown): void {
    if (!Number.isSafeInteger(revision) || revision !== match.revision) {
      throw fail(409, 'Комната обновилась. Повторите ход.');
    }
    if (!match.game) {
      throw fail(409, 'Партия ещё не началась');
    }
    const before = match.game;
    try {
      match.game = apply(before, action, String(seat));
    } catch (err: unknown) {
      throw fail(400, err instanceof Error ? err.message : 'Недопустимое действие');
    }
    match.previousGame = before;
    match.revision += 1;
    persist(match);
  }

  function applyUndo(match: MatchRecord, seat: number, revision: unknown): void {
    if (!Number.isSafeInteger(revision) || revision !== match.revision) {
      throw fail(409, 'Комната обновилась. Повторите запрос.');
    }
    if (!match.game || !match.previousGame || result(match.game)) {
      throw fail(409, 'Нет действия для отмены');
    }
    match.game = match.previousGame;
    delete match.previousGame;
    const actorName = match.players[seat]?.name ?? `Игрок ${seat + 1}`;
    match.game.log.push(`${actorName} отменяет последнее действие.`);
    match.revision += 1;
    persist(match);
  }

  function staticFile(req: IncomingMessage, res: ServerResponse, reqPath: string): boolean {
    const isIndex = reqPath === '/';
    let asset: string;
    let size: number;
    try {
      const root = realpathSync(dist);
      const location = decodeURIComponent(isIndex ? '/index.html' : reqPath).slice(1);
      if (location.split(/[\\/]/).some((part) => part.startsWith('.'))) return false;
      asset = realpathSync(resolve(root, location));
      const rem = relative(root, asset);
      if (rem.startsWith('..' + sep) || rem === '..' || isAbsolute(rem)) return false;
      const st = statSync(asset);
      if (!st.isFile()) return false;
      size = st.size;
    } catch (err: unknown) {
      if (!isIndex || (err as NodeJS.ErrnoException).code !== 'ENOENT') return false;
      res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end(req.method === 'HEAD' ? undefined : 'Jackal\n');
      return true;
    }
    res.writeHead(200, {
      'Content-Type': MIME[extname(asset)] || 'application/octet-stream',
      'Content-Length': size,
      'Cache-Control': isIndex ? 'no-cache' : 'public, max-age=3600',
    });
    if (req.method === 'HEAD') res.end();
    else createReadStream(asset).on('error', () => res.destroy()).pipe(res);
    return true;
  }

  const server = createServer(async (req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    const method = req.method || 'GET';
    try {
      let reqPath: string;
      try {
        reqPath = new URL(req.url || '/', 'http://localhost').pathname;
      } catch {
        throw fail(400, 'Некорректный адрес запроса');
      }

      const origin = req.headers.origin;
      if (origin && allowedOrigins.has(origin)) {
        res.setHeader('Access-Control-Allow-Origin', origin);
        res.setHeader('Vary', 'Origin');
        if (method === 'OPTIONS') {
          res.writeHead(204, {
            'Access-Control-Allow-Methods': 'GET, POST, DELETE',
            'Access-Control-Allow-Headers': 'Content-Type, Authorization',
          });
          res.end();
          return;
        }
      }

      if (method === 'GET' && reqPath === '/health') {
        return send(res, 200, { ok: true });
      }

      if (method === 'POST' && (reqPath === `/games/${GAME_ID}/create` || reqPath === '/api/rooms')) {
        const body = await parseBody(req);
        const match = createMatch(Number(body.numPlayers));
        return send(res, 200, { matchID: match.id });
      }

      const metadata = new RegExp(`^/games/${GAME_ID}/([a-f0-9]{16})$`).exec(reqPath);
      if (metadata && method === 'GET') {
        const match = load(metadata[1]);
        if (!match) throw fail(404, 'Комната не найдена');
        return send(res, 200, {
          matchID: match.id,
          players: publicPlayers(match),
          gameover: match.game ? result(match.game) : null,
        });
      }

      const platform = /^\/platform\/matches\/([a-f0-9]{16})(\/leave)?$/.exec(reqPath);
      if (platform) {
        if (!secret || !safeEqualSecret(req.headers['x-platform-secret'], secret)) {
          throw fail(403, 'Доступ запрещён');
        }
        const matchId = platform[1];
        if (!platform[2] && method === 'DELETE') {
          try {
            unlinkSync(filePath(matchId));
          } catch (err: unknown) {
            if ((err as NodeJS.ErrnoException).code === 'ENOENT') throw fail(404, 'Комната не найдена');
            throw err;
          }
          const subs = subscribers.get(matchId);
          if (subs) {
            for (const sub of subs) {
              try {
                sub.ws.send(JSON.stringify({ type: 'deleted' }));
              } catch {
                // ignore
              }
              sub.ws.close(1000, 'Match deleted');
            }
            subscribers.delete(matchId);
          }
          return send(res, 200, { ok: true });
        }
        if (platform[2] && method === 'POST') {
          const body = await parseBody(req);
          const match = load(matchId);
          if (!match) throw fail(404, 'Комната не найдена');
          const name = normalizeName(body.playerName);
          if (!name) throw fail(400, 'Укажите имя игрока');
          let left = 0;
          for (const p of match.players) {
            if (p.name && fold(p.name) === fold(name)) {
              match.players[p.id] = { id: p.id, ...(p.color ? { color: p.color } : {}) };
              left += 1;
            }
          }
          if (left > 0) {
            match.revision += 1;
            persist(match);
          }
          return send(res, 200, { left });
        }
      }

      const api = /^\/api\/([a-f0-9]{16})\/(view|seat|color|leave|start|action|undo)$/.exec(reqPath);
      if (api) {
        const [, id, endpoint] = api;
        const isRead = endpoint === 'view';
        if ((isRead && method !== 'GET') || (!isRead && method !== 'POST')) {
          throw fail(405, 'Метод не поддерживается');
        }
        const body = isRead ? {} : await parseBody(req);
        const match = load(id);
        if (!match) throw fail(404, 'Комната не найдена');
        const seat = bearerSeat(req, match);

        if (endpoint === 'view') {
          return send(res, 200, buildClientPayload(match, seat));
        }

        if (endpoint === 'seat') {
          const requestedSeat = Number(body.seat);
          const name = normalizeName(body.name);
          if (!Number.isInteger(requestedSeat) || !match.players[requestedSeat] || !name) {
            throw fail(400, 'Укажите место и имя');
          }
          if (seat !== null || match.players[requestedSeat].name) {
            throw fail(409, 'Место уже занято');
          }
          if (match.players.some((p) => p.name && fold(p.name) === fold(name))) {
            throw fail(409, 'Это имя уже занято');
          }
          let color = body.color as PlayerColor | undefined;
          if (color !== undefined) {
            if (!VALID_COLORS.has(color)) throw fail(400, 'Неизвестный цвет');
            const taken = match.players.some((p) => p.id !== requestedSeat && p.name && p.color === color);
            if (taken) throw fail(409, 'Этот цвет уже выбран');
          } else {
            color = nextAvailableColor(match, requestedSeat);
          }

          const key = token(32);
          match.players[requestedSeat] = {
            id: requestedSeat,
            name,
            color,
            keyHash: hashKey(key),
          };
          if (match.game) {
            match.game.players[requestedSeat].name = name;
          }
          if (match.previousGame) {
            match.previousGame.players[requestedSeat].name = name;
          }
          match.revision += 1;
          persist(match);
          return send(res, 200, { key, revision: match.revision, seat: requestedSeat, color });
        }

        if (seat === null) {
          throw fail(403, 'Сначала займите место');
        }

        if (endpoint === 'color') {
          if (match.game) throw fail(409, 'Цвет выбирают до старта партии');
          const color = body.color as PlayerColor;
          if (!VALID_COLORS.has(color)) throw fail(400, 'Неизвестный цвет');
          const conflict = match.players.find((p) => p.id !== seat && p.color === color);
          if (conflict && conflict.name) {
            throw fail(409, 'Этот цвет уже занят другим игроком');
          }
          if (conflict) {
            conflict.color = match.players[seat].color;
          }
          match.players[seat].color = color;
          match.revision += 1;
          persist(match);
          return send(res, 200, { revision: match.revision });
        }

        if (endpoint === 'leave') {
          match.players[seat] = { id: seat };
          match.revision += 1;
          persist(match);
          return send(res, 200, { revision: match.revision });
        }

        if (endpoint === 'start') {
          if (seat !== 0) throw fail(403, 'Начать партию может хозяин');
          if (match.game) throw fail(409, 'Партия уже началась');
          if (match.players.some((p) => !p.name)) throw fail(409, 'Дождитесь всех игроков');
          const names = match.players.map((p) => p.name!);
          const colors = match.players.map((p) => p.color ?? nextAvailableColor(match, p.id));
          match.game = setup(match.players.length, token(16), { names, colors });
          match.revision += 1;
          persist(match);
          return send(res, 200, { revision: match.revision });
        }

        if (endpoint === 'undo') {
          applyUndo(match, seat, body.revision);
          return send(res, 200, { revision: match.revision });
        }

        if (endpoint === 'action') {
          applyGameAction(match, seat, body.action as GameAction, body.revision);
          return send(res, 200, { revision: match.revision });
        }
      }

      if ((method === 'GET' || method === 'HEAD') && staticFile(req, res, reqPath)) {
        return;
      }

      throw fail(404, 'Маршрут не найден');
    } catch (err: unknown) {
      if (res.headersSent || res.destroyed) return;
      if (err instanceof HttpError) {
        return send(res, err.status, { error: err.message });
      }
      console.error(err);
      send(res, 500, { error: 'Ошибка сервера' });
    }
  });

  const wss = new WebSocketServer({ noServer: true, maxPayload: BODY_LIMIT });

  server.on('upgrade', (req, socket, head) => {
    let url: URL;
    try {
      url = new URL(req.url || '/', 'http://localhost');
    } catch {
      socket.destroy();
      return;
    }
    if (url.pathname !== '/ws') {
      socket.destroy();
      return;
    }
    const matchId = url.searchParams.get('match') || '';
    const key = url.searchParams.get('key');
    if (!/^[a-f0-9]{16}$/.test(matchId)) {
      socket.destroy();
      return;
    }
    const match = load(matchId);
    if (!match) {
      socket.destroy();
      return;
    }

    wss.handleUpgrade(req, socket, head, (ws) => {
      wss.emit('connection', ws, req, matchId, key);
    });
  });

  wss.on('connection', (ws: WebSocket, _req: IncomingMessage, matchId: string, initialKey: string | null) => {
    let subs = subscribers.get(matchId);
    if (!subs) {
      subs = new Set();
      subscribers.set(matchId, subs);
    }
    if (subs.size >= 64) {
      ws.close(1013, 'Too many connections');
      return;
    }

    const sub: WsSub = {
      ws,
      matchId,
      key: initialKey,
      lastActionAt: 0,
    };
    subs.add(sub);

    const match = load(matchId);
    if (match) {
      const seat = seatFromKey(sub.key, match);
      ws.send(JSON.stringify(buildClientPayload(match, seat)));
    } else {
      ws.close(1008, 'Match not found');
    }

    const heartbeat = setInterval(() => {
      if (ws.readyState === WebSocket.OPEN) {
        ws.ping();
      }
    }, 25000);

    ws.on('message', (raw) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(raw.toString('utf8')) as Record<string, unknown>;
      } catch {
        ws.send(JSON.stringify({ type: 'error', error: 'Некорректный JSON' }));
        return;
      }

      if (msg.type === 'auth') {
        sub.key = typeof msg.key === 'string' ? msg.key : null;
        const m = load(matchId);
        if (m) {
          ws.send(JSON.stringify(buildClientPayload(m, seatFromKey(sub.key, m))));
        }
        return;
      }

      const now = Date.now();
      if (now - sub.lastActionAt < 40) {
        ws.send(JSON.stringify({ type: 'error', error: 'Слишком частые действия' }));
        return;
      }
      sub.lastActionAt = now;

      const m = load(matchId);
      if (!m) {
        ws.send(JSON.stringify({ type: 'error', error: 'Комната не найдена' }));
        return;
      }
      const seat = seatFromKey(sub.key, m);
      if (seat === null) {
        ws.send(JSON.stringify({ type: 'error', error: 'Только для занявших место игроков' }));
        return;
      }

      try {
        if (msg.type === 'action') {
          applyGameAction(m, seat, msg.action as GameAction, msg.revision);
        } else if (msg.type === 'undo') {
          applyUndo(m, seat, msg.revision);
        } else {
          ws.send(JSON.stringify({ type: 'error', error: 'Неизвестный тип сообщения' }));
        }
      } catch (err: unknown) {
        const message = err instanceof HttpError ? err.message : 'Ошибка выполнения хода';
        ws.send(JSON.stringify({ type: 'error', error: message }));
        if (err instanceof HttpError && err.status === 409) {
          const fresh = load(matchId);
          if (fresh) {
            ws.send(JSON.stringify(buildClientPayload(fresh, seatFromKey(sub.key, fresh))));
          }
        }
      }
    });

    ws.on('close', () => {
      clearInterval(heartbeat);
      subs?.delete(sub);
      if (subs && subs.size === 0 && subscribers.get(matchId) === subs) {
        subscribers.delete(matchId);
      }
    });
  });

  const close = () =>
    new Promise<void>((resolveClose) => {
      for (const subs of subscribers.values()) {
        for (const sub of subs) {
          try {
            sub.ws.terminate();
          } catch {
            // ignore
          }
        }
      }
      subscribers.clear();
      wss.close(() => {
        server.close(() => resolveClose());
      });
    });

  return { server, wss, close };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const isDev = process.argv.includes('--dev');
  const port = Number(process.env.PORT || (isDev ? 3013 : 3001));
  const { server } = createGameServer();
  server.listen(port, '0.0.0.0', () => {
    console.log(`Jackal server listening on port ${port}`);
  });
}
