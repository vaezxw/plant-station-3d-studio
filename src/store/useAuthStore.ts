import { create } from 'zustand';
import {
  getAuthAdapter,
  loadAuthSettings,
  loadStoredSession,
  persistSession,
  saveAuthSettings,
  type LoginParams,
} from '../api/authClient';
import type {
  AuthEndpointSettings,
  AuthSession,
  PermissionCode,
  RoleId,
} from '../domain/authSchema';
import { useProjectStore } from './useProjectStore';
import { useRbacStore } from './useRbacStore';

type AuthState = {
  session: AuthSession | null;
  settings: AuthEndpointSettings;
  loading: boolean;
  error: string | null;

  hasPerm: (perm?: PermissionCode) => boolean;
  hasAnyPerm: (perms: PermissionCode[]) => boolean;
  login: (params: LoginParams) => Promise<AuthSession>;
  loginAsRole: (roleId: RoleId) => Promise<AuthSession>;
  loginBySsoToken: (ssoToken: string) => Promise<AuthSession>;
  refreshProfile: () => Promise<void>;
  logout: () => Promise<void>;
  updateSettings: (patch: Partial<AuthEndpointSettings>) => void;
  syncRolePermissions: (roleId: string, permissions: PermissionCode[]) => void;
  clearError: () => void;
};

const initialSettings = typeof window !== 'undefined' ? loadAuthSettings() : { authMode: 'remote-api' as const, apiBaseUrl: '/api/auth' };
const rawStoredSession = typeof window !== 'undefined' ? loadStoredSession() : null;
// 若当前为远程模式但本地还留有旧模拟令牌，清理后引导重新走真 JWT 登录
const initialSession =
  rawStoredSession && !(initialSettings.authMode === 'remote-api' && rawStoredSession.authMode === 'local-mock')
    ? rawStoredSession
    : null;
if (typeof window !== 'undefined' && rawStoredSession && !initialSession) {
  persistSession(null);
}

export const useAuthStore = create<AuthState>((set, get) => ({
  session: initialSession,
  settings: initialSettings,
  loading: false,
  error: null,

  hasPerm: (perm) => {
    if (!perm) return true;
    const s = get().session;
    if (!s) return false;
    return s.user.permissions.includes(perm);
  },

  hasAnyPerm: (perms) => {
    if (perms.length === 0) return true;
    const s = get().session;
    if (!s) return false;
    return perms.some((p) => s.user.permissions.includes(p));
  },

  login: async (params) => {
    const prevUserId = get().session?.user.id ?? null;
    set({ loading: true, error: null });
    try {
      const adapter = getAuthAdapter(get().settings);
      const session = await adapter.login(params);
      persistSession(session);
      set({ session, loading: false, error: null });
      void useRbacStore.getState().hydrateFromBackend();
      if (prevUserId !== session.user.id) {
        useProjectStore.getState().resetActiveProjectForAccount(session.user.id);
      }
      void useProjectStore.getState().refreshLibrary();
      return session;
    } catch (err) {
      const msg = err instanceof Error ? err.message : '登录失败';
      set({ loading: false, error: msg });
      throw err;
    }
  },

  loginAsRole: async (roleId) => {
    const prevUserId = get().session?.user.id ?? null;
    set({ loading: true, error: null });
    try {
      const adapter = getAuthAdapter(get().settings);
      const session = await adapter.loginAsRole(roleId);
      persistSession(session);
      set({ session, loading: false, error: null });
      if (prevUserId !== session.user.id) {
        useProjectStore.getState().resetActiveProjectForAccount(session.user.id);
      }
      void useProjectStore.getState().refreshLibrary();
      return session;
    } catch (err) {
      const msg = err instanceof Error ? err.message : '快捷登录失败';
      set({ loading: false, error: msg });
      throw err;
    }
  },

  loginBySsoToken: async (ssoToken) => {
    const prevUserId = get().session?.user.id ?? null;
    set({ loading: true, error: null });
    try {
      const adapter = getAuthAdapter(get().settings);
      const session = await adapter.exchangeSsoToken(ssoToken);
      persistSession(session);
      set({ session, loading: false, error: null });
      void useRbacStore.getState().hydrateFromBackend();
      if (prevUserId !== session.user.id) {
        useProjectStore.getState().resetActiveProjectForAccount(session.user.id);
      }
      void useProjectStore.getState().refreshLibrary();
      return session;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'SSO 免登失败';
      set({ loading: false, error: msg });
      throw err;
    }
  },

  refreshProfile: async () => {
    const cur = get().session;
    if (!cur?.token) return;
    try {
      const adapter = getAuthAdapter(get().settings);
      const user = await adapter.fetchCurrentProfile(cur.token);
      const nextSession: AuthSession = { ...cur, user };
      persistSession(nextSession);
      set({ session: nextSession });
      if (user.id !== cur.user.id) {
        useProjectStore.getState().resetActiveProjectForAccount(user.id);
        void useProjectStore.getState().refreshLibrary();
      }
    } catch {
      // keep existing session if offline or transient error
    }
  },

  logout: async () => {
    const token = get().session?.token;
    const adapter = getAuthAdapter(get().settings);
    await adapter.logout(token);
    set({ session: null, error: null });
    useProjectStore.getState().resetActiveProjectForAccount(null);
    void useProjectStore.getState().refreshLibrary();
  },

  updateSettings: (patch) => {
    const next = { ...get().settings, ...patch };
    saveAuthSettings(next);
    set({ settings: next, error: null });
  },

  syncRolePermissions: (roleId, permissions) => {
    const cur = get().session;
    if (!cur || cur.user.roleId !== roleId) return;
    const nextSession: AuthSession = {
      ...cur,
      user: {
        ...cur.user,
        permissions: [...permissions],
      },
    };
    persistSession(nextSession);
    set({ session: nextSession });
  },

  clearError: () => set({ error: null }),
}));
