import { useMemo, useRef, useState, type ChangeEvent, type FC, type PointerEvent as ReactPointerEvent } from 'react';
import {
  Cable,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Copy,
  Eye,
  EyeOff,
  FileBox,
  Layers,
  Lock,
  PackagePlus,
  Search,
  Trash2,
  Unlock,
  X,
} from 'lucide-react';
import {
  STUDIO_CATEGORIES,
  useCatalogItems,
  type CatalogKind,
  type StudioCategoryId,
} from '../../domain/catalog';
import type { PipeEdge, SceneNode } from '../../domain/schema';
import { importCustomGlbFile } from '../../engine/AssetManager';
import { useEditorStore } from '../../store/useEditorStore';
import { toast } from '../../store/useFeedbackStore';
import { useProjectStore } from '../../store/useProjectStore';
import AssetPreview from './AssetPreview';

const PIPE_MEDIUM_META: Record<PipeEdge['medium'], { label: string; badgeClass: string }> = {
  gas: { label: '工艺燃气', badgeClass: 'bg-sky-500/15 text-sky-400 border-sky-500/30' },
  hose: { label: '波纹软管', badgeClass: 'bg-amber-500/15 text-amber-400 border-amber-500/30' },
  water: { label: '工艺水', badgeClass: 'bg-blue-500/15 text-blue-400 border-blue-500/30' },
  air: { label: '仪控空气', badgeClass: 'bg-slate-400/15 text-text-secondary border-border-subtle' },
};

