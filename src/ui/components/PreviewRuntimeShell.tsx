import { useCallback, useEffect, useRef, useState, type FC } from 'react';
import { AlertTriangle, ArrowLeft, Loader2, Radio, RefreshCw, ShieldAlert } from 'lucide-react';
import { ScenePublishError } from '../../api/scenePublishClient';
import { navigateToWorkbenchUrl, type RuntimeEntryParams } from '../../domain/runtimeUrl';
import type { DataFeedMode, PublishedSceneRecord } from '../../domain/schema';
import { resolveProjectTheme } from '../../domain/themes';
import { DataSourceManager } from '../../engine/DataSourceManager';
import { startScadaBridge } from '../../engine/ScadaBridge';
import { useCardTemplateStore } from '../../store/useCardTemplateStore';
import { useEditorStore } from '../../store/useEditorStore';
import { usePreferencesStore } from '../../store/usePreferencesStore';
import { useProjectStore } from '../../store/useProjectStore';
import { usePublishStore } from '../../store/usePublishStore';
import { useRbacStore } from '../../store/useRbacStore';
import { useTelemetryStore } from '../../store/useTelemetryStore';
import DashboardOverlay from '../dashboard/DashboardOverlay';
import BrandLogoMark from './BrandLogoMark';
import SceneViewport from './SceneViewport';

type Props = {
  entry: RuntimeEntryParams;
};

function resolveEffectiveDataMode(entry: RuntimeEntryParams, rec: PublishedSceneRecord): DataFeedMode {
  if (entry.dataMode !== 'auto') return entry.dataMode;
  if (entry.embed === 'scada') return 'bridge';
  if (rec.embedDefaultDataMode !== 'auto') return rec.embedDefaultDataMode;
  const hasNonSimSource = (rec.schema.dataSources ?? []).some(
    (ds) => ds.enabled && ds.type !== 'builtin-sim',
  );
  return hasNonSimSource ? 'direct' : 'sim';
}

