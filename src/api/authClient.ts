import {
  type AuthEndpointSettings,
  type AuthSession,
  type RoleId,
  type UserProfile,
} from '../domain/authSchema';
import { useRbacStore } from '../store/useRbacStore';

const SESSION_KEY = 'plant-studio:auth-session:v1';
const AUTH_SETTINGS_KEY = 'plant-studio:auth-settings:v1';

export type LoginParams = {
  username: string;
  password: string;
  captchaToken?: string;
};

export type CaptchaTrailPoint = {
  x: number;
  y: number;
  t: number;
};

export type CaptchaChallengeDto = {
  captchaId: string;
  bgImage: string;
  pieceImage: string;
  pieceY: number;
  width: number;
  height: number;
  pieceBoxSize: number;
  expiresIn: number;
};

export type CaptchaVerifyParams = {
  captchaId: string;
  x: number;
  durationMs: number;
  trail?: CaptchaTrailPoint[];
};

export type CaptchaVerifyResultDto = {
  verified: boolean;
  captchaToken?: string;
  expiresIn?: number;
  shouldRefresh?: boolean;
  message?: string;
};

export interface AuthAdapter {
  login(params: LoginParams): Promise<AuthSession>;
  loginAsRole(roleId: RoleId): Promise<AuthSession>;
  fetchCaptcha(): Promise<CaptchaChallengeDto>;
  verifyCaptcha(params: CaptchaVerifyParams): Promise<CaptchaVerifyResultDto>;
  exchangeSsoToken(ssoToken: string): Promise<AuthSession>;
  fetchCurrentProfile(token: string): Promise<UserProfile>;
  logout(token?: string): Promise<void>;
}

