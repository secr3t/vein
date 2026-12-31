import { useEffect, useMemo, useState } from 'react';
import { AppTab, TopBar } from './components/TopBar';
import { ArchitectureView } from './components/ArchitectureView';
import { CliTestView } from './components/CliTestView';
import { RuntimeView } from './components/RuntimeView';
import { WorkspaceView } from './components/WorkspaceView';
import { analyzeWorkspace, CapabilityConfig } from './engine/bloodAnalyzer';
import {
  closeSecondaryWindow,
  createInitialRuntimeState,
  createSecondaryWindow,
  invokeVeinCommand,
  RuntimeState,
  WebViewEngine,
} from './engine/veinRuntime';
import { buildZipArchive } from './engine/zipBuilder';
import { VEIN_FRAMEWORK_FILES } from './framework/veinFiles';

const STORAGE_KEY = 'vein_blood_workspace_v0_0_1';

function buildDefaultFileMap(): Record<string, string> {
  const map: Record<string, string> = {};
  for (const file of VEIN_FRAMEWORK_FILES) {
    map[file.path] = file.content;
  }
  return map;
}

function loadSavedFileMap(defaults: Record<string, string>): Record<string, string> {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Record<string, string>;
    return { ...defaults, ...parsed };
  } catch {
    return defaults;
  }
}

