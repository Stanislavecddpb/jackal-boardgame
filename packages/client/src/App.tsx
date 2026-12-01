import {
  apply,
  chooseBotAction,
  COLOR_NAMES_RU,
  result,
  setup,
  view,
  type GameAction,
  type GameState,
} from '@jackal/engine';
import { useCallback, useEffect, useRef, useState } from 'react';
import { HomePage, LobbyPage, type LobbySeat } from './HomeLobby.tsx';
import { RulesModal } from './RulesModal.tsx';
import { TableView } from './Table.tsx';

type Route =
  | { kind: 'home' }
  | { kind: 'local' }
  | { kind: 'match'; matchId: string; watch: boolean };

function parseHash(): Route {
  const raw = window.location.hash || '#/';
  if (raw.startsWith('#/local')) return { kind: 'local' };
  const mWatch = /^#\/m\/([a-f0-9]{16})\/watch/.exec(raw);
  if (mWatch) return { kind: 'match', matchId: mWatch[1], watch: true };
  const mRoom = /^#\/m\/([a-f0-9]{16})/.exec(raw);
  if (mRoom) return { kind: 'match', matchId: mRoom[1], watch: false };
  return { kind: 'home' };
}

interface OnlineStatePayload {
  matchID: string;
  players: LobbySeat[];
  seat: number | null;
  revision: number;
  canUndo: boolean;
  game: ReturnType<typeof view> | null;
}

interface LocalBundle {
  state: GameState;
  prev?: GameState;
  botSeats?: number[];
  botRng?: number;
}