export function loadAuthSettings(): AuthEndpointSettings {
  const envBase = (import.meta.env.VITE_AUTH_API_BASE as string | undefined) ?? '';
  const fallback: AuthEndpointSettings = {
    authMode: 'remote-api',
    apiBaseUrl: envBase || '/api/auth',
  };
  try {
    const raw = window.localStorage.getItem(AUTH_SETTINGS_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<AuthEndpointSettings>;
    const rawUrl = (parsed.apiBaseUrl ?? '').trim();
    // 清理早期版本遗留的示例占位域名缓存
    const cleanUrl = !rawUrl || rawUrl.includes('scada.maobaoinfo.com') ? fallback.apiBaseUrl : rawUrl;
    const next: AuthEndpointSettings = {
      authMode: parsed.authMode === 'local-mock' ? 'local-mock' : 'remote-api',
      apiBaseUrl: cleanUrl,
    };
    if (rawUrl !== cleanUrl) {
      saveAuthSettings(next);
    }
    return next;
  } catch {
    return fallback;
  }
}

export function saveAuthSettings(settings: AuthEndpointSettings): void {
  try {
    window.localStorage.setItem(AUTH_SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // ignore
  }
}

export function loadStoredSession(): AuthSession | null {
  try {
    const raw = window.localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as AuthSession;
    if (!parsed?.token || !parsed?.user?.username) return null;
    if (parsed.expiresAt && parsed.expiresAt < Date.now()) {
      window.localStorage.removeItem(SESSION_KEY);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function persistSession(session: AuthSession | null): void {
  try {
    if (!session) {
      window.localStorage.removeItem(SESSION_KEY);
    } else {
      window.localStorage.setItem(SESSION_KEY, JSON.stringify(session));
    }
  } catch {
    // ignore
  }
}

function buildUserFromRbac(userIdOrUsername: string): UserProfile | null {
  const rbac = useRbacStore.getState();
  const user = rbac.users.find((u) => u.username === userIdOrUsername || u.id === userIdOrUsername);
  if (!user) return null;
  const role = rbac.roles.find((r) => r.id === user.roleId) ?? rbac.roles[0];
  return {
    id: user.id,
    username: user.username,
    displayName: user.displayName,
    roleId: (role?.id ?? 'viewer') as RoleId,
    roleName: role?.name ?? String(user.roleId),
    department: user.department,
    allowedStationCodes: user.allowedStationCodes,
    permissions: [...(role?.permissions ?? [])],
  };
}

const mockPuzzleAnswers = new Map<string, { targetX: number; attempts: number; expiresAt: number }>();

function createLocalCanvasPuzzle(): CaptchaChallengeDto {
  const width = 320;
  const height = 160;
  const pieceSize = 44;
  const tabR = 8;
  const pieceBoxSize = pieceSize + tabR * 2;
  const targetX = Math.floor(84 + Math.random() * (width - pieceBoxSize - 100));
  const targetY = Math.floor(14 + Math.random() * (height - pieceBoxSize - 28));

  const bgCanvas = document.createElement('canvas');
  bgCanvas.width = width;
  bgCanvas.height = height;
  const bgCtx = bgCanvas.getContext('2d')!;

  const grad = bgCtx.createLinearGradient(0, 0, width, height);
  grad.addColorStop(0, '#0a162a');
  grad.addColorStop(1, '#123456');
  bgCtx.fillStyle = grad;
  bgCtx.fillRect(0, 0, width, height);

  bgCtx.strokeStyle = 'rgba(56, 189, 248, 0.16)';
  bgCtx.lineWidth = 1;
  for (let gx = 16; gx < width; gx += 24) {
    bgCtx.beginPath();
    bgCtx.moveTo(gx, 0);
    bgCtx.lineTo(gx, height);
    bgCtx.stroke();
  }
  for (let gy = 16; gy < height; gy += 24) {
    bgCtx.beginPath();
    bgCtx.moveTo(0, gy);
    bgCtx.lineTo(width, gy);
    bgCtx.stroke();
  }

  for (let i = 0; i < 5; i++) {
    const cx = 36 + i * 62;
    const cy = 28 + Math.random() * (height - 56);
    bgCtx.fillStyle = 'rgba(56, 189, 248, 0.35)';
    bgCtx.beginPath();
    bgCtx.arc(cx, cy, 10, 0, Math.PI * 2);
    bgCtx.fill();
    bgCtx.strokeStyle = '#38bdf8';
    bgCtx.beginPath();
    bgCtx.arc(cx, cy, 5, 0, Math.PI * 2);
    bgCtx.stroke();
  }

  const drawPuzzlePath = (ctx: CanvasRenderingContext2D, ox: number, oy: number) => {
    const x0 = ox + tabR;
    const y0 = oy + tabR;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x0 + pieceSize / 2 - tabR, y0);
    ctx.arc(x0 + pieceSize / 2, y0, tabR, Math.PI, 0, false);
    ctx.lineTo(x0 + pieceSize, y0);
    ctx.lineTo(x0 + pieceSize, y0 + pieceSize / 2 - tabR);
    ctx.arc(x0 + pieceSize, y0 + pieceSize / 2, tabR, -Math.PI / 2, Math.PI / 2, false);
    ctx.lineTo(x0 + pieceSize, y0 + pieceSize);
    ctx.lineTo(x0, y0 + pieceSize);
    ctx.closePath();
  };

  const pieceCanvas = document.createElement('canvas');
  pieceCanvas.width = pieceBoxSize;
  pieceCanvas.height = pieceBoxSize;
  const pCtx = pieceCanvas.getContext('2d')!;
  pCtx.save();
  drawPuzzlePath(pCtx, 0, 0);
  pCtx.clip();
  pCtx.drawImage(bgCanvas, targetX, targetY, pieceBoxSize, pieceBoxSize, 0, 0, pieceBoxSize, pieceBoxSize);
  pCtx.restore();

  pCtx.save();
  drawPuzzlePath(pCtx, 0, 0);
  pCtx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
  pCtx.lineWidth = 2;
  pCtx.stroke();
  pCtx.restore();

  bgCtx.save();
  drawPuzzlePath(bgCtx, targetX, targetY);
  bgCtx.fillStyle = 'rgba(6, 12, 24, 0.72)';
  bgCtx.fill();
  bgCtx.strokeStyle = 'rgba(186, 230, 253, 0.9)';
  bgCtx.lineWidth = 1.5;
  bgCtx.stroke();
  bgCtx.restore();

  const captchaId = `mock-cap-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  mockPuzzleAnswers.set(captchaId, {
    targetX,
    attempts: 0,
    expiresAt: Date.now() + 120_000,
  });

  return {
    captchaId,
    bgImage: bgCanvas.toDataURL('image/png'),
    pieceImage: pieceCanvas.toDataURL('image/png'),
    pieceY: targetY,
    width,
    height,
    pieceBoxSize,
    expiresIn: 120,
  };
}

async function parseErrorMessage(res: Response, fallback: string): Promise<string> {
  try {
    const err = (await res.json()) as { message?: string | string[]; msg?: string };
    if (Array.isArray(err.message) && err.message.length > 0) return err.message[0]!;
    if (typeof err.message === 'string' && err.message.trim()) return err.message;
    if (typeof err.msg === 'string' && err.msg.trim()) return err.msg;
  } catch {
    // ignore
  }
  return fallback;
}

class LocalMockAuthAdapter implements AuthAdapter {
  async fetchCaptcha(): Promise<CaptchaChallengeDto> {
    return createLocalCanvasPuzzle();
  }

  async verifyCaptcha(params: CaptchaVerifyParams): Promise<CaptchaVerifyResultDto> {
    const rec = mockPuzzleAnswers.get(params.captchaId);
    if (!rec || rec.expiresAt < Date.now()) {
      mockPuzzleAnswers.delete(params.captchaId);
      return { verified: false, shouldRefresh: true, message: '验证码已过期，请刷新后重试' };
    }
    if (Math.abs(params.x - rec.targetX) > 6 || params.durationMs < 120) {
      rec.attempts += 1;
      if (rec.attempts >= 3) {
        mockPuzzleAnswers.delete(params.captchaId);
        return { verified: false, shouldRefresh: true, message: '连续多次未对齐，已为您刷新拼图' };
      }
      return { verified: false, shouldRefresh: false, message: '拼图未对齐缺口，请再试一次' };
    }
    mockPuzzleAnswers.delete(params.captchaId);
    return {
      verified: true,
      captchaToken: `mock-captcha-token-${Date.now().toString(36)}`,
      expiresIn: 60,
    };
  }

  async login(params: LoginParams): Promise<AuthSession> {
    const uname = params.username.trim();
    const pwd = params.password;
    const rbac = useRbacStore.getState();
    const matched = rbac.users.find((a) => a.username === uname && a.password === pwd);
    if (!matched) {
      throw new Error('账号或密码错误（可使用下方任意演示角色快捷登录，或输入 admin / 123456）');
    }
    if (!matched.enabled) {
      throw new Error(`账号「${matched.username}」已被管理员禁用，请联系管理员启用`);
    }
    const user = buildUserFromRbac(matched.username)!;
    return {
      token: `mock-jwt-${user.roleId}-${Date.now().toString(36)}`,
      expiresAt: Date.now() + 24 * 60 * 60 * 1000,
      user,
      authMode: 'local-mock',
    };
  }

  async loginAsRole(roleId: RoleId): Promise<AuthSession> {
    const rbac = useRbacStore.getState();
    const acc = rbac.users.find((a) => a.roleId === roleId && a.enabled) ?? rbac.users.find((a) => a.roleId === roleId) ?? rbac.users[0];
    if (!acc || !acc.enabled) {
      throw new Error('该体验账号当前已被禁用');
    }
    const user = buildUserFromRbac(acc.username)!;
    return {
      token: `mock-jwt-${user.roleId}-${Date.now().toString(36)}`,
      expiresAt: Date.now() + 24 * 60 * 60 * 1000,
      user,
      authMode: 'local-mock',
    };
  }

  async exchangeSsoToken(ssoToken: string): Promise<AuthSession> {
    if (!ssoToken.trim()) throw new Error('无效 SSO Token');
    return await this.loginAsRole('designer');
  }

  async fetchCurrentProfile(token: string): Promise<UserProfile> {
    const stored = loadStoredSession();
    if (stored && stored.token === token) return stored.user;
    throw new Error('本地会话已失效');
  }

  async logout(): Promise<void> {
    persistSession(null);
  }
}

/** 预留：后端上线后对接 JWT 登录与 SCADA 单点登录 */
class RemoteApiAuthAdapter implements AuthAdapter {
  private settings: AuthEndpointSettings;

  constructor(settings: AuthEndpointSettings) {
    this.settings = settings;
  }

  private url(path: string): string {
    return `${this.settings.apiBaseUrl.trim().replace(/\/+$/, '')}${path}`;
  }

  async fetchCaptcha(): Promise<CaptchaChallengeDto> {
    const res = await fetch(this.url('/captcha'));
    if (!res.ok) {
      throw new Error(await parseErrorMessage(res, `获取验证码失败 (HTTP ${res.status})`));
    }
    const raw = (await res.json()) as { data?: CaptchaChallengeDto } & Partial<CaptchaChallengeDto>;
    return (raw.data ?? raw) as CaptchaChallengeDto;
  }

  async verifyCaptcha(params: CaptchaVerifyParams): Promise<CaptchaVerifyResultDto> {
    const res = await fetch(this.url('/captcha/verify'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
    if (!res.ok) {
      throw new Error(await parseErrorMessage(res, `验证码校验失败 (HTTP ${res.status})`));
    }
    const raw = (await res.json()) as { data?: CaptchaVerifyResultDto } & Partial<CaptchaVerifyResultDto>;
    return (raw.data ?? raw) as CaptchaVerifyResultDto;
  }

  async login(params: LoginParams): Promise<AuthSession> {
    const res = await fetch(this.url('/login'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
    if (!res.ok) {
      throw new Error(await parseErrorMessage(res, `登录失败 (HTTP ${res.status})`));
    }
    const raw = (await res.json()) as { data?: AuthSession } & Partial<AuthSession>;
    const session = (raw.data ?? raw) as AuthSession;
    return { ...session, authMode: 'remote-api' };
  }

  async loginAsRole(roleId: RoleId): Promise<AuthSession> {
    const res = await fetch(this.url('/demo-login'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ roleId }),
    });
    if (!res.ok) {
      throw new Error(await parseErrorMessage(res, `快捷体验登录失败 (HTTP ${res.status})`));
    }
    const raw = (await res.json()) as { data?: AuthSession } & Partial<AuthSession>;
    const session = (raw.data ?? raw) as AuthSession;
    return { ...session, authMode: 'remote-api' };
  }

  async exchangeSsoToken(ssoToken: string): Promise<AuthSession> {
    const res = await fetch(this.url('/sso'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ssoToken }),
    });
    if (!res.ok) throw new Error(`SSO 换票失败 (HTTP ${res.status})`);
    const raw = (await res.json()) as { data?: AuthSession } & Partial<AuthSession>;
    return { ...(raw.data ?? raw) as AuthSession, authMode: 'remote-api' };
  }

  async fetchCurrentProfile(token: string): Promise<UserProfile> {
    const res = await fetch(this.url('/profile'), {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) throw new Error(`会话失效 (HTTP ${res.status})`);
    const raw = (await res.json()) as { data?: UserProfile } & Partial<UserProfile>;
    return (raw.data ?? raw) as UserProfile;
  }

  async logout(token?: string): Promise<void> {
    if (token) {
      await fetch(this.url('/logout'), {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      }).catch(() => undefined);
    }
    persistSession(null);
  }
}

export function getAuthAdapter(settings?: AuthEndpointSettings): AuthAdapter {
  const cfg = settings ?? loadAuthSettings();
  return cfg.authMode === 'remote-api'
    ? new RemoteApiAuthAdapter(cfg)
    : new LocalMockAuthAdapter();
}
