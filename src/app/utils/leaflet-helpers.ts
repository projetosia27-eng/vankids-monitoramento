export type LeafletLib = typeof import('leaflet');

export interface MapStageError {
  stage: string;
  message: string;
  stackLines: string[];
}

export const lista = <T>(x: T | T[] | null | undefined): T[] =>
  Array.isArray(x) ? x : x ? [x] : [];

export function isValidCoord(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

export function formatMapStageError(stage: string, error: unknown): MapStageError {
  console.error('[mapa]', stage, error);
  const message =
    error instanceof Error
      ? error.message || String(error)
      : typeof error === 'string'
        ? error
        : String(error);
  const rawStack = error instanceof Error && typeof error.stack === 'string' ? error.stack : '';
  const stackLines = rawStack
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, 3);

  return { stage, message, stackLines };
}

export async function loadLeaflet(): Promise<LeafletLib> {
  const leafletNs = (await import('leaflet')) as unknown as {
    default?: unknown;
    map?: unknown;
    tileLayer?: unknown;
  };

  let resolved: unknown = leafletNs;
  if (typeof (resolved as { map?: unknown })?.map !== 'function' && leafletNs.default) {
    resolved = leafletNs.default;
  }
  if (
    typeof (resolved as { map?: unknown })?.map !== 'function' &&
    (resolved as { default?: unknown })?.default
  ) {
    resolved = (resolved as { default?: unknown }).default;
  }

  const lib = resolved as Partial<LeafletLib>;
  if (typeof lib?.map !== 'function' || typeof lib?.tileLayer !== 'function') {
    throw new Error('Leaflet não carregou corretamente');
  }

  return lib as LeafletLib;
}
