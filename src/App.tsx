import { useEffect, useMemo, useRef, type ReactNode } from 'react';
import {
  HashRouter,
  Navigate,
  Route,
  Routes,
  useNavigate,
  useParams,
  useSearchParams,
} from 'react-router-dom';
import { CONSOLE_NAV_ITEMS, resolveFirstAccessiblePath } from './domain/navigation';
import { parseRuntimeEntry } from './domain/runtimeUrl';
import { createDefaultDataSources, type DataFeedMode } from './domain/schema';
import { DataSourceManager } from './engine/DataSourceManager';
import { useAuthStore } from './store/useAuthStore';
import { useCardTemplateStore } from './store/useCardTemplateStore';
import { useEditorStore } from './store/useEditorStore';
import { toast, useFeedbackStore } from './store/useFeedbackStore';
import { usePreferencesStore } from './store/usePreferencesStore';
import { useProjectStore } from './store/useProjectStore';
import { useRbacStore } from './store/useRbacStore';
import { useTelemetryStore } from './store/useTelemetryStore';
import { ForbiddenPage, RequireAuth, RequirePerm, useHasPerm } from './ui/components/AuthGuard';
import DataSourceModal from './ui/components/DataSourceModal';
import ErrorBoundary from './ui/components/ErrorBoundary';
import FeedbackHost from './ui/components/FeedbackHost';
import PreviewRuntimeShell from './ui/components/PreviewRuntimeShell';
import PublishSceneModal from './ui/components/PublishSceneModal';
import SceneViewport from './ui/components/SceneViewport';
import ShortcutsModal from './ui/components/ShortcutsModal';
import ThemeCustomizerModal from './ui/components/ThemeCustomizerModal';
import TopNav from './ui/components/TopNav';
import ConsoleAssetsPage from './ui/console/ConsoleAssetsPage';
import {
  ConsoleCardTemplatesPage,
  ConsoleProjectsPage,
  ConsoleReleasesPage,
} from './ui/console/ConsoleBusinessPages';
import ConsoleHomePage from './ui/console/ConsoleHomePage';
import {
  ConsoleDataSourcesPage,
  ConsoleIntegrationPage,
} from './ui/console/ConsoleIntegrationPages';
import ConsoleLayout from './ui/console/ConsoleLayout';
import ConsoleSettingsPage from './ui/console/ConsoleSettingsPage';
import {
  ConsoleRolesPage,
  ConsoleUsersPage,
} from './ui/console/ConsoleSystemPages';
import DashboardOverlay from './ui/dashboard/DashboardOverlay';
import LoginPage from './ui/pages/LoginPage';
import InspectorPanel from './ui/studio/InspectorPanel';
import LeftPanel from './ui/studio/LeftPanel';
import TemplatesView from './ui/templates/TemplatesView';