const LeftPanel: FC = () => {
  const glbInputRef = useRef<HTMLInputElement>(null);
  const { items: catalogItems } = useCatalogItems();
  const [category, setCategory] = useState<StudioCategoryId | 'all'>('all');
  const [query, setQuery] = useState('');
  const [outlineQuery, setOutlineQuery] = useState('');
  const [collapsedSections, setCollapsedSections] = useState<Record<string, boolean>>({});
  const [pipesCollapsed, setPipesCollapsed] = useState(false);
  const [hoveredKind, setHoveredKind] = useState<CatalogKind | null>(null);
  const [dragLabel, setDragLabel] = useState<{ text: string; x: number; y: number } | null>(null);

  const nodes = useProjectStore((s) => s.project.nodes);
  const pipes = useProjectStore((s) => s.project.pipes);
  const addNodeFromCatalog = useProjectStore((s) => s.addNodeFromCatalog);
  const addCustomGlbNode = useProjectStore((s) => s.addCustomGlbNode);
  const updateNode = useProjectStore((s) => s.updateNode);
  const duplicateNode = useProjectStore((s) => s.duplicateNode);
  const removeNode = useProjectStore((s) => s.removeNode);
  const removePipe = useProjectStore((s) => s.removePipe);

  const leftTab = useEditorStore((s) => s.leftTab);
  const leftPanelOpen = useEditorStore((s) => s.leftPanelOpen);
  const selectedNodeId = useEditorStore((s) => s.selectedNodeId);
  const selectedPipeId = useEditorStore((s) => s.selectedPipeId);
  const canvasLocked = useEditorStore((s) => s.canvasLocked);

  const setLeftTab = useEditorStore((s) => s.setLeftTab);
  const setLeftPanelOpen = useEditorStore((s) => s.setLeftPanelOpen);
  const setSelectedNodeId = useEditorStore((s) => s.setSelectedNodeId);
  const setSelectedPipeId = useEditorStore((s) => s.setSelectedPipeId);
  const setDraggingCatalogKind = useEditorStore((s) => s.setDraggingCatalogKind);
  const triggerCameraView = useEditorStore((s) => s.triggerCameraView);

  const nodeById = useMemo(() => new Map(nodes.map((n) => [n.id, n])), [nodes]);

  const outlineSections = useMemo(() => {
    const q = outlineQuery.trim().toLowerCase();
    const filtered = q
      ? nodes.filter(
          (n) =>
            n.name.toLowerCase().includes(q) ||
            n.tag.toLowerCase().includes(q) ||
            (n.section || '').toLowerCase().includes(q),
        )
      : nodes;

    const groups = new Map<string, SceneNode[]>();
    for (const node of filtered) {
      const sec = node.section?.trim() || '默认工段';
      const list = groups.get(sec);
      if (list) list.push(node);
      else groups.set(sec, [node]);
    }
    return Array.from(groups.entries()).map(([section, items]) => ({ section, items }));
  }, [nodes, outlineQuery]);

  const filteredPipes = useMemo(() => {
    const q = outlineQuery.trim().toLowerCase();
    if (!q) return pipes;
    return pipes.filter((pipe) => {
      const fromNode = nodeById.get(pipe.fromNodeId);
      const toNode = nodeById.get(pipe.toNodeId);
      const fromTag = (fromNode?.tag ?? pipe.fromNodeId).toLowerCase();
      const toTag = (toNode?.tag ?? pipe.toNodeId).toLowerCase();
      const fromName = (fromNode?.name ?? '').toLowerCase();
      const toName = (toNode?.name ?? '').toLowerCase();
      const mediumLabel = PIPE_MEDIUM_META[pipe.medium].label.toLowerCase();
      return (
        fromTag.includes(q) ||
        toTag.includes(q) ||
        fromName.includes(q) ||
        toName.includes(q) ||
        pipe.medium.toLowerCase().includes(q) ||
        mediumLabel.includes(q) ||
        `dn${pipe.diameterMm}`.includes(q)
      );
    });
  }, [pipes, outlineQuery, nodeById]);

  const toggleSection = (section: string) => {
    setCollapsedSections((prev) => ({ ...prev, [section]: !prev[section] }));
  };

  const filteredItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    return catalogItems.filter((item) => {
      if (category !== 'all' && item.category !== category) return false;
      if (!q) return true;
      return (
        item.labelZh.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        item.kind.toLowerCase().includes(q)
      );
    });
  }, [catalogItems, category, query]);

  if (!leftPanelOpen) {
    return (
      <button
        type="button"
        onClick={() => setLeftPanelOpen(true)}
        className="absolute left-3 top-3 z-20 studio-glass px-2.5 py-2 rounded-lg text-xs text-text-secondary hover:text-text-primary flex items-center gap-1 shadow-lg"
        title="展开资产库与大纲"
      >
        <ChevronRight className="w-4 h-4 text-accent" />
        <span>资产库</span>
      </button>
    );
  }

  const startDrag = (kind: CatalogKind, labelZh: string, placeY: number, e: ReactPointerEvent) => {
    if (canvasLocked) return;
    e.preventDefault();
    const startX = e.clientX;
    const startY = e.clientY;
    let moved = false;

    const onMove = (ev: PointerEvent) => {
      if (!moved && Math.hypot(ev.clientX - startX, ev.clientY - startY) > 6) {
        moved = true;
        setDraggingCatalogKind(kind);
      }
      if (moved) {
        setDragLabel({ text: labelZh, x: ev.clientX, y: ev.clientY });
      }
    };

    const onUp = (ev: PointerEvent) => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      setDraggingCatalogKind(null);
      setDragLabel(null);

      if (!moved) {
        // 单击直接快速放在画布中心附近偏移位置
        const offset = (nodes.length % 5) * 0.5 - 1.0;
        const created = addNodeFromCatalog(kind, [offset, placeY, 0]);
        setSelectedNodeId(created.id);
        return;
      }

      const under = document.elementFromPoint(ev.clientX, ev.clientY) as HTMLElement | null;
      if (under?.closest('[data-studio-panel]')) {
        return;
      }

      window.dispatchEvent(
        new CustomEvent('studio:drop-catalog', {
          detail: { kind, clientX: ev.clientX, clientY: ev.clientY },
        }),
      );
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  const handleImportGlb = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const { customGlbId, name } = await importCustomGlbFile(file);
      const created = addCustomGlbNode(customGlbId, name, [0, 0, 0]);
      setSelectedNodeId(created.id);
      toast.success(`已导入 3D 模型「${name}」并放置到场景`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'GLB 导入失败');
    }
  };

  return (
    <aside
      data-studio-panel="left"
      className="absolute left-2.5 top-2.5 bottom-2.5 w-64 xl:w-72 z-20 studio-glass rounded-xl border border-border-subtle flex flex-col overflow-hidden shadow-2xl select-none"
    >
      {/* 面板头：Tab 切换 + 折叠 */}
      <div className="h-10 px-2.5 border-b border-border-subtle flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-1 bg-bg-canvas/70 p-0.5 rounded-md border border-border-subtle">
          <button
            type="button"
            onClick={() => setLeftTab('assets')}
            className={`px-2.5 py-1 rounded text-xs font-medium flex items-center gap-1 transition ${
              leftTab === 'assets'
                ? 'bg-accent-soft text-accent'
                : 'text-text-secondary hover:text-text-primary'
            }`}
          >
            <PackagePlus className="w-3.5 h-3.5" /> 资产库
          </button>
          <button
            type="button"
            onClick={() => setLeftTab('outline')}
            className={`px-2.5 py-1 rounded text-xs font-medium flex items-center gap-1 transition ${
              leftTab === 'outline'
                ? 'bg-accent-soft text-accent'
                : 'text-text-secondary hover:text-text-primary'
            }`}
          >
            <Layers className="w-3.5 h-3.5" /> 大纲 ({nodes.length})
          </button>
        </div>

        <button
          type="button"
          onClick={() => setLeftPanelOpen(false)}
          className="p-1 rounded text-text-muted hover:text-text-primary hover:bg-bg-hover"
          title="收起左侧面板"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>
      </div>

      {leftTab === 'assets' ? (
        <div className="flex-1 min-h-0 flex flex-col">
          {/* 搜索框 */}
          <div className="p-2.5 pb-2 space-y-2 border-b border-border-subtle shrink-0">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-text-muted absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="搜索燃气表 / 阀门 / 报警 / 水泵..."
                className="w-full h-8 pl-8 pr-2.5 rounded-md bg-bg-canvas border border-border-subtle text-xs text-text-primary placeholder:text-text-muted focus:outline-none focus:border-border-strong"
              />
            </div>

            {/* 行业分类筛选 */}
            <div className="flex flex-wrap gap-1">
              <button
                type="button"
                onClick={() => setCategory('all')}
                className={`px-2 py-0.5 rounded text-[11px] border transition ${
                  category === 'all'
                    ? 'bg-accent-soft border-border-strong text-accent font-medium'
                    : 'bg-bg-canvas/60 border-border-subtle text-text-secondary hover:text-text-primary'
                }`}
              >
                全部 ({catalogItems.length})
              </button>
              {STUDIO_CATEGORIES.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setCategory(c.id)}
                  className={`px-2 py-0.5 rounded text-[11px] border transition ${
                    category === c.id
                      ? 'bg-accent-soft border-border-strong text-accent font-medium'
                      : 'bg-bg-canvas/60 border-border-subtle text-text-secondary hover:text-text-primary'
                  }`}
                >
                  {c.labelZh}
                </button>
              ))}
            </div>
          </div>

          {/* 资产卡片网格 */}
          <div className="flex-1 min-h-0 overflow-y-auto p-2.5">
            <div className="text-[11px] text-text-muted mb-2">
              {canvasLocked
                ? '画布已锁定（仅可旋转预览，解锁后可拖入设备）'
                : '悬停可预览 3D 旋转 · 拖入画布或单击放置'}
            </div>
            <div className={`grid grid-cols-2 gap-2 ${canvasLocked ? 'opacity-50 pointer-events-none' : ''}`}>
              {filteredItems.map((item) => (
                <button
                  key={item.kind}
                  type="button"
                  onPointerEnter={() => setHoveredKind(item.kind)}
                  onPointerLeave={() =>
                    setHoveredKind((prev) => (prev === item.kind ? null : prev))
                  }
                  onPointerDown={(e) => startDrag(item.kind, item.labelZh, item.placeY, e)}
                  title={item.description}
                  className="group p-1.5 rounded-lg border border-border-subtle bg-bg-canvas/65 hover:bg-bg-hover hover:border-border-strong text-left transition flex flex-col gap-1.5 cursor-grab active:cursor-grabbing"
                >
                  <AssetPreview
                    kind={item.kind}
                    alt={item.labelZh}
                    hovered={hoveredKind === item.kind}
                  />
                  <div className="px-0.5 flex items-center justify-between gap-1">
                    <span className="text-[11px] font-medium text-text-primary truncate group-hover:text-accent">
                      {item.labelZh}
                    </span>
                    <span className="text-[9px] font-mono text-text-muted shrink-0">
                      {item.tagPrefix}
                    </span>
                  </div>
                </button>
              ))}
            </div>
          </div>

          {/* 底部自定义 GLB 导入 */}
          <div className="p-2.5 border-t border-border-subtle shrink-0">
            <button
              type="button"
              onClick={() => glbInputRef.current?.click()}
              className="w-full h-8 rounded-md border border-dashed border-border-strong bg-accent-soft/50 hover:bg-accent-soft text-xs text-accent font-medium flex items-center justify-center gap-1.5 transition"
            >
              <FileBox className="w-3.5 h-3.5" /> 导入本地 .glb 模型
            </button>
            <input
              ref={glbInputRef}
              type="file"
              accept=".glb,.gltf"
              className="hidden"
              onChange={(e) => void handleImportGlb(e)}
            />
          </div>
        </div>
      ) : (
        /* 大纲视图：实时搜索 + 按工段折叠分组 + 管线清单 */
        <div className="flex-1 min-h-0 flex flex-col">
          <div className="p-2.5 pb-2 border-b border-border-subtle shrink-0 space-y-1.5">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-text-muted absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                value={outlineQuery}
                onChange={(e) => setOutlineQuery(e.target.value)}
                placeholder="搜索设备位号 / 工段 / 管线介质..."
                className="w-full h-8 pl-8 pr-7 rounded-md bg-bg-canvas border border-border-subtle text-xs text-text-primary placeholder:text-text-muted focus:outline-none focus:border-border-strong"
              />
              {outlineQuery ? (
                <button
                  type="button"
                  onClick={() => setOutlineQuery('')}
                  className="p-0.5 rounded text-text-muted hover:text-text-primary absolute right-2 top-1/2 -translate-y-1/2"
                  title="清空搜索"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              ) : null}
            </div>
            <div className="flex items-center justify-between text-[10px] text-text-muted px-0.5">
              <span>设备 {nodes.length} 台 · 管线 {pipes.length} 条</span>
              <span>{outlineSections.length} 个工段</span>
            </div>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto p-2 space-y-2.5">
            {nodes.length === 0 && pipes.length === 0 ? (
              <div className="p-4 text-center text-xs text-text-muted">
                当前画布为空，请从「资产库」拖入设备模型。
              </div>
            ) : (
              <>
                {/* 按工段分组的设备树 */}
                {outlineSections.length === 0 ? (
                  <div className="p-3 rounded-lg border border-dashed border-border-subtle text-center text-[11px] text-text-muted">
                    未找到匹配的设备节点
                  </div>
                ) : (
                  <div className="space-y-2">
                    {outlineSections.map(({ section, items }) => {
                      const isCollapsed = Boolean(collapsedSections[section]) && !outlineQuery.trim();
                      return (
                        <div key={section} className="space-y-1">
                          <button
                            type="button"
                            onClick={() => toggleSection(section)}
                            className="w-full px-2 py-1 rounded-md bg-bg-canvas/70 hover:bg-bg-hover border border-border-subtle flex items-center justify-between text-[11px] font-semibold text-text-secondary hover:text-text-primary transition"
                          >
                            <span className="flex items-center gap-1 min-w-0 truncate">
                              {isCollapsed ? (
                                <ChevronRight className="w-3.5 h-3.5 text-accent shrink-0" />
                              ) : (
                                <ChevronDown className="w-3.5 h-3.5 text-accent shrink-0" />
                              )}
                              <span className="truncate">{section}</span>
                            </span>
                            <span className="px-1.5 py-0.5 rounded bg-accent-soft text-accent font-mono text-[10px] shrink-0">
                              {items.length}
                            </span>
                          </button>

                          {!isCollapsed ? (
                            <div className="space-y-1 pl-1">
                              {items.map((node) => {
                                const selected = node.id === selectedNodeId;
                                return (
                                  <div
                                    key={node.id}
                                    onClick={() => {
                                      setSelectedNodeId(node.id);
                                      triggerCameraView('focus');
                                    }}
                                    className={`px-2 py-1.5 rounded-md border flex items-center justify-between gap-1.5 cursor-pointer transition ${
                                      selected
                                        ? 'bg-accent-soft border-border-strong'
                                        : 'bg-bg-canvas/40 border-transparent hover:bg-bg-hover'
                                    }`}
                                  >
                                    <div className="min-w-0">
                                      <div className="text-xs font-medium text-text-primary truncate">
                                        {node.name}
                                      </div>
                                      <div className="text-[10px] font-mono text-text-muted truncate">
                                        {node.tag}
                                      </div>
                                    </div>
                                    <div
                                      className="flex items-center gap-0.5 shrink-0"
                                      onClick={(e) => e.stopPropagation()}
                                    >
                                      <button
                                        type="button"
                                        onClick={() => updateNode(node.id, { visible: !node.visible }, true)}
                                        className="p-1 rounded hover:bg-bg-hover text-text-muted hover:text-text-primary"
                                        title={node.visible ? '隐藏' : '显示'}
                                      >
                                        {node.visible ? (
                                          <Eye className="w-3.5 h-3.5" />
                                        ) : (
                                          <EyeOff className="w-3.5 h-3.5 text-amber-400" />
                                        )}
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => updateNode(node.id, { locked: !node.locked }, true)}
                                        className="p-1 rounded hover:bg-bg-hover text-text-muted hover:text-text-primary"
                                        title={node.locked ? '解锁' : '锁定位置'}
                                      >
                                        {node.locked ? (
                                          <Lock className="w-3.5 h-3.5 text-amber-400" />
                                        ) : (
                                          <Unlock className="w-3.5 h-3.5" />
                                        )}
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          const copy = duplicateNode(node.id);
                                          if (copy) {
                                            setSelectedNodeId(copy.id);
                                            toast.success(`已复制设备「${copy.name}」(${copy.tag})`);
                                          }
                                        }}
                                        className="p-1 rounded hover:bg-bg-hover text-text-muted hover:text-accent"
                                        title="复制副本"
                                      >
                                        <Copy className="w-3.5 h-3.5" />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          removeNode(node.id);
                                          if (selectedNodeId === node.id) setSelectedNodeId(null);
                                        }}
                                        className="p-1 rounded hover:bg-red-500/20 text-text-muted hover:text-red-400"
                                        title="删除"
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          ) : null}
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* 工艺管线清单区块 */}
                <div className="pt-1.5 border-t border-border-subtle space-y-1.5">
                  <button
                    type="button"
                    onClick={() => setPipesCollapsed((v) => !v)}
                    className="w-full px-2 py-1 rounded-md bg-bg-canvas/70 hover:bg-bg-hover border border-border-subtle flex items-center justify-between text-[11px] font-semibold text-text-secondary hover:text-text-primary transition"
                  >
                    <span className="flex items-center gap-1.5">
                      {pipesCollapsed && !outlineQuery.trim() ? (
                        <ChevronRight className="w-3.5 h-3.5 text-accent" />
                      ) : (
                        <ChevronDown className="w-3.5 h-3.5 text-accent" />
                      )}
                      <Cable className="w-3.5 h-3.5 text-accent" />
                      <span>工艺管线清单</span>
                    </span>
                    <span className="px-1.5 py-0.5 rounded bg-accent-soft text-accent font-mono text-[10px]">
                      {filteredPipes.length}
                    </span>
                  </button>

                  {!(pipesCollapsed && !outlineQuery.trim()) ? (
                    filteredPipes.length === 0 ? (
                      <div className="p-2.5 rounded-lg border border-dashed border-border-subtle text-center text-[11px] text-text-muted">
                        {pipes.length === 0 ? '暂无工艺管线（可使用顶部连管工具连接）' : '未找到匹配的管线'}
                      </div>
                    ) : (
                      <div className="space-y-1 pl-1">
                        {filteredPipes.map((pipe) => {
                          const fromTag = nodeById.get(pipe.fromNodeId)?.tag ?? pipe.fromNodeId;
                          const toTag = nodeById.get(pipe.toNodeId)?.tag ?? pipe.toNodeId;
                          const meta = PIPE_MEDIUM_META[pipe.medium];
                          const isSelected = pipe.id === selectedPipeId;
                          return (
                            <div
                              key={pipe.id}
                              onClick={() => setSelectedPipeId(pipe.id)}
                              className={`px-2 py-1.5 rounded-md border flex items-center justify-between gap-1.5 cursor-pointer transition ${
                                isSelected
                                  ? 'bg-accent-soft border-border-strong'
                                  : 'bg-bg-canvas/40 border-transparent hover:bg-bg-hover'
                              }`}
                            >
                              <div className="min-w-0 space-y-0.5">
                                <div className="text-[11px] font-mono font-medium text-text-primary truncate">
                                  {fromTag} → {toTag}
                                </div>
                                <div className="flex items-center gap-1.5 text-[10px]">
                                  <span className={`px-1.5 py-0.2 rounded border ${meta.badgeClass}`}>
                                    {meta.label}
                                  </span>
                                  <span className="font-mono text-text-muted">DN{pipe.diameterMm}</span>
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  removePipe(pipe.id);
                                  if (selectedPipeId === pipe.id) setSelectedPipeId(null);
                                }}
                                className="p-1 rounded hover:bg-red-500/20 text-text-muted hover:text-red-400 shrink-0"
                                title="删除管线"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    )
                  ) : null}
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* 拖放鼠标跟随气泡 */}
      {dragLabel ? (
        <div
          className="fixed z-50 pointer-events-none px-2.5 py-1 rounded-full bg-accent text-accent-fg text-xs font-semibold shadow-xl"
          style={{ left: dragLabel.x + 14, top: dragLabel.y + 14 }}
        >
          放置：{dragLabel.text}
        </div>
      ) : null}
    </aside>
  );
};

export default LeftPanel;
