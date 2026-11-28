import { hashSeed, nextRng, shuffleWithSeed } from './rng.js';
import { buildDeck, isIslandCoord, keyOf, TILE_DEFS, TOTAL_COINS } from './tiles.js';
import type { GameState, PlayerColor, PlayerState, ShipSide, TileState } from './types.js';

export const DEFAULT_COLORS: PlayerColor[] = ['red', 'yellow', 'black', 'white'];

export const COLOR_NAMES_RU: Record<PlayerColor, string> = {
  red: 'Красный',
  yellow: 'Жёлтый',
  black: 'Чёрный',
  white: 'Белый',
};

const SHIP_SIDES_BY_COUNT: Record<number, ShipSide[]> = {
  2: ['top', 'bottom'],
  3: ['top', 'right', 'bottom'],
  4: ['top', 'right', 'bottom', 'left'],
};

const INITIAL_SHIP_POS: Record<ShipSide, { r: number; c: number }> = {
  top: { r: 0, c: 6 },
  right: { r: 6, c: 12 },
  bottom: { r: 12, c: 6 },
  left: { r: 6, c: 0 },
};

export interface SetupOptions {
  names?: string[];
  colors?: PlayerColor[];
  startingSeat?: number;
}

export function setup(playersCount: number, seed: string, options: SetupOptions = {}): GameState {
  if (!Number.isInteger(playersCount) || playersCount < 2 || playersCount > 4) {
    throw new Error('Число игроков должно быть от 2 до 4');
  }

  let rngState = hashSeed(seed || 'jackal');
  const deck = buildDeck();
  const shuffled = shuffleWithSeed(deck, rngState);
  rngState = shuffled.nextState;

  const rotations: (0 | 90 | 180 | 270)[] = [0, 90, 180, 270];
  const tiles: Record<string, TileState> = {};
  let idx = 0;

  for (let r = 1; r <= 11; r++) {
    for (let c = 1; c <= 11; c++) {
      if (!isIslandCoord(r, c)) continue;
      const kind = shuffled.result[idx++];
      const def = TILE_DEFS[kind];
      let rot: 0 | 90 | 180 | 270 = 0;
      if (def.rotatable) {
        const step = nextRng(rngState);
        rngState = step.nextState;
        rot = rotations[Math.floor(step.value * 4)];
      }
      tiles[keyOf(r, c)] = {
        r,
        c,
        kind,
        rot,
        open: false,
        coins: 0,
      };
    }
  }

  const sides = SHIP_SIDES_BY_COUNT[playersCount];
  const players: PlayerState[] = [];
  const usedColors = new Set<PlayerColor>();

  for (let seat = 0; seat < playersCount; seat++) {
    const side = sides[seat];
    const shipPos = INITIAL_SHIP_POS[side];
    const requestedColor = options.colors?.[seat];
    let color: PlayerColor;
    if (requestedColor && !usedColors.has(requestedColor)) {
      color = requestedColor;
    } else {
      color = DEFAULT_COLORS.find((c) => !usedColors.has(c)) ?? DEFAULT_COLORS[seat];
    }
    usedColors.add(color);

    const rawName = options.names?.[seat]?.trim();
    const name = rawName && rawName.length > 0 ? rawName : `Игрок ${seat + 1}`;

    players.push({
      id: String(seat),
      seat,
      name,
      color,
      ship: { r: shipPos.r, c: shipPos.c, side },
      pirates: [0, 1, 2].map((id) => ({
        id,
        alive: true,
        r: shipPos.r,
        c: shipPos.c,
        inSea: false,
        trapped: false,
        whirlpoolStep: 0,
        drunkUntilTurn: null,
      })),
      coins: 0,
      turns: 0,
    });
  }

  const startingSeat = Math.min(playersCount - 1, Math.max(0, Math.trunc(options.startingSeat ?? 0)));

  return {
    seed,
    rngState,
    turn: 1,
    currentSeat: startingSeat,
    players,
    tiles,
    sunkCoins: 0,
    totalCoins: TOTAL_COINS,
    pending: null,
    log: [`Партия началась (${players.map((p) => p.name).join(', ')}). Ходит ${players[startingSeat].name}.`],
    lastEvent: null,
    eventSeq: 0,
    gameover: null,
  };
}
