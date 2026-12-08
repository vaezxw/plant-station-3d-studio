import { useEffect, useRef, useState, type ChangeEvent, type FC } from 'react';
import {
  ArrowRight,
  Box,
  Check,
  Copy,
  Cpu,
  ExternalLink,
  FolderKanban,
  Globe,
  Layers,
  LayoutDashboard,
  Plus,
  Rocket,
  Sparkles,
  Upload,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { STUDIO_CATALOG } from '../../domain/catalog';
import { PROJECT_PRESETS } from '../../domain/presets';
import { buildPreviewUrls } from '../../domain/runtimeUrl';
import {
  createDefaultGroundConfig,
  createWidgetsForTemplate,
  normalizeWidgetsTo24Cols,
  type ProjectSchema,
} from '../../domain/schema';
import { useAuthStore } from '../../store/useAuthStore';
import { useCardTemplateStore } from '../../store/useCardTemplateStore';
import { getEffectiveTheme, useEditorStore } from '../../store/useEditorStore';
import { toast } from '../../store/useFeedbackStore';
import { useProjectStore } from '../../store/useProjectStore';
import { usePublishStore } from '../../store/usePublishStore';
import { useRbacStore } from '../../store/useRbacStore';
import { renderProjectCompositeThumbnail } from '../../engine/CompositeThumbnail';
import { AuthGuard, useHasPerm } from '../components/AuthGuard';

const ConsoleHomePage: FC = () => {
  const navigate = useNavigate();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const session = useAuthStore((s) => s.session);
  const canEdit = useHasPerm('project:edit');
  const canCreate = useHasPerm('project:create');

  const activeProject = useProjectStore((s) => s.project);
  const hydrated = useProjectStore((s) => s.hydrated);
  const savedProjects = useProjectStore((s) => s.savedProjects);
  const loadPreset = useProjectStore((s) => s.loadPreset);
  const loadFromLibrary = useProjectStore((s) => s.loadFromLibrary);
  const importProject = useProjectStore((s) => s.importProject);
  const updateProjectMeta = useProjectStore((s) => s.updateProjectMeta);

  const setMode = useEditorStore((s) => s.setMode);
  const setSelectedNodeId = useEditorStore((s) => s.setSelectedNodeId);
  const triggerCameraView = useEditorStore((s) => s.triggerCameraView);

  const builtinCardTemplates = useCardTemplateStore((s) => s.builtinTemplates);
  const customCardTemplates = useCardTemplateStore((s) => s.customTemplates);
  const hydrateTemplates = useCardTemplateStore((s) => s.hydrateTemplates);
  const publishedList = usePublishStore((s) => s.publishedList);
  const systemConfig = useRbacStore((s) => s.systemConfig);

  useEffect(() => {
    if (!useCardTemplateStore.getState().hydrated) {
      void hydrateTemplates();
    }
  }, [hydrateTemplates]);

  const openEditor = (targetMode: 'studio' | 'dashboard' | 'present', projId?: string) => {
    setSelectedNodeId(null);
    setMode(targetMode);
    navigate(projId ? `/editor/${encodeURIComponent(projId)}` : '/editor');
    window.setTimeout(() => triggerCameraView('iso'), 80);
  };

  const handleCreateBlankStation = () => {
    const id = `proj-${Date.now()}`;
    const activeTheme = getEffectiveTheme();
    const blank: ProjectSchema = {
      version: 2,
      id,
      name: `新建厂站工程 ${savedProjects.length + 1}`,
      industry: 'custom',
      description: '从空白厂区创建自定义 3D 工艺流程与大屏',
      themeId: activeTheme.id,
      customTheme: activeTheme.isCustom ? activeTheme : undefined,
      dashboardTemplate: 'immersive',
      ground: createDefaultGroundConfig(),
      nodes: [],
      pipes: [],
      bookmarks: [],
      updatedAt: Date.now(),
    };
    importProject(blank);
    openEditor('studio', id);
  };

  const handleImportJson = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text()) as ProjectSchema;
      importProject(parsed);
      toast.success(`已导入工程「${parsed.name || '未命名工程'}」`, '导入成功');
      openEditor('studio', parsed.id);
    } catch {
      toast.error('JSON 工程文件格式无效，请检查文件内容', '导入失败');
    }
  };

  const handleOpenPreset = (presetId: string, targetMode: 'studio' | 'dashboard' | 'present') => {
    loadPreset(presetId);
    openEditor(targetMode);
  };

  const handleOpenSaved = (projId: string, targetMode: 'studio' | 'dashboard') => {
    void loadFromLibrary(projId).then(() => {
      openEditor(targetMode, projId);
    });
  };

  const copyPreviewUrl = async (sceneId: string, token: string, requireToken: boolean) => {
    const urls = buildPreviewUrls({ sceneId, token, requireToken });
    try {
      await navigator.clipboard?.writeText(urls.standaloneUrl);
      setCopiedId(sceneId);
      toast.success('3D 大屏预览链接已复制到剪贴板');
      window.setTimeout(() => setCopiedId(null), 1800);
    } catch {
      toast.error('复制失败，请手动打开或复制链接');
    }
  };

  const resolveThumb = (sceneId?: string, thumb?: string) =>
    thumb ?? (sceneId ? publishedList.find((p) => p.sceneId === sceneId)?.thumbnailDataUrl : undefined);

  const activeThumb = resolveThumb(activeProject.publishedSceneId, activeProject.thumbnailDataUrl);

  useEffect(() => {
    if (!hydrated || activeThumb) return;
    if (!activeProject.nodes.some((n) => n.visible)) return;
    let cancelled = false;
    void renderProjectCompositeThumbnail(activeProject).then((shot) => {
      if (cancelled || !shot) return;
      const latest = useProjectStore.getState().project;
      if (latest.id === activeProject.id && !latest.thumbnailDataUrl) {
        updateProjectMeta({ thumbnailDataUrl: shot });
      }
    });
    return () => {
      cancelled = true;
    };
  }, [hydrated, activeProject, activeThumb, updateProjectMeta]);

  const hasUnsavedActiveDraft = !savedProjects.some((p) => p.id === activeProject.id);
  const totalProjectCount = savedProjects.length + (hasUnsavedActiveDraft ? 1 : 0);

  const recentCards = [
    ...(hasUnsavedActiveDraft
      ? [
          {
            id: activeProject.id,
            name: activeProject.name,
            industry: activeProject.industry,
            nodeCount: activeProject.nodes.length,
            widgetCount: normalizeWidgetsTo24Cols(
              activeProject.dashboardWidgets ??
                createWidgetsForTemplate(activeProject.dashboardTemplate),
            ).filter((w) => w.visible).length,
            stationCode: activeProject.stationCode,
            publishedSceneId: activeProject.publishedSceneId,
            thumbnailDataUrl: activeThumb,
            updatedAt: activeProject.updatedAt,
            isActiveDraft: true,
          },
        ]
      : []),
    ...savedProjects.map((s) => ({
      ...s,
      thumbnailDataUrl: resolveThumb(s.publishedSceneId, s.thumbnailDataUrl),
      isActiveDraft: s.id === activeProject.id,
    })),
  ].slice(0, 4);

  const totalAssets = STUDIO_CATALOG.length + builtinCardTemplates.length + customCardTemplates.length;

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      {/* Hero 平台欢迎与快捷动作横幅 */}
      <section className="relative rounded-2xl border border-border-strong bg-bg-panel p-6 overflow-hidden shadow-lg">
        <div
          className="pointer-events-none absolute inset-0 opacity-35"
          style={{
            backgroundImage:
              'linear-gradient(to right, var(--border-subtle) 1px, transparent 1px), linear-gradient(to bottom, var(--border-subtle) 1px, transparent 1px)',
            backgroundSize: '32px 32px',
          }}
        />
        <div
          className="pointer-events-none absolute -top-24 -right-24 w-72 h-72 rounded-full blur-3xl opacity-25"
          style={{ background: 'var(--accent)' }}
        />
        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-5">
          <div className="space-y-2 max-w-2xl">
            <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-accent-soft border border-border-strong text-[11px] text-accent font-mono">
              <Sparkles className="w-3.5 h-3.5" />
              <span>欢迎回来，{session?.user.displayName}（{session?.user.roleName}）</span>
            </div>
            <h1 className="text-xl sm:text-2xl font-bold text-text-primary tracking-tight">
              {systemConfig.brandName} · 厂站工艺数字孪生工作空间
            </h1>
            <p className="text-xs sm:text-sm text-text-secondary leading-relaxed">
              集三维工艺建模、管网流向仿真与 24 列组态编排于一体，一键发布高精度 3D 数字孪生在线大屏。
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <AuthGuard perm="project:create">
              <button
                type="button"
                onClick={handleCreateBlankStation}
                className="h-10 px-4 rounded-xl bg-accent hover:brightness-110 text-accent-fg text-xs font-semibold flex items-center gap-1.5 shadow-md transition"
              >
                <Plus className="w-4 h-4" /> 新建空白厂站
              </button>
            </AuthGuard>

            <button
              type="button"
              onClick={() => navigate('/console/templates')}
              className="h-10 px-4 rounded-xl border border-border-strong bg-bg-canvas hover:bg-bg-hover text-text-primary text-xs font-medium flex items-center gap-1.5 transition"
            >
              <Layers className="w-4 h-4 text-accent" /> 从行业模板创建
            </button>

            <AuthGuard perm="project:create">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="h-10 px-3.5 rounded-xl border border-border-subtle bg-bg-canvas hover:bg-bg-hover text-text-secondary hover:text-text-primary text-xs flex items-center gap-1.5 transition"
              >
                <Upload className="w-4 h-4" /> 导入 JSON
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept=".json"
                className="hidden"
                onChange={(e) => void handleImportJson(e)}
              />
            </AuthGuard>
          </div>
        </div>
      </section>

      {/* 4 格核心统计 KPI */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <button
          type="button"
          onClick={() => canCreate && navigate('/console/projects')}
          className="text-left rounded-2xl border border-border-subtle bg-bg-panel hover:border-border-strong p-4 transition space-y-2"
        >
          <div className="flex items-center justify-between text-xs text-text-muted">
            <span>厂站数字孪生工程</span>
            <FolderKanban className="w-4 h-4 text-accent" />
          </div>
          <div className="text-2xl font-mono font-bold text-text-primary">
            {totalProjectCount}
            <span className="text-xs font-normal text-text-muted ml-1.5">个项目</span>
          </div>
          <div className="text-[11px] text-text-muted">
            {hasUnsavedActiveDraft ? '含当前活动草稿 · 点击管理全部工程' : '全部已存入工程库 · 点击管理全部工程'}
          </div>
        </button>

        <button
          type="button"
          onClick={() => navigate('/console/releases')}
          className="text-left rounded-2xl border border-border-subtle bg-bg-panel hover:border-border-strong p-4 transition space-y-2"
        >
          <div className="flex items-center justify-between text-xs text-text-muted">
            <span>已发布 3D 工艺大屏</span>
            <Globe className="w-4 h-4 text-emerald-500" />
          </div>
          <div className="text-2xl font-mono font-bold text-emerald-500">
            {publishedList.length}
            <span className="text-xs font-normal text-text-muted ml-1.5">条在线链接</span>
          </div>
          <div className="text-[11px] text-text-muted">
            支持版本递增重发布 · 在线预览链接稳定不变
          </div>
        </button>

        <button
          type="button"
          onClick={() => navigate('/console/templates')}
          className="text-left rounded-2xl border border-border-subtle bg-bg-panel hover:border-border-strong p-4 transition space-y-2"
        >
          <div className="flex items-center justify-between text-xs text-text-muted">
            <span>3D 模型与卡片组件</span>
            <Box className="w-4 h-4 text-amber-500" />
          </div>
          <div className="text-2xl font-mono font-bold text-text-primary">
            {totalAssets}
            <span className="text-xs font-normal text-text-muted ml-1.5">套可用资产</span>
          </div>
          <div className="text-[11px] text-text-muted">
            {STUDIO_CATALOG.length} 类 3D 设备 · {builtinCardTemplates.length + customCardTemplates.length} 套卡片模板
          </div>
        </button>

        <button
          type="button"
          onClick={() => openEditor(canEdit ? 'studio' : 'present', activeProject.id)}
          className="text-left rounded-2xl border border-border-subtle bg-bg-panel hover:border-border-strong p-4 transition space-y-2 group"
        >
          <div className="flex items-center justify-between text-xs text-text-muted">
            <span>当前工作区</span>
            <Cpu className="w-4 h-4 text-accent" />
          </div>
          <div className="text-base font-bold text-text-primary truncate group-hover:text-accent transition">
            {activeProject.name || '未命名厂站工程'}
          </div>
          <div className="text-[11px] text-text-muted flex items-center justify-between gap-2">
            <span className="font-mono">
              {activeProject.nodes.length} 台设备 · {activeProject.pipes.length} 条管线
            </span>
            <span className="text-accent font-medium flex items-center gap-0.5 shrink-0">
              进入工作台 <ArrowRight className="w-3 h-3" />
            </span>
          </div>
        </button>
      </section>

      {/* 最近编辑的厂站项目画廊 */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-sm font-bold text-text-primary flex items-center gap-2">
              <Cpu className="w-4 h-4 text-accent" /> 最近编辑的厂站项目
            </h2>
            <p className="text-xs text-text-muted mt-0.5">
              点击任意厂站直接切入全屏 3D 搭建或大屏组态编排（支持实时缩略图与状态回显）
            </p>
          </div>
          <AuthGuard perm="menu:projects">
            <button
              type="button"
              onClick={() => navigate('/console/projects')}
              className="text-xs text-accent hover:underline flex items-center gap-1"
            >
              查看全部项目 <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </AuthGuard>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
          {recentCards.map((proj) => (
            <div
              key={proj.id}
              className="rounded-2xl border border-border-subtle bg-bg-panel overflow-hidden flex flex-col hover:border-border-strong transition shadow-sm group"
            >
              {/* 3D 缩略图封面 */}
              <div className="aspect-video bg-bg-canvas relative overflow-hidden border-b border-border-subtle">
                {proj.thumbnailDataUrl ? (
                  <img
                    src={proj.thumbnailDataUrl}
                    alt={proj.name}
                    className="w-full h-full object-cover group-hover:scale-105 transition duration-300"
                  />
                ) : (
                  <div
                    className="w-full h-full relative flex flex-col items-center justify-center gap-1 text-text-muted"
                    style={{
                      backgroundImage:
                        'radial-gradient(circle at 50% 45%, var(--accent-soft), transparent 65%), linear-gradient(to right, var(--border-subtle) 1px, transparent 1px), linear-gradient(to bottom, var(--border-subtle) 1px, transparent 1px)',
                      backgroundSize: '100% 100%, 24px 24px, 24px 24px',
                    }}
                  >
                    {/* 无真实抓图时，叠加微缩 24 列大屏卡片布局轮廓 */}
                    {proj.isActiveDraft
                      ? normalizeWidgetsTo24Cols(
                          activeProject.dashboardWidgets ??
                            createWidgetsForTemplate(activeProject.dashboardTemplate),
                        )
                          .filter((w) => w.visible)
                          .slice(0, 6)
                          .map((w) => (
                            <div
                              key={w.id}
                              style={{
                                left: `${(w.x / 24) * 92 + 4}%`,
                                top: `${Math.min(75, (w.y / 18) * 78 + 14)}%`,
                                width: `${Math.max(18, (w.w / 24) * 90)}%`,
                                height: `${Math.max(14, Math.min(34, (w.h / 18) * 76))}%`,
                              }}
                              className="absolute rounded border border-border-strong bg-bg-panel px-1 py-0.5 overflow-hidden pointer-events-none"
                            >
                              <div className="text-[7px] text-accent truncate font-medium">
                                {w.title}
                              </div>
                            </div>
                          ))
                      : null}
                    <Box className="w-6 h-6 text-accent relative z-10" />
                    <span className="text-[10px] font-mono text-text-primary relative z-10 bg-bg-elevated border border-border-subtle px-2 py-0.5 rounded-full shadow-sm">
                      3D + 大屏缩略
                    </span>
                  </div>
                )}

                <div className="absolute bottom-1.5 right-1.5 px-2 py-0.5 rounded-md bg-bg-elevated border border-border-subtle font-mono text-[9px] text-text-primary shadow-sm backdrop-blur-md">
                  3D · {proj.nodeCount} | 大屏 · {proj.widgetCount ?? 0} 卡
                </div>

                <div className="absolute top-2 left-2 flex items-center gap-1.5">
                  {proj.publishedSceneId ? (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-mono bg-emerald-500/20 border border-emerald-500/50 text-emerald-300 backdrop-blur-md shadow-sm">
                      已发布
                    </span>
                  ) : (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-mono bg-bg-elevated border border-border-subtle text-text-primary backdrop-blur-md shadow-sm">
                      草稿工程
                    </span>
                  )}
                  {proj.isActiveDraft ? (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-mono bg-accent text-accent-fg font-semibold shadow-sm">
                      当前工作区
                    </span>
                  ) : null}
                </div>
              </div>

              <div className="p-3.5 flex-1 flex flex-col justify-between gap-3">
                <div className="space-y-1">
                  <div className="text-sm font-semibold text-text-primary truncate">{proj.name}</div>
                  <div className="text-[11px] font-mono text-text-muted flex items-center justify-between">
                    <span>{proj.nodeCount} 台设备 · {proj.widgetCount ?? 0} 卡片</span>
                    {proj.stationCode ? <span className="text-accent">{proj.stationCode}</span> : null}
                  </div>
                </div>

                <div className="flex items-center gap-1.5 pt-2 border-t border-border-subtle">
                  {canEdit ? (
                    <>
                      <button
                        type="button"
                        onClick={() =>
                          proj.isActiveDraft ? openEditor('studio', proj.id) : handleOpenSaved(proj.id, 'studio')
                        }
                        className="flex-1 h-7 rounded-lg bg-accent-soft border border-border-strong text-accent hover:bg-accent hover:text-accent-fg text-[11px] font-medium flex items-center justify-center gap-1 transition"
                      >
                        <Box className="w-3 h-3" /> 3D 搭建
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          proj.isActiveDraft ? openEditor('dashboard', proj.id) : handleOpenSaved(proj.id, 'dashboard')
                        }
                        className="flex-1 h-7 rounded-lg border border-border-subtle bg-bg-canvas hover:bg-bg-hover text-text-secondary hover:text-text-primary text-[11px] flex items-center justify-center gap-1 transition"
                      >
                        <LayoutDashboard className="w-3 h-3" /> 大屏编排
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        if (proj.publishedSceneId) {
                          const hit = publishedList.find((p) => p.sceneId === proj.publishedSceneId);
                          const u = buildPreviewUrls({
                            sceneId: proj.publishedSceneId,
                            token: hit?.shareToken,
                            requireToken: hit?.requireToken,
                          });
                          window.open(u.standaloneUrl, '_blank', 'noopener');
                        } else {
                          openEditor('present', proj.id);
                        }
                      }}
                      className="flex-1 h-7 rounded-lg bg-accent-soft border border-border-strong text-accent hover:bg-accent hover:text-accent-fg text-[11px] font-medium flex items-center justify-center gap-1 transition"
                    >
                      <ExternalLink className="w-3 h-3" /> 只读预览大屏
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* 行业预设样板间 */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-sm font-bold text-text-primary flex items-center gap-2">
              <Layers className="w-4 h-4 text-accent" /> 行业工艺样板间（一键克隆起步）
            </h2>
          </div>
          <button
            type="button"
            onClick={() => navigate('/console/templates')}
            className="text-xs text-accent hover:underline flex items-center gap-1"
          >
            打开完整模板中心 <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          {PROJECT_PRESETS.map((preset) => {
            const sample = preset.create();
            return (
              <div
                key={preset.id}
                className="rounded-2xl border border-border-subtle bg-bg-panel p-4 flex flex-col justify-between gap-3 hover:border-border-strong transition"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-accent-soft text-accent border border-border-strong">
                      {preset.industryLabel}
                    </span>
                    <span className="text-[11px] font-mono text-text-muted">{sample.nodes.length} 台设备</span>
                  </div>
                  <div className="text-sm font-semibold text-text-primary">{preset.name}</div>
                  <p className="text-[11px] text-text-secondary leading-relaxed line-clamp-2">
                    {preset.subtitle}
                  </p>
                </div>

                <div className="flex items-center gap-2 pt-2 border-t border-border-subtle">
                  {canEdit ? (
                    <>
                      <button
                        type="button"
                        onClick={() => handleOpenPreset(preset.id, 'studio')}
                        className="flex-1 h-7 rounded-lg bg-accent-soft border border-border-strong text-accent hover:bg-accent hover:text-accent-fg text-[11px] font-medium transition"
                      >
                        使用模板搭建
                      </button>
                      <button
                        type="button"
                        onClick={() => handleOpenPreset(preset.id, 'dashboard')}
                        className="h-7 px-2.5 rounded-lg border border-border-subtle bg-bg-canvas hover:bg-bg-hover text-[11px] text-text-secondary hover:text-text-primary transition"
                      >
                        大屏
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleOpenPreset(preset.id, 'present')}
                      className="flex-1 h-7 rounded-lg border border-border-subtle bg-bg-canvas hover:bg-bg-hover text-[11px] text-text-primary transition"
                    >
                      只读演示查看
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* 底部双栏：已发布 3D 大屏动态 + 4 步快速建模工作流 */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-7 rounded-2xl border border-border-subtle bg-bg-panel p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-text-primary flex items-center gap-2">
              <Rocket className="w-4 h-4 text-emerald-400" /> 已发布 3D 大屏动态
            </h3>
            <button
              type="button"
              onClick={() => navigate('/console/releases')}
              className="text-xs text-accent hover:underline"
            >
              全部发布记录
            </button>
          </div>

          {publishedList.length === 0 ? (
            <div className="py-8 rounded-xl border border-dashed border-border-subtle text-center text-xs text-text-muted">
              当前暂无已发布场景。进入任意工程后点击顶栏「发布预览」，即可生成可分享的在线 3D 大屏链接。
            </div>
          ) : (
            <div className="space-y-2">
              {publishedList.slice(0, 4).map((item) => {
                const urls = buildPreviewUrls({
                  sceneId: item.sceneId,
                  token: item.shareToken,
                  requireToken: item.requireToken,
                });
                return (
                  <div
                    key={item.sceneId}
                    className="p-2.5 rounded-xl bg-bg-canvas border border-border-subtle flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-semibold text-text-primary truncate">{item.title}</span>
                        <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-500 font-mono text-[10px]">
                          v{item.revision}
                        </span>
                        {item.stationCode ? (
                          <span className="text-[10px] font-mono text-accent">{item.stationCode}</span>
                        ) : null}
                      </div>
                      <div className="text-[10px] font-mono text-text-muted truncate mt-0.5">
                        {item.sceneId} · 更新于 {new Date(item.updatedAt).toLocaleString()}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => void copyPreviewUrl(item.sceneId, item.shareToken, item.requireToken)}
                        className="h-7 px-2.5 rounded-lg border border-border-subtle bg-bg-elevated hover:bg-bg-hover text-[11px] text-accent flex items-center gap-1"
                      >
                        {copiedId === item.sceneId ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                        复制链接
                      </button>
                      <button
                        type="button"
                        onClick={() => window.open(urls.standaloneUrl, '_blank', 'noopener')}
                        className="h-7 px-2 rounded-lg border border-border-subtle bg-bg-elevated hover:bg-bg-hover text-text-secondary"
                        title="打开独立预览"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="lg:col-span-5 rounded-2xl border border-border-subtle bg-bg-panel p-4 space-y-3">
          <h3 className="text-sm font-semibold text-text-primary flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-accent" /> 4 步快速建模工作流
          </h3>
          <div className="space-y-2 text-xs">
            {[
              {
                step: '01',
                title: '选模板或建空白厂站',
                desc: '基于行业工艺样板间快速起步或新建空白工程',
                onClick: () => navigate('/console/templates'),
              },
              {
                step: '02',
                title: '拖拽设备与管网编排',
                desc: '在 3D 工作台布置撬装设备、管道流向与涂装外观',
                onClick: () => openEditor(canEdit ? 'studio' : 'present', activeProject.id),
              },
              {
                step: '03',
                title: '24 列大屏组态',
                desc: '拖入 KPI、趋势图、液位卡并绑定 3D 场景联动',
                onClick: () => openEditor(canEdit ? 'dashboard' : 'present', activeProject.id),
              },
              {
                step: '04',
                title: '一键发布在线预览',
                desc: '生成免登录或 Token 鉴权的独立 3D 数字孪生链接',
                onClick: () => navigate('/console/releases'),
              },
            ].map((item) => (
              <button
                key={item.step}
                type="button"
                onClick={item.onClick}
                className="w-full text-left p-2.5 rounded-xl bg-bg-canvas border border-border-subtle hover:border-border-strong hover:bg-bg-hover/60 flex items-center justify-between gap-3 transition group"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="w-6 h-6 rounded-lg bg-accent-soft border border-border-strong text-accent font-mono text-[11px] font-bold flex items-center justify-center shrink-0">
                    {item.step}
                  </span>
                  <div className="min-w-0">
                    <div className="font-semibold text-text-primary group-hover:text-accent transition truncate">
                      {item.title}
                    </div>
                    <div className="text-[11px] text-text-muted truncate">{item.desc}</div>
                  </div>
                </div>
                <ArrowRight className="w-3.5 h-3.5 text-text-muted group-hover:text-accent shrink-0 transition" />
              </button>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
};

export default ConsoleHomePage;
