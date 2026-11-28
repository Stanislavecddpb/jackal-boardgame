// Детерминированный ГПСЧ (Mulberry32 + FNV-1a для хеширования строкового seed)

export function hashSeed(seed: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0 || 1;
}

export function nextRng(state: number): { value: number; nextState: number } {
  let t = (state + 0x6d2b79f5) | 0;
  const nextState = t >>> 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  const value = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  return { value, nextState };
}

export function shuffleWithSeed<T>(items: T[], rngState: number): { result: T[]; nextState: number } {
  const arr = items.slice();
  let state = rngState;
  for (let i = arr.length - 1; i > 0; i--) {
    const step = nextRng(state);
    state = step.nextState;
    const j = Math.floor(step.value * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return { result: arr, nextState: state };
}
