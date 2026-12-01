import { COLOR_NAMES_RU, DEFAULT_COLORS, type PlayerColor } from '@jackal/engine';
import { useState } from 'react';
import { tileAssetUrl } from './tiles.ts';

interface HomeProps {
  onOpenRules: () => void;
  onNavigate: (hash: string) => void;
}

export function HomePage({ onOpenRules, onNavigate }: HomeProps) {
  const [count, setCount] = useState(2);
  const [firstSeat, setFirstSeat] = useState(() => {
    const raw = Number(localStorage.getItem('jackal-local-start') || 0);
    return Number.isFinite(raw) ? Math.min(3, Math.max(0, Math.trunc(raw))) : 0;
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const startSeat = Math.min(firstSeat, count - 1);

  const createOnline = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/rooms', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ numPlayers: count }),
      });
      const data = (await res.json()) as { matchID?: string; error?: string };
      if (!res.ok || !data.matchID) throw new Error(data.error || 'Не удалось создать комнату');
      onNavigate(`#/m/${data.matchID}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ошибка создания комнаты');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="page-shell">
      <div className="home-card">
        <div className="home-hero">
          <img className="home-cover" src={tileAssetUrl('cover')} alt="Обложка Шакал" />
          <div>
            <h1 className="home-title">Шакал</h1>
            <p className="home-sub">
              Пиратская экспедиция за золотом капитана Шакала для 2–4 игроков. Исследуйте остров из 117 клеток,
              переносите монеты на корабль и перехитрите соперников.
            </p>
          </div>
        </div>

        <div>
          <div style={{ marginBottom: 8, fontWeight: 700, color: '#e6b44c' }}>Количество игроков</div>
          <div className="count-row">
            {[2, 3, 4].map((n) => (
              <button
                key={n}
                type="button"
                className={`count-pill ${count === n ? 'active' : ''}`}
                onClick={() => setCount(n)}
              >
                {n}
              </button>
            ))}
          </div>
        </div>

        <div>
          <div style={{ marginBottom: 8, fontWeight: 700, color: '#e6b44c' }}>
            Кто ходит первым в локальной игре
          </div>
          <div className="color-dots" aria-label="Первый игрок в локальной игре">
            {DEFAULT_COLORS.slice(0, count).map((color, seat) => (
              <button
                key={color}
                type="button"
                title={COLOR_NAMES_RU[color]}
                className={`color-dot color-${color} ${startSeat === seat ? 'selected' : ''}`}
                onClick={() => setFirstSeat(seat)}
              />
            ))}
          </div>
        </div>

        {error && <div className="error-banner">{error}</div>}

        <div className="actions-row">
          <button className="primary" onClick={createOnline} disabled={busy}>
            Создать сетевую комнату
          </button>
          <button
            onClick={() => {
              localStorage.setItem('jackal-local-count', String(count));
              localStorage.setItem('jackal-local-start', String(startSeat));
              localStorage.setItem('jackal-local-bots', '1');
              localStorage.removeItem('jackal-local');
              onNavigate('#/local');
            }}
          >
            Играть с ботами
          </button>
          <button
            onClick={() => {
              localStorage.setItem('jackal-local-count', String(count));
              localStorage.setItem('jackal-local-start', String(startSeat));
              localStorage.setItem('jackal-local-bots', '0');
              localStorage.removeItem('jackal-local');
              onNavigate('#/local');
            }}
          >
            Локальная игра
          </button>
          <button onClick={onOpenRules}>Правила</button>
        </div>
      </div>
    </div>
  );
}

export interface LobbySeat {
  id: number;
  name?: string;
  color?: PlayerColor;
}

interface LobbyProps {
  matchId: string;
  players: LobbySeat[];
  mySeat: number | null;
  myKey: string | null;
  error: string | null;
  onRefresh: () => void;
  onOpenRules: () => void;
  onNavigate: (hash: string) => void;
  onSeatClaimed: (seat: number, key: string) => void;
  onSeatLeft: () => void;
}

export function LobbyPage({
  matchId,
  players,
  mySeat,
  myKey,
  error,
  onRefresh,
  onOpenRules,
  onNavigate,
  onSeatClaimed,
  onSeatLeft,
}: LobbyProps) {
  const [nameInput, setNameInput] = useState(
    () => localStorage.getItem('jackal-player-name') || '',
  );
  const [localErr, setLocalErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  const takenColors = new Set(players.filter((p) => p.name && p.color).map((p) => p.color!));
  const allReady = players.length >= 2 && players.every((p) => Boolean(p.name));

  const claimSeat = async (seat: number) => {
    const clean = nameInput.trim();
    if (!clean) {
      setLocalErr('Введите ваше имя перед выбором места');
      return;
    }
    localStorage.setItem('jackal-player-name', clean);
    setBusy(true);
    setLocalErr(null);
    try {
      const freeColor = DEFAULT_COLORS.find((c) => !takenColors.has(c)) ?? DEFAULT_COLORS[seat];
      const res = await fetch(`/api/${matchId}/seat`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ seat, name: clean, color: freeColor }),
      });
      const data = (await res.json()) as { key?: string; error?: string };
      if (!res.ok || !data.key) throw new Error(data.error || 'Не удалось занять место');
      onSeatClaimed(seat, data.key);
    } catch (err) {
      setLocalErr(err instanceof Error ? err.message : 'Ошибка');
    } finally {
      setBusy(false);
    }
  };

  const changeColor = async (color: PlayerColor) => {
    if (!myKey) return;
    setLocalErr(null);
    try {
      const res = await fetch(`/api/${matchId}/color`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${myKey}` },
        body: JSON.stringify({ color }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error || 'Цвет занят');
      onRefresh();
    } catch (err) {
      setLocalErr(err instanceof Error ? err.message : 'Ошибка выбора цвета');
    }
  };

  const leaveSeat = async () => {
    if (!myKey) return;
    setBusy(true);
    try {
      await fetch(`/api/${matchId}/leave`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${myKey}` },
        body: JSON.stringify({}),
      });
      onSeatLeft();
    } finally {
      setBusy(false);
    }
  };

  const startGame = async () => {
    if (!myKey) return;
    setBusy(true);
    setLocalErr(null);
    try {
      const res = await fetch(`/api/${matchId}/start`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${myKey}` },
        body: JSON.stringify({}),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error || 'Не удалось начать');
      onRefresh();
    } catch (err) {
      setLocalErr(err instanceof Error ? err.message : 'Ошибка старта');
    } finally {
      setBusy(false);
    }
  };

  const roomLink = `${window.location.origin}/#/m/${matchId}`;
  const watchLink = `${window.location.origin}/#/m/${matchId}/watch`;

  return (
    <div className="page-shell">
      <div className="lobby-card">
        <div className="modal-head">
          <h2>Комната #{matchId.slice(0, 6)}</h2>
          <div className="side-btns">
            <button onClick={onOpenRules}>Правила</button>
            <button className="hide-in-embed" onClick={() => onNavigate('#/')}>На главную</button>
          </div>
        </div>

        <div className="invite-bar hide-in-embed">
          <span style={{ color: '#e6b44c', fontWeight: 700 }}>Ссылка игрокам:</span>
          <span className="invite-url">{roomLink}</span>
          <button
            onClick={() => {
              navigator.clipboard?.writeText(roomLink);
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            }}
          >
            {copied ? 'Скопировано' : 'Копировать'}
          </button>
          <button onClick={() => onNavigate(`#/m/${matchId}/watch`)} title={watchLink}>
            Зритель
          </button>
        </div>

        {mySeat === null && (
          <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
            <label htmlFor="player-name-input" style={{ fontWeight: 700 }}>Ваше имя:</label>
            <input
              id="player-name-input"
              className="input-text"
              maxLength={40}
              placeholder="Имя капитана"
              value={nameInput}
              onChange={(e) => setNameInput(e.target.value)}
            />
          </div>
        )}

        {(localErr || error) && <div className="error-banner">{localErr || error}</div>}

        <div className="seat-list">
          {players.map((p) => {
            const isMine = mySeat === p.id;
            return (
              <div key={p.id} className="seat-row">
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <span style={{ color: '#9eb3c2', minWidth: 66 }}>Место {p.id + 1}</span>
                  {p.name ? (
                    <strong style={{ color: isMine ? '#e6b44c' : '#f4ebd8' }}>
                      {p.name} {isMine ? '(вы)' : ''}
                    </strong>
                  ) : (
                    <span style={{ color: '#9eb3c2' }}>Свободно</span>
                  )}
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  {isMine && (
                    <div className="color-dots" aria-label="Выбор цвета">
                      {DEFAULT_COLORS.map((c) => {
                        const usedByOther = players.some((op) => op.id !== p.id && op.name && op.color === c);
                        return (
                          <button
                            key={c}
                            type="button"
                            disabled={usedByOther}
                            title={COLOR_NAMES_RU[c]}
                            className={`color-dot color-${c} ${p.color === c ? 'selected' : ''}`}
                            onClick={() => changeColor(c)}
                          />
                        );
                      })}
                    </div>
                  )}

                  {!isMine && p.name && p.color && (
                    <span className={`player-swatch color-${p.color}`} title={COLOR_NAMES_RU[p.color]} />
                  )}

                  {!p.name && mySeat === null && (
                    <button className="primary" disabled={busy} onClick={() => claimSeat(p.id)}>
                      Занять место
                    </button>
                  )}

                  {isMine && (
                    <button disabled={busy} onClick={leaveSeat}>
                      Освободить
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        <div className="actions-row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
          <span style={{ color: '#9eb3c2', fontSize: 13 }}>
            {allReady ? 'Все игроки на месте.' : 'Ожидаем заполнения всех мест…'}
          </span>
          {mySeat === 0 && (
            <button className="primary" disabled={!allReady || busy} onClick={startGame}>
              Начать партию
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
