import {
  GRID_SIZE,
  isInBounds,
  isIslandCoord,
  isSeaCoord,
  keyOf,
  TILE_DEFS,
} from './tiles.js';
import type { Coord, GameAction, GameState, PlayerState } from './types.js';

const DIRS_8: Coord[] = [
  [-1, -1], [-1, 0], [-1, 1],
  [0, -1],           [0, 1],
  [1, -1],  [1, 0],  [1, 1],
];

export function sameCoord(a: Coord, b: Coord): boolean {
  return a[0] === b[0] && a[1] === b[1];
}

export function isOwnShip(player: PlayerState, r: number, c: number): boolean {
  return player.ship.r === r && player.ship.c === c;
}

export function isEnemyShipAt(state: GameState, seat: number, r: number, c: number): boolean {
  return state.players.some((p) => p.seat !== seat && p.ship.r === r && p.ship.c === c);
}

export function hasEnemyAt(
  state: GameState,
  seat: number,
  r: number,
  c: number,
  whirlpoolStep?: number,
): boolean {
  for (const p of state.players) {
    if (p.seat === seat) continue;
    for (const pi of p.pirates) {
      if (!pi.alive || pi.r !== r || pi.c !== c) continue;
      if (whirlpoolStep !== undefined) {
        if (pi.whirlpoolStep === whirlpoolStep) return true;
      } else {
        return true;
      }
    }
  }
  return false;
}

export function shipInwardCoord(player: PlayerState): Coord {
  const { r, c, side } = player.ship;
  if (side === 'top') return [1, c];
  if (side === 'bottom') return [11, c];
  if (side === 'left') return [r, 1];
  return [r, 11];
}

export function isFortressKind(kind: string): boolean {
  return kind === 'fortress' || kind === 'aboriginal';
}

function canVoluntaryStepTo(
  state: GameState,
  player: PlayerState,
  to: Coord,
  carryingCoin: boolean,
): boolean {
  const [r, c] = to;
  if (!isInBounds(r, c)) return false;
  if (isOwnShip(player, r, c)) return true;
  if (isEnemyShipAt(state, player.seat, r, c)) return false;

  const tile = state.tiles[keyOf(r, c)];
  if (!tile) {
    // Морская клетка
    return true;
  }

  if (!tile.open) {
    return !carryingCoin;
  }

  if (isFortressKind(tile.kind)) {
    if (carryingCoin) return false;
    if (hasEnemyAt(state, player.seat, r, c)) return false;
    return true;
  }

  const wpSteps = TILE_DEFS[tile.kind].whirlpoolSteps;
  const enemyHere = wpSteps
    ? hasEnemyAt(state, player.seat, r, c, 1)
    : hasEnemyAt(state, player.seat, r, c);

  if (carryingCoin && enemyHere) return false;
  return true;
}

export function legalActions(state: GameState, playerId: string | number): GameAction[] {
  if (state.gameover) return [];
  const pid = String(playerId);
  const player = state.players.find((p) => p.id === pid);
  if (!player || player.seat !== state.currentSeat) return [];

  if (state.pending) {
    if (state.pending.playerId !== player.id) return [];
    const actions: GameAction[] = state.pending.options.map((to) => ({
      type: 'choose',
      to,
    }));
    if (state.pending.allowStay) {
      actions.push({ type: 'choose', to: null });
    }
    return actions;
  }

  const actions: GameAction[] = [];

  for (const pirate of player.pirates) {
    if (!pirate.alive || pirate.trapped) continue;
    if (pirate.drunkUntilTurn === player.turns) continue;

    const onShip = isOwnShip(player, pirate.r, pirate.c);
    const curTile = state.tiles[keyOf(pirate.r, pirate.c)];
    const wpSteps = curTile ? TILE_DEFS[curTile.kind].whirlpoolSteps : undefined;

    // Внутри вертушки (не на последней ступени): шаг поднимает на следующую ступень
    if (wpSteps && pirate.whirlpoolStep > 0 && pirate.whirlpoolStep < wpSteps) {
      actions.push({
        type: 'move',
        pirate: pirate.id,
        to: [pirate.r, pirate.c],
        withCoin: false,
      });
      continue;
    }

    if (onShip) {
      const inward = shipInwardCoord(player);
      if (canVoluntaryStepTo(state, player, inward, false)) {
        actions.push({ type: 'move', pirate: pirate.id, to: inward, withCoin: false });
      }
      for (const [dr, dc] of DIRS_8) {
        const nr = pirate.r + dr;
        const nc = pirate.c + dc;
        if (!isSeaCoord(nr, nc)) continue;
        if (isEnemyShipAt(state, player.seat, nr, nc)) continue;
        actions.push({ type: 'move', pirate: pirate.id, to: [nr, nc], withCoin: false });
      }
      continue;
    }

    if (pirate.inSea) {
      for (const [dr, dc] of DIRS_8) {
        const nr = pirate.r + dr;
        const nc = pirate.c + dc;
        if (!isInBounds(nr, nc)) continue;
        if (isOwnShip(player, nr, nc)) {
          actions.push({ type: 'move', pirate: pirate.id, to: [nr, nc], withCoin: false });
          continue;
        }
        if (isSeaCoord(nr, nc) && !isEnemyShipAt(state, player.seat, nr, nc)) {
          actions.push({ type: 'move', pirate: pirate.id, to: [nr, nc], withCoin: false });
        }
      }
      continue;
    }

    // На острове (обычная клетка или выход с последней ступени вертушки)
    const tileCoins = curTile ? curTile.coins : 0;
    const coinVariants = tileCoins > 0 ? [false, true] : [false];

    for (const [dr, dc] of DIRS_8) {
      const nr = pirate.r + dr;
      const nc = pirate.c + dc;
      if (!isInBounds(nr, nc)) continue;
      if (!isIslandCoord(nr, nc) && !isOwnShip(player, nr, nc)) continue;

      for (const withCoin of coinVariants) {
        if (canVoluntaryStepTo(state, player, [nr, nc], withCoin)) {
          actions.push({
            type: 'move',
            pirate: pirate.id,
            to: [nr, nc],
            withCoin,
          });
        }
      }
    }
  }

  // Движение корабля: нужен хотя бы 1 живой пират на борту
  const hasCrew = player.pirates.some((p) => p.alive && isOwnShip(player, p.r, p.c));
  if (hasCrew) {
    const pos = player.ship.side === 'top' || player.ship.side === 'bottom'
      ? player.ship.c
      : player.ship.r;
    if (pos - 1 >= 2) actions.push({ type: 'ship', dir: -1 });
    if (pos + 1 <= 10) actions.push({ type: 'ship', dir: 1 });
  }

  // Воскрешение на клетке с аборигенкой
  const hasDead = player.pirates.some((p) => !p.alive);
  if (hasDead) {
    const onAboriginal = player.pirates.some((p) => {
      if (!p.alive || p.inSea) return false;
      const t = state.tiles[keyOf(p.r, p.c)];
      return Boolean(t && t.open && t.kind === 'aboriginal');
    });
    if (onAboriginal) {
      actions.push({ type: 'resurrect' });
    }
  }

  if (actions.length === 0) {
    actions.push({ type: 'pass' });
  }

  return actions;
}

export function getBoardBounds(): number {
  return GRID_SIZE;
}
