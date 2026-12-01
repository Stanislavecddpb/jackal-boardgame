export type PlayerColor = 'red' | 'yellow' | 'black' | 'white';

export type ShipSide = 'top' | 'right' | 'bottom' | 'left';

export type Coord = [number, number];

export type TileKind =
  | 'empty_1'
  | 'empty_2'
  | 'empty_3'
  | 'empty_4'
  | 'arrow_1s'
  | 'arrow_1d'
  | 'arrow_2s'
  | 'arrow_2d'
  | 'arrow_3'
  | 'arrow_4s'
  | 'arrow_4d'
  | 'horse'
  | 'whirlpool_2'
  | 'whirlpool_3'
  | 'whirlpool_4'
  | 'whirlpool_5'
  | 'ice'
  | 'trap'
  | 'crocodile'
  | 'cannibal'
  | 'fortress'
  | 'aboriginal'
  | 'chest_1'
  | 'chest_2'
  | 'chest_3'
  | 'chest_4'
  | 'chest_5'
  | 'rum'
  | 'balloon'
  | 'cannon'
  | 'plane';

export interface TileDef {
  kind: TileKind;
  name: string;
  description: string;
  count: number;
  chestCoins?: number;
  whirlpoolSteps?: number;
  arrowDirs?: Coord[];
  cannonDir?: Coord;
  rotatable?: boolean;
}

export interface TileState {
  r: number;
  c: number;
  kind: TileKind;
  rot: 0 | 90 | 180 | 270;
  open: boolean;
  coins: number;
  used?: boolean; // для одноразового самолёта
}

export interface PirateState {
  id: number; // 0, 1, 2
  alive: boolean;
  r: number;
  c: number;
  inSea: boolean;
  trapped: boolean;
  whirlpoolStep: number; // 0 если не в вертушке, иначе 1..N
  drunkUntilTurn: number | null;
}

export interface ShipState {
  r: number;
  c: number;
  side: ShipSide;
}

export interface PlayerState {
  id: string; // "0".."3"
  seat: number;
  name: string;
  color: PlayerColor;
  ship: ShipState;
  pirates: PirateState[];
  coins: number; // в трюме корабля
  turns: number; // сколько ходов завершил этот игрок
}

export type PendingChoiceType = 'arrow' | 'horse' | 'plane';

export interface PendingChoice {
  type: PendingChoiceType;
  playerId: string;
  pirate: number;
  at: Coord;
  options: Coord[];
  allowStay?: boolean; // для самолёта
  carryingCoin: boolean;
  coinFrom: Coord | null; // где монета начала ход (для возврата при запрете)
  visited: string[]; // `${r},${c}:${dr},${dc}`
}

export interface LastEvent {
  seq: number;
  type: 'move' | 'reveal' | 'ship' | 'combat' | 'death' | 'coin' | 'resurrect' | 'plane' | 'balloon' | 'cannon' | 'pass' | 'manual';
  playerName: string;
  text: string;
  from?: Coord;
  to?: Coord;
  tileKind?: TileKind;
}

export interface GameOverResult {
  winners: string[];
  scores: Record<string, number>;
  reason: string;
}

export interface GameState {
  seed: string;
  rngState: number;
  turn: number; // глобальный номер хода
  currentSeat: number;
  players: PlayerState[];
  tiles: Record<string, TileState>; // ключ `${r},${c}` для 117 клеток острова
  sunkCoins: number;
  totalCoins: number;
  pending: PendingChoice | null;
  log: string[];
  lastEvent: LastEvent | null;
  eventSeq: number;
  gameover: GameOverResult | null;
}

export type MoveAction = {
  type: 'move';
  pirate: number;
  to: Coord;
  withCoin?: boolean;
};

export type ShipAction = {
  type: 'ship';
  dir: -1 | 1;
};

export type ChooseAction = {
  type: 'choose';
  to: Coord | null; // null = отказаться от полёта на самолёте
};

export type ResurrectAction = {
  type: 'resurrect';
};

export type PassAction = {
  type: 'pass';
};

export type ManualAction =
  | { type: 'manual'; op: 'nextTurn' }
  | { type: 'manual'; op: 'setCoins'; seat: number; delta: number }
  | { type: 'manual'; op: 'movePirate'; seat: number; pirate: number; to: Coord }
  | { type: 'manual'; op: 'revivePirate'; seat: number; pirate: number; to: Coord }
  | { type: 'manual'; op: 'moveShip'; seat: number; dir: -1 | 1 };

export type GameAction = MoveAction | ShipAction | ChooseAction | ResurrectAction | PassAction | ManualAction;

export interface ViewTile {
  r: number;
  c: number;
  closed: boolean;
  kind?: TileKind;
  rot?: 0 | 90 | 180 | 270;
  coins: number;
  used?: boolean;
}

export interface GameView {
  turn: number;
  currentSeat: number;
  mySeat: number | null;
  players: PlayerState[];
  tiles: Record<string, ViewTile>;
  sunkCoins: number;
  totalCoins: number;
  remainingCoins: number;
  pending: PendingChoice | null;
  legalActions: GameAction[];
  prompt: string;
  log: string[];
  lastEvent: LastEvent | null;
  gameover: GameOverResult | null;
}
