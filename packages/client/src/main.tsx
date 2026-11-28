import '@fontsource/pt-sans/400.css';
import '@fontsource/pt-sans/700.css';
import '@fontsource/ruslan-display/400.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App.tsx';
import './styles.css';
import { loadTileManifest } from './tiles.ts';

// Применяем параметры ?embed=1 и ?name=... до первого рендера
const params = new URLSearchParams(window.location.search);
if (params.get('embed') === '1') {
  document.documentElement.classList.add('embed');
}
const paramName = params.get('name');
if (paramName && paramName.trim()) {
  localStorage.setItem('jackal-player-name', paramName.trim().slice(0, 40));
}

// Загружаем manifest до первого рендера, чтобы сразу взять WebP вместо SVG
loadTileManifest().then(() => {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
});
