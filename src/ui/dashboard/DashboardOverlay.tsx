import { useMemo, useState, type FC, type RefObject } from 'react';
import {
  Camera,
  Database,
  EyeOff,
  Grid3x3,
  GripHorizontal,
  Layout,
  Lock,
  Minimize2,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Sliders,
  Trash2,
  Unlock,
} from 'lucide-react';
import { GridLayout, noCompactor, useContainerWidth, type Layout as RglLayout } from 'react-grid-layout';
import 'react-grid-layout/css/styles.css';
import {
  createWidgetsForTemplate,
  normalizeWidgetsTo24Cols,
  type DashboardTemplateId,
  type DashboardWidgetConfig,
} from '../../domain/schema';
import { useEditorStore } from '../../store/useEditorStore';
import { confirmDialog, promptDialog, toast } from '../../store/useFeedbackStore';
import { useProjectStore } from '../../store/useProjectStore';
import { useTelemetryStore } from '../../store/useTelemetryStore';
import WatermarkOverlay from '../components/WatermarkOverlay';
import DashboardInspector from './DashboardInspector';
import DashboardLeftPanel from './DashboardLeftPanel';
import { WidgetRenderer } from './widgets';

const DASHBOARD_TEMPLATES: { id: DashboardTemplateId; label: string }[] = [
  { id: 'immersive', label: '沉浸悬浮' },
  { id: 'command', label: '指挥分栏' },
  { id: 'minimal', label: '极简演示' },
];

const GRID_COLS = 24;
const GRID_ROW_HEIGHT = 34;
const GRID_MARGIN = 10;
const HELPER_GRID_COL_INDICES = Array.from({ length: GRID_COLS }, (_, idx) => idx);

