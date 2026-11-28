// Полный стресс-прогон: 60 партий ботами (20 seed'ов × 2/3/4 игрока).
// Запуск: npm run stress:bots (нужен собранный packages/engine/dist).

import { playBotMatch, result } from '../packages/engine/dist/index.js';

const failures = [];
let played = 0;
const started = Date.now();

for (const count of [2, 3, 4]) {
  for (let i = 1; i <= 20; i++) {
    const seed = `bot-${count}-${i}`;
    const { state, turns } = playBotMatch(count, seed, 3000);
    const res = result(state);
    played++;
    if (!res) failures.push(`${seed}: партия не завершилась за ${turns} ходов`);
    else if (turns >= 3000) failures.push(`${seed}: ${turns} ходов`);
    else if (res.winners.length < 1) failures.push(`${seed}: нет победителя`);
    else if (Object.keys(res.scores).length !== count) failures.push(`${seed}: неверное число игроков`);
  }
  console.log(`${count} игрока: 20/20`);
}

const seconds = ((Date.now() - started) / 1000).toFixed(1);
if (failures.length) {
  console.error(`\nПровалено ${failures.length} из ${played} партий:`);
  for (const failure of failures) console.error(` - ${failure}`);
  process.exit(1);
}
console.log(`\nВсе ${played} партий завершились, ${seconds} c.`);
