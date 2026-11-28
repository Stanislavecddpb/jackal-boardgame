import { TILE_LIST } from '@jackal/engine';
import { tileAssetUrl } from './tiles.ts';

interface RulesModalProps {
  onClose: () => void;
}

export function RulesModal({ onClose }: RulesModalProps) {
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label="Правила игры Шакал">
        <div className="modal-head">
          <h2>Правила игры «Шакал»</h2>
          <button onClick={onClose}>Закрыть</button>
        </div>

        <div style={{ lineHeight: 1.5, color: '#dce6ee' }}>
          <p><strong>Цель игры:</strong> собрать и перетащить на свой корабль больше золотых монет, чем соперники (всего на острове 37 монет).</p>
          <p><strong>Ход игрока:</strong> в свой ход можно выполнить только <strong>одно действие</strong> — передвинуть одного из своих пиратов на соседнюю клетку (по прямой или диагонали), сдвинуть свой корабль на 1 клетку вдоль берега (если на борту есть хотя бы один пират) или воскресить погибшего пирата на клетке с аборигенкой. Второй фишкой в этом же ходу ходить нельзя.</p>
          <p><strong>Корабль и море:</strong> с корабля пират сходит только на клетку прямо перед кораблём или прыгает в соседнюю морскую клетку. В море пират плавает только по воде и возвращается на свой корабль. С острова уйти в море по своей воле нельзя. Если корабль заплывает на чужого плывущего пирата, тот погибает.</p>
          <p><strong>Монеты:</strong> пират переносит не больше одной монеты. С монетой нельзя открывать закрытые клетки, нападать на врагов и заходить в крепость. В море и при выстреле из пушки монета тонет.</p>
          <p><strong>Бой:</strong> шаг на клетку с вражескими пиратами (кроме крепости) отправляет их на их корабль живыми, а их монеты остаются лежать на клетке. Внутри вертушки бой идёт только на той же ступени.</p>
          <p><strong>Конец игры:</strong> партия завершается, когда на острове и в руках не остаётся монет, либо кто-то собрал строго больше половины уцелевших монет.</p>
          <p style={{ color: '#9eb3c2', fontSize: 13 }}>
            Официальные ресурсы издателя и правил:{' '}
            <a href="https://www.mglan.ru" target="_blank" rel="noreferrer" style={{ color: '#e6b44c' }}>Magellan (mglan.ru)</a>{' · '}
            <a href="https://hobbygames.ru" target="_blank" rel="noreferrer" style={{ color: '#e6b44c' }}>Hobby Games (hobbygames.ru)</a>
          </p>
        </div>

        <h3 style={{ color: '#e6b44c', fontSize: 20 }}>Клетки острова</h3>
        <div className="rules-grid">
          {TILE_LIST.map((def) => (
            <div key={def.kind} className="rules-tile">
              <img src={tileAssetUrl(def.kind)} alt={def.name} />
              <div>
                <div style={{ fontWeight: 700, fontSize: 13 }}>
                  {def.name} <span style={{ color: '#9eb3c2', fontWeight: 400 }}>×{def.count}</span>
                </div>
                <div style={{ fontSize: 12, color: '#b7c7d4', lineHeight: 1.3 }}>{def.description}</div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
