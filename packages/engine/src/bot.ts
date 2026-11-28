import { apply as applyProxy } from './apply.js';
import { hasEnemyAt, isEnemyShipAt, isFortressKind, legalActions, sameCoord, shipInwardCoord } from './moves.js';
import { nextRng } from './rng.js';
import { setup as setupProxy } from './setup.js';
import { isInBounds, isIslandCoord, isSeaCoord, keyOf, rotateVec, TILE_DEFS } from './tiles.js';
import type { Coord, GameAction, GameState, PlayerState, TileState } from './types.js';

function dist(a: Coord, b: Coord): number {
  return Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]));
}

function isDangerousTile(tile: TileState | undefined): boolean {
  if (!tile || !tile.open) return false;
  return (
    tile.kind === 'cannibal' ||
    tile.kind === 'crocodile' ||
    tile.kind === 'cannon' ||
    tile.kind === 'trap' ||
    tile.kind === 'arrow_1s' ||
    tile.kind === 'arrow_1d' ||
    tile.kind === 'ice'
  );
}

function isPassableWithCoin(state: GameState, seat: number, tile: TileState | undefined, relaxed = false): boolean {
  if (!tile || !tile.open) return false;
  if (isFortressKind(tile.kind)) return false;
  const def = TILE_DEFS[tile.kind];
  if (tile.kind === 'cannibal' || tile.kind === 'cannon' || tile.kind === 'crocodile') return false;
  if (!relaxed && (tile.kind === 'trap' || tile.kind === 'ice' || tile.kind === 'horse' || Boolean(def.arrowDirs))) {
    return false;
  }
  const wp = def.whirlpoolSteps;
  if (wp ? hasEnemyAt(state, seat, tile.r, tile.c, 1) : hasEnemyAt(state, seat, tile.r, tile.c)) return false;
  return true;
}

function coinTileStepCost(tile: TileState): number {
  const def = TILE_DEFS[tile.kind];
  if (tile.kind === 'trap') return 18;
  if (tile.kind === 'ice' || tile.kind === 'horse' || def.arrowDirs) return 10;
  if (def.whirlpoolSteps) return def.whirlpoolSteps + 1;
  if (tile.kind === 'rum') return 2;
  return 1;
}

function exploreTileStepCost(tile: TileState): number {
  if (!tile.open) return 1;
  const def = TILE_DEFS[tile.kind];
  if (tile.kind === 'cannibal') return Infinity;
  if (tile.kind === 'crocodile' || tile.kind === 'cannon') return 30;
  if (tile.kind === 'arrow_1s' || tile.kind === 'arrow_1d' || tile.kind === 'ice') return 25;
  if (tile.kind === 'trap') return 20;
  if (tile.kind === 'horse' || def.arrowDirs) return 8;
  if (def.whirlpoolSteps) return def.whirlpoolSteps + 1;
  if (tile.kind === 'rum') return 2;
  return 1;
}

function dijkstraToTargets(
  state: GameState,
  targets: Coord[],
  mode: 'coinToShip' | 'coinToShipRelaxed' | 'explore',
  seat: number,
): Map<string, number> {
  const d = new Map<string, number>();
  const pq: Array<{ coord: Coord; cost: number }> = [];
  const isCoinMode = mode === 'coinToShip' || mode === 'coinToShipRelaxed';
  const relaxed = mode === 'coinToShipRelaxed';

  for (const t of targets) {
    const k = keyOf(t[0], t[1]);
    const tile = state.tiles[k];
    if (!tile) continue;
    if (isCoinMode && !isPassableWithCoin(state, seat, tile, relaxed)) continue;
    const initCost = isCoinMode ? coinTileStepCost(tile) : 0;
    if (!Number.isFinite(initCost)) continue;
    const prev = d.get(k);
    if (prev === undefined || initCost < prev) {
      d.set(k, initCost);
      pq.push({ coord: t, cost: initCost });
    }
  }

  while (pq.length > 0) {
    let bestIdx = 0;
    for (let i = 1; i < pq.length; i++) {
      if (pq[i].cost < pq[bestIdx].cost) bestIdx = i;
    }
    const { coord: [r, c], cost } = pq.splice(bestIdx, 1)[0];
    const curKey = keyOf(r, c);
    if (cost > (d.get(curKey) ?? Infinity)) continue;

    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        if (dr === 0 && dc === 0) continue;
        const nr = r + dr;
        const nc = c + dc;
        if (!isIslandCoord(nr, nc)) continue;
        const nk = keyOf(nr, nc);
        const nTile = state.tiles[nk];
        if (!nTile) continue;

        let stepCost: number;
        if (isCoinMode) {
          if (!isPassableWithCoin(state, seat, nTile, relaxed)) continue;
          stepCost = coinTileStepCost(nTile);
        } else {
          stepCost = exploreTileStepCost(nTile);
        }
        if (!Number.isFinite(stepCost)) continue;

        const nextCost = cost + stepCost;
        if (nextCost < (d.get(nk) ?? Infinity)) {
          d.set(nk, nextCost);
          pq.push({ coord: [nr, nc], cost: nextCost });
        }
      }
    }
  }

  return d;
}

