import { countRemainingCoins } from './apply.js';
import { legalActions } from './moves.js';
import type { GameOverResult, GameState, GameView, ViewTile } from './types.js';

function buildPrompt(state: GameState, mySeat: number | null): string {
  if (state.gameover) {
    return `Партия завершена: ${state.gameover.reason}`;
  }
  const active = state.players[state.currentSeat];
  if (state.pending) {
    const what =
      state.pending.type === 'arrow'
        ? 'выберите направление стрелки'
        : state.pending.type === 'horse'
          ? 'выберите клетку для прыжка конём'
          : 'выберите клетку для перелёта на самолёте (или останьтесь на месте)';
    if (mySeat !== null && state.currentSeat === mySeat) {
      return `Ваш ход: ${what}.`;
    }
    return `Ход игрока ${active.name}: ожидаем выбор (${state.pending.type === 'arrow' ? 'стрелка' : state.pending.type === 'horse' ? 'конь' : 'самолёт'}).`;
  }
  if (mySeat !== null && state.currentSeat === mySeat) {
    return 'Ваш ход: выберите пирата и клетку, сдвиньте корабль или воскресите пирата.';
  }
  return `Ждём ход игрока ${active.name}.`;
}

export function view(state: GameState, playerId: string | number | null): GameView {
  const mySeat = playerId === null ? null : state.players.find((p) => p.id === String(playerId))?.seat ?? null;
  const tiles: Record<string, ViewTile> = {};

  for (const [key, tile] of Object.entries(state.tiles)) {
    if (tile.open) {
      tiles[key] = {
        r: tile.r,
        c: tile.c,
        closed: false,
        kind: tile.kind,
        rot: tile.rot,
        coins: tile.coins,
        used: tile.used,
      };
    } else {
      tiles[key] = {
        r: tile.r,
        c: tile.c,
        closed: true,
        coins: 0,
      };
    }
  }

  return {
    turn: state.turn,
    currentSeat: state.currentSeat,
    mySeat,
    players: state.players.map((p) => ({
      ...p,
      ship: { ...p.ship },
      pirates: p.pirates.map((pi) => ({ ...pi })),
    })),
    tiles,
    sunkCoins: state.sunkCoins,
    totalCoins: state.totalCoins,
    remainingCoins: countRemainingCoins(state),
    pending: state.pending ? { ...state.pending, options: state.pending.options.map((o) => [o[0], o[1]]) } : null,
    legalActions: mySeat !== null ? legalActions(state, String(mySeat)) : [],
    prompt: buildPrompt(state, mySeat),
    log: state.log.slice(-120).reverse(), // свежие строки сверху
    lastEvent: state.lastEvent ? { ...state.lastEvent } : null,
    gameover: state.gameover ? { ...state.gameover, scores: { ...state.gameover.scores }, winners: [...state.gameover.winners] } : null,
  };
}

export function result(state: GameState): GameOverResult | null {
  if (!state.gameover) return null;
  return {
    winners: [...state.gameover.winners],
    scores: { ...state.gameover.scores },
    reason: state.gameover.reason,
  };
}
