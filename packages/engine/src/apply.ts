import {
  hasEnemyAt,
  isEnemyShipAt,
  isFortressKind,
  isOwnShip,
  legalActions,
  sameCoord,
} from './moves.js';
import {
  GRID_SIZE,
  isInBounds,
  isIslandCoord,
  isSeaCoord,
  keyOf,
  rotateVec,
  TILE_DEFS,
} from './tiles.js';
import type {
  Coord,
  GameAction,
  GameOverResult,
  GameState,
  LastEvent,
  PirateState,
  PlayerState,
  TileKind,
} from './types.js';

function pushLog(state: GameState, line: string): void {
  state.log.push(line);
  if (state.log.length > 250) {
    state.log.splice(0, state.log.length - 250);
  }
}

function emitEvent(
  state: GameState,
  type: LastEvent['type'],
  playerName: string,
  text: string,
  extra?: { from?: Coord; to?: Coord; tileKind?: TileKind },
): void {
  state.eventSeq += 1;
  state.lastEvent = {
    seq: state.eventSeq,
    type,
    playerName,
    text,
    ...extra,
  };
}

function sendPirateToShip(state: GameState, owner: PlayerState, pirate: PirateState): void {
  pirate.r = owner.ship.r;
  pirate.c = owner.ship.c;
  pirate.inSea = false;
  pirate.trapped = false;
  pirate.whirlpoolStep = 0;
  pirate.drunkUntilTurn = null;
}

function killPirate(pirate: PirateState): void {
  pirate.alive = false;
  pirate.r = -1;
  pirate.c = -1;
  pirate.inSea = false;
  pirate.trapped = false;
  pirate.whirlpoolStep = 0;
  pirate.drunkUntilTurn = null;
}

function combatAt(
  state: GameState,
  attacker: PlayerState,
  r: number,
  c: number,
  whirlpoolStep?: number,
): boolean {
  let hit = false;
  for (const enemy of state.players) {
    if (enemy.seat === attacker.seat) continue;
    for (const pi of enemy.pirates) {
      if (!pi.alive || pi.r !== r || pi.c !== c) continue;
      if (whirlpoolStep !== undefined && pi.whirlpoolStep !== whirlpoolStep) continue;
      sendPirateToShip(state, enemy, pi);
      hit = true;
      pushLog(state, `${attacker.name} выбивает пирата игрока ${enemy.name} обратно на корабль.`);
    }
  }
  return hit;
}

export function countRemainingCoins(state: GameState): number {
  let remaining = 0;
  for (const tile of Object.values(state.tiles)) {
    remaining += tile.coins;
    if (!tile.open) {
      const chest = TILE_DEFS[tile.kind].chestCoins;
      if (chest) remaining += chest;
    }
  }
  if (state.pending?.carryingCoin) {
    remaining += 1;
  }
  return remaining;
}

export function computeGameOver(state: GameState): GameOverResult | null {
  const scores: Record<string, number> = {};
  for (const p of state.players) {
    scores[p.id] = p.coins;
  }

  const nonSunk = state.totalCoins - state.sunkCoins;
  const remaining = countRemainingCoins(state);

  // Досрочная победа: у кого-то строго больше половины ещё не утонувших монет
  for (const p of state.players) {
    if (p.coins * 2 > nonSunk) {
      return {
        winners: [p.id],
        scores,
        reason: `${p.name} собрал больше половины уцелевших монет (${p.coins} из ${nonSunk}).`,
      };
    }
  }

  const allStuck = state.players.every((p) => p.pirates.every((pi) => !pi.alive || pi.trapped));
  let cannibalCoins = 0;
  for (const tile of Object.values(state.tiles)) {
    if (tile.open && tile.kind === 'cannibal') cannibalCoins += tile.coins;
  }
  const retrievableRemaining = remaining - cannibalCoins;

  if (retrievableRemaining <= 0 || allStuck) {
    const maxCoins = Math.max(...state.players.map((p) => p.coins));
    const winners = state.players.filter((p) => p.coins === maxCoins).map((p) => p.id);
    const reason = allStuck && retrievableRemaining > 0
      ? 'Не осталось свободных пиратов, способных продолжить игру.'
      : 'Все доступные монеты найдены и перенесены с острова.';
    return { winners, scores, reason };
  }

  return null;
}

