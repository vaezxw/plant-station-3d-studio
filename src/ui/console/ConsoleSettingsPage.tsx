import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FC,
} from 'react';
import { createPortal } from 'react-dom';
import {
  Activity,
  Cpu,
  Database,
  Download,
  Eye,
  HardDrive,
  Image as ImageIcon,
  Keyboard,
  Palette,
  RefreshCw,
  RotateCcw,
  Save,
  Server,
  Settings,
  Shield,
  ShieldCheck,
  Sliders,
  Sparkles,
  Trash2,
  Upload,
  Wifi,
  X,
} from 'lucide-react';
import { del } from 'idb-keyval';
import { healthApi, type BackendHealthDto } from '../../api/backendApi';
import { PLATFORM_BRAND } from '../../domain/authSchema';
import { BUILTIN_THEMES } from '../../domain/themes';
import { useAuthStore } from '../../store/useAuthStore';
import { useEditorStore } from '../../store/useEditorStore';
import { confirmDialog, toast } from '../../store/useFeedbackStore';
import {
  exportPlatformConfigBundle,
  importPlatformConfigBundle,
  RENDER_QUALITY_PRESETS,
  usePreferencesStore,
  type AutoSaveIntervalSec,
  type HistoryStepsOption,
  type SimIntervalOption,
  type SnapStepOption,
} from '../../store/usePreferencesStore';
import {
  defaultSystemConfig,
  useRbacStore,
  type SystemBrandSettings,
} from '../../store/useRbacStore';
import { useHasPerm } from '../components/AuthGuard';
import BrandLogoMark from '../components/BrandLogoMark';
import { GlassSelect } from '../components/GlassSelect';
import WatermarkOverlay from '../components/WatermarkOverlay';

type SettingsSectionId = 'brand' | 'render' | 'editor' | 'security' | 'storage' | 'about';

const SECTIONS: {
  id: SettingsSectionId;
  label: string;
  desc: string;
  icon: typeof Palette;
}[] = [
  { id: 'brand', label: '品牌与白标', desc: 'Logo、标题、页脚与默认外观', icon: Palette },
  { id: 'render', label: '3D 渲染画质', desc: '画质预设、阴影、曝光与 FPS 监控', icon: Cpu },
  { id: 'editor', label: '编辑器偏好', desc: '自动保存、网格吸附与历史上限', icon: Sliders },
  { id: 'security', label: '发布与安全', desc: '登录安全、统一认证与大屏发布水印', icon: Shield },
  { id: 'storage', label: '存储与备份', desc: '本地缓存清理与配置导入导出', icon: HardDrive },
  { id: 'about', label: '系统状态', desc: '后端健康探针、版本与快捷键', icon: Activity },
];

type WebGLCapability = {
  api: 'WebGL 2.0' | 'WebGL 1.0' | '不支持';
  renderer: string;
  maxTextureSize: number;
};

function detectWebGLCapability(): WebGLCapability {
  if (typeof document === 'undefined') {
    return { api: '不支持', renderer: '未知', maxTextureSize: 0 };
  }
  try {
    const canvas = document.createElement('canvas');
    const gl2 = canvas.getContext('webgl2');
    const gl = gl2 || canvas.getContext('webgl');
    if (!gl) return { api: '不支持', renderer: '未检测到图形上下文', maxTextureSize: 0 };

    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    const renderer = dbg
      ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '标准 GPU 渲染器')
      : String(gl.getParameter(gl.RENDERER) || 'WebGL 渲染器');
    const maxTextureSize = Number(gl.getParameter(gl.MAX_TEXTURE_SIZE) || 0);
    const loseExt = gl.getExtension('WEBGL_lose_context');
    loseExt?.loseContext();
    return {
      api: gl2 ? 'WebGL 2.0' : 'WebGL 1.0',
      renderer,
      maxTextureSize,
    };
  } catch {
    return { api: '不支持', renderer: '检测受限', maxTextureSize: 0 };
  }
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function inspectLocalStorageStats() {
  if (typeof window === 'undefined') return { totalBytes: 0, studioKeys: 0 };
  let totalBytes = 0;
  let studioKeys = 0;
  try {
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const key = window.localStorage.key(i);
      if (!key) continue;
      const val = window.localStorage.getItem(key) ?? '';
      totalBytes += (key.length + val.length) * 2;
      if (key.startsWith('plant-studio')) studioKeys += 1;
    }
  } catch {
    // ignore
  }
  return { totalBytes, studioKeys };
}

const SwitchRow: FC<{
  label: string;
  desc?: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
}> = ({ label, desc, checked, disabled = false, onChange }) => (
  <label
    className={`studio-switch-row flex items-center justify-between gap-4 p-3 rounded-xl border border-border-subtle bg-bg-canvas/70 transition ${
      disabled ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer hover:border-border-strong'
    }`}
  >
    <div className="min-w-0">
      <div className="text-xs font-medium text-text-primary">{label}</div>
      {desc ? <div className="text-[11px] text-text-secondary/80 mt-0.5">{desc}</div> : null}
    </div>
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => !disabled && onChange(!checked)}
      className="studio-switch w-10 h-[22px] rounded-full p-0.5 relative shrink-0 flex items-center transition-all duration-200"
    >
      <span
        className={`studio-switch-thumb w-4 h-4 rounded-full transition-transform duration-200 ${
          checked ? 'translate-x-[18px]' : 'translate-x-0'
        }`}
      />
    </button>
  </label>
);

