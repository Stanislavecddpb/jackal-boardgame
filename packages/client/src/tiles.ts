let webpSet = new Set<string>();
let manifestPromise: Promise<void> | null = null;

async function fetchManifest(): Promise<void> {
  try {
    const res = await fetch('/tiles/manifest.json');
    if (res.ok) {
      const data = (await res.json()) as { webp?: string[] };
      if (Array.isArray(data.webp)) {
        webpSet = new Set(data.webp);
      }
    }
  } catch {
    // fallback to SVG
  }
}

export function loadTileManifest(): Promise<void> {
  if (!manifestPromise) manifestPromise = fetchManifest();
  return manifestPromise;
}

export function tileAssetUrl(name: string): string {
  const ext = webpSet.has(name) ? 'webp' : 'svg';
  return `/tiles/${name}.${ext}`;
}