function advanceTurn(state: GameState): void {
  const player = state.players[state.currentSeat];
  player.turns += 1;

  const over = computeGameOver(state);
  if (over) {
    state.gameover = over;
    const winnerNames = over.winners
      .map((id) => state.players.find((p) => p.id === id)?.name ?? id)
      .join(', ');
    pushLog(state, `Игра окончена! ${over.reason} Победитель: ${winnerNames}.`);
    return;
  }

  state.turn += 1;
  state.currentSeat = (state.currentSeat + 1) % state.players.length;
}

function resolveArrival(
  state: GameState,
  player: PlayerState,
  pirate: PirateState,
  to: Coord,
  from: Coord,
  carryingCoin: boolean,
  visited: string[],
  coinFrom: Coord | null = null,
  fromPlane = false,
): boolean {
  // Возвращает true, если цепочка завершена (нет pending)
  const [r, c] = to;

  // 1. Чужой корабль -> гибель пирата, монета тонет
  if (isEnemyShipAt(state, player.seat, r, c)) {
    killPirate(pirate);
    if (carryingCoin) {
      state.sunkCoins += 1;
      pushLog(state, `Пират игрока ${player.name} попал на чужой корабль и погиб; монета утонула.`);
    } else {
      pushLog(state, `Пират игрока ${player.name} попал на чужой корабль и погиб.`);
    }
    emitEvent(state, 'death', player.name, `${player.name} потерял пирата на чужом корабле.`, { from, to });
    return true;
  }

  // 2. Свой корабль -> возвращение на борт, монета в трюм
  if (isOwnShip(player, r, c)) {
    sendPirateToShip(state, player, pirate);
    if (carryingCoin) {
      player.coins += 1;
      pushLog(state, `${player.name} доставил монету на корабль (всего в трюме: ${player.coins}).`);
      emitEvent(state, 'coin', player.name, `${player.name} доставил монету на корабль!`, { from, to });
    } else {
      pushLog(state, `Пират игрока ${player.name} вернулся на корабль.`);
      emitEvent(state, 'move', player.name, `${player.name} вернулся на корабль.`, { from, to });
    }
    return true;
  }

  // 3. Море -> пират плывёт, монета тонет
  if (isSeaCoord(r, c)) {
    combatAt(state, player, r, c);
    pirate.r = r;
    pirate.c = c;
    pirate.inSea = true;
    pirate.trapped = false;
    pirate.whirlpoolStep = 0;
    if (carryingCoin) {
      state.sunkCoins += 1;
      pushLog(state, `${player.name} упал в море — монета утонула.`);
    } else {
      pushLog(state, `Пират игрока ${player.name} оказался в море.`);
    }
    emitEvent(state, 'move', player.name, `${player.name} в море.`, { from, to });
    return true;
  }

  // 4. Клетка острова
  const tile = state.tiles[keyOf(r, c)];
  if (!tile) {
    throw new Error(`Клетка ${r},${c} не найдена`);
  }

  const dr = r - from[0];
  const dc = c - from[1];
  const visitKey = `${r},${c}:${dr},${dc}`;
  if (visited.includes(visitKey)) {
    killPirate(pirate);
    if (carryingCoin) {
      state.sunkCoins += 1;
      pushLog(state, `Пират игрока ${player.name} зациклился и погиб; монета потеряна.`);
    } else {
      pushLog(state, `Пират игрока ${player.name} попал в бесконечный цикл и погиб.`);
    }
    emitEvent(state, 'death', player.name, `${player.name}: пират погиб в бесконечном цикле.`, { from, to });
    return true;
  }
  const nextVisited = visited.concat(visitKey);

  const def = TILE_DEFS[tile.kind];
  const coinForbidden = !tile.open || isFortressKind(tile.kind);
  const coinOrigin = coinFrom ?? from;
  let coin = carryingCoin;
  let justOpened = false;
  if (!tile.open) {
    tile.open = true;
    justOpened = true;
    if (def.chestCoins) {
      tile.coins += def.chestCoins;
    }
    pushLog(state, `${player.name} открывает клетку «${def.name}».`);
  }

  // Монета не может попасть на закрытую клетку или в крепость даже по цепочке:
  // она остаётся там, откуда пират начал ход.
  if (coin && coinForbidden) {
    const originTile = state.tiles[keyOf(coinOrigin[0], coinOrigin[1])];
    if (originTile) originTile.coins += 1;
    coin = false;
    pushLog(state, `Монета осталась на клетке ${coinOrigin[0]},${coinOrigin[1]}.`);
  }

  // Особые клетки цепочки
  if (def.arrowDirs) {
    const dirs = def.arrowDirs.map((d) => rotateVec(d, tile.rot));
    const options = dirs
      .map(([adr, adc]) => [r + adr, c + adc] as Coord)
      .filter(([nr, nc]) => isInBounds(nr, nc));
    if (options.length === 1) {
      return resolveArrival(state, player, pirate, options[0], to, coin, nextVisited, coinOrigin);
    }
    pirate.r = r;
    pirate.c = c;
    pirate.inSea = false;
    pirate.trapped = false;
    pirate.whirlpoolStep = 0;
    state.pending = {
      type: 'arrow',
      playerId: player.id,
      pirate: pirate.id,
      at: to,
      options,
      carryingCoin: coin,
      coinFrom: coinOrigin,
      visited: nextVisited,
    };
    emitEvent(state, 'reveal', player.name, `${player.name} попал на стрелку — выбор направления.`, {
      from,
      to,
      tileKind: tile.kind,
    });
    return false;
  }

  if (tile.kind === 'ice' && !fromPlane) {
    let nr = r + dr;
    let nc = c + dc;
    if (!isInBounds(nr, nc)) {
      nr = Math.max(0, Math.min(GRID_SIZE - 1, nr));
      nc = Math.max(0, Math.min(GRID_SIZE - 1, nc));
    }
    return resolveArrival(state, player, pirate, [nr, nc], to, coin, nextVisited, coinOrigin);
  }

  if (tile.kind === 'horse') {
    const knightOffsets: Coord[] = [
      [-2, -1], [-2, 1], [-1, -2], [-1, 2],
      [1, -2], [1, 2], [2, -1], [2, 1],
    ];
    const options = knightOffsets
      .map(([kdr, kdc]) => [r + kdr, c + kdc] as Coord)
      .filter(([nr, nc]) => isInBounds(nr, nc));
    pirate.r = r;
    pirate.c = c;
    pirate.inSea = false;
    pirate.trapped = false;
    pirate.whirlpoolStep = 0;
    state.pending = {
      type: 'horse',
      playerId: player.id,
      pirate: pirate.id,
      at: to,
      options,
      carryingCoin: coin,
      coinFrom: coinOrigin,
      visited: nextVisited,
    };
    emitEvent(state, 'reveal', player.name, `${player.name} попал на коня — прыжок конём!`, {
      from,
      to,
      tileKind: tile.kind,
    });
    return false;
  }

  if (tile.kind === 'crocodile') {
    pushLog(state, `Крокодил отгоняет пирата игрока ${player.name} обратно.`);
    return resolveArrival(state, player, pirate, from, to, coin, nextVisited, coinOrigin);
  }

  if (tile.kind === 'cannon') {
    const [cdr, cdc] = rotateVec(def.cannonDir ?? [-1, 0], tile.rot);
    let nr = r + cdr;
    let nc = c + cdc;
    while (isInBounds(nr, nc) && !isSeaCoord(nr, nc)) {
      nr += cdr;
      nc += cdc;
    }
    if (!isInBounds(nr, nc)) {
      nr = Math.max(0, Math.min(GRID_SIZE - 1, nr));
      nc = Math.max(0, Math.min(GRID_SIZE - 1, nc));
    }
    if (coin) {
      state.sunkCoins += 1;
      pushLog(state, `Пушка выстрелила пирата игрока ${player.name} в море — монета утонула!`);
    } else {
      pushLog(state, `Пушка выстрелила пирата игрока ${player.name} в море!`);
    }
    emitEvent(state, 'cannon', player.name, `${player.name} выстрелил из пушки в море!`, {
      from: to,
      to: [nr, nc],
      tileKind: tile.kind,
    });
    return resolveArrival(state, player, pirate, [nr, nc], to, false, nextVisited);
  }

  if (tile.kind === 'balloon') {
    sendPirateToShip(state, player, pirate);
    if (coin) {
      player.coins += 1;
      pushLog(state, `${player.name} улетел на воздушном шаре на свой корабль с монетой!`);
    } else {
      pushLog(state, `${player.name} улетел на воздушном шаре на свой корабль.`);
    }
    emitEvent(state, 'balloon', player.name, `${player.name} улетел на воздушном шаре на корабль!`, {
      from: to,
      to: [player.ship.r, player.ship.c],
      tileKind: tile.kind,
    });
    return true;
  }

  if (tile.kind === 'cannibal') {
    killPirate(pirate);
    if (coin) {
      tile.coins += 1;
      pushLog(state, `Людоед съел пирата игрока ${player.name}! Монета осталась на клетке.`);
    } else {
      pushLog(state, `Людоед съел пирата игрока ${player.name}!`);
    }
    emitEvent(state, 'death', player.name, `Людоед съел пирата игрока ${player.name}!`, {
      from,
      to,
      tileKind: tile.kind,
    });
    return true;
  }

  if (tile.kind === 'plane' && !tile.used) {
    combatAt(state, player, r, c);
    pirate.r = r;
    pirate.c = c;
    pirate.inSea = false;
    pirate.trapped = false;
    pirate.whirlpoolStep = 0;

    const options: Coord[] = [];
    for (let ir = 1; ir <= 11; ir++) {
      for (let ic = 1; ic <= 11; ic++) {
        if (!isIslandCoord(ir, ic)) continue;
        if (ir === r && ic === c) continue;
        const target = state.tiles[keyOf(ir, ic)];
        if (coin) {
          if (!target.open) continue;
          if (isFortressKind(target.kind)) continue;
          const wp = TILE_DEFS[target.kind].whirlpoolSteps;
          if (wp ? hasEnemyAt(state, player.seat, ir, ic, 1) : hasEnemyAt(state, player.seat, ir, ic)) continue;
        } else if (target.open && isFortressKind(target.kind) && hasEnemyAt(state, player.seat, ir, ic)) {
          continue;
        }
        options.push([ir, ic]);
      }
    }
    options.push([player.ship.r, player.ship.c]);

    state.pending = {
      type: 'plane',
      playerId: player.id,
      pirate: pirate.id,
      at: to,
      options,
      allowStay: true,
      carryingCoin: coin,
      coinFrom: coinOrigin,
      visited: nextVisited,
    };
    emitEvent(state, 'plane', player.name, `${player.name} сел в самолёт!`, {
      from,
      to,
      tileKind: tile.kind,
    });
    return false;
  }

  if (def.whirlpoolSteps) {
    const hit = combatAt(state, player, r, c, 1);
    pirate.r = r;
    pirate.c = c;
    pirate.inSea = false;
    pirate.trapped = false;
    pirate.whirlpoolStep = 1;
    if (coin) tile.coins += 1;
    emitEvent(
      state,
      hit ? 'combat' : justOpened ? 'reveal' : 'move',
      player.name,
      `${player.name} зашёл в ${def.name} (ступень 1/${def.whirlpoolSteps}).`,
      { from, to, tileKind: tile.kind },
    );
    return true;
  }

  if (tile.kind === 'trap') {
    combatAt(state, player, r, c);
    const trappedAlly = player.pirates.find(
      (p) => p.id !== pirate.id && p.alive && p.r === r && p.c === c && p.trapped,
    );
    pirate.r = r;
    pirate.c = c;
    pirate.inSea = false;
    pirate.whirlpoolStep = 0;
    if (trappedAlly) {
      trappedAlly.trapped = false;
      pirate.trapped = false;
      pushLog(state, `${player.name} освободил своего пирата из капкана!`);
    } else {
      pirate.trapped = true;
      pushLog(state, `Пират игрока ${player.name} попал в капкан.`);
    }
    if (coin) tile.coins += 1;
    emitEvent(state, justOpened ? 'reveal' : 'move', player.name, `${player.name}: капкан.`, {
      from,
      to,
      tileKind: tile.kind,
    });
    return true;
  }

  if (tile.kind === 'rum') {
    const hit = combatAt(state, player, r, c);
    pirate.r = r;
    pirate.c = c;
    pirate.inSea = false;
    pirate.trapped = false;
    pirate.whirlpoolStep = 0;
    pirate.drunkUntilTurn = player.turns + 1;
    if (coin) tile.coins += 1;
    pushLog(state, `Пират игрока ${player.name} выпил ром и пропустит свой следующий ход.`);
    emitEvent(state, hit ? 'combat' : justOpened ? 'reveal' : 'move', player.name, `${player.name} нашёл бочку рома!`, {
      from,
      to,
      tileKind: tile.kind,
    });
    return true;
  }

  if (isFortressKind(tile.kind)) {
    if (hasEnemyAt(state, player.seat, r, c)) {
      killPirate(pirate);
      pushLog(state, `Пират игрока ${player.name} погиб, войдя в крепость, занятую врагом.`);
      emitEvent(state, 'death', player.name, `${player.name} погиб в занятой врагом крепости.`, {
        from,
        to,
        tileKind: tile.kind,
      });
      return true;
    }
    pirate.r = r;
    pirate.c = c;
    pirate.inSea = false;
    pirate.trapped = false;
    pirate.whirlpoolStep = 0;
    if (coin) tile.coins += 1;
    emitEvent(state, justOpened ? 'reveal' : 'move', player.name, `${player.name} вошёл в «${def.name}».`, {
      from,
      to,
      tileKind: tile.kind,
    });
    return true;
  }

  // Обычные клетки, сундуки, использованный самолёт
  const hit = combatAt(state, player, r, c);
  pirate.r = r;
  pirate.c = c;
  pirate.inSea = false;
  pirate.trapped = false;
  pirate.whirlpoolStep = 0;
  if (coin) tile.coins += 1;

  emitEvent(
    state,
    hit ? 'combat' : justOpened ? 'reveal' : 'move',
    player.name,
    justOpened
      ? `${player.name} открыл «${def.name}»${def.chestCoins ? ` (+${def.chestCoins} мон.)` : ''}.`
      : `${player.name} переместил пирата.`,
    { from, to, tileKind: tile.kind },
  );
  return true;
}