export const ConsoleSettingsPage: FC = () => {
  const systemConfig = useRbacStore((s) => s.systemConfig);
  const saveSystemConfigRemote = useRbacStore((s) => s.saveSystemConfigRemote);
  const resetSystemSettingsOnly = useRbacStore((s) => s.resetSystemSettingsOnly);
  const resetRbacDefaults = useRbacStore((s) => s.resetRbacDefaults);

  const authSettings = useAuthStore((s) => s.settings);
  const updateAuthSettings = useAuthStore((s) => s.updateSettings);

  const prefs = usePreferencesStore((s) => s.prefs);
  const updatePreferences = usePreferencesStore((s) => s.updatePreferences);
  const applyRenderPreset = usePreferencesStore((s) => s.applyRenderPreset);
  const resetPreferences = usePreferencesStore((s) => s.resetPreferences);

  const customThemes = useEditorStore((s) => s.customThemes);
  const openThemeModal = useEditorStore((s) => s.openThemeModal);
  const setShortcutsModalOpen = useEditorStore((s) => s.setShortcutsModalOpen);

  const canWrite = useHasPerm('system:setting:write');

  const [section, setSection] = useState<SettingsSectionId>('brand');
  const [draftSys, setDraftSys] = useState<SystemBrandSettings>(systemConfig);
  const [savingGlobal, setSavingGlobal] = useState(false);
  const [logoPreviewOpen, setLogoPreviewOpen] = useState(false);
  const [logoPreviewBg, setLogoPreviewBg] = useState<'checker' | 'light' | 'dark'>('checker');

  const logoInputRef = useRef<HTMLInputElement>(null);
  const configImportRef = useRef<HTMLInputElement>(null);

  const [healthInfo, setHealthInfo] = useState<{
    loading: boolean;
    ok: boolean;
    latencyMs?: number;
    data?: BackendHealthDto;
    error?: string;
  }>({ loading: false, ok: false });

  const [storageStats, setStorageStats] = useState(() => inspectLocalStorageStats());
  const [idbUsage, setIdbUsage] = useState<string>('检测中...');

  const webglCap = useMemo(() => detectWebGLCapability(), []);
  const allThemes = useMemo(() => [...BUILTIN_THEMES, ...customThemes], [customThemes]);

  useEffect(() => {
    setDraftSys(systemConfig);
  }, [systemConfig]);

  useEffect(() => {
    if (!logoPreviewOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLogoPreviewOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [logoPreviewOpen]);

  const logoSizeLabel = useMemo(() => {
    const url = draftSys.brandLogoDataUrl;
    if (!url) return '';
    const idx = url.indexOf('base64,');
    if (idx === -1) return formatBytes(url.length);
    const b64Len = url.length - idx - 7;
    return formatBytes(Math.max(0, Math.round(b64Len * 0.75)));
  }, [draftSys.brandLogoDataUrl]);

  const sysDirty = useMemo(
    () => JSON.stringify(draftSys) !== JSON.stringify(systemConfig),
    [draftSys, systemConfig],
  );

  const probeHealth = useCallback(async () => {
    setHealthInfo((prev) => ({ ...prev, loading: true, error: undefined }));
    const t0 = performance.now();
    try {
      const data = await healthApi.check();
      const latencyMs = Math.max(1, Math.round(performance.now() - t0));
      setHealthInfo({ loading: false, ok: true, latencyMs, data });
    } catch (err) {
      setHealthInfo({
        loading: false,
        ok: false,
        error: err instanceof Error ? err.message : '无法连接后端服务',
      });
    }
  }, []);

  const refreshStorageStats = useCallback(() => {
    setStorageStats(inspectLocalStorageStats());
    if (typeof navigator !== 'undefined' && navigator.storage?.estimate) {
      void navigator.storage
        .estimate()
        .then((est) => {
          const used = est.usage ?? 0;
          const quota = est.quota ?? 0;
          setIdbUsage(
            quota > 0 ? `${formatBytes(used)} / ${formatBytes(quota)}` : formatBytes(used),
          );
        })
        .catch(() => setIdbUsage('浏览器未公开配额'));
    } else {
      setIdbUsage('浏览器不支持估算');
    }
  }, []);

  useEffect(() => {
    if (section === 'about' || section === 'security') {
      void probeHealth();
    }
    if (section === 'storage') {
      refreshStorageStats();
    }
  }, [section, probeHealth, refreshStorageStats]);

  const handleSaveGlobal = async () => {
    if (!canWrite || savingGlobal) return;
    setSavingGlobal(true);
    try {
      const mode = await saveSystemConfigRemote(draftSys);
      toast.success(
        mode === 'remote' ? '全局系统配置已保存并同步至数据库' : '全局系统配置已保存至本地',
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '保存系统配置失败');
    } finally {
      setSavingGlobal(false);
    }
  };

  const handleUploadLogo = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 200 * 1024) {
      toast.warning('Logo 图片建议不超过 200KB，请压缩后再上传');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setDraftSys((prev) => ({ ...prev, brandLogoDataUrl: reader.result as string }));
        toast.success('已加载品牌 Logo，请点击右上角「保存全局配置」生效');
      }
    };
    reader.readAsDataURL(file);
  };

  const handleExportBundle = () => {
    const bundle = exportPlatformConfigBundle();
    const fileName = `plant-studio-config-${new Date().toISOString().slice(0, 10)}.json`;
    const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    a.click();
    URL.revokeObjectURL(url);
    toast.success(`已导出配置备份「${fileName}」`);
  };

  const handleImportBundle = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text()) as unknown;
      await importPlatformConfigBundle(parsed);
      toast.success('已导入并恢复平台配置与自定义主题');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '配置文件格式无效');
    }
  };

  const handleClearLocalDraftCache = async () => {
    const ok = await confirmDialog({
      title: '清理本地草稿与缓存',
      message: '将清理本机 IndexedDB 中的本地工程草稿缓存（不会删除已保存到云端 PostgreSQL 的工程），确定继续？',
      confirmText: '确认清理',
      danger: true,
    });
    if (!ok) return;
    try {
      await del('plant-studio:active-project:v2');
      window.localStorage.removeItem('plant-studio:active-project-owner:v1');
      refreshStorageStats();
      toast.success('本机草稿缓存已清理');
    } catch {
      toast.error('清理本地缓存失败');
    }
  };

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-6 text-xs">
      {/* 顶栏 */}
      <div className="settings-surface rounded-2xl border border-border-subtle bg-bg-panel px-5 py-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-accent-soft border border-border-strong/60 flex items-center justify-center shrink-0 shadow-sm">
            <Settings className="w-5 h-5 text-accent" />
          </div>
          <div className="min-w-0">
            <h1 className="text-base font-bold text-text-primary tracking-tight">系统设置中心</h1>
            <p className="text-[11px] text-text-secondary/85 mt-0.5 truncate">
              管理平台品牌白标、3D 渲染引擎画质、工作台偏好、大屏防泄露水印与后端运行诊断
            </p>
          </div>
        </div>

        {canWrite ? (
          <div className="flex items-center gap-2.5">
            {sysDirty ? (
              <span className="px-3 py-1 rounded-full bg-amber-500/15 border border-amber-500/40 text-amber-400 text-[11px] font-medium inline-flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse" />
                有未保存的全局配置
              </span>
            ) : null}
            <button
              type="button"
              disabled={savingGlobal}
              onClick={() => void handleSaveGlobal()}
              className="h-9 px-4 rounded-xl bg-accent text-accent-fg font-semibold flex items-center gap-1.5 shadow-sm hover:brightness-110 transition disabled:opacity-50"
            >
              {savingGlobal ? (
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Save className="w-3.5 h-3.5" />
              )}
              <span>{savingGlobal ? '正在同步...' : '保存全局配置'}</span>
            </button>
          </div>
        ) : null}
      </div>

      {/* 主体：左侧 6 分栏 + 右侧内容 */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <aside className="settings-surface lg:col-span-3 lg:sticky lg:top-6 rounded-2xl border border-border-subtle bg-bg-panel p-2.5 space-y-2">
          <div className="flex lg:flex-col gap-1 overflow-x-auto">
            {SECTIONS.map((item) => {
              const Icon = item.icon;
              const active = section === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  data-active={active}
                  onClick={() => setSection(item.id)}
                  className={`studio-settings-tab px-3 py-2.5 rounded-xl flex items-center gap-2.5 text-left transition shrink-0 lg:w-full border ${
                    active
                      ? 'bg-accent-soft border-border-strong text-accent shadow-sm'
                      : 'border-transparent hover:bg-bg-hover text-text-secondary hover:text-text-primary'
                  }`}
                >
                  <span
                    className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 transition ${
                      active
                        ? 'bg-accent text-accent-fg shadow-sm'
                        : 'bg-bg-canvas border border-border-subtle text-text-secondary'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                  </span>
                  <div className="min-w-0">
                    <div
                      className={`text-xs font-semibold truncate ${
                        active ? 'text-accent' : 'text-text-primary'
                      }`}
                    >
                      {item.label}
                    </div>
                    <div className="text-[10px] text-text-muted truncate hidden lg:block mt-0.5">
                      {item.desc}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          <div className="hidden lg:flex items-center justify-between px-3 py-2 rounded-xl bg-bg-canvas border border-border-subtle text-[10px] text-text-muted">
            <span className="inline-flex items-center gap-1.5">
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  sysDirty ? 'bg-amber-400 animate-pulse' : 'bg-emerald-400'
                }`}
              />
              {sysDirty ? '全局配置待保存' : '全局配置已同步'}
            </span>
            <span className="font-mono">{canWrite ? '可写' : '只读'}</span>
          </div>
        </aside>

        <section className="lg:col-span-9 space-y-4">
          {/* 1. 品牌与白标 */}
          {section === 'brand' ? (
            <div className="settings-surface p-6 rounded-2xl border border-border-subtle bg-bg-panel space-y-5">
              <div className="flex items-center justify-between gap-3 border-b border-border-subtle pb-4">
                <div className="flex items-center gap-3 min-w-0">
                  <span className="w-8 h-8 rounded-xl bg-accent-soft border border-border-strong/50 flex items-center justify-center shrink-0">
                    <Palette className="w-4 h-4 text-accent" />
                  </span>
                  <div className="min-w-0">
                    <h2 className="text-sm font-semibold text-text-primary">品牌标识与白标定制</h2>
                    <p className="text-[11px] text-text-muted mt-0.5">
                      保存后同步至登录页、控制台导航、3D 工作台顶栏、独立预览角标及浏览器标签页标题
                    </p>
                  </div>
                </div>
                <span className="px-2.5 py-1 rounded-full bg-accent-soft border border-border-strong/40 text-accent text-[10px] font-mono shrink-0">
                  全员共享
                </span>
              </div>

              {/* 实时预览名片 */}
              <div className="studio-brand-showcase p-4 rounded-2xl bg-bg-canvas border border-border-subtle flex items-center justify-between gap-4">
                <div className="flex items-center gap-3.5 min-w-0">
                  {draftSys.brandLogoDataUrl ? (
                    <button
                      type="button"
                      onClick={() => setLogoPreviewOpen(true)}
                      title="点击查看大图预览"
                      className="group relative w-11 h-11 rounded-xl border border-border-strong overflow-hidden shrink-0 shadow-sm bg-bg-elevated cursor-pointer"
                    >
                      <img
                        src={draftSys.brandLogoDataUrl}
                        alt="logo"
                        className="w-full h-full object-cover"
                      />
                      <span className="absolute inset-0 bg-slate-950/45 opacity-0 group-hover:opacity-100 transition flex items-center justify-center text-white">
                        <Eye className="w-4 h-4" />
                      </span>
                    </button>
                  ) : (
                    <div className="w-11 h-11 rounded-xl bg-accent-soft border border-border-strong flex items-center justify-center text-accent font-mono font-bold text-sm shrink-0 shadow-sm">
                      {(draftSys.brandLogoText || '3D').slice(0, 4)}
                    </div>
                  )}
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-bold text-text-primary truncate">
                        {draftSys.brandName || '智孪 3D Studio'}
                      </span>
                      <span className="px-1.5 py-0.5 rounded-md bg-accent-soft text-accent text-[9px] font-medium shrink-0">
                        实时预览
                      </span>
                    </div>
                    <div className="text-[11px] text-text-secondary/85 truncate mt-0.5">
                      {draftSys.brandSubtitle || '工业数字孪生低代码平台'}
                    </div>
                  </div>
                </div>
                <div className="hidden sm:block text-right min-w-0 max-w-[260px]">
                  <div className="text-[10px] text-text-muted">页脚版权预览</div>
                  <div className="text-[11px] font-mono text-text-secondary truncate mt-0.5">
                    {draftSys.copyrightText}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <label className="space-y-1.5">
                  <span className="text-[11px] text-text-secondary font-medium block">平台主标题名称</span>
                  <input
                    disabled={!canWrite}
                    value={draftSys.brandName}
                    onChange={(e) => setDraftSys({ ...draftSys, brandName: e.target.value })}
                    className="w-full h-9 px-3 rounded-xl bg-bg-canvas border border-border-subtle text-text-primary focus:outline-none focus:border-border-strong transition"
                  />
                </label>
                <label className="space-y-1.5">
                  <span className="text-[11px] text-text-secondary font-medium block">平台副标题说明</span>
                  <input
                    disabled={!canWrite}
                    value={draftSys.brandSubtitle}
                    onChange={(e) => setDraftSys({ ...draftSys, brandSubtitle: e.target.value })}
                    className="w-full h-9 px-3 rounded-xl bg-bg-canvas border border-border-subtle text-text-primary focus:outline-none focus:border-border-strong transition"
                  />
                </label>
                <label className="space-y-1.5">
                  <span className="text-[11px] text-text-secondary font-medium block">
                    文字徽标（无图片 Logo 时显示，限 4 字）
                  </span>
                  <input
                    disabled={!canWrite}
                    maxLength={4}
                    value={draftSys.brandLogoText}
                    onChange={(e) => setDraftSys({ ...draftSys, brandLogoText: e.target.value })}
                    className="w-full h-9 px-3 rounded-xl bg-bg-canvas border border-border-subtle font-mono text-text-primary focus:outline-none focus:border-border-strong transition"
                  />
                </label>
                <div className="space-y-1.5">
                  <span className="text-[11px] text-text-secondary font-medium block">
                    自定义图片 Logo（PNG / JPG / SVG / WebP ≤ 200KB）
                  </span>
                  <div className="flex flex-wrap items-center gap-2">
                    {draftSys.brandLogoDataUrl ? (
                      <button
                        type="button"
                        onClick={() => setLogoPreviewOpen(true)}
                        title="点击放大预览已上传 Logo"
                        className="group relative w-9 h-9 rounded-xl border border-border-strong bg-bg-canvas overflow-hidden shrink-0 shadow-sm cursor-pointer"
                      >
                        <img
                          src={draftSys.brandLogoDataUrl}
                          alt="已上传 Logo 预览"
                          className="w-full h-full object-contain p-0.5"
                        />
                        <span className="absolute inset-0 bg-slate-950/45 opacity-0 group-hover:opacity-100 transition flex items-center justify-center text-white">
                          <Eye className="w-3.5 h-3.5" />
                        </span>
                      </button>
                    ) : (
                      <div
                        title="暂未上传图片 Logo"
                        className="w-9 h-9 rounded-xl border border-dashed border-border-subtle bg-bg-canvas flex items-center justify-center text-text-muted shrink-0"
                      >
                        <ImageIcon className="w-4 h-4" />
                      </div>
                    )}
                    <button
                      type="button"
                      disabled={!canWrite}
                      onClick={() => logoInputRef.current?.click()}
                      className="h-9 px-3.5 rounded-xl border border-border-subtle bg-bg-canvas hover:bg-bg-hover text-text-primary flex items-center gap-1.5 font-medium transition"
                    >
                      <Upload className="w-3.5 h-3.5 text-accent" />
                      {draftSys.brandLogoDataUrl ? '更换图片' : '上传 Logo 图片'}
                    </button>
                    {draftSys.brandLogoDataUrl ? (
                      <>
                        <button
                          type="button"
                          onClick={() => setLogoPreviewOpen(true)}
                          className="h-9 px-3 rounded-xl border border-border-subtle bg-bg-canvas hover:bg-bg-hover text-text-secondary hover:text-text-primary flex items-center gap-1.5 transition"
                        >
                          <Eye className="w-3.5 h-3.5 text-accent" /> 预览
                        </button>
                        <button
                          type="button"
                          disabled={!canWrite}
                          onClick={() => setDraftSys({ ...draftSys, brandLogoDataUrl: '' })}
                          className="h-9 px-3 rounded-xl border border-border-subtle text-red-400 hover:bg-red-500/10 flex items-center gap-1 transition"
                        >
                          <Trash2 className="w-3.5 h-3.5" /> 清除
                        </button>
                      </>
                    ) : null}
                    <input
                      ref={logoInputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/svg+xml,image/webp"
                      className="hidden"
                      onChange={(e) => void handleUploadLogo(e)}
                    />
                  </div>
                </div>
              </div>

              <label className="block space-y-1.5">
                <span className="text-[11px] text-text-secondary font-medium block">登录页与加载页版权页脚文案</span>
                <input
                  disabled={!canWrite}
                  value={draftSys.copyrightText}
                  onChange={(e) => setDraftSys({ ...draftSys, copyrightText: e.target.value })}
                  className="w-full h-9 px-3 rounded-xl bg-bg-canvas border border-border-subtle text-text-primary focus:outline-none focus:border-border-strong transition"
                />
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-4 border-t border-border-subtle items-end">
                <div className="space-y-1.5">
                  <span className="text-[11px] text-text-secondary font-medium block">新用户默认外观主题</span>
                  <GlassSelect
                    size="lg"
                    disabled={!canWrite}
                    value={draftSys.defaultThemeId}
                    onChange={(val) => setDraftSys({ ...draftSys, defaultThemeId: val })}
                    options={allThemes.map((t) => ({
                      value: t.id,
                      label: t.name,
                      hint: t.mode === 'light' ? '浅色视觉' : '深色视觉',
                    }))}
                  />
                </div>
                <div>
                  <button
                    type="button"
                    onClick={() => openThemeModal(null)}
                    className="h-9 px-4 rounded-xl bg-accent-soft border border-border-strong text-accent hover:bg-accent hover:text-accent-fg font-medium flex items-center gap-1.5 transition"
                  >
                    <Sparkles className="w-3.5 h-3.5" /> 打开平台主题定制器
                  </button>
                </div>
              </div>
            </div>
          ) : null}

          {/* 2. 3D 渲染与画质 */}
          {section === 'render' ? (
            <div className="settings-surface p-6 rounded-2xl border border-border-subtle bg-bg-panel space-y-5">
              <div className="flex items-center justify-between gap-3 border-b border-border-subtle pb-4">
                <div className="flex items-center gap-3 min-w-0">
                  <span className="w-8 h-8 rounded-xl bg-accent-soft border border-border-strong/50 flex items-center justify-center shrink-0">
                    <Cpu className="w-4 h-4 text-accent" />
                  </span>
                  <div className="min-w-0">
                    <h2 className="text-sm font-semibold text-text-primary">3D 渲染引擎与画质调节</h2>
                    <p className="text-[11px] text-text-muted mt-0.5">
                      针对本机显卡性能实时调节 WebGL 渲染管线参数，进入 3D 视口立即生效
                    </p>
                  </div>
                </div>
                <span className="px-2.5 py-1 rounded-full bg-bg-canvas border border-border-subtle text-text-muted text-[10px] font-mono shrink-0">
                  本机生效
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                {(['performance', 'balanced', 'ultra'] as const).map((presetId) => {
                  const item = RENDER_QUALITY_PRESETS[presetId];
                  const active = prefs.renderQuality === presetId;
                  return (
                    <button
                      key={presetId}
                      type="button"
                      onClick={() => {
                        applyRenderPreset(presetId);
                        toast.success(`已切换画质预设为「${item.label}」`);
                      }}
                      className={`p-4 rounded-2xl border text-left space-y-1.5 transition ${
                        active
                          ? 'bg-accent-soft border-border-strong shadow-sm'
                          : 'bg-bg-canvas/70 border-border-subtle hover:border-border-strong'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className={`text-xs font-semibold ${active ? 'text-accent' : 'text-text-primary'}`}>
                          {item.label}
                        </span>
                        {active ? (
                          <span className="px-1.5 py-0.5 rounded-full bg-accent text-accent-fg text-[9px] font-semibold">
                            当前
                          </span>
                        ) : (
                          <span className="w-2 h-2 rounded-full bg-border-subtle" />
                        )}
                      </div>
                      <p className="text-[11px] text-text-secondary/80 leading-relaxed">{item.desc}</p>
                    </button>
                  );
                })}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="p-3.5 rounded-xl border border-border-subtle bg-bg-canvas/70 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="font-medium text-text-primary">渲染分辨率上限（DPR）</span>
                    <span className="px-2 py-0.5 rounded-md bg-accent-soft font-mono text-[11px] font-semibold text-accent">
                      {prefs.maxDpr.toFixed(1)}x
                    </span>
                  </div>
                  <div className="studio-segmented grid grid-cols-3 gap-1 p-1 rounded-xl border border-border-subtle bg-bg-panel/70">
                    {([1, 1.5, 2] as const).map((dpr) => {
                      const active = prefs.maxDpr === dpr;
                      return (
                        <button
                          key={dpr}
                          type="button"
                          data-active={active}
                          onClick={() => updatePreferences({ maxDpr: dpr })}
                          className={`studio-segmented-item h-7 rounded-lg border font-mono transition ${
                            active
                              ? 'bg-accent text-accent-fg border-transparent font-semibold shadow-sm'
                              : 'border-transparent text-text-secondary hover:text-text-primary'
                          }`}
                        >
                          {dpr.toFixed(1)}x
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="p-3.5 rounded-xl border border-border-subtle bg-bg-canvas/70 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="font-medium text-text-primary">场景全局曝光度（ToneMapping）</span>
                    <span className="px-2 py-0.5 rounded-md bg-accent-soft font-mono text-[11px] font-semibold text-accent">
                      {prefs.exposure.toFixed(2)}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.7}
                    max={1.6}
                    step={0.02}
                    value={prefs.exposure}
                    onChange={(e) => updatePreferences({ exposure: Number(e.target.value) })}
                    className="w-full"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <SwitchRow
                  label="启用实时软阴影（PCFSoftShadow）"
                  desc="关闭可显著降低大型厂区模型 GPU 开销"
                  checked={prefs.shadowsEnabled}
                  onChange={(v) => updatePreferences({ shadowsEnabled: v })}
                />
                <SwitchRow
                  label="在 3D 视口左下角显示性能监控"
                  desc="实时采样帧率（FPS）与 Draw Calls 渲染批次"
                  checked={prefs.showPerfStats}
                  onChange={(v) => updatePreferences({ showPerfStats: v })}
                />
              </div>

              {/* 硬件探测卡 */}
              <div className="p-4 rounded-xl bg-bg-canvas border border-border-subtle space-y-2.5">
                <div className="text-[11px] font-semibold text-accent flex items-center gap-1.5">
                  <Cpu className="w-3.5 h-3.5" /> 本机 WebGL 图形硬件检测
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-[11px]">
                  <div className="p-2.5 rounded-lg bg-bg-panel/60 border border-border-subtle">
                    <span className="text-text-muted block">图形接口</span>
                    <span className="font-mono font-semibold text-text-primary mt-0.5 block">
                      {webglCap.api}
                    </span>
                  </div>
                  <div className="p-2.5 rounded-lg bg-bg-panel/60 border border-border-subtle">
                    <span className="text-text-muted block">最大纹理尺寸</span>
                    <span className="font-mono font-semibold text-text-primary mt-0.5 block">
                      {webglCap.maxTextureSize > 0 ? `${webglCap.maxTextureSize} px` : '-'}
                    </span>
                  </div>
                  <div className="p-2.5 rounded-lg bg-bg-panel/60 border border-border-subtle sm:col-span-2">
                    <span className="text-text-muted block">GPU 渲染器</span>
                    <span className="font-mono text-text-secondary break-words leading-relaxed block mt-0.5">
                      {webglCap.renderer}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          ) : null}

          {/* 3. 编辑器偏好 */}
          {section === 'editor' ? (
            <div className="settings-surface p-6 rounded-2xl border border-border-subtle bg-bg-panel space-y-5">
              <div className="flex items-center justify-between gap-3 border-b border-border-subtle pb-4">
                <div className="flex items-center gap-3 min-w-0">
                  <span className="w-8 h-8 rounded-xl bg-accent-soft border border-border-strong/50 flex items-center justify-center shrink-0">
                    <Sliders className="w-4 h-4 text-accent" />
                  </span>
                  <div className="min-w-0">
                    <h2 className="text-sm font-semibold text-text-primary">3D 搭建与大屏编排偏好</h2>
                    <p className="text-[11px] text-text-muted mt-0.5">
                      定制工作台默认吸附精度、定时云端自动保存策略与仿真采集刷新率
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    resetPreferences();
                    toast.success('已恢复默认工作台偏好');
                  }}
                  className="h-8 px-3 rounded-xl border border-border-subtle bg-bg-canvas text-text-secondary hover:text-text-primary hover:bg-bg-hover flex items-center gap-1.5 transition shrink-0"
                >
                  <RotateCcw className="w-3.5 h-3.5" /> 恢复默认
                </button>
              </div>

              <div className="space-y-4">
                <SwitchRow
                  label="开启云端定时自动保存"
                  desc="检测到未保存改动且已登录远程工程库时，后台静默同步保存"
                  checked={prefs.autoSaveEnabled}
                  onChange={(v) => updatePreferences({ autoSaveEnabled: v })}
                />

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <span className="text-[11px] text-text-secondary font-medium block">自动保存时间间隔</span>
                    <GlassSelect<string>
                      size="lg"
                      disabled={!prefs.autoSaveEnabled}
                      value={String(prefs.autoSaveIntervalSec)}
                      onChange={(v) =>
                        updatePreferences({ autoSaveIntervalSec: Number(v) as AutoSaveIntervalSec })
                      }
                      options={[
                        { value: '60', label: '每 1 分钟' },
                        { value: '180', label: '每 3 分钟（推荐）' },
                        { value: '300', label: '每 5 分钟' },
                      ]}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <span className="text-[11px] text-text-secondary font-medium block">默认网格吸附步长</span>
                    <GlassSelect<string>
                      size="lg"
                      value={String(prefs.defaultSnapStep)}
                      onChange={(v) =>
                        updatePreferences({ defaultSnapStep: Number(v) as SnapStepOption })
                      }
                      options={[
                        { value: '0.1', label: '0.10 m（精密定位）' },
                        { value: '0.25', label: '0.25 m（标准工艺）' },
                        { value: '0.5', label: '0.50 m（快速布置）' },
                        { value: '1', label: '1.00 m（大区格）' },
                      ]}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <span className="text-[11px] text-text-secondary font-medium block">撤销 / 重做历史栈上限</span>
                    <GlassSelect<string>
                      size="lg"
                      value={String(prefs.maxHistorySteps)}
                      onChange={(v) =>
                        updatePreferences({ maxHistorySteps: Number(v) as HistoryStepsOption })
                      }
                      options={[
                        { value: '20', label: '20 步（省内存）' },
                        { value: '50', label: '50 步（标准）' },
                        { value: '100', label: '100 步（重度建模）' },
                      ]}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <span className="text-[11px] text-text-secondary font-medium block">内置仿真遥测刷新周期</span>
                    <GlassSelect<string>
                      size="lg"
                      value={String(prefs.simIntervalMs)}
                      onChange={(v) =>
                        updatePreferences({ simIntervalMs: Number(v) as SimIntervalOption })
                      }
                      options={[
                        { value: '500', label: '500 ms（高频实时）' },
                        { value: '1000', label: '1000 ms（1 秒）' },
                        { value: '1500', label: '1500 ms（标准均衡）' },
                        { value: '3000', label: '3000 ms（低负载）' },
                      ]}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 pt-1">
                  <SwitchRow
                    label="进入工作台默认显示参考网格"
                    checked={prefs.defaultShowGrid}
                    onChange={(v) => {
                      updatePreferences({ defaultShowGrid: v });
                      useEditorStore.setState({ showGrid: v });
                    }}
                  />
                  <SwitchRow
                    label="进入工作台默认显示设备位号标牌"
                    checked={prefs.defaultShowLabels}
                    onChange={(v) => {
                      updatePreferences({ defaultShowLabels: v });
                      useEditorStore.setState({ showLabels: v });
                    }}
                  />
                </div>
              </div>
            </div>
          ) : null}

          {/* 4. 登录安全、统一认证与发布水印 */}
          {section === 'security' ? (
            <div className="space-y-4">
              <div className="settings-surface p-6 rounded-2xl border border-border-subtle bg-bg-panel space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border-subtle pb-4">
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="w-8 h-8 rounded-xl bg-accent-soft border border-border-strong/50 flex items-center justify-center shrink-0">
                      <ShieldCheck className="w-4 h-4 text-accent" />
                    </span>
                    <div className="min-w-0">
                      <h2 className="text-sm font-semibold text-text-primary">登录安全与统一认证</h2>
                      <p className="text-[11px] text-text-muted mt-0.5">
                        配置登录页人机滑块验证、演示快捷体验开关、认证模式及后端接口连通性
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void probeHealth()}
                    className="h-8 px-3.5 rounded-xl border border-border-strong bg-accent-soft text-accent hover:bg-accent hover:text-accent-fg flex items-center gap-1.5 font-medium transition shrink-0"
                  >
                    <Wifi className="w-3.5 h-3.5" />
                    {healthInfo.loading ? '探测中...' : '测试后端连通性'}
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <SwitchRow
                    label="登录页启用滑块拼图安全验证"
                    desc="开启后账号密码登录需先完成后端滑块拼图校验，防自动化暴力破解"
                    checked={draftSys.requireLoginCaptcha}
                    disabled={!canWrite}
                    onChange={(v) => setDraftSys({ ...draftSys, requireLoginCaptcha: v })}
                  />
                  <SwitchRow
                    label="登录页展示「演示角色快捷体验」"
                    desc="允许通过底部演示角色入口免密直登（独立接口，受后端开关保护）"
                    checked={draftSys.allowDemoQuickLogin}
                    disabled={!canWrite}
                    onChange={(v) => setDraftSys({ ...draftSys, allowDemoQuickLogin: v })}
                  />
                </div>

                <div className="pt-4 border-t border-border-subtle space-y-4">
                  <div className="space-y-1.5">
                    <span className="text-[11px] text-text-secondary font-medium block">统一认证模式</span>
                    <div className="studio-segmented inline-flex flex-wrap items-center gap-1 p-1 rounded-xl border border-border-subtle bg-bg-canvas">
                      <button
                        type="button"
                        disabled={!canWrite}
                        data-active={authSettings.authMode === 'local-mock'}
                        onClick={() => updateAuthSettings({ authMode: 'local-mock' })}
                        className={`studio-segmented-item h-8 px-3.5 rounded-lg border transition ${
                          authSettings.authMode === 'local-mock'
                            ? 'bg-accent text-accent-fg border-transparent font-semibold shadow-sm'
                            : 'border-transparent text-text-secondary hover:text-text-primary'
                        }`}
                      >
                        本地演示 RBAC 认证 (local-mock)
                      </button>
                      <button
                        type="button"
                        disabled={!canWrite}
                        data-active={authSettings.authMode === 'remote-api'}
                        onClick={() => updateAuthSettings({ authMode: 'remote-api' })}
                        className={`studio-segmented-item h-8 px-3.5 rounded-lg border transition ${
                          authSettings.authMode === 'remote-api'
                            ? 'bg-accent text-accent-fg border-transparent font-semibold shadow-sm'
                            : 'border-transparent text-text-secondary hover:text-text-primary'
                        }`}
                      >
                        远程后端 JWT 接口 (remote-api)
                      </button>
                    </div>
                  </div>

                  <label className="block space-y-1.5">
                    <span className="text-[11px] text-text-secondary font-medium block">远程认证网关 Base URL</span>
                    <input
                      disabled={!canWrite}
                      value={authSettings.apiBaseUrl}
                      onChange={(e) => updateAuthSettings({ apiBaseUrl: e.target.value })}
                      className="w-full h-9 px-3 rounded-xl bg-bg-canvas border border-border-subtle font-mono text-text-primary focus:outline-none focus:border-border-strong transition"
                    />
                  </label>

                  {healthInfo.ok && healthInfo.data ? (
                    <div className="px-3.5 py-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-[11px] flex items-center justify-between">
                      <span>后端服务在线（存储模式：{healthInfo.data.storageMode}）</span>
                      <span className="font-mono font-semibold">{healthInfo.latencyMs} ms</span>
                    </div>
                  ) : healthInfo.error ? (
                    <div className="px-3.5 py-2.5 rounded-xl bg-red-500/10 border border-red-500/30 text-red-400 text-[11px]">
                      后端探测异常：{healthInfo.error}
                    </div>
                  ) : null}
                </div>
              </div>

              <div className="settings-surface p-6 rounded-2xl border border-border-subtle bg-bg-panel space-y-5">
                <div className="flex items-center justify-between gap-3 border-b border-border-subtle pb-4">
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="w-8 h-8 rounded-xl bg-accent-soft border border-border-strong/50 flex items-center justify-center shrink-0">
                      <Shield className="w-4 h-4 text-accent" />
                    </span>
                    <div className="min-w-0">
                      <h2 className="text-sm font-semibold text-text-primary">大屏防泄露水印与预览安全</h2>
                      <p className="text-[11px] text-text-muted mt-0.5">
                        开启后将在全屏演示与独立发布链接（#/preview/:sceneId）叠加斜向动态水印
                      </p>
                    </div>
                  </div>
                  <span className="px-2.5 py-1 rounded-full bg-accent-soft border border-border-strong/40 text-accent text-[10px] font-mono shrink-0">
                    全员共享
                  </span>
                </div>

                <SwitchRow
                  label="启用全屏演示与独立预览水印"
                  desc="支持变量 {brand}（平台名）、{user}（访问者）、{date}（当前日期）"
                  checked={draftSys.watermarkEnabled}
                  disabled={!canWrite}
                  onChange={(v) => setDraftSys({ ...draftSys, watermarkEnabled: v })}
                />

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
                  <label className="space-y-1.5">
                    <span className="text-[11px] text-text-secondary font-medium block">水印模板文本</span>
                    <input
                      disabled={!canWrite || !draftSys.watermarkEnabled}
                      value={draftSys.watermarkText}
                      onChange={(e) => setDraftSys({ ...draftSys, watermarkText: e.target.value })}
                      className="w-full h-9 px-3 rounded-xl bg-bg-canvas border border-border-subtle font-mono text-text-primary focus:outline-none focus:border-border-strong disabled:opacity-50 transition"
                    />
                  </label>
                  <div className="p-3 rounded-xl bg-bg-canvas border border-border-subtle space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] text-text-secondary font-medium">水印不透明度</span>
                      <span className="px-2 py-0.5 rounded-md bg-accent-soft font-mono text-[11px] font-semibold text-accent">
                        {Math.round((draftSys.watermarkOpacity || 0.1) * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      disabled={!canWrite || !draftSys.watermarkEnabled}
                      min={0.04}
                      max={0.28}
                      step={0.01}
                      value={draftSys.watermarkOpacity}
                      onChange={(e) =>
                        setDraftSys({ ...draftSys, watermarkOpacity: Number(e.target.value) })
                      }
                      className="w-full"
                    />
                  </div>
                </div>

                {/* 水印实时预览画框 */}
                <div
                  className="relative h-32 rounded-2xl border border-border-subtle bg-bg-canvas overflow-hidden flex items-center justify-center"
                  style={{
                    backgroundImage:
                      'radial-gradient(circle at 1px 1px, rgba(148, 163, 184, 0.18) 1px, transparent 0)',
                    backgroundSize: '16px 16px',
                  }}
                >
                  <WatermarkOverlay
                    forceShow={draftSys.watermarkEnabled}
                    overrideText={draftSys.watermarkText}
                    overrideOpacity={draftSys.watermarkOpacity}
                  />
                  <span className="relative z-10 px-3.5 py-1.5 rounded-full bg-bg-panel/90 border border-border-subtle text-[11px] font-medium text-text-secondary shadow-sm backdrop-blur-md">
                    {draftSys.watermarkEnabled ? '大屏水印实时预览画框' : '水印当前处于关闭状态'}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 pt-1">
                  <SwitchRow
                    label="发布大屏默认开启 shareToken 防盗链"
                    checked={draftSys.requirePublishTokenByDefault}
                    disabled={!canWrite}
                    onChange={(v) =>
                      setDraftSys({ ...draftSys, requirePublishTokenByDefault: v })
                    }
                  />
                  <SwitchRow
                    label="独立预览右下角显示品牌角标"
                    checked={draftSys.showPreviewBrandBadge}
                    disabled={!canWrite}
                    onChange={(v) => setDraftSys({ ...draftSys, showPreviewBrandBadge: v })}
                  />
                  <div className="sm:col-span-2">
                    <SwitchRow
                      label="独立预览默认锁定 3D 自由视角"
                      desc="防止外部只读大屏访客误触拖拽打乱视角"
                      checked={draftSys.previewOrbitLocked}
                      disabled={!canWrite}
                      onChange={(v) => setDraftSys({ ...draftSys, previewOrbitLocked: v })}
                    />
                  </div>
                </div>
              </div>
            </div>
          ) : null}

          {/* 5. 存储与配置备份 */}
          {section === 'storage' ? (
            <div className="space-y-4">
              <div className="settings-surface p-6 rounded-2xl border border-border-subtle bg-bg-panel space-y-5">
                <div className="flex items-center justify-between gap-3 border-b border-border-subtle pb-4">
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="w-8 h-8 rounded-xl bg-accent-soft border border-border-strong/50 flex items-center justify-center shrink-0">
                      <HardDrive className="w-4 h-4 text-accent" />
                    </span>
                    <div className="min-w-0">
                      <h2 className="text-sm font-semibold text-text-primary">本机存储缓存与配置备份</h2>
                      <p className="text-[11px] text-text-muted mt-0.5">
                        查看浏览器本地缓存占用，一键清理临时草稿或导出/恢复平台全套配置与自定义主题
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={refreshStorageStats}
                    className="h-8 px-3 rounded-xl border border-border-subtle bg-bg-canvas text-text-secondary hover:text-text-primary flex items-center gap-1.5 transition shrink-0"
                  >
                    <RefreshCw className="w-3.5 h-3.5" /> 刷新
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                  <div className="p-4 rounded-xl bg-bg-canvas border border-border-subtle space-y-1.5">
                    <span className="text-text-muted text-[11px] block">localStorage 占用</span>
                    <div className="text-base font-mono font-bold text-text-primary">
                      {formatBytes(storageStats.totalBytes)}
                    </div>
                    <div className="text-[10px] text-text-secondary/75">
                      含 {storageStats.studioKeys} 项平台配置键
                    </div>
                  </div>
                  <div className="p-4 rounded-xl bg-bg-canvas border border-border-subtle space-y-1.5">
                    <span className="text-text-muted text-[11px] block">IndexedDB 与站内配额</span>
                    <div className="text-sm font-mono font-bold text-text-primary break-words pt-0.5">
                      {idbUsage}
                    </div>
                    <div className="text-[10px] text-text-secondary/75">用于活跃草稿与大体积资产缓存</div>
                  </div>
                  <div className="p-4 rounded-xl bg-bg-canvas border border-border-subtle space-y-1.5">
                    <span className="text-text-muted text-[11px] block">本地自定义主题</span>
                    <div className="text-base font-mono font-bold text-accent">
                      {customThemes.length} 套
                    </div>
                    <div className="text-[10px] text-text-secondary/75">导出配置时将一并打包备份</div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2.5 pt-2">
                  <button
                    type="button"
                    onClick={handleExportBundle}
                    className="h-9 px-4 rounded-xl bg-accent text-accent-fg font-semibold flex items-center gap-1.5 shadow-sm hover:brightness-110 transition"
                  >
                    <Download className="w-3.5 h-3.5" /> 导出平台配置 JSON
                  </button>
                  <button
                    type="button"
                    onClick={() => configImportRef.current?.click()}
                    className="h-9 px-4 rounded-xl border border-border-strong bg-accent-soft text-accent hover:bg-accent hover:text-accent-fg font-medium flex items-center gap-1.5 transition"
                  >
                    <Upload className="w-3.5 h-3.5" /> 导入配置 JSON 恢复
                  </button>
                  <input
                    ref={configImportRef}
                    type="file"
                    accept=".json"
                    className="hidden"
                    onChange={(e) => void handleImportBundle(e)}
                  />
                  <button
                    type="button"
                    onClick={() => void handleClearLocalDraftCache()}
                    className="h-9 px-3.5 rounded-xl border border-border-subtle bg-bg-canvas text-text-secondary hover:text-amber-400 hover:border-amber-400/50 flex items-center gap-1.5 ml-auto transition"
                  >
                    <Trash2 className="w-3.5 h-3.5" /> 清理本机草稿缓存
                  </button>
                </div>
              </div>

              {canWrite ? (
                <div className="settings-surface p-6 rounded-2xl border border-red-500/30 bg-red-500/5 space-y-3.5">
                  <div className="text-xs font-semibold text-red-400">高危重置操作</div>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => {
                        void confirmDialog({
                          title: '重置平台全局系统设置',
                          message: '确定将品牌名称、Logo、大屏水印及发布安全策略恢复为默认值吗？',
                          confirmText: '确认重置',
                          danger: true,
                        }).then((ok) => {
                          if (!ok) return;
                          void resetSystemSettingsOnly().then(() => {
                            setDraftSys(defaultSystemConfig());
                            toast.success('已重置平台全局系统设置');
                          });
                        });
                      }}
                      className="h-9 px-3.5 rounded-xl border border-red-500/40 text-red-400 hover:bg-red-500/15 flex items-center gap-1.5 font-medium transition"
                    >
                      <RotateCcw className="w-3.5 h-3.5" /> 重置系统设置
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        void confirmDialog({
                          title: '恢复出厂默认用户与角色',
                          message: '确定将平台所有用户账号与 RBAC 角色矩阵重置为出厂默认配置吗？自定义改动将被清除。',
                          confirmText: '确认恢复',
                          danger: true,
                        }).then((ok) => {
                          if (!ok) return;
                          resetRbacDefaults();
                          toast.success('已恢复出厂默认用户与角色配置');
                        });
                      }}
                      className="h-9 px-3.5 rounded-xl border border-red-500/40 text-red-400 hover:bg-red-500/15 flex items-center gap-1.5 font-medium transition"
                    >
                      <RotateCcw className="w-3.5 h-3.5" /> 恢复出厂默认用户与角色
                    </button>
                  </div>
                </div>
              ) : null}
            </div>
          ) : null}

          {/* 6. 系统状态与关于 */}
          {section === 'about' ? (
            <div className="settings-surface p-6 rounded-2xl border border-border-subtle bg-bg-panel space-y-5">
              <div className="flex items-center justify-between gap-3 border-b border-border-subtle pb-4">
                <div className="flex items-center gap-3 min-w-0">
                  <BrandLogoMark size="md" />
                  <div className="min-w-0">
                    <h2 className="text-sm font-bold text-text-primary truncate">{systemConfig.brandName}</h2>
                    <p className="text-[11px] text-text-muted truncate">
                      {PLATFORM_BRAND.version} · {systemConfig.brandSubtitle}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void probeHealth()}
                  className="h-8 px-3.5 rounded-xl border border-border-subtle bg-bg-canvas hover:bg-bg-hover text-text-primary flex items-center gap-1.5 transition shrink-0"
                >
                  <RefreshCw className={`w-3.5 h-3.5 text-accent ${healthInfo.loading ? 'animate-spin' : ''}`} />
                  刷新状态
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                <div className="p-3.5 rounded-xl bg-bg-canvas border border-border-subtle space-y-1.5">
                  <span className="text-text-muted text-[11px] flex items-center gap-1.5">
                    <Server className="w-3.5 h-3.5 text-accent" /> 后端服务状态
                  </span>
                  <div className={`text-sm font-bold ${healthInfo.ok ? 'text-emerald-400' : 'text-amber-400'}`}>
                    {healthInfo.loading ? '检测中...' : healthInfo.ok ? '在线运行中' : '未连接'}
                  </div>
                  <div className="text-[10px] font-mono text-text-secondary/80">
                    {healthInfo.latencyMs ? `延迟 ${healthInfo.latencyMs} ms` : healthInfo.error ?? '-'}
                  </div>
                </div>

                <div className="p-3.5 rounded-xl bg-bg-canvas border border-border-subtle space-y-1.5">
                  <span className="text-text-muted text-[11px] flex items-center gap-1.5">
                    <Database className="w-3.5 h-3.5 text-accent" /> 存储引擎模式
                  </span>
                  <div className="text-sm font-mono font-bold text-text-primary">
                    {healthInfo.data?.storageMode === 'postgres'
                      ? 'PostgreSQL'
                      : healthInfo.data?.storageMode ?? '本地模式'}
                  </div>
                  <div className="text-[10px] text-text-secondary/80">Drizzle ORM 持久化</div>
                </div>

                <div className="p-3.5 rounded-xl bg-bg-canvas border border-border-subtle space-y-1.5">
                  <span className="text-text-muted text-[11px] flex items-center gap-1.5">
                    <Activity className="w-3.5 h-3.5 text-accent" /> 遥测采集通道
                  </span>
                  <div className="text-sm font-bold text-text-primary">
                    {healthInfo.data?.telemetry?.mqttConnected
                      ? 'MQTT 已连接'
                      : healthInfo.data?.telemetry?.simMode
                        ? '内置仿真推流'
                        : '待机中'}
                  </div>
                  <div className="text-[10px] font-mono text-text-secondary/80">
                    缓冲记录 {healthInfo.data?.telemetry?.bufferedRows ?? 0} 条
                  </div>
                </div>

                <div className="p-3.5 rounded-xl bg-bg-canvas border border-border-subtle space-y-1.5">
                  <span className="text-text-muted text-[11px] flex items-center gap-1.5">
                    <Cpu className="w-3.5 h-3.5 text-accent" /> 图形渲染能力
                  </span>
                  <div className="text-sm font-mono font-bold text-text-primary">{webglCap.api}</div>
                  <div className="text-[10px] font-mono text-text-secondary/80">
                    当前 DPR {prefs.maxDpr.toFixed(1)}x
                  </div>
                </div>
              </div>

              <div className="p-4 rounded-xl bg-bg-canvas border border-border-subtle flex flex-wrap items-center justify-between gap-3">
                <div className="text-[11px] text-text-secondary">
                  3D 工作台支持快捷键操作（`Q/W/E/R/P`、`F`、`Ctrl+S`、`Ctrl+Z/Y`、`?`）
                </div>
                <button
                  type="button"
                  onClick={() => setShortcutsModalOpen(true)}
                  className="h-9 px-3.5 rounded-xl bg-accent-soft border border-border-strong text-accent hover:bg-accent hover:text-accent-fg font-medium flex items-center gap-1.5 transition"
                >
                  <Keyboard className="w-3.5 h-3.5" /> 查看全部快捷键
                </button>
              </div>
            </div>
          ) : null}
        </section>
      </div>

      {logoPreviewOpen && draftSys.brandLogoDataUrl && typeof document !== 'undefined'
        ? createPortal(
            <div
              onClick={() => setLogoPreviewOpen(false)}
              className="fixed inset-0 z-[130] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4"
            >
              <div
                onClick={(e) => e.stopPropagation()}
                className="w-full max-w-md rounded-2xl studio-glass border border-border-strong bg-bg-elevated shadow-2xl overflow-hidden text-xs"
              >
                <div className="px-4 py-3 border-b border-border-subtle flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2 min-w-0">
                    <Eye className="w-4 h-4 text-accent shrink-0" />
                    <span className="text-sm font-semibold text-text-primary truncate">
                      品牌 Logo 图片预览
                    </span>
                    {logoSizeLabel ? (
                      <span className="px-2 py-0.5 rounded-full bg-accent-soft text-accent font-mono text-[10px]">
                        约 {logoSizeLabel}
                      </span>
                    ) : null}
                  </div>
                  <button
                    type="button"
                    onClick={() => setLogoPreviewOpen(false)}
                    className="p-1.5 rounded-lg text-text-muted hover:text-text-primary hover:bg-bg-hover transition"
                    title="关闭预览 (Esc)"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] text-text-muted">预览底色对比</span>
                    <div className="studio-segmented inline-flex items-center gap-1 p-0.5 rounded-lg border border-border-subtle bg-bg-canvas">
                      {(
                        [
                          { id: 'checker', label: '透明棋盘' },
                          { id: 'light', label: '浅色底' },
                          { id: 'dark', label: '深色底' },
                        ] as const
                      ).map((bg) => (
                        <button
                          key={bg.id}
                          type="button"
                          data-active={logoPreviewBg === bg.id}
                          onClick={() => setLogoPreviewBg(bg.id)}
                          className={`studio-segmented-item px-2.5 py-1 rounded-md text-[11px] border transition ${
                            logoPreviewBg === bg.id
                              ? 'bg-accent text-accent-fg border-transparent font-semibold'
                              : 'border-transparent text-text-secondary hover:text-text-primary'
                          }`}
                        >
                          {bg.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div
                    className={`h-56 rounded-xl border border-border-subtle flex items-center justify-center p-6 overflow-hidden ${
                      logoPreviewBg === 'light'
                        ? 'bg-white'
                        : logoPreviewBg === 'dark'
                          ? 'bg-slate-900'
                          : 'bg-slate-100'
                    }`}
                    style={
                      logoPreviewBg === 'checker'
                        ? {
                            backgroundImage:
                              'linear-gradient(45deg, rgba(148,163,184,0.18) 25%, transparent 25%), linear-gradient(-45deg, rgba(148,163,184,0.18) 25%, transparent 25%), linear-gradient(45deg, transparent 75%, rgba(148,163,184,0.18) 75%), linear-gradient(-45deg, transparent 75%, rgba(148,163,184,0.18) 75%)',
                            backgroundSize: '16px 16px',
                            backgroundPosition: '0 0, 0 8px, 8px -8px, -8px 0',
                          }
                        : undefined
                    }
                  >
                    <img
                      src={draftSys.brandLogoDataUrl}
                      alt="品牌 Logo 大图预览"
                      className="max-h-full max-w-full object-contain drop-shadow-sm"
                    />
                  </div>
                </div>

                <div className="px-4 py-3 border-t border-border-subtle flex items-center justify-between gap-2">
                  {canWrite ? (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setLogoPreviewOpen(false);
                          logoInputRef.current?.click();
                        }}
                        className="h-8 px-3 rounded-lg border border-border-subtle bg-bg-canvas hover:bg-bg-hover text-text-primary flex items-center gap-1.5 transition"
                      >
                        <Upload className="w-3.5 h-3.5 text-accent" /> 更换图片
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setDraftSys((prev) => ({ ...prev, brandLogoDataUrl: '' }));
                          setLogoPreviewOpen(false);
                        }}
                        className="h-8 px-3 rounded-lg border border-red-500/35 text-red-400 hover:bg-red-500/10 flex items-center gap-1 transition"
                      >
                        <Trash2 className="w-3.5 h-3.5" /> 清除
                      </button>
                    </div>
                  ) : (
                    <span className="text-[11px] text-text-muted">当前为只读模式</span>
                  )}
                  <button
                    type="button"
                    onClick={() => setLogoPreviewOpen(false)}
                    className="h-8 px-4 rounded-lg bg-accent text-accent-fg font-semibold hover:brightness-110 transition"
                  >
                    关闭
                  </button>
                </div>
              </div>
            </div>,
            document.body,
          )
        : null}
    </div>
  );
};

export default ConsoleSettingsPage;
