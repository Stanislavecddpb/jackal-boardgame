import type { Coord, TileDef, TileKind } from './types.js';

export const GRID_SIZE = 13;
export const TOTAL_TILES = 117;
export const TOTAL_COINS = 37;

export const TILE_DEFS: Record<TileKind, TileDef> = {
  empty_1: {
    kind: 'empty_1',
    name: 'Джунгли',
    description: 'Обычная клетка острова без особых эффектов.',
    count: 10,
  },
  empty_2: {
    kind: 'empty_2',
    name: 'Песчаная поляна',
    description: 'Обычная клетка острова без особых эффектов.',
    count: 10,
  },
  empty_3: {
    kind: 'empty_3',
    name: 'Пальмовая роща',
    description: 'Обычная клетка острова без особых эффектов.',
    count: 10,
  },
  empty_4: {
    kind: 'empty_4',
    name: 'Каменистая тропа',
    description: 'Обычная клетка острова без особых эффектов.',
    count: 10,
  },
  arrow_1s: {
    kind: 'arrow_1s',
    name: 'Стрелка (прямая)',
    description: 'Пират не останавливается и сразу шагает на соседнюю клетку по стрелке.',
    count: 3,
    arrowDirs: [[-1, 0]],
    rotatable: true,
  },
  arrow_1d: {
    kind: 'arrow_1d',
    name: 'Стрелка (диагональная)',
    description: 'Пират не останавливается и сразу шагает по диагонали в сторону стрелки.',
    count: 3,
    arrowDirs: [[-1, 1]],
    rotatable: true,
  },
  arrow_2s: {
    kind: 'arrow_2s',
    name: 'Двойная стрелка (прямая)',
    description: 'Пират выбирает одно из двух противоположных прямых направлений и сразу шагает туда.',
    count: 3,
    arrowDirs: [[-1, 0], [1, 0]],
    rotatable: true,
  },
  arrow_2d: {
    kind: 'arrow_2d',
    name: 'Двойная стрелка (диагональ)',
    description: 'Пират выбирает одно из двух противоположных диагональных направлений и сразу шагает туда.',
    count: 3,
    arrowDirs: [[-1, 1], [1, -1]],
    rotatable: true,
  },
  arrow_3: {
    kind: 'arrow_3',
    name: 'Тройная стрелка (вилка)',
    description: 'Пират выбирает одну из трёх стрелок (две вперёд по диагонали и одна прямо назад).',
    count: 3,
    arrowDirs: [[-1, -1], [-1, 1], [1, 0]],
    rotatable: true,
  },
  arrow_4s: {
    kind: 'arrow_4s',
    name: 'Крестовина (прямая)',
    description: 'Пират выбирает любое из 4 прямых направлений и сразу шагает туда.',
    count: 3,
    arrowDirs: [[-1, 0], [0, 1], [1, 0], [0, -1]],
    rotatable: true,
  },
  arrow_4d: {
    kind: 'arrow_4d',
    name: 'Крестовина (диагональ)',
    description: 'Пират выбирает любое из 4 диагональных направлений и сразу шагает туда.',
    count: 3,
    arrowDirs: [[-1, -1], [-1, 1], [1, 1], [1, -1]],
    rotatable: true,
  },
  horse: {
    kind: 'horse',
    name: 'Конь',
    description: 'Пират сразу совершает прыжок конём (как в шахматах) на остров или в море.',
    count: 2,
  },
  whirlpool_2: {
    kind: 'whirlpool_2',
    name: 'Вертушка (2 хода)',
    description: 'Лабиринт: чтобы выбраться, пират должен пройти по нему 2 ступени.',
    count: 5,
    whirlpoolSteps: 2,
  },
  whirlpool_3: {
    kind: 'whirlpool_3',
    name: 'Вертушка (3 хода)',
    description: 'Лабиринт: чтобы выбраться, пират должен пройти по нему 3 ступени.',
    count: 4,
    whirlpoolSteps: 3,
  },
  whirlpool_4: {
    kind: 'whirlpool_4',
    name: 'Вертушка (4 хода)',
    description: 'Лабиринт: чтобы выбраться, пират должен пройти по нему 4 ступени.',
    count: 2,
    whirlpoolSteps: 4,
  },
  whirlpool_5: {
    kind: 'whirlpool_5',
    name: 'Вертушка (5 ходов)',
    description: 'Лабиринт: чтобы выбраться, пират должен пройти по нему 5 ступеней.',
    count: 1,
    whirlpoolSteps: 5,
  },
  ice: {
    kind: 'ice',
    name: 'Лёд',
    description: 'Скользкая клетка: пират сразу продолжает движение с тем же вектором шага.',
    count: 6,
  },
  trap: {
    kind: 'trap',
    name: 'Капкан',
    description: 'Пират застревает, пока сюда не придёт другой его пират (или не выбьет враг).',
    count: 3,
  },
  crocodile: {
    kind: 'crocodile',
    name: 'Крокодил',
    description: 'Опасный хищник: пират немедленно отступает обратно на клетку, с которой пришёл.',
    count: 4,
  },
  cannibal: {
    kind: 'cannibal',
    name: 'Людоед',
    description: 'Пират погибает, а его монета (если была) остаётся на этой клетке.',
    count: 1,
  },
  fortress: {
    kind: 'fortress',
    name: 'Крепость',
    description: 'Безопасное убежище: сюда нельзя заходить с монетой и нельзя нападать на врагов внутри.',
    count: 2,
  },
  aboriginal: {
    kind: 'aboriginal',
    name: 'Крепость с аборигенкой',
    description: 'Крепость, в которой можно воскресить одного своего погибшего пирата за ход.',
    count: 1,
  },
  chest_1: {
    kind: 'chest_1',
    name: 'Сундук (1 монета)',
    description: 'При открытии на клетку выкладывается 1 золотая монета.',
    count: 5,
    chestCoins: 1,
  },
  chest_2: {
    kind: 'chest_2',
    name: 'Сундук (2 монеты)',
    description: 'При открытии на клетку выкладываются 2 золотые монеты.',
    count: 5,
    chestCoins: 2,
  },
  chest_3: {
    kind: 'chest_3',
    name: 'Сундук (3 монеты)',
    description: 'При открытии на клетку выкладываются 3 золотые монеты.',
    count: 3,
    chestCoins: 3,
  },
  chest_4: {
    kind: 'chest_4',
    name: 'Сундук (4 монеты)',
    description: 'При открытии на клетку выкладываются 4 золотые монеты.',
    count: 2,
    chestCoins: 4,
  },
  chest_5: {
    kind: 'chest_5',
    name: 'Сундук (5 монет)',
    description: 'При открытии на клетку выкладываются 5 золотых монет.',
    count: 1,
    chestCoins: 5,
  },
  rum: {
    kind: 'rum',
    name: 'Бочка рома',
    description: 'Пират выпивает ром и пропускает свой следующий ход.',
    count: 4,
  },
  balloon: {
    kind: 'balloon',
    name: 'Воздушный шар',
    description: 'Пират (вместе с монетой, если несёт её) улетает прямо на свой корабль.',
    count: 2,
  },
  cannon: {
    kind: 'cannon',
    name: 'Пушка',
    description: 'Выстрел отправляет пирата по направлению ствола в море за край острова. Монета тонет.',
    count: 2,
    cannonDir: [-1, 0],
    rotatable: true,
  },
  plane: {
    kind: 'plane',
    name: 'Самолёт',
    description: 'Одноразовый перелёт на любую клетку острова (или на свой корабль), кроме моря и чужого корабля.',
    count: 1,
  },
};

export const TILE_LIST: TileDef[] = Object.values(TILE_DEFS);

export function rotateVec([dr, dc]: Coord, rot: 0 | 90 | 180 | 270): Coord {
  if (rot === 0) return [dr, dc];
  if (rot === 90) return [dc, -dr];
  if (rot === 180) return [-dr, -dc];
  return [-dc, dr];
}

export function isIslandCoord(r: number, c: number): boolean {
  if (r < 1 || r > 11 || c < 1 || c > 11) return false;
  if ((r === 1 || r === 11) && (c === 1 || c === 11)) return false;
  return true;
}

export function isInBounds(r: number, c: number): boolean {
  return r >= 0 && r < GRID_SIZE && c >= 0 && c < GRID_SIZE;
}

export function isSeaCoord(r: number, c: number): boolean {
  return isInBounds(r, c) && !isIslandCoord(r, c);
}

export function keyOf(r: number, c: number): string {
  return `${r},${c}`;
}

export function buildDeck(): TileKind[] {
  const deck: TileKind[] = [];
  for (const def of TILE_LIST) {
    for (let i = 0; i < def.count; i++) {
      deck.push(def.kind);
    }
  }
  return deck;
}