export default function App() {
  const originalContents = useMemo(() => buildDefaultFileMap(), []);
  const [fileContents, setFileContents] = useState<Record<string, string>>(() =>
    loadSavedFileMap(originalContents),
  );
  const [activeTab, setActiveTab] = useState<AppTab>('workspace');
  const [selectedPath, setSelectedPath] = useState<string>('examples/notes-app/src/main.blood');
  const [highlightLine, setHighlightLine] = useState<number | null>(null);
  const [lastCheckedAt, setLastCheckedAt] = useState<string | null>(null);
  const [runtime, setRuntime] = useState<RuntimeState>(() => createInitialRuntimeState());

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(fileContents));
    } catch {
      // Ignore storage quota errors in restricted sandboxes
    }
  }, [fileContents]);

  const report = useMemo(() => analyzeWorkspace(fileContents), [fileContents]);

  const handleSelectFile = (path: string, line: number | null = null) => {
    setSelectedPath(path);
    setHighlightLine(line);
  };

  const handleOpenFileFromArch = (path: string) => {
    setSelectedPath(path);
    setHighlightLine(null);
    setActiveTab('workspace');
  };

  const handleUpdateFile = (path: string, nextContent: string) => {
    setFileContents((prev) => ({ ...prev, [path]: nextContent }));
  };

  const handleResetFile = (path: string) => {
    setFileContents((prev) => ({ ...prev, [path]: originalContents[path] ?? '' }));
  };

  const handleRunCheck = () => {
    const now = new Date();
    setLastCheckedAt(
      `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:${String(
        now.getSeconds(),
      ).padStart(2, '0')}`,
    );
  };

  const updateCapabilitiesJson = (mutator: (cap: CapabilityConfig) => CapabilityConfig) => {
    setFileContents((prev) => {
      try {
        const current = JSON.parse(prev['capabilities/default.json']) as CapabilityConfig;
        const next = mutator(current);
        return {
          ...prev,
          'capabilities/default.json': JSON.stringify(next, null, 2) + '\n',
        };
      } catch {
        return prev;
      }
    });
  };

  const handleTogglePermission = (permission: string) => {
    updateCapabilitiesJson((cap) => {
      const exists = cap.permissions.includes(permission);
      return {
        ...cap,
        permissions: exists
          ? cap.permissions.filter((p) => p !== permission)
          : [...cap.permissions, permission],
      };
    });
  };

  const handleAddFsScope = (kind: 'allow' | 'deny', pattern: string) => {
    updateCapabilitiesJson((cap) => {
      const currentAllow = cap.scopes?.fs?.allow ?? [];
      const currentDeny = cap.scopes?.fs?.deny ?? [];
      const list = kind === 'allow' ? currentAllow : currentDeny;
      if (list.includes(pattern)) return cap;
      return {
        ...cap,
        scopes: {
          ...cap.scopes,
          fs: {
            allow: kind === 'allow' ? [...currentAllow, pattern] : currentAllow,
            deny: kind === 'deny' ? [...currentDeny, pattern] : currentDeny,
          },
        },
      };
    });
  };

  const handleRemoveFsScope = (kind: 'allow' | 'deny', pattern: string) => {
    updateCapabilitiesJson((cap) => {
      const currentAllow = cap.scopes?.fs?.allow ?? [];
      const currentDeny = cap.scopes?.fs?.deny ?? [];
      return {
        ...cap,
        scopes: {
          ...cap.scopes,
          fs: {
            allow: kind === 'allow' ? currentAllow.filter((r) => r !== pattern) : currentAllow,
            deny: kind === 'deny' ? currentDeny.filter((r) => r !== pattern) : currentDeny,
          },
        },
      };
    });
  };

  const handleInvoke = (
    windowLabel: string,
    command: string,
    args: Record<string, unknown>,
  ) => {
    const result = invokeVeinCommand(runtime, fileContents, windowLabel, command, args);
    setRuntime(result.nextState);
    return { ok: result.ok, data: result.data, error: result.error };
  };

  const handleCreateWindow = () => {
    const result = createSecondaryWindow(runtime, fileContents);
    if (result.ok) {
      setRuntime(result.nextState);
    }
    return { ok: result.ok, error: result.error };
  };

  const handleCloseWindow = (label: string) => {
    setRuntime((prev) => closeSecondaryWindow(prev, label));
  };

  const handleChangeEngine = (engine: WebViewEngine) => {
    setRuntime((prev) => ({ ...prev, engine }));
  };

  const handleResetRuntime = () => {
    const defaultTitle =
      report.appConfig?.app?.windows?.[0]?.title ?? 'Vein Notes — Blood Desktop';
    setRuntime(createInitialRuntimeState(defaultTitle));
  };

  const handleDownloadZip = () => {
    const bytes = buildZipArchive(fileContents);
    const blob = new Blob([bytes.buffer as ArrayBuffer], { type: 'application/zip' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'vein-blood-tauri-framework.zip';
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      <TopBar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        onDownloadZip={handleDownloadZip}
      />

      <main className="flex-1">
        {activeTab === 'workspace' && (
          <WorkspaceView
            filesMeta={VEIN_FRAMEWORK_FILES}
            fileContents={fileContents}
            originalContents={originalContents}
            selectedPath={selectedPath}
            highlightLine={highlightLine}
            report={report}
            onSelectFile={handleSelectFile}
            onUpdateFile={handleUpdateFile}
            onResetFile={handleResetFile}
            onRunCheck={handleRunCheck}
            lastCheckedAt={lastCheckedAt}
          />
        )}

        {activeTab === 'runtime' && (
          <RuntimeView
            runtime={runtime}
            report={report}
            onChangeEngine={handleChangeEngine}
            onInvoke={handleInvoke}
            onCreateWindow={handleCreateWindow}
            onCloseWindow={handleCloseWindow}
            onResetRuntime={handleResetRuntime}
            onTogglePermission={handleTogglePermission}
          />
        )}

        {activeTab === 'architecture' && (
          <ArchitectureView
            report={report}
            onOpenFile={handleOpenFileFromArch}
            onTogglePermission={handleTogglePermission}
            onAddFsScope={handleAddFsScope}
            onRemoveFsScope={handleRemoveFsScope}
          />
        )}

        {activeTab === 'cli' && (
          <CliTestView
            fileContents={fileContents}
            report={report}
            onDownloadZip={handleDownloadZip}
          />
        )}
      </main>
    </div>
  );
}
