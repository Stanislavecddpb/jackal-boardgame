import { describe, expect, it } from 'vitest';
import {
  apply,
  keyOf,
  legalActions,
  playBotMatch,
  result,
  setup,
  TILE_DEFS,
  TOTAL_COINS,
  TOTAL_TILES,
  view,
} from '../src/index.js';
import type { GameState, TileKind } from '../src/index.js';

function cleanState(playersCount = 2, seed = 'test-seed'): GameState {
  const s = setup(playersCount, seed);
  for (const tile of Object.values(s.tiles)) {
    tile.kind = 'empty_1';
    tile.rot = 0;
    tile.open = true;
    tile.coins = 0;
  }
  // Чтобы партия не заканчивалась досрочно из-за отсутствия монет на острове
  s.tiles[keyOf(1, 2)].coins = 10;
  return s;
}

function setTile(s: GameState, r: number, c: number, kind: TileKind, rot: 0 | 90 | 180 | 270 = 0, open = true, coins = 0) {
  s.tiles[keyOf(r, c)] = { r, c, kind, rot, open, coins };
}

describe('Шакал: состав и настройка', () => {
  it('ровно 117 клеток и 37 монет в сундуках', () => {
    const s = setup(4, 'composition');
    const tiles = Object.values(s.tiles);
    expect(tiles.length).toBe(TOTAL_TILES);
    expect(tiles.length).toBe(117);

    let sumCoins = 0;
    for (const t of tiles) {
      sumCoins += TILE_DEFS[t.kind].chestCoins ?? 0;
    }
    expect(sumCoins).toBe(TOTAL_COINS);
    expect(sumCoins).toBe(37);
  });

  it('детерминированность при одинаковом seed', () => {
    const a = setup(3, 'same-seed');
    const b = setup(3, 'same-seed');
    expect(a.tiles).toEqual(b.tiles);
    expect(a.players).toEqual(b.players);
  });

  it('можно выбрать стартового игрока', () => {
    const s = setup(2, 'start-seat', { startingSeat: 1 });
    expect(s.currentSeat).toBe(1);
    expect(s.log[0]).toContain('Игрок 2');
  });

  it('view скрывает типы закрытых клеток для всех игроков и зрителя', () => {
    const s = setup(2, 'hidden-check');
    const vPlayer = view(s, '0');
    const vWatcher = view(s, null);
    for (const v of [vPlayer, vWatcher]) {
      for (const tile of Object.values(v.tiles)) {
        expect(tile.closed).toBe(true);
        expect(tile.kind).toBeUndefined();
        expect(tile.rot).toBeUndefined();
      }
    }
  });
});