const DashboardOverlay: FC = () => {
  const { width, containerRef, mounted } = useContainerWidth({ initialWidth: 960 });
  const [showHelperGrid, setShowHelperGrid] = useState(false);

  const project = useProjectStore((s) => s.project);
  const setDashboardTemplate = useProjectStore((s) => s.setDashboardTemplate);
  const setDashboardWidgets = useProjectStore((s) => s.setDashboardWidgets);
  const updateDashboardWidget = useProjectStore((s) => s.updateDashboardWidget);
  const removeBookmark = useProjectStore((s) => s.removeBookmark);

  const mode = useEditorStore((s) => s.mode);
  const setMode = useEditorStore((s) => s.setMode);
  const runtimeLockedPreview = useEditorStore((s) => s.runtimeLockedPreview);
  const runtimeHideChrome = useEditorStore((s) => s.runtimeHideChrome);
  const selectedWidgetId = useEditorStore((s) => s.selectedWidgetId);
  const dashboardSceneLock = useEditorStore((s) => s.dashboardSceneLock);
  const setSelectedWidgetId = useEditorStore((s) => s.setSelectedWidgetId);
  const toggleDashboardSceneLock = useEditorStore((s) => s.toggleDashboardSceneLock);
  const setDataSourceModalOpen = useEditorStore((s) => s.setDataSourceModalOpen);
  const triggerBookmark = useEditorStore((s) => s.triggerBookmark);
  const triggerCameraView = useEditorStore((s) => s.triggerCameraView);
  const dispatchSceneAction = useEditorStore((s) => s.dispatchSceneAction);

  const simRunning = useTelemetryStore((s) => s.simRunning);
  const dataFeedMode = useTelemetryStore((s) => s.dataFeedMode);
  const bridgeStatus = useTelemetryStore((s) => s.bridgeStatus);
  const toggleSim = useTelemetryStore((s) => s.toggleSim);

  const isEditing = mode === 'dashboard';
  const tpl = project.dashboardTemplate;

  const widgets = useMemo<DashboardWidgetConfig[]>(
    () =>
      normalizeWidgetsTo24Cols(
        project.dashboardWidgets ?? createWidgetsForTemplate(tpl),
      ),
    [project.dashboardWidgets, tpl],
  );

  const visibleWidgets = useMemo(() => widgets.filter((w) => w.visible), [widgets]);

  const rglLayout = useMemo<RglLayout>(
    () =>
      visibleWidgets.map((w) => ({
        i: w.id,
        x: w.x,
        y: w.y,
        w: w.w,
        h: w.h,
        minW: 5,
        minH: 5,
        static: Boolean(w.locked),
      })),
    [visibleWidgets],
  );

  const { helperRowCount, maxWidgetBottomPx } = useMemo(() => {
    const maxRow = visibleWidgets.reduce((acc, w) => Math.max(acc, w.y + w.h), 0);
    const bottomPx =
      maxRow > 0 ? maxRow * GRID_ROW_HEIGHT + Math.max(0, maxRow - 1) * GRID_MARGIN : 0;
    return {
      helperRowCount: Math.max(24, maxRow + 4),
      maxWidgetBottomPx: bottomPx,
    };
  }, [visibleWidgets]);

  const handleLayoutChange = (nextLayout: RglLayout) => {
    if (!isEditing) return;
    const byId = new Map(nextLayout.map((item) => [item.i, item]));
    let changed = false;
    const updated = widgets.map((w) => {
      const hit = byId.get(w.id);
      if (!hit) return w;
      if (hit.x !== w.x || hit.y !== w.y || hit.w !== w.w || hit.h !== w.h) {
        changed = true;
        return { ...w, x: hit.x, y: hit.y, w: hit.w, h: hit.h, gridCols: 24 as const };
      }
      return w;
    });
    if (changed) setDashboardWidgets(updated);
  };

  const handleCaptureBookmark = async () => {
    const defaultName = `巡检视角 ${project.bookmarks.length + 1}`;
    const name = await promptDialog({
      title: '记录当前 3D 视角书签',
      message: '将当前 3D 视口角度保存为巡检书签，便于大屏演示一键切换。',
      defaultValue: defaultName,
      placeholder: '请输入视角书签名称',
      confirmText: '保存书签',
    });
    if (name === null) return;
    const trimmed = name.trim() || defaultName;
    window.dispatchEvent(new CustomEvent('studio:capture-bookmark', { detail: { name: trimmed } }));
    toast.success(`已保存视角书签「${trimmed}」`);
  };

  const handleSwitchTemplate = async (targetId: DashboardTemplateId, label: string) => {
    if (targetId === tpl) return;
    const confirmed = await confirmDialog({
      title: '切换大屏布局模板',
      message: `切换为「${label}」模板将覆盖当前画布的卡片排版布局，是否继续？`,
      confirmText: '确认切换',
    });
    if (!confirmed) return;
    setDashboardTemplate(targetId);
    toast.info(`已切换至「${label}」布局模板`);
  };

  const handleResetTemplateLayout = async () => {
    const currentLabel = DASHBOARD_TEMPLATES.find((item) => item.id === tpl)?.label ?? '当前';
    const confirmed = await confirmDialog({
      title: '恢复当前模板默认布局',
      message: `确定将大屏卡片恢复为「${currentLabel}」模板默认布局吗？当前的自定义位置与卡片增删将被覆盖。`,
      confirmText: '恢复默认',
      danger: true,
    });
    if (!confirmed) return;
    setDashboardWidgets(createWidgetsForTemplate(tpl));
    toast.success(`已恢复「${currentLabel}」模板默认布局`);
  };

  return (
    <div className="absolute inset-0 z-10 pointer-events-none flex p-2.5 gap-2.5 overflow-hidden">
      {mode === 'present' ? <WatermarkOverlay /> : null}
      {isEditing ? <DashboardLeftPanel /> : null}

      {/* 中区：顶部条 + 24 列透传自由网格 + 底部视角书签 */}
      <div className="flex-1 min-w-0 h-full flex flex-col justify-between gap-2 pointer-events-none">
        <div className="flex items-center justify-between gap-2 shrink-0 flex-wrap">
          {mode === 'present' ? (
            <div className="pointer-events-auto studio-glass rounded-xl px-4 py-2 flex items-center gap-3 shadow-xl">
              <span
                className={`w-2 h-2 rounded-full animate-pulse ${
                  dataFeedMode === 'bridge'
                    ? bridgeStatus.connected && bridgeStatus.packetCount > 0
                      ? 'bg-emerald-400'
                      : 'bg-amber-400'
                    : 'bg-emerald-400'
                }`}
              />
              <span className="text-sm font-bold tracking-wide text-text-primary">{project.name}</span>
              {project.stationCode ? (
                <span className="text-[11px] px-1.5 py-0.5 rounded bg-accent-soft text-accent font-mono">
                  {project.stationCode}
                </span>
              ) : null}
              <span className="text-xs text-text-muted font-mono">
                {dataFeedMode === 'bridge'
                  ? bridgeStatus.packetCount > 0
                    ? `SCADA 桥接实时 · ${bridgeStatus.packetCount} 帧`
                    : 'SCADA 桥接就绪 · 等待宿主推流'
                  : dataFeedMode === 'direct'
                    ? '外部直连监视 · 只读'
                    : '3D 数字孪生实时监视 · 只读'}
              </span>
            </div>
          ) : (
            <div className="pointer-events-auto studio-glass rounded-xl px-2.5 py-1.5 flex items-center gap-1 shadow-xl flex-wrap">
              <Layout className="w-3.5 h-3.5 text-accent" />
              {DASHBOARD_TEMPLATES.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => void handleSwitchTemplate(t.id, t.label)}
                  className={`px-2 py-1 rounded-md text-xs transition ${
                    tpl === t.id
                      ? 'bg-accent text-accent-fg font-semibold'
                      : 'text-text-secondary hover:text-text-primary hover:bg-bg-hover'
                  }`}
                >
                  {t.label}
                </button>
              ))}
              <div className="w-px h-4 bg-border-subtle mx-0.5" />
              <button
                type="button"
                onClick={() => setDataSourceModalOpen(true)}
                className="px-2 py-1 rounded-md text-xs text-text-secondary hover:text-accent hover:bg-bg-hover flex items-center gap-1 transition"
                title="配置 SCADA HTTP / WebSocket 外部数据源"
              >
                <Database className="w-3.5 h-3.5 text-accent" /> 数据源
              </button>
              <button
                type="button"
                onClick={toggleDashboardSceneLock}
                className={`px-2 py-1 rounded-md text-xs flex items-center gap-1 transition ${
                  dashboardSceneLock
                    ? 'bg-amber-500/20 text-amber-300 border border-amber-400/50'
                    : 'text-text-secondary hover:text-text-primary hover:bg-bg-hover'
                }`}
                title="锁定底层 3D 视角，防止拖放卡片时误转动"
              >
                {dashboardSceneLock ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
                <span>{dashboardSceneLock ? '3D已锁' : '锁3D'}</span>
              </button>
              <button
                type="button"
                onClick={() => setShowHelperGrid((v) => !v)}
                aria-pressed={showHelperGrid}
                className={`px-2 py-1 rounded-md text-xs flex items-center gap-1 transition ${
                  showHelperGrid
                    ? 'bg-accent-soft text-accent border border-border-strong font-medium'
                    : 'text-text-secondary hover:text-text-primary hover:bg-bg-hover'
                }`}
                title="显示或隐藏 24 列大屏对齐辅助网格线"
              >
                <Grid3x3 className="w-3.5 h-3.5" />
                <span>辅助网格</span>
              </button>
              <button
                type="button"
                onClick={() => void handleResetTemplateLayout()}
                title="恢复当前模板默认布局"
                className="p-1 rounded text-text-muted hover:text-text-primary hover:bg-bg-hover"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          <div className="pointer-events-auto flex items-center gap-1.5">
            {dataFeedMode !== 'bridge' && !(runtimeLockedPreview && mode === 'present') ? (
              <button
                type="button"
                onClick={toggleSim}
                className="studio-glass px-2.5 py-1.5 rounded-lg text-xs text-text-secondary hover:text-text-primary flex items-center gap-1.5 shadow-lg"
              >
                {simRunning ? (
                  <>
                    <Pause className="w-3.5 h-3.5 text-accent" /> 仿真运行中
                  </>
                ) : (
                  <>
                    <Play className="w-3.5 h-3.5 text-amber-400" /> 仿真暂停
                  </>
                )}
              </button>
            ) : null}

            {mode === 'present' ? (
              runtimeLockedPreview ? null : (
                <button
                  type="button"
                  onClick={() => setMode('dashboard')}
                  className="studio-glass px-3 py-1.5 rounded-lg text-xs text-text-primary hover:bg-bg-hover flex items-center gap-1.5 shadow-lg"
                >
                  <Minimize2 className="w-3.5 h-3.5 text-accent" /> 退出演示
                </button>
              )
            ) : (
              <button
                type="button"
                onClick={() => setMode('studio')}
                className="studio-glass px-3 py-1.5 rounded-lg text-xs text-text-primary hover:bg-bg-hover flex items-center gap-1.5 shadow-lg"
              >
                <Sliders className="w-3.5 h-3.5 text-accent" /> 返回 3D 搭建
              </button>
            )}
          </div>
        </div>

        {/* 中部 24 列自由拖拽网格（空白处透传 3D 操作） */}
        <div
          ref={containerRef as RefObject<HTMLDivElement>}
          onClick={(e) => {
            if (isEditing && e.target === e.currentTarget) {
              setSelectedWidgetId(null);
            }
          }}
          className="flex-1 min-h-0 relative overflow-y-auto overflow-x-hidden"
        >
          {/* 24 列对齐辅助参考线覆盖层（完全透传鼠标事件至底层 3D 画布） */}
          {isEditing && showHelperGrid && mounted ? (
            <div
              aria-hidden="true"
              className="pointer-events-none select-none absolute top-0 left-0 z-0 overflow-hidden"
              style={{
                width: `${width}px`,
                minHeight: '100%',
                height: maxWidgetBottomPx > 0 ? `${maxWidgetBottomPx}px` : '100%',
              }}
            >
              {/* 24 列纵向列道（精确匹配 cols: 24, marginX: 10） */}
              <div
                className="absolute inset-0 grid"
                style={{
                  gridTemplateColumns: `repeat(${GRID_COLS}, minmax(0, 1fr))`,
                  columnGap: `${GRID_MARGIN}px`,
                }}
              >
                {HELPER_GRID_COL_INDICES.map((colIdx) => {
                  const isMajorLeft = colIdx % 6 === 0;
                  const isMajorRight = (colIdx + 1) % 6 === 0;
                  return (
                    <div
                      key={colIdx}
                      className="h-full rounded-[3px] border-x border-dashed"
                      style={{
                        backgroundColor: 'var(--accent-soft)',
                        borderLeftColor: isMajorLeft ? 'var(--border-strong)' : 'var(--border-subtle)',
                        borderRightColor: isMajorRight ? 'var(--border-strong)' : 'var(--border-subtle)',
                      }}
                    >
                      {colIdx === 0 || colIdx === 6 || colIdx === 12 || colIdx === 18 || colIdx === 23 ? (
                        <span className="block text-[9px] font-mono text-text-muted/70 text-center pt-0.5 leading-none">
                          {colIdx + 1}
                        </span>
                      ) : null}
                    </div>
                  );
                })}
              </div>

              {/* 水平行基准线（精确匹配 rowHeight: 34, marginY: 10） */}
              <div
                className="absolute top-0 left-0 right-0 grid"
                style={{
                  gridAutoRows: `${GRID_ROW_HEIGHT}px`,
                  rowGap: `${GRID_MARGIN}px`,
                }}
              >
                {Array.from({ length: helperRowCount }, (_, rowIdx) => (
                  <div
                    key={rowIdx}
                    className="w-full border-y border-dashed"
                    style={{
                      borderColor: 'var(--border-subtle)',
                    }}
                  />
                ))}
              </div>
            </div>
          ) : null}

          {mounted && visibleWidgets.length > 0 ? (
            <GridLayout
              className="dashboard-rgl relative z-[1]"
              width={width}
              layout={rglLayout}
              compactor={noCompactor}
              gridConfig={{
                cols: GRID_COLS,
                rowHeight: GRID_ROW_HEIGHT,
                margin: [GRID_MARGIN, GRID_MARGIN],
                containerPadding: [0, 0],
              }}
              dragConfig={{
                enabled: isEditing,
                handle: '.rgl-drag-handle',
              }}
              resizeConfig={{
                enabled: isEditing,
              }}
              onLayoutChange={handleLayoutChange}
            >
              {visibleWidgets.map((w) => {
                const isSel = isEditing && selectedWidgetId === w.id;
                const cs = w.cardStyle;
                const boxStyle = {
                  backgroundColor: cs?.background || undefined,
                  borderColor: cs?.borderColor || undefined,
                  borderRadius: cs?.borderRadius !== undefined ? `${cs.borderRadius}px` : undefined,
                  backdropFilter: cs?.blurPx !== undefined ? `blur(${cs.blurPx}px)` : undefined,
                };
                return (
                  <div
                    key={w.id}
                    data-drop-widget-id={w.id}
                    onClick={() => {
                      if (isEditing) {
                        setSelectedWidgetId(w.id);
                      } else if (w.sceneBinding?.clickAction && w.sceneBinding.clickAction.type !== 'none') {
                        dispatchSceneAction(w.sceneBinding.clickAction);
                      } else if (w.sceneBinding?.targetNodeId) {
                        dispatchSceneAction({ type: 'focus-node', nodeId: w.sceneBinding.targetNodeId });
                      }
                    }}
                    style={boxStyle}
                    className={`studio-glass rounded-xl flex flex-col overflow-hidden shadow-xl transition ${
                      isSel
                        ? 'ring-2 ring-accent border-border-strong'
                        : isEditing
                          ? 'border-border-strong/60 hover:border-border-strong'
                          : 'border-border-subtle'
                    }`}
                  >
                    {w.showHeader !== false || isEditing ? (
                      <div
                        className={`h-7 px-2.5 border-b border-border-subtle flex items-center justify-between shrink-0 ${
                          isEditing ? 'rgl-drag-handle cursor-grab active:cursor-grabbing bg-bg-elevated' : ''
                        }`}
                      >
                        <div className="flex items-center gap-1.5 min-w-0">
                          {isEditing ? <GripHorizontal className="w-3.5 h-3.5 text-text-muted shrink-0" /> : null}
                          <span className="text-[11px] font-semibold text-accent truncate">{w.title}</span>
                        </div>
                        {isEditing ? (
                          <div className="flex items-center gap-0.5">
                            {w.locked ? <Lock className="w-3 h-3 text-amber-400 mr-0.5" /> : null}
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                updateDashboardWidget(w.id, { visible: false }, true);
                              }}
                              className="p-0.5 rounded text-text-muted hover:text-text-primary"
                              title="隐藏此卡片"
                            >
                              <EyeOff className="w-3 h-3" />
                            </button>
                          </div>
                        ) : null}
                      </div>
                    ) : null}
                    <div className="flex-1 min-h-0 p-2.5 overflow-y-auto overflow-x-hidden">
                      <WidgetRenderer widget={w} isEditing={isEditing} />
                    </div>
                  </div>
                );
              })}
            </GridLayout>
          ) : isEditing ? (
            <div className="pointer-events-none relative z-[1] h-full flex items-center justify-center">
              <div className="studio-glass px-4 py-2 rounded-full text-xs text-text-muted border border-border-subtle">
                从左侧「物料」或「模板」库添加大屏卡片
              </div>
            </div>
          ) : null}
        </div>

        {/* 底部居中：视角书签巡检条 */}
        {!runtimeHideChrome ? (
          <div className="flex justify-center shrink-0">
            <div className="pointer-events-auto studio-glass rounded-full px-3 py-1 flex items-center gap-1.5 shadow-xl max-w-full overflow-x-auto whitespace-nowrap">
            <Camera className="w-3.5 h-3.5 text-accent ml-1 shrink-0" />
            <span className="text-[11px] text-text-muted mr-1 shrink-0">视角巡检:</span>
            <button
              type="button"
              onClick={() => triggerCameraView('iso')}
              className="px-2 py-0.5 rounded-full text-xs text-text-secondary hover:text-text-primary hover:bg-bg-hover transition shrink-0"
            >
              默认全局
            </button>
            {project.bookmarks.map((bm) => (
              <div key={bm.id} className="flex items-center group shrink-0">
                <button
                  type="button"
                  onClick={() => triggerBookmark(bm)}
                  className="px-2 py-0.5 rounded-full text-xs text-text-secondary hover:text-text-primary hover:bg-bg-hover transition"
                >
                  {bm.name}
                </button>
                {isEditing ? (
                  <button
                    type="button"
                    onClick={() => removeBookmark(bm.id)}
                    className="p-0.5 rounded-full text-text-muted hover:text-red-400 opacity-0 group-hover:opacity-100 transition"
                    title="删除书签"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                ) : null}
              </div>
            ))}
            {isEditing ? (
              <button
                type="button"
                onClick={() => void handleCaptureBookmark()}
                className="ml-1 px-2.5 py-0.5 rounded-full bg-accent-soft border border-border-strong text-xs text-accent flex items-center gap-1 hover:bg-accent hover:text-accent-fg transition shrink-0"
                title="将当前 3D 视口角度保存为巡检书签"
              >
                <Plus className="w-3 h-3" /> 记录当前视角
              </button>
            ) : null}
            </div>
          </div>
        ) : null}
      </div>

      {isEditing ? <DashboardInspector /> : null}
    </div>
  );
};

export default DashboardOverlay;