function WorkbenchShell() {
  const { projectId } = useParams();
  const navigate = useNavigate();
  const canEdit = useHasPerm('project:edit');
  const dsManagerRef = useRef<DataSourceManager | null>(null);

  const mode = useEditorStore((s) => s.mode);
  const dataSources = useProjectStore((s) => s.project.dataSources);
  const isDirty = useProjectStore((s) => s.isDirty);
  const dataFeedMode = useTelemetryStore((s) => s.dataFeedMode);
  const hydrateFromStorage = useProjectStore((s) => s.hydrateFromStorage);
  const loadFromLibrary = useProjectStore((s) => s.loadFromLibrary);
  const hydrateTemplates = useCardTemplateStore((s) => s.hydrateTemplates);
  const stepSimulation = useTelemetryStore((s) => s.stepSimulation);
  const prefs = usePreferencesStore((s) => s.prefs);

  useEffect(() => {
    void hydrateFromStorage().then(() => {
      if (projectId) {
        const state = useProjectStore.getState();
        if (
          state.project.id !== projectId &&
          state.savedProjects.some((p) => p.id === projectId)
        ) {
          void loadFromLibrary(projectId);
        }
      }
    });
    void hydrateTemplates();
  }, [hydrateFromStorage, hydrateTemplates, loadFromLibrary, projectId]);

  useEffect(() => {
    if (!canEdit) {
      useEditorStore.getState().setMode('present');
    }
  }, [canEdit]);

  useEffect(() => {
    const mgr = new DataSourceManager();
    dsManagerRef.current = mgr;
    return () => {
      mgr.dispose();
      dsManagerRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (dataFeedMode === 'bridge') {
      dsManagerRef.current?.dispose();
      return;
    }
    dsManagerRef.current?.sync(dataSources ?? createDefaultDataSources());
  }, [dataSources, dataFeedMode]);

  useEffect(() => {
    const timer = window.setInterval(() => stepSimulation(), prefs.simIntervalMs);
    return () => window.clearInterval(timer);
  }, [stepSimulation, prefs.simIntervalMs]);

  // 定时自动保存（仅在启用自动保存、有编辑权限且存在未保存改动时静默执行）
  useEffect(() => {
    if (!canEdit || !prefs.autoSaveEnabled) return;
    const timer = window.setInterval(() => {
      const st = useProjectStore.getState();
      if (!st.isDirty || st.saving) return;
      void st
        .saveCurrentToLibrary()
        .then(() => {
          toast.info(`已自动保存工程「${st.project.name}」`);
        })
        .catch(() => undefined);
    }, prefs.autoSaveIntervalSec * 1000);
    return () => window.clearInterval(timer);
  }, [canEdit, prefs.autoSaveEnabled, prefs.autoSaveIntervalSec]);

  // 存在未保存修改时监听页面刷新/关闭提醒
  useEffect(() => {
    if (!isDirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [isDirty]);

  // 全局 Studio 快捷键
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const editor = useEditorStore.getState();
      const proj = useProjectStore.getState();

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        if (!canEdit || proj.saving) return;
        const projName = proj.project.name || '未命名工程';
        void proj
          .saveCurrentToLibrary()
          .then(() => {
            toast.success(`工程「${projName}」已保存到工程库`);
          })
          .catch((err) => {
            toast.error(err instanceof Error ? err.message : '保存工程失败，请检查网络连接');
          });
        return;
      }

      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) {
        return;
      }

      if (e.key === '?' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        editor.setShortcutsModalOpen(!editor.shortcutsModalOpen);
        return;
      }

      if (e.key === 'Escape' && editor.mode === 'present') {
        if (editor.shortcutsModalOpen || useFeedbackStore.getState().activeDialog) {
          return;
        }
        if (canEdit) editor.setMode('dashboard');
        else navigate('/console/home');
        return;
      }

      if (!canEdit) return;
      if (editor.mode !== 'studio' && editor.mode !== 'dashboard') return;

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) proj.redo();
        else proj.undo();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        proj.redo();
        return;
      }

      if (editor.mode !== 'studio') return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        if (!editor.canvasLocked && editor.selectedNodeId) {
          const copy = proj.duplicateNode(editor.selectedNodeId);
          if (copy) editor.setSelectedNodeId(copy.id);
        }
        return;
      }

      const lower = e.key.toLowerCase();
      if (lower === 'q') editor.setTool('select');
      else if (lower === 'w') editor.setTool('move');
      else if (lower === 'e') editor.setTool('rotate');
      else if (lower === 'r') editor.setTool('scale');
      else if (lower === 'p') editor.setTool('pipe');
      else if (lower === 'f') editor.triggerCameraView('focus');
      else if (e.key === 'Delete' || e.key === 'Backspace') {
        if (editor.canvasLocked) return;
        if (editor.selectedNodeId) {
          e.preventDefault();
          proj.removeNode(editor.selectedNodeId);
          editor.setSelectedNodeId(null);
        } else if (editor.selectedPipeId) {
          e.preventDefault();
          proj.removePipe(editor.selectedPipeId);
          editor.setSelectedPipeId(null);
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [canEdit, navigate]);

  return (
    <div className="w-full h-full flex flex-col bg-bg-canvas text-text-primary overflow-hidden">
      <TopNav />

      {mode === 'templates' ? (
        <TemplatesView />
      ) : (
        <main className="flex-1 min-h-0 relative overflow-hidden">
          <div className="w-full h-full relative">
            <ErrorBoundary title="3D 视口渲染异常" compact>
              <SceneViewport />
            </ErrorBoundary>
            {mode === 'dashboard' || mode === 'present' ? <DashboardOverlay /> : null}
          </div>

          {mode === 'studio' ? <LeftPanel /> : null}
          {mode === 'studio' ? <InspectorPanel /> : null}
        </main>
      )}

      <DataSourceModal />
      <PublishSceneModal />
    </div>
  );
}