describe('Шакал: особые клетки и правила', () => {
  it('стрелки с выбором направления (pending) и выбор цели', () => {
    let s = cleanState(2);
    // Ставим пирата 0 на (2,6) и двойную прямую стрелку на (3,6)
    s.players[0].pirates[0].r = 2;
    s.players[0].pirates[0].c = 6;
    setTile(s, 3, 6, 'arrow_2s', 90); // базовое [0,-1],[0,1], 90° -> [-1,0],[1,0]

    s = apply(s, { type: 'move', pirate: 0, to: [3, 6] }, '0');
    expect(s.pending?.type).toBe('arrow');
    expect(s.pending?.options).toEqual([[2, 6], [4, 6]]);
    expect(s.currentSeat).toBe(0);

    s = apply(s, { type: 'choose', to: [4, 6] }, '0');
    expect(s.pending).toBeNull();
    expect(s.players[0].pirates[0].r).toBe(4);
    expect(s.players[0].pirates[0].c).toBe(6);
    expect(s.currentSeat).toBe(1);
  });

  it('базовые направления стрелок соответствуют оригинальным тайлам', () => {
    // arrow_1s (rot=0) -> вправо [0, 1]
    let s1 = cleanState(2);
    s1.players[0].pirates[0].r = 4;
    s1.players[0].pirates[0].c = 5;
    setTile(s1, 4, 6, 'arrow_1s', 0);
    s1 = apply(s1, { type: 'move', pirate: 0, to: [4, 6] }, '0');
    expect([s1.players[0].pirates[0].r, s1.players[0].pirates[0].c]).toEqual([4, 7]);

    // arrow_3 (rot=0) -> вверх-влево [-1,-1], вправо [0,1], вниз [1,0]
    let s3 = cleanState(2);
    s3.players[0].pirates[0].r = 4;
    s3.players[0].pirates[0].c = 5;
    setTile(s3, 4, 6, 'arrow_3', 0);
    s3 = apply(s3, { type: 'move', pirate: 0, to: [4, 6] }, '0');
    expect(s3.pending?.type).toBe('arrow');
    expect(s3.pending?.options).toEqual([[3, 5], [4, 7], [5, 6]]);
  });

  it('цикл стрелок приводит к гибели пирата', () => {
    let s = cleanState(2);
    s.players[0].pirates[0].r = 2;
    s.players[0].pirates[0].c = 6;
    // (3,6) -> вниз (1,0) [rot=90], (4,6) -> вверх (-1,0) [rot=270]
    setTile(s, 3, 6, 'arrow_1s', 90);
    setTile(s, 4, 6, 'arrow_1s', 270);

    s = apply(s, { type: 'move', pirate: 0, to: [3, 6] }, '0');
    expect(s.players[0].pirates[0].alive).toBe(false);
    expect(s.log.some((l) => l.includes('бесконечный цикл'))).toBe(true);
  });

  it('лёд после коня повторяет вектор хода коня', () => {
    let s = cleanState(2);
    s.players[0].pirates[0].r = 4;
    s.players[0].pirates[0].c = 6;
    setTile(s, 5, 6, 'horse');
    setTile(s, 7, 7, 'ice'); // прыжок [+2, +1] с (5,6) на (7,7), затем лёд переносит на (9,8)

    s = apply(s, { type: 'move', pirate: 0, to: [5, 6] }, '0');
    expect(s.pending?.type).toBe('horse');

    s = apply(s, { type: 'choose', to: [7, 7] }, '0');
    expect(s.players[0].pirates[0].r).toBe(9);
    expect(s.players[0].pirates[0].c).toBe(8);
  });

  it('крокодил возвращает на исходную клетку, а цикл с ним убивает', () => {
    let s = cleanState(2);
    s.players[0].pirates[0].r = 4;
    s.players[0].pirates[0].c = 6;
    setTile(s, 5, 6, 'crocodile');

    s = apply(s, { type: 'move', pirate: 0, to: [5, 6] }, '0');
    expect(s.players[0].pirates[0].r).toBe(4);
    expect(s.players[0].pirates[0].c).toBe(6);

    // Цикл: (4,6) — стрелка вниз на (5,6) крокодила
    let s2 = cleanState(2);
    s2.players[0].pirates[0].r = 3;
    s2.players[0].pirates[0].c = 6;
    setTile(s2, 4, 6, 'arrow_1s', 90);
    setTile(s2, 5, 6, 'crocodile');
    s2 = apply(s2, { type: 'move', pirate: 0, to: [4, 6] }, '0');
    expect(s2.players[0].pirates[0].alive).toBe(false);
  });

  it('капкан удерживает до прихода союзника и сбрасывает врага на корабль', () => {
    let s = cleanState(2);
    s.players[0].pirates[0].r = 2;
    s.players[0].pirates[0].c = 6;
    s.players[0].pirates[1].r = 2;
    s.players[0].pirates[1].c = 7;
    setTile(s, 3, 6, 'trap');

    // Первый пират попадает в капкан
    s = apply(s, { type: 'move', pirate: 0, to: [3, 6] }, '0');
    expect(s.players[0].pirates[0].trapped).toBe(true);

    // Ход игрока 1 (двигает корабль)
    s = apply(s, { type: 'ship', dir: 1 }, '1');

    // Второй пират игрока 0 освобождает первого
    s = apply(s, { type: 'move', pirate: 1, to: [3, 6] }, '0');
    expect(s.players[0].pirates[0].trapped).toBe(false);
    expect(s.players[0].pirates[1].trapped).toBe(false);

    // Враг выбивает застрявшего в капкане пирата на корабль
    let s2 = cleanState(2);
    s2.players[0].pirates[0].r = 2;
    s2.players[0].pirates[0].c = 6;
    s2.players[1].pirates[0].r = 4;
    s2.players[1].pirates[0].c = 6;
    setTile(s2, 3, 6, 'trap');
    s2 = apply(s2, { type: 'move', pirate: 0, to: [3, 6] }, '0');
    expect(s2.players[0].pirates[0].trapped).toBe(true);
    s2 = apply(s2, { type: 'move', pirate: 0, to: [3, 6] }, '1');
    expect(s2.players[0].pirates[0].r).toBe(0);
    expect(s2.players[0].pirates[0].c).toBe(6);
    expect(s2.players[0].pirates[0].trapped).toBe(false);
    expect(s2.players[1].pirates[0].trapped).toBe(true);
  });

  it('вертушка на 3 хода: ступени 1 -> 2 -> 3 -> выход', () => {
    let s = cleanState(2);
    s.players[0].pirates[0].r = 2;
    s.players[0].pirates[0].c = 6;
    setTile(s, 3, 6, 'whirlpool_3');

    s = apply(s, { type: 'move', pirate: 0, to: [3, 6] }, '0');
    expect(s.players[0].pirates[0].whirlpoolStep).toBe(1);
    s = apply(s, { type: 'ship', dir: 1 }, '1');

    s = apply(s, { type: 'move', pirate: 0, to: [3, 6] }, '0');
    expect(s.players[0].pirates[0].whirlpoolStep).toBe(2);
    s = apply(s, { type: 'ship', dir: -1 }, '1');

    s = apply(s, { type: 'move', pirate: 0, to: [3, 6] }, '0');
    expect(s.players[0].pirates[0].whirlpoolStep).toBe(3);
    s = apply(s, { type: 'ship', dir: 1 }, '1');

    // С 3-й ступени выходит на соседнюю клетку
    s = apply(s, { type: 'move', pirate: 0, to: [4, 6] }, '0');
    expect(s.players[0].pirates[0].r).toBe(4);
    expect(s.players[0].pirates[0].whirlpoolStep).toBe(0);
  });

  it('ром заставляет пирата пропустить свой следующий ход', () => {
    let s = cleanState(2);
    s.players[0].pirates[0].r = 2;
    s.players[0].pirates[0].c = 6;
    setTile(s, 3, 6, 'rum');

    s = apply(s, { type: 'move', pirate: 0, to: [3, 6] }, '0');
    expect(s.players[0].pirates[0].drunkUntilTurn).toBe(1);

    s = apply(s, { type: 'ship', dir: 1 }, '1');

    // На этом ходу пират 0 пьян и не может двигаться
    const movesNow = legalActions(s, '0').filter((a) => a.type === 'move' && a.pirate === 0);
    expect(movesNow.length).toBe(0);

    // Игрок 0 ходит другим пиратом или кораблём
    s = apply(s, { type: 'ship', dir: 1 }, '0');
    s = apply(s, { type: 'ship', dir: -1 }, '1');

    // Теперь пират 0 протрезвел и может ходить
    const movesAfter = legalActions(s, '0').filter((a) => a.type === 'move' && a.pirate === 0);
    expect(movesAfter.length).toBeGreaterThan(0);
  });

  it('воздушный шар возвращает пирата с монетой на корабль и засчитывает очко', () => {
    let s = cleanState(2);
    s.players[0].pirates[0].r = 5;
    s.players[0].pirates[0].c = 6;
    setTile(s, 5, 6, 'empty_1', 0, true, 1);
    setTile(s, 6, 6, 'balloon');

    s = apply(s, { type: 'move', pirate: 0, to: [6, 6], withCoin: true }, '0');
    expect(s.players[0].pirates[0].r).toBe(0);
    expect(s.players[0].pirates[0].c).toBe(6);
    expect(s.players[0].coins).toBe(1);
  });

  it('пушка выстреливает в первую морскую клетку по направлению, монета тонет', () => {
    let s = cleanState(2);
    s.players[0].pirates[0].r = 4;
    s.players[0].pirates[0].c = 6;
    setTile(s, 4, 6, 'empty_1', 0, true, 1);
    setTile(s, 4, 5, 'cannon', 270); // базовое [-1,0], 270° -> [0,-1] (влево в море на (4,0))

    s = apply(s, { type: 'move', pirate: 0, to: [4, 5], withCoin: true }, '0');
    expect(s.players[0].pirates[0].r).toBe(4);
    expect(s.players[0].pirates[0].c).toBe(0);
    expect(s.players[0].pirates[0].inSea).toBe(true);
    expect(s.sunkCoins).toBe(1);
  });

  it('самолёт одноразовый, позволяет перелететь или отказаться', () => {
    let s = cleanState(2);
    s.players[0].pirates[0].r = 2;
    s.players[0].pirates[0].c = 6;
    setTile(s, 3, 6, 'plane');
    setTile(s, 8, 8, 'chest_2', 0, false, 0);

    // Отказ оставляет самолёт неиспользованным
    s = apply(s, { type: 'move', pirate: 0, to: [3, 6] }, '0');
    expect(s.pending?.type).toBe('plane');
    s = apply(s, { type: 'choose', to: null }, '0');
    expect(s.tiles[keyOf(3, 6)].used).toBeUndefined();

    s = apply(s, { type: 'ship', dir: 1 }, '1');
    s.players[0].pirates[1].r = 2;
    s.players[0].pirates[1].c = 6;
    s = apply(s, { type: 'move', pirate: 1, to: [3, 6] }, '0');
    expect(s.pending?.type).toBe('plane');
    s = apply(s, { type: 'choose', to: [8, 8] }, '0');
    expect(s.tiles[keyOf(3, 6)].used).toBe(true);
    expect(s.players[0].pirates[1].r).toBe(8);
    expect(s.players[0].pirates[1].c).toBe(8);
    expect(s.tiles[keyOf(8, 8)].coins).toBe(2);
  });

  it('людоед убивает пирата, монета остаётся на клетке', () => {
    let s = cleanState(2);
    s.players[0].pirates[0].r = 4;
    s.players[0].pirates[0].c = 6;
    setTile(s, 4, 6, 'empty_1', 0, true, 1);
    setTile(s, 5, 6, 'cannibal');

    s = apply(s, { type: 'move', pirate: 0, to: [5, 6], withCoin: true }, '0');
    expect(s.players[0].pirates[0].alive).toBe(false);
    expect(s.tiles[keyOf(5, 6)].coins).toBe(1);
  });

  it('крепость запрещает вход с монетой и атаку; аборигенка воскрешает погибшего', () => {
    let s = cleanState(2);
    s.players[0].pirates[0].r = 4;
    s.players[0].pirates[0].c = 6;
    setTile(s, 4, 6, 'empty_1', 0, true, 1);
    setTile(s, 5, 6, 'fortress');

    // С монетой нельзя зайти в крепость
    expect(() => apply(s, { type: 'move', pirate: 0, to: [5, 6], withCoin: true }, '0')).toThrow();

    // Без монеты можно
    s = apply(s, { type: 'move', pirate: 0, to: [5, 6], withCoin: false }, '0');
    // Враг не может атаковать в крепости
    s.players[1].pirates[0].r = 6;
    s.players[1].pirates[0].c = 6;
    expect(() => apply(s, { type: 'move', pirate: 0, to: [5, 6] }, '1')).toThrow();

    // Аборигенка воскрешает пирата
    let s2 = cleanState(2);
    s2.players[0].pirates[0].r = 5;
    s2.players[0].pirates[0].c = 6;
    s2.players[0].pirates[1].alive = false;
    setTile(s2, 5, 6, 'aboriginal');
    s2 = apply(s2, { type: 'resurrect' }, '0');
    expect(s2.players[0].pirates[1].alive).toBe(true);
    expect(s2.players[0].pirates[1].r).toBe(5);
    expect(s2.players[0].pirates[1].c).toBe(6);
  });

  it('бой, гибель на чужом корабле, таран пловца кораблём и ограничения хода корабля', () => {
    let s = cleanState(2);
    // Стрелка сбрасывает пирата игрока 0 прямо на корабль игрока 1 (12, 6)
    s.players[0].pirates[0].r = 10;
    s.players[0].pirates[0].c = 6;
    setTile(s, 11, 6, 'arrow_1s', 90);
    s = apply(s, { type: 'move', pirate: 0, to: [11, 6] }, '0');
    expect(s.players[0].pirates[0].alive).toBe(false);

    // Корабль игрока 1 (на 12,6) таранит пловца игрока 0 на (12,7)
    s.players[0].pirates[1].r = 12;
    s.players[0].pirates[1].c = 7;
    s.players[0].pirates[1].inSea = true;
    s = apply(s, { type: 'ship', dir: 1 }, '1');
    expect(s.players[0].pirates[1].alive).toBe(false);

    // Ограничения корабля: не может выйти за 2..10
    s.players[0].ship.c = 2;
    s.players[0].pirates[2].r = 0;
    s.players[0].pirates[2].c = 2;
    expect(() => apply(s, { type: 'ship', dir: -1 }, '0')).toThrow();
  });

  it('монета остаётся на исходной клетке, если цепочка приводит в крепость или закрытую клетку', () => {
    let s = cleanState(2);
    s.players[0].pirates[0].r = 2;
    s.players[0].pirates[0].c = 6;
    setTile(s, 2, 6, 'empty_1', 0, true, 1);
    setTile(s, 3, 6, 'arrow_1s', 90);
    setTile(s, 4, 6, 'fortress');
    s = apply(s, { type: 'move', pirate: 0, to: [3, 6], withCoin: true }, '0');
    expect(s.players[0].pirates[0].r).toBe(4);
    expect(s.players[0].pirates[0].c).toBe(6);
    expect(s.tiles[keyOf(2, 6)].coins).toBe(1);
    expect(s.tiles[keyOf(4, 6)].coins).toBe(0);

    let s2 = cleanState(2);
    s2.players[0].pirates[0].r = 2;
    s2.players[0].pirates[0].c = 6;
    setTile(s2, 2, 6, 'empty_1', 0, true, 1);
    setTile(s2, 3, 6, 'arrow_1s', 90);
    setTile(s2, 4, 6, 'chest_2', 0, false);
    s2 = apply(s2, { type: 'move', pirate: 0, to: [3, 6], withCoin: true }, '0');
    expect(s2.tiles[keyOf(4, 6)].open).toBe(true);
    expect(s2.tiles[keyOf(4, 6)].coins).toBe(2);
    expect(s2.tiles[keyOf(2, 6)].coins).toBe(1);
  });

  it('при выборе стрелки монета возвращается на клетку начала хода', () => {
    let s = cleanState(2);
    s.players[0].pirates[0].r = 2;
    s.players[0].pirates[0].c = 6;
    setTile(s, 2, 6, 'empty_1', 0, true, 1);
    setTile(s, 3, 6, 'arrow_2s', 90);
    setTile(s, 4, 6, 'fortress');
    s = apply(s, { type: 'move', pirate: 0, to: [3, 6], withCoin: true }, '0');
    expect(s.pending?.type).toBe('arrow');
    s = apply(s, { type: 'choose', to: [4, 6] }, '0');
    expect(s.players[0].pirates[0].r).toBe(4);
    expect(s.tiles[keyOf(2, 6)].coins).toBe(1);
    expect(s.tiles[keyOf(4, 6)].coins).toBe(0);
  });

  it('монета переносится по стрелке на обычную клетку', () => {
    let s = cleanState(2);
    s.players[0].pirates[0].r = 2;
    s.players[0].pirates[0].c = 6;
    setTile(s, 2, 6, 'empty_1', 0, true, 1);
    setTile(s, 3, 6, 'arrow_1s', 90);
    setTile(s, 4, 6, 'empty_1');
    s = apply(s, { type: 'move', pirate: 0, to: [3, 6], withCoin: true }, '0');
    expect(s.players[0].pirates[0].r).toBe(4);
    expect(s.tiles[keyOf(2, 6)].coins).toBe(0);
    expect(s.tiles[keyOf(4, 6)].coins).toBe(1);
  });

  it('пират погибает, если стрелка приводит в крепость, занятую врагом', () => {
    let s = cleanState(2);
    s.players[0].pirates[0].r = 2;
    s.players[0].pirates[0].c = 6;
    setTile(s, 2, 6, 'empty_1');
    setTile(s, 3, 6, 'arrow_1s', 90);
    setTile(s, 4, 6, 'fortress');
    s.players[1].pirates[0].r = 4;
    s.players[1].pirates[0].c = 6;
    s = apply(s, { type: 'move', pirate: 0, to: [3, 6] }, '0');
    expect(s.players[0].pirates[0].alive).toBe(false);
    expect(s.players[1].pirates[0].alive).toBe(true);
  });

  it('прилёт на лёд на самолёте останавливает пирата на льду', () => {
    let s = cleanState(2);
    s.players[0].pirates[0].r = 2;
    s.players[0].pirates[0].c = 6;
    setTile(s, 3, 6, 'plane');
    setTile(s, 9, 9, 'ice');
    s = apply(s, { type: 'move', pirate: 0, to: [3, 6] }, '0');
    s = apply(s, { type: 'choose', to: [9, 9] }, '0');
    expect([s.players[0].pirates[0].r, s.players[0].pirates[0].c]).toEqual([9, 9]);
    expect(s.players[0].pirates[0].inSea).toBe(false);
  });

  it('ручное управление: сдвиг корабля и передача хода с возвратом монеты', () => {
    let s = cleanState(2);
    s = apply(s, { type: 'manual', op: 'moveShip', seat: 0, dir: 1 }, '0');
    expect(s.players[0].ship.c).toBe(7);
    expect(s.players[0].pirates[0].c).toBe(7);

    // Передача хода во время pending с монетой не теряет монету
    s.players[0].pirates[0].r = 2;
    s.players[0].pirates[0].c = 6;
    setTile(s, 2, 6, 'empty_1', 0, true, 1);
    setTile(s, 3, 6, 'arrow_2s', 90);
    s = apply(s, { type: 'move', pirate: 0, to: [3, 6], withCoin: true }, '0');
    expect(s.pending?.carryingCoin).toBe(true);
    expect(s.tiles[keyOf(2, 6)].coins).toBe(0);
    s = apply(s, { type: 'manual', op: 'nextTurn' }, '0');
    expect(s.pending).toBeNull();
    expect(s.tiles[keyOf(2, 6)].coins).toBe(1);
    expect(s.currentSeat).toBe(1);
  });
});

