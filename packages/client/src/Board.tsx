import {
  COLOR_NAMES_RU,
  GRID_SIZE,
  isIslandCoord,
  keyOf,
  TILE_DEFS,
  type Coord,
  type GameAction,
  type GameView,
  type PirateState,
  type PlayerState,
  type ViewTile,
} from '@jackal/engine';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { tileAssetUrl } from './tiles.ts';

const CELL_PX = 64;
const GAP_PX = 2;
const PAD_PX = 10;
const BOARD_PX = GRID_SIZE * CELL_PX + (GRID_SIZE - 1) * GAP_PX + PAD_PX * 2 + 8;

interface BoardProps {
  game: GameView;
  canAct: boolean;
  selectedPirate: number | null;
  withCoin: boolean;
  highlightedSeat: number | null;
  manualMovePirate: { seat: number; pirate: number } | null;
  onSelectPirate: (pirateId: number | null) => void;
  onAction: (action: GameAction) => void;
  onHoverTile: (tile: ViewTile | null) => void;
  onNotice: (text: string) => void;
}

function same(a: Coord, b: Coord): boolean {
  return a[0] === b[0] && a[1] === b[1];
}

export function Board({
  game,
  canAct,
  selectedPirate,
  withCoin,
  highlightedSeat,
  manualMovePirate,
  onSelectPirate,
  onAction,
  onHoverTile,
  onNotice,
}: BoardProps) {
  const stageRef = useRef<HTMLDivElement>(null);
  const [transform, setTransform] = useState({ x: 20, y: 50, scale: 0.8 });
  const hasUserMovedRef = useRef(false);
  const dragRef = useRef<{
    active: boolean;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    moved: boolean;
  } | null>(null);
  const suppressClickRef = useRef(false);
  const [newlyOpened, setNewlyOpened] = useState<Set<string>>(new Set());
  const prevOpenRef = useRef<Set<string> | null>(null);

  // Отслеживаем свежеоткрытые клетки для анимации переворота
  useEffect(() => {
    const openNow = new Set<string>();
    for (const [k, t] of Object.entries(game.tiles)) {
      if (!t.closed) openNow.add(k);
    }
    if (prevOpenRef.current) {
      const diff = new Set<string>();
      for (const k of openNow) {
        if (!prevOpenRef.current.has(k)) diff.add(k);
      }
      if (diff.size > 0) {
        setNewlyOpened(diff);
        const timer = window.setTimeout(() => setNewlyOpened(new Set()), 600);
        prevOpenRef.current = openNow;
        return () => window.clearTimeout(timer);
      }
    }
    prevOpenRef.current = openNow;
  }, [game.tiles]);

  const fitToStage = useCallback(() => {
    const el = stageRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const topBar = el.querySelector('.board-top-bar');
    const padTop = topBar ? Math.ceil(topBar.getBoundingClientRect().height) + 18 : 58;
    const availW = Math.max(200, rect.width - 24);
    const availH = Math.max(200, rect.height - padTop - 16);
    const scale = Math.max(0.32, Math.min(1.4, Math.min(availW / BOARD_PX, availH / BOARD_PX)));
    const x = (rect.width - BOARD_PX * scale) / 2;
    const y = padTop + (rect.height - padTop - BOARD_PX * scale) / 2;
    setTransform({ x, y, scale });
  }, []);

  useEffect(() => {
    if (!hasUserMovedRef.current) {
      fitToStage();
    }
    const onResize = () => {
      if (!hasUserMovedRef.current) fitToStage();
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [fitToStage]);

  // Зум колесом к курсору с { passive: false }
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      hasUserMovedRef.current = true;
      const rect = el.getBoundingClientRect();
      const cx = e.clientX - rect.left;
      const cy = e.clientY - rect.top;
      const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
      setTransform((prev) => {
        const nextScale = Math.max(0.28, Math.min(2.4, prev.scale * factor));
        const ratio = nextScale / prev.scale;
        return {
          scale: nextScale,
          x: cx - (cx - prev.x) * ratio,
          y: cy - (cy - prev.y) * ratio,
        };
      });
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  const zoomBy = (factor: number) => {
    const el = stageRef.current;
    if (!el) return;
    hasUserMovedRef.current = true;
    const rect = el.getBoundingClientRect();
    const cx = rect.width / 2;
    const cy = rect.height / 2;
    setTransform((prev) => {
      const nextScale = Math.max(0.28, Math.min(2.4, prev.scale * factor));
      const ratio = nextScale / prev.scale;
      return {
        scale: nextScale,
        x: cx - (cx - prev.x) * ratio,
        y: cy - (cy - prev.y) * ratio,
      };
    });
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    suppressClickRef.current = false;
    if ((e.target as HTMLElement).closest('button')) {
      dragRef.current = null;
      return;
    }
    dragRef.current = {
      active: true,
      startX: e.clientX,
      startY: e.clientY,
      origX: transform.x,
      origY: transform.y,
      moved: false,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (!d || !d.active) return;
    const dx = e.clientX - d.startX;
    const dy = e.clientY - d.startY;
    if (Math.abs(dx) > 4 || Math.abs(dy) > 4) {
      d.moved = true;
      hasUserMovedRef.current = true;
      setTransform((prev) => ({ ...prev, x: d.origX + dx, y: d.origY + dy }));
    }
  };

  const handlePointerUp = () => {
    const wasMoved = Boolean(dragRef.current?.moved);
    dragRef.current = null;
    if (wasMoved) {
      suppressClickRef.current = true;
      window.setTimeout(() => {
        suppressClickRef.current = false;
      }, 0);
    }
  };

  const activePlayer = game.players[game.currentSeat];

  const legalMoveTargets = useMemo(() => {
    const map = new Map<string, GameAction>();
    if (!canAct) return map;

    if (game.pending) {
      for (const act of game.legalActions) {
        if (act.type === 'choose' && act.to) {
          map.set(keyOf(act.to[0], act.to[1]), act);
        }
      }
      return map;
    }

    if (selectedPirate !== null) {
      const candidates = game.legalActions.filter(
        (a): a is Extract<GameAction, { type: 'move' }> => a.type === 'move' && a.pirate === selectedPirate,
      );
      for (const act of candidates) {
        if (Boolean(act.withCoin) !== withCoin) continue;
        const k = keyOf(act.to[0], act.to[1]);
        map.set(k, act);
      }
    }
    return map;
  }, [canAct, game.legalActions, game.pending, selectedPirate, withCoin]);

  const shipDirs = useMemo(() => {
    if (!canAct || game.pending) return { minus: false, plus: false };
    return {
      minus: game.legalActions.some((a) => a.type === 'ship' && a.dir === -1),
      plus: game.legalActions.some((a) => a.type === 'ship' && a.dir === 1),
    };
  }, [canAct, game.legalActions, game.pending]);

  const selectablePirates = useMemo(() => {
    const set = new Set<number>();
    if (!canAct || game.pending) return set;
    for (const a of game.legalActions) {
      if (a.type === 'move') set.add(a.pirate);
    }
    return set;
  }, [canAct, game.legalActions, game.pending]);

  // Группируем пиратов и корабли по клеткам
  const cellContents = useMemo(() => {
    const piratesByCell = new Map<string, Array<{ player: PlayerState; pirate: PirateState }>>();
    const shipByCell = new Map<string, PlayerState>();
    for (const p of game.players) {
      shipByCell.set(keyOf(p.ship.r, p.ship.c), p);
      for (const pi of p.pirates) {
        if (!pi.alive) continue;
        const k = keyOf(pi.r, pi.c);
        const list = piratesByCell.get(k) ?? [];
        list.push({ player: p, pirate: pi });
        piratesByCell.set(k, list);
      }
    }
    return { piratesByCell, shipByCell };
  }, [game.players]);

  const onPirateClick = (e: React.MouseEvent, player: PlayerState, pirate: PirateState) => {
    e.stopPropagation();
    if (suppressClickRef.current) return;
    if (manualMovePirate) {
      onCellClick(pirate.r, pirate.c);
      return;
    }
    if (game.gameover) return;
    if (game.pending) {
      onNotice(
        canAct
          ? 'Сначала выберите направление на подсвеченной клетке.'
          : `Сейчас ход игрока ${activePlayer.name} (${COLOR_NAMES_RU[activePlayer.color]}).`,
      );
      return;
    }
    if (!canAct) {
      onNotice(`Сейчас ход игрока ${activePlayer.name} (${COLOR_NAMES_RU[activePlayer.color]}).`);
      return;
    }
    if (selectedPirate === pirate.id) {
      // Если единственный доступный ход — шаг по вертушке на этой же клетке,
      // повторный клик по фишке должен делать шаг, а не снимать выбор.
      const selfAction = legalMoveTargets.get(keyOf(pirate.r, pirate.c));
      if (selfAction && selfAction.type === 'move') {
        onAction(selfAction);
        onSelectPirate(null);
        return;
      }
      onSelectPirate(null);
      return;
    }

    // Клик по любой фишке (своей или чужой) на подсвеченной клетке — это ход выбранным пиратом:
    // так можно зайти на свою фишку или атаковать врага, не целясь в пустой угол клетки.
    if (selectedPirate !== null) {
      const moveTo = legalMoveTargets.get(keyOf(pirate.r, pirate.c));
      if (moveTo && moveTo.type === 'move') {
        onAction(moveTo);
        onSelectPirate(null);
        return;
      }
    }

    if (player.seat !== game.currentSeat) {
      onNotice('Это чужой пират. Выберите свою фишку или подсвеченную клетку для атаки.');
      return;
    }
    if (!selectablePirates.has(pirate.id)) {
      const drunk = pirate.drunkUntilTurn === player.turns;
      onNotice(
        pirate.trapped
          ? 'Этот пират в капкане и пропускает ход.'
          : drunk
            ? 'Этот пират пьян и пропускает ход.'
            : 'У этого пирата нет доступных ходов.',
      );
      return;
    }

    onSelectPirate(pirate.id);
  };

  const onCellClick = (r: number, c: number) => {
    if (suppressClickRef.current) return;
    if (manualMovePirate) {
      onAction({
        type: 'manual',
        op: 'movePirate',
        seat: manualMovePirate.seat,
        pirate: manualMovePirate.pirate,
        to: [r, c],
      });
      return;
    }
    const act = legalMoveTargets.get(keyOf(r, c));
    if (act) {
      onAction(act);
      onSelectPirate(null);
      return;
    }
    // Клик по клетке (а не точно по фишке) тоже выбирает своего пирата:
    // так проще попасть, когда фишка стоит на пёстром арте клетки.
    const here = cellContents.piratesByCell.get(keyOf(r, c)) ?? [];
    const selectableHere = here.filter(
      ({ player, pirate }) => player.seat === game.currentSeat && selectablePirates.has(pirate.id),
    );
    const ownHere = here.filter(({ player }) => player.seat === game.currentSeat);
    if (selectedPirate !== null) {
      const other = selectableHere.find(({ pirate }) => pirate.id !== selectedPirate);
      if (other) {
        onSelectPirate(other.pirate.id);
        return;
      }
      onSelectPirate(null);
      return;
    }
    if (selectableHere.length > 0) {
      onSelectPirate(selectableHere[0].pirate.id);
      return;
    }
    if (ownHere.length > 0) {
      const { player, pirate } = ownHere[0];
      onNotice(
        pirate.trapped
          ? 'Этот пират в капкане и пропускает ход.'
          : pirate.drunkUntilTurn === player.turns
            ? 'Этот пират пьян и пропускает ход.'
            : 'У этого пирата нет доступных ходов.',
      );
    }
  };

  const cells: Array<{ r: number; c: number }> = [];
  for (let r = 0; r < GRID_SIZE; r++) {
    for (let c = 0; c < GRID_SIZE; c++) {
      cells.push({ r, c });
    }
  }

  return (
    <div
      ref={stageRef}
      className="board-stage"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onDoubleClick={(e) => {
        if ((e.target as HTMLElement).closest('button')) return;
        hasUserMovedRef.current = false;
        fitToStage();
      }}
    >
      <div className="board-top-bar">
        <div className={`turn-pill ${canAct ? 'mine' : ''}`}>
          <span
            className={`player-swatch color-${activePlayer.color}`}
            title={COLOR_NAMES_RU[activePlayer.color]}
          />
          <strong className="turn-name">{activePlayer.name}</strong>
          <span>{game.prompt}</span>
          {game.pending?.allowStay && canAct && (
            <button
              className="primary"
              onClick={() => onAction({ type: 'choose', to: null })}
            >
              Остаться на клетке
            </button>
          )}
        </div>

        <div className="zoom-controls" aria-label="Масштаб поля">
          <button onClick={() => zoomBy(1 / 1.18)} title="Уменьшить">−</button>
          <span className="zoom-pct">{Math.round(transform.scale * 100)}%</span>
          <button onClick={() => zoomBy(1.18)} title="Увеличить">+</button>
          <button
            onClick={() => {
              hasUserMovedRef.current = false;
              fitToStage();
            }}
            title="Показать всё поле"
          >
            Всё поле
          </button>
        </div>
      </div>

      <div
        className="board-canvas"
        style={{
          width: BOARD_PX,
          height: BOARD_PX,
          transform: `translate(${transform.x}px, ${transform.y}px) scale(${transform.scale})`,
        }}
      >
        <div className="board-grid" role="grid" aria-label="Игровое поле Остров Шакала">
          {cells.map(({ r, c }) => {
            const k = keyOf(r, c);
            const isIsland = isIslandCoord(r, c);
            const tile = game.tiles[k];
            const shipOwner = cellContents.shipByCell.get(k);
            const cellPirates = cellContents.piratesByCell.get(k) ?? [];
            const legalAct = legalMoveTargets.get(k);
            const isLegal = Boolean(legalAct);
            const isManualTarget = Boolean(manualMovePirate);
            const isLastTarget = Boolean(game.lastEvent?.to && same(game.lastEvent.to, [r, c]));
            const isFresh = newlyOpened.has(k);

            let bgImg = tileAssetUrl('sea');
            let tileRot = 0;
            if (isIsland && tile) {
              if (tile.closed) {
                bgImg = tileAssetUrl('back');
              } else if (tile.kind) {
                bgImg = tileAssetUrl(tile.kind);
                tileRot = tile.rot ?? 0;
              }
            }

            const titleParts: string[] = [];
            if (tile && !tile.closed && tile.kind) {
              const def = TILE_DEFS[tile.kind];
              titleParts.push(def.name);
              if (tile.coins > 0) titleParts.push(`монет: ${tile.coins}`);
            } else if (isIsland) {
              titleParts.push('Закрытая клетка');
            } else {
              titleParts.push('Море');
            }

            const showShipArrows = shipOwner && shipOwner.seat === game.currentSeat && (shipDirs.minus || shipDirs.plus);
            const horiz = shipOwner?.ship.side === 'top' || shipOwner?.ship.side === 'bottom';

            return (
              <div
                key={k}
                role="gridcell"
                className={[
                  'cell',
                  isLegal ? 'legal-target' : '',
                  isManualTarget ? 'manual-target' : '',
                  legalAct && game.pending ? 'legal-pending' : '',
                  isFresh ? 'just-opened' : '',
                  isLastTarget ? 'last-target' : '',
                  tile?.used ? 'used-tile' : '',
                ]
                  .filter(Boolean)
                  .join(' ')}
                title={titleParts.join(' · ')}
                onClick={() => onCellClick(r, c)}
                onMouseEnter={() => onHoverTile(tile ?? null)}
              >
                <img
                  className="cell-bg"
                  src={bgImg}
                  alt={titleParts[0]}
                  style={{ '--tile-rot': `${tileRot}deg` } as React.CSSProperties}
                />

                {shipOwner && (
                  <div className={`ship-wrap ${highlightedSeat === shipOwner.seat ? 'highlighted' : ''}`}>
                    <img
                      src={tileAssetUrl(`ship_${shipOwner.color}`)}
                      alt={`Корабль (${shipOwner.name})`}
                    />
                    {showShipArrows && (
                      <div className="ship-arrows">
                        {shipDirs.minus && (
                          <button
                            className="ship-arrow-btn"
                            style={
                              horiz
                                ? { left: -6, top: '50%', transform: 'translateY(-50%)' }
                                : { top: -6, left: '50%', transform: 'translateX(-50%)' }
                            }
                            title="Сдвинуть корабль"
                            onClick={(e) => {
                              e.stopPropagation();
                              onAction({ type: 'ship', dir: -1 });
                            }}
                          >
                            {horiz ? '◀' : '▲'}
                          </button>
                        )}
                        {shipDirs.plus && (
                          <button
                            className="ship-arrow-btn"
                            style={
                              horiz
                                ? { right: -6, top: '50%', transform: 'translateY(-50%)' }
                                : { bottom: -6, left: '50%', transform: 'translateX(-50%)' }
                            }
                            title="Сдвинуть корабль"
                            onClick={(e) => {
                              e.stopPropagation();
                              onAction({ type: 'ship', dir: 1 });
                            }}
                          >
                            {horiz ? '▶' : '▼'}
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {tile && tile.coins > 0 && (
                  <div className="coin-stack" title={`Монет на клетке: ${tile.coins}`}>
                    <img src={tileAssetUrl('coin')} alt="Монета" />
                    <span>{tile.coins}</span>
                  </div>
                )}

                {cellPirates.length > 0 && (
                  <div className={`pirates-cluster ${cellPirates.length === 1 ? 'single' : ''}`}>
                    {cellPirates.map(({ player, pirate }) => {
                      const isSel = selectedPirate === pirate.id && player.seat === game.currentSeat;
                      const isCan =
                        canAct &&
                        !game.pending &&
                        player.seat === game.currentSeat &&
                        selectablePirates.has(pirate.id);
                      const isHi = highlightedSeat === player.seat;
                      const wpSteps = tile?.kind ? TILE_DEFS[tile.kind].whirlpoolSteps : undefined;
                      const drunk = pirate.drunkUntilTurn === player.turns;

                      let badge = '';
                      if (pirate.trapped) badge = '⛓';
                      else if (drunk) badge = '🍺';
                      else if (wpSteps && pirate.whirlpoolStep > 0) badge = `${pirate.whirlpoolStep}/${wpSteps}`;

                      return (
                        <button
                          key={`${player.seat}-${pirate.id}`}
                          type="button"
                          className={[
                            'pirate-token',
                            isCan ? 'selectable' : '',
                            isSel ? 'selected' : '',
                            isHi ? 'highlighted' : '',
                          ]
                            .filter(Boolean)
                            .join(' ')}
                          title={`${player.name} (${COLOR_NAMES_RU[player.color]})`}
                          onClick={(e) => onPirateClick(e, player, pirate)}
                        >
                          <img src={tileAssetUrl(`pirate_${player.color}`)} alt={player.name} />
                          <span className="pirate-glyph" aria-hidden="true">☠</span>
                          {badge && <span className="pirate-badge">{badge}</span>}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
