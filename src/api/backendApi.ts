import type { PermissionCode } from '../domain/authSchema';
import type { CardTemplateSchema, ProjectSchema } from '../domain/schema';
import type { SavedProjectSummary } from '../store/useProjectStore';
import { loadAuthSettings, loadStoredSession, persistSession } from './authClient';
import { loadPublishSettings } from './scenePublishClient';

export function isRemoteBackendEnabled(): boolean {
  const auth = loadAuthSettings();
  const pub = loadPublishSettings();
  return auth.authMode === 'remote-api' || pub.storageMode === 'remote-api';
}

function getAuthToken(): string | null {
  return loadStoredSession()?.token ?? null;
}

function unwrapEnvelope<T>(raw: unknown): T {
  if (raw && typeof raw === 'object') {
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

async function requestApi<T>(path: string, init?: RequestInit): Promise<T> {
  const token = getAuthToken();
  const headers: Record<string, string> = {
    ...(init?.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
    ...(init?.headers as Record<string, string> | undefined),
  };
  if (token && !headers.Authorization) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(path, { ...init, headers });
  if (res.status === 401 && loadAuthSettings().authMode === 'remote-api') {
    persistSession(null);
  }
  if (!res.ok) {
    let errMsg = `HTTP ${res.status}`;
    try {
      const errJson = (await res.json()) as { message?: string | string[]; msg?: string };
      const detail = Array.isArray(errJson.message) ? errJson.message.join('; ') : errJson.message ?? errJson.msg;
      if (detail) errMsg = detail;
    } catch {
      // ignore json parse error
    }
    throw new Error(errMsg);
  }
  const raw = (await res.json()) as unknown;
  return unwrapEnvelope<T>(raw);
}

export const projectsApi = {
  list: () => requestApi<SavedProjectSummary[]>('/api/projects'),
  get: (id: string) => requestApi<{ id: string; schema: ProjectSchema }>(`/api/projects/${encodeURIComponent(id)}`),
  upsert: (id: string, schema: ProjectSchema, thumbnailDataUrl?: string) =>
    requestApi<SavedProjectSummary>(`/api/projects/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify({ schema, thumbnailDataUrl }),
    }),
  remove: (id: string) =>
    requestApi<{ ok: boolean }>(`/api/projects/${encodeURIComponent(id)}`, { method: 'DELETE' }),
};

export const cardTemplatesApi = {
  list: () => requestApi<CardTemplateSchema[]>('/api/card-templates'),
  batchUpsert: (items: CardTemplateSchema[]) =>
    requestApi<CardTemplateSchema[]>('/api/card-templates/batch', {
      method: 'POST',
      body: JSON.stringify({ items }),
    }),
  remove: (id: string) =>
    requestApi<{ ok: boolean }>(`/api/card-templates/${encodeURIComponent(id)}`, { method: 'DELETE' }),
};

export type RemoteGlbAsset = {
  id: string;
  name: string;
  category: string;
  fileUrl: string;
  fileSizeBytes: number;
  uploadedBy?: string;
  createdAt: number;
};

export const assetsApi = {
  listGlb: () => requestApi<RemoteGlbAsset[]>('/api/assets/glb'),
  uploadGlb: (file: File) => {
    const fd = new FormData();
    fd.append('file', file);
    return requestApi<RemoteGlbAsset>('/api/assets/glb', {
      method: 'POST',
      body: fd,
    });
  },
};

export type RemoteUserDto = {
  id: string;
  username: string;
  displayName: string;
  roleId: string;
  department: string;
  allowedStationCodes: string[];
  enabled: boolean;
  createdAt: string;
};

export type RemoteRoleDto = {
  id: string;
  name: string;
  badgeColor: string;
  description: string;
  permissions: PermissionCode[];
  isBuiltin?: boolean;
};

export type SystemSettingsExtraDto = {
  brandLogoText?: string;
  brandLogoDataUrl?: string;
  copyrightText?: string;
  defaultThemeId?: string;
  watermarkEnabled?: boolean;
  watermarkText?: string;
  watermarkOpacity?: number;
  previewOrbitLocked?: boolean;
  showPreviewBrandBadge?: boolean;
  requireLoginCaptcha?: boolean;
};

export type RemoteSystemSettingsDto = {
  key: string;
  brandName: string;
  brandSubtitle: string;
  allowDemoQuickLogin: boolean;
  defaultRequireShareToken: boolean;
  extra?: SystemSettingsExtraDto;
};

export type BackendHealthDto = {
  status: string;
  service: string;
  storageMode: 'postgres' | 'local-json' | string;
  telemetry?: {
    mqttConnected: boolean;
    simMode: boolean;
    stationCount: number;
    bufferedRows: number;
  };
  timestamp: string;
};

export const rbacApi = {
  listUsers: () => requestApi<RemoteUserDto[]>('/api/rbac/users'),
  createUser: (payload: {
    username: string;
    password?: string;
    displayName: string;
    roleId: string;
    department?: string;
    allowedStationCodes?: string[];
  }) =>
    requestApi<RemoteUserDto>('/api/rbac/users', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateUser: (
    id: string,
    patch: Partial<{
      displayName: string;
      password: string;
      roleId: string;
      department: string;
      allowedStationCodes: string[];
      enabled: boolean;
    }>,
  ) =>
    requestApi<RemoteUserDto>(`/api/rbac/users/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),
  deleteUser: (id: string) =>
    requestApi<{ ok: boolean }>(`/api/rbac/users/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  listRoles: () => requestApi<RemoteRoleDto[]>('/api/rbac/roles'),
  upsertRole: (
    id: string,
    payload: { name: string; badgeColor?: string; description?: string; permissions: PermissionCode[] },
  ) =>
    requestApi<RemoteRoleDto>(`/api/rbac/roles/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  getSettings: () => requestApi<RemoteSystemSettingsDto>('/api/rbac/settings'),
  saveSettings: (patch: Partial<RemoteSystemSettingsDto>) =>
    requestApi<RemoteSystemSettingsDto>('/api/rbac/settings', {
      method: 'PUT',
      body: JSON.stringify(patch),
    }),
};

export const healthApi = {
  check: () => requestApi<BackendHealthDto>('/api/health'),
};