function distanceToAny(map: Map<string, number>, state: GameState, from: Coord): number | undefined {
  const direct = map.get(keyOf(from[0], from[1]));
  if (direct !== undefined) return direct;
  let best: number | undefined;
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      if (dr === 0 && dc === 0) continue;
      const nr = from[0] + dr;
      const nc = from[1] + dc;
      if (!isIslandCoord(nr, nc)) continue;
      const d = map.get(keyOf(nr, nc));
      if (d !== undefined && (best === undefined || d + 1 < best)) best = d + 1;
    }
  }
  return best;
}

function bfsSeaToShip(state: GameState, player: PlayerState): Map<string, number> {  const d = new Map<string, number>();
  const start: Coord = [player.ship.r, player.ship.c];
  const q: Coord[] = [start];
  d.set(keyOf(start[0], start[1]), 0);
  let head = 0;
  while (head < q.length) {
    const [r, c] = q[head++];
    const curDist = d.get(keyOf(r, c))!;
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        if (dr === 0 && dc === 0) continue;
        const nr = r + dr;
        const nc = c + dc;
        if (!isInBounds(nr, nc) || !isSeaCoord(nr, nc)) continue;
        if (isEnemyShipAt(state, player.seat, nr, nc)) continue;
        const k = keyOf(nr, nc);
        if (d.has(k)) continue;
        d.set(k, curDist + 1);
        q.push([nr, nc]);
      }
    }
  }
  return d;
}

function scoreTargetCoord(
  state: GameState,
  player: PlayerState,
  to: Coord,
  carryingCoin: boolean,
  from?: Coord,
): number {
  const [r, c] = to;
  const shipPos: Coord = [player.ship.r, player.ship.c];
  if (sameCoord(to, shipPos)) {
    return carryingCoin ? 800 : -40;
  }
  const tile = state.tiles[keyOf(r, c)];
  if (!tile) {
    return -900;
  }
  if (!tile.open) {
    return carryingCoin ? -500 : 120 - dist(to, shipPos) * 0.2;
  }
  if (tile.kind === 'cannibal') return -1200;
  if (tile.kind === 'cannon') return carryingCoin ? -800 : -350;
  if (tile.kind === 'crocodile') return -300;
  if (tile.kind === 'rum') return carryingCoin ? -45 : -65;
  if (tile.kind === 'trap') {
    const trappedAlly = player.pirates.some((p) => p.alive && p.r === r && p.c === c && p.trapped);
    if (trappedAlly) return 420;
    const freeAllies = player.pirates.filter((p) => p.alive && !p.trapped).length;
    if (!carryingCoin && tile.coins > 0 && freeAllies >= 2) return 180;
    return -350;
  }
  if (tile.kind === 'balloon') return carryingCoin ? 700 : -180;
  if (TILE_DEFS[tile.kind].whirlpoolSteps) {
    return carryingCoin ? -25 : -35;
  }
  if (TILE_DEFS[tile.kind].arrowDirs) {
    const dirs = TILE_DEFS[tile.kind].arrowDirs!.map((v) => rotateVec(v, tile.rot));
    const allBad = dirs.every(([adr, adc]) => {
      const nr = r + adr;
      const nc = c + adc;
      if (!isIslandCoord(nr, nc)) return true;
      if (from && nr === from[0] && nc === from[1]) return true;
      const nt = state.tiles[keyOf(nr, nc)];
      return Boolean(nt?.open && (nt.kind === 'cannibal' || nt.kind === 'trap'));
    });
    if (allBad) return -500;
    return carryingCoin ? -60 : -20;
  }
  if (carryingCoin) {
    return 150 - dist(to, shipPos) * 15;
  }
  return 0;
}