function LocalGame({
  onOpenRules,
  onLeaveHome,
}: {
  onOpenRules: () => void;
  onLeaveHome: () => void;
}) {
  const search = new URLSearchParams(window.location.search);
  const autoplay = Number(search.get('autoplay') || 0);
  const nocurtain = search.has('nocurtain') || autoplay > 0;
  const queryBots = search.get('bots') === '1';

  const [bundle, setBundle] = useState<LocalBundle>(() => {
    const saved = localStorage.getItem('jackal-local');
    if (saved) {
      try {
        return JSON.parse(saved) as LocalBundle;
      } catch {
        // fallback to new game
      }
    }
    const count = Math.min(4, Math.max(2, Number(localStorage.getItem('jackal-local-count') || 2)));
    const vsBots = queryBots || localStorage.getItem('jackal-local-bots') === '1';
    const botSeats = vsBots ? Array.from({ length: count - 1 }, (_, i) => i + 1) : [];
    const names = vsBots
      ? ['Вы', ...Array.from({ length: count - 1 }, (_, i) => `Бот ${i + 1}`)]
      : Array.from({ length: count }, (_, i) => `Капитан ${i + 1}`);
    const rawStart = Number(localStorage.getItem('jackal-local-start') || 0);
    const startSeat = Number.isFinite(rawStart) ? Math.min(count - 1, Math.max(0, Math.trunc(rawStart))) : 0;
    // Для обычной игры поле каждый раз новое; фиксированный seed оставляем только автоплею для UI-проверок.
    const seed =
      autoplay > 0
        ? `local-${count}`
        : `local-${count}-${globalThis.crypto?.randomUUID?.() ?? Date.now()}`;
    let s = setup(count, seed, { names, startingSeat: startSeat });
    if (autoplay > 0) {
      let rng = s.rngState;
      for (let i = 0; i < autoplay && !s.gameover; i++) {
        const active = s.players[s.currentSeat];
        const step = chooseBotAction(s, active.id, rng);
        rng = step.nextRngState;
        s = apply(s, step.action, active.id);
      }
    }
    return { state: s, botSeats, botRng: s.rngState };
  });

  const [curtainSeat, setCurtainSeat] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const botSeats = bundle.botSeats ?? [];
  const isVsBots = botSeats.length > 0;
  const isBotTurn = isVsBots && !bundle.state.gameover && botSeats.includes(bundle.state.currentSeat);

  useEffect(() => {
    localStorage.setItem('jackal-local', JSON.stringify(bundle));
  }, [bundle]);

  // Автоматический ход ботов в режиме игры против ботов
  useEffect(() => {
    if (!isBotTurn) return;
    const timer = window.setTimeout(() => {
      setBundle((cur) => {
        const curBots = cur.botSeats ?? [];
        if (cur.state.gameover || !curBots.includes(cur.state.currentSeat)) return cur;
        try {
          const active = cur.state.players[cur.state.currentSeat];
          const step = chooseBotAction(cur.state, active.id, cur.botRng ?? cur.state.rngState);
          const next = apply(cur.state, step.action, active.id);
          return {
            ...cur,
            state: next,
            botRng: step.nextRngState,
          };
        } catch {
          return cur;
        }
      });
    }, 380);
    return () => window.clearTimeout(timer);
  }, [isBotTurn, bundle.state.turn, bundle.state.currentSeat, bundle.state.pending?.type, bundle.state.eventSeq]);

  const handleAction = (action: GameAction) => {
    setError(null);
    try {
      const before = bundle.state;
      const actorSeat = action.type === 'manual' && isVsBots ? 0 : before.currentSeat;
      const next = apply(before, action, String(actorSeat));
      setBundle((cur) => ({ ...cur, state: next, prev: before }));
      if (!isVsBots && !nocurtain && !next.gameover && next.currentSeat !== before.currentSeat) {
        setCurtainSeat(next.currentSeat);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Недопустимый ход');
    }
  };

  const handleUndo = () => {
    if (!bundle.prev) return;
    setBundle((cur) => (cur.prev ? { ...cur, state: cur.prev, prev: undefined } : cur));
    setCurtainSeat(null);
  };

  const mySeat = isVsBots ? 0 : bundle.state.currentSeat;
  const gameView = view(bundle.state, String(mySeat));

  return (
    <>
      <TableView
        game={gameView}
        mode="local"
        canUndo={Boolean(bundle.prev) && !result(bundle.state)}
        onAction={handleAction}
        onUndo={handleUndo}
        onOpenRules={onOpenRules}
        onLeaveHome={() => {
          localStorage.removeItem('jackal-local');
          onLeaveHome();
        }}
        error={error}
      />

      {curtainSeat !== null && !nocurtain && (
        <div className="curtain-overlay">
          <div className="modal-card" style={{ maxWidth: 440, textAlign: 'center' }}>
            <h2>Передайте устройство</h2>
            <p style={{ margin: 0, fontSize: 16 }}>
              Сейчас ходит{' '}
              <strong>{bundle.state.players[curtainSeat].name}</strong>{' '}
              <span style={{ color: '#9eb3c2' }}>
                ({COLOR_NAMES_RU[bundle.state.players[curtainSeat].color]})
              </span>
              .
            </p>
            <p style={{ margin: 0, fontSize: 13.5, color: '#b7c7d4', lineHeight: 1.45 }}>
              За ход можно сделать одно действие: передвинуть одного пирата, сдвинуть корабль
              или воскресить пирата. Второй фишкой в этом же ходу ходить нельзя.
            </p>
            <button className="primary" onClick={() => setCurtainSeat(null)}>
              Я — {bundle.state.players[curtainSeat].name}, готов ходить
            </button>
          </div>
        </div>
      )}
    </>
  );
}

function OnlineRoom({
  matchId,
  watch,
  onOpenRules,
  onNavigate,
}: {
  matchId: string;
  watch: boolean;
  onOpenRules: () => void;
  onNavigate: (hash: string) => void;
}) {
  const storageKey = `jackal-seat-${matchId}`;
  const [seatKey, setSeatKey] = useState<string | null>(() =>
    watch ? null : localStorage.getItem(storageKey),
  );
  const [payload, setPayload] = useState<OnlineStatePayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const wsRef = useRef<WebSocket | null>(null);

  const fetchView = useCallback(async () => {
    try {
      const headers: Record<string, string> = {};
      if (seatKey && !watch) headers.authorization = `Bearer ${seatKey}`;
      const res = await fetch(`/api/${matchId}/view`, { headers });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        setError(data.error || 'Комната не найдена');
        return;
      }
      const data = (await res.json()) as OnlineStatePayload;
      if (seatKey && data.seat === null && !watch) {
        localStorage.removeItem(storageKey);
        setSeatKey(null);
      }
      setPayload((prev) =>
        !prev || prev.matchID !== data.matchID || data.revision >= prev.revision ? data : prev,
      );
    } catch {
      setError('Нет связи с сервером');
    }
  }, [matchId, seatKey, storageKey, watch]);

  useEffect(() => {
    fetchView();
  }, [fetchView]);

  useEffect(() => {
    let closed = false;
    let reconnectTimer: number | undefined;

    const connect = () => {
      if (closed) return;
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const qs = new URLSearchParams({ match: matchId });
      if (seatKey && !watch) qs.set('key', seatKey);
      const ws = new WebSocket(`${proto}//${window.location.host}/ws?${qs.toString()}`);
      wsRef.current = ws;

      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(ev.data as string) as
            | (OnlineStatePayload & { type: 'state' })
            | { type: 'error'; error: string }
            | { type: 'deleted' };
          if (msg.type === 'state') {
            setError(null);
            if (seatKey && msg.seat === null && !watch) {
              localStorage.removeItem(storageKey);
              setSeatKey(null);
            }
            setPayload((prev) =>
              !prev || prev.matchID !== msg.matchID || msg.revision >= prev.revision ? msg : prev,
            );
          } else if (msg.type === 'error') {
            setError(msg.error);
          } else if (msg.type === 'deleted') {
            setError('Партия была удалена');
          }
        } catch {
          // ignore malformed msg
        }
      };

      ws.onclose = () => {
        if (!closed) {
          reconnectTimer = window.setTimeout(connect, 1500);
        }
      };
    };

    connect();
    return () => {
      closed = true;
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      wsRef.current?.close();
    };
  }, [matchId, seatKey, storageKey, watch]);

  const sendAction = (action: GameAction) => {
    if (!payload) return;
    setError(null);
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'action', action, revision: payload.revision }));
    } else if (seatKey) {
      fetch(`/api/${matchId}/action`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${seatKey}` },
        body: JSON.stringify({ action, revision: payload.revision }),
      })
        .then(async (res) => {
          if (!res.ok) {
            const data = (await res.json().catch(() => ({}))) as { error?: string };
            setError(data.error || 'Недопустимое действие');
          }
          return fetchView();
        })
        .catch(() => setError('Нет связи с сервером'));
    }
  };

  const sendUndo = () => {
    if (!payload) return;
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'undo', revision: payload.revision }));
    }
  };

  if (!payload) {
    return (
      <div className="page-shell">
        <div className="lobby-card" style={{ maxWidth: 420, textAlign: 'center' }}>
          <h2>Загрузка комнаты…</h2>
          {error && <div className="error-banner">{error}</div>}
          <button className="hide-in-embed" onClick={() => onNavigate('#/')}>На главную</button>
        </div>
      </div>
    );
  }

  if (!payload.game) {
    if (watch) {
      return (
        <div className="page-shell">
          <div className="lobby-card" style={{ maxWidth: 460, textAlign: 'center' }}>
            <h2>Режим зрителя</h2>
            <p style={{ color: '#9eb3c2' }}>Партия ещё не началась. Ожидаем игроков в комнате…</p>
            <div className="seat-list">
              {payload.players.map((p) => (
                <div key={p.id} className="seat-row">
                  <span>Место {p.id + 1}</span>
                  <strong>{p.name || 'Свободно'}</strong>
                </div>
              ))}
            </div>
          </div>
        </div>
      );
    }

    return (
      <LobbyPage
        matchId={matchId}
        players={payload.players}
        mySeat={payload.seat}
        myKey={seatKey}
        error={error}
        onRefresh={fetchView}
        onOpenRules={onOpenRules}
        onNavigate={onNavigate}
        onSeatClaimed={(_seat, key) => {
          localStorage.setItem(storageKey, key);
          setSeatKey(key);
        }}
        onSeatLeft={() => {
          localStorage.removeItem(storageKey);
          setSeatKey(null);
        }}
      />
    );
  }

  return (
    <TableView
      game={payload.game}
      mode={watch || payload.seat === null ? 'watch' : 'online'}
      canUndo={payload.canUndo}
      onAction={sendAction}
      onUndo={sendUndo}
      onOpenRules={onOpenRules}
      onLeaveHome={() => onNavigate('#/')}
      error={error}
    />
  );
}

export function App() {
  const [route, setRoute] = useState<Route>(() => parseHash());
  const [rulesOpen, setRulesOpen] = useState(false);

  useEffect(() => {
    const onHash = () => setRoute(parseHash());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const navigate = (hash: string) => {
    window.location.hash = hash;
    setRoute(parseHash());
  };

  return (
    <>
      {route.kind === 'home' && (
        <HomePage onOpenRules={() => setRulesOpen(true)} onNavigate={navigate} />
      )}
      {route.kind === 'local' && (
        <LocalGame onOpenRules={() => setRulesOpen(true)} onLeaveHome={() => navigate('#/')} />
      )}
      {route.kind === 'match' && (
        <OnlineRoom
          matchId={route.matchId}
          watch={route.watch}
          onOpenRules={() => setRulesOpen(true)}
          onNavigate={navigate}
        />
      )}
      {rulesOpen && <RulesModal onClose={() => setRulesOpen(false)} />}
    </>
  );
}