describe('Шакал: полные партии ботами', () => {
  // Полный стресс на 60 партий — отдельно: npm run stress:bots.
  // В обычном прогоне держим 6 seed'ов на состав, чтобы тесты не упирались
  // в таймауты vitest на загруженной машине.
  const botSeeds = 6;
  for (const count of [2, 3, 4]) {
    for (let from = 1; from <= botSeeds; from += 2) {
      const to = from + 1;
      it(`партии ${from}–${to} ботами для ${count} игроков доходят до конца быстрее 3000 ходов`, () => {
        for (let i = from; i <= to; i++) {
          const { state, turns } = playBotMatch(count, `bot-${count}-${i}`, 3000);
          const res = result(state);
          expect(res, `seed bot-${count}-${i}, turns=${turns}`).not.toBeNull();
          expect(turns).toBeLessThan(3000);
          expect(res!.winners.length).toBeGreaterThanOrEqual(1);
          expect(Object.keys(res!.scores).length).toBe(count);
        }
      }, 30000);
    }
  }

  it('монеты на краю острова не приводят к вечному циклу (регресс)', () => {
    for (const [count, seed] of [[2, 'bot-2-19'], [4, 'bot-4-16']] as const) {
      const { state, turns } = playBotMatch(count, seed, 3000);
      expect(result(state), `${seed}, turns=${turns}`).not.toBeNull();
      expect(turns, seed).toBeLessThan(3000);
    }
  }, 30000);
});