function applyManual(state: GameState, player: PlayerState, action: Extract<GameAction, { type: 'manual' }>): GameState {
  if (action.op === 'nextTurn') {
    if (state.pending?.carryingCoin) {
      const origin = state.pending.coinFrom ?? state.pending.at;
      const originTile = state.tiles[keyOf(origin[0], origin[1])];
      if (originTile) originTile.coins += 1;
    }
    state.pending = null;
    state.currentSeat = (state.currentSeat + 1) % state.players.length;
    state.turn += 1;
    pushLog(state, `[Ручное управление] ${player.name} передал ход игроку ${state.players[state.currentSeat].name}.`);
    emitEvent(state, 'manual', player.name, `${player.name} передал ход вручную.`);
  } else if (action.op === 'setCoins') {
    const target = state.players[action.seat];
    if (!target) throw new Error('Некорректный игрок');
    const nextCoins = Math.max(0, target.coins + action.delta);
    target.coins = nextCoins;
    pushLog(state, `[Ручное управление] ${player.name} изменил монеты игрока ${target.name} на ${nextCoins}.`);
    emitEvent(state, 'manual', player.name, `${player.name} изменил счёт монет вручную.`);
  } else if (action.op === 'moveShip') {
    const target = state.players[action.seat];
    if (!target) throw new Error('Некорректный игрок');
    const dir = action.dir === -1 ? -1 : 1;
    const oldR = target.ship.r;
    const oldC = target.ship.c;
    const pos = target.ship.side === 'top' || target.ship.side === 'bottom' ? oldC : oldR;
    const nextPos = pos + dir;
    if (nextPos < 2 || nextPos > 10) {
      throw new Error('Корабль уже у края берега');
    }
    if (target.ship.side === 'top' || target.ship.side === 'bottom') {
      target.ship.c = nextPos;
    } else {
      target.ship.r = nextPos;
    }
    const newR = target.ship.r;
    const newC = target.ship.c;
    for (const pi of target.pirates) {
      if (!pi.alive) continue;
      if (pi.r === oldR && pi.c === oldC) {
        pi.r = newR;
        pi.c = newC;
      } else if (pi.r === newR && pi.c === newC) {
        pi.inSea = false;
      }
    }
    pushLog(state, `[Ручное управление] ${player.name} сдвинул корабль игрока ${target.name}.`);
    emitEvent(state, 'manual', player.name, `${player.name} сдвинул корабль вручную.`, {
      from: [oldR, oldC],
      to: [newR, newC],
    });
  } else if (action.op === 'movePirate') {
    const target = state.players[action.seat];
    const pirate = target?.pirates[action.pirate];
    if (!target || !pirate) throw new Error('Некорректный пират');
    const [r, c] = action.to;
    if (!isInBounds(r, c)) throw new Error('Клетка за пределами поля');
    pirate.alive = true;
    pirate.r = r;
    pirate.c = c;
    pirate.inSea = isSeaCoord(r, c) && !isOwnShip(target, r, c);
    pirate.trapped = false;
    pirate.whirlpoolStep = 0;
    pirate.drunkUntilTurn = null;
    if (isIslandCoord(r, c)) {
      const tile = state.tiles[keyOf(r, c)];
      if (tile && !tile.open) {
        tile.open = true;
        const chest = TILE_DEFS[tile.kind].chestCoins;
        if (chest) tile.coins += chest;
      }
    }
    pushLog(state, `[Ручное управление] ${player.name} переставил пирата игрока ${target.name}.`);
    emitEvent(state, 'manual', player.name, `${player.name} переставил пирата вручную.`);
  } else if (action.op === 'revivePirate') {
    const target = state.players[action.seat];
    const pirate = target?.pirates[action.pirate];
    if (!target || !pirate) throw new Error('Некорректный пират');
    const [r, c] = action.to;
    if (!isInBounds(r, c)) throw new Error('Клетка за пределами поля');
    pirate.alive = true;
    pirate.r = r;
    pirate.c = c;
    pirate.inSea = isSeaCoord(r, c) && !isOwnShip(target, r, c);
    pirate.trapped = false;
    pirate.whirlpoolStep = 0;
    pirate.drunkUntilTurn = null;
    pushLog(state, `[Ручное управление] ${player.name} воскресил пирата игрока ${target.name}.`);
    emitEvent(state, 'manual', player.name, `${player.name} воскресил пирата вручную.`);
  }
  state.gameover = computeGameOver(state);
  return state;
}

