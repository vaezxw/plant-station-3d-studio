import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FC } from 'react';
import { Box, Eye, Plus, RefreshCw, Search, Upload, WifiOff } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { assetsApi, isRemoteBackendEnabled } from '../../api/backendApi';
import {
  STUDIO_CATEGORIES,
  hydrateCatalogFromBackend,
  useCatalogItems,
  type CatalogKind,
  type StudioCategoryId,
} from '../../domain/catalog';
import { createDefaultGroundConfig, type ProjectSchema } from '../../domain/schema';
import {
  getAssetLoadStatus,
  importCustomGlbFile,
  preloadAllAssets,
  subscribeAssets,
} from '../../engine/AssetManager';
import { getEffectiveTheme, useEditorStore } from '../../store/useEditorStore';
import { toast } from '../../store/useFeedbackStore';
import { useProjectStore } from '../../store/useProjectStore';
import { AuthGuard, useHasPerm } from '../components/AuthGuard';
import AssetPreview from '../studio/AssetPreview';
import SingleAssetViewer from './SingleAssetViewer';

type CustomGlbRecord = {
  customGlbId: string;
  customGlbUrl?: string;
  name: string;
  uploadedAt: number;
};

const ConsoleAssetsPage: FC = () => {
  const navigate = useNavigate();
  const glbInputRef = useRef<HTMLInputElement>(null);
  const canCreate = useHasPerm('project:create');
  const { items: catalogItems } = useCatalogItems();

  const [category, setCategory] = useState<StudioCategoryId | 'all'>('all');
  const [query, setQuery] = useState('');
  const [hoveredKind, setHoveredKind] = useState<CatalogKind | null>(null);
  const [customModels, setCustomModels] = useState<CustomGlbRecord[]>([]);
  const [failedCount, setFailedCount] = useState(0);
  const [inspecting, setInspecting] = useState<{
    kind: CatalogKind | 'CUSTOM_GLB';
    customGlbId?: string;
    customGlbUrl?: string;
    customName?: string;
  } | null>(null);

  useEffect(() => {
    void hydrateCatalogFromBackend();
    preloadAllAssets();
  }, []);

  useEffect(() => {
    const syncFailed = () => {
      const next = catalogItems.reduce(
        (acc, item) => (getAssetLoadStatus(item.kind) === 'failed' ? acc + 1 : acc),
        0,
      );
      setFailedCount(next);
    };
    syncFailed();
    return subscribeAssets(syncFailed);
  }, [catalogItems]);

  useEffect(() => {
    if (!isRemoteBackendEnabled()) return;
    void assetsApi
      .listGlb()
      .then((list) => {
        setCustomModels(
          list.map((a) => ({
            customGlbId: a.id,
            customGlbUrl: a.fileUrl,
            name: a.name,
            uploadedAt: a.createdAt,
          })),
        );
      })
      .catch(() => undefined);
  }, []);

  const importProject = useProjectStore((s) => s.importProject);
  const addNodeFromCatalog = useProjectStore((s) => s.addNodeFromCatalog);
  const addCustomGlbNode = useProjectStore((s) => s.addCustomGlbNode);
  const setMode = useEditorStore((s) => s.setMode);
  const setSelectedNodeId = useEditorStore((s) => s.setSelectedNodeId);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return catalogItems.filter((item) => {
      if (category !== 'all' && item.category !== category) return false;
      if (!q) return true;
      return (
        item.labelZh.toLowerCase().includes(q) ||
        item.kind.toLowerCase().includes(q) ||
        item.tagPrefix.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q)
      );
    });
  }, [catalogItems, category, query]);

  const handleUploadGlb = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const localRes = await importCustomGlbFile(file);
      let finalUrl: string | undefined;
      let finalId = localRes.customGlbId;
      let finalName = localRes.name;
      if (isRemoteBackendEnabled()) {
        const uploaded = await assetsApi.uploadGlb(file);
        finalUrl = uploaded.fileUrl;
        finalId = uploaded.id;
        finalName = uploaded.name;
      }
      setCustomModels((prev) => [
        { customGlbId: finalId, customGlbUrl: finalUrl, name: finalName, uploadedAt: Date.now() },
        ...prev,
      ]);
      setInspecting({
        kind: 'CUSTOM_GLB',
        customGlbId: finalId,
        customGlbUrl: finalUrl,
        customName: finalName,
      });
      toast.success(`已上传并加载 3D 模型「${finalName}」`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'GLB 导入失败');
    }
  };

  const createProjectWithInspecting = () => {
    if (!inspecting) return;
    const id = `proj-${Date.now()}`;
    const activeTheme = getEffectiveTheme();
    const blank: ProjectSchema = {
      version: 2,
      id,
      name: `${inspecting.customName ?? inspecting.kind} 专场测试`,
      industry: 'custom',
      description: '从 3D 模型资产库直接创建的单设备起步工程',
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
    const created =
      inspecting.kind === 'CUSTOM_GLB' && inspecting.customGlbId
        ? addCustomGlbNode(
            inspecting.customGlbId,
            inspecting.customName ?? '自定义模型',
            [0, 0, 0],
            inspecting.customGlbUrl,
          )
        : addNodeFromCatalog(inspecting.kind as CatalogKind, [0, 0, 0]);
    setSelectedNodeId(created.id);
    setInspecting(null);
    setMode('studio');
    navigate(`/editor/${encodeURIComponent(id)}`);
  };

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold text-text-primary flex items-center gap-2">
            <Box className="w-5 h-5 text-accent" /> 3D 模型资产库（{catalogItems.length} 类内置 + {customModels.length} 自定义）
          </h1>
          <p className="text-xs text-text-muted mt-0.5">
            悬停实时 3D 预览，点击任意设备组件卡片即可进入独立 3D 空间单独渲染与检查管口坐标
          </p>
        </div>

        <AuthGuard perm="asset:upload">
          <button
            type="button"
            onClick={() => glbInputRef.current?.click()}
            className="h-9 px-4 rounded-xl bg-accent text-accent-fg text-xs font-semibold flex items-center gap-1.5 shrink-0 shadow-sm hover:brightness-110 transition"
          >
            <Upload className="w-4 h-4" /> 上传本地 .glb 模型预览
          </button>
          <input
            ref={glbInputRef}
            type="file"
            accept=".glb,.gltf"
            className="hidden"
            onChange={(e) => void handleUploadGlb(e)}
          />
        </AuthGuard>
      </div>

      {/* 筛选条 */}
      {failedCount > 0 ? (
        <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 px-4 py-2.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs text-amber-400">
            <WifiOff className="w-4 h-4 shrink-0" />
            <span>部分 3D 模型资源（{failedCount} 项）拉取失败，当前已跳过占位缓存，请检查网络后重试。</span>
          </div>
          <button
            type="button"
            onClick={() => preloadAllAssets()}
            className="h-7 px-3 rounded-lg border border-amber-400/40 bg-amber-500/20 hover:bg-amber-500/30 text-xs font-medium text-amber-200 flex items-center gap-1.5 shrink-0 transition"
          >
            <RefreshCw className="w-3.5 h-3.5" /> 重新加载失败模型
          </button>
        </div>
      ) : null}

      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 flex-wrap">
          <button
            type="button"
            onClick={() => setCategory('all')}
            className={`px-3 py-1.5 rounded-lg text-xs border transition ${
              category === 'all'
                ? 'bg-accent text-accent-fg border-transparent font-semibold shadow-sm'
                : 'border-border-subtle bg-bg-panel text-text-secondary hover:text-text-primary'
            }`}
          >
            全部 ({catalogItems.length})
          </button>
          {STUDIO_CATEGORIES.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setCategory(c.id)}
              className={`px-3 py-1.5 rounded-lg text-xs border transition ${
                category === c.id
                  ? 'bg-accent text-accent-fg border-transparent font-semibold shadow-sm'
                  : 'border-border-subtle bg-bg-panel text-text-secondary hover:text-text-primary'
              }`}
            >
              {c.labelZh}
            </button>
          ))}
        </div>

        <div className="relative">
          <Search className="w-3.5 h-3.5 text-text-muted absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜索模型名称 / 前缀 / 编码..."
            className="h-8 w-56 pl-8 pr-3 rounded-lg bg-bg-panel border border-border-subtle text-xs text-text-primary focus:outline-none focus:border-border-strong"
          />
        </div>
      </div>

      {/* 自定义上传的模型 */}
      {customModels.length > 0 ? (
        <div className="space-y-2">
          <div className="text-xs font-semibold text-accent">本次上传的自定义 GLB 模型 ({customModels.length})</div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
            {customModels.map((cm) => (
              <button
                key={cm.customGlbId}
                type="button"
                onClick={() =>
                  setInspecting({
                    kind: 'CUSTOM_GLB',
                    customGlbId: cm.customGlbId,
                    customGlbUrl: cm.customGlbUrl,
                    customName: cm.name,
                  })
                }
                className="text-left p-3 rounded-xl border border-border-strong bg-bg-panel hover:bg-bg-hover/40 transition space-y-2"
              >
                <div className="h-24 rounded-lg bg-bg-canvas border border-border-subtle flex flex-col items-center justify-center gap-1 text-accent">
                  <Box className="w-7 h-7" />
                  <span className="text-[10px] font-mono">CUSTOM_GLB</span>
                </div>
                <div className="text-xs font-semibold text-text-primary truncate">{cm.name}</div>
                <div className="text-[10px] text-accent flex items-center gap-1">
                  <Eye className="w-3 h-3" /> 点击进入 3D 空间检视
                </div>
              </button>
            ))}
          </div>
        </div>
      ) : null}

      {/* 内置 3D 模型缩略图画廊 */}
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
        {filtered.map((item) => (
          <div
            key={item.kind}
            onMouseEnter={() => setHoveredKind(item.kind)}
            onMouseLeave={() => setHoveredKind((k) => (k === item.kind ? null : k))}
            onClick={() => setInspecting({ kind: item.kind })}
            className="cursor-pointer rounded-2xl border border-border-subtle bg-bg-panel hover:border-border-strong p-3 flex flex-col justify-between gap-2.5 transition group shadow-sm"
          >
            <div className="relative">
              <AssetPreview
                kind={item.kind}
                alt={item.labelZh}
                hovered={hoveredKind === item.kind}
                className="h-28"
              />
              <span className="absolute top-2 left-2 px-2 py-0.5 rounded-md bg-bg-elevated/95 backdrop-blur-md border border-border-strong font-mono text-[10px] font-semibold tracking-wider text-text-primary shadow-sm flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-accent shrink-0" />
                {item.tagPrefix}
              </span>
              <span className="absolute bottom-2 right-2 px-2 py-0.5 rounded-md bg-accent text-accent-fg border border-white/20 text-[10px] font-semibold shadow-md opacity-0 group-hover:opacity-100 flex items-center gap-1 transition">
                <Eye className="w-3 h-3" /> 3D 空间
              </span>
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between gap-1">
                <span className="text-xs font-semibold text-text-primary truncate">{item.labelZh}</span>
              </div>
              <p className="text-[10px] text-text-muted line-clamp-2 leading-relaxed">
                {item.description}
              </p>
            </div>

            <div className="pt-2 border-t border-border-subtle flex items-center justify-between text-[10px] text-text-muted">
              <span>{item.defaultSection}</span>
              <span className="text-accent flex items-center gap-0.5 font-medium">
                <Plus className="w-3 h-3" /> 单独渲染
              </span>
            </div>
          </div>
        ))}
      </div>

      {inspecting ? (
        <SingleAssetViewer
          kind={inspecting.kind}
          customGlbId={inspecting.customGlbId}
          customGlbUrl={inspecting.customGlbUrl}
          customName={inspecting.customName}
          onClose={() => setInspecting(null)}
          onCreateProjectWithAsset={canCreate ? createProjectWithInspecting : undefined}
        />
      ) : null}
    </div>
  );
};

export default ConsoleAssetsPage;
