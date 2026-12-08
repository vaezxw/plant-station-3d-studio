import { create } from 'zustand';
import { loadStoredSession } from '../api/authClient';
import { isRemoteBackendEnabled, rbacApi, type SystemSettingsExtraDto } from '../api/backendApi';
import {
  BUILTIN_ROLES,
  DEMO_ACCOUNTS,
  PLATFORM_BRAND,
  type PermissionCode,
  type RoleDefinition,
  type RoleId,
} from '../domain/authSchema';
import { ACTIVE_THEME_KEY } from '../domain/themes';
import { useEditorStore } from './useEditorStore';

export type RbacUserRecord = {
  id: string;
  username: string;
  password: string;
  displayName: string;
  roleId: RoleId | string;
  department: string;
  enabled: boolean;
  allowedStationCodes: string[];
  updatedAt: number;
};

export type DynamicRoleDefinition = Omit<RoleDefinition, 'id'> & {
  id: string;
  isBuiltin?: boolean;
};

export type SystemBrandSettings = {
  brandName: string;
  brandSubtitle: string;
  requirePublishTokenByDefault: boolean;
  allowDemoQuickLogin: boolean;
  brandLogoText: string;
  brandLogoDataUrl: string;
  copyrightText: string;
  defaultThemeId: string;
  watermarkEnabled: boolean;
  watermarkText: string;
  watermarkOpacity: number;
  previewOrbitLocked: boolean;
  showPreviewBrandBadge: boolean;
  requireLoginCaptcha: boolean;
};

const USERS_KEY = 'plant-studio:rbac-users:v1';
const ROLES_KEY = 'plant-studio:rbac-roles:v1';
const SYS_KEY = 'plant-studio:system-config:v1';

function defaultUsers(): RbacUserRecord[] {
  return DEMO_ACCOUNTS.map((a) => ({
    id: `u-${a.username}`,
    username: a.username,
    password: a.password,
    displayName: a.displayName,
    roleId: a.roleId,
    department: a.department,
    enabled: true,
    allowedStationCodes: [],
    updatedAt: Date.now(),
  }));
}

function defaultRoles(): DynamicRoleDefinition[] {
  return BUILTIN_ROLES.map((r) => ({ ...r, isBuiltin: true }));
}

export function defaultSystemConfig(): SystemBrandSettings {
  return {
    brandName: PLATFORM_BRAND.name,
    brandSubtitle: PLATFORM_BRAND.subtitle,
    requirePublishTokenByDefault: true,
    allowDemoQuickLogin: true,
    brandLogoText: '3D',
    brandLogoDataUrl: '',
    copyrightText: '© 2026 智孪数字孪生平台 · 工业三维组态与实时监控引擎',
    defaultThemeId: 'industrial-dark',
    watermarkEnabled: false,
    watermarkText: '{brand} · {user} · {date}',
    watermarkOpacity: 0.1,
    previewOrbitLocked: false,
    showPreviewBrandBadge: true,
    requireLoginCaptcha: true,
  };
}

function mergeSystemConfig(
  base: Partial<SystemBrandSettings> | undefined,
  extra?: SystemSettingsExtraDto,
): SystemBrandSettings {
  const def = defaultSystemConfig();
  return {
    ...def,
    ...base,
    brandLogoText: extra?.brandLogoText ?? base?.brandLogoText ?? def.brandLogoText,
    brandLogoDataUrl: extra?.brandLogoDataUrl ?? base?.brandLogoDataUrl ?? def.brandLogoDataUrl,
    copyrightText: extra?.copyrightText ?? base?.copyrightText ?? def.copyrightText,
    defaultThemeId: extra?.defaultThemeId ?? base?.defaultThemeId ?? def.defaultThemeId,
    watermarkEnabled: extra?.watermarkEnabled ?? base?.watermarkEnabled ?? def.watermarkEnabled,
    watermarkText: extra?.watermarkText ?? base?.watermarkText ?? def.watermarkText,
    watermarkOpacity:
      typeof (extra?.watermarkOpacity ?? base?.watermarkOpacity) === 'number'
        ? (extra?.watermarkOpacity ?? base?.watermarkOpacity ?? def.watermarkOpacity)
        : def.watermarkOpacity,
    previewOrbitLocked:
      extra?.previewOrbitLocked ?? base?.previewOrbitLocked ?? def.previewOrbitLocked,
    showPreviewBrandBadge:
      extra?.showPreviewBrandBadge ?? base?.showPreviewBrandBadge ?? def.showPreviewBrandBadge,
    requireLoginCaptcha:
      extra?.requireLoginCaptcha ?? base?.requireLoginCaptcha ?? def.requireLoginCaptcha,
  };
}

