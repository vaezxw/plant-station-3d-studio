import { loadAuthSettings, loadStoredSession } from './authClient';

export type RemoteCatalogAssetDto = {
  kind: string;
  category: string;
  labelZh: string;
  description: string;
  tagPrefix: string;
  defaultSection: string;
  defaultColor: string;
  placeY: number;
  accentBg: string;
  glyph: string;
  glbUrl: string | null;
  sortOrder: number;
  isBuiltin: boolean;
  enabled: boolean;
};

function unwrapEnvelope<T>(raw: unknown): T {
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    const obj = raw as Record<string, unknown>;
    if ('code' in obj && 'data' in obj && typeof obj.code === 'number') {
      if (obj.code !== 200 && obj.code !== 0) {
        throw new Error(typeof obj.msg === 'string' ? obj.msg : `服务端异常 (${obj.code})`);
      }
      return obj.data as T;
    }
    if ('succeeded' in obj && 'data' in obj) {
      if (obj.succeeded === false) {
        throw new Error(typeof obj.errors === 'string' ? obj.errors : '服务端返回失败');
      }
      return obj.data as T;
    }
  }
  return raw as T;
}

export async function fetchBackendCatalogAssets(
  signal?: AbortSignal,
): Promise<RemoteCatalogAssetDto[]> {
  const authSettings = loadAuthSettings();
  if (authSettings.authMode === 'local-mock') {
    throw new Error('local-mock mode');
  }
  const token = loadStoredSession()?.token;
  const headers: Record<string, string> = {
    Accept: 'application/json',
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch('/api/assets/catalog', { headers, signal });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}`);
  }
  const raw = (await res.json()) as unknown;
  const data = unwrapEnvelope<RemoteCatalogAssetDto[]>(raw);
  if (!Array.isArray(data)) {
    throw new Error('Invalid catalog payload');
  }
  return data
    .filter((item) => item && item.enabled !== false && typeof item.kind === 'string')
    .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
}
