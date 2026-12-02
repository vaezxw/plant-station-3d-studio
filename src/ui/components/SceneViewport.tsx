import { useEffect, useRef, useState, type FC } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  Copy,
  Crosshair,
  Eye,
  EyeOff,
  Grid,
  Lock,
  Play,
  RefreshCw,
  RotateCcw,
  RotateCw,
  Scissors,
  Sparkles,
  Trash2,
  Unlock,
} from 'lucide-react';
import { getCatalogItem, type CatalogKind } from '../../domain/catalog';
import type { SceneNode, StudioMode } from '../../domain/schema';
import { preloadAllAssets, subscribeAssets } from '../../engine/AssetManager';
import { emitBridgeNodeClick } from '../../engine/ScadaBridge';
import {
  SceneCore,
  type ContextPickTarget,
  type DragFeedback,
  type PerfStats,
  type ViewportSafeInsets,
} from '../../engine/SceneCore';
import { getEffectiveTheme, useEditorStore, useEffectiveTheme } from '../../store/useEditorStore';
import { toast } from '../../store/useFeedbackStore';
import { usePreferencesStore } from '../../store/usePreferencesStore';
import { useProjectStore } from '../../store/useProjectStore';
import { useTelemetryStore } from '../../store/useTelemetryStore';

function getStudioSafeInsets(
  mode: StudioMode,
  leftPanelOpen: boolean,
  rightPanelOpen: boolean,
): ViewportSafeInsets {
  if (mode !== 'studio') return { left: 0, right: 0 };
  const isXl =
    typeof window !== 'undefined' && window.matchMedia('(min-width: 1280px)').matches;
  const panelFootprint = isXl ? 308 : 276;
  return {
    left: leftPanelOpen ? panelFootprint : 0,
    right: rightPanelOpen ? panelFootprint : 0,
  };
}