function toRemotePayload(cfg: SystemBrandSettings) {
  return {
    brandName: cfg.brandName,
    brandSubtitle: cfg.brandSubtitle,
    allowDemoQuickLogin: cfg.allowDemoQuickLogin,
    defaultRequireShareToken: cfg.requirePublishTokenByDefault,
    extra: {
      brandLogoText: cfg.brandLogoText,
      brandLogoDataUrl: cfg.brandLogoDataUrl,
      copyrightText: cfg.copyrightText,
      defaultThemeId: cfg.defaultThemeId,
      watermarkEnabled: cfg.watermarkEnabled,
      watermarkText: cfg.watermarkText,
      watermarkOpacity: cfg.watermarkOpacity,
      previewOrbitLocked: cfg.previewOrbitLocked,
      showPreviewBrandBadge: cfg.showPreviewBrandBadge,
      requireLoginCaptcha: cfg.requireLoginCaptcha,
    },
  };
}

function loadJson<T>(key: string, fallback: () => T): T {
  if (typeof window === 'undefined') return fallback();
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback();
    return JSON.parse(raw) as T;
  } catch {
    return fallback();
  }
}

function saveJson(key: string, val: unknown): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, JSON.stringify(val));
  } catch {
    // ignore storage errors
  }
}

type RbacState = {
  users: RbacUserRecord[];
  roles: DynamicRoleDefinition[];
  systemConfig: SystemBrandSettings;

  hydratePublicSettings: () => Promise<void>;
  hydrateFromBackend: () => Promise<void>;

  upsertUser: (user: Omit<RbacUserRecord, 'updatedAt'>) => void;
  toggleUserEnabled: (id: string) => void;
  deleteUser: (id: string) => void;

  upsertRole: (role: DynamicRoleDefinition) => void;
  setRolePermissions: (roleId: string, permissions: PermissionCode[]) => void;
  deleteRole: (roleId: string) => void;

  updateSystemConfig: (patch: Partial<SystemBrandSettings>) => void;
  saveSystemConfigRemote: (patch?: Partial<SystemBrandSettings>) => Promise<'remote' | 'local'>;
  resetSystemSettingsOnly: () => Promise<'remote' | 'local'>;
  resetRbacDefaults: () => void;
};