const PreviewRuntimeShell: FC<Props> = ({ entry }) => {
  const dsManagerRef = useRef<DataSourceManager | null>(null);
  const bridgeCleanupRef = useRef<(() => void) | null>(null);

  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [errorCode, setErrorCode] = useState<string>('');
  const [errorMessage, setErrorMessage] = useState<string>('');
  const [record, setRecord] = useState<PublishedSceneRecord | null>(null);

  const getPublishedScene = usePublishStore((s) => s.getPublishedScene);
  const hydrateTemplates = useCardTemplateStore((s) => s.hydrateTemplates);
  const stepSimulation = useTelemetryStore((s) => s.stepSimulation);
  const setRuntimePreviewFlags = useEditorStore((s) => s.setRuntimePreviewFlags);
  const setMode = useEditorStore((s) => s.setMode);
  const setRuntimeThemeOverride = useEditorStore((s) => s.setRuntimeThemeOverride);
  const systemConfig = useRbacStore((s) => s.systemConfig);
  const simIntervalMs = usePreferencesStore((s) => s.prefs.simIntervalMs);

  const loadScene = useCallback(async () => {
    setStatus('loading');
    setErrorCode('');
    setErrorMessage('');

    bridgeCleanupRef.current?.();
    bridgeCleanupRef.current = null;
    dsManagerRef.current?.dispose();
    dsManagerRef.current = null;

    if (!entry.sceneId) {
      setStatus('error');
      setErrorCode('SCENE_NOT_FOUND');
      setErrorMessage('预览链接缺少有效的 sceneId 参数');
      return;
    }

    try {
      await useRbacStore.getState().hydratePublicSettings();
      await hydrateTemplates();
      const rec = await getPublishedScene(entry.sceneId, entry.token);
      setRecord(rec);

      useProjectStore.getState().loadRuntimeProject(rec.schema);
      const resolvedTheme = resolveProjectTheme(rec.schema, useEditorStore.getState().customThemes);
      setRuntimeThemeOverride(resolvedTheme);
      setRuntimePreviewFlags(true, entry.hideChrome);
      useEditorStore
        .getState()
        .setDashboardSceneLock(Boolean(useRbacStore.getState().systemConfig.previewOrbitLocked));
      setMode('present');

      const effectiveMode = resolveEffectiveDataMode(entry, rec);
      const tel = useTelemetryStore.getState();

      if (effectiveMode === 'bridge') {
        tel.prepareForBridgeMode();
      } else if (effectiveMode === 'direct') {
        tel.setDataFeedMode('direct');
        const mgr = new DataSourceManager();
        mgr.sync(rec.schema.dataSources ?? []);
        dsManagerRef.current = mgr;
      } else {
        tel.setDataFeedMode('sim');
      }

      bridgeCleanupRef.current = startScadaBridge({
        sceneId: rec.sceneId,
        dataMode: effectiveMode,
        allowedParentOrigin: entry.parentOrigin,
      });

      setStatus('ready');
    } catch (err) {
      setStatus('error');
      if (err instanceof ScenePublishError) {
        setErrorCode(err.code);
        setErrorMessage(err.message);
      } else {
        setErrorCode('UNKNOWN');
        setErrorMessage(err instanceof Error ? err.message : '加载已发布 3D 大屏失败');
      }
    }
  }, [entry, getPublishedScene, hydrateTemplates, setMode, setRuntimePreviewFlags, setRuntimeThemeOverride]);

  useEffect(() => {
    void loadScene();
    return () => {
      bridgeCleanupRef.current?.();
      bridgeCleanupRef.current = null;
      dsManagerRef.current?.dispose();
      dsManagerRef.current = null;
      useEditorStore.getState().setRuntimeThemeOverride(null);
      useEditorStore.getState().setRuntimePreviewFlags(false, false);
      useTelemetryStore.getState().setDataFeedMode('sim');
    };
  }, [loadScene]);

  useEffect(() => {
    const timer = window.setInterval(() => stepSimulation(), simIntervalMs);
    return () => window.clearInterval(timer);
  }, [stepSimulation, simIntervalMs]);

  if (status === 'loading') {
    return (
      <div className="w-full h-full bg-bg-canvas text-text-primary flex flex-col items-center justify-center gap-3 select-none">
        <BrandLogoMark size="lg" />
        <Loader2 className="w-6 h-6 text-accent animate-spin" />
        <div className="text-sm font-medium">正在加载 {systemConfig.brandName} · 3D 数字孪生大屏...</div>
        <div className="text-xs font-mono text-text-muted">Scene ID: {entry.sceneId}</div>
        {systemConfig.copyrightText ? (
          <div className="text-[11px] font-mono text-text-muted/80 mt-2">{systemConfig.copyrightText}</div>
        ) : null}
      </div>
    );
  }

  if (status === 'error' || !record) {
    const isTokenErr = errorCode === 'INVALID_TOKEN';
    return (
      <div className="w-full h-full bg-bg-canvas text-text-primary flex items-center justify-center p-6 select-none">
        <div className="max-w-md w-full rounded-2xl studio-glass border border-border-subtle bg-bg-panel p-6 shadow-2xl space-y-4">
          <div className="flex items-center gap-3">
            <div
              className={`w-10 h-10 rounded-xl flex items-center justify-center ${
                isTokenErr ? 'bg-amber-500/15 text-amber-400' : 'bg-red-500/15 text-red-400'
              }`}
            >
              {isTokenErr ? <ShieldAlert className="w-5 h-5" /> : <AlertTriangle className="w-5 h-5" />}
            </div>
            <div>
              <div className="text-base font-semibold text-text-primary">
                {isTokenErr ? '访问令牌校验未通过' : '3D 工艺大屏加载失败'}
              </div>
              <div className="text-xs font-mono text-text-muted">
                {errorCode} · {entry.sceneId ?? '-'}
              </div>
            </div>
          </div>

          <p className="text-xs leading-relaxed text-text-secondary bg-bg-canvas rounded-xl p-3 border border-border-subtle">
            {errorMessage}
          </p>

          <div className="flex items-center gap-2 text-[11px] text-text-muted">
            <Radio className="w-3.5 h-3.5 text-accent shrink-0" />
            <span>
              当前存储模式：
              {usePublishStore.getState().settings.storageMode === 'remote-api'
                ? '远程后端 REST 接口'
                : '本地调试发布仓库 (IndexedDB)'}
            </span>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => void loadScene()}
              className="h-8 px-3 rounded-lg bg-accent hover:brightness-110 text-accent-fg text-xs font-semibold flex items-center gap-1.5 transition"
            >
              <RefreshCw className="w-3.5 h-3.5" /> 重新拉取
            </button>
            {entry.embed !== 'scada' ? (
              <button
                type="button"
                onClick={navigateToWorkbenchUrl}
                className="h-8 px-3 rounded-lg border border-border-subtle bg-bg-elevated hover:bg-bg-hover text-text-primary text-xs flex items-center gap-1.5 transition"
              >
                <ArrowLeft className="w-3.5 h-3.5" /> 返回 3D 工作台
              </button>
            ) : null}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="w-full h-full relative overflow-hidden bg-bg-canvas text-text-primary">
      <SceneViewport />
      <DashboardOverlay />
      {systemConfig.showPreviewBrandBadge && !entry.hideChrome ? (
        <div className="pointer-events-none absolute bottom-3 right-3 z-20 studio-glass rounded-xl px-2.5 py-1.5 flex items-center gap-2 shadow-lg">
          <BrandLogoMark size="sm" />
          <div className="text-[10px] leading-tight">
            <div className="font-semibold text-text-primary">{systemConfig.brandName}</div>
            <div className="text-text-muted">{systemConfig.brandSubtitle}</div>
          </div>
        </div>
      ) : null}
    </div>
  );
};

export default PreviewRuntimeShell;