/** 免登录白名单：独立预览与 SCADA 嵌入式路由入口 (#/preview/:sceneId) */
function PreviewRouteBridge() {
  const { sceneId } = useParams();
  const [searchParams] = useSearchParams();

  const entry = useMemo(() => {
    const rawDataMode = searchParams.get('dataMode');
    const dataMode: DataFeedMode =
      rawDataMode === 'bridge' || rawDataMode === 'direct' || rawDataMode === 'sim'
        ? rawDataMode
        : 'auto';
    return {
      isPreviewEntry: true,
      sceneId: sceneId ? decodeURIComponent(sceneId) : null,
      token: (searchParams.get('token') ?? '').trim(),
      embed: searchParams.get('embed') === 'scada' ? ('scada' as const) : ('none' as const),
      dataMode,
      parentOrigin: (searchParams.get('parentOrigin') ?? '*').trim() || '*',
      hideChrome: searchParams.get('chrome') === '0',
    };
  }, [sceneId, searchParams]);

  return <PreviewRuntimeShell entry={entry} />;
}

function TemplatesConsoleRoute() {
  const navigate = useNavigate();
  return <TemplatesView onEnterEditor={() => navigate('/editor')} />;
}

const CONSOLE_ROUTE_ELEMENTS: Record<string, ReactNode> = {
  home: <ConsoleHomePage />,
  projects: <ConsoleProjectsPage />,
  releases: <ConsoleReleasesPage />,
  templates: <TemplatesConsoleRoute />,
  assets: <ConsoleAssetsPage />,
  'card-templates': <ConsoleCardTemplatesPage />,
  datasources: <ConsoleDataSourcesPage />,
  integration: <ConsoleIntegrationPage />,
  users: <ConsoleUsersPage />,
  roles: <ConsoleRolesPage />,
  settings: <ConsoleSettingsPage />,
};

export default function App() {
  const session = useAuthStore((s) => s.session);
  const systemConfig = useRbacStore((s) => s.systemConfig);
  const permissions = useMemo(() => session?.user.permissions ?? [], [session]);

  useEffect(() => {
    const title = systemConfig.brandSubtitle
      ? `${systemConfig.brandName} · ${systemConfig.brandSubtitle}`
      : systemConfig.brandName;
    if (title) document.title = title;
  }, [systemConfig.brandName, systemConfig.brandSubtitle]);
  const defaultConsolePath = useMemo(() => {
    if (!session) return '/console/home';
    return resolveFirstAccessiblePath(permissions);
  }, [session, permissions]);

  // 兼容旧式 Query 参数入口 (?mode=preview&sceneId=xxx)
  const queryEntry = useMemo(() => {
    const parsed = parseRuntimeEntry();
    return window.location.search.includes('mode=preview') && parsed.isPreviewEntry ? parsed : null;
  }, []);

  if (queryEntry && queryEntry.sceneId) {
    return <PreviewRuntimeShell entry={queryEntry} />;
  }

  return (
    <HashRouter>
      <ErrorBoundary title="应用页面发生异常">
        <Routes>
          <Route path="/preview/:sceneId" element={<PreviewRouteBridge />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/403" element={<ForbiddenPage />} />

          <Route
            path="/console"
            element={
              <RequireAuth>
                <ConsoleLayout />
              </RequireAuth>
            }
          >
            <Route index element={<Navigate to={defaultConsolePath} replace />} />
            {CONSOLE_NAV_ITEMS.map((item) => {
              const subPath = item.path.replace(/^\/console\//, '');
              const allowed = permissions.includes(item.perm);
              const pageEl = CONSOLE_ROUTE_ELEMENTS[item.id];
              return (
                <Route
                  key={item.id}
                  path={subPath}
                  element={
                    allowed && pageEl ? (
                      <RequirePerm perm={item.perm}>{pageEl}</RequirePerm>
                    ) : (
                      <Navigate to={`/403?perm=${encodeURIComponent(item.perm)}`} replace />
                    )
                  }
                />
              );
            })}
            <Route path="*" element={<Navigate to={defaultConsolePath} replace />} />
          </Route>

          <Route
            path="/editor/:projectId?"
            element={
              <RequireAuth>
                <WorkbenchShell />
              </RequireAuth>
            }
          />

          <Route path="/" element={<Navigate to={defaultConsolePath} replace />} />
          <Route path="*" element={<Navigate to={defaultConsolePath} replace />} />
        </Routes>
      </ErrorBoundary>
      <ThemeCustomizerModal />
      <ShortcutsModal />
      <FeedbackHost />
    </HashRouter>
  );
}