const SceneViewport: FC = () => {
  const hostRef = useRef<HTMLDivElement>(null);
  const coreRef = useRef<SceneCore | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [dragInfo, setDragInfo] = useState<DragFeedback | null>(null);
  const [webglLost, setWebglLost] = useState(false);
  const [perfStats, setPerfStats] = useState<PerfStats | null>(null);
  const [contextMenu, setContextMenu] = useState<ContextPickTarget | null>(null);
  const [viewportWidth, setViewportWidth] = useState<number>(() =>
    typeof window !== 'undefined' ? window.innerWidth : 1440,
  );

  const nodes = useProjectStore((s) => s.project.nodes);
  const pipes = useProjectStore((s) => s.project.pipes);
  const groundConfig = useProjectStore((s) => s.project.ground);
  const updateNode = useProjectStore((s) => s.updateNode);
  const duplicateNode = useProjectStore((s) => s.duplicateNode);
  const removeNode = useProjectStore((s) => s.removeNode);
  const removePipe = useProjectStore((s) => s.removePipe);

  const mode = useEditorStore((s) => s.mode);
  const tool = useEditorStore((s) => s.tool);
  const selectedNodeId = useEditorStore((s) => s.selectedNodeId);
  const selectedPipeId = useEditorStore((s) => s.selectedPipeId);
  const valueMap = useTelemetryStore((s) => s.valueMap);
  const snapEnabled = useEditorStore((s) => s.snapEnabled);
  const snapStep = useEditorStore((s) => s.snapStep);
  const canvasLocked = useEditorStore((s) => s.canvasLocked);
  const showLabels = useEditorStore((s) => s.showLabels);
  const showGrid = useEditorStore((s) => s.showGrid);
  const leftPanelOpen = useEditorStore((s) => s.leftPanelOpen);
  const rightPanelOpen = useEditorStore((s) => s.rightPanelOpen);
  const activeTheme = useEffectiveTheme();
  const cameraCommand = useEditorStore((s) => s.cameraCommand);
  const sceneActionCommand = useEditorStore((s) => s.sceneActionCommand);
  const dashboardSceneLock = useEditorStore((s) => s.dashboardSceneLock);
  const draggingCatalogKind = useEditorStore((s) => s.draggingCatalogKind);
  const turbojetUi = useEditorStore((s) => s.turbojetUi);
  const renderPrefs = usePreferencesStore((s) => s.prefs);

  const setSelectedNodeId = useEditorStore((s) => s.setSelectedNodeId);
  const setSelectedPipeId = useEditorStore((s) => s.setSelectedPipeId);
  const toggleCanvasLock = useEditorStore((s) => s.toggleCanvasLock);
  const toggleLabels = useEditorStore((s) => s.toggleLabels);
  const toggleGrid = useEditorStore((s) => s.toggleGrid);
  const triggerCameraView = useEditorStore((s) => s.triggerCameraView);
  const setTurbojetUi = useEditorStore((s) => s.setTurbojetUi);

  useEffect(() => {
    preloadAllAssets();
  }, []);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const initTheme = getEffectiveTheme();
    const initEd = useEditorStore.getState();

    const core = new SceneCore(
      host,
      initTheme.scene3d,
      {
        onSelectNode: (nodeId, partLabel) => {
          setSelectedNodeId(nodeId);
          if (!nodeId) {
            setTurbojetUi(null);
            return;
          }
          const node = useProjectStore.getState().project.nodes.find((n) => n.id === nodeId);
          if (node) {
            emitBridgeNodeClick(node, partLabel);
          }
          if (node?.kind === 'TURBOJET') {
            const rig = core.getTurbojetRig(nodeId);
            const st = rig?.getState();
            setTurbojetUi({
              nodeId,
              spin: st?.spin ?? false,
              explode: st?.explode ?? false,
              cutaway: st?.cutaway ?? false,
              partLabel: partLabel ?? rig?.selected()?.labelZh ?? null,
            });
          } else {
            setTurbojetUi(null);
          }
        },
        onSelectPipe: (pipeId) => {
          setSelectedPipeId(pipeId);
        },
        onPipeConnect: (fromNodeId, fromPort, toNodeId, toPort) => {
          const medium = useEditorStore.getState().pipeMedium;
          const created = useProjectStore.getState().addPipe({
            fromNodeId,
            fromPort,
            toNodeId,
            toPort,
            medium,
            diameterMm: medium === 'hose' ? 50 : 100,
            flow:
              medium === 'hose'
                ? { enabled: true, mode: '3d-arrow', direction: 'forward', speed: 1.0 }
                : undefined,
          });
          setSelectedPipeId(created.id);
        },
        onTransformCommit: (nodeId, pos, rot, scale) => {
          updateNode(nodeId, { position: pos, rotation: rot, scale }, true);
        },
        onDragMove: (info) => {
          setDragInfo(info);
        },
        onContextMenuPick: (target) => {
          if (!target) {
            setContextMenu(null);
            return;
          }
          if (target.kind === 'node') {
            setSelectedNodeId(target.id);
          } else {
            setSelectedPipeId(target.id);
          }
          setContextMenu(target);
        },
        onContextLostChange: (lost) => {
          setWebglLost(lost);
        },
        onPerfSample: (stats) => {
          setPerfStats(stats);
        },
      },
      {
        safeInsets: getStudioSafeInsets(initEd.mode, initEd.leftPanelOpen, initEd.rightPanelOpen),
      },
    );
    coreRef.current = core;
    const initPrefs = usePreferencesStore.getState().prefs;
    core.applyRenderSettings({
      maxDpr: initPrefs.maxDpr,
      shadowsEnabled: initPrefs.shadowsEnabled,
      exposure: initPrefs.exposure,
    });
    core.setPerfMonitoring(initPrefs.showPerfStats);
    (
      window as unknown as { __plantStudioCaptureThumbnail?: () => string | undefined }
    ).__plantStudioCaptureThumbnail = () => core.captureThumbnailDataUrl(480);
    core.applyGroundConfig(useProjectStore.getState().project.ground);
    core.setTelemetryMap(useTelemetryStore.getState().valueMap);
    core.syncNodes(useProjectStore.getState().project.nodes);
    core.syncPipes(useProjectStore.getState().project.pipes);
    core.setSelectedNode(useEditorStore.getState().selectedNodeId);
    core.setSelectedPipe(useEditorStore.getState().selectedPipeId);

    const unsubAssets = subscribeAssets(() => {
      core.syncNodes(useProjectStore.getState().project.nodes);
      core.syncPipes(useProjectStore.getState().project.pipes);
    });

    const onExportGlb = () => {
      const name = useProjectStore.getState().project.name || 'plant-station';
      void core.exportPlantGlb(name);
    };
    const onCaptureBookmark = (ev: Event) => {
      const ce = ev as CustomEvent<{ name?: string }>;
      const pose = core.getCameraPose();
      useProjectStore
        .getState()
        .addBookmark(ce.detail?.name ?? '', pose.position, pose.target);
    };
    window.addEventListener('studio:export-glb', onExportGlb);
    window.addEventListener('studio:capture-bookmark', onCaptureBookmark);

    const onCustomDrop = (e: Event) => {
      const ce = e as CustomEvent<{ kind: CatalogKind; clientX: number; clientY: number }>;
      const detail = ce.detail;
      core.clearDragGhost();
      if (!detail || useEditorStore.getState().canvasLocked) return;
      const itemKind = detail.kind;
      const placeY = getCatalogItem(itemKind)?.placeY ?? 0;
      const pos = core.projectClientToGround(detail.clientX, detail.clientY, placeY);
      if (!pos) return;
      const created = useProjectStore.getState().addNodeFromCatalog(itemKind, pos);
      setSelectedNodeId(created.id);
    };
    window.addEventListener('studio:drop-catalog', onCustomDrop);

    return () => {
      delete (
        window as unknown as { __plantStudioCaptureThumbnail?: () => string | undefined }
      ).__plantStudioCaptureThumbnail;
      window.removeEventListener('studio:capture-bookmark', onCaptureBookmark);
      window.removeEventListener('studio:export-glb', onExportGlb);
      window.removeEventListener('studio:drop-catalog', onCustomDrop);
      unsubAssets();
      core.dispose();
      coreRef.current = null;
    };
  }, [setSelectedNodeId, setSelectedPipeId, setTurbojetUi, updateNode]);

  useEffect(() => {
    coreRef.current?.syncNodes(nodes);
  }, [nodes]);

  useEffect(() => {
    coreRef.current?.syncPipes(pipes);
  }, [pipes]);

  useEffect(() => {
    coreRef.current?.applyGroundConfig(groundConfig);
  }, [groundConfig]);

  useEffect(() => {
    coreRef.current?.setSelectedPipe(selectedPipeId);
  }, [selectedPipeId]);

  useEffect(() => {
    coreRef.current?.setTelemetryMap(valueMap);
  }, [valueMap]);

  useEffect(() => {
    coreRef.current?.applyRenderSettings({
      maxDpr: renderPrefs.maxDpr,
      shadowsEnabled: renderPrefs.shadowsEnabled,
      exposure: renderPrefs.exposure,
    });
  }, [renderPrefs.maxDpr, renderPrefs.shadowsEnabled, renderPrefs.exposure]);

  useEffect(() => {
    coreRef.current?.setPerfMonitoring(renderPrefs.showPerfStats);
  }, [renderPrefs.showPerfStats]);

  useEffect(() => {
    coreRef.current?.setOrbitLocked(mode === 'dashboard' && dashboardSceneLock);
  }, [mode, dashboardSceneLock]);

  useEffect(() => {
    if (!sceneActionCommand || !coreRef.current) return;
    const act = sceneActionCommand.action;
    if (act.type === 'focus-node') {
      setSelectedNodeId(act.nodeId);
      coreRef.current.setSelectedNode(act.nodeId);
      coreRef.current.applyCameraPreset('focus');
    } else if (act.type === 'fly-bookmark') {
      const bm = useProjectStore.getState().project.bookmarks.find((b) => b.id === act.bookmarkId);
      if (bm) coreRef.current.flyTo(bm.position, bm.target);
    } else if (act.type === 'highlight-section') {
      coreRef.current.highlightSection(act.section);
    } else if (act.type === 'highlight-pipe') {
      setSelectedPipeId(act.pipeId);
    } else if (act.type === 'toggle-turbojet') {
      const rig = coreRef.current.getTurbojetRig(act.nodeId);
      if (rig) {
        const st = rig.getState();
        if (act.mode === 'spin') rig.setSpin(!st.spin);
        else if (act.mode === 'explode') rig.setExplode(!st.explode);
        else if (act.mode === 'cutaway') rig.setCutaway(!st.cutaway);
        setSelectedNodeId(act.nodeId);
      }
    }
  }, [sceneActionCommand, setSelectedNodeId, setSelectedPipeId]);

  useEffect(() => {
    coreRef.current?.setInteractive(mode === 'studio');
  }, [mode]);

  useEffect(() => {
    coreRef.current?.setTool(tool);
  }, [tool]);

  useEffect(() => {
    coreRef.current?.setSelectedNode(selectedNodeId);
    if (!selectedNodeId) {
      setTurbojetUi(null);
      return;
    }
    const node = nodes.find((n) => n.id === selectedNodeId);
    if (node?.kind === 'TURBOJET') {
      const rig = coreRef.current?.getTurbojetRig(selectedNodeId);
      const st = rig?.getState();
      setTurbojetUi({
        nodeId: selectedNodeId,
        spin: st?.spin ?? false,
        explode: st?.explode ?? false,
        cutaway: st?.cutaway ?? false,
        partLabel: rig?.selected()?.labelZh ?? null,
      });
    } else {
      setTurbojetUi(null);
    }
  }, [selectedNodeId, nodes, setTurbojetUi]);

  useEffect(() => {
    coreRef.current?.setSnap(snapEnabled, snapStep);
  }, [snapEnabled, snapStep]);

  useEffect(() => {
    coreRef.current?.setCanvasLocked(canvasLocked);
  }, [canvasLocked]);

  useEffect(() => {
    coreRef.current?.setLabelsVisible(showLabels);
  }, [showLabels]);

  useEffect(() => {
    coreRef.current?.setGridVisible(showGrid);
  }, [showGrid]);

  useEffect(() => {
    coreRef.current?.applyTheme(activeTheme.scene3d);
  }, [activeTheme]);

  useEffect(() => {
    if (!cameraCommand) return;
    if (cameraCommand.bookmark) {
      coreRef.current?.flyTo(cameraCommand.bookmark.position, cameraCommand.bookmark.target);
    } else if (cameraCommand.view) {
      coreRef.current?.applyCameraPreset(cameraCommand.view);
    }
  }, [cameraCommand]);

  useEffect(() => {
    const syncInsets = () => {
      const insets = getStudioSafeInsets(mode, leftPanelOpen, rightPanelOpen);
      coreRef.current?.setSafeInsets(insets.left, insets.right);
      setViewportWidth(window.innerWidth);
    };
    syncInsets();
    window.addEventListener('resize', syncInsets);
    return () => window.removeEventListener('resize', syncInsets);
  }, [mode, leftPanelOpen, rightPanelOpen]);

  useEffect(() => {
    if (mode !== 'studio') {
      setContextMenu(null);
    }
  }, [mode]);

  useEffect(() => {
    if (!contextMenu) return;
    const close = () => setContextMenu(null);
    const onPointerDown = (e: PointerEvent) => {
      if (menuRef.current?.contains(e.target as Node)) return;
      close();
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', close);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('resize', close);
    };
  }, [contextMenu]);

  useEffect(() => {
    if (!draggingCatalogKind) {
      coreRef.current?.clearDragGhost();
      return;
    }
    const onMove = (e: PointerEvent) => {
      const under = document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null;
      if (under?.closest('[data-studio-panel]')) {
        coreRef.current?.clearDragGhost();
        return;
      }
      coreRef.current?.updateDragGhost(e.clientX, e.clientY, draggingCatalogKind);
    };
    window.addEventListener('pointermove', onMove);
    return () => {
      window.removeEventListener('pointermove', onMove);
      coreRef.current?.clearDragGhost();
    };
  }, [draggingCatalogKind]);

  const selectedNode = nodes.find((n) => n.id === selectedNodeId);
  const rotateNodeBy = (targetNode: SceneNode, deg: number) => {
    if (canvasLocked || targetNode.locked) return;
    const rad = (deg * Math.PI) / 180;
    const [rx, ry, rz] = targetNode.rotation;
    updateNode(
      targetNode.id,
      { rotation: [rx, Number((ry + rad).toFixed(4)), rz] },
      true,
    );
  };
  const rotateSelectedBy = (deg: number) => {
    if (!selectedNode) return;
    rotateNodeBy(selectedNode, deg);
  };

  const contextNode =
    contextMenu?.kind === 'node' ? nodes.find((n) => n.id === contextMenu.id) ?? null : null;
  const contextPipe =
    contextMenu?.kind === 'pipe' ? pipes.find((p) => p.id === contextMenu.id) ?? null : null;
  const contextPipeLabel = contextPipe
    ? `${nodes.find((n) => n.id === contextPipe.fromNodeId)?.tag ?? contextPipe.fromNodeId} → ${nodes.find((n) => n.id === contextPipe.toNodeId)?.tag ?? contextPipe.toNodeId}`
    : '';

  const isXl = viewportWidth >= 1280;
  const leftOffsetPx = mode === 'studio' && leftPanelOpen ? (isXl ? 308 : 276) : 12;
  const stackMicroBarAboveCapsule =
    mode === 'studio' && leftPanelOpen && rightPanelOpen && viewportWidth < 1420;

  const hudLeftClass =
    mode === 'studio' && leftPanelOpen ? 'left-[276px] xl:left-[308px]' : 'left-3';
  const hudRightClass =
    mode === 'studio' && rightPanelOpen ? 'right-[276px] xl:right-[308px]' : 'right-3';
  const topSafePadClass =
    mode === 'studio'
      ? `${!leftPanelOpen ? 'pl-24' : ''} ${!rightPanelOpen ? 'pr-24' : ''}`
      : '';

  return (
    <div className="relative w-full h-full overflow-hidden select-none">
      <div ref={hostRef} className="w-full h-full" />

      {webglLost ? (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-bg-canvas/85 backdrop-blur-md p-4">
          <div className="studio-glass rounded-2xl border border-border-strong p-6 max-w-sm w-full text-center shadow-2xl space-y-3">
            <div className="w-10 h-10 rounded-full bg-amber-500/15 border border-amber-500/40 text-amber-400 flex items-center justify-center mx-auto">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div className="text-sm font-semibold text-text-primary">
              3D 渲染上下文已暂停，正在等待恢复
            </div>
            <p className="text-xs text-text-muted leading-relaxed">
              显卡驱动重置或标签页长期休眠可能触发 WebGL 上下文挂起。若长时间未自动恢复，可手动重载工作区。
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-accent text-accent-fg text-xs font-semibold hover:opacity-90 transition"
            >
              <RefreshCw className="w-3.5 h-3.5" /> 手动重载页面
            </button>
          </div>
        </div>
      ) : null}

      {mode === 'studio' ? (
        <div
          style={{ left: leftOffsetPx }}
          className={`pointer-events-none absolute ${
            stackMicroBarAboveCapsule ? 'bottom-12' : 'bottom-3'
          } z-10 studio-glass rounded-full px-2.5 py-1 text-[10px] font-mono text-text-muted border border-border-subtle/80 shadow-md whitespace-nowrap transition-[left,bottom] duration-150`}
        >
          {nodes.length} 设备 · {pipes.length} 管线 · 吸附 {snapEnabled ? `${snapStep}m` : '关'}
          {renderPrefs.showPerfStats && perfStats ? (
            <span className="text-accent">
              {' '}
              · {perfStats.fps} FPS · {perfStats.calls} DC
            </span>
          ) : null}
        </div>
      ) : null}

      <div
        className={`pointer-events-none absolute top-3 bottom-3 ${hudLeftClass} ${hudRightClass} z-10 flex flex-col justify-between items-center transition-[left,right] duration-150`}
      >
        <div className={`w-full flex flex-col items-center gap-2 ${topSafePadClass}`}>
          {mode === 'studio' && canvasLocked ? (
            <div className="pointer-events-auto studio-glass rounded-full px-3.5 py-1 text-xs text-amber-300 border border-amber-400/50 shadow-lg whitespace-nowrap flex items-center gap-1.5 max-w-full">
              <Lock className="w-3.5 h-3.5 shrink-0" /> 画布已锁定 · 仅可旋转缩放整体预览（点击底部解锁）
            </div>
          ) : mode === 'studio' && dragInfo ? (
            <div className="studio-glass rounded-full px-3.5 py-1 text-xs font-mono text-text-primary border border-border-strong shadow-lg whitespace-nowrap flex items-center gap-2 max-w-full">
              <span className="text-accent font-semibold">{dragInfo.tag}</span>
              <span>
                X: {dragInfo.x.toFixed(2)}m · Z: {dragInfo.z.toFixed(2)}m
              </span>
              {dragInfo.portSnap ? (
                <span className="text-emerald-400 font-sans font-medium">
                  · 已吸合接口 {dragInfo.portSnap.fromPort} ⇄ {dragInfo.portSnap.toTag} ({dragInfo.portSnap.toPort})
                </span>
              ) : dragInfo.alignedX || dragInfo.alignedZ ? (
                <span className="text-emerald-400">· 已磁吸对齐</span>
              ) : null}
            </div>
          ) : mode === 'studio' && tool === 'pipe' ? (
            <div className="studio-glass rounded-full px-3.5 py-1 text-xs text-accent border border-border-strong shadow-lg whitespace-nowrap max-w-full truncate">
              连管模式：依次点击两台设备的青色管口球标，自动连接管路或真兰黄色波纹软管
            </div>
          ) : null}

          {/* 涡喷设备上下文交互胶囊（仅选中涡喷总成时出现） */}
          {turbojetUi ? (
            <div className="pointer-events-auto studio-glass rounded-full px-3 py-1.5 flex items-center gap-2 shadow-lg max-w-full overflow-x-auto whitespace-nowrap">
              <span className="text-xs font-medium text-accent px-1">
                透平拆解控制{turbojetUi.partLabel ? ` · ${turbojetUi.partLabel}` : ''}
              </span>
              <button
                type="button"
                onClick={() => {
                  const rig = coreRef.current?.getTurbojetRig(turbojetUi.nodeId);
                  if (!rig) return;
                  const next = !turbojetUi.spin;
                  rig.setSpin(next);
                  setTurbojetUi({ ...turbojetUi, spin: next });
                }}
                className={`px-2.5 py-1 rounded-full text-xs flex items-center gap-1 transition ${
                  turbojetUi.spin
                    ? 'bg-accent text-accent-fg font-semibold'
                    : 'bg-bg-elevated text-text-secondary hover:text-text-primary'
                }`}
              >
                <Play className="w-3 h-3" /> 运转
              </button>
              <button
                type="button"
                onClick={() => {
                  const rig = coreRef.current?.getTurbojetRig(turbojetUi.nodeId);
                  if (!rig) return;
                  const next = !turbojetUi.explode;
                  rig.setExplode(next);
                  setTurbojetUi({ ...turbojetUi, explode: next });
                }}
                className={`px-2.5 py-1 rounded-full text-xs flex items-center gap-1 transition ${
                  turbojetUi.explode
                    ? 'bg-accent text-accent-fg font-semibold'
                    : 'bg-bg-elevated text-text-secondary hover:text-text-primary'
                }`}
              >
                <Sparkles className="w-3 h-3" /> 爆炸
              </button>
              <button
                type="button"
                onClick={() => {
                  const rig = coreRef.current?.getTurbojetRig(turbojetUi.nodeId);
                  if (!rig) return;
                  const next = !turbojetUi.cutaway;
                  rig.setCutaway(next);
                  setTurbojetUi({ ...turbojetUi, cutaway: next });
                }}
                className={`px-2.5 py-1 rounded-full text-xs flex items-center gap-1 transition ${
                  turbojetUi.cutaway
                    ? 'bg-accent text-accent-fg font-semibold'
                    : 'bg-bg-elevated text-text-secondary hover:text-text-primary'
                }`}
              >
                <Scissors className="w-3 h-3" /> 剖切
              </button>
              <button
                type="button"
                onClick={() => {
                  const rig = coreRef.current?.getTurbojetRig(turbojetUi.nodeId);
                  if (!rig) return;
                  rig.reset();
                  setTurbojetUi({
                    ...turbojetUi,
                    spin: false,
                    explode: false,
                    cutaway: false,
                    partLabel: null,
                  });
                }}
                className="px-2.5 py-1 rounded-full text-xs flex items-center gap-1 bg-bg-elevated text-text-secondary hover:text-text-primary"
              >
                <RotateCcw className="w-3 h-3" /> 复位
              </button>
            </div>
          ) : null}
        </div>

        {/* Studio 底部居中视口快捷胶囊 */}
        {mode === 'studio' ? (
          <div className="pointer-events-auto studio-glass rounded-full px-1.5 py-1 flex items-center gap-0.5 shadow-xl max-w-full overflow-x-auto whitespace-nowrap">
            <button
              type="button"
              onClick={() => triggerCameraView('iso')}
              className="px-1.5 xl:px-2 py-1 rounded-full text-[11px] text-text-secondary hover:text-text-primary hover:bg-bg-hover transition shrink-0"
            >
              等轴
            </button>
            <button
              type="button"
              onClick={() => triggerCameraView('top')}
              className="px-1.5 xl:px-2 py-1 rounded-full text-[11px] text-text-secondary hover:text-text-primary hover:bg-bg-hover transition shrink-0"
            >
              顶视
            </button>
            <button
              type="button"
              onClick={() => triggerCameraView('front')}
              className="px-1.5 xl:px-2 py-1 rounded-full text-[11px] text-text-secondary hover:text-text-primary hover:bg-bg-hover transition shrink-0"
            >
              正视
            </button>
            <button
              type="button"
              onClick={() => triggerCameraView('focus')}
              className="px-1.5 xl:px-2 py-1 rounded-full text-[11px] text-text-secondary hover:text-text-primary hover:bg-bg-hover transition flex items-center gap-1 shrink-0"
              title="聚焦选中设备 (F)"
            >
              <Crosshair className="w-3 h-3" /> 聚焦
            </button>
            {selectedNode && !selectedNode.locked && !canvasLocked ? (
              <>
                <div className="w-px h-3.5 bg-border-subtle mx-0.5 shrink-0" />
                <button
                  type="button"
                  onClick={() => rotateSelectedBy(-90)}
                  className="px-1.5 py-1 rounded-full text-[11px] text-text-secondary hover:text-text-primary hover:bg-bg-hover transition flex items-center gap-0.5 shrink-0"
                  title="向左旋转 90°"
                >
                  <RotateCcw className="w-3 h-3" /> -90°
                </button>
                <button
                  type="button"
                  onClick={() => rotateSelectedBy(90)}
                  className="px-1.5 py-1 rounded-full text-[11px] text-text-secondary hover:text-text-primary hover:bg-bg-hover transition flex items-center gap-0.5 shrink-0"
                  title="向右旋转 90°"
                >
                  <RotateCw className="w-3 h-3" /> +90°
                </button>
              </>
            ) : null}
            <div className="w-px h-3.5 bg-border-subtle mx-0.5 shrink-0" />
            <button
              type="button"
              onClick={toggleLabels}
              className={`px-1.5 xl:px-2 py-1 rounded-full text-[11px] flex items-center gap-1 transition shrink-0 ${
                showLabels ? 'text-accent bg-accent-soft' : 'text-text-muted hover:text-text-primary'
              }`}
            >
              {showLabels ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
              标牌
            </button>
            <button
              type="button"
              onClick={toggleGrid}
              className={`px-1.5 xl:px-2 py-1 rounded-full text-[11px] flex items-center gap-1 transition shrink-0 ${
                showGrid ? 'text-accent bg-accent-soft' : 'text-text-muted hover:text-text-primary'
              }`}
            >
              <Grid className="w-3 h-3" /> 网格
            </button>
            <div className="w-px h-3.5 bg-border-subtle mx-0.5 shrink-0" />
            <button
              type="button"
              onClick={toggleCanvasLock}
              title={canvasLocked ? '点击解锁画布编辑' : '锁定画布（禁止拖放移动设备，仅放大旋转整体预览）'}
              className={`px-2 py-1 rounded-full text-[11px] flex items-center gap-1 transition shrink-0 font-medium ${
                canvasLocked
                  ? 'bg-amber-500/25 text-amber-300 border border-amber-400/60'
                  : 'text-text-secondary hover:text-text-primary hover:bg-bg-hover'
              }`}
            >
              {canvasLocked ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
              <span>{canvasLocked ? '已锁定' : '锁定'}</span>
            </button>
          </div>
        ) : null}
      </div>

      {contextMenu && (contextNode || contextPipe)
        ? createPortal(
            <div
              ref={menuRef}
              onContextMenu={(e) => e.preventDefault()}
              style={{
                left: Math.min(contextMenu.clientX, Math.max(8, window.innerWidth - 216)),
                top: Math.min(
                  contextMenu.clientY,
                  Math.max(8, window.innerHeight - (contextNode ? 286 : 92)),
                ),
              }}
              className="fixed z-[130] w-52 rounded-xl border studio-popover py-1.5 text-xs text-text-primary select-none"
            >
              {contextNode ? (
                <>
                  <div className="px-3 py-1.5 border-b border-border-subtle/70 flex items-center justify-between gap-2">
                    <span className="font-mono font-semibold text-accent truncate">
                      {contextNode.tag}
                    </span>
                    <span className="text-[10px] text-text-muted truncate">
                      {contextNode.name}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedNodeId(contextNode.id);
                      coreRef.current?.setSelectedNode(contextNode.id);
                      coreRef.current?.applyCameraPreset('focus');
                      setContextMenu(null);
                    }}
                    className="w-full px-3 py-1.5 flex items-center justify-between hover:bg-bg-hover text-left transition"
                  >
                    <span className="flex items-center gap-2">
                      <Crosshair className="w-3.5 h-3.5 text-accent" /> 聚焦视角
                    </span>
                    <span className="text-[10px] font-mono text-text-muted">F</span>
                  </button>
                  <button
                    type="button"
                    disabled={canvasLocked || contextNode.locked}
                    onClick={() => {
                      rotateNodeBy(contextNode, -90);
                      setContextMenu(null);
                    }}
                    className="w-full px-3 py-1.5 flex items-center gap-2 hover:bg-bg-hover text-left transition disabled:opacity-40 disabled:pointer-events-none"
                  >
                    <RotateCcw className="w-3.5 h-3.5 text-text-secondary" /> 向左旋转 -90°
                  </button>
                  <button
                    type="button"
                    disabled={canvasLocked || contextNode.locked}
                    onClick={() => {
                      rotateNodeBy(contextNode, 90);
                      setContextMenu(null);
                    }}
                    className="w-full px-3 py-1.5 flex items-center gap-2 hover:bg-bg-hover text-left transition disabled:opacity-40 disabled:pointer-events-none"
                  >
                    <RotateCw className="w-3.5 h-3.5 text-text-secondary" /> 向右旋转 +90°
                  </button>
                  <button
                    type="button"
                    disabled={canvasLocked}
                    onClick={() => {
                      const copy = duplicateNode(contextNode.id);
                      if (copy) {
                        setSelectedNodeId(copy.id);
                        toast.success(`已创建副本 ${copy.tag}`);
                      }
                      setContextMenu(null);
                    }}
                    className="w-full px-3 py-1.5 flex items-center gap-2 hover:bg-bg-hover text-left transition disabled:opacity-40 disabled:pointer-events-none"
                  >
                    <Copy className="w-3.5 h-3.5 text-text-secondary" /> 复制设备
                  </button>
                  <button
                    type="button"
                    disabled={canvasLocked}
                    onClick={() => {
                      updateNode(contextNode.id, { locked: !contextNode.locked }, true);
                      setContextMenu(null);
                    }}
                    className="w-full px-3 py-1.5 flex items-center gap-2 hover:bg-bg-hover text-left transition disabled:opacity-40 disabled:pointer-events-none"
                  >
                    {contextNode.locked ? (
                      <>
                        <Unlock className="w-3.5 h-3.5 text-amber-400" /> 解锁位置
                      </>
                    ) : (
                      <>
                        <Lock className="w-3.5 h-3.5 text-text-secondary" /> 锁定位置
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    disabled={canvasLocked || contextNode.locked}
                    onClick={() => {
                      updateNode(contextNode.id, { visible: false }, true);
                      if (selectedNodeId === contextNode.id) setSelectedNodeId(null);
                      setContextMenu(null);
                    }}
                    className="w-full px-3 py-1.5 flex items-center gap-2 hover:bg-bg-hover text-left transition disabled:opacity-40 disabled:pointer-events-none"
                  >
                    <EyeOff className="w-3.5 h-3.5 text-text-secondary" /> 隐藏设备
                  </button>
                  <div className="my-1 border-t border-border-subtle/70" />
                  <button
                    type="button"
                    disabled={canvasLocked || contextNode.locked}
                    onClick={() => {
                      removeNode(contextNode.id);
                      if (selectedNodeId === contextNode.id) setSelectedNodeId(null);
                      setContextMenu(null);
                    }}
                    className="w-full px-3 py-1.5 flex items-center gap-2 text-rose-400 hover:bg-rose-500/15 text-left transition disabled:opacity-40 disabled:pointer-events-none"
                  >
                    <Trash2 className="w-3.5 h-3.5" /> 删除设备
                  </button>
                </>
              ) : contextPipe ? (
                <>
                  <div className="px-3 py-1.5 border-b border-border-subtle/70 text-[11px] font-mono text-text-secondary truncate">
                    管线 · {contextPipeLabel}
                  </div>
                  <button
                    type="button"
                    disabled={canvasLocked}
                    onClick={() => {
                      removePipe(contextPipe.id);
                      if (selectedPipeId === contextPipe.id) setSelectedPipeId(null);
                      setContextMenu(null);
                    }}
                    className="w-full px-3 py-1.5 flex items-center gap-2 text-rose-400 hover:bg-rose-500/15 text-left transition disabled:opacity-40 disabled:pointer-events-none"
                  >
                    <Trash2 className="w-3.5 h-3.5" /> 删除管线
                  </button>
                </>
              ) : null}
            </div>,
            document.body,
          )
        : null}
    </div>
  );
};

export default SceneViewport;