export function chooseBotAction(
  state: GameState,
  playerId: string | number,
  rngState?: number,
): { action: GameAction; nextRngState: number } {
  const actions = legalActions(state, playerId);
  if (actions.length === 0) {
    throw new Error('Нет доступных действий для бота');
  }
  let rState = rngState ?? state.rngState;
  const rnd = () => {
    const step = nextRng(rState);
    rState = step.nextState;
    return step.value;
  };

  if (actions.length === 1) {
    return { action: actions[0], nextRngState: rState };
  }

  const player = state.players.find((p) => p.id === String(playerId))!;
  const shipPos: Coord = [player.ship.r, player.ship.c];

  if (state.pending) {
    let bestScore = -Infinity;
    let best: GameAction[] = [];
    for (const act of actions) {
      if (act.type !== 'choose') continue;
      const sc = act.to === null
        ? -20
        : scoreTargetCoord(state, player, act.to, state.pending.carryingCoin, state.pending.at);
      if (sc > bestScore) {
        bestScore = sc;
        best = [act];
      } else if (sc === bestScore) {
        best.push(act);
      }
    }
    const chosen = best[Math.floor(rnd() * best.length)] ?? actions[0];
    return { action: chosen, nextRngState: rState };
  }

  const shipEntryCoords: Coord[] = [];
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      const nr = shipPos[0] + dr;
      const nc = shipPos[1] + dc;
      if (isIslandCoord(nr, nc)) shipEntryCoords.push([nr, nc]);
    }
  }

  const hasSwimmer = player.pirates.some((p) => p.alive && p.inSea && !sameCoord([p.r, p.c], shipPos));
  const seaDist = hasSwimmer ? bfsSeaToShip(state, player) : null;

  let openShipDist = dijkstraToTargets(state, shipEntryCoords, 'coinToShip', player.seat);

  const normalCoinCoords: Coord[] = [];
  const trapCoinCoords: Coord[] = [];
  const allCoinCoords: Coord[] = [];
  const closedCoords: Coord[] = [];
  for (const t of Object.values(state.tiles)) {
    const k = keyOf(t.r, t.c);
    if (t.coins > 0 && t.kind !== 'cannibal') {
      allCoinCoords.push([t.r, t.c]);
      const canDeliver = openShipDist.has(k) || dist([t.r, t.c], shipPos) <= 1;
      if (canDeliver) {
        if (t.kind === 'trap') trapCoinCoords.push([t.r, t.c]);
        else normalCoinCoords.push([t.r, t.c]);
      }
    }
    if (!t.open) closedCoords.push([t.r, t.c]);
  }
  // Если остров полностью открыт, а часть монет отрезана стрелками/льдом/крепостью —
  // включаем ослабленный маршрут для всех монет, а не только для недостижимых
  if (closedCoords.length === 0 && allCoinCoords.length > 0 && normalCoinCoords.length < allCoinCoords.length) {
    openShipDist = dijkstraToTargets(state, shipEntryCoords, 'coinToShipRelaxed', player.seat);
    normalCoinCoords.length = 0;
    normalCoinCoords.push(...allCoinCoords);
  }
  // Не зацикливаемся на капкане с монетами, пока есть другие монеты или закрытые клетки
  const coinCoords = normalCoinCoords.length > 0 || closedCoords.length > 0 ? normalCoinCoords : trapCoinCoords;

  const coinDist = coinCoords.length > 0 ? dijkstraToTargets(state, coinCoords, 'explore', player.seat) : null;
  const closedDist = closedCoords.length > 0 ? dijkstraToTargets(state, closedCoords, 'explore', player.seat) : null;

  const hasCrewOnShip = player.pirates.some((p) => p.alive && sameCoord([p.r, p.c], shipPos));
  const hasRemoteEdgeCoin =
    closedCoords.length === 0 &&
    allCoinCoords.some((cc) => {
      const onMyEdge =
        (player.ship.side === 'top' && cc[0] === 1) ||
        (player.ship.side === 'bottom' && cc[0] === 11) ||
        (player.ship.side === 'left' && cc[1] === 1) ||
        (player.ship.side === 'right' && cc[1] === 11);
      return onMyEdge && dist(shipPos, cc) > 1;
    });
  const needBoardShipForEdgeCoin = !hasCrewOnShip && hasRemoteEdgeCoin;

  let bestScore = -Infinity;
  let bestAction = actions[0];
  let hasProgressCoinMove = false;
  const safeExploreActions: GameAction[] = [];

  for (const act of actions) {
    let sc = 0;

    if (act.type === 'resurrect') {
      sc = 280;
    } else if (act.type === 'pass') {
      sc = -9999;
    } else if (act.type === 'ship') {
      const nextShipC = player.ship.side === 'top' || player.ship.side === 'bottom'
        ? player.ship.c + act.dir
        : player.ship.c;
      const nextShipR = player.ship.side === 'left' || player.ship.side === 'right'
        ? player.ship.r + act.dir
        : player.ship.r;
      const curInward = shipInwardCoord(player);
      const curInwardTile = state.tiles[keyOf(curInward[0], curInward[1])];
      const nextInwardR = player.ship.side === 'top' ? 1 : player.ship.side === 'bottom' ? 11 : nextShipR;
      const nextInwardC = player.ship.side === 'left' ? 1 : player.ship.side === 'right' ? 11 : nextShipC;
      const nextInwardTile = state.tiles[keyOf(nextInwardR, nextInwardC)];

      const savesSwimmer = player.pirates.some((p) => p.alive && p.r === nextShipR && p.c === nextShipC);
      const killsEnemySwimmer = state.players.some(
        (e) => e.seat !== player.seat && e.pirates.some((p) => p.alive && p.r === nextShipR && p.c === nextShipC),
      );
      const curBlocked = isDangerousTile(curInwardTile) || (curInwardTile?.open && Boolean(TILE_DEFS[curInwardTile.kind].arrowDirs));
      const nextBlocked = isDangerousTile(nextInwardTile) || (nextInwardTile?.open && Boolean(TILE_DEFS[nextInwardTile.kind].arrowDirs));
      const nextGood = nextInwardTile && (!nextInwardTile.open || nextInwardTile.coins > 0);
      const nextKey = keyOf(nextInwardR, nextInwardC);
      const curKeyIn = keyOf(curInward[0], curInward[1]);
      const goalDistMap = coinDist ?? closedDist;
      const dCur = goalDistMap?.get(curKeyIn) ?? 999;
      const dNext = goalDistMap?.get(nextKey) ?? 999;
      const closerBonus = dNext < dCur ? 35 : 0;

      // Если на линии нашего берега есть монета (или остров уже открыт) — подводим корабль ближе к монете
      let shipToCoinBonus = 0;
      if (allCoinCoords.length > 0) {
        let bestCurD = Infinity;
        let bestNextD = Infinity;
        let edgeCoinCloser = false;
        for (const cc of allCoinCoords) {
          const dcNow = dist(shipPos, cc);
          const dcNext = dist([nextShipR, nextShipC], cc);
          if (dcNow < bestCurD) bestCurD = dcNow;
          if (dcNext < bestNextD) bestNextD = dcNext;
          const onMyEdge =
            (player.ship.side === 'top' && cc[0] === 1) ||
            (player.ship.side === 'bottom' && cc[0] === 11) ||
            (player.ship.side === 'left' && cc[1] === 1) ||
            (player.ship.side === 'right' && cc[1] === 11);
          if (onMyEdge && dcNext < dcNow) {
            edgeCoinCloser = true;
          }
        }
        if (edgeCoinCloser) {
          shipToCoinBonus = 280;
        } else if (closedCoords.length === 0 && bestNextD < bestCurD) {
          shipToCoinBonus = 120;
        }
      }

      sc =
        (savesSwimmer ? 350 : 0) +
        (killsEnemySwimmer ? 220 : 0) +
        shipToCoinBonus +
        (curBlocked ? (nextBlocked ? 60 + closerBonus : nextGood ? 240 : 160 + closerBonus) : nextInwardTile && !nextInwardTile.open ? 45 : -45);
      if (curBlocked && !nextBlocked) {
        safeExploreActions.push(act);
      }
    } else if (act.type === 'move') {
      const pirate = player.pirates[act.pirate];
      const curCoord: Coord = [pirate.r, pirate.c];
      const curKey = keyOf(pirate.r, pirate.c);
      const curTile = state.tiles[curKey];
      const destKey = keyOf(act.to[0], act.to[1]);
      const destTile = state.tiles[destKey];
      const wpSteps = curTile ? TILE_DEFS[curTile.kind].whirlpoolSteps : undefined;

      if (wpSteps && pirate.whirlpoolStep > 0 && pirate.whirlpoolStep < wpSteps) {
        sc = 75;
        safeExploreActions.push(act);
      } else if (pirate.inSea && !sameCoord(curCoord, shipPos)) {
        if (sameCoord(act.to, shipPos)) {
          sc = 450;
        } else if (seaDist && seaDist.has(destKey) && seaDist.has(curKey)) {
          const db = seaDist.get(curKey)!;
          const da = seaDist.get(destKey)!;
          sc = da < db ? 140 : -80;
        } else {
          sc = -80;
        }
      } else if (act.withCoin) {
        if (sameCoord(act.to, shipPos)) {
          sc = 1500;
          hasProgressCoinMove = true;
        } else if (destTile?.kind === 'balloon') {
          sc = 1300;
          hasProgressCoinMove = true;
        } else {
          const dBefore = openShipDist.get(curKey) ?? 999;
          const dAfter = openShipDist.get(destKey) ?? 999;
          if (dAfter < dBefore) {
            sc = 600 + (dBefore - dAfter) * 60 + scoreTargetCoord(state, player, act.to, true, curCoord) * 0.2;
            hasProgressCoinMove = true;
          } else if (dBefore === 999 && dAfter < 999) {
            sc = 500 - dAfter * 20;
            hasProgressCoinMove = true;
          } else {
            sc = -120;
          }
        }
      } else {
        sc = scoreTargetCoord(state, player, act.to, false, curCoord);

        if (
          isIslandCoord(act.to[0], act.to[1]) &&
          (!destTile || !destTile.open || (!isDangerousTile(destTile) && destTile.kind !== 'balloon'))
        ) {
          safeExploreActions.push(act);
        }

        if (sameCoord(curCoord, shipPos) && isIslandCoord(act.to[0], act.to[1])) {
          if (!isDangerousTile(destTile)) sc += 80;
        }

        if (
          state.lastEvent &&
          state.lastEvent.playerName === player.name &&
          state.lastEvent.from &&
          sameCoord(act.to, state.lastEvent.from)
        ) {
          sc -= 80;
        }

        if (curTile && curTile.coins > 0 && !openShipDist.has(curKey)) {
          if (destTile && !destTile.open && dist(act.to, shipPos) <= dist(curCoord, shipPos)) {
            sc += 260;
          }
        }

        if (needBoardShipForEdgeCoin) {
          if (sameCoord(act.to, shipPos)) {
            sc += 340;
          } else {
            const dBefore = openShipDist.get(curKey) ?? 999;
            const dAfter = openShipDist.get(destKey) ?? 999;
            if (dAfter < dBefore) sc += 180 + (dBefore - dAfter) * 30;
          }
        }

        if (destTile && destTile.coins > 0 && destTile.kind !== 'cannibal' && (openShipDist.has(destKey) || dist(act.to, shipPos) <= 1)) {
          sc += 200 + destTile.coins * 10;
        }

        if (coinDist && (!curTile || curTile.coins === 0 || !openShipDist.has(curKey)) && coinDist.has(destKey)) {
          const db = distanceToAny(coinDist, state, curCoord);
          const da = coinDist.get(destKey)!;
          if (db !== undefined && da < db) sc += (db - da) * 45;
          else if (db !== undefined && da > db) sc -= 15;
        } else if (closedDist && closedDist.has(destKey)) {
          const db = distanceToAny(closedDist, state, curCoord);
          const da = closedDist.get(destKey)!;
          if (db !== undefined && da < db) sc += (db - da) * 50;
        }
      }
    }

    sc += rnd() * 6;
    if (sc > bestScore) {
      bestScore = sc;
      bestAction = act;
    }
  }

  // Seeded epsilon-greedy (12%) для выхода из локальных циклов, когда не несём монету к кораблю
  if (!hasProgressCoinMove && safeExploreActions.length > 0 && rnd() < 0.12) {
    const picked = safeExploreActions[Math.floor(rnd() * safeExploreActions.length)];
    return { action: picked, nextRngState: rState };
  }

  return { action: bestAction, nextRngState: rState };
}

export function playBotMatch(
  playersCount: number,
  seed: string,
  maxTurns = 3000,
): { state: GameState; turns: number } {
  let state = setupProxy(playersCount, seed);
  let rState = state.rngState;
  let steps = 0;

  while (!state.gameover && steps < maxTurns) {
    const active = state.players[state.currentSeat];
    const { action, nextRngState } = chooseBotAction(state, active.id, rState);
    rState = nextRngState;
    state = applyProxy(state, action, active.id);
    steps++;
  }

  return { state, turns: steps };
}
