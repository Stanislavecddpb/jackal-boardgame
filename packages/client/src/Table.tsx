import {
  COLOR_NAMES_RU,
  keyOf,
  TILE_DEFS,
  type GameAction,
  type GameView,
  type ViewTile,
} from '@jackal/engine';
import { useEffect, useRef, useState } from 'react';
import { Board } from './Board.tsx';
import { tileAssetUrl } from './tiles.ts';

interface TableViewProps {
  game: GameView;
  mode: 'online' | 'watch' | 'local';
  canUndo: boolean;
  onAction: (action: GameAction) => void;
  onUndo: () => void;
  onOpenRules: () => void;
  onLeaveHome: () => void;
  error: string | null;
}

export function TableView({
  game,
  mode,
  canUndo,
  onAction,
  onUndo,
  onOpenRules,
  onLeaveHome,
  error,
}: TableViewProps) {
  const [selectedPirate, setSelectedPirate] = useState<number | null>(null);
  const [withCoin, setWithCoin] = useState(false);
  const [hoverTile, setHoverTile] = useState<ViewTile | null>(null);
  const [highlightedSeat, setHighlightedSeat] = useState<number | null>(null);
  const [manualOpen, setManualOpen] = useState(false);
  const [journalOpen, setJournalOpen] = useState(true);
  const [manualMovePirate, setManualMovePirate] = useState<{ seat: number; pirate: number } | null>(null);
  const [showResults, setShowResults] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [splash, setSplash] = useState<{ title: string; text: string } | null>(null);
  const splashTimerRef = useRef<number | null>(null);
  const [waitLong, setWaitLong] = useState(false);

  const canAct =
    !game.gameover &&
    mode !== 'watch' &&
    game.mySeat !== null &&
    game.currentSeat === game.mySeat;

  // Сбрасываем выбор при смене хода
  useEffect(() => {
    setSelectedPirate(null);
    setWithCoin(false);
    setManualMovePirate(null);
  }, [game.turn, game.currentSeat, game.pending?.type]);

  // Показываем окно итогов при завершении партии
  useEffect(() => {
    if (game.gameover) setShowResults(true);
  }, [game.gameover]);

  // Напоминание о долгом ожидании хода (> 30 сек)
  useEffect(() => {
    setWaitLong(false);
    if (canAct || game.gameover) return;
    const t = window.setTimeout(() => setWaitLong(true), 30000);
    return () => window.clearTimeout(t);
  }, [canAct, game.turn, game.currentSeat, game.gameover]);

  // Всплывающие уведомления и крупные события
  useEffect(() => {
    if (!game.lastEvent) return;
    const ev = game.lastEvent;
    setToast(ev.text);
    const t1 = window.setTimeout(() => setToast(null), 3200);

    if (ev.type === 'death' || ev.type === 'plane' || ev.type === 'cannon') {
      const title =
        ev.type === 'death' ? 'Потеря пирата!' : ev.type === 'plane' ? 'Полёт на самолёте!' : 'Выстрел из пушки!';
      setSplash({ title, text: ev.text });
      if (splashTimerRef.current) window.clearTimeout(splashTimerRef.current);
      splashTimerRef.current = window.setTimeout(() => {
        setSplash(null);
        splashTimerRef.current = null;
      }, 2000);
    }
    return () => window.clearTimeout(t1);
  }, [game.lastEvent?.seq]);

  useEffect(() => {
    return () => {
      if (splashTimerRef.current) window.clearTimeout(splashTimerRef.current);
    };
  }, []);

  const activePlayer = game.players[game.currentSeat];
  const selectedPirateObj = selectedPirate !== null ? activePlayer?.pirates[selectedPirate] : null;
  const selectedTile =
    selectedPirateObj && selectedPirateObj.alive
      ? game.tiles[keyOf(selectedPirateObj.r, selectedPirateObj.c)]
      : null;
  const canTakeCoin =
    Boolean(canAct && !game.pending && selectedTile && selectedTile.coins > 0) &&
    game.legalActions.some((a) => a.type === 'move' && a.pirate === selectedPirate && a.withCoin);

  const canResurrect = canAct && game.legalActions.some((a) => a.type === 'resurrect');
  const canPass = canAct && game.legalActions.some((a) => a.type === 'pass');
  const whirlpoolSteps = selectedTile?.kind ? TILE_DEFS[selectedTile.kind].whirlpoolSteps : undefined;
  const canWhirlpoolStep = Boolean(
    canAct &&
      !game.pending &&
      selectedPirate !== null &&
      selectedPirateObj &&
      whirlpoolSteps &&
      selectedPirateObj.whirlpoolStep > 0 &&
      selectedPirateObj.whirlpoolStep < whirlpoolSteps,
  );

  const pendingHint =
    game.pending?.type === 'arrow'
      ? 'Выберите направление стрелки: нажмите на подсвеченную клетку.'
      : game.pending?.type === 'horse'
        ? 'Выберите клетку для прыжка конём.'
        : game.pending?.type === 'plane'
          ? 'Выберите клетку для перелёта на самолёте или останьтесь на месте.'
          : null;

  const hoveredDef = hoverTile && !hoverTile.closed && hoverTile.kind ? TILE_DEFS[hoverTile.kind] : null;

  const notify = (text: string) => {
    setToast(text);
    window.setTimeout(() => setToast((current) => (current === text ? null : current)), 2600);
  };

  return (
    <div className="table-shell">
      <Board
        game={game}
        canAct={canAct}
        selectedPirate={selectedPirate}
        withCoin={withCoin}
        highlightedSeat={highlightedSeat}
        manualMovePirate={manualMovePirate}
        onSelectPirate={(pid) => {
          setSelectedPirate(pid);
          setWithCoin(false);
        }}
        onAction={(act) => {
          onAction(act);
          if (act.type === 'manual' && act.op === 'movePirate') {
            setManualMovePirate(null);
          }
        }}
        onHoverTile={setHoverTile}
        onNotice={notify}
      />

      <aside className="side-panel">
        <div className="side-header">
          <h2>Шакал</h2>
          <div className="side-btns">
            <button onClick={onOpenRules}>Правила</button>
            {game.gameover && <button className="primary" onClick={() => setShowResults(true)}>Итоги</button>}
            {mode !== 'watch' && (
              <button onClick={() => setManualOpen((v) => !v)} title="Ручное управление партией">
                {manualOpen ? 'Закрыть ручн.' : 'Ручное упр.'}
              </button>
            )}
            <button className="hide-in-embed" onClick={onLeaveHome}>Выход</button>
          </div>
        </div>

        {error && <div className="error-banner">{error}</div>}

        {waitLong && !canAct && !game.gameover && (
          <div className="error-banner" style={{ borderColor: '#e6b44c', color: '#ffe59f', background: 'rgba(230,180,76,0.14)' }}>
            Ожидаем ход игрока {activePlayer.name} уже более 30 секунд…
          </div>
        )}

        <div className="players-box" aria-label="Игроки">
          {game.players.map((p) => {
            const aliveCount = p.pirates.filter((pi) => pi.alive).length;
            const isCurrent = p.seat === game.currentSeat && !game.gameover;
            return (
              <div
                key={p.id}
                className={`player-row ${isCurrent ? 'active' : ''}`}
                onMouseEnter={() => setHighlightedSeat(p.seat)}
                onMouseLeave={() => setHighlightedSeat(null)}
              >
                <div className="player-id">
                  <span className={`player-swatch color-${p.color}`} title={COLOR_NAMES_RU[p.color]} />
                  <span className="player-name">
                    {p.name}
                    {game.mySeat === p.seat && p.name !== 'Вы' ? ' (вы)' : ''}
                  </span>
                </div>
                <div className="player-stats">
                  <span title="Монеты в трюме">🪙 {p.coins}</span>
                  <span title="Живые пираты">☠ {aliveCount}/3</span>
                </div>
              </div>
            );
          })}
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: '#9eb3c2', padding: '0 4px' }}>
            <span>Ход №{game.turn}</span>
            <span>На острове: {game.remainingCoins} · Утонуло: {game.sunkCoins}</span>
          </div>
        </div>

        {(canTakeCoin || canResurrect || canPass || manualMovePirate || canWhirlpoolStep || pendingHint) && (
          <div className="action-box">
            {pendingHint && <div className="pending-hint">{pendingHint}</div>}
            {canWhirlpoolStep && selectedPirateObj && (
              <button
                className="primary"
                onClick={() =>
                  onAction({
                    type: 'move',
                    pirate: selectedPirateObj.id,
                    to: [selectedPirateObj.r, selectedPirateObj.c],
                    withCoin: false,
                  })
                }
              >
                Шаг по вертушке ({selectedPirateObj.whirlpoolStep + 1}/{whirlpoolSteps})
              </button>
            )}
            {canTakeCoin && (
              <label className="coin-toggle">
                <input
                  type="checkbox"
                  checked={withCoin}
                  onChange={(e) => setWithCoin(e.target.checked)}
                />
                Взять монету с клетки ({selectedTile!.coins} шт.)
              </label>
            )}
            {canResurrect && (
              <button className="primary" onClick={() => onAction({ type: 'resurrect' })}>
                Воскресить пирата у аборигенки
              </button>
            )}
            {canPass && (
              <button className="primary" onClick={() => onAction({ type: 'pass' })}>
                Пропустить ход
              </button>
            )}
            {manualMovePirate && (
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                <span>
                  Кликните любую клетку: {game.players[manualMovePirate.seat]?.name} — пират #{manualMovePirate.pirate + 1}
                </span>
                <button onClick={() => setManualMovePirate(null)}>Отмена</button>
              </div>
            )}
          </div>
        )}

        {manualOpen && mode !== 'watch' && (
          <div className="manual-box">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
              <strong>Ручное управление</strong>
              <div className="side-btns">
                <button disabled={!canUndo} onClick={onUndo}>Отменить ход</button>
                <button onClick={() => onAction({ type: 'manual', op: 'nextTurn' })}>Передать ход</button>
              </div>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {game.players.map((p) => {
                const horiz = p.ship.side === 'top' || p.ship.side === 'bottom';
                const pos = horiz ? p.ship.c : p.ship.r;
                return (
                  <div
                    key={p.id}
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 4,
                      paddingTop: 4,
                      borderTop: '1px solid rgba(255,255,255,0.08)',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 4 }}>
                      <span style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700 }}>
                        <span className={`player-swatch color-${p.color}`} />
                        {p.name}
                      </span>
                      <div className="side-btns">
                        <button
                          onClick={() => onAction({ type: 'manual', op: 'setCoins', seat: p.seat, delta: -1 })}
                          disabled={p.coins <= 0}
                          title="Убрать монету из трюма"
                        >
                          −1 🪙
                        </button>
                        <button
                          onClick={() => onAction({ type: 'manual', op: 'setCoins', seat: p.seat, delta: 1 })}
                          title="Добавить монету в трюм"
                        >
                          +1 🪙
                        </button>
                        <button
                          disabled={pos <= 2}
                          onClick={() => onAction({ type: 'manual', op: 'moveShip', seat: p.seat, dir: -1 })}
                          title="Сдвинуть корабль"
                        >
                          {horiz ? '◀' : '▲'}
                        </button>
                        <button
                          disabled={pos >= 10}
                          onClick={() => onAction({ type: 'manual', op: 'moveShip', seat: p.seat, dir: 1 })}
                          title="Сдвинуть корабль"
                        >
                          {horiz ? '▶' : '▼'}
                        </button>
                      </div>
                    </div>
                    <div className="side-btns">
                      {p.pirates.map((pi) => {
                        const isPicking =
                          manualMovePirate?.seat === p.seat && manualMovePirate.pirate === pi.id;
                        const status = !pi.alive
                          ? ' ✕'
                          : pi.trapped
                            ? ' ⛓'
                            : pi.drunkUntilTurn === p.turns
                              ? ' 🍺'
                              : '';
                        return (
                          <button
                            key={pi.id}
                            className={isPicking ? 'primary' : undefined}
                            onClick={() =>
                              setManualMovePirate(isPicking ? null : { seat: p.seat, pirate: pi.id })
                            }
                            title={
                              pi.alive
                                ? `Переставить пирата #${pi.id + 1} на любую клетку`
                                : `Воскресить и поставить пирата #${pi.id + 1} на любую клетку`
                            }
                          >
                            Пират #{pi.id + 1}{status}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        <div className="inspector-box">
          {hoveredDef ? (
            <>
              <img
                className="inspector-img"
                src={tileAssetUrl(hoveredDef.kind)}
                alt={hoveredDef.name}
                style={hoverTile?.rot ? { transform: `rotate(${hoverTile.rot}deg)` } : undefined}
              />
              <div>
                <div className="inspector-title">{hoveredDef.name}</div>
                <div className="inspector-desc">{hoveredDef.description}</div>
              </div>
            </>
          ) : (
            <>
              <img className="inspector-img" src={tileAssetUrl('back')} alt="Остров" />
              <div>
                <div className="inspector-title">
                  {hoverTile?.closed ? 'Неизведанная клетка' : 'Наведите на клетку'}
                </div>
                <div className="inspector-desc">
                  {hoverTile?.closed
                    ? 'Шагните пиратом сюда, чтобы открыть клетку острова.'
                    : 'Кликните по своему пирату для выбора хода. Колесо мыши приближает карту.'}
                </div>
              </div>
            </>
          )}
        </div>

        <div className={`journal-box ${journalOpen ? '' : 'collapsed'}`} aria-label="Журнал партии">
          <div className="journal-header">
            <div className="journal-title">Журнал партии</div>
            <button
              type="button"
              className="journal-toggle"
              aria-expanded={journalOpen}
              onClick={() => setJournalOpen((v) => !v)}
            >
              {journalOpen ? 'Свернуть' : `Развернуть (${game.log.length})`}
            </button>
          </div>
          {journalOpen && (
            <div className="journal-list">
              {game.log.map((line, i) => (
                <div key={i} className="journal-line">{line}</div>
              ))}
            </div>
          )}
        </div>
      </aside>

      {toast && <div className="toast-banner">{toast}</div>}

      {splash && (
        <div className="event-splash">
          <h3>{splash.title}</h3>
          <div>{splash.text}</div>
        </div>
      )}

      {game.gameover && showResults && (
        <div className="modal-backdrop" onClick={() => setShowResults(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label="Итоги партии">
            <div className="modal-head">
              <h2>Итоги партии</h2>
              <button onClick={() => setShowResults(false)}>Посмотреть поле</button>
            </div>
            <p style={{ margin: 0, color: '#dce6ee' }}>{game.gameover.reason}</p>
            <table className="results-table">
              <thead>
                <tr>
                  <th>Игрок</th>
                  <th>Цвет</th>
                  <th>Монеты</th>
                  <th>Живые пираты</th>
                </tr>
              </thead>
              <tbody>
                {[...game.players]
                  .sort((a, b) => b.coins - a.coins)
                  .map((p) => {
                    const isWinner = game.gameover!.winners.includes(p.id);
                    return (
                      <tr key={p.id} style={isWinner ? { background: 'rgba(230, 180, 76, 0.16)' } : undefined}>
                        <td>
                          <strong>{p.name}</strong> {isWinner ? '🏆' : ''}
                        </td>
                        <td>{COLOR_NAMES_RU[p.color]}</td>
                        <td><strong>{p.coins}</strong></td>
                        <td>{p.pirates.filter((pi) => pi.alive).length}/3</td>
                      </tr>
                    );
                  })}
              </tbody>
            </table>
            <div className="actions-row" style={{ justifyContent: 'flex-end' }}>
              <button onClick={() => setShowResults(false)}>Закрыть</button>
              <button className="primary hide-in-embed" onClick={onLeaveHome}>На главную</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