export function apply(
  state: GameState,
  action: GameAction,
  playerId: string | number,
): GameState {
  const pid = String(playerId);
  const next = structuredClone(state);
  const actor = next.players.find((p) => p.id === pid);
  if (!actor) throw new Error('Игрок не найден');

  if (action.type === 'manual') {
    return applyManual(next, actor, action);
  }

  if (next.gameover) throw new Error('Партия уже завершена');
  if (actor.seat !== next.currentSeat) throw new Error('Сейчас не ваш ход');

  const allowed = legalActions(next, pid);

  if (action.type === 'choose') {
    if (!next.pending || next.pending.playerId !== pid) {
      throw new Error('Сейчас не требуется выбор');
    }
    const pending = next.pending;
    const pirate = actor.pirates[pending.pirate];

    if (action.to === null || (pending.allowStay && sameCoord(action.to, pending.at))) {
      if (!pending.allowStay) throw new Error('Нельзя отказаться от выбора');
      if (pending.carryingCoin) {
        const tile = next.tiles[keyOf(pending.at[0], pending.at[1])];
        if (tile) tile.coins += 1;
      }
      next.pending = null;
      pushLog(next, `${actor.name} остался на клетке с самолётом.`);
      emitEvent(next, 'move', actor.name, `${actor.name} остался на клетке.`);
      advanceTurn(next);
      return next;
    }

    const valid = pending.options.some((opt) => sameCoord(opt, action.to!));
    if (!valid) throw new Error('Недопустимый вариант выбора');

    if (pending.type === 'plane') {
      const planeTile = next.tiles[keyOf(pending.at[0], pending.at[1])];
      if (planeTile) planeTile.used = true;
      pushLog(next, `${actor.name} перелетает на самолёте!`);
    }

    next.pending = null;
    const finished = resolveArrival(
      next,
      actor,
      pirate,
      action.to,
      pending.at,
      pending.carryingCoin,
      pending.visited,
      pending.coinFrom,
      pending.type === 'plane',
    );
    if (finished) {
      advanceTurn(next);
    }
    return next;
  }

  if (next.pending) {
    throw new Error('Сначала завершите текущий выбор');
  }

  if (action.type === 'pass') {
    if (!allowed.some((a) => a.type === 'pass')) {
      throw new Error('У вас есть доступные ходы');
    }
    pushLog(next, `${actor.name} пропускает ход (нет доступных действий).`);
    emitEvent(next, 'pass', actor.name, `${actor.name} пропустил ход.`);
    advanceTurn(next);
    return next;
  }

  if (action.type === 'resurrect') {
    if (!allowed.some((a) => a.type === 'resurrect')) {
      throw new Error('Нельзя воскресить пирата');
    }
    const dead = actor.pirates.find((p) => !p.alive)!;
    const host = actor.pirates.find((p) => {
      if (!p.alive || p.inSea) return false;
      const t = next.tiles[keyOf(p.r, p.c)];
      return Boolean(t && t.open && t.kind === 'aboriginal');
    })!;
    dead.alive = true;
    dead.r = host.r;
    dead.c = host.c;
    dead.inSea = false;
    dead.trapped = false;
    dead.whirlpoolStep = 0;
    dead.drunkUntilTurn = null;
    pushLog(next, `${actor.name} воскресил пирата у аборигенки!`);
    emitEvent(next, 'resurrect', actor.name, `${actor.name} воскресил пирата!`, { to: [host.r, host.c] });
    advanceTurn(next);
    return next;
  }

  if (action.type === 'ship') {
    const ok = allowed.some((a) => a.type === 'ship' && a.dir === action.dir);
    if (!ok) throw new Error('Нельзя сдвинуть корабль в эту сторону');

    const oldR = actor.ship.r;
    const oldC = actor.ship.c;
    if (actor.ship.side === 'top' || actor.ship.side === 'bottom') {
      actor.ship.c += action.dir;
    } else {
      actor.ship.r += action.dir;
    }
    const newR = actor.ship.r;
    const newC = actor.ship.c;

    for (const pi of actor.pirates) {
      if (!pi.alive) continue;
      if (pi.r === oldR && pi.c === oldC) {
        pi.r = newR;
        pi.c = newC;
      } else if (pi.r === newR && pi.c === newC) {
        // Подобрал своего пловца
        pi.inSea = false;
      }
    }

    // Давим плывущих вражеских пиратов
    for (const enemy of next.players) {
      if (enemy.seat === actor.seat) continue;
      for (const pi of enemy.pirates) {
        if (pi.alive && pi.r === newR && pi.c === newC) {
          killPirate(pi);
          pushLog(next, `Корабль игрока ${actor.name} потопил плывущего пирата игрока ${enemy.name}!`);
        }
      }
    }

    pushLog(next, `${actor.name} сдвинул корабль.`);
    emitEvent(next, 'ship', actor.name, `${actor.name} переместил корабль.`, {
      from: [oldR, oldC],
      to: [newR, newC],
    });
    advanceTurn(next);
    return next;
  }

  if (action.type === 'move') {
    const withCoin = Boolean(action.withCoin);
    const ok = allowed.some(
      (a) =>
        a.type === 'move' &&
        a.pirate === action.pirate &&
        sameCoord(a.to, action.to) &&
        Boolean(a.withCoin) === withCoin,
    );
    if (!ok) throw new Error('Недопустимый ход пиратом');

    const pirate = actor.pirates[action.pirate];
    const from: Coord = [pirate.r, pirate.c];
    const curTile = next.tiles[keyOf(pirate.r, pirate.c)];
    const wpSteps = curTile ? TILE_DEFS[curTile.kind].whirlpoolSteps : undefined;

    // Шаг внутри вертушки
    if (wpSteps && pirate.whirlpoolStep > 0 && pirate.whirlpoolStep < wpSteps && sameCoord(action.to, from)) {
      const nextStep = pirate.whirlpoolStep + 1;
      const hit = combatAt(next, actor, pirate.r, pirate.c, nextStep);
      pirate.whirlpoolStep = nextStep;
      pushLog(next, `${actor.name} продвинулся по вертушке (ступень ${nextStep}/${wpSteps}).`);
      emitEvent(
        next,
        hit ? 'combat' : 'move',
        actor.name,
        `${actor.name} на ступени ${nextStep}/${wpSteps} вертушки.`,
        { from, to: action.to },
      );
      advanceTurn(next);
      return next;
    }

    if (withCoin) {
      if (!curTile || curTile.coins <= 0) throw new Error('На клетке нет монет');
      curTile.coins -= 1;
    }

    const finished = resolveArrival(next, actor, pirate, action.to, from, withCoin, []);
    if (finished) {
      advanceTurn(next);
    }
    return next;
  }

  throw new Error('Неизвестное действие');
}