export const useRbacStore = create<RbacState>((set, get) => ({
  users: loadJson(USERS_KEY, defaultUsers),
  roles: loadJson(ROLES_KEY, defaultRoles),
  systemConfig: mergeSystemConfig(loadJson<Partial<SystemBrandSettings>>(SYS_KEY, defaultSystemConfig)),

  hydratePublicSettings: async () => {
    if (!isRemoteBackendEnabled()) return;
    try {
      const remote = await rbacApi.getSettings();
      const next = mergeSystemConfig(
        {
          brandName: remote.brandName,
          brandSubtitle: remote.brandSubtitle,
          allowDemoQuickLogin: remote.allowDemoQuickLogin,
          requirePublishTokenByDefault: remote.defaultRequireShareToken,
        },
        remote.extra,
      );
      saveJson(SYS_KEY, next);
      set({ systemConfig: next });

      if (typeof window !== 'undefined' && next.defaultThemeId) {
        const hasManualTheme = Boolean(window.localStorage.getItem(ACTIVE_THEME_KEY));
        if (!hasManualTheme) {
          useEditorStore.getState().setThemeId(next.defaultThemeId);
        }
      }
    } catch {
      // ignore when backend unavailable
    }
  },

  hydrateFromBackend: async () => {
    if (!isRemoteBackendEnabled()) return;
    await get().hydratePublicSettings();
    const session = loadStoredSession();
    if (!session) return;
    const perms = session.user.permissions ?? [];
    try {
      if (perms.includes('menu:system:roles')) {
        const roles = await rbacApi.listRoles();
        saveJson(ROLES_KEY, roles);
        set({ roles });
      }
      if (perms.includes('menu:system:users')) {
        const remoteUsers = await rbacApi.listUsers();
        const mapped: RbacUserRecord[] = remoteUsers.map((u) => ({
          id: u.id,
          username: u.username,
          password: '',
          displayName: u.displayName,
          roleId: u.roleId,
          department: u.department,
          enabled: u.enabled,
          allowedStationCodes: u.allowedStationCodes ?? [],
          updatedAt: Date.parse(u.createdAt) || Date.now(),
        }));
        saveJson(USERS_KEY, mapped);
        set({ users: mapped });
      }
    } catch {
      // keep local cache on error
    }
  },

  upsertUser: (user) => {
    const exists = get().users.some((u) => u.id === user.id);
    const nextRec: RbacUserRecord = { ...user, updatedAt: Date.now() };
    const users = exists
      ? get().users.map((u) => (u.id === nextRec.id ? nextRec : u))
      : [nextRec, ...get().users];
    saveJson(USERS_KEY, users);
    set({ users });

    if (isRemoteBackendEnabled()) {
      const syncPromise = exists
        ? rbacApi.updateUser(user.id, {
            displayName: user.displayName,
            ...(user.password ? { password: user.password } : {}),
            roleId: user.roleId,
            department: user.department,
            allowedStationCodes: user.allowedStationCodes,
            enabled: user.enabled,
          })
        : rbacApi.createUser({
            username: user.username,
            password: user.password || '123456',
            displayName: user.displayName,
            roleId: user.roleId,
            department: user.department,
            allowedStationCodes: user.allowedStationCodes,
          });
      void syncPromise
        .then(() => get().hydrateFromBackend())
        .catch(() => undefined);
    }
  },

  toggleUserEnabled: (id) => {
    const target = get().users.find((u) => u.id === id);
    if (!target || target.username === 'admin') return;
    const nextEnabled = !target.enabled;
    const users = get().users.map((u) =>
      u.id === id ? { ...u, enabled: nextEnabled, updatedAt: Date.now() } : u,
    );
    saveJson(USERS_KEY, users);
    set({ users });

    if (isRemoteBackendEnabled()) {
      void rbacApi.updateUser(id, { enabled: nextEnabled }).catch(() => undefined);
    }
  },

  deleteUser: (id) => {
    const target = get().users.find((u) => u.id === id);
    if (!target || target.username === 'admin') return;
    const users = get().users.filter((u) => u.id !== id);
    saveJson(USERS_KEY, users);
    set({ users });

    if (isRemoteBackendEnabled()) {
      void rbacApi.deleteUser(id).catch(() => undefined);
    }
  },

  upsertRole: (role) => {
    const exists = get().roles.some((r) => r.id === role.id);
    const roles = exists
      ? get().roles.map((r) => (r.id === role.id ? role : r))
      : [...get().roles, role];
    saveJson(ROLES_KEY, roles);
    set({ roles });

    if (isRemoteBackendEnabled()) {
      void rbacApi
        .upsertRole(role.id, {
          name: role.name,
          badgeColor: role.badgeColor,
          description: role.description,
          permissions: role.permissions,
        })
        .catch(() => undefined);
    }
  },

  setRolePermissions: (roleId, permissions) => {
    const target = get().roles.find((r) => r.id === roleId);
    const roles = get().roles.map((r) => (r.id === roleId ? { ...r, permissions } : r));
    saveJson(ROLES_KEY, roles);
    set({ roles });

    if (isRemoteBackendEnabled() && target) {
      void rbacApi
        .upsertRole(roleId, {
          name: target.name,
          badgeColor: target.badgeColor,
          description: target.description,
          permissions,
        })
        .catch(() => undefined);
    }
  },

  deleteRole: (roleId) => {
    const target = get().roles.find((r) => r.id === roleId);
    if (!target || target.isBuiltin) return;
    const roles = get().roles.filter((r) => r.id !== roleId);
    saveJson(ROLES_KEY, roles);
    set({ roles });
  },

  updateSystemConfig: (patch) => {
    const next = mergeSystemConfig({ ...get().systemConfig, ...patch });
    saveJson(SYS_KEY, next);
    set({ systemConfig: next });

    if (isRemoteBackendEnabled()) {
      void rbacApi.saveSettings(toRemotePayload(next)).catch(() => undefined);
    }
  },

  saveSystemConfigRemote: async (patch) => {
    const next = mergeSystemConfig({ ...get().systemConfig, ...patch });
    saveJson(SYS_KEY, next);
    set({ systemConfig: next });
    if (!isRemoteBackendEnabled()) {
      return 'local';
    }
    const saved = await rbacApi.saveSettings(toRemotePayload(next));
    const synced = mergeSystemConfig(
      {
        brandName: saved.brandName,
        brandSubtitle: saved.brandSubtitle,
        allowDemoQuickLogin: saved.allowDemoQuickLogin,
        requirePublishTokenByDefault: saved.defaultRequireShareToken,
      },
      saved.extra,
    );
    saveJson(SYS_KEY, synced);
    set({ systemConfig: synced });
    return 'remote';
  },

  resetSystemSettingsOnly: async () => {
    const def = defaultSystemConfig();
    return await get().saveSystemConfigRemote(def);
  },

  resetRbacDefaults: () => {
    const users = defaultUsers();
    const roles = defaultRoles();
    const systemConfig = defaultSystemConfig();
    saveJson(USERS_KEY, users);
    saveJson(ROLES_KEY, roles);
    saveJson(SYS_KEY, systemConfig);
    set({ users, roles, systemConfig });
  },
}));
