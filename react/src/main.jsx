import SessionDirectories from './SessionDirectories.jsx';
import LocalModelSettings from './LocalModelSettings.jsx';
import AppearanceSettings, { AppearanceProvider, ThemeToggle } from './Appearance.jsx';
import FileThemeIcon from './FileThemeIcon.jsx';
import RemoteTextEditor from './RemoteTextEditor.jsx';
import TypesettingPreview from './TypesettingPreview.jsx';
import { latexLanguage, typstLanguage } from './typesetting-language.mjs';
import McpAuthorization from './McpAuthorization.jsx';
import React, {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { createRoot } from "react-dom/client";
import { createPortal } from "react-dom";
import CodeMirror from "@uiw/react-codemirror";
import { Streamdown } from "streamdown";
import { QRCodeSVG } from "qrcode.react";
import { javascript } from "@codemirror/lang-javascript";
import { json as jsonLanguage } from "@codemirror/lang-json";
import { css } from "@codemirror/lang-css";
import { html } from "@codemirror/lang-html";
import { markdown } from "@codemirror/lang-markdown";
import { python } from "@codemirror/lang-python";
import { sql } from "@codemirror/lang-sql";
import {
  Activity,
  AlarmClock,
  AppWindow,
  ArrowDownToLine,
  Archive,
  ArrowUp,
  Bot,
  BrainCircuit,
  BookOpen,
  Building2,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronsUp,
  CircleAlert,
  CircleStop,
  Clipboard,
  ClipboardPaste,
  Code2,
  Coins,
  Copy,
  Download,
  ExternalLink,
  Eye,
  File,
  FileCode2,
  FileImage,
  FilePlus2,
  FileText,
  Film,
  Folder,
  FolderOpen,
  FolderPlus,
  GitBranch,
  GitCommit,
  Globe,
  Images,
  LayoutDashboard,
  LayoutGrid,
  KeyRound,
  Library,
  ListTree,
  LoaderCircle,
  LogOut,
  Menu,
  MessageSquare,
  MessageCircle,
  MoreHorizontal,
  Package,
  PanelRight,
  PanelRightOpen,
  Pause,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Save,
  Scissors,
  Search,
  Target,
  Server,
  Settings2,
  Shield,
  ShieldAlert,
  Sparkles,
  SquareTerminal,
  Trash2,
  Upload,
  UserRound,
  Wrench,
  X,
} from "lucide-react";
import "./style.css";
import {
  filterRemoteModels,
  selectVisibleModels,
} from "./remote-model-selection.mjs";
import { indexConversationBoundaries } from "./conversation-index.mjs";
import { groupRunActivities, summarizeToolActivity, toolNeedsAttention } from "./run-activity.mjs";
import "streamdown/styles.css";
import ExpertSkillLibrary from "./ExpertSkillLibrary.jsx";
import ConversationAvatar from "./ConversationAvatar.jsx";
import SessionStatistics from "./SessionStatistics.jsx";
import SidebarFunctions from "./SidebarFunctions.jsx";
import VoiceInput from "./VoiceInput.jsx";
import MeetingHistory from "./MeetingHistory.jsx";
import MeetingDetailsButton from "./MeetingDetailsButton.jsx";
import PermissionModePopover, {
  savedPermissionMode,
  rememberPermissionMode,
} from "./PermissionModePopover.jsx";
import VoiceProfilesSettings from "./VoiceProfilesSettings.jsx";
import SpeechModelSettings from "./SpeechModelSettings.jsx";
import TtsSettings from "./TtsSettings.jsx";
import SpeakMessageButton from "./SpeakMessageButton.jsx";
import TerminalWorkspace, { SshConnectionDialog } from "./TerminalWorkspace.jsx";
import WorkspaceAddDialog from "./WorkspaceAddDialog.jsx";
const FilmCanvas = React.lazy(() => import("./FilmCanvas.jsx"));
import {
  applyTerminalEvent,
  createTerminalSession,
} from "./terminal-session.mjs";
import ChannelPage from "./ChannelPage.jsx";
import SandboxSettings from "./SandboxSettings.jsx";
import AppCenter from "./AppCenter.jsx";
import BrowserWorkspace from "./BrowserWorkspace.jsx";
import WorkspaceTabs from "./WorkspaceTabs.jsx";
import { reconcileTabOrder, tabAfterClose, workspaceTabId } from "./workspace-tabs.mjs";
import ComposerInput from "./ComposerInput.jsx";
import ComposerReferences from "./ComposerReferences.jsx";
import WorkspaceRemoveButton from "./WorkspaceRemoveButton.jsx";
import ActionPopoverHost, {
  confirmAction,
  promptAction,
} from "./ActionPopover.jsx";
import { splitComposerReferences } from "./composer-capabilities.mjs";
import ReasoningSettings from "./ReasoningSettings.jsx";
import MemorySettings from "./MemorySettings.jsx";
import AcpSettings from "./AcpSettings.jsx";
import McpSettings from "./McpSettings.jsx";
import CredentialVaultSettings from "./CredentialVaultSettings.jsx";
import TaskSplitLayout from "./TaskSplitLayout.jsx";
import PreviewAnnotations, { AnnotationSurface } from "./PreviewAnnotations.jsx";
import AnnotatedHtml from './AnnotatedHtml.jsx';
const GenOfficeEditor = React.lazy(() => import('./GenOfficeEditor.jsx'));
const ImagePreview = React.lazy(() => import('./ImagePreview.jsx'));
import './genoffice.css';
const AnnotatedPdf = React.lazy(() => import('./AnnotatedPdf.jsx'));
import SessionContextPanel from "./SessionContextPanel.jsx";
import DesktopTitlebar from "./DesktopTitlebar.jsx";
import SubagentPanel, { AgentStatusButton } from "./SubagentPanel.jsx";
import {
  DesktopUpdateSettings,
} from "./DesktopUpdates.jsx";
import MarketingPage, {
  MarketingCard,
  useMarketing,
} from "./MarketingPage.jsx";
import { primaryTaskArtifact } from "../../core/task-artifacts.mjs";
import { reasoningChoices } from "../../core/reasoning.mjs";
import {
  ATTACHMENT_LIMITS,
  attachmentKind,
  attachmentMime,
  nativeAttachment,
} from "../../core/attachment-types.mjs";
const WhiteboardDialog = React.lazy(() => import("./WhiteboardDialog.jsx"));

const api = async (url, opts = {}) => {
  let r;
  try {
    r = await fetch(url, {
      headers: { "content-type": "application/json" },
      ...opts,
      body: opts.body ? JSON.stringify(opts.body) : undefined,
    });
  } catch (cause) {
    const error = new Error(`无法连接本地 Agent：${cause.message}`);
    error.details = {
      stage: "local_api",
      name: cause.name,
      message: cause.message,
      cause: cause.cause?.message || "",
      url,
    };
    throw error;
  }
  const d = await r.json().catch(() => ({}));
  if (!r.ok) {
    const error = new Error(d.error || `HTTP ${r.status}`);
    error.code = d.code;
    error.details = {
      stage: "local_api",
      status: r.status,
      code: d.code || "",
      message: d.error || "",
      url,
    };
    throw error;
  }
  return d;
};
const get = (url) => api(url);
const post = (url, body = {}) => api(url, { method: "POST", body });
const MODE = {
  default: {
    label: "默认权限",
    desc: "只读工具和安全查询自动执行；写入、其他命令及敏感操作需审批",
    tone: "safe",
  },
  "auto-all": {
    label: "完全访问",
    desc: "自动批准所有已开放工具；只读、沙箱、桌面开关和云端授权仍生效",
    tone: "danger",
  },
};

function App() {
  const [appRequest, setAppRequest] = useState(null);
  const [agentWorkspaceOpen, setAgentWorkspaceOpen] = useState(false);
  const [workspaceAddOpen, setWorkspaceAddOpen] = useState(false);
  const [workspaceAddAnchor, setWorkspaceAddAnchor] = useState(null);
  const [workspaceSessionTarget, setWorkspaceSessionTarget] = useState(null);
  useEffect(()=>{const receive=event=>{const text=event.detail?.text;if(typeof text!=='string')return;setDraft(value=>value?`${value}\n\n${text}`:text);setView('task');};window.addEventListener('mli-terminal-agent-draft',receive);return()=>window.removeEventListener('mli-terminal-agent-draft',receive);},[]);
  const [workspaceSshOpen, setWorkspaceSshOpen] = useState(false);
  const [contextPopupOpen, setContextPopupOpen] = useState(() => {
    try {
      const savedPanel = localStorage.getItem("mli.right-panel");
      if (savedPanel === "context" || savedPanel === "files") return false;
      return localStorage.getItem("mli.context-panel-open") === "true";
    } catch {
      return false;
    }
  });
  const [contextPopupMode, setContextPopupMode] = useState("context");
  const [rightPanel, setRightPanel] = useState(() => {
    try {
      const saved = localStorage.getItem("mli.right-panel");
      if (saved === "context" || saved === "files") return saved;
      return null;
    } catch {
      return null;
    }
  });
  const [appTabOpen, setAppTabOpen] = useState(false);
  const [terminalTabOwner, setTerminalTabOwner] = useState(null);
  const [browserTabs, setBrowserTabs] = useState([]);
  const [workspaceTabs, setWorkspaceTabs] = useState([]);
  const [activeWorkspaceTab, setActiveWorkspaceTab] = useState('conversation');
  const tabOrder = useRef([]);
  const tabSnapshot = useRef(null);
  const closingTabs = useRef(new Set());
  const [settingsTarget, setSettingsTarget] = useState(null);
  const [meetingRequest, setMeetingRequest] = useState(null);
  const [attachmentLoading, setAttachmentLoading] = useState(0);
  const [compacting, setCompacting] = useState(false),
    [compactNotice, setCompactNotice] = useState(null);
  const compactLock = useRef(false);
  const whiteboardDrafts = useRef(new Map());
  const lastRightPanel = useRef("context");
  const sessionRequest = useRef(0),
    sessionAbort = useRef(null);
  const [view, setView] = useState("workbench"),
    [info, setInfo] = useState(null),
    [appCatalog, setAppCatalog] = useState(null),
    [account, setAccount] = useState(null),
    [accountOpen, setAccountOpen] = useState(false),
    [accountPurchaseOpen, setAccountPurchaseOpen] = useState(false),
    [sidebarWidth, setSidebarWidth] = useState(() => {
      const saved = localStorage.getItem("mli.sidebar-width");
      if (saved == null || saved.trim() === "") return 320;
      const value = Number(saved);
      return Number.isFinite(value)
        ? Math.max(240, Math.min(520, value))
        : 320;
    }),
    [rightPanelWidth, setRightPanelWidth] = useState(() => {
      const saved = localStorage.getItem("mli.right-panel-width");
      if (saved == null || saved.trim() === "") return 320;
      const value = Number(saved);
      return Number.isFinite(value)
        ? Math.max(260, Math.min(640, value))
        : 320;
    }),
    [rightPanelResizing, setRightPanelResizing] = useState(false),
    [workspaces, setWorkspaces] = useState([]),
    [sessions, setSessions] = useState([]),
    [workspaceSessions, setWorkspaceSessions] = useState({}),
    [current, setCurrent] = useState(null),
    [running, setRunning] = useState(false),
    [draft, setDraft] = useState(""),
    [attachments, setAttachments] = useState([]),
    [pendingMode, setPendingMode] = useState(savedPermissionMode),
    [pendingExpert, setPendingExpert] = useState(null),
    [live, setLive] = useState(null),
    [permission, setPermission] = useState(null),
    [uiRequest, setUiRequest] = useState(null),
    [toast, setToast] = useState(null),
    [connection, setConnection] = useState({
      status: "connecting",
      attempt: 0,
    }),
    [sidebarOpen, setSidebarOpen] = useState(() => window.innerWidth > 800),
    [error, setError] = useState(null),
    [selectedFile, setSelectedFile] = useState(null),
    [previewOpen, setPreviewOpen] = useState(false),
    [previewMedia, setPreviewMedia] = useState(null),
    [fileRevision, setFileRevision] = useState(0),
    [selectedAsset, setSelectedAsset] = useState(null),
    [assetRevision, setAssetRevision] = useState(0),
    [scheduleRevision, setScheduleRevision] = useState(0),
    [terminalPanes, setTerminalPanes] = useState([{ id: 'terminal-1', terminal: null, launching: false }]),
    [sshConnections, setSshConnections] = useState([]),
    [activeSshIds, setActiveSshIds] = useState([]),
    [sshConnectionId, setSshConnectionId] = useState(''),
    [unreadSessionIds, setUnreadSessionIds] = useState(() => new Set());
  const marketing = useMarketing(account);
  useEffect(() => { if (view === 'app-center') setAppTabOpen(true); }, [view]);
  useEffect(() => {
    const publish = () =>
      window.dispatchEvent(
        new CustomEvent("mli:connection-status", { detail: connection }),
      );
    const reconnect = () => connectEvents(true);
    publish();
    window.addEventListener("mli:reconnect", reconnect);
    return () => window.removeEventListener("mli:reconnect", reconnect);
  }, [connection]);
  useEffect(() => {
    if (!current?.goal?.text) return;
    setDraft(value => {
      const source = String(value || '');
      const cleaned = source.replace(/@goal\(("(?:[^"\\]|\\.)*")\)[ \t]*/g, '');
      return cleaned === source ? value : cleaned.replace(/^\r?\n/, '');
    });
  }, [current?.id, current?.goal?.text]);
  const currentId = useRef(null),
    terminalPaneSequence = useRef(1),
    terminalSwitchQueue = useRef(Promise.resolve()),
    terminalBackendRef = useRef(''),
    terminalPaneByRun = useRef(new Map()),
    terminalEventQueue = useRef(new Map()),
    terminalCloseRequested = useRef(new Set()),
    terminalReturnView = useRef({ view: 'workbench', activeWorkspaceTab: 'conversation' }),
    stageRef = useRef(null),
    followOutput = useRef(true),
    eventSourceRef = useRef(null),
    reconnectTimerRef = useRef(null),
    eventStreamActive = useRef(true),
    reconnectAttempt = useRef(0),
    pendingWorkspaceAction = useRef(null),
    notifiedRuns = useRef(new Set());
  useEffect(() => {
    if (!toast) return undefined;
    const timer = window.setTimeout(() => setToast(null), 1800);
    return () => window.clearTimeout(timer);
  }, [toast]);
  useEffect(() => { reloadSshConnections().catch(() => {}); }, []);
  async function copyToClipboard(text, stage = "message_copy") {
    try {
      await navigator.clipboard.writeText(String(text || ""));
      setToast({ id: Date.now(), message: "已复制到剪贴板" });
      return true;
    } catch (error) {
      setError({
        message: "复制失败，请检查剪贴板权限",
        details: { stage, cause: error?.message || "" },
      });
      return false;
    }
  }
  const activeWorkspace = workspaces.find((w) => w.active);
  async function loadInfo() {
    const d = await get("/api/info");
    setInfo(d);
    if (d.uiPreferences) {
      setPendingMode(d.uiPreferences.defaultPermissionMode);
      rememberPermissionMode(d.uiPreferences.defaultPermissionMode);
    }
    setAccount(d.account);
    setWorkspaces(d.workspaces || []);
    return d;
  }
  async function loadAppCatalog() {
    try {
      const data = await get("/api/app-center");
      setAppCatalog(data);
      return data;
    } catch {
      return null;
    }
  }
  async function reloadConfiguration() {
    await loadInfo();
    if (currentId.current)
      await loadSession(currentId.current, { preserveScroll: true });
  }
  async function loadSessions(selectFirst = false) {
    const d = await get("/api/sessions");
    setSessions(d.sessions || []);
    setWorkspaceSessions(d.workspaceSessions || {});
    if (selectFirst && !currentId.current && d.sessions?.[0])
      await loadSession(d.sessions[0].id);
  }
  async function loadSession(id, { preserveScroll = false } = {}) {
    if (!id) return;
    setUnreadSessionIds((items) => {
      if (!items.has(id)) return items;
      const next = new Set(items);
      next.delete(id);
      return next;
    });
    const request = ++sessionRequest.current;
    sessionAbort.current?.abort();
    const controller = new AbortController();
    sessionAbort.current = controller;
    currentId.current = id;
    setPendingExpert(null);
    if (!preserveScroll) {
      followOutput.current = true;
      setPreviewOpen(false);
      setPreviewMedia(null);
      setLive(null);
      setPermission(null);
      setUiRequest(null);
      const listed = sessions.find((item) => item.id === id);
      setCurrent({
        id,
        title: listed?.title || "会话",
        entries: [],
        loading: true,
      });
      setRunning(Boolean(listed?.running));
    }
    if (!preserveScroll) { setActiveWorkspaceTab('conversation'); setView("task"); }
    if (window.innerWidth <= 800) setSidebarOpen(false);
    try {
      const data = await api(
        `/api/session/${id}?${preserveScroll ? "all=1" : "limit=500"}`,
        {
        signal: controller.signal,
        },
      );
      if (request !== sessionRequest.current || currentId.current !== id)
        return;
      setCurrent((previous) => {
        if (!preserveScroll || previous?.id !== id || !previous.entries?.length)
          return data;
        const known = new Set(data.entries.map((entry) => entry.id));
        const optimistic = previous.entries.filter(
          (entry) => entry.optimistic && !known.has(entry.id),
        );
        return { ...data, entries: [...data.entries, ...optimistic] };
      });
      setRunning(Boolean(data.running));
      setLive(null);
      setPermission(data.permission || null);
      setUiRequest(data.uiRequests?.[0] || null);
      if (!preserveScroll && data.history?.hasMore) {
        const hydrate = async () => {
          try {
            const complete = await api(`/api/session/${id}?all=1`, {
              signal: controller.signal,
            });
            if (
              controller.signal.aborted ||
              request !== sessionRequest.current ||
              currentId.current !== id
            )
              return;
            React.startTransition(() => {
              setCurrent((previous) => {
                if (!previous || previous.id !== id) return previous;
                const known = new Set(
                  complete.entries.map((entry) => entry.id),
                );
                const optimistic = previous.entries.filter(
                  (entry) => entry.optimistic && !known.has(entry.id),
                );
                return {
                  ...complete,
                  entries: [...complete.entries, ...optimistic],
                };
              });
            });
          } catch (error) {
            if (
              !controller.signal.aborted &&
              request === sessionRequest.current &&
              currentId.current === id
            )
              setError(toUiError(error, "session_history"));
          }
        };
        if (typeof window.requestIdleCallback === "function")
          window.requestIdleCallback(hydrate, { timeout: 800 });
        else window.setTimeout(hydrate, 80);
      }
    } catch (error) {
      if (controller.signal.aborted || request !== sessionRequest.current)
        return;
      setCurrent((value) =>
        value?.id === id
          ? { ...value, loading: false, loadFailed: true }
          : value,
      );
      setError(toUiError(error, "session_load"));
    }
  }
  async function restoreSessionEntry(entryId) {
    const id = currentId.current;
    const result = await get(`/api/session/${id}/entries/${entryId}`);
    if (currentId.current !== id) return;
    setCurrent((value) =>
      value?.id === id
        ? {
            ...value,
            entries: value.entries.map((entry) =>
              entry.id === result.entry.id ? result.entry : entry,
            ),
          }
        : value,
    );
  }
  async function compactContext() {
    const id = currentId.current;
    if (
      !id ||
      running ||
      compactLock.current ||
      current?.loading ||
      current?.parentSessionId
    )
      return;
    compactLock.current = true;
    setCompacting(true);
    setCompactNotice({ id, text: "正在压缩上下文…" });
    try {
      const result = await post(`/api/session/${id}/compact`);
      if (currentId.current === id) {
        await loadSession(id, { preserveScroll: true });
        setCompactNotice({
          id,
          text: result.done
            ? "上下文已压缩"
            : result.stale
              ? "会话已变化，请重试"
              : "没有需要压缩的上下文",
        });
      }
    } catch (error) {
      if (currentId.current === id)
        setCompactNotice({ id, text: "压缩失败，原历史已保留", failed: true });
      setError(toUiError(error, "context_compact"));
    } finally {
      compactLock.current = false;
      setCompacting(false);
    }
  }
  async function deleteSessionEntry(entryId) {
    const id = currentId.current;
    try {
      const result = await api(`/api/session/${id}/entries/${entryId}`, {
        method: "DELETE",
      });
      if (currentId.current === id)
        setCurrent((value) =>
          value?.id === id
            ? {
                ...value,
                entries: (value.entries || [])
                  .filter((entry) => !result.entryIds.includes(entry.id))
                  .map((entry) =>
                    result.promptTurnId &&
                    entry.turnId === result.promptTurnId &&
                    entry.promptText
                      ? { ...entry, promptText: "" }
                      : entry,
                  ),
              }
            : value,
        );
      const data = await get(`/api/session/${id}?limit=1`);
      if (currentId.current === id)
        setCurrent((value) =>
          value?.id === id
            ? { ...value, context: data.context, recovery: data.recovery }
            : value,
        );
      await loadSessions();
    } catch (reason) {
      setError(toUiError(reason, "message_delete"));
    }
  }
  function setSessionRunning(sessionId, value) {
    if (!sessionId) return;
    const updateRunning = (items) =>
      items.map((item) =>
        item.id === sessionId && item.running !== value
          ? { ...item, running: value }
          : item,
      );
    setSessions(updateRunning);
    setWorkspaceSessions((groups) =>
      Object.fromEntries(
        Object.entries(groups).map(([id, items]) => [id, updateRunning(items)]),
      ),
    );
  }
  async function notifyAgentFinished(event) {
    if (
      event?.isSubagent ||
      !event?.sessionId ||
      !["session_run_finished", "error"].includes(event.type)
    )
      return;
    // Agent 循环出错后还会紧接着发出带 reason=error 的 turn_end，交给后者统一通知。
    if (event.type === "error" && event.details?.stage === "agent_loop") return;
    const key = `${event.sessionId}:${event.turnId || event.ts || "finished"}`;
    if (notifiedRuns.current.has(key)) return;
    notifiedRuns.current.add(key);
    if (notifiedRuns.current.size > 100)
      notifiedRuns.current.delete(notifiedRuns.current.values().next().value);
    if (
      event.sessionId === currentId.current &&
      document.visibilityState === "visible" &&
      document.hasFocus()
    )
      return;
    const sessionTitle =
      sessions.find((item) => item.id === event.sessionId)?.title ||
      (event.sessionId === currentId.current ? current?.title : "") ||
      "Agent 任务";
    const failed = event.reason !== "done";
    const title = failed ? "Agent 任务未完成" : "Agent 任务已完成";
    const body = `${sessionTitle} · ${failed ? "运行失败或已停止" : "运行结果已保存，点击查看详情"}`;
    if (window.desktop?.notify) {
      window.desktop.notify({ title, body }).catch(() => {});
      return;
    }
    if (!("Notification" in window)) return;
    const show = () => {
      try {
        new window.Notification(title, { body });
      } catch {}
    };
    if (window.Notification.permission === "granted") show();
    else if (window.Notification.permission === "default")
      window.Notification.requestPermission()
        .then((permission) => {
          if (permission === "granted") show();
        })
        .catch(() => {});
  }
  useEffect(() => {
    eventStreamActive.current = true;
    Promise.all([loadInfo(), loadSessions(false), loadAppCatalog()])
      .then(async ([data]) => {
        if (!data.account?.authenticated) return;
        const refreshed = await post("/api/account/refresh");
        setAccount(refreshed);
      })
      .catch((e) => setError(toUiError(e, "initial_load")));
    connectEvents();
    return () => {
      eventStreamActive.current = false;
      clearTimeout(reconnectTimerRef.current);
      eventSourceRef.current?.close();
    };
  }, []);
  useEffect(() => {
    const key = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        openWorkbench();
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);
  useEffect(() => {
    const openSettings = (event) => {
      closePreview();
      setSettingsTarget(event.detail?.tab ? { tab: event.detail.tab } : null);
      setView("settings");
    };
    window.addEventListener("mli:open-settings", openSettings);
    return () => window.removeEventListener("mli:open-settings", openSettings);
  }, []);
  useEffect(() => {
    const toggle = () => setSidebarOpen((value) => !value);
    window.addEventListener("mli:toggle-sidebar", toggle);
    return () => window.removeEventListener("mli:toggle-sidebar", toggle);
  }, []);
  useLayoutEffect(() => {
    if (view === "task" && followOutput.current)
      requestAnimationFrame(() => scrollConversationToBottom());
  }, [view, current?.id, current?.entries?.length, live, permission]);
  useEffect(() => {
    if (
      view !== "task" ||
      current?.loading ||
      current?.loadFailed ||
      typeof ResizeObserver === "undefined"
    )
      return undefined;
    const stage = stageRef.current;
    if (!stage) return undefined;
    let frame = 0;
    const followResize = () => {
      if (!followOutput.current) return;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(scrollConversationToBottom);
    };
    const observer = new ResizeObserver(followResize);
    for (const child of stage.children) observer.observe(child);
    followResize();
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [view, current?.id, current?.loading, current?.loadFailed]);
  function scrollConversationToBottom() {
    const stage = stageRef.current;
    if (stage) stage.scrollTo({ top: stage.scrollHeight, behavior: "instant" });
  }
  function trackConversationScroll() {
    const stage = stageRef.current;
    if (!stage) return;
    followOutput.current =
      stage.scrollHeight - stage.scrollTop - stage.clientHeight <= 32;
  }
  function connectEvents(manual = false) {
    clearTimeout(reconnectTimerRef.current);
    eventSourceRef.current?.close();
    if (manual) reconnectAttempt.current = 0;
    setConnection({ status: "connecting", attempt: reconnectAttempt.current });
    const es = new EventSource("/api/event");
    eventSourceRef.current = es;
    es.onmessage = (message) => {
      try {
        const event = JSON.parse(message.data);
        if (event.type === "server_connected") {
          reconnectAttempt.current = 0;
          setConnection({ status: "connected", attempt: 0 });
        }
        handleEvent(event);
      } catch {}
    };
    es.onerror = () => {
      es.close();
      if (!eventStreamActive.current) return;
      reconnectAttempt.current += 1;
      const attempt = reconnectAttempt.current,
        delayMs = Math.min(10000, 1000 * 2 ** Math.min(attempt - 1, 3));
      setConnection({ status: "retrying", attempt, delayMs });
      reconnectTimerRef.current = setTimeout(() => connectEvents(), delayMs);
    };
  }
  function handleEvent(e) {
    if (e.type === "app_login_required") {
      setAppRequest(e);
      closePreview();
      setAppTabOpen(true);
      setActiveWorkspaceTab('app-center');
      setView("app-center");
      return;
    }
    if (e.type === "browser_open_required") {
      const id = e.browserId;
      // The bridge owns navigation; this event only registers a background tab.
      setBrowserTabs(tabs => tabs.some(tab => tab.id === id) ? tabs : [...tabs, { id, url: e.url, title: '正在加载…', agentOwned: true }]);
      return;
    }
    if (e.type === "server_connected") {
      get("/api/app-center")
        .then((data) => {
          setAppCatalog(data);
          if (data.pending?.[0]) {
            setAppRequest(data.pending[0]);
            setAppTabOpen(true);
            setActiveWorkspaceTab('app-center');
            setView("app-center");
          }
        })
        .catch(() => {});
      return;
    }
    if (e.type === "account_updated") {
      setAccount(e.account);
      return;
    }
    if (e.type === 'ssh_connection_status') {
      setActiveSshIds(ids => e.connected ? (ids.includes(e.connectionId) ? ids : [...ids, e.connectionId]) : ids.filter(id => id !== e.connectionId));
      if (!e.connected) {
        if (terminalBackendRef.current === e.connectionId) terminalBackendRef.current = '';
        setSshConnectionId(id => id === e.connectionId ? '' : id);
      }
      return;
    }
    if (e.type === "catalog_updated" || e.type === "plugins_reloaded") {
      loadInfo().catch(() => {});
      return;
    }
    if (
      ["terminal_started", "terminal_output", "terminal_exit"].includes(e.type)
    ) {
      const paneId = terminalPaneByRun.current.get(e.terminalId);
      if (!paneId) {
        const queued = terminalEventQueue.current.get(e.terminalId) || [];
        queued.push(e); terminalEventQueue.current.set(e.terminalId, queued);
        return;
      }
      setTerminalPanes(panes => panes.map(pane => pane.id === paneId ? { ...pane, terminal: applyTerminalEvent(pane.terminal, e) } : pane));
      return;
    }
    if (e.type === "workspace_changed") {
      switchTerminalBackend(e.workspace?.kind === 'ssh' ? e.workspace.connectionId : '', { restart: true });
      const pendingAction = pendingWorkspaceAction.current;
      pendingWorkspaceAction.current = null;
      setWorkspaceTabs([]);
      setActiveWorkspaceTab('conversation');
      setSelectedFile(null);
      openWorkbench();
      loadInfo()
        .then(() => loadSessions(false))
        .then(() => {
          if (pendingAction?.type === "select") return loadSession(pendingAction.sessionId);
          if (pendingAction?.type === "delete") return deleteSession(pendingAction.sessionId, pendingAction.title);
        })
        .catch((error) => setError(toUiError(error, "workspace_change")));
      return;
    }
    if (e.type === "workspace_removed") {
      loadInfo().catch(() => {});
      return;
    }
    if (
      [
        "schedule_updated",
        "schedule_run_started",
        "schedule_run_finished",
        "schedule_deferred",
      ].includes(e.type)
    ) {
      setScheduleRevision((value) => value + 1);
      return;
    }
    if (e.type === "channel_updated" || e.type.startsWith("channel_session_")) {
      loadInfo().catch(() => {});
      loadSessions(false).catch(() => {});
      return;
    }
    if (["session_created", "session_updated"].includes(e.type)) loadSessions();
    if (e.type === "session_deleted") {
      if (e.sessionId === currentId.current) openWorkbench();
      loadSessions(false);
      return;
    }
    if (e.type === "session_entries_deleted") {
      if (e.sessionId === currentId.current)
        setCurrent((value) =>
          value
            ? {
                ...value,
                entries: (value.entries || [])
                  .filter((entry) => !e.entryIds.includes(entry.id))
                  .map((entry) =>
                    e.promptTurnId &&
                    entry.turnId === e.promptTurnId &&
                    entry.promptText
                      ? { ...entry, promptText: "" }
                      : entry,
                  ),
              }
            : value,
        );
      return;
    }
    if (
      e.sessionId &&
      ["session_run_started", "user_message", "message_start"].includes(e.type)
    )
      setSessionRunning(e.sessionId, true);
    if (e.sessionId && e.type === "session_run_finished") {
      setSessionRunning(e.sessionId, false);
      if (e.sessionId !== currentId.current) setUnreadSessionIds((items) => new Set(items).add(e.sessionId));
      notifyAgentFinished(e);
    }
    if (e.sessionId && e.type === "error") {
      setSessionRunning(e.sessionId, false);
      if (e.sessionId !== currentId.current) setUnreadSessionIds((items) => new Set(items).add(e.sessionId));
      notifyAgentFinished(e);
    }
    const sameGroup =
      e.rootSessionId &&
      e.rootSessionId === (current?.rootSessionId || currentId.current);
    if (e.type === "agent_group_updated" && sameGroup) {
      setCurrent((value) => (value ? { ...value, group: e.group } : value));
      return;
    }
    if (
      sameGroup &&
      [
        "permission_request",
        "permission_resolved",
        "ui_request",
        "ui_resolved",
      ].includes(e.type)
    ) {
      const id = currentId.current;
      get(`/api/session/${id}?limit=1`)
        .then((data) => {
          if (currentId.current !== id) return;
          setPermission(data.permission || null);
          setUiRequest(data.uiRequests?.[0] || null);
        })
        .catch((error) => setError(toUiError(error, "agent_requests")));
      return;
    }
    if (e.sessionId && e.sessionId !== currentId.current) return;
    if (e.type === "queue_updated")
      setCurrent((x) => (x ? { ...x, queue: e.queue } : x));
    else if (e.type === "goal_updated")
      setCurrent((x) => (x ? { ...x, goal: e.goal } : x));
    else if (e.type === "user_message") {
      if (e.entry)
        setCurrent((x) => {
          if (!x) return x;
          const entries = [...(x.entries || [])],
            optimistic = entries.findIndex(
              (item) =>
                item.optimistic &&
                item.clientMessageId &&
                item.clientMessageId === e.entry.clientMessageId,
            );
          if (optimistic >= 0) entries[optimistic] = e.entry;
          else if (!entries.some((item) => item.id === e.entry.id))
            entries.push(e.entry);
          return {
            ...x,
            entries,
            queue: (x.queue || []).filter(
              (item) => item.queueId !== e.entry.queuedId,
            ),
          };
        });
    } else if (e.type === "message_start") {
      if (e.statistics) setCurrent((x) => x ? { ...x, statistics: e.statistics } : x);
      setRunning(true);
      setLive((x) => {
        const sameTurn =
          Boolean(x) && x.turnId === e.turnId && Array.isArray(x.steps);
        const steps = sameTurn
          ? x.steps.map((item) =>
              item.status === "running" ? { ...item, status: "ok" } : item,
            )
          : [];
        if (!steps.some((item) => item.step === e.step))
          steps.push({
            step: e.step,
            startedAt: e.startedAt,
            text: "",
            thinking: "",
            tools: [],
            status: "running",
          });
        return { turnId: e.turnId, steps };
      });
    } else if (e.type === "text_delta")
      setLive((x) =>
        updateLiveStep(x, e, (step) => ({
          ...step,
          retry: null,
          text: `${step.text || ""}${e.text || ""}`,
        })),
      );
    else if (e.type === "thinking_delta")
      setLive((x) =>
        updateLiveStep(x, e, (step) => ({
          ...step,
          retry: null,
          thinking: `${step.thinking || ""}${e.text || ""}`,
        })),
      );
    else if (e.type === "tool_call")
      setLive((x) =>
        updateLiveStep(x, e, (step) => ({
          ...step,
          retry: null,
          tools: step.tools.some((tool) => tool.id === e.call.id)
            ? step.tools
            : [
                ...step.tools,
                {
                  ...e.call,
                  decision: e.decision,
                  startedAt: e.startedAt,
                  status: "running",
                },
              ],
        })),
      );
    else if (e.type === "tool_result") {
      setLive((x) =>
        updateLiveStep(x, e, (step) => ({
          ...step,
          tools: step.tools.map((tool) =>
            tool.id === e.callId ? { ...tool, ...e, id: tool.id } : tool,
          ),
        })),
      );
      setFileRevision((x) => x + 1);
    } else if (e.type === "model_retry")
      setLive((x) =>
        updateLiveStep(x, e, (step) => ({
          ...step,
          retry: {
            attempt: e.attempt,
            maxAttempts: e.maxAttempts,
            delayMs: e.delayMs,
            message: e.message,
          },
        })),
      );
    else if (e.type === "step_adjusted")
      setLive((x) =>
        updateLiveStep(x, e, (step) => ({
          ...step,
          retry: null,
          status: "adjusted",
        })),
      );
    else if (e.type === "permission_request") setPermission(e.request);
    else if (e.type === "permission_resolved") setPermission(null);
    else if (e.type === "ui_request") setUiRequest(e.request);
    else if (e.type === "ui_resolved")
      setUiRequest((value) => (value?.reqId === e.reqId ? null : value));
    else if (e.type === "session_statistics") {
      setCurrent((x) => x ? { ...x, statistics: e.statistics } : x);
    }
    else if (e.type === "context_update") {
      setCurrent((x) => (x ? { ...x, context: e.context } : x));
      setLive((x) => (x ? { ...x, context: e.context } : x));
    } else if (e.type === "compaction")
      setLive((x) => ({
        ...(x || { turnId: e.turnId, steps: [] }),
        compaction: { used: e.used, summary: e.summary },
      }));
    else if (e.type === "turn_end") {
      const queued = Boolean(current?.queue?.length);
      setLive(null);
      loadSession(currentId.current, { preserveScroll: true }).then(() => {
        if (queued) setRunning(true);
      });
    } else if (e.type === "session_run_finished") {
      setRunning(false);
      setLive(null);
      loadSession(currentId.current, { preserveScroll: true });
    } else if (e.type === "error") {
      setRunning(false);
      setSessionRunning(e.sessionId, false);
      setLive(null);
      setError({ message: e.message || "Agent 运行失败", details: e.details });
      loadSession(currentId.current, { preserveScroll: true });
    }
  }
  function openWorkbench() {
    if (view === 'film-canvas' && currentId.current && activeWorkspace) {
      try { localStorage.setItem(`mli-film-session:${activeWorkspace.id || activeWorkspace.path || 'default'}`, currentId.current); } catch {}
    }
    sessionRequest.current += 1;
    sessionAbort.current?.abort();
    currentId.current = null;
    followOutput.current = true;
    setCurrent(null);
    setLive(null);
    setPermission(null);
    setUiRequest(null);
    setRunning(false);
    setPendingMode(savedPermissionMode());
    setPreviewOpen(false);
    setPreviewMedia(null);
    setActiveWorkspaceTab('conversation');
    setView("workbench");
  }
  async function resolveUiRequest(value) {
    const request = uiRequest;
    if (!request || !currentId.current) return;
    try {
      await post(
        `/api/session/${request.sessionId || currentId.current}/ui/${request.reqId}`,
        { value },
      );
      setUiRequest(null);
    } catch (e) {
      setError(toUiError(e, "ui_request"));
    }
  }
  function addWorkspace(event) { setWorkspaceAddAnchor(event?.currentTarget?.getBoundingClientRect?.().toJSON?.() || null); setWorkspaceSessionTarget(null); setWorkspaceAddOpen(true); reloadSshConnections().catch(() => {}); }
  function changeWorkspaceFromComposer(event) { setWorkspaceAddAnchor(event?.currentTarget?.getBoundingClientRect?.().toJSON?.() || null); setWorkspaceSessionTarget(current?.id || null); setWorkspaceAddOpen(true); reloadSshConnections().catch(() => {}); }
  async function createWorkspaceFromDialog(input) {
    if (input.kind === 'ssh') {
      await setSshWorkspaceRoot(input.connectionId, input.path);
      input = { kind: 'ssh', connectionId: input.connectionId };
    }
    const result = await post(workspaceSessionTarget ? `/api/session/${workspaceSessionTarget}/workspace` : '/api/workspaces', input);
    await loadInfo(); await loadSessions(false);
    if (workspaceSessionTarget) await loadSession(workspaceSessionTarget);
    else openWorkbench();
    return result.workspace;
  }
  async function cloneWorkspaceFromDialog({ url, workspace }) {
    if (!workspace?.id || !workspace.path) throw new Error('请先选择本地工作目录');
    if (workspace.kind === 'ssh') throw new Error('当前为 SSH 工作区，暂不支持本机克隆');
    const result = await post('/api/workspaces/clone', { url, workspaceId: workspace.id });
    setFileRevision(value => value + 1);
    setToast({ id: Date.now(), message: result.mode === 'reference' ? `未找到 Git，仓库地址已保存到 ${result.name}，供 Agent 读取` : `已克隆到当前工作区：${result.name}` });
    return result;
  }
  async function loadWorkspaceRepositories(workspace) {
    if (!workspace?.id || workspace.kind === 'ssh') return [];
    const result = await api(`/api/workspaces/repositories?workspaceId=${encodeURIComponent(workspace.id)}`);
    return result.repositories;
  }
  async function chooseWorkspaceFromDialog(workspace) {
    if (workspace.kind === 'ssh' && !activeSshIds.includes(workspace.connectionId)) throw new Error('请先连接 SSH 服务器');
    if (workspaceSessionTarget) {
      await post(`/api/session/${workspaceSessionTarget}/workspace`, workspace.kind === 'ssh' ? { kind: 'ssh', connectionId: workspace.connectionId } : { path: workspace.path });
      await loadInfo(); await loadSessions(false); await loadSession(workspaceSessionTarget);
    } else { await activateWorkspace(workspace.id); await loadInfo(); await loadSessions(false); openWorkbench(); }
  }
  async function activateWorkspace(id) {
    await post(`/api/workspaces/${id}/activate`);
  }
  async function selectSshWorkspace(id) {
    const workspace = workspaces.find(item => item.id === id);
    if (!workspace || workspace.kind !== 'ssh' || !activeSshIds.includes(workspace.connectionId)) {
      throw new Error('SSH 工作区不存在或连接已断开');
    }
    if (workspace.id !== activeWorkspace?.id) {
      await activateWorkspace(id);
      await loadInfo();
      await loadSessions(false);
      await switchTerminalBackend(workspace.connectionId);
      openWorkbench();
    }
    return true;
  }
  async function removeWorkspaceFromList(workspace) {
    try {
      await api(`/api/workspaces/${workspace.id}`, { method: "DELETE" });
      if (workspace.active) {
        openWorkbench();
        setSelectedFile(null);
        setDraft("");
        setAttachments([]);
      }
      await loadInfo();
      await loadSessions(false);
    } catch (e) {
      setError(toUiError(e, "workspace_remove"));
    }
  }
  async function createSessionInWorkspace(id) {
    if (id && id !== activeWorkspace?.id)
      await post(`/api/workspaces/${id}/activate`);
    await loadInfo();
    await loadSessions(false);
    openWorkbench();
  }
  async function addDroppedWorkspace(path) {
    if (!path) return;
    try {
      await post("/api/workspaces", { path });
      await loadInfo();
      await loadSessions(true);
    } catch (e) {
      setError(toUiError(e, "workspace_add"));
    }
  }
  async function deleteSession(id, title) {
    if (id === currentId.current && running) {
      setError({
        message: "会话正在运行，停止后才能删除",
        details: { stage: "session_delete", sessionId: id },
      });
      return;
    }
    if (
      !(await confirmAction(`删除会话“${title || "未命名会话"}”？`, {
        description: "此操作不可撤销。",
      }))
    )
      return;
    try {
      await api(`/api/session/${id}`, { method: "DELETE" });
      if (id === currentId.current) openWorkbench();
      await loadSessions(false);
    } catch (e) {
      setError(toUiError(e, "session_delete"));
    }
  }
  async function send(override = null, extraAttachments = []) {
    if (attachmentLoading || compactLock.current) return false;
    const direct = typeof override === "string";
    const keepFilmCanvasOpen = direct && (view === "film-canvas" || view === "file");
    const value = (direct ? override : draft).trim();
    const pending = direct ? extraAttachments : [...attachments, ...extraAttachments];
    if ((!value && !pending.length) || !activeWorkspace) return false;
    const selectedModel = info?.models?.find(item => item.id === info?.activeModelId);
    if (pending.some(item => item.name === '文档选区.png') && selectedModel?.capabilities?.image === false) {
      setError('当前模型不支持图片，请切换支持图片的模型，或关闭“附带可见截图”后重试。');
      return false;
    }
    const clientMessageId = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    if (!direct) {
      setDraft("");
      setAttachments([]);
    }
    if (running && current) {
      try {
        const result = await post(`/api/session/${current.id}/queue`, {
          text: value,
          attachments: pending.map(({ dataUrl, name, mime }) => ({
            dataUrl,
            name,
            mime,
          })),
        });
        setCurrent((x) => (x ? { ...x, queue: result.queue } : x));
        return true;
      } catch (e) {
        if (!direct) { setDraft(value); setAttachments(pending); }
        setError(toUiError(e, "queue_send"));
        return false;
      }
      return;
    }
    setRunning(true);
    try {
      let target = current;
      if (!target) {
        const created = await post("/api/session", {
          title:
            (
              splitComposerReferences(value).text.trim() ||
              splitComposerReferences(value)
                .references.map((item) => item.name)
                .join("、")
            ).slice(0, 40) || "附件任务",
          mode: pendingMode,
        });
        currentId.current = created.id;
        if (pendingExpert?.id)
          await post(`/api/session/${created.id}/expert`, {
            expertId: pendingExpert.id,
          });
        target = await get(`/api/session/${created.id}`);
        setPendingExpert(null);
        setView(keepFilmCanvasOpen ? view : "task");
        await loadSessions();
      }
      const optimistic = {
        id: `optimistic-${clientMessageId}`,
        type: "message",
        role: "user",
        content: pending.length
          ? [
              { type: "text", text: value },
              ...pending.map((item) => ({
                type: attachmentKind(item.mime),
                dataUrl: item.dataUrl,
                name: item.name,
                mime: item.mime,
              })),
            ]
          : value,
        clientMessageId,
        optimistic: true,
        ts: Date.now(),
      };
      setCurrent({
        ...target,
        mode: target.mode || pendingMode,
        entries: [...(target.entries || []), optimistic],
      });
      await post(`/api/session/${target.id}/message`, {
        text: value,
        clientMessageId,
        attachments: pending.map(({ dataUrl, name, mime }) => ({
          dataUrl,
          name,
          mime,
        })),
      });
      return true;
    } catch (e) {
      setRunning(false);
      setCurrent((x) =>
        x
          ? {
              ...x,
              entries: (x.entries || []).filter(
                (item) => item.clientMessageId !== clientMessageId,
              ),
            }
          : x,
      );
      if (!direct) { setAttachments(pending); setDraft(value); }
      if (e.code === "ACCOUNT_REQUIRED" || e.details?.status === 401)
        setAccountOpen(true);
      setError(toUiError(e, "message_send"));
      return false;
    }
  }
  const canvasSessionKey = () => `mli-film-session:${activeWorkspace?.id || activeWorkspace?.path || 'default'}`;
  async function openFilmCanvas(sourceTabId) {
    closePreview();
    // A canvas is one workspace surface, so all entry points reuse its tab.
    const existing = browserTabs.find(tab => tab.kind === 'film-canvas');
    const id = existing?.id || sourceTabId || `canvas-${crypto.randomUUID()}`;
    setBrowserTabs(tabs => tabs.some(tab => tab.id === id)
      ? tabs.map(tab => tab.id === id ? { ...tab, kind: 'film-canvas', title: 'AI 画布', url: '' } : tab)
      : [...tabs, { id, kind: 'film-canvas', title: 'AI 画布', url: '' }]);
    setActiveWorkspaceTab(id);
    setView('film-canvas');
    const remembered = localStorage.getItem(canvasSessionKey());
    const fallback = (workspaceSessions[activeWorkspace?.id] || (activeWorkspace?.active ? sessions : []))[0]?.id;
    const targetId = remembered || fallback;
    if (targetId && targetId !== currentId.current) {
      try { await loadSession(targetId, { preserveScroll: true }); } catch {}
    }
  }
  async function sendFromCanvas(...args) {
    const result = await send(...args);
    if (result && currentId.current) localStorage.setItem(canvasSessionKey(), currentId.current);
    return result;
  }
  async function showCapabilityGuide() {
    if (!activeWorkspace || running) return;
    window.dispatchEvent(new CustomEvent("mli:capability-guide-status", { detail: { status: "loading" } }));
    const demoModel = info?.models?.find((model) =>
      info?.providers?.some(
        (provider) =>
          provider.id === model.providerId && provider.protocol === "mock",
      ),
    );
    try {
      if (demoModel && demoModel.id !== info?.activeModelId) {
        await post("/api/settings", {
          action: "activate_model",
          modelId: demoModel.id,
        });
        await reloadConfiguration();
      }
      await send(
        "请详细介绍魔力工作台能做什么，并给我一份从添加工作目录到完成任务、查看结果和继续修改的完整操作说明。请覆盖资料整理、文档办公、表格数据、演示文稿、代码与网站、写作创作、图片音视频、网页与桌面操作、会议与语音、定时任务、应用与插件、权限与模型配置，并给出可直接复制的提示词示例。",
      );
    } catch (error) {
      setError(toUiError(error, "capability_guide"));
    } finally {
      window.dispatchEvent(new CustomEvent("mli:capability-guide-status", { detail: { status: "idle" } }));
    }
  }
  async function adjustQueued(item) {
    try {
      const result = await post(
        `/api/session/${current.id}/queue/${item.queueId}/adjust`,
      );
      setCurrent((x) => (x ? { ...x, queue: result.queue } : x));
    } catch (e) {
      setError(toUiError(e, "queue_adjust"));
    }
  }
  async function editQueued(item) {
    try {
      const restored = await Promise.all(
        (item.attachments || []).map(async (part) => {
          const response = await fetch(part.url);
          if (!response.ok) throw new Error("附件读取失败");
          const blob = await response.blob();
          const dataUrl = await new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result);
            reader.onerror = reject;
            reader.readAsDataURL(blob);
          });
          return {
            id: part.attachmentId,
            dataUrl,
            name: part.name,
            mime: part.mime,
            size: blob.size,
          };
        }),
      );
      const result = await api(
        `/api/session/${current.id}/queue/${item.queueId}`,
        { method: "DELETE" },
      );
      setDraft(result.entry.text);
      setAttachments(restored);
      setCurrent((x) => (x ? { ...x, queue: result.queue } : x));
    } catch (e) {
      setError(toUiError(e, "queue_edit"));
    }
  }
  async function setMode(mode) {
    if (running) return;
    if (current) await post("/api/session/" + current.id + "/mode", { mode });
    await post("/api/ui/preferences", { defaultPermissionMode: mode });
    rememberPermissionMode(mode);
    setPendingMode(mode);
    if (current) await loadSession(current.id);
  }
  async function setDesktop(enabled) {
    try {
      await post("/api/ui/preferences", { desktopEnabled: Boolean(enabled) });
      await loadInfo();
      if (currentId.current) await loadSession(currentId.current, { preserveScroll: true });
    } catch (error) {
      setError(toUiError(error, "desktop_session"));
    }
  }
  async function applyExpert(expert) {
    if (!expert) return;
    if (running) {
      setError({
        message: "会话运行中，不能切换专家",
        details: { stage: "expert_switch" },
      });
      return;
    }
    try {
      let target = current;
      if (!target) {
        if (!activeWorkspace) throw new Error("请先添加或选择工作目录");
        const created = await post("/api/session", {
          title: `${expert.name} · 新会话`,
          mode: pendingMode,
        });
        currentId.current = created.id;
        await post(`/api/session/${created.id}/expert`, {
          expertId: expert.id,
        });
        await loadSessions();
        await loadSession(created.id);
        return;
      }
      await post(`/api/session/${target.id}/expert`, { expertId: expert.id });
      await loadSession(target.id);
    } catch (e) {
      setError(toUiError(e, "expert_switch"));
    }
  }
  async function clearExpert() {
    if (!current) {
      setPendingExpert(null);
      return;
    }
    if (running) {
      setError({
        message: "会话运行中，不能取消专家引用",
        details: { stage: "expert_clear" },
      });
      return;
    }
    try {
      await post(`/api/session/${current.id}/expert`, { expertId: "" });
      await loadSession(current.id);
    } catch (e) {
      setError(toUiError(e, "expert_clear"));
    }
  }
  function openFile(file) {
    setSelectedFile(file || null);
    setPreviewMedia(null);
    if (file) {
      const id = `file:${activeWorkspace?.path || ''}:${file.path}`;
      setWorkspaceTabs(tabs => tabs.some(tab => tab.id === id) ? tabs.map(tab => tab.id === id ? { ...tab, file } : tab) : [...tabs, { id, file, workspace: activeWorkspace }]);
      setActiveWorkspaceTab(id);
      setView('file');
    } else { setActiveWorkspaceTab('conversation'); setView(current ? 'task' : 'workbench'); }
    if (window.innerWidth <= 800) setSidebarOpen(false);
  }
  async function moveRemoteFileToFolder(item) {
    return promptAction('移动到远程文件夹（相对路径）', item ? parentPath(item.path) : '');
  }
  function openMediaPreview(item) {
    if (item?.type === "file" && item.workspacePath) {
      openFile({ name: item.name, path: item.workspacePath, type: "file" });
      return;
    }
    if (!item?.dataUrl && !item?.url) return;
    setPreviewMedia(item);
    setSelectedFile(null);
    setPreviewOpen(true);
    const id = `media:${item.dataUrl || item.url}`;
    setWorkspaceTabs(tabs => tabs.some(tab => tab.id === id) ? tabs : [...tabs, { id, media: item, workspace: activeWorkspace }]);
    setActiveWorkspaceTab(id);
    setView('file');
  }
  function selectWorkspaceTab(id) {
    const snapshot = tabSnapshot.current;
    const tab = snapshot?.tabs.find(item => item.id === id);
    if (!tab) return;
    setActiveWorkspaceTab(id);
    if (tab.type === 'file') setSelectedFile(tab.file || null);
    setView(snapshot.terminalOwner?.id === id ? 'terminal' : tab.view);
  }
  async function closeWorkspaceTab(id) {
    if (id === 'conversation' || closingTabs.current.has(id)) return;
    closingTabs.current.add(id);
    try {
      let snapshot = tabSnapshot.current;
      const tab = snapshot?.tabs.find(item => item.id === id);
      if (!tab) return;
      if (tab.dirty && !(await confirmAction(`“${tab.file?.name || '文件'}”有未保存修改，关闭并放弃修改吗？`, { confirmLabel: '放弃修改并关闭' }))) return;
      // Confirmation can remain open while the user navigates. Use the latest selection.
      snapshot = tabSnapshot.current;
      if (!snapshot.tabs.some(item => item.id === id)) return;
      const next = tabAfterClose(snapshot.tabs.map(item => item.id), snapshot.activeId, id);
      if (snapshot.terminalOwner?.id === id) closeTerminal({ restore: false });
      if (snapshot.activeId === id) selectWorkspaceTab(next);
      if (tab.type === 'app-center') setAppTabOpen(false);
      else if (tab.type === 'file') setWorkspaceTabs(tabs => tabs.filter(item => item.id !== id));
      else {
        setBrowserTabs(tabs => tabs.filter(item => item.id !== id));
        // Release native resources after updating the UI; bridge latency must not steal focus.
        try { await window.desktop?.closeBrowserTab?.(id); } catch {}
      }
    } finally { closingTabs.current.delete(id); }
  }
  function newBrowserTab() {
    const id = `browser-${crypto.randomUUID()}`;
    setBrowserTabs(tabs => [...tabs, { id, url: '', title: '新标签页' }]);
    setActiveWorkspaceTab(id);
    setView('browser');
  }
  function openSavedApp(appId) {
    setAppRequest({ appId, requestId: `manual-${Date.now()}` });
    setAppTabOpen(true);
    setActiveWorkspaceTab('app-center');
    setView('app-center');
  }
  function updateBrowserTab(id, state) {
    setBrowserTabs(tabs => tabs.map(tab => tab.id === id ? { ...tab, url: state.url || tab.url, title: state.title || tab.title } : tab));
  }
  function closePreview() {
    setPreviewOpen(false);
    setPreviewMedia(null);
  }
  function openTerminal() {
    const id = workspaceTabId(view, activeWorkspaceTab, terminalTabOwner) || 'conversation';
    if (view !== 'terminal') terminalReturnView.current = { view, activeWorkspaceTab: id };
    if (view !== 'terminal') setTerminalTabOwner({ view, id });
    setView("terminal");
    if (window.innerWidth <= 800) setSidebarOpen(false);
  }
  async function manageGoal() {
    if (!current) return;
    const text = await promptAction('设置持续目标', current.goal?.text || '');
    if (text == null) return;
    try {
      const result = await post(`/api/session/${current.id}/goal`, { text, status: text.trim() ? 'active' : 'completed' });
      setCurrent(value => value ? { ...value, goal: result.goal } : value);
    } catch (error) { setError(toUiError(error, 'goal')); }
  }
  async function clearGoal() {
    if (!current?.goal?.text) return;
    const accepted = await confirmAction('清除当前目标？', {
      confirmLabel: '清除目标',
      description: '清除后，后续消息将不再把它作为持续目标。',
    });
    if (!accepted) return;
    try {
      const result = await post(`/api/session/${current.id}/goal`, { text: '', status: 'completed' });
      setCurrent(value => value ? { ...value, goal: result.goal } : value);
    } catch (error) { setError(toUiError(error, 'goal')); }
  }
  async function runTerminal(paneId, command) {
    const pane = terminalPanes.find(item => item.id === paneId);
    if (!String(command || '').trim() || pane?.launching || ['running', 'starting'].includes(pane?.terminal?.status)) return false;
    setTerminalPanes(panes => panes.map(item => item.id === paneId ? { ...item, launching: true } : item));
    try {
      const result = await post("/api/terminal/run", { command });
      terminalPaneByRun.current.set(result.terminalId, paneId);
      const events = terminalEventQueue.current.get(result.terminalId) || [];
      terminalEventQueue.current.delete(result.terminalId);
      setTerminalPanes(panes => panes.map(item => item.id === paneId ? { ...item, launching: false, terminal: createTerminalSession(item.terminal, result, events) } : item));
      setView("terminal");
      return true;
    } catch (e) {
      setError(toUiError(e, "terminal_run"));
      setTerminalPanes(panes => panes.map(item => item.id === paneId ? { ...item, launching: false } : item));
      return false;
    }
  }
  async function reloadSshConnections() {
    const result = await get('/api/ssh/connections');
    const credentials = await window.desktop?.sshCredentialStatus?.().catch(() => null);
    const connections = (result.connections || []).map(c => ({ ...c, passwordSaved: Boolean(credentials?.savedIds.includes(c.id)) }));
    setSshConnections(connections);
    setActiveSshIds((result.active || []).map(item => item.id));
    setSshConnectionId(current => current && connections.some(item => item.id === current) ? current : '');
    return result;
  }
  async function saveSshConnection(connection) {
    const { password, rememberPassword, ...configuration } = connection;
    const saved = window.desktop?.sshSaveConnection
      ? await window.desktop.sshSaveConnection(connection)
      : (await post('/api/ssh/connections', configuration)).connection;
    await reloadSshConnections();
    return saved;
  }
  async function probeSshHost(id) {
    return window.desktop?.sshProbe ? window.desktop.sshProbe(id) : post(`/api/ssh/connections/${id}/probe`);
  }
  async function trustAndConnectSsh(id, fingerprint, passphrase, password, rememberPassword) {
    if (fingerprint) { if(window.desktop?.sshConfirmHostKey)await window.desktop.sshConfirmHostKey({id,fingerprint});else await post(`/api/ssh/connections/${id}/confirm-host-key`, { fingerprint }); }
    if (window.desktop?.sshConnect) await window.desktop.sshConnect({ id, passphrase, password, rememberPassword });
    else await post(`/api/ssh/connections/${id}/connect`, { passphrase, password });
    await reloadSshConnections();
    await switchTerminalBackend(id);
  }
  async function disconnectSsh(id) {
    if (sshConnectionId === id) await switchTerminalBackend('');
    await post(`/api/ssh/connections/${id}/disconnect`);
    await reloadSshConnections();
  }
  async function deleteSshConnection(id) {
    if (sshConnectionId === id) await switchTerminalBackend('');
    if (window.desktop?.sshDeleteConnection) await window.desktop.sshDeleteConnection(id);
    else await api(`/api/ssh/connections/${id}`, { method: 'DELETE' });
    await reloadSshConnections();
  }
  async function browseSshWorkspace(id, remotePath) {
    return post(`/api/ssh/connections/${id}/workspace`, { path: remotePath || '/', action: 'browse' });
  }
  async function validateSshWorkspace(id, remotePath) {
    return post(`/api/ssh/connections/${id}/workspace`, { path: remotePath });
  }
  async function setSshWorkspaceRoot(id, remotePath) {
    const result = await post(`/api/ssh/connections/${id}/workspace/root`, { path: remotePath });
    await reloadSshConnections();
    return result.workspace;
  }
  async function readSshMetrics(id) {
    return get(`/api/ssh/connections/${id}/metrics`);
  }
  async function addSshWorkspace(id) {
    const result = await post('/api/workspaces', { kind: 'ssh', connectionId: id });
    return result.workspace;
  }
  async function readSshGitInfo(id) {
    return get(`/api/ssh/connections/${id}/git`);
  }
  async function updateSshGitRemote(id, change) {
    return post(`/api/ssh/connections/${id}/git`, change);
  }
  async function readWorkspaceGitInfo(workspace) {
    return workspace?.kind === 'ssh'
      ? readSshGitInfo(workspace.connectionId)
      : get(`/api/workspaces/${workspace.id}/git`);
  }
  async function updateWorkspaceGitRemote(workspace, change) {
    return workspace?.kind === 'ssh'
      ? updateSshGitRemote(workspace.connectionId, change)
      : post(`/api/workspaces/${workspace.id}/git`, change);
  }
  async function runWorkspaceGitAction(workspace, operation) {
    const body = { action: 'operation', operation };
    return workspace?.kind === 'ssh'
      ? post(`/api/ssh/connections/${workspace.connectionId}/git`, body)
      : post(`/api/workspaces/${workspace.id}/git`, body);
  }
  async function switchTerminalBackend(id, { restart = false } = {}) {
    const switchBackend = async () => {
      if (id === terminalBackendRef.current && !restart) return;
      if (terminalPanes.some(pane => pane.launching)) {
        setError(toUiError(new Error('终端正在启动，请稍后切换执行位置。'), 'ssh_terminal'));
        return;
      }
      const runningIds = terminalPanes.map(pane => pane.terminal?.terminalId).filter(Boolean);
      await Promise.all(runningIds.map(terminalId => post(`/api/terminal/${terminalId}/stop`).catch(() => {})));
      if (runningIds.length) await new Promise(resolve => setTimeout(resolve, 600));
      setTerminalPanes(panes => panes.map(pane => ({ ...pane, terminal: null, launching: false })));
      terminalBackendRef.current = id;
      setSshConnectionId(id);
    };
    const pending = terminalSwitchQueue.current.then(switchBackend, switchBackend);
    terminalSwitchQueue.current = pending.catch(() => {});
    return pending;
  }
  async function startInteractiveTerminal(paneId, dimensions = {}) {
    const pane = terminalPanes.find(item => item.id === paneId);
    if (pane?.launching) return false;
    if (pane?.terminal?.terminalId && ['running', 'starting'].includes(pane.terminal.status)) return pane.terminal.terminalId;
    const { sshConnectionId: selectedSshId = '', ...terminalSize } = dimensions;
    if (selectedSshId && !activeSshIds.includes(selectedSshId)) {
      setError(toUiError(new Error('请先在 SSH 服务器管理中连接此主机。'), 'ssh_terminal'));
      return false;
    }
    setTerminalPanes(panes => panes.map(item => item.id === paneId ? { ...item, launching: true } : item));
    try {
      const result = await post('/api/terminal/interactive', { ...terminalSize, ...(selectedSshId ? { sshConnectionId: selectedSshId } : {}) });
      terminalPaneByRun.current.set(result.terminalId, paneId);
      const events = terminalEventQueue.current.get(result.terminalId) || [];
      terminalEventQueue.current.delete(result.terminalId);
      if (terminalCloseRequested.current.delete(paneId)) {
        await post(`/api/terminal/${result.terminalId}/stop`).catch(() => {});
        return false;
      }
      setTerminalPanes(panes => panes.map(item => item.id === paneId ? { ...item, launching: false, terminal: createTerminalSession(item.terminal, result, events) } : item));
      return result.terminalId;
    } catch (e) {
      setError(toUiError(e, 'terminal_start'));
      setTerminalPanes(panes => panes.map(item => item.id === paneId ? { ...item, launching: false } : item));
      return false;
    }
  }
  async function writeInteractiveTerminal(terminalId, data) {
    if (!terminalId || !data) return;
    try { await post(`/api/terminal/${terminalId}/input`, { data }); } catch (e) { setError(toUiError(e, 'terminal_input')); }
  }
  async function resizeInteractiveTerminal(terminalId, dimensions) {
    if (!terminalId) return;
    try { await post(`/api/terminal/${terminalId}/resize`, dimensions); } catch {}
  }
  async function stopTerminal(paneId) {
    const terminalId = terminalPanes.find(item => item.id === paneId)?.terminal?.terminalId;
    if (!terminalId) return;
    try {
      await post(`/api/terminal/${terminalId}/stop`);
    } catch (e) {
      setError(toUiError(e, "terminal_stop"));
    }
  }
  function clearTerminal(paneId) {
    setTerminalPanes(panes => panes.map(pane => pane.id === paneId && pane.terminal ? { ...pane, terminal: { ...pane.terminal, lines: [] } } : pane));
  }
  function addTerminalPane(id) {
    setTerminalPanes(panes => [...panes, { id: typeof id === 'string' ? id : `terminal-${++terminalPaneSequence.current}`, terminal: null, launching: false }]);
  }
  function closeTerminalPane(paneId) {
    const pane = terminalPanes.find(item => item.id === paneId);
    if (pane?.launching && !pane?.terminal?.terminalId) terminalCloseRequested.current.add(paneId);
    if (pane?.terminal?.terminalId) post(`/api/terminal/${pane.terminal.terminalId}/stop`).catch(() => {});
    setTerminalPanes(panes => panes.length <= 1 ? panes : panes.filter(item => item.id !== paneId));
  }
  function closeTerminal({ restore = true } = {}) {
    setTerminalTabOwner(null);
    for (const pane of terminalPanes) {
      if (pane.launching && !pane.terminal?.terminalId) terminalCloseRequested.current.add(pane.id);
      if (pane.terminal?.terminalId) post(`/api/terminal/${pane.terminal.terminalId}/stop`).catch(() => {});
    }
    terminalPaneByRun.current.clear(); terminalEventQueue.current.clear();
    setTerminalPanes([{ id: `terminal-${++terminalPaneSequence.current}`, terminal: null, launching: false }]);
    if (!restore) return;
    const destination = terminalReturnView.current;
    const target = tabSnapshot.current?.tabs.find(tab => tab.id === destination.activeWorkspaceTab);
    setActiveWorkspaceTab(target?.id || 'conversation');
    if (target?.type === 'file') setSelectedFile(target.file || null);
    setView(target?.view || (current ? 'task' : 'workbench'));
  }
  function openAsset(asset) {
    setSelectedAsset(asset);
    setView("asset");
    if (window.innerWidth <= 800) setSidebarOpen(false);
  }
  const entries = useMemo(() => current?.entries || [], [current]);
  const hasSessionContext =
    Boolean(
      current?.loading ||
      current?.loadFailed ||
      current?.parentSessionId ||
      current?.group?.tasks?.length,
    ) ||
    entries.some((entry) => !["meta", "state"].includes(entry.type)) ||
    Boolean(live);
  const stop = () => current && post(`/api/session/${current.id}/abort`);
  async function resumeTask() {
    if (!current?.recovery?.available || running) return;
    setRunning(true);
    try {
      await post(`/api/session/${current.id}/resume`, {
        checkpointId: current.recovery.checkpointId,
      });
    } catch (error) {
      setRunning(false);
      if (error.code === "ACCOUNT_REQUIRED") setAccountOpen(true);
      setError(toUiError(error, "task_resume"));
      await loadSession(current.id, { preserveScroll: true });
    }
  }
  async function copyConversation() {
    if (!current) return;
    try {
      const source = await get(`/api/session/${current.id}`);
      const text = (source.entries || [])
        .filter(
          (entry) => entry.type === "message" || entry.type === "task_summary",
        )
        .map((entry) => {
          const role =
            entry.role === "user"
              ? "用户"
              : entry.role === "tool"
                ? "工具"
                : entry.type === "task_summary"
                  ? "任务结果"
                  : "Agent";
          const body = Array.isArray(entry.content)
            ? entry.content
                .filter((part) => part.type === "text")
                .map((part) => part.text)
                .join("\n")
            : entry.text || entry.content || entry.summaryText || "";
          return `${role}:\n${body}`;
        })
        .filter(Boolean)
        .join("\n\n");
      await copyToClipboard(text, "conversation_copy");
    } catch {
      setError({
        message: "复制失败，请检查剪贴板权限",
        details: { stage: "conversation_copy" },
      });
    }
  }
  async function forkCurrentSession() {
    if (!current || running) return;
    try {
      const result = await post(`/api/session/${current.id}/fork`);
      await loadSessions(false);
      await loadSession(result.id);
    } catch (e) {
      setError(toUiError(e, "session_fork"));
    }
  }
  async function refreshAccount() {
    try {
      const data = await post("/api/account/refresh");
      setAccount(data);
    } catch (e) {
      setError(toUiError(e, "account_refresh"));
    }
  }
  async function switchAccountSubject(organizationId) {
    try {
      const data = await post("/api/account/subject", { organizationId });
      setAccount(data);
      await reloadConfiguration();
    } catch (e) {
      setError(toUiError(e, "account_subject_switch"));
    }
  }
  async function handleLogin(next) {
    setAccount(next);
    try {
      await reloadConfiguration();
    } catch (e) {
      setError(toUiError(e, "account_login_refresh"));
    }
  }
  async function logout() {
    const data = await post("/api/account/logout");
    setAccount(data);
    setAccountOpen(false);
  }
  const toggleSidebar = () => setSidebarOpen((x) => !x);
  const toggleContextPopup = () =>
    setContextPopupOpen((current) => {
      const next = !current;
      if (next) {
        setRightPanel(null);
        closePreview();
        try {
          localStorage.removeItem("mli.right-panel");
        } catch {}
      }
      try {
        localStorage.setItem("mli.context-panel-open", String(next));
      } catch {}
      return next;
    });
  const updateRightPanel = (panel) =>
    setRightPanel((current) => {
      const next = current === panel ? null : panel;
      if (next) setContextPopupOpen(false);
      try {
        if (next) localStorage.setItem("mli.right-panel", next);
        else localStorage.removeItem("mli.right-panel");
        localStorage.setItem(
          "mli.context-panel-open",
          String(next === "context"),
        );
      } catch {}
      return next;
    });
  const openRightPanel = (panel) => {
    setContextPopupOpen(false);
    setRightPanel(panel);
    try {
      localStorage.setItem("mli.right-panel", panel);
      localStorage.setItem(
        "mli.context-panel-open",
        String(panel === "context"),
      );
    } catch {}
  };
  function startSidebarResize(event) {
    if (window.innerWidth <= 800 || !sidebarOpen) return;
    event.preventDefault();
    const startX = event.clientX,
      startWidth = sidebarWidth;
    const move = (nextEvent) => {
      const width = Math.max(
        240,
        Math.min(520, startWidth + nextEvent.clientX - startX),
      );
      setSidebarWidth(width);
      localStorage.setItem("mli.sidebar-width", String(width));
    };
    const finish = () => {
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", finish);
    };
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", finish, { once: true });
  }
  function startRightPanelResize(event) {
    if (window.innerWidth <= 800 || rightPanelContent !== "files") return;
    event.preventDefault();
    const startX = event.clientX,
      startWidth = rightPanelWidth;
    const move = (nextEvent) => {
      const availableWidth = Math.max(260, window.innerWidth - sidebarWidth - 320);
      const width = Math.max(
        260,
        Math.min(640, availableWidth, startWidth + startX - nextEvent.clientX),
      );
      setRightPanelWidth(width);
      localStorage.setItem("mli.right-panel-width", String(width));
    };
    const finish = () => {
      setRightPanelResizing(false);
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", finish);
      window.removeEventListener("pointercancel", finish);
    };
    setRightPanelResizing(true);
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", finish, { once: true });
    window.addEventListener("pointercancel", finish, { once: true });
  }
  const whiteboardKey = current?.id
    ? `session:${current.id}`
    : `workspace:${activeWorkspace?.id || "default"}`;
  if (!whiteboardDrafts.current.has(whiteboardKey))
    whiteboardDrafts.current.set(whiteboardKey, { current: null });
  async function manageSubagents(action) {
    try {
      await action();
      if (currentId.current)
        await loadSession(currentId.current, { preserveScroll: true });
      return true;
    } catch (error) {
      setError(toUiError(error, "subagents"));
      return false;
    }
  }
  const subagentPanel = current ? (
    <SubagentPanel
      key={current.id}
      current={current}
      open={agentWorkspaceOpen}
      onClose={() => setAgentWorkspaceOpen(false)}
      onStop={(agentId) =>
        manageSubagents(() =>
          post(`/api/session/${current.id}/agents/${agentId}/stop`),
        )
      }
      onMessage={(agentId, text, kind) =>
        manageSubagents(() =>
          post(`/api/session/${current.id}/agents/${agentId}/message`, {
            text,
            kind,
          }),
        )
      }
    />
  ) : null;
  const composer = (
    <Composer
      key={whiteboardKey}
      boardDraft={whiteboardDrafts.current.get(whiteboardKey)}
      attachmentLoading={attachmentLoading}
      onAttachmentLoading={(delta) =>
        setAttachmentLoading((count) => Math.max(0, count + delta))
      }
      onCompact={compactContext}
      onGoal={manageGoal}
      onClearGoal={clearGoal}
      compacting={compacting}
      canCompact={Boolean(
        current &&
        !current.loading &&
        !current.loadFailed &&
        !current.parentSessionId &&
        !current.group?.tasks?.some(
          (task) =>
            ![
              "completed",
              "failed",
              "cancelled",
              "budget_exceeded",
              "interrupted",
            ].includes(task.status),
        ) &&
        entries.some((entry) => entry.type === "message"),
      )}
      compactNotice={compactNotice?.id === current?.id ? compactNotice : null}
      draft={draft}
      setDraft={setDraft}
      attachments={attachments}
      setAttachments={setAttachments}
      onSend={send}
      onStop={stop}
      onAdjustQueued={adjustQueued}
      onEditQueued={editQueued}
      onClearExpert={clearExpert}
      onApplyExpert={(expert) =>
        current ? applyExpert(expert) : setPendingExpert(expert)
      }
      current={current}
      pendingMode={pendingMode}
      pendingExpert={pendingExpert}
      running={running}
      permission={permission}
      uiRequest={uiRequest?.presentation === "inline" ? uiRequest : null}
      onResolveUi={resolveUiRequest}
      connection={connection}
      onReconnect={() => connectEvents(true)}
      onPermissionResolved={() => {
        setPermission(null);
        if (currentId.current)
          loadSession(currentId.current, { preserveScroll: true });
      }}
      info={info}
      workspace={activeWorkspace}
      onWorkspace={changeWorkspaceFromComposer}
      onDirectoriesSaved={() => current && loadSession(current.id, { preserveScroll: true })}
      onMode={setMode}
      onModelsChanged={reloadConfiguration}
      onAgents={() => setAgentWorkspaceOpen(true)}
      onError={(value) => setError(toUiError(value, "composer"))}
    />
  );
  const taskSession = Boolean(current && hasSessionContext);
  const taskConversation = taskSession ? (
    <section className="task-session">
      <TaskTopbar
        current={current}
        onToggle={toggleSidebar}
        contextOpen={contextPopupOpen}
        contextSplitOpen={rightPanel === "context"}
        onToggleContext={toggleContextPopup}
        contextMode={contextPopupMode}
        onShowContext={() => {
          if (contextPopupOpen && contextPopupMode === "context") {
            toggleContextPopup();
            return;
          }
          setContextPopupMode("context");
          if (!contextPopupOpen) setContextPopupOpen(true);
        }}
        onShowAvailable={() => {
          if (contextPopupOpen && contextPopupMode === "available") {
            toggleContextPopup();
            return;
          }
          setContextPopupMode("available");
          if (!contextPopupOpen) setContextPopupOpen(true);
        }}
        onToggleContextSplit={() => updateRightPanel("context")}
        filesOpen={rightPanel === "files"}
        hideHeader
        onToggleFiles={() => updateRightPanel("files")}
      />
      <div
        className="main-stage"
        ref={stageRef}
        onScroll={trackConversationScroll}
      >
        {current.loading || current.loadFailed ? (
          <div className="session-loading" role="status">
            {current.loading ? (
              <>
                <LoaderCircle className="spin" size={18} />
                <span>正在加载会话…</span>
              </>
            ) : (
              <button onClick={() => loadSession(current.id)}>
                <RefreshCw size={16} />
                重新加载
              </button>
            )}
          </div>
        ) : (
          <>
            <Conversation
              entries={entries}
              live={live}
              running={running}
              key={current.id}
              sessionId={current.id}
              meetingId={current.meetingId}
              onOpenMeeting={(id) => setMeetingRequest({ id })}
              onRestoreEntry={restoreSessionEntry}
              onDeleteEntry={
                current.parentSessionId ? undefined : deleteSessionEntry
              }
              onOpenFile={openFile}
              onOpenMedia={openMediaPreview}
              onAssetAdded={() => setAssetRevision((x) => x + 1)}
              onCopy={copyConversation}
              onCopyText={copyToClipboard}
              onFork={forkCurrentSession}
              recovery={!current.parentSessionId ? current.recovery : null}
              onResume={resumeTask}
            />
          </>
        )}
      </div>
      {!current.loading &&
        !current.loadFailed &&
        (current.parentSessionId ? (
          <div className="subagent-parent">
            <button
              type="button"
              onClick={() => loadSession(current.rootSessionId)}
            >
              返回主任务追加指令
            </button>
          </div>
        ) : (
          composer
        ))}
      {subagentPanel}
    </section>
  ) : null;
  const contextPopup =
    taskSession && contextPopupOpen && ["task", "workbench"].includes(view) ? (
      <SessionContextPanel
        entries={entries}
        live={live}
        info={info}
        current={current}
        appCatalog={appCatalog}
        mode={contextPopupMode}
        onOpenAsset={openAsset}
        onClose={toggleContextPopup}
        onExpand={() => openRightPanel("context")}
        onOpenFile={openFile}
        onOpenMedia={openMediaPreview}
      />
    ) : null;
  const selectedWorkspaceTabId = workspaceTabId(view, activeWorkspaceTab, terminalTabOwner);
  const workspaceTabItems = [
    { id: 'conversation', view: current ? 'task' : 'workbench', label: current?.title || '会话', icon: <MessageSquare size={14}/> },
    ...(appTabOpen ? [{ id: 'app-center', type: 'app-center', view: 'app-center', label: '应用台', icon: <Globe size={14}/>, closable: true }] : []),
    ...browserTabs.map(tab => ({ ...tab, type: 'browser', view: tab.kind === 'film-canvas' ? 'film-canvas' : 'browser', label: tab.title || '新标签页', icon: tab.kind === 'film-canvas' ? <Film size={14}/> : <Globe size={14}/>, closable: true })),
    ...workspaceTabs.map(tab => ({ ...tab, type: 'file', view: 'file', label: `${tab.file?.name || tab.media?.name || '预览'}${tab.dirty ? ' *' : ''}`, title: tab.file?.path || tab.media?.name, icon: <File size={14}/>, closable: true })),
  ];
  tabOrder.current = reconcileTabOrder(tabOrder.current, workspaceTabItems.map(tab => tab.id));
  const orderedWorkspaceTabs = tabOrder.current.map(id => workspaceTabItems.find(tab => tab.id === id)).map(tab => terminalTabOwner?.id === tab.id ? { ...tab, label: '终端', icon: <SquareTerminal size={14}/> } : tab);
  tabSnapshot.current = { tabs: orderedWorkspaceTabs, activeId: selectedWorkspaceTabId, terminalOwner: terminalTabOwner };
  if (rightPanel) lastRightPanel.current = rightPanel;
  const contextPanelAvailable =
    taskSession && ["task", "workbench"].includes(view);
  const visibleRightPanel =
    rightPanel === "context" && !contextPanelAvailable ? null : rightPanel;
  const rightPanelContent = visibleRightPanel || lastRightPanel.current;
  return (
    <div
      className={`app-shell ${sidebarOpen ? "" : "sidebar-collapsed"}`}
      style={{
        "--sidebar-width": `${sidebarWidth}px`,
        "--right-panel-width": `${rightPanelWidth}px`,
      }}
    >
      {workspaceAddOpen && <div style={workspaceSshOpen ? { display: 'none' } : undefined}><WorkspaceAddDialog workspaces={workspaces} connections={sshConnections} activeIds={activeSshIds} sessionMode={Boolean(workspaceSessionTarget)} anchorRect={workspaceAddAnchor} suspended={workspaceSshOpen} onClose={() => setWorkspaceAddOpen(false)} onManageSsh={() => setWorkspaceSshOpen(true)} onCreate={createWorkspaceFromDialog} onRepository={cloneWorkspaceFromDialog} onLoadRepositories={loadWorkspaceRepositories} onBrowseRemote={browseSshWorkspace} onValidateRemote={validateSshWorkspace} onReload={async () => { await loadInfo(); await reloadSshConnections(); }}/></div>}
      {workspaceSshOpen && <SshConnectionDialog connections={sshConnections} activeIds={activeSshIds} workspaces={workspaces} activeWorkspace={activeWorkspace} onClose={() => setWorkspaceSshOpen(false)} onReload={reloadSshConnections} onSave={saveSshConnection} onProbe={probeSshHost} onTrustAndConnect={trustAndConnectSsh} onDisconnect={disconnectSsh} onDelete={deleteSshConnection} onSetWorkspace={setSshWorkspaceRoot} onAddWorkspace={addSshWorkspace} onSelectWorkspace={selectSshWorkspace} onMetrics={readSshMetrics} onGitInfo={readSshGitInfo} onGitRemote={updateSshGitRemote} onError={message => setError(toUiError(new Error(message), 'ssh'))}/>}

      <Sidebar
        marketing={marketing.data}
        info={info}
        appCatalog={appCatalog}
        view={view}
        onView={(next) => {
          if (next === "workbench") openWorkbench();
          else if (next === "film-canvas") openFilmCanvas();
          else {
            closePreview();
            if (next === 'app-center') { setAppTabOpen(true); setActiveWorkspaceTab('app-center'); }
            setView(next);
          }
          if (window.innerWidth <= 800) setSidebarOpen(false);
        }}
        workspaces={workspaces}
        sessions={sessions}
        workspaceSessions={workspaceSessions}
        unreadSessionIds={unreadSessionIds}
        current={current}
        activeWorkspace={activeWorkspace}
        account={account}
        onSubjectChange={switchAccountSubject}
        onAccount={() => {
          setAccountPurchaseOpen(false);
          setAccountOpen(true);
        }}
        onPurchase={() => {
          setAccountPurchaseOpen(true);
          setAccountOpen(true);
        }}
        onNew={createSessionInWorkspace}
        onAddWorkspace={addWorkspace}
        onDropWorkspace={addDroppedWorkspace}
        onActivate={activateWorkspace}
        onRemoveWorkspace={removeWorkspaceFromList}
        onSelect={async (workspaceId, sessionId) => {
          if (workspaceId !== activeWorkspace?.id) {
            pendingWorkspaceAction.current = { type: "select", sessionId };
            try {
              await activateWorkspace(workspaceId);
            } catch (error) {
              pendingWorkspaceAction.current = null;
              setError(toUiError(error, "workspace_change"));
            }
            return;
          }
          await loadSession(sessionId);
        }}
        onDelete={async (workspaceId, sessionId, title) => {
          if (workspaceId !== activeWorkspace?.id) {
            pendingWorkspaceAction.current = { type: "delete", sessionId, title };
            try {
              await activateWorkspace(workspaceId);
            } catch (error) {
              pendingWorkspaceAction.current = null;
              setError(toUiError(error, "workspace_change"));
            }
            return;
          }
          await deleteSession(sessionId, title);
        }}
        onOpenFile={openFile}
        onOpenTerminal={openTerminal}
        selectedFile={selectedFile}
        fileRevision={fileRevision}
        onFileRevision={() => setFileRevision((x) => x + 1)}
        onGitInfo={readWorkspaceGitInfo}
        onGitRemote={updateWorkspaceGitRemote}
        onGitAction={runWorkspaceGitAction}
        onToggle={toggleSidebar}
      />
      {sidebarOpen && (
        <div
          className="sidebar-resize-handle"
          role="separator"
          aria-label="调整侧栏宽度"
          onPointerDown={startSidebarResize}
        />
      )}{" "}
      <main className={`workspace-main ${taskSession ? "has-task-session" : ""}`}>
        {["task", "workbench", "file", "browser", "app-center", "terminal", "film-canvas"].includes(view) ? (
          <div className="tabbed-workspace">
            <header className="workspace-tabbar">
              <button className="workspace-sidebar-toggle" aria-label={sidebarOpen ? '收起项目侧栏' : '展开项目侧栏'} title={sidebarOpen ? '收起项目侧栏' : '展开项目侧栏'} onClick={() => setSidebarOpen(value => !value)}><Menu size={17}/></button>
              <WorkspaceTabs tabs={orderedWorkspaceTabs} activeId={selectedWorkspaceTabId} onSelect={selectWorkspaceTab} onClose={closeWorkspaceTab} onNew={newBrowserTab}/>
              {taskSession && ['task', 'workbench'].includes(view) ? <TaskTopbar actionsOnly contextOpen={contextPopupOpen} contextMode={contextPopupMode} onShowContext={() => { if (contextPopupOpen && contextPopupMode === 'context') { toggleContextPopup(); return; } setContextPopupMode('context'); if (!contextPopupOpen) setContextPopupOpen(true); }} onShowAvailable={() => { if (contextPopupOpen && contextPopupMode === 'available') { toggleContextPopup(); return; } setContextPopupMode('available'); if (!contextPopupOpen) setContextPopupOpen(true); }} contextSplitOpen={rightPanel === 'context'} onToggleContext={toggleContextPopup} onToggleContextSplit={() => updateRightPanel('context')} filesOpen={rightPanel === 'files'} onToggleFiles={() => updateRightPanel('files')}/> : <button className={`workspace-files-toggle ${rightPanel === 'files' ? 'active' : ''}`} title={rightPanel === 'files' ? '关闭文件目录' : '打开文件目录'} aria-label={rightPanel === 'files' ? '关闭文件目录' : '打开文件目录'} aria-pressed={rightPanel === 'files'} onClick={() => updateRightPanel('files')}><FolderOpen size={17}/></button>}
              {!window.desktop?.isElectron && connection.status !== "connected" && (
                <button
                  className="workspace-connection-status"
                  title={connection.status === "retrying" ? "连接已断开，点击重连" : "正在连接本地 Agent"}
                  aria-label={connection.status === "retrying" ? "连接已断开，点击重连" : "正在连接本地 Agent"}
                  onClick={() => connectEvents(true)}
                >
                  <LoaderCircle className="spin" size={14} />
                </button>
              )}
            </header>
            <div className="workspace-tab-body">
              <div className="workspace-tab-content">
                <div className="workspace-tab-pane" hidden={!["task", "workbench"].includes(view)}>
                  {taskSession ? <TaskSplitLayout panel={contextPopup}>{taskConversation}</TaskSplitLayout> : <WorkbenchState workspace={activeWorkspace} draft={draft} setDraft={setDraft} composer={composer} onWorkspace={changeWorkspaceFromComposer} onCapabilities={showCapabilityGuide} capabilityBusy={running}/>}
                </div>
                <div className="workspace-tab-pane" hidden={view !== 'app-center'}>
                  {appTabOpen && <AppCenter get={get} post={post} request={appRequest} onFiles={() => openRightPanel('files')} onTerminal={openTerminal} overlayVisible={Boolean(view !== 'app-center' || error || accountOpen || (uiRequest && uiRequest.presentation !== 'inline'))} onResume={id => { setAppRequest(null); loadSession(id); }} onError={value => setError(toUiError(value, 'app_center'))} onToggle={toggleSidebar}/>}
                </div>
                {browserTabs.filter(tab => tab.kind !== 'film-canvas').map(tab => <div className="workspace-tab-pane" key={tab.id} hidden={view !== 'browser' || activeWorkspaceTab !== tab.id}>
                  <BrowserWorkspace browserId={tab.id} initialUrl={tab.url} agentOwned={tab.agentOwned} active={view === 'browser' && activeWorkspaceTab === tab.id} onFiles={() => openRightPanel('files')} onTerminal={openTerminal} onFilmCanvas={() => openFilmCanvas(tab.id)} onOpenApp={openSavedApp} onState={state => updateBrowserTab(tab.id, state)} onError={value => setError(toUiError(value, 'browser'))}/>
                </div>)}
                {workspaceTabs.map(tab => <div className="workspace-tab-pane" key={tab.id} hidden={view !== 'file' || activeWorkspaceTab !== tab.id}>
                  <PreviewWorkspace active={view === 'file' && activeWorkspaceTab === tab.id} file={tab.file} media={tab.media} workspace={tab.workspace} annotationSession={current?.id || 'new'} onCollaborate={tab.workspace?.path === activeWorkspace?.path ? send : undefined} onDirtyChange={dirty => setWorkspaceTabs(tabs => tabs.map(item => item.id === tab.id && item.dirty !== dirty ? { ...item, dirty } : item))} onClose={() => closeWorkspaceTab(tab.id)} onSaved={() => setFileRevision(x => x + 1)} onError={value => setError(toUiError(value, 'preview'))}/>
                </div>)}
                <div className="workspace-tab-pane" hidden={view !== 'film-canvas'}><React.Suspense fallback={<div className="film-canvas-loading"><LoaderCircle className="spin" size={20}/></div>}><FilmCanvas workspace={activeWorkspace} current={current} running={running} entries={entries} onSend={sendFromCanvas} onStop={stop} active={view === 'film-canvas'} info={info} onCompact={compactContext} onGoal={manageGoal} canCompact={Boolean(current)} compacting={compacting} onExpert={expert => current ? applyExpert(expert) : setPendingExpert(expert)} sessionControls={<>{uiRequest?.presentation === "inline" && <InlineUiRequest request={uiRequest} onResolve={resolveUiRequest} onError={value => setError(toUiError(value, "canvas"))}/ >}{permission && current && <PermissionBar request={permission} sessionId={current.id} onResolved={() => { setPermission(null); loadSession(current.id, { preserveScroll: true }); }}/>}</>} conversation={entries.length || live ? <Conversation entries={entries.map(entry => {
                  if (entry.role !== 'user') return entry;
                  const clean = text => typeof text === 'string' ? text.split('\n\n[AI 影视画布上下文]')[0] : text;
                  return { ...entry, text: clean(entry.text), content: Array.isArray(entry.content) ? entry.content.map(part => part.type === 'text' ? { ...part, text: clean(part.text) } : part) : clean(entry.content) };
                })} live={live} running={running} sessionId={current?.id} onOpenMedia={openMediaPreview} onOpenFile={openFile}/> : null}/></React.Suspense></div>
                <div className="workspace-tab-pane" hidden={view !== 'terminal'}><TerminalWorkspace panes={terminalPanes} workspace={activeWorkspace} workspaces={workspaces} sshConnections={sshConnections} activeSshIds={activeSshIds} sshConnectionId={sshConnectionId} onSelectSsh={switchTerminalBackend} onSelectWorkspace={selectSshWorkspace} onSshSave={saveSshConnection} onSshProbe={probeSshHost} onSshTrustAndConnect={trustAndConnectSsh} onSshDisconnect={disconnectSsh} onSshDelete={deleteSshConnection} onSshSetWorkspace={setSshWorkspaceRoot} onSshMetrics={readSshMetrics} onAddSshWorkspace={addSshWorkspace} onSshGitInfo={readSshGitInfo} onSshGitRemote={updateSshGitRemote} onReloadSsh={reloadSshConnections} onError={message => setError(toUiError(new Error(message), 'ssh'))} onStart={startInteractiveTerminal} onInput={writeInteractiveTerminal} onResize={resizeInteractiveTerminal} onRun={runTerminal} onStop={stopTerminal} onClear={clearTerminal} onAddPane={addTerminalPane} onClosePane={closeTerminalPane} onClose={closeTerminal} onToggle={toggleSidebar}/></div>
              </div>
              <aside className={`workspace-right-panel ${visibleRightPanel ? 'is-open' : ''} ${rightPanelContent === 'files' ? 'is-files' : ''} ${rightPanelResizing ? 'is-resizing' : ''}`} aria-label={rightPanelContent === 'context' ? '任务上下文' : '文件目录'} aria-hidden={!visibleRightPanel} inert={!visibleRightPanel}>
                {visibleRightPanel === 'files' && <div className="workspace-right-panel-resize" role="separator" aria-label="调整文件目录宽度" aria-orientation="vertical" onPointerDown={startRightPanelResize}/>} 
                <div className="workspace-right-panel-content">
                  {rightPanelContent === 'context' && <SessionContextPanel entries={entries} live={live} info={info} current={current} appCatalog={appCatalog} full mode="context" onClose={() => updateRightPanel('context')} onOpenFile={openFile} onOpenMedia={openMediaPreview}/>} 
                  {rightPanelContent === 'files' && <div className="workspace-files-panel">
                    <header><b>文件目录</b><button title="关闭文件目录" aria-label="关闭文件目录面板" onClick={() => updateRightPanel('files')}><X size={15}/></button></header>
                    <FileExplorer workspace={activeWorkspace} selectedFile={selectedFile} revision={fileRevision} onOpen={openFile} onOpenTerminal={openTerminal} onMutated={() => setFileRevision(x => x + 1)} onMoveToFolder={moveRemoteFileToFolder} onGitInfo={readWorkspaceGitInfo} onGitRemote={updateWorkspaceGitRemote} onGitAction={runWorkspaceGitAction}/>
                  </div>}
                </div>
              </aside>
            </div>
          </div>
        ) : view === "meetings" ? (
          <MeetingHistory
            workspace={activeWorkspace}
            get={get}
            onOpen={(id) => setMeetingRequest({ id })}
          />
        ) : view === "activities" ? (
          <MarketingPage
            marketing={marketing}
            account={account}
            onLogin={() => setAccountOpen(true)}
            onBack={openWorkbench}
            onBalance={(magicValue) =>
              setAccount((value) => ({
                ...value,
                user: { ...value.user, magicValue },
              }))
            }
          />
        ) : view === "library" ? (
          <AssetLibraryPage
            revision={assetRevision}
            selected={selectedAsset}
            onSelect={setSelectedAsset}
            onMutated={() => setAssetRevision((x) => x + 1)}
            onError={(value) => setError(toUiError(value, "asset_library"))}
            onToggle={toggleSidebar}
          />
        ) : view === "plugins" ? (
          <PluginCenter
            info={info}
            onReload={reloadConfiguration}
            onError={(value) => setError(toUiError(value, "plugin_center"))}
            onToggle={toggleSidebar}
          />
        ) : view === "experts" ? (
          <ExpertLibrary
            info={info}
            current={current}
            pending={pendingExpert}
            running={running}
            onApply={applyExpert}
            onClear={clearExpert}
            onToggle={toggleSidebar}
            onRefresh={reloadConfiguration}
          />
        ) : view === "schedules" ? (
          <SchedulePage
            revision={scheduleRevision}
            workspaces={workspaces}
            activeWorkspace={activeWorkspace}
            onSelectSession={loadSession}
            onError={(value) => setError(toUiError(value, "schedules"))}
          />
        ) : view === "file" ? (
          <FileWorkspace
            file={selectedFile}
            workspace={activeWorkspace}
            onToggle={toggleSidebar}
            onSaved={() => setFileRevision((x) => x + 1)}
            onError={(value) => setError(toUiError(value, "file"))}
          />
        ) : view === "terminal" ? (
          <TerminalWorkspace
            panes={terminalPanes}
            workspace={activeWorkspace}
            sshConnections={sshConnections}
            activeSshIds={activeSshIds}
            sshConnectionId={sshConnectionId}
            onSelectSsh={switchTerminalBackend}
            onSshSave={saveSshConnection}
            onSshProbe={probeSshHost}
            onSshTrustAndConnect={trustAndConnectSsh}
            onSshDisconnect={disconnectSsh}
            onSshDelete={deleteSshConnection}
            onSshSetWorkspace={setSshWorkspaceRoot}
            onSshMetrics={readSshMetrics}
            onReloadSsh={reloadSshConnections}
            workspaces={workspaces}
            onAddSshWorkspace={addSshWorkspace}
            onSshGitInfo={readSshGitInfo}
            onSshGitRemote={updateSshGitRemote}
            onError={message => setError(toUiError(new Error(message), 'ssh'))}
            onStart={startInteractiveTerminal}
            onInput={writeInteractiveTerminal}
            onResize={resizeInteractiveTerminal}
            onRun={runTerminal}
            onStop={stopTerminal}
            onClear={clearTerminal}
            onAddPane={addTerminalPane}
            onClosePane={closeTerminalPane}
            onClose={closeTerminal}
            onToggle={toggleSidebar}
          />
        ) : (
          <Page
            settingsTarget={settingsTarget}
            account={account}
            onLogin={() => setAccountOpen(true)}
            view={view}
            info={info}
            current={current}
            onOpenSession={loadSession}
            onSaved={reloadConfiguration}
            onDesktop={setDesktop}
            onMode={setMode}
            onError={(value) => setError(toUiError(value, view))}
          />
        )}{" "}
        <VoiceInput
          meetingRequest={meetingRequest}
          onOpenHistory={() => {
            closePreview();
            setView("meetings");
          }}
          workspace={activeWorkspace}
          onText={(update) => setDraft(update)}
          onSummary={async (id) => {
            await loadSessions();
            await loadSession(id);
          }}
          onOpenSettings={() => {
            closePreview();
            setSettingsTarget({ tab: "voice" });
            setView("settings");
          }}
        />
        {error && <ErrorToast error={error} onClose={() => setError(null)} />}
        {toast && <SuccessToast key={toast.id} message={toast.message} />}
      </main>
      {accountOpen && (
        <AccountDialog
          account={account}
          initialBuying={accountPurchaseOpen}
          onLogin={handleLogin}
          onRefresh={refreshAccount}
          onLogout={logout}
          onClose={() => {
            setAccountOpen(false);
            setAccountPurchaseOpen(false);
          }}
          onSubjectChanged={reloadConfiguration}
        />
      )}{" "}
      {uiRequest && uiRequest.presentation !== "inline" && (
        <UiRequestDialog request={uiRequest} onResolve={resolveUiRequest} />
      )}
    </div>
  );
}

function updateLiveStep(live, event, updater) {
  const base =
    live && live.turnId === event.turnId && Array.isArray(live.steps)
      ? live
      : { turnId: event.turnId, steps: [] };
  const steps = [...base.steps];
  let index = steps.findIndex((item) => item.step === event.step);
  if (index < 0) {
    steps.push({
      step: event.step ?? 0,
      text: "",
      thinking: "",
      tools: [],
      status: "running",
    });
    index = steps.length - 1;
  }
  steps[index] = updater(steps[index]);
  return { ...base, steps };
}

function Sidebar({
  marketing,
  info,
  appCatalog,
  view,
  onView,
  workspaces,
  sessions,
  workspaceSessions,
  unreadSessionIds,
  current,
  activeWorkspace,
  account,
  onSubjectChange,
  onAccount,
  onPurchase,
  onNew,
  onAddWorkspace,
  onDropWorkspace,
  onActivate,
  onRemoveWorkspace,
  onSelect,
  onDelete,
  onOpenFile,
  onOpenTerminal,
  selectedFile,
  fileRevision,
  onFileRevision,
  onGitInfo,
  onGitRemote,
  onGitAction,
  onToggle,
}) {
  // 侧栏显示当前主体的余额：企业主体下显示企业钱包，避免误读个人余额。
  const sidebarSubject = account?.currentSubject || null;
  const sidebarSubjectLabel =
    sidebarSubject?.subjectType === "enterprise"
      ? `当前企业主体：${sidebarSubject.name}，消耗企业魔力值`
      : "个人主体，消耗个人魔力值";
  const [searching, setSearching] = useState(false),
    [query, setQuery] = useState(""),
    [section, setSection] = useState("project"),
    [expandedWorkspaceIds, setExpandedWorkspaceIds] = useState(
      () => new Set(workspaces.filter((workspace) => workspace.active).map((workspace) => workspace.id)),
    ),
    [dragging, setDragging] = useState(false),
    [subjectMenuOpen, setSubjectMenuOpen] = useState(false);
  const normalizedQuery = query.trim().toLowerCase();
  const sessionsForWorkspace = (workspace) =>
    (workspaceSessions[workspace.id] || (workspace.active ? sessions : [])).filter((session) =>
      (session.title || "未命名会话").toLowerCase().includes(normalizedQuery),
    );
  const dragDepth = useRef(0);
  const subjectSwitcher = useRef(null);
  const previousActiveWorkspaceId = useRef(null);
  const isFileDrag = (event) =>
    Array.from(event.dataTransfer?.types || []).includes("Files");
  function dragEnter(event) {
    if (!isFileDrag(event)) return;
    event.preventDefault();
    dragDepth.current++;
    setDragging(true);
  }
  function dragOver(event) {
    if (!isFileDrag(event)) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "copy";
  }
  function dragLeave(event) {
    if (!dragDepth.current) return;
    event.preventDefault();
    dragDepth.current = Math.max(0, dragDepth.current - 1);
    if (!dragDepth.current) setDragging(false);
  }
  useEffect(() => {
    setExpandedWorkspaceIds((currentIds) => {
      const available = new Set(workspaces.map((workspace) => workspace.id));
      const next = new Set([...currentIds].filter((id) => available.has(id)));
      const activeId = workspaces.find((workspace) => workspace.active)?.id;
      if (activeId && activeId !== previousActiveWorkspaceId.current) next.add(activeId);
      previousActiveWorkspaceId.current = activeId || null;
      return next;
    });
  }, [workspaces]);
  useEffect(() => {
    const reset = () => {
      dragDepth.current = 0;
      setDragging(false);
    };
    window.addEventListener("dragend", reset);
    window.addEventListener("drop", reset);
    window.addEventListener("blur", reset);
    return () => {
      window.removeEventListener("dragend", reset);
      window.removeEventListener("drop", reset);
      window.removeEventListener("blur", reset);
    };
  }, []);
  useEffect(() => {
    if (!subjectMenuOpen) return undefined;
    const closeOutside = (event) => {
      if (!subjectSwitcher.current?.contains(event.target))
        setSubjectMenuOpen(false);
    };
    const closeOnEscape = (event) => {
      if (event.key === "Escape") setSubjectMenuOpen(false);
    };
    document.addEventListener("pointerdown", closeOutside);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOutside);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [subjectMenuOpen]);
  async function drop(event) {
    if (!isFileDrag(event)) return;
    event.preventDefault();
    event.stopPropagation();
    dragDepth.current = 0;
    setDragging(false);
    const file = event.dataTransfer.files?.[0];
    const path =
      file && window.desktop?.getPathForFile
        ? window.desktop.getPathForFile(file)
        : "";
    if (path) await onDropWorkspace(path);
    else onAddWorkspace();
  }
  return (
    <aside
      className={`sidebar ${dragging ? "dragging" : ""}`}
      onDragEnter={dragEnter}
      onDragOver={dragOver}
      onDragLeave={dragLeave}
      onDrop={drop}
    >
      {dragging && (
        <div className="sidebar-drop" role="status">
          <FolderPlus size={30} />
          <b>松开以添加工作目录</b>
        </div>
      )}
      {!window.desktop?.isElectron && (
        <div className="sidebar-brand">
          <button className="brand-button" onClick={onToggle}>
            <span className="brand-mark">M</span>
            <strong>魔力工作台</strong>
          </button>
          <ThemeToggle />
        </div>
      )}
      <nav className="main-nav">
        <div className="primary-nav">
          <button
            className={view === "workbench" ? "active" : ""}
            onClick={() => onView("workbench")}
          >
            <LayoutGrid size={15} />
            工作台
          </button>
          <button className={view === 'app-center' ? 'active' : ''} onClick={() => onView('app-center')}><AppWindow size={15}/>应用台</button>
          <button
            className={view === "models" ? "active" : ""}
            onClick={() => onView("models")}
          >
            <BrainCircuit size={15} />
            模型
          </button>
        </div>
        <SidebarFunctions view={view} onView={onView} />
      </nav>
      <div className={`explorer-tabs ${searching ? "is-searching" : ""}`}>
        <div className="project-heading" role="tablist">
          <button
            role="tab"
            aria-selected={section === "project"}
            className={section === "project" ? "active" : ""}
            onClick={() => setSection("project")}
          >
            项目
          </button>
          <div className="project-heading-actions">
            <button
              className="project-search-trigger"
              title="搜索项目会话"
              aria-label="搜索项目会话"
              onClick={() => {
                setSection("project");
                setSearching(true);
                requestAnimationFrame(() =>
                  document.querySelector(".session-search input")?.focus(),
                );
              }}
            >
              <Search size={15} />
            </button>
            <button className="tab-add" onClick={onAddWorkspace} title="添加工作目录" aria-label="添加工作目录">
                <Plus size={15} />
              </button>
          </div>
        </div>
        <div className="session-search" aria-hidden={!searching}>
          <Search size={14} />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜索会话"
            tabIndex={searching ? 0 : -1}
          />
          <button
            title="关闭搜索"
            aria-label="关闭搜索"
            tabIndex={searching ? 0 : -1}
            onClick={() => {
              setSearching(false);
              setQuery("");
            }}
          >
            <X size={14} />
          </button>
        </div>
      </div>
      {section === "project" ? (
        <>
          <div
            className={`project-list ${!workspaces.length ? "is-empty" : ""}`}
          >
            {!workspaces.length && (
              <div className="project-empty-state">
                <button
                  className="project-empty-add"
                  title="添加工作目录"
                  aria-label="添加工作目录"
                  onClick={onAddWorkspace}
                >
                  <span className="project-empty-icon">
                    <FolderPlus size={30} strokeWidth={1.5} />
                  </span>
                  <b>添加工作目录</b>
                </button>
              </div>
            )}
            {workspaces.map((w) => {
              const expanded = expandedWorkspaceIds.has(w.id);
              const visibleSessions = sessionsForWorkspace(w);
              return (
              <div className={`project-group ${w.active ? "active" : ""}`} key={w.id}>
                <div className="project-row">
                  <span className="project-folder" aria-hidden="true">
                    {expanded ? <FolderOpen size={16} /> : <Folder size={16} />}
                  </span>
                  <button
                    className="project-open"
                    onClick={() =>
                      w.active ? onView("workbench") : onActivate(w.id)
                    }
                  >
                    <span>
                      <b>{w.name}</b>
                    </span>
                  </button>
                  <button
                    className="project-collapse"
                    title={expanded ? `收起 ${w.name}` : `展开 ${w.name}`}
                    aria-label={expanded ? `收起 ${w.name}` : `展开 ${w.name}`}
                    aria-expanded={expanded}
                    onClick={() => setExpandedWorkspaceIds((currentIds) => {
                      const next = new Set(currentIds);
                      if (next.has(w.id)) next.delete(w.id);
                      else next.add(w.id);
                      return next;
                    })}
                  >
                    <ChevronRight className={expanded ? "rotated" : ""} size={14} />
                  </button>
                  <WorkspaceRemoveButton
                    workspace={w}
                    onRemove={onRemoveWorkspace}
                  />
                  <button
                    className="project-create"
                    title={`在 ${w.name} 新建会话`}
                    onClick={() => onNew(w.id)}
                  >
                    <Plus size={14} />
                  </button>
                </div>
                {expanded && (
                  <div className="project-sessions">
                    {visibleSessions.map((s) => (
                      <div
                        className={`session-row ${s.id === current?.id && view === "task" ? "active" : ""}`}
                        key={s.id}
                      >
                          <button
                          className="session-open"
                          onClick={() => onSelect(w.id, s.id)}
                          title={s.title || "未命名会话"}
                        >
                          <span
                            className={`session-dot ${s.running ? "running" : ""}`}
                          />
                          <span className="session-title">
                            {s.title || "未命名会话"}
                          </span>
                            <span className="session-status" role="status" title={s.running ? "运行中" : unreadSessionIds?.has(s.id) ? "已完成，未查看" : undefined} aria-label={s.running ? "运行中" : unreadSessionIds?.has(s.id) ? "已完成，未查看" : undefined}>
                              {s.running ? <LoaderCircle className="session-status-icon" size={14} /> : unreadSessionIds?.has(s.id) ? <Check className="session-completed-icon" size={14} /> : null}
                            </span>
                        </button>
                        <button
                          className="session-delete"
                          title="删除会话"
                          aria-label={`删除会话 ${s.title || "未命名会话"}`}
                          onClick={() => onDelete(w.id, s.id, s.title)}
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    ))}
                    {normalizedQuery && !visibleSessions.length && (
                      <div className="session-empty">没有匹配的会话</div>
                    )}
                  </div>
                )}
              </div>
              );
            })}
          </div>
        </>
      ) : (
        <FileExplorer
          workspace={activeWorkspace}
          selectedFile={selectedFile}
          revision={fileRevision}
          onOpen={onOpenFile}
          onOpenTerminal={onOpenTerminal}
          onMutated={onFileRevision}
          onGitInfo={onGitInfo}
          onGitRemote={onGitRemote}
        />
      )}
      <div className="sidebar-spacer" />
      <div className="sidebar-utility-stack">
        <MarketingCard data={marketing} onClick={() => onView("activities")} />
        {account?.authenticated && (account.subjects || []).length > 1 && (
          <div
            ref={subjectSwitcher}
            className={`sidebar-subject-switcher ${subjectMenuOpen ? "open" : ""}`}
          >
            <Building2 size={15} />
            <button
              className="subject-switcher-trigger"
              type="button"
              aria-label="选择账户"
              aria-haspopup="listbox"
              aria-expanded={subjectMenuOpen}
              onClick={() => setSubjectMenuOpen((open) => !open)}
            >
              <span>
                {account.currentSubject?.subjectType === "personal"
                  ? "个人账户"
                  : account.currentSubject?.name || "企业账户"}
              </span>
              <ChevronsUp size={14} />
            </button>
            {subjectMenuOpen && (
              <div className="subject-switcher-menu" role="listbox" aria-label="选择账户">
                {(account.subjects || []).map((item) => {
                  const value = item.organizationId || "";
                  const selected = value === (account.currentSubject?.organizationId || "");
                  return (
                    <button
                      key={item.key}
                      type="button"
                      role="option"
                      aria-selected={selected}
                      disabled={item.status !== "active"}
                      className={selected ? "active" : ""}
                      onClick={() => {
                        setSubjectMenuOpen(false);
                        if (!selected) onSubjectChange(value);
                      }}
                    >
                      <span>
                        {item.subjectType === "personal" ? "个人账户" : item.name}
                      </span>
                      {selected && <Check size={13} />}
                      {item.status !== "active" && <small>已停用</small>}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
      <div className="sidebar-footer">
        <div className="account-summary">
          <button
            className="account-avatar-button"
            title="我的账户"
            aria-label="我的账户"
            onClick={onAccount}
          >
            <div className="avatar">
              {String(account?.user?.nickname || account?.user?.email || "U")
                .slice(0, 1)
                .toUpperCase()}
            </div>
          </button>
          <div className="account-copy">
            <button
              className="account-name"
              title="我的账户"
              onClick={onAccount}
            >
              {account?.user?.nickname || account?.user?.email || "我的"}
            </button>
            <div className="account-balance-line">
              <button
                className="account-balance-link"
                title={sidebarSubjectLabel}
                onClick={onAccount}
              >
                {Number(
                  sidebarSubject?.magicValue ?? account?.user?.magicValue ?? 0,
                ).toLocaleString()}{" "}
                魔力值
                {sidebarSubject?.subjectType === "enterprise"
                  ? ` · ${sidebarSubject.name}`
                  : ""}
              </button>
              {(!account?.authenticated ||
                sidebarSubject?.subjectType !== "enterprise") && (
                <button
                  className="magic-purchase-button"
                  title="购买魔力值"
                  aria-label="购买魔力值"
                  onClick={onPurchase}
                >
                  <span>购买魔力值</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </aside>
  );
}

function LoginScreen({ account, onLogin, onClose }) {
  return <AuthDialog account={account} onLogin={onLogin} onClose={onClose} />;
}
function AuthDialog({ account, onLogin, onClose }) {
  const [mode, setMode] = useState("login");
  const [inviteCode, setInviteCode] = useState("");
  const marketing = useMarketing(account);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [code, setCode] = useState("");
  const [captchaInput, setCaptchaInput] = useState("");
  const [captcha, setCaptcha] = useState("");
  const [captchaBusy, setCaptchaBusy] = useState(false);
  const [captchaError, setCaptchaError] = useState("");
  const [emailStatus, setEmailStatus] = useState({ state: "idle", email: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const captchaRequest = useRef(0);
  const emailRequest = useRef(0);
  const emailPending = useRef(null);
  const active = useRef(true);
  const scope = useRef({ mode, email: email.trim() });
  scope.current = { mode, email: email.trim() };
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
      captchaRequest.current++;
      emailRequest.current++;
    };
  }, []);
  async function refreshCaptcha() {
    const requestId = ++captchaRequest.current;
    setCaptchaBusy(true);
    setCaptcha("");
    setCaptchaInput("");
    setCaptchaError("");
    try {
      const result = await get("/api/account/captcha");
      if (active.current && requestId === captchaRequest.current)
        setCaptcha(result.svg || "");
    } catch (reason) {
      if (active.current && requestId === captchaRequest.current)
        setCaptchaError(reason.message);
    } finally {
      if (active.current && requestId === captchaRequest.current)
        setCaptchaBusy(false);
    }
  }
  useEffect(() => {
    setEmailStatus({ state: "idle", email: "" });
    emailRequest.current++;
    emailPending.current = null;
    if (mode !== "login") refreshCaptcha();
    else {
      captchaRequest.current++;
      setCaptcha("");
      setCaptchaInput("");
      setCaptchaBusy(false);
      setCaptchaError("");
    }
  }, [mode]);
  async function checkEmail() {
    const value = email.trim();
    if (mode !== "register") return null;
    if (value.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
      setEmailStatus({ state: value ? "invalid" : "idle", email: value });
      return null;
    }
    if (emailPending.current?.email === value)
      return emailPending.current.promise;
    const requestId = ++emailRequest.current;
    setEmailStatus({ state: "checking", email: value });
    const pending = post("/api/account/check-email", { email: value })
      .then((result) => {
        if (
          !active.current ||
          requestId !== emailRequest.current ||
          scope.current.mode !== "register" ||
          scope.current.email !== value
        )
          return null;
        if (typeof result.exists !== "boolean")
          throw new Error("邮箱检查失败，请重试");
        setEmailStatus({
          state: result.exists ? "exists" : "available",
          email: value,
        });
        return result;
      })
      .catch((reason) => {
        if (
          active.current &&
          requestId === emailRequest.current &&
          scope.current.mode === "register" &&
          scope.current.email === value
        )
          setEmailStatus({
            state:
              reason.code === "EMAIL_DOMAIN_UNSUPPORTED"
                ? "unsupported"
                : "error",
            email: value,
            message: reason.message,
          });
        return null;
      })
      .finally(() => {
        if (emailPending.current?.promise === pending)
          emailPending.current = null;
      });
    emailPending.current = { email: value, promise: pending };
    return pending;
  }
  function changeEmail(value) {
    scope.current.email = value.trim();
    emailRequest.current++;
    emailPending.current = null;
    setEmail(value);
    setEmailStatus({ state: "idle", email: "" });
    setError("");
    setNotice("");
    setCode("");
  }
  async function sendCode() {
    if (!email.trim() || !captchaInput.trim() || captchaBusy || !captcha) {
      setError("请先填写邮箱和人机验证码");
      return;
    }
    setBusy(true);
    setError("");
    setNotice("");
    let usedCaptcha = false;
    try {
      if (mode === "register") {
        const result = await checkEmail();
        if (!result || result.exists) return;
      }
      usedCaptcha = true;
      await post("/api/account/captcha/verify", { code: captchaInput.trim() });
      await post(
        mode === "register"
          ? "/api/account/register-code"
          : "/api/account/reset-code",
        { email: email.trim() },
      );
      setNotice("验证码已发送，请检查邮箱");
      setCode("");
    } catch (reason) {
      setError(reason.message);
    } finally {
      if (usedCaptcha) await refreshCaptcha();
      setBusy(false);
    }
  }
  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      if (mode === "login") {
        await onLogin(
          await post("/api/account/login", { email: email.trim(), password }),
        );
        return;
      }
      if (!code.trim()) throw new Error("请输入邮箱验证码");
      if (mode === "register") {
        const result = await checkEmail();
        if (!result || result.exists) return;
        await post("/api/account/register", {
          email: email.trim(),
          password,
          code: code.trim(),
          inviteCode: marketing.data?.inviteEnabled ? inviteCode.trim() : "",
        });
        setMode("login");
        setPassword("");
        setCode("");
        setNotice("注册成功，请登录");
      } else {
        await post("/api/account/reset-password", {
          email: email.trim(),
          code: code.trim(),
          newPassword,
        });
        setMode("login");
        setPassword("");
        setNewPassword("");
        setCode("");
        setNotice("密码已重置，请登录");
      }
    } catch (reason) {
      setError(reason.message);
    } finally {
      setBusy(false);
    }
  }
  const status =
    emailStatus.email === email.trim() ? emailStatus.state : "idle";
  const emailMessage = {
    checking: "正在检查邮箱…",
    exists: "该邮箱已注册，请切换到登录或找回密码",
    available: "该邮箱可以注册",
    invalid: "请输入有效的邮箱地址",
    unsupported: emailStatus.message,
    error: emailStatus.message || "邮箱检查失败，请重试",
  }[status];
  const title =
    mode === "login"
      ? "登录后继续"
      : mode === "register"
        ? "注册账户"
        : "找回密码";
  return (
    <Modal title="MLIAPI 账户" onClose={onClose}>
      <div className="auth-dialog">
        <div className="login-brand">
          <span>
            <Bot size={20} />
          </span>
          <div>
            <b>魔力工作台</b>
            <small>统一账户</small>
          </div>
        </div>
        <div className="login-copy">
          <h1>{title}</h1>
          <p>
            {mode === "login"
              ? "登录后使用 MLIAPI 官方模型。"
              : mode === "register"
                ? "注册后即可使用 MLIAPI 官方模型。"
                : "通过邮箱验证码重置账户密码。"}
          </p>
        </div>
        <div className="auth-switch">
          {[
            ["login", "登录"],
            ["register", "注册"],
            ["forgot", "找回密码"],
          ].map(([value, label]) => (
            <button
              key={value}
              type="button"
              disabled={busy}
              className={mode === value ? "active" : ""}
              onClick={() => {
                setError("");
                setNotice("");
                setMode(value);
              }}
            >
              {label}
            </button>
          ))}
        </div>
        <form onSubmit={submit}>
          <label>
            邮箱
            <input
              autoFocus
              type="email"
              autoComplete="username"
              value={email}
              disabled={busy}
              onChange={(event) => changeEmail(event.target.value)}
              onBlur={() => {
                if (mode === "register") void checkEmail();
              }}
              aria-invalid={
                mode === "register" &&
                ["exists", "invalid", "unsupported"].includes(status)
              }
              aria-describedby={
                mode === "register" && emailMessage
                  ? "auth-email-status"
                  : undefined
              }
              placeholder="name@example.com"
            />
            {mode === "register" && emailMessage && (
              <span
                id="auth-email-status"
                role="status"
                className={"auth-email-status " + status}
              >
                {emailMessage}
              </span>
            )}
          </label>
          {mode === "login" && (
            <label>
              密码
              <input
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="输入密码"
              />
            </label>
          )}
          {mode !== "login" && (
            <>
              <label>
                人机验证码
                <div className="captcha-row">
                  {captcha ? (
                    <img
                      src={
                        "data:image/svg+xml;charset=utf-8," +
                        encodeURIComponent(captcha)
                      }
                      alt="人机验证码"
                    />
                  ) : (
                    <span className="captcha-placeholder">
                      {captchaBusy ? "正在加载…" : "验证码加载失败"}
                    </span>
                  )}
                  <button
                    type="button"
                    disabled={busy || captchaBusy}
                    onClick={refreshCaptcha}
                    title="刷新验证码"
                    aria-label="刷新验证码"
                  >
                    <RefreshCw size={15} />
                  </button>
                </div>
                <input
                  value={captchaInput}
                  disabled={busy || captchaBusy || !captcha}
                  onChange={(event) => setCaptchaInput(event.target.value)}
                  autoComplete="off"
                  placeholder="输入图中的字符"
                />
                {captchaError && (
                  <span className="auth-email-status error" role="status">
                    {captchaError}
                  </span>
                )}
              </label>
              <label>
                {mode === "register" ? "设置密码" : "新密码"}
                <input
                  type="password"
                  autoComplete="new-password"
                  value={mode === "register" ? password : newPassword}
                  onChange={(event) =>
                    mode === "register"
                      ? setPassword(event.target.value)
                      : setNewPassword(event.target.value)
                  }
                  placeholder="至少 6 位"
                />
              </label>
              {mode === "register" && marketing.data?.inviteEnabled && (
                <label>
                  邀请码（选填）
                  <input
                    value={inviteCode}
                    onChange={(event) =>
                      setInviteCode(event.target.value.toUpperCase())
                    }
                    maxLength={16}
                    autoComplete="off"
                    placeholder="填写朋友的邀请码"
                  />
                  <span className="auth-email-status">
                    受邀注册可得{" "}
                    {Number(marketing.data.inviteeReward).toLocaleString()}{" "}
                    魔力值
                  </span>
                </label>
              )}
              <label>
                邮箱验证码
                <div className="code-row">
                  <input
                    value={code}
                    onChange={(event) => setCode(event.target.value)}
                    placeholder="输入 6 位验证码"
                  />
                  <button
                    type="button"
                    onClick={sendCode}
                    disabled={
                      busy ||
                      captchaBusy ||
                      !captcha ||
                      !email ||
                      !captchaInput ||
                      (mode === "register" &&
                        ["exists", "invalid", "unsupported"].includes(status))
                    }
                  >
                    {busy ? "发送中" : "发送验证码"}
                  </button>
                </div>
              </label>
            </>
          )}
          {error && <div className="login-error">{error}</div>}
          {notice && <div className="login-notice">{notice}</div>}
          <button
            className="primary-action"
            disabled={
              busy ||
              !email ||
              (mode === "register" &&
                ["exists", "invalid", "unsupported"].includes(status)) ||
              (mode === "login"
                ? !password
                : !code || !(mode === "register" ? password : newPassword))
            }
          >
            {busy ? (
              <>
                <LoaderCircle className="spin" size={15} />
                处理中
              </>
            ) : mode === "login" ? (
              "登录"
            ) : mode === "register" ? (
              "注册"
            ) : (
              "重置密码"
            )}
          </button>
        </form>
      </div>
    </Modal>
  );
}

function PaymentCode({ order, payType }) {
  const [imageFailed, setImageFailed] = useState(false);
  const imageUrl = /^(https?:\/\/|data:image\/)/i.test(order.qrcodeUrl || "")
    ? order.qrcodeUrl
    : "";
  const qrValue = order.codeUrl || (!imageUrl ? order.qrcodeUrl : "");
  const label =
    { wxpay: "微信支付", alipay: "支付宝", qqpay: "QQ 钱包" }[payType] ||
    "扫码支付";
  return (
    <div className="payment-code">
      <div className="payment-code-image">
        {imageUrl && !imageFailed ? (
          <img
            src={imageUrl}
            alt={`${label}二维码`}
            onError={() => setImageFailed(true)}
          />
        ) : qrValue ? (
          <QRCodeSVG
            value={qrValue}
            size={204}
            level="M"
            aria-label={`${label}二维码`}
          />
        ) : (
          <span>二维码暂不可用</span>
        )}
      </div>
      <strong>{label}</strong>
    </div>
  );
}

function AccountDialog({
  account,
  initialBuying = false,
  onLogin,
  onRefresh,
  onLogout,
  onClose,
  onSubjectChanged,
}) {
  const user = account?.user || {};
  const subjects = account?.subjects || [];
  const currentSubject = account?.currentSubject || null;
  const [buying, setBuying] = useState(initialBuying),
    [packages, setPackages] = useState([]),
    [selected, setSelected] = useState(""),
    [payType, setPayType] = useState("wxpay"),
    [order, setOrder] = useState(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [paid, setPaid] = useState(false);
  const [editingNickname, setEditingNickname] = useState(false),
    [nickname, setNickname] = useState(user.nickname || "");
  useEffect(() => {
    if (initialBuying && account?.authenticated) openPackages();
  }, []);
  if (!account?.authenticated)
    return <AuthDialog account={account} onLogin={onLogin} onClose={onClose} />;
  async function switchSubject(organizationId) {
    setBusy(true);
    setError("");
    try {
      // 服务端切换后会强制刷新模型目录与平台库，并推送 account_updated 与 catalog_updated。
      await api("/api/account/subject", {
        method: "POST",
        body: { organizationId: organizationId || "" },
      });
      await onSubjectChanged?.();
      await onRefresh();
    } catch (reason) {
      setError(reason.message);
    } finally {
      setBusy(false);
    }
  }
  async function saveNickname(event) {
    event.preventDefault();
    const value = nickname.trim();
    if (!value || value.length > 32 || /[\r\n]/.test(value)) {
      setError("昵称须为 1 到 32 个字符，且不能换行");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await api("/api/account/nickname", {
        method: "PUT",
        body: { nickname: value },
      });
      setEditingNickname(false);
      await onRefresh();
    } catch (reason) {
      setError(reason.message);
    } finally {
      setBusy(false);
    }
  }
  async function openPackages() {
    setBuying(true);
    setError("");
    try {
      const result = await get("/api/account/packages");
      setPackages(result.packages || []);
      setSelected(
        (currentSubject?.subjectType === "enterprise"
          ? result.packages?.find(
              (item) => Number(item.bonusMagicValue || 0) > 0,
            )
          : result.packages?.find((item) =>
              item.requiredLevel === 0
                ? user.level === 1
                : user.level >= item.requiredLevel,
            )
        )?.id || "",
      );
    } catch (reason) {
      setError(reason.message);
    }
  }
  async function purchase() {
    setBusy(true);
    setError("");
    try {
      setOrder(
        await post("/api/account/orders", {
          packageId: selected,
          payType,
          wallet: "magic",
        }),
      );
      setPaid(false);
    } catch (reason) {
      setError(reason.message);
    } finally {
      setBusy(false);
    }
  }
  async function checkOrder() {
    if (!order) return;
    setBusy(true);
    setError("");
    try {
      const result = await get(
        `/api/account/orders/${encodeURIComponent(order.outTradeNo)}`,
      );
      if (result.payStatus === 1) {
        setPaid(true);
        await onRefresh();
      }
    } catch (reason) {
      setError(reason.message);
    } finally {
      setBusy(false);
    }
  }
  const paymentLink = /^https?:\/\//i.test(order?.codeUrl || "")
    ? order.codeUrl
    : "";
  const canPurchase =
    currentSubject?.subjectType !== "enterprise" ||
    ["owner", "admin"].includes(currentSubject?.role);
  return (
    <Modal
      title={
        buying
          ? currentSubject?.subjectType === "enterprise"
            ? `为${currentSubject.name}购买魔力值`
            : "购买套餐"
          : "账户"
      }
      onClose={onClose}
    >
      {buying ? (
        <div className="purchase-dialog">
          <button
            className="purchase-back"
            onClick={() => {
              setBuying(false);
              setOrder(null);
            }}
          >
            返回账户
          </button>
          {error && <p className="purchase-error">{error}</p>}
          {!order ? (
            <>
              <div className="purchase-list">
                {packages.map((item) => {
                  const unavailable =
                    currentSubject?.subjectType === "enterprise"
                      ? Number(item.bonusMagicValue || 0) <= 0
                      : item.requiredLevel === 0
                        ? user.level !== 1
                        : user.level < item.requiredLevel;
                  return (
                    <label
                      key={item.id}
                      className={selected === item.id ? "selected" : ""}
                    >
                      <input
                        type="radio"
                        name="package"
                        value={item.id}
                        checked={selected === item.id}
                        disabled={unavailable}
                        onChange={() => setSelected(item.id)}
                      />
                      <span>
                        <b>{item.name}</b>
                        <small>
                          {unavailable
                            ? currentSubject?.subjectType === "enterprise"
                              ? "该套餐不包含企业魔力值"
                              : "当前等级不可购买"
                            : Number(item.bonusMagicValue || 0)
                              ? `赠送 ${Number(item.bonusMagicValue || 0).toLocaleString()} 魔力值`
                              : item.description || "会员套餐"}
                        </small>
                      </span>
                      <strong>¥{item.price}</strong>
                    </label>
                  );
                })}
              </div>
              <div className="purchase-method">
                <span>支付方式</span>
                <b>微信支付</b>
              </div>
              <button
                className="primary-action"
                disabled={busy || !selected}
                onClick={purchase}
              >
                {busy ? "正在创建订单..." : "确认支付"}
              </button>
            </>
          ) : (
            <div className="purchase-order">
              <div className="purchase-order-summary">
                <b>{paid ? "支付已完成" : "等待付款"}</b>
                <strong>¥{order.totalFee}</strong>
              </div>
              {!paid && (
                <PaymentCode
                  key={order.outTradeNo}
                  order={order}
                  payType={payType}
                />
              )}
              <span className="purchase-order-id">
                订单号 {order.outTradeNo}
              </span>
              {!paid && (
                <>
                  {paymentLink && (
                    <a href={paymentLink} target="_blank" rel="noreferrer">
                      打开支付页面 <ExternalLink size={14} />
                    </a>
                  )}
                  <button disabled={busy} onClick={checkOrder}>
                    <RefreshCw size={14} />
                    我已付款，查询状态
                  </button>
                </>
              )}
            </div>
          )}
        </div>
      ) : (
        <div className="account-dialog">
          <div className="account-profile">
            <div className="account-avatar">
              <UserRound size={22} />
            </div>
            <span>
              <b>{user.nickname || "未设置昵称"}</b>
              <small>{user.email}</small>
            </span>
            <button
              className="nickname-edit-button"
              title="修改昵称"
              aria-label="修改昵称"
              onClick={() => {
                setNickname(user.nickname || "");
                setError("");
                setEditingNickname(true);
              }}
            >
              <Pencil size={15} />
            </button>
          </div>
          {editingNickname && (
            <form className="nickname-form" onSubmit={saveNickname}>
              <label>
                昵称
                <input
                  autoFocus
                  value={nickname}
                  maxLength={32}
                  onChange={(event) => setNickname(event.target.value)}
                />
              </label>
              <button
                type="submit"
                disabled={busy || !nickname.trim()}
                title="保存昵称"
              >
                <Check size={16} />
              </button>
              <button
                type="button"
                title="取消修改"
                onClick={() => {
                  setEditingNickname(false);
                  setError("");
                }}
              >
                <X size={16} />
              </button>
            </form>
          )}
          {error && <p className="purchase-error">{error}</p>}
          <div className="account-balance">
            <span>
              <Coins size={16} />
              {subjects.length
                ? `${currentSubject?.name || "当前主体"}可用魔力值`
                : "可用魔力值"}
            </span>
            <b>
              {Number(
                currentSubject?.magicValue ?? user.magicValue ?? 0,
              ).toLocaleString()}
            </b>
          </div>
          {subjects.length > 1 && (
            <div className="subject-switch" role="group" aria-label="切换主体">
              <small>消费主体</small>
              {subjects.map((item) => {
                const active = (currentSubject?.key || "personal") === item.key;
                const suspended = item.status !== "active";
                return (
                  <button
                    key={item.key}
                    className={active ? "active" : ""}
                    disabled={busy || suspended}
                    title={suspended ? "该主体已停用" : `切换到${item.name}`}
                    onClick={() => switchSubject(item.organizationId || "")}
                  >
                    <span>{item.name}</span>
                    <em>{Number(item.magicValue || 0).toLocaleString()}</em>
                  </button>
                );
              })}
            </div>
          )}
          {canPurchase && (
            <button className="account-purchase" onClick={openPackages}>
              <Coins size={17} />
              <span>
                {currentSubject?.subjectType === "enterprise"
                  ? "为企业购买魔力值"
                  : "购买魔力值套餐"}
              </span>
              <ChevronRight size={17} />
            </button>
          )}
          <div className="account-actions">
            <button onClick={onRefresh}>
              <RefreshCw size={14} />
              刷新余额
            </button>
            <button className="account-logout" onClick={onLogout}>
              <LogOut size={14} />
              退出登录
            </button>
          </div>
        </div>
      )}
    </Modal>
  );
}
function TaskTopbar({
  hideHeader = false,
  actionsOnly = false,
  current,
  onToggle,
  contextOpen,
  contextSplitOpen,
  onToggleContext,
  contextMode = "context",
  onShowContext,
  onShowAvailable,
  onToggleContextSplit,
  filesOpen,
  onToggleFiles,
}) {
  if (hideHeader) return null;
  return (
    <header className={actionsOnly ? 'workspace-header-actions' : 'topbar'}>
      {!actionsOnly && <div className="topbar-title">
        <button className="mobile-menu" onClick={onToggle}>
          <Menu size={18} />
        </button>
        <div>
          <b>{current?.title || "新任务"}</b>
        </div>
      </div>}
      <div className="topbar-actions">
        <button
          className={contextOpen && contextMode === "context" ? "active" : ""}
          title="打开任务上下文"
          aria-label="打开任务上下文"
          aria-pressed={contextOpen && contextMode === "context"}
          onClick={onShowContext}
        ><PanelRight size={17} /></button>
        <button
          className={contextMode === "available" && contextOpen ? "active" : ""}
          title="打开当前可用"
          aria-label="打开当前可用"
          aria-pressed={contextMode === "available" && contextOpen}
          onClick={onShowAvailable}
        ><Wrench size={17} /></button>
        <button
          className={contextSplitOpen ? "active" : ""}
          title={contextSplitOpen ? "关闭上下文分屏" : "在右侧分屏显示任务上下文"}
          aria-label={contextSplitOpen ? "关闭上下文分屏" : "在右侧分屏显示任务上下文"}
          aria-pressed={contextSplitOpen}
          onClick={onToggleContextSplit}
        >
          <PanelRightOpen size={17} />
        </button>
        <button
          className={filesOpen ? 'active' : ''}
          title={filesOpen ? '关闭文件目录' : '打开文件目录'}
          aria-label={filesOpen ? '关闭文件目录' : '打开文件目录'}
          aria-pressed={filesOpen}
          onClick={onToggleFiles}
        ><FolderOpen size={17}/></button>
      </div>
    </header>
  );
}
function WorkbenchState({
  workspace,
  setDraft,
  composer,
  onWorkspace,
  onCapabilities,
  capabilityBusy,
}) {
  const promptViewport = useRef(null);
  const [promptEdges, setPromptEdges] = useState({ left: true, right: true });
  const capabilities = [
    {
      label: "资料整理",
      icon: FolderOpen,
      text: "整理当前工作目录的文件，按类型和用途生成目录索引，先给出整理建议",
    },
    {
      label: "文档办公",
      icon: FileText,
      text: "读取当前项目资料，整理一份工作报告，并保存为文档",
    },
    {
      label: "开发项目",
      icon: Code2,
      text: "读取当前项目代码，分析项目结构和运行方式，并整理待办事项",
    },
    {
      label: "写作创作",
      icon: BookOpen,
      text: "读取当前项目的文稿，梳理内容并给出写作、续写或润色建议",
    },
  ];
  const suggestions = [
    "整理当前项目的文件并生成目录索引",
    "根据这些资料整理一份工作报告",
    "读取项目代码，分析结构和待办事项",
    "润色这份文稿，保留原意和语气",
  ];
  function updatePromptEdges() {
    const viewport = promptViewport.current;
    if (!viewport) return;
    const maxScroll = Math.max(0, viewport.scrollWidth - viewport.clientWidth);
    setPromptEdges({
      left: viewport.scrollLeft <= 1,
      right: viewport.scrollLeft >= maxScroll - 1,
    });
  }
  useEffect(() => {
    const viewport = promptViewport.current;
    if (!viewport) return undefined;
    updatePromptEdges();
    const observer = new ResizeObserver(updatePromptEdges);
    observer.observe(viewport);
    if (viewport.firstElementChild) observer.observe(viewport.firstElementChild);
    return () => observer.disconnect();
  }, [workspace]);
  function scrollPrompts(direction) {
    promptViewport.current?.scrollBy({ left: direction * 260, behavior: "smooth" });
  }
  return (
    <div className="workbench-state">
      <div className="workbench-state-content">
        <div className="workbench-intro">
          <div className="workbench-mark">
            <img
              src="/branding/logo.png"
              alt="魔力工作台 Logo"
              width="96"
              height="96"
            />
          </div>
          <h1>魔力工作台</h1>
          {!workspace && <p>选择工作目录，开始你的任务。</p>}
        </div>
        <div
          className="workbench-floating-prompts"
          onWheel={(event) => {
            if (Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return;
            const target = promptViewport.current;
            if (!target) return;
            const before = target.scrollLeft;
            target.scrollLeft += event.deltaY;
            if (target.scrollLeft !== before) {
              event.preventDefault();
              updatePromptEdges();
            }
          }}
        >
          <button className={`workbench-prompt-arrow ${promptEdges.left ? "is-hidden" : ""}`} aria-label="向左查看快捷项" title="向左查看" tabIndex={promptEdges.left ? -1 : 0} aria-hidden={promptEdges.left} onClick={() => scrollPrompts(-1)}><ChevronLeft size={15}/></button>
          <div className="workbench-floating-prompts-viewport" ref={promptViewport} onScroll={updatePromptEdges}>
          <div className="workbench-capability-tags" aria-label="Agent 能力">
            <button
              className="workbench-capability-tag capability-help"
              onClick={onCapabilities}
              disabled={!workspace || capabilityBusy}
            >
              <Sparkles size={14} />
              我能做什么
            </button>
            {capabilities.map(({ label, icon: Icon, text }) => (
              <button
                className="workbench-capability-tag"
                key={label}
                onClick={() => setDraft(text)}
              >
                <Icon size={14} />
                {label}
              </button>
            ))}
          </div>
          <div className="workbench-suggestions">
            {suggestions.map((item) => (
              <button key={item} onClick={() => setDraft(item)}>
                {item}
              </button>
            ))}
          </div>
          </div>
          <button className={`workbench-prompt-arrow ${promptEdges.right ? "is-hidden" : ""}`} aria-label="向右查看快捷项" title="向右查看" tabIndex={promptEdges.right ? -1 : 0} aria-hidden={promptEdges.right} onClick={() => scrollPrompts(1)}><ChevronRight size={15}/></button>
        </div>
        {composer}
      </div>
    </div>
  );
}

function AssetLibraryPage({
  revision,
  selected,
  onSelect,
  onMutated,
  onError,
}) {
  const [assets, setAssets] = useState([]),
    [query, setQuery] = useState(""),
    [filter, setFilter] = useState("all"),
    [busy, setBusy] = useState(false),
    [lightboxOpen, setLightboxOpen] = useState(false),
    input = useRef(null);
  async function load() {
    try {
      const data = await get("/api/assets");
      setAssets(data.assets || []);
      if (selected && !data.assets?.some((item) => item.id === selected.id))
        onSelect(null);
    } catch (error) {
      onError(error);
    }
  }
  useEffect(() => {
    load();
  }, [revision]);
  useEffect(() => {
    if (!lightboxOpen) return undefined;
    const closeOnEscape = (event) => {
      if (event.key === "Escape") setLightboxOpen(false);
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [lightboxOpen]);
  async function importFiles(files) {
    setBusy(true);
    try {
      if (window.desktop?.importMediaAssets)
        await window.desktop.importMediaAssets();
      else
        for (const file of files || [])
          await post("/api/assets", {
            dataUrl: await readFileDataUrl(file),
            title: file.name,
            source: "import",
          });
      await load();
      onMutated();
    } catch (error) {
      onError(error);
    } finally {
      setBusy(false);
    }
  }
  async function remove(item) {
    if (!(await confirmAction(`从资源库删除“${item.title}”吗？`))) return;
    try {
      await api(`/api/assets/${item.id}`, { method: "DELETE" });
      if (selected?.id === item.id) onSelect(null);
      await load();
      onMutated();
    } catch (error) {
      onError(error);
    }
  }
  const visible = assets.filter(
    (item) =>
      (filter === "all" || item.kind === filter) &&
      item.title.toLowerCase().includes(query.trim().toLowerCase()),
  );
  const counts = {
    all: assets.length,
    image: assets.filter((item) => item.kind === "image").length,
    video: assets.filter((item) => item.kind === "video").length,
    audio: assets.filter((item) => item.kind === "audio").length,
  };
  return (
    <div className="collection-page">
      <header className="collection-header">
        <div>
          <h1>资源库</h1>
          <p>
            集中管理项目可复用的图片、视频与音频，Agent 可通过资源工具读取。
          </p>
        </div>
        <div>
          <input
            ref={input}
            hidden
            type="file"
            multiple
            accept="image/*,video/*,audio/*"
            onChange={(event) => {
              importFiles(event.target.files);
              event.target.value = "";
            }}
          />
          <button
            className="collection-primary"
            disabled={busy}
            onClick={() =>
              window.desktop?.importMediaAssets
                ? importFiles()
                : input.current?.click()
            }
          >
            {busy ? (
              <LoaderCircle className="spin" size={15} />
            ) : (
              <Upload size={15} />
            )}
            导入资源
          </button>
        </div>
      </header>
      <div className="collection-toolbar">
        <div className="collection-filters">
          {[
            ["all", "全部"],
            ["image", "图片"],
            ["video", "视频"],
            ["audio", "音频"],
          ].map(([key, label]) => (
            <button
              className={filter === key ? "active" : ""}
              onClick={() => setFilter(key)}
              key={key}
            >
              {label}
              <small>{counts[key]}</small>
            </button>
          ))}
        </div>
        <label className="collection-search">
          <Search size={15} />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="搜索资源"
          />
        </label>
      </div>
      {visible.length ? (
        <div className={`library-layout ${selected ? "has-preview" : ""}`}>
          <section className="library-grid">
            {visible.map((item) => (
              <button
                className={selected?.id === item.id ? "active" : ""}
                onClick={() => {
                  setLightboxOpen(false);
                  onSelect(item);
                }}
                key={item.id}
              >
                <div className="library-thumb">
                  {item.kind === "image" ? (
                    <img src={`/api/assets/${item.id}/raw`} alt={item.title} />
                  ) : item.kind === "video" ? (
                    <video src={`/api/assets/${item.id}/raw`} muted />
                  ) : (
                    <span>
                      <File size={28} />
                      <small>音频</small>
                    </span>
                  )}
                  <i>
                    {item.kind === "image"
                      ? "图片"
                      : item.kind === "video"
                        ? "视频"
                        : "音频"}
                  </i>
                </div>
                <span>
                  <b>{item.title}</b>
                  <small>
                    {formatBytes(item.size)} ·{" "}
                    {new Date(item.created).toLocaleDateString()}
                  </small>
                </span>
              </button>
            ))}
          </section>
          {selected && (
            <aside className="asset-preview-panel">
              <header>
                <span>
                  <b>{selected.title}</b>
                  <small>
                    {selected.mime} · {formatBytes(selected.size)}
                  </small>
                </span>
                <button
                  title="关闭预览"
                  onClick={() => {
                    setLightboxOpen(false);
                    onSelect(null);
                  }}
                >
                  <X size={15} />
                </button>
              </header>
              <div>
                {selected.kind === "image" ? (
                  <button
                    className="asset-preview-expand"
                    title="点击放大图片"
                    aria-label={`放大查看 ${selected.title}`}
                    onClick={() => setLightboxOpen(true)}
                  >
                    <img
                      src={`/api/assets/${selected.id}/raw`}
                      alt={selected.title}
                    />
                  </button>
                ) : selected.kind === "video" ? (
                  <video src={`/api/assets/${selected.id}/raw`} controls />
                ) : (
                  <audio src={`/api/assets/${selected.id}/raw`} controls />
                )}
              </div>
              <footer>
                <span>来源：{selected.source || "user"}</span>
                <button onClick={() => remove(selected)}>
                  <Trash2 size={14} />
                  删除资源
                </button>
              </footer>
            </aside>
          )}
        </div>
      ) : (
        <div className="collection-empty">
          <span>
            <Images size={30} />
          </span>
          <b>{assets.length ? "没有匹配的资源" : "资源库为空"}</b>
          <p>
            {assets.length
              ? "调整搜索词或资源类型。"
              : "导入素材，或将 Agent 生成的结果加入资源库。"}
          </p>
          {!assets.length && (
            <button
              className="collection-primary"
              onClick={() =>
                window.desktop?.importMediaAssets
                  ? importFiles()
                  : input.current?.click()
              }
            >
              <Upload size={15} />
              导入第一个资源
            </button>
          )}
        </div>
      )}
      {lightboxOpen && selected?.kind === "image" && (
        <div
          className="asset-lightbox"
          role="dialog"
          aria-modal="true"
          aria-label={`大图查看：${selected.title}`}
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setLightboxOpen(false);
          }}
        >
          <header>
            <b>{selected.title}</b>
            <button
              title="关闭大图"
              aria-label="关闭大图"
              onClick={() => setLightboxOpen(false)}
            >
              <X size={20} />
            </button>
          </header>
          <img src={`/api/assets/${selected.id}/raw`} alt={selected.title} />
        </div>
      )}
    </div>
  );
}

function PluginCenter({ info, onReload, onError }) {
  const [query, setQuery] = useState(""),
    [tab, setTab] = useState("plugins"),
    [busy, setBusy] = useState(false),
    [selected, setSelected] = useState(null),
    [remote, setRemote] = useState([]),
    [remoteBusy, setRemoteBusy] = useState(false);
  const [piSource, setPiSource] = useState('');
  const [piMessage, setPiMessage] = useState('');
  async function installPi() {
    setBusy(true); setPiMessage('');
    try {
      const installed = await post('/api/plugins/pi/install', { source: piSource.trim() });
      const runtime = await post('/api/plugins/reload');
      await onReload();
      const failure = runtime.errors?.find(item => item.name === installed.id);
      if (failure) throw new Error(`已安装，但激活失败：${failure.error}`);
      setPiMessage(`${installed.name} 已安装并激活`); setPiSource('');
    } catch (error) { onError(error); }
    finally { setBusy(false); }
  }
  const data = info?.plugins || {},
    plugins = data.plugins || [],
    skills = data.skills || [],
    tools = data.tools || [];
  const cards = plugins.map((plugin) => ({
    ...plugin,
    skills: skills.filter(
      (skill) =>
        skill.plugin === plugin.name || skill.path
          ?.toLowerCase()
          .includes(`plugins\\${plugin.name.toLowerCase()}\\`) ||
        skill.path
          ?.toLowerCase()
          .includes(`plugins/${plugin.name.toLowerCase()}/`),
    ),
  }));
  const visible = cards.filter((plugin) =>
    `${plugin.name} ${plugin.displayName || ""} ${plugin.description} ${plugin.tools.join(" ")} ${plugin.skills.map((skill) => skill.name).join(" ")}`
      .toLowerCase()
      .includes(query.trim().toLowerCase()),
  );
  async function reload() {
    setBusy(true);
    try {
      await post("/api/plugins/reload");
      await onReload();
    } catch (error) {
      onError(error);
    } finally {
      setBusy(false);
    }
  }
  async function loadRemote() {
    setRemoteBusy(true);
    try {
      const data = await get("/api/account/plugins");
      setRemote(data.plugins || []);
    } catch (error) {
      onError(error);
    } finally {
      setRemoteBusy(false);
    }
  }
  async function installRemote(item) {
    setRemoteBusy(true);
    try {
      await post(
        `/api/account/plugins/${encodeURIComponent(item.id)}/install`,
        { sha256: item.sha256 },
      );
      await post("/api/plugins/reload");
      await onReload();
      setTab("plugins");
    } catch (error) {
      onError(error);
    } finally {
      setRemoteBusy(false);
    }
  }
  useEffect(() => {
    if (tab === "remote") loadRemote();
  }, [tab]);
  const remoteVisible = remote.filter((item) =>
    `${item.name} ${item.description || ""} ${item.author || ""}`
      .toLowerCase()
      .includes(query.trim().toLowerCase()),
  );
  return (
    <div className="collection-page plugin-page">
      <header className="collection-header">
        <div>
          <h1>插件中心</h1>
          <p>查看 Agent 已加载的工具与 Skill，也可以从账户插件仓库安装插件。</p>
        </div>
        <label className="collection-search">
          <Search size={15} />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="搜索插件或能力"
          />
        </label>
      </header>
      <form className="pi-install-form" onSubmit={event => { event.preventDefault(); installPi(); }}>
        <label>安装 pi 插件<input aria-label="pi 插件来源" value={piSource} onChange={event => setPiSource(event.target.value)} placeholder="npm:包名@版本 或本地包目录" disabled={busy}/></label>
        <button type="submit" disabled={busy || !piSource.trim()}>{busy ? '处理中…' : '安装并激活'}</button>
        <small>支持工具、命令和 Skill。部分依赖 pi 会话或专用界面的插件暂不兼容。</small>
        {piMessage && <span role="status">{piMessage}</span>}
      </form>
      {!!data.errors?.length && <div role="alert">{data.errors.map(item => <p key={item.name}>{item.name}：{item.error}</p>)}</div>}
      <div className="plugin-overview">
        <div>
          <Package size={18} />
          <span>
            <small>已加载插件</small>
            <b>{plugins.length}</b>
          </span>
        </div>
        <div>
          <Wrench size={18} />
          <span>
            <small>可用工具</small>
            <b>{tools.length}</b>
          </span>
        </div>
        <div>
          <BookOpen size={18} />
          <span>
            <small>可读 Skill</small>
            <b>{skills.length}</b>
          </span>
        </div>
        <button onClick={reload} disabled={busy}>
          {busy ? (
            <LoaderCircle className="spin" size={14} />
          ) : (
            <RefreshCw size={14} />
          )}
          重新加载
        </button>
      </div>
      <div className="plugin-tabs">
        <button
          className={tab === "plugins" ? "active" : ""}
          onClick={() => setTab("plugins")}
        >
          已安装插件
        </button>
        <button
          className={tab === "remote" ? "active" : ""}
          onClick={() => setTab("remote")}
        >
          账户插件仓库 <small>{remote.length || ""}</small>
        </button>
        <button
          className={tab === "skills" ? "active" : ""}
          onClick={() => setTab("skills")}
        >
          Skills <small>{skills.length}</small>
        </button>
      </div>
      {tab === "plugins" ? (
        <section className="plugin-grid">
          {visible.map((plugin, index) => (
            <button onClick={() => setSelected(plugin)} key={plugin.name}>
              <span className={`plugin-icon tone-${index % 3}`}>
                {["desktop", "computer-use"].includes(plugin.name) ? (
                  <Bot size={21} />
                ) : plugin.name === "office" ? (
                  <FileText size={21} />
                ) : (
                  <Package size={21} />
                )}
              </span>
              <span className="plugin-copy">
                <span>
                  <b>{plugin.displayName || plugin.name}</b>
                  <i>已加载</i>
                </span>
                <p>{plugin.description || "本地 Agent 插件"}</p>
                <small>
                  {plugin.tools.length} 个工具 · {plugin.skills.length} 个 Skill
                  · v{plugin.version}
                </small>
              </span>
              <ChevronRight size={16} />
            </button>
          ))}
          {!visible.length && (
            <div className="collection-empty">
              <Package size={28} />
              <b>没有匹配的插件</b>
              <p>插件来自应用目录中的 plugins 文件夹。</p>
            </div>
          )}
        </section>
      ) : tab === "remote" ? (
        <section className="plugin-grid">
          {remoteVisible.map((item, index) => (
            <article className="plugin-remote-card" key={item.id}>
              <span className={`plugin-icon tone-${index % 3}`}>
                <Server size={21} />
              </span>
              <span className="plugin-copy">
                <span>
                  <b>{item.name}</b>
                  <i>v{item.version}</i>
                </span>
                <p>{item.description || "账户插件仓库中的插件"}</p>
                <small>
                  {item.author || "未填写作者"} · {Math.round(item.size / 1024)}{" "}
                  KB
                </small>
              </span>
              <button
                className="collection-primary"
                disabled={remoteBusy}
                onClick={() => installRemote(item)}
              >
                安装
              </button>
            </article>
          ))}
          {!remoteBusy && !remoteVisible.length && (
            <div className="collection-empty">
              <Package size={28} />
              <b>没有可安装的插件</b>
              <p>请先登录账户，或在后台插件管理上传并发布插件。</p>
            </div>
          )}
        </section>
      ) : (
        <section className="skill-list">
          {skills
            .filter((skill) =>
              `${skill.name} ${skill.description}`
                .toLowerCase()
                .includes(query.trim().toLowerCase()),
            )
            .map((skill) => (
              <div key={`${skill.name}-${skill.path}`}>
                <span>
                  <BookOpen size={17} />
                </span>
                <div>
                  <b>{skill.name}</b>
                  <p>{skill.description}</p>
                  <small>{skill.path}</small>
                </div>
              </div>
            ))}
        </section>
      )}
      {selected && (
        <Modal
          title={selected.displayName || selected.name}
          onClose={() => setSelected(null)}
        >
          <div className="plugin-detail">
            <p>{selected.description}</p>
            <div>
              <small>版本</small>
              <b>{selected.version}</b>
            </div>
            <h4>工具</h4>
            <div className="plugin-tags">
              {selected.tools.map((tool) => (
                <span key={tool}>
                  <Wrench size={12} />
                  {tool}
                </span>
              ))}
            </div>
            <h4>Skills</h4>
            {selected.skills.length ? (
              <div className="plugin-skill-detail">
                {selected.skills.map((skill) => (
                  <div key={skill.name}>
                    <b>{skill.name}</b>
                    <span>{skill.description}</span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="plugin-muted">此插件没有声明 Skill。</p>
            )}
          </div>
        </Modal>
      )}
    </div>
  );
}
function buildConversationTimeline(entries, running) {
  const structuredTurns = new Set(
    entries
      .filter(
        (e) =>
          [
            "turn_start",
            "step_start",
            "step_end",
            "tool_start",
            "tool_end",
            "turn_end",
          ].includes(e.type) && e.turnId,
      )
      .map((e) => e.turnId),
  );
  const legacyResults = new Map(
    entries
      .filter((e) => e.type === "message" && e.role === "tool")
      .map((e) => [e.toolCallId, e]),
  );
  const legacyCallIds = new Set(
    entries
      .filter((entry) => entry.type === "message" && entry.role === "assistant")
      .flatMap((entry) => (entry.toolCalls || []).map((call) => call.id)),
  );
  const nodes = [],
    steps = new Map(),
    lastAssistantByTurn = new Map();
  let promptText = "";
  for (const entry of entries) {
    if (
      entry.type === "meta" ||
      entry.type === "state" ||
      entry.type === "turn_start" ||
      entry.type === "turn_end"
    )
      continue;
    if (entry.type === "message") {
      if (entry.role === "assistant" && entry.turnId && entry.text?.trim())
        lastAssistantByTurn.set(entry.turnId, entry.text);
      if (entry.role === "user" && entry.source !== "runtime") {
        promptText = Array.isArray(entry.content)
          ? entry.content
              .filter((part) => part.type === "text")
              .map((part) => part.text)
              .join("\n")
          : String(entry.content || entry.text || "");
        nodes.push({ kind: "message", item: entry });
      } else if (
        !structuredTurns.has(entry.turnId) &&
        entry.role === "assistant"
      )
        nodes.push({
          kind: "message",
          item: {
            ...entry,
            toolCalls: (entry.toolCalls || []).map((call) => ({
              ...call,
              ...(legacyResults.get(call.id) || {}),
            })),
          },
        });
      else if (
        !structuredTurns.has(entry.turnId) &&
        entry.role === "tool" &&
        !legacyCallIds.has(entry.toolCallId)
      )
        nodes.push({ kind: "message", item: entry });
      else if (entry.role === "user" && entry.source === "runtime")
        nodes.push({ kind: "message", item: entry });
      continue;
    }
    if (entry.type === "step_start") {
      const node = {
        kind: "step",
        key: `${entry.turnId}:${entry.step}`,
        turnId: entry.turnId,
        step: entry.step,
        startedAt: entry.startedAt,
        text: "",
        thinking: "",
        tools: [],
        status: running ? "running" : "interrupted",
      };
      steps.set(node.key, node);
      nodes.push(node);
      continue;
    }
    if (entry.type === "step_end") {
      if (entry.text?.trim()) lastAssistantByTurn.set(entry.turnId, entry.text);
      const key = `${entry.turnId}:${entry.step}`;
      const node = steps.get(key) || {
        kind: "step",
        key,
        turnId: entry.turnId,
        step: entry.step,
        tools: [],
      };
      Object.assign(node, entry, {
        kind: "step",
        key,
        tools: node.tools,
        status: entry.status || "ok",
      });
      if (!steps.has(key)) {
        steps.set(key, node);
        nodes.push(node);
      }
      continue;
    }
    if (entry.type === "tool_start") {
      const key = `${entry.turnId}:${entry.step}`;
      let node = steps.get(key);
      if (!node) {
        node = {
          kind: "step",
          key,
          turnId: entry.turnId,
          step: entry.step,
          tools: [],
          status: running ? "running" : "interrupted",
        };
        steps.set(key, node);
        nodes.push(node);
      }
      node.tools.push({
        ...entry,
        id: entry.callId,
        status: running ? "running" : "interrupted",
      });
      continue;
    }
    if (entry.type === "tool_end") {
      const node = steps.get(`${entry.turnId}:${entry.step}`);
      if (node) {
        const index = node.tools.findIndex((tool) => tool.id === entry.callId);
        const tool = {
          ...(index >= 0 ? node.tools[index] : {}),
          ...entry,
          id: entry.callId,
        };
        if (index >= 0) node.tools[index] = tool;
        else node.tools.push(tool);
        if (entry.retryOfCallId) {
          for (const step of steps.values()) {
            const original = step.tools.find(
              (candidate) => candidate.id === entry.retryOfCallId,
            );
            if (original) original.unsandboxedRetryCompleted = true;
          }
        }
      }
      continue;
    }
    if (entry.type === "compaction")
      nodes.push({ kind: "compaction", item: entry });
    if (entry.type === "task_summary") {
      const fullText = lastAssistantByTurn.get(entry.turnId);
      const clipped = /\n…\[已截断，原始长度 \d+\]$/.test(
        entry.summaryText || "",
      );
      nodes.push({
        kind: "summary",
        item: {
          ...entry,
          promptText: entry.promptText || promptText,
          ...(clipped && fullText ? { summaryText: fullText.trim() } : {}),
        },
      });
    }
  }
  return nodes;
}

function Conversation({
  entries,
  live,
  running,
  sessionId,
  meetingId,
  onOpenMeeting,
  onRestoreEntry,
  onDeleteEntry,
  onOpenFile,
  onOpenMedia,
  onAssetAdded,
  onCopy,
  onCopyText,
  onFork,
  recovery,
  onResume,
}) {
  const [outlineTip, setOutlineTip] = useState(null);
  const [requestedAnchor, setRequestedAnchor] = useState(null);
  const tooltipTimer = useRef(null);
  useEffect(() => () => clearTimeout(tooltipTimer.current), []);
  useLayoutEffect(() => {
    if (!requestedAnchor) return;
    document.getElementById(requestedAnchor.id)?.scrollIntoView({
      behavior: "smooth",
      block: "center",
    });
  }, [requestedAnchor]);
  function showOutlineTip(event, label, key, preview) {
    clearTimeout(tooltipTimer.current);
    const rect = event.currentTarget.getBoundingClientRect();
    const maxHeight = Math.min(140, window.innerHeight - 16);
    setOutlineTip({
      key,
      label,
      preview,
      left: rect.right + 12,
      top: Math.max(
        8,
        Math.min(rect.top - 8, window.innerHeight - maxHeight - 8),
      ),
    });
  }
  function hideOutlineTip() {
    clearTimeout(tooltipTimer.current);
    tooltipTimer.current = setTimeout(() => setOutlineTip(null), 180);
  }
  const timeline = useMemo(
    () => buildConversationTimeline(entries, running),
    [entries, running],
  );
  const liveKeys = new Set(
    (live?.steps || []).map((step) => `${live.turnId}:${step.step}`),
  );
  const visible = groupRunActivities([
    ...timeline.filter((node) => node.kind !== "step" || !liveKeys.has(node.key)),
    ...(live?.steps || []).map((step) => ({
      ...step,
      kind: "step",
      key: `${live.turnId}:${step.step}`,
      turnId: live.turnId,
      live: true,
    })),
  ]);
  const nextBoundary = indexConversationBoundaries(visible);
  const eagerStart = Math.max(0, visible.length - 40);
  const showConversationTools =
    !timeline.some((node) => node.kind === "summary") &&
    visible.some((node) =>
      node.kind === "step"
        ? Boolean(node.text?.trim())
        : node.kind === "message" &&
          node.item.role === "assistant" &&
          Boolean(
            node.item.text || node.item.content || node.item.media?.length,
          ),
    );
  const canResume = recovery?.available && !running;
  const renderNode = (node, key, candidates, index = visible.length) => {
    const item = node.item || node;
    const anchorId =
      node.kind === "message" && item.role === "user"
        ? `turn-anchor-${item.id}`
        : undefined;
    const entryActions =
      onDeleteEntry &&
      (node.kind === "summary" ||
        (node.kind === "message" &&
          ["user", "assistant"].includes(item.role) &&
          !item.optimistic)) ? (
        <div className="message-entry-actions">
          {node.kind === "message" &&
            item.role === "user" &&
            !["runtime", "agent"].includes(item.source) && (
              <button
                title="复制消息"
                aria-label="复制消息"
                onClick={() =>
                  onCopyText?.(
                    Array.isArray(item.content)
                      ? item.content
                          .filter((part) => part.type === "text")
                          .map((part) => part.text)
                          .join("\n")
                      : String(item.content || item.text || ""),
                  )
                }
              >
                <Copy size={12} />
              </button>
            )}
          {node.kind === "summary" && (
            <>
              <button
                title="复制回答"
                aria-label="复制回答"
                onClick={() => onCopyText?.(item.summaryText || "")}
              >
                <Clipboard size={12} />
              </button>
              <button
                title="分支到新聊天"
                aria-label="分支到新聊天"
                disabled={running}
                onClick={onFork}
              >
                <GitBranch size={12} />
              </button>
            </>
          )}
          <DeleteEntryButton
            entryId={item.id}
            onDelete={onDeleteEntry}
            disabled={running}
          />
        </div>
      ) : null;
    const content =
      node.kind === "compaction" ? (
        <Compaction item={item} />
      ) : node.kind === "summary" ? (
        <TaskSummary
          item={item}
          candidates={candidates}
          onOpenFile={onOpenFile}
          entryActions={entryActions}
        />
      ) : node.kind === "step" ? (
        <RunStep
          item={node}
          live={node.live}
          sessionId={sessionId}
          onOpenMedia={onOpenMedia}
          onAssetAdded={onAssetAdded}
        />
      ) : (
        <Message
          item={item}
          sessionId={sessionId}
          meetingId={meetingId}
          onOpenMeeting={onOpenMeeting}
          onOpenMedia={onOpenMedia}
          onAssetAdded={onAssetAdded}
          entryActions={entryActions}
        />
      );
    const previews = [
      item,
      ...(node.tools || []),
      ...(item.toolCalls || []),
    ].filter((entry) => entry.previewTruncated);
    return (
      <DeferredRecord
        key={key}
        anchorId={anchorId}
        defer={index < eagerStart}
        forceMount={anchorId === requestedAnchor?.id}
        estimatedHeight={
          node.kind === "summary"
            ? 260
            : node.kind === "message" && item.role === "user"
              ? 92
              : 64
        }
        entries={previews}
        onRestore={onRestoreEntry}
      >
        {content}
      </DeferredRecord>
    );
  };
  const content = [];
  for (let index = 0; index < visible.length; index++) {
    const node = visible[index];
    if (node.kind === "message" && node.item.role === "user") {
      const end = nextBoundary[index];
      if (end > index && visible[end].kind === "summary") {
        const summary = visible[end].item;
        const records = visible.slice(index + 1, end);
        const candidates = records
          .flatMap((entry) =>
            entry.kind === "step"
              ? (entry.tools || []).map((tool) => tool.args?.path)
              : entry.kind === "message"
                ? (entry.item.toolCalls || []).map((tool) => tool.args?.path)
                : [],
          )
          .filter(Boolean);
        const recordCount =
          summary.toolCount ||
          records.reduce(
            (count, entry) =>
              count +
              (entry.kind === "step"
                ? entry.tools?.length || 0
                : entry.item?.toolCalls?.length || 0),
            0,
          );
        content.push(renderNode(node, `user-${node.item.id}`, undefined, index));
        if (records.length)
          content.push(
            <LazyRunRecord
              key={`record-${node.item.id}`}
              summary={summary}
              recordCount={recordCount}
            >
              {() =>
                records.map((entry, offset) =>
                  renderNode(
                    entry,
                    `record-${node.item.id}-${offset}`,
                    undefined,
                    index + offset + 1,
                  ),
                )
              }
            </LazyRunRecord>,
          );
        content.push(
          renderNode(
            { kind: "summary", item: summary },
            `summary-${summary.id}`,
            candidates,
            end,
          ),
        );
        index = end;
        continue;
      }
    }
    content.push(
      renderNode(
        node,
        `${node.kind}-${node.item?.id ?? node.key ?? index}`,
        undefined,
        index,
      ),
    );
  }
  const tasks = [];
  for (let index = 0; index < visible.length; index += 1) {
    const node = visible[index];
    if (
      node.kind !== "message" ||
      node.item.role !== "user" ||
      node.item.source === "runtime"
    )
      continue;
    const end = nextBoundary[index];
    const summary =
      end > index && visible[end].kind === "summary"
        ? visible[end].item.summaryText
        : "";
    const preview = String(summary || "")
      .trim()
      .split(/\n\s*\n/)[0]
      .replace(/[`*#]/g, "")
      .trim();
    tasks.push({ ...node, preview });
  }
  const tipLines = outlineTip?.label.split(/\r?\n/) || [];
  const tipTitle = tipLines[0];
  const tipBody =
    outlineTip?.preview ||
    (tipLines.length > 1 ? tipLines.slice(1).join("\n").trim() : "");
  return (
    <div className="conversation-frame">
      {tasks.length > 0 && (
        <div className="conversation-outline-rail">
          <nav
            className="conversation-outline"
            aria-label="任务大纲"
            onScroll={() => setOutlineTip(null)}
          >
            {tasks.map((node, index) => {
              const text = Array.isArray(node.item.content)
                ? node.item.content.find((part) => part.type === "text")?.text
                : node.item.content || node.item.text || "";
              const label = String(text).trim() || `任务 ${index + 1}`;
              const key = node.item.id || index;
              return (
                <button
                  key={key}
                  aria-label={label}
                  aria-describedby={
                    outlineTip?.key === key
                      ? "conversation-outline-tooltip"
                      : undefined
                  }
                  onMouseEnter={(event) =>
                    showOutlineTip(event, label, key, node.preview)
                  }
                  onMouseLeave={hideOutlineTip}
                  onFocus={(event) =>
                    showOutlineTip(event, label, key, node.preview)
                  }
                  onBlur={hideOutlineTip}
                onClick={() => {
                  setOutlineTip(null);
                  setRequestedAnchor({
                    id: `turn-anchor-${key}`,
                    request: Date.now(),
                  });
                }}
                >
                  <span className="conversation-outline-dot" aria-hidden="true" />
                </button>
              );
            })}
          </nav>
        </div>
      )}
      {outlineTip &&
        createPortal(
          <div
            id="conversation-outline-tooltip"
            className="conversation-outline-tooltip"
            role="tooltip"
            style={{
              left: outlineTip.left,
              top: outlineTip.top,
            }}
            onMouseEnter={() => clearTimeout(tooltipTimer.current)}
            onMouseLeave={hideOutlineTip}
          >
            <div className="outline-tooltip-title">
              <ListTree size={16} />
              <b>{tipTitle}</b>
            </div>
            {tipBody && <div className="outline-tooltip-body">{tipBody}</div>}
          </div>,
          document.body,
        )}
      <div className="conversation">
      <div className="conversation-body">
        {content}
        {live?.compaction && <Compaction item={live.compaction} />}{" "}
        {(showConversationTools || canResume) && (
          <div className="conversation-actions">
            {canResume && (
              <button
                type="button"
                className="conversation-resume"
                onClick={onResume}
                title={
                  recovery.unknownActions?.length
                    ? `有 ${recovery.unknownActions.length} 项操作结果未知，继续后会先核对状态。`
                    : "继续任务，先核对当前文件和验收状态。"
                }
                aria-label="继续"
              >
                <Play size={15} />
                继续
              </button>
            )}
            {showConversationTools && (
              <>
                <button onClick={onCopy} title="复制对话" aria-label="复制对话">
                  <Clipboard size={15} />
                </button>
                <button
                  onClick={onFork}
                  disabled={running}
                  title="分支到新聊天"
                  aria-label="分支到新聊天"
                >
                  <GitBranch size={15} />
                </button>
              </>
            )}
          </div>
        )}
      </div>
      </div>
    </div>
  );
}
function LazyRunRecord({ summary, recordCount, children }) {
  const [open, setOpen] = useState(() =>
    Boolean(summary.reason && summary.reason !== "done"),
  );
  return (
    <details
      className="turn-record"
      open={open}
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary>
        <ChevronRight size={14} />
        运行记录
        <span className="turn-record-meta">
          <span>
          {summary.durationMs == null
            ? "用时未记录"
            : formatDuration(summary.durationMs)}{" "}
          · {recordCount} 次工具调用
          </span>
          <TaskUsageSummary billing={summary.billing} />
        </span>
      </summary>
      {open && <div>{children()}</div>}
    </details>
  );
}

function compactUsageNumber(value) {
  return new Intl.NumberFormat("zh-CN", { maximumFractionDigits: 0 }).format(
    Math.max(0, Number(value) || 0),
  );
}

function compactBillingValue(value, digits = 6) {
  return new Intl.NumberFormat("zh-CN", {
    minimumFractionDigits: 0,
    maximumFractionDigits: digits,
  }).format(Math.max(0, Number(value) || 0));
}

function currencyValue(value, currency) {
  const number = Math.max(0, Number(value) || 0);
  try {
    return new Intl.NumberFormat("zh-CN", {
      style: "currency",
      currency: currency || "USD",
      minimumFractionDigits: 0,
      maximumFractionDigits: 6,
    }).format(number);
  } catch {
    return `${currency || "USD"} ${compactBillingValue(number)}`;
  }
}

function TaskUsageSummary({ billing, inline = false }) {
  if (!billing?.requestCount) return null;
  const costs = Object.entries(billing.costs || {}).filter(
    ([, value]) => Number.isFinite(Number(value)),
  );
  const charge = billing.official
    ? `${compactBillingValue(billing.magicValue)} 魔力值`
    : billing.pricingConfigured && costs.length
      ? costs.map(([currency, value]) => currencyValue(value, currency)).join(" + ")
      : "";
  const cacheTitle = `缓存创建 ${compactUsageNumber(billing.cacheCreationTokens)} tokens，缓存读取 ${compactUsageNumber(billing.cacheReadTokens)} tokens`;
  const parts = [
    charge,
    `输入 ${compactUsageNumber(billing.promptTokens)}`,
    `输出 ${compactUsageNumber(billing.completionTokens)}`,
    `缓存 ${compactUsageNumber(billing.cacheTokens)}`,
  ].filter(Boolean);
  return (
    <span
      className={`task-usage-summary ${inline ? "is-inline" : ""}`}
      title={`${cacheTitle}${billing.estimatedTokens ? "；token 为估算值" : ""}`}
    >
      {parts.map((part, index) => (
        <span key={part}>
          {index > 0 && <i aria-hidden="true">·</i>}
          {part}
        </span>
      ))}
      {billing.estimatedTokens && <em>估算</em>}
    </span>
  );
}
function DeleteEntryButton({ entryId, onDelete, disabled }) {
  const [busy, setBusy] = useState(false);
  return (
    <button
      title={disabled ? "停止任务后可删除" : "删除这条"}
      aria-label="删除这条"
      className="delete-entry"
      disabled={disabled || busy}
      onClick={async (event) => {
        const accepted = await confirmAction("确定删除这条内容吗？", {
          anchor: event.currentTarget,
          description: "删除后不可恢复。",
        });
        if (!accepted) return;
        setBusy(true);
        try {
          await onDelete(entryId);
        } finally {
          setBusy(false);
        }
      }}
    >
      {busy ? (
        <LoaderCircle className="spin" size={15} />
      ) : (
        <Trash2 size={15} />
      )}
    </button>
  );
}

function DeferredRecord({
  anchorId,
  defer = false,
  forceMount = false,
  estimatedHeight = 80,
  entries,
  onRestore,
  children,
}) {
  const [busy, setBusy] = useState(false),
    [failure, setFailure] = useState(""),
    [mounted, setMounted] = useState(
      () => !defer || typeof IntersectionObserver === "undefined",
    );
  const recordRef = useRef(null);
  const visible = mounted || forceMount;
  useLayoutEffect(() => {
    if (forceMount && !mounted) setMounted(true);
  }, [forceMount, mounted]);
  useEffect(() => {
    if (mounted || !defer) {
      if (!defer) setMounted(true);
      return;
    }
    const target = recordRef.current;
    if (!target || typeof IntersectionObserver === "undefined") {
      setMounted(true);
      return;
    }
    const observer = new IntersectionObserver(
      (items) => {
        if (!items.some((item) => item.isIntersecting)) return;
        setMounted(true);
        observer.disconnect();
      },
      { rootMargin: "1200px 0px" },
    );
    observer.observe(target);
    return () => observer.disconnect();
  }, [defer, mounted]);
  async function expand() {
    setBusy(true);
    setFailure("");
    try {
      for (const id of new Set(entries.map((entry) => entry.previewEntryId)))
        await onRestore(id);
    } catch (error) {
      setFailure(error.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div
      ref={recordRef}
      id={anchorId}
      className={`message-action-group conversation-record${visible ? "" : " is-deferred"}`}
      style={visible ? undefined : { minHeight: estimatedHeight }}
    >
      {visible && children}
      {visible && entries.length > 0 && (
        <div className="conversation-history">
          <button onClick={expand} disabled={busy}>
            {busy ? (
              <LoaderCircle className="spin" size={14} />
            ) : (
              <ChevronDown size={14} />
            )}
            展开完整内容
          </button>
          {failure && <span role="alert">{failure}</span>}
        </div>
      )}
    </div>
  );
}
function Message({
  item,
  sessionId,
  meetingId,
  onOpenMeeting,
  onOpenMedia,
  onAssetAdded,
  anchorId,
  entryActions,
}) {
  if (item.source === "agent") {
    let content = String(item.content || "").replace(
      /^\[协作消息：[^\n]*\]\n/,
      "",
    );
    const result = content.match(/^\[子任务 (.*?) \/ [\w-]+ \/ [\w_]+\]\n/);
    if (result) content = content.slice(result[0].length);
    return (
      <details id={anchorId} className="subagent-message">
        <summary>
          <Bot size={14} />
          <span>
            {result ? `子 Agent 结果 · ${result[1]}` : "子 Agent 协作消息"}
          </span>
        </summary>
        <div className="message-content">
          <Markdown text={content} />
        </div>
      </details>
    );
  }
  const runtime = item.source === "runtime",
    user = item.role === "user" && !runtime,
    tool = item.role === "tool",
    parts = Array.isArray(item.content) ? item.content : [],
    text = parts.length
      ? parts
          .filter((part) => part.type === "text")
          .map((part) => part.text)
          .join("\n")
      : item.text || item.content || "";
  const display = user
    ? splitComposerReferences(text)
    : { text, references: [] };
  const media = [
    ...parts.filter((part) => part.type !== "text"),
    ...(item.media || []),
  ];
  const meetingTranscript =
    user && media.some((part) => part.name === "会议逐字稿.txt");
  return (
    <article
      id={anchorId}
      className={`message-card ${user ? "user-message" : tool ? "tool-message" : runtime ? "runtime-message" : "agent-message"} ${item.optimistic ? "is-sending" : ""}`}
    >
      <div className="message-header">
        {tool ? (
        <div className="message-avatar">
          <SquareTerminal size={15} />
        </div>
      ) : (
        <ConversationAvatar role={user ? item.role : "assistant"} />
      )}
        {!user && <div className="message-meta"><b>{tool ? "工具结果" : runtime ? "运行时反馈" : "魔力工作台"}</b>{tool && <small>已回灌到上下文</small>}</div>}
        {!user && !tool && !runtime && item.role === 'assistant' && text && <SpeakMessageButton text={redact(text)}/>}
      </div>
      <div className="message-body">
        <div className="message-content-surface">
          <ComposerReferences items={display.references} />
          {display.text && (
            <div className="message-content">
              {tool ? (
                <pre>{formatContent(text)}</pre>
              ) : (
                <Markdown text={display.text} />
              )}
            </div>
          )}
          <MessageMedia
            items={media}
            sessionId={sessionId}
            onOpenMedia={onOpenMedia}
            onAssetAdded={onAssetAdded}
          />
          {meetingTranscript && (
            <MeetingDetailsButton meetingId={meetingId} onOpen={onOpenMeeting} />
          )}{" "}
          {item.optimistic && (
            <div className="message-delivery">
              <LoaderCircle className="spin" size={11} />
              正在发送
            </div>
          )}
          {item.toolCalls?.length ? (
            <ToolActivityGroup
              tools={item.toolCalls}
              sessionId={sessionId}
              onOpenMedia={onOpenMedia}
              onAssetAdded={onAssetAdded}
            />
          ) : null}
        </div>
        {entryActions}
      </div>
    </article>
  );
}
function RunStep({ item, sessionId, onOpenMedia, onAssetAdded, live = false }) {
  const activityOnly = !item.text?.trim() && Boolean(item.tools?.length);
  const hasBody =
    item.text?.trim() || item.thinking?.trim() || item.tools?.length;
  if (
    !hasBody &&
    !item.retry &&
    !["running", "interrupted", "error"].includes(item.status)
  )
    return null;
  return (
    <article className={`run-entry ${live ? "is-live" : ""} ${activityOnly ? "is-activity-only" : ""}`}>
      {!activityOnly && (
      <div className="run-entry-header">
        <ConversationAvatar />
        <div className="message-meta">
          <b>魔力工作台</b>
        </div>
        {!live && item.text && <SpeakMessageButton text={redact(item.text)}/>}
      </div>
      )}
      <div className="run-entry-body">
        {item.text && (
          <div className="message-content">
            <Markdown text={item.text} />
          </div>
        )}
        {item.thinking && (
          <details className="thinking-block">
            <summary>
              {live && item.status === "running" ? (
                <LoaderCircle className="spin" size={13} />
              ) : (
                <ChevronRight size={13} />
              )}
              思考摘要
            </summary>
            <div>{item.thinking}</div>
          </details>
        )}
        {item.retry && (
          <div className="retry-status">
            <RefreshCw className="spin" size={13} />
            <span>
              <b>
                模型连接中断，正在重试 {item.retry.attempt}/
                {item.retry.maxAttempts}
              </b>
              <small>
                {item.retry.message} · {Math.ceil(item.retry.delayMs / 1000)}{" "}
                秒后重连
              </small>
            </span>
          </div>
        )}
        {item.tools?.length ? (
          <ToolActivityGroup
            tools={item.tools}
            waiting={live && item.status === "running"}
            sessionId={sessionId}
            onOpenMedia={onOpenMedia}
            onAssetAdded={onAssetAdded}
          />
        ) : null}
        {!hasBody && !item.retry && item.status === "running" && (
          <div className="run-placeholder">
            <LoaderCircle className="spin" size={13} />
            正在工作…
          </div>
        )}
        {item.status === "interrupted" && (
          <div className="run-interrupted">
            <ShieldAlert size={13} />
            运行已中断
          </div>
        )}
      </div>
    </article>
  );
}
function ToolActivityGroup({ tools, waiting = false, sessionId, onOpenMedia, onAssetAdded }) {
  const [open, setOpen] = useState(false);
  const activity = summarizeToolActivity(tools);
  const attention = tools.filter(toolNeedsAttention);
  const ActivityIcon = activity.kind === "command" ? SquareTerminal : BookOpen;
  const renderTool = (tool) => (
    <Tool
      key={tool.id || tool.toolCallId}
      item={tool}
      sessionId={sessionId}
      onOpenMedia={onOpenMedia}
      onAssetAdded={onAssetAdded}
    />
  );
  return (
    <div className="tool-activity-group">
      <button
        className="tool-activity-toggle"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        {activity.running || waiting ? <LoaderCircle className="spin" size={14} /> : <ActivityIcon size={14} />}
        <span>{activity.label}{waiting && !activity.running ? " · 正在分析结果" : ""}</span>
        <small className={activity.problems ? "has-problems" : ""}>{activity.detail}</small>
        <ChevronRight className={open ? "rotated" : ""} size={14} />
      </button>
      {open ? (
        <div className="tool-activity-details">{tools.map(renderTool)}</div>
      ) : attention.length > 0 ? (
        <div className="tool-activity-attention">{attention.map(renderTool)}</div>
      ) : null}
    </div>
  );
}
function Tool({ item, sessionId, onOpenMedia, onAssetAdded }) {
  const [open, setOpen] = useState(false),
    [hostRetry, setHostRetry] = useState(null),
    [hostRetryBusy, setHostRetryBusy] = useState(false),
    status = item.status || "ok",
    label =
      status === "running"
        ? "正在运行"
        : status === "denied"
          ? "已拒绝"
          : status === "error"
            ? "运行失败"
            : status === "interrupted"
              ? "运行中断"
              : "已运行";
  const canRetryWithoutSandbox =
    item.name === "bash" &&
    status === "error" &&
    item.canRetryWithoutSandbox === true &&
    ["SANDBOX_UNAVAILABLE", "SANDBOX_BUSY", "SANDBOX_DENIED"].includes(item.errorDetails?.code) &&
    !item.sandboxBypassed &&
    !item.unsandboxedRetryCompleted &&
    !hostRetry;
  async function retryWithoutSandbox(event) {
    event.stopPropagation();
    const accepted = await confirmAction("不使用沙箱重试这条命令？", {
      confirmLabel: "确认重试",
      destructive: false,
      description:
        (item.errorDetails?.code === "SANDBOX_DENIED"
          ? "这条命令已在沙箱中运行过并被拒绝访问，可能已产生部分修改。"
          : "") +
        "仅重试上方原始 Bash 命令一次。它将以当前系统用户的宿主权限运行，可访问沙箱外的文件、网络和进程；不会永久关闭沙箱。",
    });
    if (!accepted) return;
    setHostRetryBusy(true);
    try {
      const response = await post(
        `/api/session/${sessionId}/tool/${encodeURIComponent(item.id)}/retry-unsandboxed`,
        { confirmed: true },
      );
      setHostRetry(response.result);
      setOpen(true);
    } catch (error) {
      setHostRetry({
        status: "error",
        content: error.message,
        sandboxBypassed: true,
      });
      setOpen(true);
    } finally {
      setHostRetryBusy(false);
    }
  }
  return (
    <div className={`tool-activity ${status}`}>
      <button className="tool-summary" onClick={() => setOpen(!open)}>
        <span className={`tool-status ${status}`}>
          {status === "running" ? (
            <LoaderCircle className="spin" size={13} />
          ) : ["error", "denied", "interrupted"].includes(status) ? (
            <X size={13} />
          ) : (
            <Check size={13} />
          )}
        </span>
        <small>{label}</small>
        <b>{item.name}</b>
        {item.sandboxBypassed && <em className="tool-bypass-label">未使用沙箱</em>}
        <span>{preview(item.args)}</span>
        {item.durationMs != null && (
          <time>{formatDuration(item.durationMs)}</time>
        )}
        <ChevronDown className={open ? "rotated" : ""} size={14} />
      </button>
      {open && (
        <div className="tool-expanded">
          <pre>
            {JSON.stringify(item.args || {}, null, 2)}
            {item.content ? `\n\n${formatContent(item.content)}` : ""}
          </pre>
          {item.errorDetails && <ErrorDetails details={item.errorDetails} />}
        </div>
      )}
      {canRetryWithoutSandbox && (
        <div className="tool-recovery-actions">
          <span>沙箱未能启动，原命令尚未在沙箱内执行。可修复沙箱、切换后端，或确认一次宿主权限重试。</span>
          <button disabled={hostRetryBusy} onClick={retryWithoutSandbox}>
            {hostRetryBusy ? (
              <LoaderCircle className="spin" size={13} />
            ) : (
              <ShieldAlert size={13} />
            )}
            {hostRetryBusy ? "正在重试…" : "不使用沙箱重试"}
          </button>
        </div>
      )}
      {hostRetry && (
        <div className={`tool-host-retry ${hostRetry.status}`} role="status">
          <b>未使用沙箱 · {hostRetry.status === "ok" ? "重试成功" : "重试失败"}</b>
          <pre>{formatContent(hostRetry.content || "(无输出)")}</pre>
        </div>
      )}
      <MessageMedia
        items={item.media || []}
        sessionId={sessionId}
        onOpenMedia={onOpenMedia}
        onAssetAdded={onAssetAdded}
      />
    </div>
  );
}
function Compaction({ item }) {
  const imported = item.source === "legacy-import";
  return (
    <details className="compaction-card">
      <summary>
        <Archive size={14} />
        {imported ? "历史上下文已导入" : "上下文已压缩"}
        <small>
          {imported
            ? "已转换为当前会话摘要"
            : item.used
              ? `${item.used.toLocaleString()} tokens`
              : "保留完整历史"}
        </small>
      </summary>
      <div>{item.summary}</div>
    </details>
  );
}

function MessageMedia({ items, sessionId, onOpenMedia, onAssetAdded }) {
  const media = items.filter(
    (item, index) =>
      (item?.url || item?.dataUrl) &&
      items.findIndex(
        (x) => (x.url || x.dataUrl) === (item.url || item.dataUrl),
      ) === index,
  );
  if (!media.length) return null;
  async function collect(item) {
    if (!item.attachmentId) return;
    const title = await promptAction("资源名称", item.name || "会话资源");
    if (title === null) return;
    await post(
      `/api/session/${sessionId}/attachment/${item.attachmentId}/asset`,
      { title },
    );
    onAssetAdded();
  }
  return (
    <div className="message-media">
      {media.map((item, index) => {
        const source = item.url || item.dataUrl;
        return (
          <figure key={item.attachmentId || `${item.name}-${index}`}>
            {item.type === "image" ? (
              <button
                className="media-open-preview"
                title="在中央预览"
                aria-label="在中央预览"
                onClick={() => onOpenMedia?.(item)}
              >
                <img
                  src={source}
                  alt={item.name}
                  loading="lazy"
                  decoding="async"
                />
              </button>
            ) : item.type === "video" ? (
              <video src={source} controls preload="none" />
            ) : item.type === "audio" ? (
              <audio src={source} controls preload="none" />
            ) : (
              <a
                className="message-file"
                href={source}
                download={item.name}
                title={item.name}
              >
                <FileText size={28} />
                <span>{item.name}</span>
                <small>{formatBytes(item.size)}</small>
              </a>
            )}
            <figcaption>
              <span>{item.name}</span>
              <span className="media-caption-actions">
                {(item.type !== "file" || item.workspacePath) && (
                  <button onClick={() => onOpenMedia?.(item)}>
                    <Eye size={13} />
                    预览
                  </button>
                )}
                {item.type !== "file" && item.attachmentId && (
                  <button onClick={() => collect(item)}>
                    <Plus size={13} />
                    加入资源库
                  </button>
                )}
              </span>
            </figcaption>
          </figure>
        );
      })}
    </div>
  );
}

function TaskSummary({ item, candidates = [], onOpenFile, entryActions }) {
  const files = item.files || [],
    additions = files.reduce((sum, file) => sum + (file.additions || 0), 0),
    deletions = files.reduce((sum, file) => sum + (file.deletions || 0), 0);
  const [expanded, setExpanded] = useState(false),
    [errorOpen, setErrorOpen] = useState(false),
    [previewPath, setPreviewPath] = useState(""),
    [legacyArtifacts, setLegacyArtifacts] = useState([]);
  const artifacts = [...(item.artifacts || []), ...legacyArtifacts];
  const primaryArtifact =
    item.primaryArtifactSource === "explicit" ||
    (!item.promptText && item.primaryArtifactSource !== "inferred")
      ? item.primaryArtifact
      : undefined;
  const primary = ["done", undefined].includes(item.reason)
    ? primaryTaskArtifact({ ...item, primaryArtifact, artifacts })
    : null;
  const otherFiles = [
    ...new Map(
      [...artifacts, ...files]
        .filter((file) => file.path !== primary?.path)
        .map((file) => [file.path, file]),
    ).values(),
  ];
  const visible = expanded ? otherFiles : otherFiles.slice(0, 3);
  const candidateKey = JSON.stringify(candidates);
  useEffect(() => {
    const knownFiles = [...(item.artifacts || []), ...files];
    const names = [
      ...new Set(
        [
          ...candidates,
          ...(String(item.summaryText || "").match(
            /[^\s"'<>()[\]`，。；：]+\.(?:html?|pdf|svg|png|jpe?g|webp|m4a|mp3|wav|mp4|webm|mov|docx|xlsx|pptx|md|txt|csv)\b/gi,
          ) || []),
        ]
          .map((value) => String(value).replaceAll("\\", "/"))
          .filter(
            (value) =>
              /\.(?:html?|pdf|svg|png|jpe?g|webp|m4a|mp3|wav|mp4|webm|mov|docx|xlsx|pptx|md|txt|csv)$/i.test(
                value,
              ) &&
              !value.includes("..") &&
              !value.includes(":") &&
              !knownFiles.some((file) => file.path === value),
          ),
      ),
    ].slice(0, 12);
    let active = true;
    Promise.all(
      names.map(async (name) => {
        try {
          return await get(`/api/file/meta?path=${encodeURIComponent(name)}`);
        } catch {
          return null;
        }
      }),
    ).then((items) => {
      if (active) setLegacyArtifacts(items.filter(Boolean));
    });
    return () => {
      active = false;
    };
  }, [item.turnId, item.summaryText, candidateKey]);
  const title =
    item.reason === "max_steps"
      ? "步骤预算耗尽，任务未完成"
      : item.reason === "budget_exceeded"
        ? "时间预算耗尽，任务未完成"
        : item.reason === "model_output_incomplete"
          ? "模型响应不完整，任务未完成"
          : item.reason === "context_blocked"
            ? "上下文恢复受阻，任务未完成"
            : item.reason === "needs_validation"
              ? "交付尚未通过验收"
              : item.quality?.status === "limited"
                ? "任务已结束，验证范围有限"
                : item.title || "任务已完成";
  async function open(file) {
    if (file.status === "deleted") return;
    if (onOpenFile)
      onOpenFile({
        name: file.path.split("/").pop(),
        path: file.path,
        type: "file",
      });
    else if (/\.html?$/i.test(file.path)) setPreviewPath(file.path);
  }
  const verified =
    ["done", undefined].includes(item.reason) &&
    !["limited", "needs_validation"].includes(item.quality?.status);
  const hasBody = Boolean(
    (item.quality && item.quality.status !== "not_applicable") ||
    item.summaryText ||
    item.error ||
    primary ||
    otherFiles.length,
  );
  return (
    <article className="agent-response">
      <div className="message-body agent-response-body">
        <section className={`task-summary ${verified ? "" : "not-done"} ${hasBody ? "" : "is-header-only"}`}>
          <div className="task-summary-head">
            <span className="summary-icon">
              <ConversationAvatar />
            </span>
            <span>
              <b>{!verified && <ShieldAlert size={15} aria-label="任务未完成" />}{title}</b>
              <small>
                <span>
                {[
                  item.durationMs != null && formatDuration(item.durationMs),
                  item.toolCount != null && `${item.toolCount} 次工具调用`,
                ]
                  .filter(Boolean)
                  .join(" · ") ||
                  (files.length
                    ? `已变更 ${files.length} 个文件`
                    : "未检测到文件变更")}
                </span>
                <TaskUsageSummary billing={item.billing} inline />
              </small>
            </span>
            {Boolean(files.length) && (
              <div
                className="summary-change-stats"
                aria-label={`文件变更：新增 ${additions} 行，删除 ${deletions} 行`}
              >
                <span>{files.length} 个文件</span>
                {additions > 0 && <i>+{additions}</i>}
                {deletions > 0 && <em>-{deletions}</em>}
              </div>
            )}
          </div>
          {item.quality && item.quality.status !== "not_applicable" && (
            <details className="summary-validation">
              <summary>
                {item.quality.status === "needs_validation"
                  ? "验收未完成"
                  : item.quality.status === "limited"
                    ? "查看验证限制"
                    : "查看已执行的验收"}{" "}
                · {item.quality.checks?.length || 0} 项记录
              </summary>
              <p>
                这些记录说明已执行的检查范围，不能替代全部需求或视觉质量验收。
              </p>
              {(item.quality.missing || []).map((value, i) => (
                <p key={`missing-${i}`}>{value}</p>
              ))}
              {(item.quality.limitations || []).map((value, i) => (
                <p key={`limit-${i}`}>{value}</p>
              ))}
              {Boolean(item.quality.requirements?.length) && (
                <div className="requirement-evidence" aria-label="需求验收清单">
                  {item.quality.requirements.map((row) => (
                    <div key={row.id} data-status={row.status}>
                      <b>
                        {row.status === "covered"
                          ? "已有证据"
                          : row.status === "failed"
                            ? "检查失败"
                            : "尚未验证"}{" "}
                        · {row.id}
                      </b>
                      <span>{row.description}</span>
                      {row.evidence?.length > 0 && (
                        <small>
                          {row.evidence
                            .map(
                              (evidence) =>
                                `${evidence.kind} ${evidence.callId || ""}`,
                            )
                            .join(" · ")}
                        </small>
                      )}
                    </div>
                  ))}
                </div>
              )}
              {(item.quality.checks || []).map((check, i) => (
                <p key={`check-${i}`}>
                  {check.passed ? "通过" : "未通过"}：{check.name}
                </p>
              ))}
            </details>
          )}
          {item.summaryText && (
            <div className="summary-text">
              <Markdown text={item.summaryText} />
              <SpeakMessageButton text={redact(item.summaryText)}/>
            </div>
          )}
          {item.error && (
            <div className="summary-error">
              <div>
                <span>{item.error}</span>
                {item.errorDetails && (
                  <button onClick={() => setErrorOpen(!errorOpen)}>
                    错误详情
                    <ChevronDown
                      className={errorOpen ? "rotated" : ""}
                      size={13}
                    />
                  </button>
                )}
              </div>
              {errorOpen && <ErrorDetails details={item.errorDetails} />}
            </div>
          )}
          {(primary || otherFiles.length > 0) && (
            <div className="summary-files-panel">
              <div className="summary-deliverables">
                <span>交付文件</span>
                <small>{otherFiles.length + (primary ? 1 : 0)} 项</small>
              </div>
            {primary && (
              <button
                className="summary-file summary-primary-file"
                onClick={() => open(primary)}
                title={`打开主要成果：${primary.path}`}
              >
                <FileIcon name={primary.path} />
                <span>{primary.path}</span>
                <small>主要成果</small>
                <ExternalLink size={13} />
              </button>
            )}
            {visible.map((file) => (
              <button
                className="summary-file"
                key={file.path}
                title={file.path}
                onClick={() => open(file)}
                disabled={file.status === "deleted"}
              >
                <FileIcon name={file.path} />
                <span>{file.path}</span>
                {file.status && (
                  <small className={file.status}>
                    {file.status === "created"
                      ? "新增"
                      : file.status === "deleted"
                        ? "删除"
                        : "修改"}
                  </small>
                )}
                {file.additions > 0 && <i>+{file.additions}</i>}
                {file.deletions > 0 && <em>-{file.deletions}</em>}
                {file.status !== "deleted" && <ExternalLink size={13} />}
              </button>
            ))}
            {otherFiles.length > 3 && (
              <button
                className="summary-more"
                onClick={() => setExpanded(!expanded)}
              >
                {expanded ? "收起" : `再显示 ${otherFiles.length - 3} 个文件`}
                <ChevronDown className={expanded ? "rotated" : ""} size={14} />
              </button>
            )}
            </div>
          )}
          {previewPath && (
            <div
              className="artifact-preview-backdrop"
              onClick={() => setPreviewPath("")}
            >
              <div
                className="artifact-preview"
                onClick={(event) => event.stopPropagation()}
              >
                <header>
                  <b>{previewPath}</b>
                  <button title="关闭预览" onClick={() => setPreviewPath("")}>
                    <X size={18} />
                  </button>
                </header>
                <iframe
                  title={previewPath}
                  src={`/api/file/raw?path=${encodeURIComponent(previewPath)}`}
                  sandbox="allow-scripts allow-forms"
                />
              </div>
            </div>
          )}
        </section>
        {entryActions}
      </div>
    </article>
  );
}

function AssetLibrary({ selected, revision, onOpen, onMutated }) {
  const [assets, setAssets] = useState([]),
    input = useRef(null);
  async function load() {
    const d = await get("/api/assets");
    setAssets(d.assets || []);
  }
  useEffect(() => {
    load().catch(() => {});
  }, [revision]);
  async function remove(event, item) {
    event.stopPropagation();
    if (!(await confirmAction(`从资源库删除“${item.title}”吗？`))) return;
    await api(`/api/assets/${item.id}`, { method: "DELETE" });
    if (selected?.id === item.id) onOpen(null);
    await load();
    onMutated();
  }
  async function importFiles(files) {
    for (const file of files)
      await post("/api/assets", {
        dataUrl: await readFileDataUrl(file),
        title: file.name,
        source: "import",
      });
    await load();
    onMutated();
  }
  async function chooseImport() {
    if (window.desktop?.importMediaAssets) {
      await window.desktop.importMediaAssets();
      await load();
      onMutated();
    } else input.current?.click();
  }
  return (
    <div className="asset-library">
      <div className="file-explorer-head">
        <span>项目资源库</span>
        <div>
          <input
            ref={input}
            hidden
            type="file"
            multiple
            accept="image/*,video/*,audio/*"
            onChange={(e) => {
              importFiles(e.target.files);
              e.target.value = "";
            }}
          />
          <button title="导入资源" onClick={chooseImport}>
            <Plus size={14} />
          </button>
          <button title="刷新" onClick={load}>
            <RefreshCw size={14} />
          </button>
        </div>
      </div>
      <div className="asset-grid">
        {assets.map((item) => (
          <button
            className={selected?.id === item.id ? "active" : ""}
            key={item.id}
            onClick={() => onOpen(item)}
          >
            {item.kind === "image" ? (
              <img src={`/api/assets/${item.id}/raw`} alt={item.title} />
            ) : (
              <span className="asset-kind">
                {item.kind === "video" ? (
                  <>
                    <Images size={20} />
                    视频
                  </>
                ) : (
                  <>
                    <File size={20} />
                    音频
                  </>
                )}
              </span>
            )}
            <span>
              <b>{item.title}</b>
              <small>{formatBytes(item.size)}</small>
            </span>
            <i onClick={(event) => remove(event, item)} title="删除资源">
              <Trash2 size={13} />
            </i>
          </button>
        ))}
        {!assets.length && (
          <div className="asset-empty">
            <Library size={24} />
            <span>资源库为空</span>
            <small>导入素材，或从会话生成结果中收藏</small>
          </div>
        )}
      </div>
    </div>
  );
}

function AssetWorkspace({ asset, onToggle }) {
  if (!asset)
    return (
      <div className="file-empty">
        <Library size={38} />
        <b>从左侧资源库选择素材</b>
        <span>图片、视频和音频会在这里预览。</span>
      </div>
    );
  const src = `/api/assets/${asset.id}/raw`;
  return (
    <div className="file-workspace">
      <header className="file-topbar">
        <div className="file-title">
          <button className="mobile-menu" onClick={onToggle}>
            <Menu size={18} />
          </button>
          <Library size={16} />
          <span>
            <b>{asset.title}</b>
            <small>
              {asset.kind} · {asset.mime}
            </small>
          </span>
        </div>
        <div className="file-actions">
          <span>{formatBytes(asset.size)}</span>
        </div>
      </header>
      <div className="file-surface">
        <div className="asset-stage">
          {asset.kind === "image" ? (
            <img src={src} alt={asset.title} />
          ) : asset.kind === "video" ? (
            <video src={src} controls />
          ) : (
            <audio src={src} controls />
          )}
        </div>
      </div>
    </div>
  );
}

function FileExplorer({
  workspace,
  selectedFile,
  revision,
  onOpen,
  onOpenTerminal,
  onMutated,
  onMoveToFolder,
  onGitInfo,
  onGitRemote,
  onGitAction,
}) {
  const remoteWorkspace = workspace?.kind === 'ssh';
  const [tree, setTree] = useState({}),
    [expanded, setExpanded] = useState(new Set([""])),
    [busy, setBusy] = useState(false),
    [menu, setMenu] = useState(null),
    [editing, setEditing] = useState(null),
    [selectedPath, setSelectedPath] = useState(""),
    [clipboard, setClipboard] = useState(null),
    [error, setError] = useState(""),
    [gitOpen, setGitOpen] = useState(false),
    [gitInfo, setGitInfo] = useState(null),
    [gitDrafts, setGitDrafts] = useState({}),
    [gitDiff, setGitDiff] = useState(null),
    [gitMessage, setGitMessage] = useState(""),
    [gitBranchDraft, setGitBranchDraft] = useState(""),
    [gitBusy, setGitBusy] = useState(false),
    treeRef = useRef(null);
  const rootItem = {
    name: workspace?.name || "工作目录",
    path: "",
    type: "directory",
    root: true,
  };
  async function fetchDirectory(relativePath = "") {
    const d = await get(`/api/files?path=${encodeURIComponent(relativePath)}`);
    return d.entries || [];
  }
  async function refresh(paths = expanded) {
    if (!workspace) return;
    setBusy(true);
    setError("");
    try {
      const targets = [...new Set(["", ...paths])],
        results = await Promise.allSettled(
          targets.map(async (path) => [path, await fetchDirectory(path)]),
        ),
        next = {};
      for (const result of results)
        if (result.status === "fulfilled")
          next[result.value[0]] = result.value[1];
      setTree(next);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    setTree({});
    setExpanded(new Set([""]));
    setEditing(null);
    setMenu(null);
    setSelectedPath("");
    setGitOpen(false);
    setGitInfo(null);
    setGitDrafts({});
    setGitDiff(null);
    setGitMessage("");
    setGitBranchDraft("");
    if (workspace) refresh(new Set([""]));
  }, [workspace?.id]);
  useEffect(() => {
    if (workspace) refresh();
  }, [revision]);
  async function loadGit() {
    if (!workspace) return;
    setGitBusy(true);
    setError("");
    try {
      const value = await onGitInfo(workspace);
      setGitInfo(value);
      setGitDrafts(current => ({
        ...current,
        ...(value.remotes || []).reduce((drafts, remote) => ({ ...drafts, [remote.name]: remote.url }), {}),
      }));
    } catch (failure) { setError(failure.message); }
    finally { setGitBusy(false); }
  }
  async function saveGitRemote(action, name, url) {
    setGitBusy(true);
    setError("");
    try {
      const value = await onGitRemote(workspace, { action, name, url });
      setGitInfo(value);
      setGitDrafts(current => ({ ...current, ...(value.remotes || []).reduce((drafts, remote) => ({ ...drafts, [remote.name]: remote.url }), {}) }));
      return true;
    } catch (failure) { setError(failure.message); return false; }
    finally { setGitBusy(false); }
  }
  async function runGitAction(operation) {
    setGitBusy(true);
    setError("");
    try {
      const value = await onGitAction(workspace, operation);
      if (value?.diff !== undefined) setGitDiff(value);
      else { setGitInfo(value); setGitDiff(null); }
      return value;
    } catch (failure) { setError(failure.message); return null; }
    finally { setGitBusy(false); }
  }
  async function runGitConfirmed(operation, prompt) {
    const location = remoteWorkspace ? `SSH 主机 ${workspace.name}，使用服务器 Git 凭据` : "本机工作区，使用本机 Git 凭据";
    if (!window.confirm(`${prompt}\n\n执行位置：${location}`)) return;
    return runGitAction(operation);
  }
  useEffect(() => {
    const close = () => setMenu(null);
    window.addEventListener("pointerdown", close);
    return () => window.removeEventListener("pointerdown", close);
  }, []);
  async function toggle(item) {
    setSelectedPath(item.path);
    if (item.type === "file") return onOpen(item);
    const next = new Set(expanded);
    if (next.has(item.path)) next.delete(item.path);
    else {
      next.add(item.path);
      if (!tree[item.path]) {
        try {
          const entries = await fetchDirectory(item.path);
          setTree((value) => ({ ...value, [item.path]: entries }));
        } catch (e) {
          setError(e.message);
          return;
        }
      }
    }
    setExpanded(next);
  }
  function remapExpanded(item, nextPath, remove = false) {
    const next = new Set([""]);
    for (const path of expanded) {
      if (!path) continue;
      if (path === item.path || path.startsWith(`${item.path}/`)) {
        if (!remove) next.add(`${nextPath}${path.slice(item.path.length)}`);
      } else next.add(path);
    }
    return next;
  }
  async function mutate(action, item, extra = {}) {
    if (remoteWorkspace && !['create', 'rename', 'move', 'delete'].includes(action)) { setError('远程工作区暂不支持此文件操作'); return null; }
    setBusy(true);
    setError("");
    try {
      const result = await post(`/api/file/${action}`, {
        path: item?.path,
        ...extra,
      });
      setMenu(null);
      setEditing(null);
      let nextExpanded = expanded;
      if (action === "create") {
        if (extra.type === "directory")
          nextExpanded = new Set([...expanded, extra.parent || ""]);
        else onOpen(result.item);
        setSelectedPath(result.item.path);
      }
      if (action === "delete") {
        nextExpanded = remapExpanded(item, "", true);
        if (
          selectedFile &&
          (selectedFile.path === item.path ||
            selectedFile.path.startsWith(`${item.path}/`))
        )
          onOpen(null);
        if (
          selectedPath === item.path ||
          selectedPath.startsWith(`${item.path}/`)
        )
          setSelectedPath("");
      }
      if (["rename", "move"].includes(action)) {
        nextExpanded = remapExpanded(item, result.item.path);
        setSelectedPath(result.item.path);
        if (
          selectedFile &&
          (selectedFile.path === item.path ||
            selectedFile.path.startsWith(`${item.path}/`))
        ) {
          const suffix = selectedFile.path.slice(item.path.length);
          onOpen({
            ...selectedFile,
            path: `${result.item.path}${suffix}`,
            name:
              selectedFile.path === item.path
                ? result.item.name || selectedFile.name
                : selectedFile.name,
          });
        }
      }
      if (action === "copy") setSelectedPath(result.item.path);
      setExpanded(nextExpanded);
      await refresh(nextExpanded);
      onMutated();
      return result.item;
    } catch (e) {
      setError(e.message);
      return null;
    } finally {
      setBusy(false);
    }
  }
  function startCreate(type, source = rootItem) {
    const parent =
      source.type === "directory" ? source.path : parentPath(source.path);
    setExpanded((value) => new Set([...value, parent]));
    setEditing({ kind: "create", type, parent, value: "" });
    setMenu(null);
  }
  function startRename(item) {
    if (item.root) return;
    setSelectedPath(item.path);
    setEditing({
      kind: "rename",
      item,
      parent: parentPath(item.path),
      value: item.name,
    });
    setMenu(null);
  }
  async function commitEdit() {
    if (!editing) return;
    const name = editing.value.trim();
    if (!name) return setEditing(null);
    if (editing.kind === "create")
      await mutate("create", null, {
        parent: editing.parent,
        name,
        type: editing.type,
      });
    else if (name !== editing.item.name)
      await mutate("rename", editing.item, { name });
    else setEditing(null);
  }
  async function remove(item) {
    setMenu(null);
    if (
      !item.root &&
      (await confirmAction(
        `确定删除“${item.name}”${item.type === "directory" ? "及其中所有内容" : ""}吗？此操作不可撤销。`,
      ))
    )
      await mutate("delete", item);
  }
  async function reveal(item) {
    setMenu(null);
    try {
      if (window.desktop?.showItemInFolder) {
        const fullPath = `${workspace.path}${workspace.path.endsWith("\\") ? "" : "\\"}${item.path.replaceAll("/", "\\")}`;
        await window.desktop.showItemInFolder(fullPath);
      } else await post("/api/file/reveal", { path: item.path });
    } catch (e) {
      setError(e.message);
    }
  }
  async function openExternal(item) {
    setMenu(null);
    try {
      if (window.desktop?.openWorkspaceFile)
        await window.desktop.openWorkspaceFile(item.path);
      else await post("/api/file/open", { path: item.path });
    } catch (e) {
      setError(e.message);
    }
  }
  function setClip(action, item) {
    if (remoteWorkspace) return;
    if (!item.root) setClipboard({ action, item });
    setMenu(null);
  }
  async function paste(target = rootItem) {
    if (!clipboard) return;
    const directory =
      target.type === "directory" ? target.path : parentPath(target.path);
    const result = await mutate(
      clipboard.action === "cut" ? "move" : "copy",
      clipboard.item,
      { target: directory },
    );
    if (result && clipboard.action === "cut") setClipboard(null);
  }
  async function drop(event, target = rootItem) {
    event.preventDefault();
    event.stopPropagation();
    const raw = event.dataTransfer.getData("application/x-mli-workspace-item");
    if (!raw) return;
    try {
      const item = JSON.parse(raw);
      const directory =
        target.type === "directory" ? target.path : parentPath(target.path);
      if (item.path !== target.path && parentPath(item.path) !== directory)
        await mutate("move", item, { target: directory });
    } catch (e) {
      setError(e.message);
    }
  }
  function showMenu(item, clientX, clientY) {
    setSelectedPath(item.path);
    setMenu({
      item,
      x: Math.max(8, Math.min(clientX, window.innerWidth - 218)),
      y: Math.max(8, Math.min(clientY, window.innerHeight - 330)),
    });
  }
  function openMenu(event, item) {
    event.preventDefault();
    event.stopPropagation();
    showMenu(item, event.clientX, event.clientY);
  }
  function key(event, item) {
    if (editing) return;
    if (event.key === "F2") {
      event.preventDefault();
      startRename(item);
    } else if (event.key === "Delete" && !item.root) {
      event.preventDefault();
      remove(item);
    } else if (event.key === "Enter") {
      event.preventDefault();
      toggle(item);
    } else if (
      event.key === "ArrowRight" &&
      item.type === "directory" &&
      !expanded.has(item.path)
    ) {
      event.preventDefault();
      toggle(item);
    } else if (
      event.key === "ArrowLeft" &&
      item.type === "directory" &&
      expanded.has(item.path)
    ) {
      event.preventDefault();
      toggle(item);
    } else if (
      (event.ctrlKey || event.metaKey) &&
      event.key.toLowerCase() === "c"
    ) {
      event.preventDefault();
      setClip("copy", item);
    } else if (
      (event.ctrlKey || event.metaKey) &&
      event.key.toLowerCase() === "x"
    ) {
      event.preventDefault();
      setClip("cut", item);
    } else if (
      (event.ctrlKey || event.metaKey) &&
      event.key.toLowerCase() === "v"
    ) {
      event.preventDefault();
      paste(item);
    }
  }
  function inlineEditor(parent, depth) {
    if (!editing || editing.parent !== parent || editing.kind !== "create")
      return null;
    const draft = {
      name:
        editing.value || (editing.type === "directory" ? "新文件夹" : "新文件"),
      type: editing.type,
    };
    return (
      <InlineFileName
        item={draft}
        depth={depth}
        value={editing.value}
        onChange={(value) => setEditing((state) => ({ ...state, value }))}
        onCommit={commitEdit}
        onCancel={() => setEditing(null)}
      />
    );
  }
  function rows(parent = "", depth = 0) {
    return (
      <>
        {inlineEditor(parent, depth)}
        {(tree[parent] || []).map((item) => (
          <React.Fragment key={item.path}>
            {editing?.kind === "rename" && editing.item.path === item.path ? (
              <InlineFileName
                item={item}
                depth={depth}
                value={editing.value}
                onChange={(value) =>
                  setEditing((state) => ({ ...state, value }))
                }
                onCommit={commitEdit}
                onCancel={() => setEditing(null)}
              />
            ) : (
              <div
                className={`file-tree-row ${selectedPath === item.path || selectedFile?.path === item.path ? "active" : ""} ${clipboard?.action === "cut" && clipboard.item.path === item.path ? "cut" : ""}`}
                style={{ paddingLeft: 7 + depth * 14 }}
                draggable={!busy && !remoteWorkspace}
                onDragStart={(event) => {
                  event.dataTransfer.effectAllowed = "move";
                  event.dataTransfer.setData(
                    "application/x-mli-workspace-item",
                    JSON.stringify(item),
                  );
                }}
                onDragOver={(event) => {
                  if (item.type === "directory") {
                    event.preventDefault();
                    event.currentTarget.classList.add("drop-target");
                  }
                }}
                onDragLeave={(event) =>
                  event.currentTarget.classList.remove("drop-target")
                }
                onDrop={(event) => {
                  event.currentTarget.classList.remove("drop-target");
                  drop(event, item);
                }}
                onContextMenu={(event) => openMenu(event, item)}
                onKeyDown={(event) => key(event, item)}
              >
                <button
                  className="tree-open"
                  onClick={() => toggle(item)}
                  title={item.path}
                >
                  {item.type === "directory" ? (
                    <>
                      <ChevronRight
                        className={expanded.has(item.path) ? "open" : ""}
                        size={13}
                      />
                      <Folder size={15} />
                    </>
                  ) : (
                    <>
                      <span className="tree-spacer" />
                      <FileIcon name={item.name} />
                    </>
                  )}
                  <span>{item.name}</span>
                </button>
                <button
                  className="tree-menu"
                  title="更多操作"
                  onClick={(event) => {
                    event.preventDefault();
                    event.stopPropagation();
                    const rect = event.currentTarget.getBoundingClientRect();
                    showMenu(item, rect.right, rect.bottom);
                  }}
                >
                  <MoreHorizontal size={14} />
                </button>
              </div>
            )}
            {item.type === "directory" &&
              expanded.has(item.path) &&
              rows(item.path, depth + 1)}
          </React.Fragment>
        ))}
      </>
    );
  }
  return (
    <div className="file-explorer">
      <div className="file-explorer-head">
        <button
          className="explorer-root"
          title={workspace?.path}
          onClick={() => setSelectedPath("")}
          onContextMenu={(event) => openMenu(event, rootItem)}
        >
          {workspace?.name || "未选择项目"}
        </button>
        <div>
          <button
            disabled={busy || !workspace}
            title="管理 Git 远端"
            aria-label="管理 Git 远端"
            aria-expanded={gitOpen}
            onClick={async () => {
              const next = !gitOpen;
              setGitOpen(next);
              if (next) await loadGit();
            }}
          >
            <GitBranch size={15} />
          </button>
          <button
            disabled={busy || !workspace}
            title="打开终端"
            onClick={onOpenTerminal}
          >
            <SquareTerminal size={15} />
          </button>
          <button
            disabled={busy || !workspace}
            title="新建文件"
            onClick={() => startCreate("file")}
          >
            <FilePlus2 size={15} />
          </button>
          <button
            disabled={busy || !workspace}
            title="新建文件夹"
            onClick={() => startCreate("directory")}
          >
            <FolderPlus size={15} />
          </button>
          <button
            disabled={busy || !workspace}
            title="刷新资源管理器"
            onClick={() => refresh()}
          >
            <RefreshCw className={busy ? "spin" : ""} size={15} />
          </button>
          <button
            disabled={busy || expanded.size <= 1}
            title="折叠文件夹"
            onClick={() => setExpanded(new Set([""]))}
          >
            <ChevronsUp size={15} />
          </button>
        </div>
      </div>
      {gitOpen && <section className="workspace-git-panel" aria-label="Git 工作区">
        <header><b>{gitInfo?.branch ? `分支 ${gitInfo.branch}` : 'Git 工作区'}</b><button title="刷新 Git 状态" aria-label="刷新 Git 状态" disabled={gitBusy} onClick={loadGit}><RefreshCw className={gitBusy ? 'spin' : ''} size={13}/></button></header>
        {gitInfo && <>
          <div className="workspace-git-toolbar">
            <label>分支<select aria-label="Git 当前分支" value={gitInfo.branch || ''} disabled={gitBusy || !gitInfo.branch} onChange={event => runGitConfirmed({ action: 'branch-switch', name: event.target.value }, `切换到分支 ${event.target.value}？`)}>
              {(gitInfo.branches || []).map(branch => <option key={branch} value={branch}>{branch}</option>)}
            </select></label>
            <div className="workspace-git-branch-create"><input aria-label="新 Git 分支名称" placeholder="新分支" value={gitBranchDraft} onChange={event => setGitBranchDraft(event.target.value)}/><button title="创建并切换分支" aria-label="创建并切换分支" disabled={gitBusy || !gitBranchDraft.trim()} onClick={async () => { if (await runGitConfirmed({ action: 'branch-create', name: gitBranchDraft }, `创建并切换到分支 ${gitBranchDraft}？`)) setGitBranchDraft(''); }}><Plus size={13}/></button></div>
          </div>
          <div className="workspace-git-changes" aria-label="Git 文件变更">
            {(gitInfo.changes || []).length ? gitInfo.changes.map(change => {
              const staged = change.indexStatus !== ' ' && change.indexStatus !== '?';
              return <div className="workspace-git-change" key={change.path}>
                <button className="workspace-git-path" title={change.path} onClick={() => runGitAction({ action: 'diff', path: change.path, staged })}>{change.path}</button>
                <small>{change.untracked ? '未跟踪' : `${change.indexStatus}${change.worktreeStatus}`}</small>
                <button title={staged ? '取消暂存' : '暂存文件'} aria-label={`${staged ? '取消暂存' : '暂存'} ${change.path}`} disabled={gitBusy || change.conflicted} onClick={() => runGitAction({ action: staged ? 'unstage' : 'stage', paths: [change.path] })}><Check size={12}/></button>
              </div>;
            }) : <small>工作区干净</small>}
          </div>
          {gitDiff && <div className="workspace-git-diff"><div><b>差异{gitDiff.truncated ? ' · 已截断' : ''}</b><button title="关闭差异" aria-label="关闭差异" onClick={() => setGitDiff(null)}><X size={12}/></button></div><pre>{gitDiff.diff || '没有可显示的文本差异'}</pre></div>}
          <div className="workspace-git-commit"><textarea aria-label="提交说明" placeholder="提交说明（只提交暂存区）" maxLength={5000} value={gitMessage} onChange={event => setGitMessage(event.target.value)}/><button disabled={gitBusy || !gitMessage.trim() || !gitInfo.hasStagedChanges || gitInfo.protectedStaged} onClick={async () => { if (await runGitAction({ action: 'commit', message: gitMessage })) setGitMessage(''); }}><GitCommit size={13}/>提交暂存项</button></div>
          {gitInfo.protectedStaged && <small className="workspace-git-warning">暂存区包含凭据或受保护文件，无法提交。</small>}
          <div className="workspace-git-sync"><button disabled={gitBusy || !gitInfo.remotes.some(remote => remote.name === 'origin')} onClick={() => runGitAction({ action: 'fetch', remote: 'origin' })}><Download size={12}/>Fetch</button><button disabled={gitBusy || !gitInfo.branch || !gitInfo.remotes.some(remote => remote.name === 'origin')} onClick={() => runGitConfirmed({ action: 'pull', remote: 'origin', branch: gitInfo.branch }, `从 origin 拉取分支 ${gitInfo.branch}？只允许 fast-forward。`)}><ArrowDownToLine size={12}/>Pull</button><button disabled={gitBusy || !gitInfo.branch || !gitInfo.remotes.some(remote => remote.name === 'origin')} onClick={() => runGitConfirmed({ action: 'push', remote: 'origin', branch: gitInfo.branch }, `推送 ${gitInfo.branch} 到 origin？`)}><Upload size={12}/>Push</button></div>
          <pre>{gitInfo.status || '工作区干净'}</pre>
          {gitInfo.remotes.map(remote => <div className="workspace-git-remote" key={remote.name}>
            <label>{remote.name}<input aria-label={`${remote.name} Git remote 地址`} value={gitDrafts[remote.name] ?? remote.url} onChange={event => setGitDrafts(current => ({ ...current, [remote.name]: event.target.value }))}/></label>
            <button title={`保存 ${remote.name}`} aria-label={`保存 ${remote.name} Git remote`} disabled={gitBusy} onClick={() => saveGitRemote('set-url', remote.name, gitDrafts[remote.name] ?? remote.url)}><Save size={13}/></button>
            <button title={`删除 ${remote.name}`} aria-label={`删除 ${remote.name}`} disabled={gitBusy} onClick={() => saveGitRemote('remove', remote.name)}><Trash2 size={13}/></button>
          </div>)}
          <div className="workspace-git-remote is-new">
            <input aria-label="新 Git remote 名称" placeholder="origin" value={gitDrafts.__newName || ''} onChange={event => setGitDrafts(current => ({ ...current, __newName: event.target.value }))}/>
            <input aria-label="GitHub、GitLab、Gitee 或自托管 Git 地址" placeholder="git@your-git.example:group/project.git" value={gitDrafts.__newUrl || ''} onChange={event => setGitDrafts(current => ({ ...current, __newUrl: event.target.value }))}/>
            <button title="添加 Git remote" aria-label="添加 Git remote" disabled={gitBusy} onClick={async () => {
              const name = gitDrafts.__newName || 'origin';
              if (await saveGitRemote('add', name, gitDrafts.__newUrl || '')) {
                setGitDrafts(current => ({ ...current, __newName: '', __newUrl: '' }));
              }
            }}><Plus size={14}/></button>
          </div>
          <small>兼容 GitHub、GitLab、Gitee 和自托管 Git；凭据由执行 Git 的本机或 SSH 主机管理。pull 仅快进；Git 操作可能产生远端副作用。</small>
        </>}
      </section>}
      {error && (
        <div className="explorer-error">
          <span>{error}</span>
          <button title="关闭" onClick={() => setError("")}>
            <X size={13} />
          </button>
        </div>
      )}
      <div
        ref={treeRef}
        className="file-tree"
        tabIndex={0}
        onContextMenu={(event) => {
          if (event.target === event.currentTarget) openMenu(event, rootItem);
        }}
        onDragOver={(event) => event.preventDefault()}
        onDrop={(event) => drop(event, rootItem)}
      >
        {workspace ? (
          rows()
        ) : (
          <div className="session-empty">先添加工作目录</div>
        )}
      </div>
      {clipboard && !remoteWorkspace && (
        <div className="explorer-clipboard">
          <span>
            {clipboard.action === "cut" ? "已剪切" : "已复制"}：
            {clipboard.item.name}
          </span>
          <button title="取消" onClick={() => setClipboard(null)}>
            <X size={12} />
          </button>
        </div>
      )}
      {menu && (
        <FileMenu
          menu={menu}
          clipboard={remoteWorkspace ? null : clipboard}
          remoteWorkspace={remoteWorkspace}
          onCreate={startCreate}
          onRename={() => startRename(menu.item)}
          onOpen={() => openExternal(menu.item)}
          onCut={() => setClip("cut", menu.item)}
          onCopy={() => setClip("copy", menu.item)}
          onPaste={() => paste(menu.item)}
          onReveal={() => reveal(menu.item)}
          onMove={async () => { const target = await onMoveToFolder?.(menu.item); if (target != null) await mutate('move', menu.item, { target }); }}
          onDelete={() => remove(menu.item)}
        />
      )}
    </div>
  );
}

function InlineFileName({ item, depth, value, onChange, onCommit, onCancel }) {
  const input = useRef(null),
    finished = useRef(false);
  useEffect(() => {
    input.current?.focus();
    input.current?.select();
  }, []);
  function finish(commit) {
    if (finished.current) return;
    finished.current = true;
    if (commit) onCommit();
    else onCancel();
  }
  return (
    <div
      className="file-tree-row inline-edit"
      style={{ paddingLeft: 7 + depth * 14 }}
    >
      <span className="tree-spacer" />
      {item.type === "directory" ? (
        <Folder size={15} />
      ) : (
        <FileIcon name={value} />
      )}
      <input
        ref={input}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onBlur={() => finish(true)}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            finish(true);
          }
          if (event.key === "Escape") {
            event.preventDefault();
            finish(false);
          }
        }}
      />
    </div>
  );
}

function FileMenu({
  menu,
  clipboard,
  remoteWorkspace = false,
  onCreate,
  onRename,
  onOpen,
  onCut,
  onCopy,
  onPaste,
  onReveal,
  onMove,
  onDelete,
}) {
  const item = menu.item;
  return createPortal(
    <div
      className="file-menu"
      style={{ left: menu.x, top: menu.y }}
      role="menu"
      aria-label={`${item.name} 的更多操作`}
      onPointerDown={(event) => event.stopPropagation()}
    >
      {item.type === "directory" && (
        <>
          <button onClick={() => onCreate("file", item)}>
            <FilePlus2 size={14} />
            新建文件
          </button>
          <button onClick={() => onCreate("directory", item)}>
            <FolderPlus size={14} />
            新建文件夹
          </button>
          <div className="menu-separator" />
        </>
      )}
      {!remoteWorkspace && item.type === "file" && (
        <button onClick={onOpen}>
          <ExternalLink size={14} />
          使用系统应用打开
        </button>
      )}
      {!remoteWorkspace && !item.root && (
        <>
          <button onClick={onCut}>
            <Scissors size={14} />
            剪切<kbd>Ctrl+X</kbd>
          </button>
          <button onClick={onCopy}>
            <Copy size={14} />
            复制<kbd>Ctrl+C</kbd>
          </button>
        </>
      )}
      {item.type === "directory" && clipboard && (
        <button onClick={onPaste}>
          <ClipboardPaste size={14} />
          粘贴<kbd>Ctrl+V</kbd>
        </button>
      )}
      <div className="menu-separator" />
      {!item.root && (
        <button onClick={onRename}>
          <FileText size={14} />
          重命名<kbd>F2</kbd>
        </button>
      )}
      {remoteWorkspace && !item.root && onMove && <button onClick={onMove}><FolderOpen size={14}/>移动到文件夹</button>}
      {!remoteWorkspace && <button onClick={onReveal}><FolderOpen size={14}/>在资源管理器中显示</button>}
      {!item.root && (
        <>
          <div className="menu-separator" />
          <button className="danger" onClick={onDelete}>
            <Trash2 size={14} />
            删除<kbd>Delete</kbd>
          </button>
        </>
      )}
    </div>,
    document.body,
  );
}

function FileIcon({ name }) { return <FileThemeIcon name={name}/>;
}

function PreviewWorkspace({
  active = true,
  onCollaborate,
  annotationSession,
  onDirtyChange,
  file,
  media,
  workspace,
  onClose,
  onSaved,
  onError,
}) {
  const annotationScope = useRef(annotationSession);
  if (media) {
    const source = media.dataUrl || media.url;
    const content =
      media.type === "video" ? (
        <video src={source} controls />
      ) : media.type === "audio" ? (
        <audio src={source} controls />
      ) : (
        <img src={source} alt={media.name || "屏幕截图"} />
      );
    return (
      <div className="file-workspace preview-workspace">
        <header className="file-topbar">
          <div className="file-title">
            <Eye size={16} />
            <span>
              <b>{media.name || "屏幕截图"}</b>
              <small>Agent 测试结果 · 内置预览</small>
            </span>
          </div>
          <div className="file-actions">
            <button title="关闭预览" aria-label="关闭预览" onClick={onClose}>
              <X size={16} />
            </button>
          </div>
        </header>
        <div className="file-surface">
          <div className="media-preview">{content}</div>
        </div>
      </div>
    );
  }
  return (
    <FileWorkspace
      onCollaborate={onCollaborate}
      annotationSession={annotationScope.current}
      active={active}
      onDirtyChange={onDirtyChange}
      file={file}
      workspace={workspace}
      previewMode
      onClose={onClose}
      onSaved={onSaved}
      onError={onError}
    />
  );
}

function FileWorkspace({
  active = true,
  onCollaborate,
  annotationSession,
  onDirtyChange,
  file,
  workspace,
  onToggle,
  onSaved,
  onError,
  onClose,
  previewMode = false,
}) {
  const [annotationToolbarTarget, setAnnotationToolbarTarget] = useState(null);
  const [officeEditing, setOfficeEditing] = useState(false);
  const [typesettingPreview, setTypesettingPreview] = useState(previewMode);
  const [typesettingRevision, setTypesettingRevision] = useState(0);
  const fileLoadGeneration = useRef(0);
  const [data, setData] = useState(null),
    [content, setContent] = useState(""),
    [saved, setSaved] = useState(""),
    [loading, setLoading] = useState(false),
    [htmlPreview, setHtmlPreview] = useState(
      /\.html?$/i.test(file?.name || ""),
    ),
    [markdownPreview, setMarkdownPreview] = useState(false),
    [htmlRevision, setHtmlRevision] = useState(0);
  async function load(encoding) {
    if (!file?.path) return;
    const generation = ++fileLoadGeneration.current;
    setLoading(true);
    setData(null);
    try {
      const d = await get(`/api/file?path=${encodeURIComponent(file.path)}${encoding ? `&encoding=${encoding}` : ''}`);
      if (generation !== fileLoadGeneration.current) return;
      setData(d);
      setContent(d.content || "");
      setSaved(d.content || "");
    } catch (e) {
      if (generation === fileLoadGeneration.current) onError(e);
    } finally {
      if (generation === fileLoadGeneration.current) setLoading(false);
    }
  }
  useEffect(() => {
    setOfficeEditing(false);
    setTypesettingPreview(previewMode);
    setTypesettingRevision(0);
    setHtmlPreview(workspace?.kind !== 'ssh' && /\.html?$/i.test(file?.name || ""));
    setMarkdownPreview(false);
    setHtmlRevision(0);
    load();
    return () => { fileLoadGeneration.current++; };
  }, [file?.path, workspace?.id, workspace?.path, previewMode]);
  const dirty = data?.kind === "text" && content !== saved;
  const dirtyCallback = useRef(onDirtyChange);
  dirtyCallback.current = onDirtyChange;
  useEffect(() => { dirtyCallback.current?.(dirty); }, [dirty]);
  async function save() {
    if (!dirty) return;
    try {
      const d = await post("/api/file/write", { path: file.path, content, encoding:data?.encoding, bom:data?.bom });
      setData(d.file);
      setSaved(content);
      onSaved();
    } catch (e) {
      onError(e);
    }
  }
  useEffect(() => {
    const key = (e) => {
      if (active && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        save();
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [active, dirty, content, file?.path]);
  if (!file)
    return (
      <div className="file-empty">
        <FolderOpen size={36} />
        <b>从右侧文件目录选择文件</b>
        <span>代码、文本、图片和 PDF 会在这里打开。</span>
      </div>
    );
  const rawUrl = `/api/file/raw?path=${encodeURIComponent(file.path)}`;
  const browserUrl = `/api/file/raw/${file.path.split("/").map(encodeURIComponent).join("/")}${htmlRevision ? `?v=${htmlRevision}` : ""}`;
  const remoteWorkspace = workspace?.kind === 'ssh';
  const typesetting = /\.(tex|latex|typ)$/i.test(file.name);
  const renderTypesetting = typesetting && typesettingPreview && !remoteWorkspace && data?.kind === 'text';
  const annotatable = data && (renderTypesetting || (htmlPreview || markdownPreview || ['image', 'pdf', 'office-text', 'office-binary', 'spreadsheet'].includes(data.kind)));
  const renderHtml = !remoteWorkspace && htmlPreview;
  const previewContent = renderTypesetting ? <TypesettingPreview key={`${workspace?.path}:${file.path}`} path={file.path} content={content} revision={typesettingRevision}/> : <FilePreview data={data} content={content} setContent={setContent} rawUrl={renderHtml ? browserUrl : rawUrl} renderHtml={renderHtml} renderMarkdown={markdownPreview} />;
  return (
    <div className={`file-workspace ${previewMode ? "preview-workspace" : ""}`}>
      <header className="file-topbar">
        <div className="file-title">
          {onToggle && (
            <button className="mobile-menu" onClick={onToggle}>
              <Menu size={18} />
            </button>
          )}
          <FileIcon name={file.name} />
          <span>
            <b>
              {file.name}
              {dirty ? " •" : ""}
            </b>
            <small>{file.path}</small>
          </span>
        </div>
        <div className="file-actions">
          {workspace?.kind==='ssh' && data?.kind==='text' && <select aria-label="远程项目文件编码" value={data.encoding||'utf-8'} onChange={e=>{if(dirty){onError(new Error('请先保存修改，再以其他编码重新打开'));return;}load(e.target.value);}}>{['utf-8','gbk','gb18030'].map(value=><option key={value} value={value}>{value.toUpperCase()}</option>)}</select>}
          {!remoteWorkspace && window.desktop?.genOfficeOpen && /\.(docx|xlsx|pptx|pdf)$/i.test(file.name) && !officeEditing && <button className="genoffice-edit-button" aria-label="编辑文档" onClick={() => setOfficeEditing(true)}><Pencil size={14} />编辑<span role="tooltip">在本地编辑文档</span></button>}
          {annotatable && !loading && !officeEditing && <div className="annotation-toolbar-slot" ref={setAnnotationToolbarTarget} />}
          <span>
            {data
              ? `${formatBytes(data.size)} · ${languageName(file.name)}`
              : ""}
          </span>
          {!remoteWorkspace && /\.html?$/i.test(file.name) && (
            <>
              <button
                title={htmlPreview ? "查看源码" : "打开预览"}
                aria-label={htmlPreview ? "查看源码" : "打开预览"}
                onClick={() => setHtmlPreview((value) => !value)}
              >
                {htmlPreview ? <Code2 size={15} /> : <Eye size={15} />}
              </button>
              {htmlPreview && (
                <button
                  title="刷新预览"
                  aria-label="刷新预览"
                  onClick={() => setHtmlRevision((value) => value + 1)}
                >
                  <RefreshCw size={14} />
                </button>
              )}
            </>
          )}
          {typesetting && data?.kind === 'text' && !remoteWorkspace && <>
            <button title={renderTypesetting ? '查看源码' : '编译预览'} aria-label={renderTypesetting ? '查看源码' : '编译预览'} onClick={() => setTypesettingPreview(value => !value)}>{renderTypesetting ? <Code2 size={15}/> : <Eye size={15}/>}</button>
            {renderTypesetting && <button title="重新编译" aria-label="重新编译" onClick={() => setTypesettingRevision(value => value + 1)}><RefreshCw size={14}/></button>}
          </>}
          {typesetting && remoteWorkspace && <span title="请在本地工作区编译预览">源码编辑</span>}
          {previewMode && /\.mdx?$/i.test(file.name) && (
            <button
              title={markdownPreview ? "查看源码" : "打开预览"}
              aria-label={markdownPreview ? "查看源码" : "打开预览"}
              onClick={() => setMarkdownPreview((value) => !value)}
            >
              {markdownPreview ? <Code2 size={15} /> : <Eye size={15} />}
            </button>
          )}
          {data?.kind === "text" && !htmlPreview && !markdownPreview && (
            <button className="file-save" onClick={save} disabled={!dirty}>
              <Save size={14} />
              保存
            </button>
          )}
          {!remoteWorkspace && window.desktop?.openWorkspaceFile && (
            <button
              title="使用系统默认应用打开"
              onClick={() => window.desktop.openWorkspaceFile(file.path)}
            >
              <ExternalLink size={15} />
            </button>
          )}
          {!remoteWorkspace && window.desktop?.showItemInFolder && (
            <button
              title="在资源管理器中显示"
              onClick={() =>
                window.desktop.showItemInFolder(
                  `${workspace.path}\\${file.path.replaceAll("/", "\\")}`,
                )
              }
            >
              <FolderOpen size={15} />
            </button>
          )}
          {onClose && (
            <button title="关闭预览" aria-label="关闭预览" onClick={async () => { try { if (!remoteWorkspace && officeEditing && !await window.desktop.genOfficeClose(`${workspace.path}/${file.path}`)) return; onClose(); } catch (error) { onError(error); } }}>
              <X size={16} />
            </button>
          )}
        </div>
      </header>
      <div className="file-surface">
        {officeEditing ? <React.Suspense fallback={<div className="file-empty">正在加载编辑器…</div>}><GenOfficeEditor key={`${workspace?.path}:${file.path}`} file={file} workspace={workspace} active={active} onCollaborate={onCollaborate} onPreview={() => { setOfficeEditing(false); load(); onSaved?.(); }} onError={onError} /></React.Suspense> : loading ? (
          <div className="file-empty">
            <LoaderCircle className="spin" size={24} />
            正在打开文件…
          </div>
        ) : (
          annotatable ? <PreviewAnnotations key={`${workspace?.path}:${file.path}:${annotationSession}`} storageKey={`mli:annotations:${workspace?.path}:${file.path}:${annotationSession}`} path={file.path} toolbarTarget={annotationToolbarTarget} onSend={dirty ? undefined : onCollaborate}>{previewContent}</PreviewAnnotations> : previewContent
        )}
      </div>
    </div>
  );
}

function FilePreview({
  data,
  content,
  setContent,
  rawUrl,
  renderHtml = false,
  renderMarkdown = false,
}) {
  if (!data) return null;
  if (renderHtml && /\.html?$/i.test(data.name || ""))
    return (
      <AnnotatedHtml src={rawUrl} name={data.name} />
    );
  if (renderMarkdown && /\.mdx?$/i.test(data.name || ""))
    return <div className="markdown-file-preview"><AnnotationSurface id="markdown" label="Markdown 文档" context={content}><Markdown text={content} /></AnnotationSurface></div>;
  if (data.kind === "text")
    return (
      <RemoteTextEditor name={data.name} value={content} onChange={setContent}/>
    );
  if (data.kind === "image")
    return (
      <React.Suspense fallback={<div className="file-empty">正在加载图片…</div>}><ImagePreview src={rawUrl} name={data.name}/></React.Suspense>
    );
  if (data.kind === "pdf")
    return (
      <React.Suspense fallback={<div className="file-empty">正在加载 PDF…</div>}><AnnotatedPdf src={rawUrl} /></React.Suspense>
    );
  if (data.kind === "audio")
    return (
      <div className="media-preview">
        <audio src={rawUrl} controls />
      </div>
    );
  if (data.kind === "video")
    return (
      <div className="media-preview">
        <video src={rawUrl} controls />
      </div>
    );
  if (data.kind === "office-text")
    return (
      <OfficePreview data={data}>
        {data.officeType === "PowerPoint" ? (
          <PresentationPreview slides={data.slides} text={data.content} />
        ) : (
          <div className="office-document"><AnnotationSurface id="office-document" label="文档" context={data.content}>
            <Markdown text={data.content || "文档没有可提取的文本内容"} />
          </AnnotationSurface></div>
        )}
      </OfficePreview>
    );
  if (data.kind === "spreadsheet")
    return (
      <OfficePreview data={data}>
        <SpreadsheetPreview sheets={data.sheets || []} />
      </OfficePreview>
    );
  if (data.kind === "office-binary") return <OfficeLayoutPreview data={data} />;
  return (
    <div className="file-empty">
      <File size={38} />
      <b>
        {data.kind === "large-text"
          ? "文件过大，无法在编辑器中打开"
          : "此格式不支持内置预览"}
      </b>
      <span>{formatBytes(data.size)} · 可通过右上角在系统中打开文件位置</span>
    </div>
  );
}

function OfficePreview({ data, children }) {
  const [layout, setLayout] = useState(false);
  const previewUrl = `/api/file/office-preview?path=${encodeURIComponent(data.path)}`;
  useEffect(() => setLayout(false), [data.path]);
  return layout ? (
    <OfficeLayoutPreview data={data} onBack={() => setLayout(false)} />
  ) : (
    <div className="office-preview">
      <div className="office-preview-head">
        <FileText size={16} />
        <b>{data.officeType} 预览</b>
        <span>结构化预览</span>
        <button title="查看原版布局" onClick={() => setLayout(true)}>
          <Eye size={14} />
          版式预览
        </button>
      </div>
      {children}
    </div>
  );
}

function OfficeLayoutPreview({ data, onBack }) {
  const previewUrl = `/api/file/office-preview?path=${encodeURIComponent(data.path)}`;
  const [source, setSource] = useState(""),
    [status, setStatus] = useState("loading"),
    [message, setMessage] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    let objectUrl = "";
    setSource("");
    setStatus("loading");
    setMessage("");
    fetch(previewUrl, { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) {
          const payload = await response.json().catch(() => ({}));
          throw new Error(
            payload.error || `版式预览转换失败（${response.status}）`,
          );
        }
        return response.blob();
      })
      .then((blob) => {
        if (controller.signal.aborted) return;
        objectUrl = URL.createObjectURL(blob);
        setSource(objectUrl);
        setStatus("ready");
      })
      .catch((error) => {
        if (error.name !== "AbortError") {
          setMessage(error.message);
          setStatus("error");
        }
      });
    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [previewUrl]);
  return (
    <div className="office-layout-preview">
      <header className="office-preview-head">
        <FileText size={16} />
        <b>{data.officeType || "Office"} PDF 版式预览</b>
        <span>临时转换，不修改原文件</span>
        {onBack && (
          <button title="返回结构化预览" onClick={onBack}>
            <FileText size={14} />
            结构化预览
          </button>
        )}
      </header>
      {status === "ready" ? (
        <React.Suspense fallback={<div className="file-empty">正在加载 PDF…</div>}><AnnotatedPdf src={source} /></React.Suspense>
      ) : (
        <div className="office-preview-state">
          {status === "loading" ? (
            <>
              <LoaderCircle className="spin" size={23} />
              <b>正在生成版式预览…</b>
              <span>正在调用 Office/WPS 或 LibreOffice 转换</span>
            </>
          ) : (
            <>
              <FileText size={28} />
              <b>暂时无法生成版式预览</b>
              <span>{message}</span>
              <small>请安装 Microsoft Office、WPS 或 LibreOffice</small>
              {onBack && <button onClick={onBack}>返回结构化预览</button>}
            </>
          )}
        </div>
      )}
    </div>
  );
}

function PresentationPreview({ slides = [], text = "" }) {
  if (slides.length)
    return (
      <div className="presentation-preview">
        {slides.map((svg, index) => {
          const viewBox = /viewBox="0 0 ([\d.]+) ([\d.]+)"/.exec(svg);
          const ratio = viewBox ? `${viewBox[1]} / ${viewBox[2]}` : "4 / 3";
          return (
            <article
              className="presentation-slide"
              style={{ aspectRatio: ratio }}
              key={index}
            >
              <header>
                <span>幻灯片 {index + 1}</span>
                <small>原始页面画布</small>
              </header>
              <div className="presentation-slide-canvas"><AnnotatedHtml surfaceId={`slide-${index + 1}`} label={`幻灯片 ${index + 1}`} name={`幻灯片 ${index + 1}`} markup={`<!doctype html><style>html,body{margin:0;width:100%;height:100%;overflow:hidden}svg{display:block;width:100%;height:100%}</style>${svg}`} /></div>
            </article>
          );
        })}
      </div>
    );
  const textSlides = [
    ...String(text).matchAll(
      /##\s*幻灯片\s+(\d+)\s*\n([\s\S]*?)(?=\n##\s*幻灯片\s+\d+\s*\n|$)/g,
    ),
  ].map((match) => ({
    number: match[1],
    lines: match[2]
      .trim()
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean),
  }));
  if (!textSlides.length)
    return (
      <div className="presentation-empty">演示文稿没有可提取的文本内容</div>
    );
  return (
    <div className="presentation-preview">
      {textSlides.map((slide) => (
        <article className="presentation-slide" key={slide.number}>
          <header>
            <span>幻灯片 {slide.number}</span>
            <small>{slide.lines.length} 行内容</small>
          </header>
          <AnnotationSurface id={`slide-${slide.number}`} label={`幻灯片 ${slide.number}`} context={slide.lines.join('\n')} className="presentation-slide-body">
            {slide.lines.map((line, index) => (
              <p
                key={`${slide.number}-${index}`}
                className={index === 0 ? "slide-lead" : ""}
              >
                {line}
              </p>
            ))}
          </AnnotationSurface>
        </article>
      ))}
    </div>
  );
}

function spreadsheetColumn(index) {
  let label = '';
  for (let value = index + 1; value > 0; value = Math.floor((value - 1) / 26)) label = String.fromCharCode(65 + (value - 1) % 26) + label;
  return label;
}

function SpreadsheetPreview({ sheets }) {
  const [active, setActive] = useState(0),
    sheet = sheets[active];
  return (
    <div className="sheet-preview">
      <div className="sheet-tabs">
        {sheets.map((item, index) => (
          <button
            className={index === active ? "active" : ""}
            key={`${item.name}-${index}`}
            onClick={() => setActive(index)}
          >
            {item.name}
          </button>
        ))}
      </div>
      <div className="sheet-grid-wrap">
        {sheet ? (
          <AnnotationSurface key={active} id={`sheet-${active}`} label={`工作表 ${sheet.name}`} context={sheet.rows.map(row => row.join('\t')).join('\n')}><table className="sheet-grid">
            <tbody>
              {sheet.rows.map((row, rowIndex) => {
                const cells = Array.isArray(row) ? row : row.cells || [];
                const number = Array.isArray(row) ? rowIndex + 1 : row.number;
                return (
                <tr key={rowIndex}>
                  <th>{number}</th>
                  {cells.map((cell, columnIndex) => (
                    <td key={columnIndex} data-cell={`${spreadsheetColumn(columnIndex)}${number}`}>{String(cell ?? "")}</td>
                  ))}
                </tr>
                );
              })}
            </tbody>
          </table></AnnotationSurface>
        ) : (
          <div className="file-empty">工作簿没有可读取的工作表</div>
        )}
      </div>
    </div>
  );
}

function extension(name = "") {
  return name.includes(".") ? name.split(".").pop().toLowerCase() : "";
}
function parentPath(value = "") {
  const parts = value.split("/");
  parts.pop();
  return parts.join("/");
}
function isCode(name) {
  return [
    "js",
    "jsx",
    "mjs",
    "cjs",
    "ts",
    "tsx",
    "json",
    "css",
    "scss",
    "html",
    "xml",
    "py",
    "sql",
    "sh",
    "ps1",
    "java",
    "c",
    "cpp",
    "h",
    "hpp",
    "cs",
    "go",
    "rs",
    "vue",
    "svelte",
  ].includes(extension(name));
}
function languageExtensions(name) {
  const ext = extension(name);
  if (["js", "jsx", "mjs", "cjs"].includes(ext))
    return [javascript({ jsx: ext === "jsx" })];
  if (["ts", "tsx"].includes(ext))
    return [javascript({ jsx: ext === "tsx", typescript: true })];
  if (ext === "json" || ext === "jsonc") return [jsonLanguage()];
  if (["css", "scss", "less"].includes(ext)) return [css()];
  if (["html", "htm", "xml", "svg"].includes(ext)) return [html()];
  if (["md", "mdx"].includes(ext)) return [markdown()];
  if (ext === "py") return [python()];
  if (ext === "sql") return [sql()];
  if (["tex", "latex", "sty", "cls"].includes(ext)) return [latexLanguage];
  if (ext === "typ") return [typstLanguage];
  return [];
}
function languageName(name) {
  const ext = extension(name);
  return (
    {
      js: "JavaScript",
      jsx: "JavaScript JSX",
      mjs: "JavaScript",
      cjs: "JavaScript",
      ts: "TypeScript",
      tsx: "TypeScript JSX",
      json: "JSON",
      css: "CSS",
      html: "HTML",
      md: "Markdown",
      py: "Python",
      sql: "SQL",
      tex: "LaTeX",
      latex: "LaTeX",
      typ: "Typst",
      bib: "BibTeX",
      pdf: "PDF",
      png: "PNG",
      jpg: "JPEG",
      jpeg: "JPEG",
      svg: "SVG",
      doc: "Word",
      docx: "Word",
      xls: "Excel",
      xlsx: "Excel",
      ppt: "PowerPoint",
      pptx: "PowerPoint",
    }[ext] || (ext ? ext.toUpperCase() : "文本")
  );
}
function formatBytes(value = 0) {
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`;
  return `${(value / 1024 / 1024).toFixed(1)} MB`;
}
function formatDuration(value = 0) {
  if (value > 0 && value < 1000) return "<1 秒";
  const seconds = Math.max(0, Math.round(value / 1000));
  if (seconds < 60) return `${seconds} 秒`;
  const minutes = Math.floor(seconds / 60),
    rest = seconds % 60;
  return `${minutes} 分 ${rest} 秒`;
}

function modelReasoningChoices(model = {}) {
  const profileChoices = reasoningChoices(model);
  if (profileChoices.length) return profileChoices;
  if (!model.capabilities?.thinking) return [];
  return (model.reasoningOptions?.efforts || []).map((value) => ({
    value,
    label: String(value),
  }));
}

function reasoningChoiceLabel(choice) {
  const value = choice.label || String(choice.value);
  return ({ low: "低", medium: "中", high: "高", max: "最高", xhigh: "超高", ultra: "极高", minimal: "最低", none: "关闭", auto: "自动" })[value.toLowerCase()] || value;
}

function modelReasoningLabel(model = {}) {
  const setting = model.reasoningSettings || {};
  const value = Object.hasOwn(setting, "value")
    ? setting.value
    : setting.mode === "effort"
      ? setting.effort
      : setting.mode === "budget"
        ? setting.budget
        : setting.mode === "enabled"
          ? "auto"
          : setting.mode === "disabled"
            ? "none"
            : undefined;
  if (value === undefined) return "";
  return (
    reasoningChoiceLabel(modelReasoningChoices(model).find((choice) => choice.value === value) || { value }) ||
    String(value)
  );
}

function modelReasoningSetting(model, choice) {
  return reasoningChoices(model).length
    ? { value: choice.value }
    : {
        mode: "effort",
        effort: String(choice.value),
        adapter: model.reasoningOptions?.suggested || "auto",
      };
}

function ComposerBase({
  onCompact,
  onGoal,
  onClearGoal,
  canCompact,
  compacting,
  compactNotice,
  draft,
  setDraft,
  attachments,
  setAttachments,
  onSend,
  onStop,
  onAdjustQueued,
  onEditQueued,
  onClearExpert,
  onApplyExpert,
  current,
  pendingMode = "default",
  pendingExpert,
  running,
  permission,
  connection,
  onReconnect,
  onPermissionResolved,
  info,
  workspace,
  onWorkspace,
  onMode,
  onModelsChanged,
  onDirectoriesSaved,
  onAgents,
  onError,
  onOpenBoard,
  uiRequest,
  onResolveUi,
  attachmentLoading,
  onAttachmentLoading,
}) {
  const [modeOpen, setModeOpen] = useState(false),
    [modelOpen, setModelOpen] = useState(false),
    [expandedModelId, setExpandedModelId] = useState(""),
    [reasoningPosition, setReasoningPosition] = useState(null),
    [attachmentOpen, setAttachmentOpen] = useState(false),
    modeRef = useRef(null),
    modelRef = useRef(null),
    reasoningRef = useRef(null),
    attachmentRef = useRef(null),
    fileInput = useRef(null);
  const selectedMode = current ? modeKey(current.mode) : modeKey(pendingMode),
    mode = MODE[selectedMode],
    providers = info?.providers || [],
    models = info?.models || [],
    activeModel = models.find((item) => item.id === info?.activeModelId),
    activeProvider = providers.find((item) => item.id === activeModel?.providerId),
    activeModelDisplay = activeModel
      ? activeProvider?.managed
        ? activeModel.name || activeModel.model
        : activeModel.model || activeModel.name
      : info?.provider?.model || "未配置模型",
    canCompose = Boolean(workspace);
  const appliedExpert = current?.expertId
    ? info?.experts?.find((item) => item.id === current.expertId)
    : pendingExpert;
  function closeModelPicker() {
    setModelOpen(false);
    setExpandedModelId("");
    setReasoningPosition(null);
  }
  async function openModelPicker() {
    try {
      await onModelsChanged();
      setModelOpen(true);
    } catch (error) {
      onError(error);
    }
  }
  useOutsideClose(modeRef, modeOpen, () => setModeOpen(false));
  useOutsideClose(modelRef, modelOpen, closeModelPicker, [reasoningRef]);
  useOutsideClose(attachmentRef, attachmentOpen, () =>
    setAttachmentOpen(false),
  );
  useEffect(() => {
    if (!attachmentOpen) return;
    const close = (event) => {
      if (event.key === "Escape") {
        setAttachmentOpen(false);
        attachmentRef.current?.querySelector("button")?.focus();
      }
    };
    document.addEventListener("keydown", close);
    return () => document.removeEventListener("keydown", close);
  }, [attachmentOpen]);
  useEffect(() => {
    if (!expandedModelId) return undefined;
    const closeReasoning = () => {
      setExpandedModelId("");
      setReasoningPosition(null);
    };
    window.addEventListener("resize", closeReasoning);
    return () => window.removeEventListener("resize", closeReasoning);
  }, [expandedModelId]);
  async function activateModel(id, reasoningSettings) {
    try {
      await post("/api/settings", {
        action: "activate_model",
        modelId: id,
        ...(reasoningSettings ? { reasoningSettings } : {}),
      });
      closeModelPicker();
      await onModelsChanged();
    } catch (e) {
      onError(e);
    }
  }
  function toggleModelReasoning(event, item, choices) {
    if (expandedModelId === item.id) {
      setExpandedModelId("");
      setReasoningPosition(null);
      return;
    }
    const rect = event.currentTarget.getBoundingClientRect();
    const width = 132;
    const height = 38 + choices.length * 30;
    const right = rect.right + 7;
    setReasoningPosition({
      left: right + width <= window.innerWidth - 8 ? right : Math.max(8, rect.left - width - 7),
      top: Math.max(8, Math.min(rect.top - 5, window.innerHeight - height - 8)),
    });
    setExpandedModelId(item.id);
  }
  const [fileDragging, setFileDragging] = useState(false);
  const loadChain = useRef(Promise.resolve()),
    attachmentsRef = useRef(attachments),
    mounted = useRef(true);
  useLayoutEffect(() => {
    attachmentsRef.current = attachments;
  }, [attachments]);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  function addFiles(files) {
    const selected = [...files];
    if (!selected.length || !canCompose) return;
    onAttachmentLoading(1);
    loadChain.current = loadChain.current
      .catch(() => {})
      .then(async () => {
        try {
          if (!mounted.current) return;
          if (
            attachmentsRef.current.length + selected.length >
            ATTACHMENT_LIMITS.count
          )
            throw new Error("每次最多添加 10 个附件");
          let total = attachmentsRef.current.reduce(
            (sum, item) => sum + (item.size || 0),
            0,
          );
          for (const file of selected) {
            const mime = attachmentMime(file.name, file.type),
              max = mime.startsWith("image/")
                ? ATTACHMENT_LIMITS.imageBytes
                : ATTACHMENT_LIMITS.fileBytes;
            if (file.size > max)
              throw new Error(`${file.name} 超过 ${max / 1024 / 1024} MB`);
            total += file.size;
          }
          if (total > ATTACHMENT_LIMITS.totalBytes)
            throw new Error("附件总大小不能超过 40 MB");
          const loaded = await Promise.all(
            selected.map(async (file) => ({
              id: crypto.randomUUID(),
              name: file.name,
              mime: attachmentMime(file.name, file.type),
              size: file.size,
              dataUrl: await readFileDataUrl(file),
            })),
          );
          if (!mounted.current) return;
          const next = [...attachmentsRef.current, ...loaded];
          attachmentsRef.current = next;
          setAttachments(next);
        } catch (error) {
          if (mounted.current) onError(error);
        } finally {
          onAttachmentLoading(-1);
        }
      });
  }
  function dragFile(event) {
    if (![...event.dataTransfer.types].includes("Files")) return;
    event.preventDefault();
    event.stopPropagation();
    event.dataTransfer.dropEffect = canCompose ? "copy" : "none";
    setFileDragging(canCompose);
  }
  function dropFiles(event) {
    if (![...event.dataTransfer.types].includes("Files")) return;
    event.preventDefault();
    event.stopPropagation();
    setFileDragging(false);
    addFiles(event.dataTransfer.files);
  }
  function attachmentHint(item) {
    const protocol =
      providers.find((provider) => provider.id === activeModel?.providerId)
        ?.protocol || "openai-chat";
    return nativeAttachment(
      attachmentKind(item.mime),
      item.mime,
      item.name,
      activeModel?.capabilities || {},
      protocol,
    )
      ? "传入模型，并保留工作区副本"
      : "使用文件工具读取或修改工作区副本";
  }
  function paste(event) {
    const images = [...event.clipboardData.items]
      .filter((item) => item.kind === "file" && item.type.startsWith("image/"))
      .map((item) => item.getAsFile())
      .filter(Boolean);
    if (images.length) {
      event.preventDefault();
      addFiles(images);
    }
  }
  const workspaceLabel =
    workspace?.name ||
    workspace?.path?.split(/[\\/]/).filter(Boolean).pop() ||
    "未选择工作目录";
  return (
    <div className="composer-wrap">
      {uiRequest && (
        <InlineUiRequest
          key={uiRequest.reqId}
          request={uiRequest}
          onResolve={onResolveUi}
          onError={onError}
        />
      )}{" "}
      {permission && current && (
        <PermissionBar
          request={permission}
          sessionId={current.id}
          onResolved={onPermissionResolved}
        />
      )}
      {current?.goal?.text && (
        <div className={`composer-goal-tag ${current.goal.status}`}>
          <button type="button" className="composer-goal-edit" title="编辑任务目标" onClick={onGoal}>
            <Target size={13} />
            <span>{current.goal.text}</span>
          </button>
          <button type="button" className="composer-goal-clear" title="清除任务目标" aria-label="清除任务目标" onClick={onClearGoal}>
            <X size={12} />
          </button>
        </div>
      )}
      <div
        className={`composer ${fileDragging ? "file-dragging" : ""}`}
        onDragEnter={dragFile}
        onDragOver={dragFile}
        onDragLeave={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget))
            setFileDragging(false);
        }}
        onDrop={dropFiles}
      >
        {fileDragging && (
          <div className="composer-file-drop">
            <Upload size={20} />
            <span>添加文件</span>
          </div>
        )}
        {current?.queue?.length > 0 && (
          <div className="composer-queue">
            <b>队列等待中 · {current.queue.length}</b>
            {current.queue.map((item) => (
              <div key={item.queueId}>
                <span>
                  {item.text || "附件任务"}
                  {item.attachments?.length
                    ? ` · ${item.attachments.length} 个附件`
                    : ""}
                </span>
                <button
                  title="作为当前任务调整发送"
                  disabled={!running || item.mode === "adjust"}
                  onClick={() => onAdjustQueued(item)}
                >
                  {item.mode === "adjust" ? "正在注入…" : "立即调整"}
                </button>
                <button title="取回编辑" onClick={() => onEditQueued(item)}>
                  继续编辑
                </button>
              </div>
            ))}
          </div>
        )}
        {attachments.length > 0 && (
          <div className="composer-attachments">
            {attachments.map((item) => (
              <div key={item.id}>
                <div
                  className="attachment-thumbnail"
                  title={attachmentHint(item)}
                >
                  {attachmentKind(item.mime) === "image" ? (
                    <img src={item.dataUrl} alt={item.name} />
                  ) : (
                    <FileText size={26} />
                  )}
                </div>
                <button
                  title="移除附件"
                  aria-label={`移除附件 ${item.name}`}
                  onClick={() =>
                    setAttachments(attachments.filter((x) => x.id !== item.id))
                  }
                >
                  <X size={13} />
                </button>
                <span
                  title={`${item.name} · ${formatBytes(item.size)} · ${attachmentHint(item)}`}
                >
                  {item.name}
                </span>
              </div>
            ))}
          </div>
        )}
        <ComposerInput
          onCompact={onCompact}
          onGoal={onGoal}
          canCompact={canCompact}
          compacting={compacting}
          value={draft}
          onChange={setDraft}
          onPaste={paste}
          onSend={onSend}
          info={info}
          workspace={workspace}
          running={running}
          onExpert={onApplyExpert}
          onUpload={() => fileInput.current?.click()}
          onBoard={onOpenBoard}
          attachmentLoading={attachmentLoading}
          placeholder={
            workspace
              ? running
                ? "输入下一项任务，发送后进入队列…"
                : "描述要完成的任务，可黏贴图片，输入 @ 或 / 命令召唤更多功能..."
              : "先添加工作目录"
          }
          disabled={!canCompose}
        />
        <div className="composer-bottom">
          <div className="composer-meta">
            <input
              ref={fileInput}
              type="file"
              multiple
              hidden
              onChange={(e) => {
                addFiles(e.target.files);
                e.target.value = "";
              }}
            />
            <div className="attachment-picker" ref={attachmentRef}>
              <button
                className="attach-button"
                title="添加附件"
                aria-label="添加附件"
                aria-haspopup="menu"
                aria-expanded={attachmentOpen}
                onClick={() => {
                  setAttachmentOpen(!attachmentOpen);
                  setModelOpen(false);
                  setModeOpen(false);
                }}
                disabled={!canCompose}
              >
                <Plus size={17} />
              </button>
              {attachmentOpen && (
                <div
                  className="attachment-popover"
                  role="menu"
                  aria-label="添加附件"
                >
                  <button
                    role="menuitem"
                    disabled={Boolean(attachmentLoading)}
                    onClick={() => {
                      setAttachmentOpen(false);
                      onOpenBoard();
                    }}
                  >
                    <Pencil size={16} />
                    <span>画板</span>
                  </button>
                  <button
                    role="menuitem"
                    onClick={() => {
                      setAttachmentOpen(false);
                      fileInput.current?.click();
                    }}
                  >
                    <FilePlus2 size={16} />
                    <span>文件</span>
                  </button>
                </div>
              )}
            </div>
            {appliedExpert && (
              <span
                className="expert-reference"
                title={`已引用专家：${appliedExpert.name}`}
              >
                <Sparkles size={13} />
                <span>{appliedExpert.name}</span>
                <button
                  title="取消引用专家"
                  aria-label="取消引用专家"
                  onClick={onClearExpert}
                >
                  <X size={12} />
                </button>
              </span>
            )}
            <AgentStatusButton current={current} onClick={onAgents} />
            <div className="model-picker" ref={modelRef}>
              <button
                className="model-chip"
                onClick={() => modelOpen ? closeModelPicker() : openModelPicker()}
                disabled={running}
              >
                <Bot size={13} />
                {`${activeModelDisplay}${activeModel && modelReasoningLabel(activeModel) ? ` · ${modelReasoningLabel(activeModel)}` : ""}`}
                <ChevronDown size={11} />
              </button>
              {modelOpen && (
                <div className="model-tree-popover" onScroll={() => {
                  setExpandedModelId("");
                  setReasoningPosition(null);
                }}>
                  {providers.map((provider) => (
                    <div className="model-tree-group" key={provider.id}>
                      <div>
                        <Server size={13} />
                        <b>{provider.name}</b>
                      </div>
                      {models
                        .filter((item) => item.providerId === provider.id)
                        .map((item) => {
                          const choices = modelReasoningChoices(item);
                          const expanded = expandedModelId === item.id;
                          return (
                            <div className="model-tree-item" key={item.id}>
                              <button
                                className={item.id === info?.activeModelId ? "active" : ""}
                                aria-expanded={choices.length ? expanded : undefined}
                                onClick={(event) => choices.length ? toggleModelReasoning(event, item, choices) : activateModel(item.id)}
                              >
                                <span className="tree-branch" />
                                <Bot size={13} />
                                <span>
                                  <b>{item.name}</b>
                                  <small>
                                    {!provider.managed && item.model}
                                    {item.capabilities &&
                                      `${provider.managed ? "" : " · "}${[item.capabilities.image && "图片", item.capabilities.video && "视频", item.capabilities.thinking && "思考", item.capabilities.webSearch && "联网"].filter(Boolean).join(" · ") || "文本"}`}
                                    {provider.managed && ` · 倍率 ${modelMultiplier(item.displayMultiplier)}x`}
                                  </small>
                                </span>
                                {choices.length ? <ChevronRight className={expanded ? "rotated" : ""} size={13} /> : item.id === info?.activeModelId && <Check size={13} />}
                              </button>
                            </div>
                          );
                        })}
                    </div>
                  ))}
                </div>
              )}
              {modelOpen && expandedModelId && reasoningPosition && (() => {
                const item = models.find((model) => model.id === expandedModelId);
                const choices = modelReasoningChoices(item);
                if (!item || !choices.length) return null;
                return createPortal(
                  <div ref={reasoningRef} className="model-reasoning-popover" role="menu" aria-label={`${item.name} 思考强度`} style={reasoningPosition}>
                    <strong>思考强度</strong>
                    {choices.map((choice, index) => {
                      const label = reasoningChoiceLabel(choice);
                      const selected = modelReasoningLabel(item) === label;
                      return <button role="menuitem" className={selected ? "active" : ""} key={index} onClick={() => activateModel(item.id, modelReasoningSetting(item, choice))}><span>{label}</span>{selected && <Check size={13}/>}</button>;
                    })}
                  </div>,
                  document.body,
                );
              })()}
            </div>
            <div className="mode-picker" ref={modeRef}>
              <button
                className={`permission-chip ${mode.tone}`}
                onClick={() => setModeOpen(!modeOpen)}
                disabled={running}
              >
                <Shield size={13} />
                {mode.label}
                <ChevronDown size={12} />
              </button>
              {modeOpen && (
                <PermissionModePopover
                  mode={selectedMode}
                  onChange={onMode}
                  onError={onError}
                />
              )}
            </div>
          </div>
          <div className="composer-actions">
            <span id="voice-input-slot" />
            {running && (
              <button
                className="send-button stop"
                onClick={onStop}
                title="停止运行"
              >
                <CircleStop size={15} />
              </button>
            )}
            <button
              className="send-button"
              onClick={onSend}
              title={running ? "加入等待队列" : "发送"}
              disabled={
                Boolean(attachmentLoading) ||
                compacting ||
                (!draft.trim() && !attachments.length) ||
                !workspace
              }
            >
              {attachmentLoading ? (
                <LoaderCircle className="spin" size={16} />
              ) : (
                <ArrowUp size={16} />
              )}
            </button>
          </div>
        </div>
      </div>
      <div className="composer-header">
        <button
          className="working-directory"
          onClick={onWorkspace}
          disabled={running}
          title={workspace?.path || "点击选择工作目录"}
        >
          <FolderOpen size={14} />
          <span>{workspaceLabel}</span>
          <ChevronRight size={12} />
        </button>
        <SessionDirectories session={current} running={running} workspace={workspace} onSaved={onDirectoriesSaved} />
        <SessionStatistics statistics={current?.statistics} context={current?.context} />
        <div className="composer-hint">
          <span>
            <kbd>Enter</kbd> 发送
          </span>
          <span>
            <kbd>Shift+Enter</kbd> 换行
          </span>
        </div>
      </div>
      {compactNotice && (
        <div
          className={`composer-compact-status ${compactNotice.failed ? "failed" : ""}`}
          role="status"
        >
          {compacting ? (
            <LoaderCircle className="spin" size={13} />
          ) : (
            !compactNotice.failed && <Check size={13} />
          )}
          <span>{compactNotice.text}</span>
        </div>
      )}
    </div>
  );
}

function Composer(props) {
  const [boardOpen, setBoardOpen] = useState(false);
  const boardDraft = props.boardDraft;
  function addBoardImage(dataUrl) {
    if (props.attachments.length >= ATTACHMENT_LIMITS.count)
      throw new Error("每次最多添加 10 个附件");
    const encoded = dataUrl.split(",")[1],
      size =
        Math.floor((encoded.length * 3) / 4) -
        (encoded.endsWith("==") ? 2 : encoded.endsWith("=") ? 1 : 0);
    if (size > ATTACHMENT_LIMITS.imageBytes)
      throw new Error("画板图片超过 10 MB");
    if (
      props.attachments.reduce(
        (total, item) => total + (item.size || 0),
        size,
      ) > ATTACHMENT_LIMITS.totalBytes
    )
      throw new Error("附件总大小不能超过 40 MB");
    props.setAttachments([
      ...props.attachments,
      {
        id: `board-${Date.now()}-${Math.random()}`,
        name: `画板-${new Date().toLocaleTimeString().replaceAll(":", "-")}.png`,
        mime: "image/png",
        size,
        dataUrl,
      },
    ]);
    setBoardOpen(false);
  }
  return (
    <>
      <ComposerBase {...props} onOpenBoard={() => setBoardOpen(true)} />
      {boardOpen && (
        <WhiteboardBoundary onClose={() => setBoardOpen(false)}>
          <React.Suspense
            fallback={
              <div className="dialog-layer">
                <section
                  className="whiteboard-loading"
                  role="dialog"
                  aria-label="白板"
                >
                  <LoaderCircle className="spin" size={22} />
                  <span>正在加载白板</span>
                  <button onClick={() => setBoardOpen(false)}>取消</button>
                </section>
              </div>
            }
          >
            <WhiteboardDialog
              initialData={boardDraft.current}
              onDraftChange={(value) => {
                boardDraft.current = value;
              }}
              onClose={() => setBoardOpen(false)}
              onSend={addBoardImage}
            />
          </React.Suspense>
        </WhiteboardBoundary>
      )}
    </>
  );
}

class WhiteboardBoundary extends React.Component {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? (
      <div className="dialog-layer">
        <section className="whiteboard-loading" role="alert">
          <span>白板加载失败，请刷新后重试</span>
          <button onClick={this.props.onClose}>关闭</button>
        </section>
      </div>
    ) : (
      this.props.children
    );
  }
}

function ConnectionNotice({ connection, onReconnect }) {
  const retrying = connection?.status === "retrying";
  return (
    <div className="connection-notice">
      <RefreshCw className="spin" size={14} />
      <span>
        <b>
          {retrying ? "与本地 Agent 断开，正在自动重连" : "正在连接本地 Agent"}
        </b>
        <small>
          {retrying
            ? `第 ${connection.attempt} 次 · ${Math.ceil((connection.delayMs || 0) / 1000)} 秒后重试`
            : "正在建立事件连接"}
        </small>
      </span>
      <button onClick={onReconnect}>立即重连</button>
    </div>
  );
}

function ErrorDetails({ details }) {
  const rows = [
    ["发生阶段", details?.stage],
    ["HTTP 状态", details?.status],
    ["错误类型", details?.name],
    ["错误码", details?.code],
    ["服务商", details?.provider],
    ["协议", details?.protocol],
    ["接口地址", details?.url],
    ["工具", details?.tool],
    ["审批结果", details?.decision],
    ["重试次数", details?.attempt],
    ["调用参数", details?.args],
    ["底层原因", details?.cause || details?.message],
    ["堆栈", details?.stack],
  ].filter(
    ([, value]) => value !== undefined && value !== null && value !== "",
  );
  return (
    <div className="error-details">
      {rows.map(([label, value]) => (
        <div key={label}>
          <span>{label}</span>
          <code>
            {typeof value === "object"
              ? JSON.stringify(value, null, 2)
              : String(value)}
          </code>
        </div>
      ))}
    </div>
  );
}

function ErrorToast({ error, onClose }) {
  const [open, setOpen] = useState(false),
    value = typeof error === "string" ? { message: error } : error;
  return (
    <section className="error-toast">
      <div>
        <ShieldAlert size={15} />
        <span>
          <b>操作失败</b>
          <small>{value.message}</small>
        </span>
        <button title="关闭" onClick={onClose}>
          <X size={14} />
        </button>
      </div>
      {value.details && (
        <button className="error-toggle" onClick={() => setOpen(!open)}>
          错误详情
          <ChevronDown className={open ? "rotated" : ""} size={13} />
        </button>
      )}
      {open && <ErrorDetails details={value.details} />}
    </section>
  );
}

function SuccessToast({ message }) {
  return (
    <section className="success-toast" role="status" aria-live="polite">
      <Check size={14} />
      <span>{message}</span>
    </section>
  );
}

function toUiError(error, stage) {
  if (typeof error === "string") return { message: error, details: { stage } };
  return {
    message: error?.message || "操作失败",
    details: {
      stage,
      name: error?.name || "Error",
      message: error?.message || String(error),
      code: error?.code || "",
      cause: error?.cause?.message || "",
      ...(error?.details || {}),
    },
  };
}

function PermissionBar({ request, sessionId, onResolved }) {
  const [busy, setBusy] = useState(false),
    [details, setDetails] = useState(false);
  async function resolve(decision) {
    setBusy(true);
    try {
      await post(
        `/api/session/${request.sessionId || sessionId}/permission/${request.reqId}`,
        { decision },
      );
      onResolved();
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="permission-bar">
      <div className="permission-bar-main">
        <span className="permission-bar-icon">
          <ShieldAlert size={16} />
        </span>
        <button
          className="permission-bar-copy"
          onClick={() => setDetails(!details)}
        >
          <span>
            <small>请求批准</small>
            <b>{request.tool}</b>
          </span>
          <ChevronDown className={details ? "rotated" : ""} size={14} />
        </button>
        <div className="permission-bar-actions">
          <button disabled={busy} onClick={() => resolve("deny")}>
            拒绝
          </button>
          <button disabled={busy} onClick={() => resolve("allow")}>
            仅本次
          </button>
          <button
            className="primary-action"
            title={request.sessionScope || "当前任务内相同工具调用不再询问"}
            disabled={busy}
            onClick={() => resolve("allow_session")}
          >
            本任务允许
          </button>
        </div>
      </div>
      <div className="permission-scope">
        本任务允许：{request.sessionScope || "当前任务内相同工具调用"}
      </div>
      {details && <pre>{request.summary}</pre>}
    </section>
  );
}

function modeKey(value) {
  return value === "auto-all" ? "auto-all" : "default";
}
function useOutsideClose(ref, open, close, additionalRefs = []) {
  useEffect(() => {
    if (!open) return;
    const listener = (event) => {
      if (!ref.current?.contains(event.target) && !additionalRefs.some((item) => item.current?.contains(event.target))) close();
    };
    document.addEventListener("pointerdown", listener);
    return () => document.removeEventListener("pointerdown", listener);
  }, [open]);
}

function readFileDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error(`无法读取 ${file.name}`));
    reader.readAsDataURL(file);
  });
}

function localDateTimeValue(date) {
  const value = new Date(date);
  const pad = (item) => String(item).padStart(2, "0");
  return `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(value.getDate())}T${pad(value.getHours())}:${pad(value.getMinutes())}`;
}
function scheduleLabel(task) {
  const schedule = task.schedule || {};
  if (schedule.type === "once")
    return `单次 · ${new Date(Number(schedule.at)).toLocaleString()}`;
  if (schedule.type === "daily") return `每天 ${schedule.time}`;
  if (schedule.type === "weekly")
    return `每周 ${(schedule.weekdays || []).map((item) => ["日", "一", "二", "三", "四", "五", "六"][item]).join("、")} ${schedule.time}`;
  return `每 ${schedule.minutes} 分钟`;
}
function scheduleNextLabel(task) {
  return task.nextRunAt == null
    ? "已完成"
    : `下次执行 · ${new Date(Number(task.nextRunAt)).toLocaleString()}`;
}
function scheduleStatusLabel(task) {
  if (!task.enabled) return "已暂停";
  if (task.lastStatus === "error") return "上次运行失败";
  return task.lastStatus === "success" ? "运行正常" : "等待执行";
}
function SchedulePage({
  revision,
  workspaces,
  activeWorkspace,
  onSelectSession,
  onError,
}) {
  const [data, setData] = useState({ tasks: [], runs: [] });
  const [tab, setTab] = useState("tasks");
  const [query, setQuery] = useState("");
  const [dialog, setDialog] = useState(null);
  const [busy, setBusy] = useState(false);
  async function load() {
    try {
      const next = await get("/api/schedules");
      setData({ tasks: next.tasks || [], runs: next.runs || [] });
    } catch (error) {
      onError(error);
    }
  }
  useEffect(() => {
    load();
  }, [revision]);
  async function change(task, patch) {
    setBusy(true);
    try {
      await api(`/api/schedules/${task.id}`, { method: "PATCH", body: patch });
      await load();
    } catch (error) {
      onError(error);
    } finally {
      setBusy(false);
    }
  }
  async function runNow(task) {
    setBusy(true);
    try {
      await post(`/api/schedules/${task.id}/run`);
      await load();
    } catch (error) {
      onError(error);
    } finally {
      setBusy(false);
    }
  }
  async function remove(task) {
    if (!(await confirmAction(`删除定时任务“${task.name}”吗？`))) return;
    setBusy(true);
    try {
      await api(`/api/schedules/${task.id}`, { method: "DELETE" });
      await load();
    } catch (error) {
      onError(error);
    } finally {
      setBusy(false);
    }
  }
  async function openSession(run) {
    if (!run.sessionId) return;
    try {
      await onSelectSession(run.sessionId);
    } catch (error) {
      onError(error);
    }
  }
  const visible = data.tasks.filter((task) =>
    `${task.name} ${task.prompt} ${task.workspacePath}`
      .toLowerCase()
      .includes(query.trim().toLowerCase()),
  );
  const activeTasks = visible.filter((task) => task.enabled),
    pausedTasks = visible.filter((task) => !task.enabled);
  return (
    <div className="schedule-page">
      <header className="schedule-header">
        <div>
          <h1>定时任务</h1>
          <p>按计划启动新的 Agent 会话，运行结果会保存在会话和运行记录中。</p>
        </div>
        <div className="schedule-header-actions">
          <label className="schedule-search">
            <Search size={15} />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="搜索定时任务"
            />
          </label>
          <button className="primary-action" onClick={() => setDialog({})}>
            <Plus size={15} />
            添加定时任务
          </button>
        </div>
      </header>
      <div className="schedule-tabs">
        <button
          className={tab === "tasks" ? "active" : ""}
          onClick={() => setTab("tasks")}
        >
          <AlarmClock size={15} />
          定时任务 <small>{data.tasks.length}</small>
        </button>
        <button
          className={tab === "runs" ? "active" : ""}
          onClick={() => setTab("runs")}
        >
          <ListTree size={15} />
          运行记录 <small>{data.runs.length}</small>
        </button>
        <button className="schedule-refresh" title="刷新" onClick={load}>
          <RefreshCw size={15} />
        </button>
      </div>
      {tab === "tasks" ? (
        <div className="schedule-sections">
          <ScheduleTaskSection
            title="当前任务"
            tasks={activeTasks}
            busy={busy}
            onEdit={setDialog}
            onToggle={(task) => change(task, { enabled: !task.enabled })}
            onRun={runNow}
            onDelete={remove}
          />
          <ScheduleTaskSection
            title="已暂停"
            tasks={pausedTasks}
            busy={busy}
            onEdit={setDialog}
            onToggle={(task) => change(task, { enabled: true })}
            onRun={runNow}
            onDelete={remove}
          />
          {!visible.length && (
            <div className="schedule-empty">
              <AlarmClock size={28} />
              <b>
                {data.tasks.length ? "没有匹配的定时任务" : "还没有定时任务"}
              </b>
              <p>创建一个计划，让 Agent 在指定时间自动开始新的会话。</p>
              <button className="primary-action" onClick={() => setDialog({})}>
                <Plus size={15} />
                创建第一个任务
              </button>
            </div>
          )}
        </div>
      ) : (
        <ScheduleRuns runs={data.runs} onOpen={openSession} />
      )}{" "}
      {dialog && (
        <ScheduleDialog
          task={dialog.id ? dialog : null}
          workspaces={workspaces}
          activeWorkspace={activeWorkspace}
          onClose={() => setDialog(null)}
          onSaved={async () => {
            setDialog(null);
            await load();
          }}
          onError={onError}
        />
      )}
    </div>
  );
}
function ScheduleTaskSection({
  title,
  tasks,
  busy,
  onEdit,
  onToggle,
  onRun,
  onDelete,
}) {
  return (
    <section className="schedule-section">
      <div className="schedule-section-head">
        <h2>{title}</h2>
        <span>{tasks.length}</span>
      </div>
      {tasks.map((task) => (
        <article
          className={`schedule-row ${task.lastStatus === "error" ? "has-error" : ""}`}
          key={task.id}
        >
          <div className="schedule-row-icon">
            <AlarmClock size={19} />
          </div>
          <div className="schedule-row-main">
            <div className="schedule-row-title">
              <b>{task.name}</b>
              <span>{scheduleStatusLabel(task)}</span>
            </div>
            <p>{task.prompt}</p>
            <div className="schedule-row-meta">
              <span>{scheduleLabel(task)}</span>
              <span>{task.workspacePath}</span>
              <span>{scheduleNextLabel(task)}</span>
            </div>
            {task.lastError && (
              <small className="schedule-error">{task.lastError}</small>
            )}
          </div>
          <div className="schedule-row-actions">
            <button
              title={task.enabled ? "暂停任务" : "恢复任务"}
              disabled={busy}
              onClick={() => onToggle(task)}
            >
              {task.enabled ? <Pause size={15} /> : <Play size={15} />}
            </button>
            <button
              title="立即运行"
              disabled={busy}
              onClick={() => onRun(task)}
            >
              <Play size={15} />
            </button>
            <button
              title="编辑任务"
              disabled={busy}
              onClick={() => onEdit(task)}
            >
              <Pencil size={15} />
            </button>
            <button
              title="删除任务"
              disabled={busy}
              onClick={() => onDelete(task)}
            >
              <Trash2 size={15} />
            </button>
          </div>
        </article>
      ))}
    </section>
  );
}
function ScheduleRuns({ runs, onOpen }) {
  return (
    <section className="schedule-runs">
      {runs.map((run) => (
        <article className="schedule-run-row" key={run.id}>
          <span className={`schedule-run-status ${run.status}`}>
            <span />
          </span>
          <div>
            <b>{run.taskName}</b>
            <small>
              {new Date(Number(run.startedAt)).toLocaleString()} ·{" "}
              {run.workspacePath}
            </small>
          </div>
          <span className="schedule-run-result">
            {run.status === "running"
              ? "运行中"
              : run.status === "success"
                ? "已完成"
                : run.error || "运行失败"}
          </span>
          {run.sessionId && (
            <button
              className="schedule-open-session"
              onClick={() => onOpen(run)}
            >
              打开会话
              <ChevronRight size={14} />
            </button>
          )}
        </article>
      ))}
      {!runs.length && (
        <div className="schedule-empty">
          <ListTree size={28} />
          <b>还没有运行记录</b>
          <p>定时任务启动后，运行结果会显示在这里。</p>
        </div>
      )}
    </section>
  );
}
function ScheduleDialog({
  task,
  workspaces,
  activeWorkspace,
  onClose,
  onSaved,
  onError,
}) {
  const initial = task || {};
  const [name, setName] = useState(initial.name || "");
  const [prompt, setPrompt] = useState(initial.prompt || "");
  const [workspacePath, setWorkspacePath] = useState(
    initial.workspacePath || activeWorkspace?.path || workspaces[0]?.path || "",
  );
  const [mode, setMode] = useState(initial.mode || "default");
  const [type, setType] = useState(initial.schedule?.type || "once");
  const [at, setAt] = useState(
    initial.schedule?.at
      ? localDateTimeValue(initial.schedule.at)
      : localDateTimeValue(Date.now() + 10 * 60 * 1000),
  );
  const [time, setTime] = useState(
    initial.schedule?.time || new Date().toTimeString().slice(0, 5),
  );
  const [minutes, setMinutes] = useState(initial.schedule?.minutes || 60);
  const [weekdays, setWeekdays] = useState(
    initial.schedule?.weekdays || [1, 2, 3, 4, 5],
  );
  const [busy, setBusy] = useState(false);
  async function save(event) {
    event.preventDefault();
    setBusy(true);
    try {
      const schedule =
        type === "once"
          ? { type, at: new Date(at).toISOString() }
          : type === "interval"
            ? {
                type,
                minutes: Number(minutes),
                startAt: new Date().toISOString(),
              }
            : { type, time, ...(type === "weekly" ? { weekdays } : {}) };
      const body = { name, prompt, workspacePath, mode, schedule };
      if (task)
        await api(`/api/schedules/${task.id}`, { method: "PATCH", body });
      else await post("/api/schedules", body);
      await onSaved();
    } catch (error) {
      onError(error);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal
      title={task ? "编辑定时任务" : "添加定时任务"}
      onClose={() => !busy && onClose()}
    >
      <form className="schedule-dialog" onSubmit={save}>
        <label>
          名称
          <input
            autoFocus
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="例如：每日项目简报"
            maxLength={80}
          />
        </label>
        <label>
          提示词
          <textarea
            value={prompt}
            onChange={(event) => setPrompt(event.target.value)}
            placeholder="告诉 Agent 到时间后要完成什么任务"
            rows={5}
            maxLength={30000}
          />
        </label>
        <label>
          工作空间
          <select
            value={workspacePath}
            onChange={(event) => setWorkspacePath(event.target.value)}
          >
            {workspaces.map((item) => (
              <option value={item.path} key={item.id}>
                {item.name} · {item.path}
              </option>
            ))}
          </select>
        </label>
        <div className="schedule-form-grid">
          <label>
            执行方式
            <select
              value={type}
              onChange={(event) => setType(event.target.value)}
            >
              <option value="once">单次</option>
              <option value="daily">每天</option>
              <option value="weekly">每周</option>
              <option value="interval">按间隔</option>
            </select>
          </label>
          <label>
            执行权限
            <select
              value={mode}
              onChange={(event) => setMode(event.target.value)}
            >
              <option value="default">人工审批</option>
              <option value="auto-all">完全访问</option>
            </select>
          </label>
        </div>
        {type === "once" && (
          <label>
            执行时间
            <input
              type="datetime-local"
              value={at}
              onChange={(event) => setAt(event.target.value)}
              required
            />
          </label>
        )}
        {["daily", "weekly"].includes(type) && (
          <>
            <label>
              执行时间
              <input
                type="time"
                value={time}
                onChange={(event) => setTime(event.target.value)}
                required
              />
            </label>
            {type === "weekly" && (
              <fieldset className="weekday-picker">
                <legend>重复日期</legend>
                {["日", "一", "二", "三", "四", "五", "六"].map(
                  (label, index) => (
                    <label key={label}>
                      <input
                        type="checkbox"
                        checked={weekdays.includes(index)}
                        onChange={(event) =>
                          setWeekdays(
                            event.target.checked
                              ? [...weekdays, index].sort()
                              : weekdays.filter((item) => item !== index),
                          )
                        }
                      />
                      <span>{label}</span>
                    </label>
                  ),
                )}
              </fieldset>
            )}
          </>
        )}
        {type === "interval" && (
          <label>
            执行间隔（分钟）
            <input
              type="number"
              min="1"
              max="525600"
              value={minutes}
              onChange={(event) => setMinutes(event.target.value)}
              required
            />
          </label>
        )}
        <div className="schedule-dialog-note">
          每次执行都会创建一个新的会话。自动执行需要确保工作空间和模型配置在任务运行时可用。
        </div>
        <div className="dialog-actions">
          <button type="button" onClick={onClose} disabled={busy}>
            取消
          </button>
          <button
            className="primary-action"
            type="submit"
            disabled={busy || !name.trim() || !prompt.trim() || !workspacePath}
          >
            {busy ? (
              <>
                <LoaderCircle className="spin" size={14} />
                保存中
              </>
            ) : (
              "确定"
            )}
          </button>
        </div>
      </form>
    </Modal>
  );
}

function Page({
  account,
  onLogin,
  settingsTarget,
  view,
  info,
  current,
  onSaved,
  onDesktop,
  onMode,
  onError,
  onOpenSession,
}) {
  return (
    <div className="page-shell">
      {view === "models" ? (
        <ModelPage info={info} account={account} onLogin={onLogin} onSaved={onSaved} onError={onError} />
      ) : (
        <SettingsPage
          account={account}
          onLogin={onLogin}
          target={settingsTarget}
          info={info}
          current={current}
          onOpenSession={onOpenSession}
          onSaved={onSaved}
          onError={onError}
          onDesktop={onDesktop}
          onMode={onMode}
        />
      )}
    </div>
  );
}
function ModelPage({ info, account, onLogin, onSaved, onError }) {
  const [tab, setTab] = useState("models");
  return (
    <>
      <div className="settings-tabs model-page-tabs" role="tablist" aria-label="模型">
        <button
          role="tab"
          aria-selected={tab === "models"}
          className={tab === "models" ? "active" : ""}
          onClick={() => setTab("models")}
        >
          <Bot size={16} />
          模型配置
        </button>
        <button role="tab" aria-selected={tab === "local"} className={tab === "local" ? "active" : ""} onClick={() => setTab("local")}>
          <Download size={16} />自部署模型
        </button>
        <button
          role="tab"
          aria-selected={tab === "analytics"}
          className={tab === "analytics" ? "active" : ""}
          onClick={() => setTab("analytics")}
        >
          <Activity size={16} />
          调用分析
        </button>
      </div>
      {tab === "models" ? (
        <Models info={info} account={account} onLogin={onLogin} onSaved={onSaved} onError={onError} />
      ) : tab === "local" ? (
        <LocalModelSettings onSaved={onSaved} />
      ) : (
        <Analytics info={info} />
      )}
    </>
  );
}
const CONTEXT_PRESETS = [32768, 65536, 128000, 200000, 256000, 1000000];
const MODEL_CURRENCIES = [
  ["USD", "美元"],
  ["CNY", "人民币"],
  ["EUR", "欧元"],
  ["GBP", "英镑"],
  ["JPY", "日元"],
  ["HKD", "港币"],
];
function modelPrice(value) {
  return Number(value || 0).toLocaleString("zh-CN", {
    maximumFractionDigits: 6,
  });
}
function modelMultiplier(value) {
  return Number(value || 1).toLocaleString("zh-CN", {
    maximumFractionDigits: 4,
  });
}
function emptyModel(providerId) {
  return {
    id: "",
    providerId,
    name: "",
    model: "",
    contextWindow: 128000,
    input: 0,
    output: 0,
    cacheCreation: 0,
    cacheRead: 0,
    cacheCreationEnabled: false,
    cacheReadEnabled: false,
    capabilities: { image: true, file: false, pdf: false, audio: false },
    currency: "USD",
    reasoningSettings: { mode: "default", adapter: "auto" },
  };
}
function editableModel(item) {
  return {
    ...item,
    reasoningSettings: { mode: "default", adapter: "auto", ...item.reasoningSettings },
    capabilities: {
      image: true,
      file: false,
      pdf: false,
      audio: false,
      ...(item.capabilities || {}),
    },
    input: item.pricing?.inputPer1M || 0,
    output: item.pricing?.outputPer1M || 0,
    cacheCreation: item.pricing?.cacheCreationPer1M || 0,
    cacheRead: item.pricing?.cacheReadPer1M || 0,
    cacheCreationEnabled: Boolean(item.pricing?.cacheCreationEnabled),
    cacheReadEnabled: Boolean(item.pricing?.cacheReadEnabled),
    currency: item.pricing?.currency || "USD",
  };
}
function modelPayload(draft, providerId) {
  return {
    id: draft.id || undefined,
    providerId,
    name: draft.name,
    model: draft.model,
    contextWindow: Number(draft.contextWindow),
    capabilities: draft.capabilities,
    reasoningSettings: draft.reasoningSettings || { mode: "default" },
    pricing: {
      inputPer1M: Number(draft.input),
      outputPer1M: Number(draft.output),
      cacheCreationPer1M: Number(draft.cacheCreation),
      cacheReadPer1M: Number(draft.cacheRead),
      cacheCreationEnabled: draft.cacheCreationEnabled,
      cacheReadEnabled: draft.cacheReadEnabled,
      currency: draft.currency,
    },
  };
}

function Models({ info, account, onLogin, onSaved, onError }) {
  const providers = info?.providers || [],
    allModels = info?.models || [],
    protocols = info?.protocols || [];
  const [balance, setBalance] = useState(null);
  const [subject, setSubject] = useState(null);
  // 轮询当前主体的余额：企业主体显示企业钱包，个人主体显示个人钱包。
  useEffect(() => {
    let active = true;
    const refresh = () =>
      post("/api/account/refresh")
        .then((data) => {
          if (!active) return;
          setSubject(data.currentSubject || null);
          setBalance(
            Number(
              data.currentSubject?.magicValue ?? data.user?.magicValue ?? 0,
            ),
          );
        })
        .catch(() => {});
    refresh();
    const timer = setInterval(refresh, 15000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [account?.authenticated]);
  const active = allModels.find((item) => item.id === info?.activeModelId);
  const [providerId, setProviderId] = useState(
    providers[0]?.id || active?.providerId || "",
  );
  const [providerDialog, setProviderDialog] = useState(false),
    [modelDialog, setModelDialog] = useState(false),
    [remoteDialog, setRemoteDialog] = useState(false);
  const [showProviderKey, setShowProviderKey] = useState(false);
  const [providerDraft, setProviderDraft] = useState(null),
    [modelDraft, setModelDraft] = useState(null),
    [customContext, setCustomContext] = useState(false);
  const [remoteModels, setRemoteModels] = useState([]),
    [selectedRemote, setSelectedRemote] = useState([]);
  const [remoteProfiles, setRemoteProfiles] = useState({});
  const [remoteSearch, setRemoteSearch] = useState(""),
    [modelTestStatus, setModelTestStatus] = useState(null);
  const [status, setStatus] = useState(""),
    [remoteStatus, setRemoteStatus] = useState(""),
    [remoteBusy, setRemoteBusy] = useState(false);
  const provider = providers.find((item) => item.id === providerId),
    providerModels = provider?.managed && !account?.authenticated
      ? []
      : allModels.filter((item) => item.providerId === providerId);
  const knownRemote = new Set(providerModels.map((item) => item.model));
  const visibleRemoteModels = filterRemoteModels(remoteModels, remoteSearch);
  useEffect(() => {
    if (!providerId && providers[0]) setProviderId(providers[0].id);
  }, [providers, providerId]);
  const reportError = (error) => {
    setModelTestStatus(null);
    setStatus(error?.message || String(error));
    onError?.(error);
  };
  function selectProvider(id) {
    setProviderId(id);
    setProviderDialog(false);
    setModelDialog(false);
    setRemoteDialog(false);
    setStatus("");
  }
  async function editProvider(item = null) {
    const draft = {
      id: item?.id || "",
      name: item?.name || "",
      protocol: item?.protocol || "openai-chat",
      baseUrl: item?.baseUrl || (item?.protocol === "gemini" ? "https://generativelanguage.googleapis.com/v1beta" : "https://api.openai.com/v1"),
      apiKey: "",
      hasKey: Boolean(item?.hasKey),
      keyHint: item?.keyHint || "",
    };
    setProviderDraft(draft);
    setShowProviderKey(false);
    setStatus("");
    setProviderDialog(true);
    if (item?.id && item.hasKey) {
      try {
        const result = await get(`/api/settings/provider-key?providerId=${encodeURIComponent(item.id)}`);
        setProviderDraft((current) => current?.id === item.id ? { ...current, apiKey: result.apiKey || "" } : current);
      } catch (error) {
        setStatus(error?.message || "无法读取服务商密钥");
      }
    }
  }
  function editModel(item = null) {
    if (item?.providerId === "mli-managed") {
      post("/api/settings", { action: "activate_model", modelId: item.id })
        .then(onSaved)
        .catch(reportError);
      return;
    }
    const draft = item ? editableModel(item) : emptyModel(providerId);
    setModelDraft(draft);
    setCustomContext(!CONTEXT_PRESETS.includes(Number(draft.contextWindow)));
    setStatus("");
    setModelTestStatus(null);
    setModelDialog(true);
  }
  async function saveProvider() {
    try {
      const result = await post("/api/settings", {
        action: "save_provider",
        provider: providerDraft,
      });
      setProviderId(result.provider.id);
      setProviderDialog(false);
      await onSaved();
    } catch (error) {
      reportError(error);
    }
  }
  async function saveModel(activate) {
    try {
      await post("/api/settings", {
        action: "save_model",
        model: modelPayload(modelDraft, providerId),
        activate,
      });
      setModelDialog(false);
      await onSaved();
    } catch (error) {
      reportError(error);
    }
  }
  async function removeModel(item) {
    if (!(await confirmAction("删除模型“" + item.name + "”吗？"))) return;
    try {
      await post("/api/settings", { action: "delete_model", modelId: item.id });
      await onSaved();
    } catch (error) {
      reportError(error);
    }
  }
  async function removeProvider(item) {
    if (!(await confirmAction("删除服务商“" + item.name + "”及其全部模型吗？")))
      return;
    try {
      await post("/api/settings", {
        action: "delete_provider",
        providerId: item.id,
      });
      setProviderId(
        providers.find((candidate) => candidate.id !== item.id)?.id || "",
      );
      await onSaved();
    } catch (error) {
      reportError(error);
    }
  }
  async function fetchModels() {
    setRemoteProfiles({});
    const known = providerModels.map((item) => item.model);
    setRemoteModels(known);
    setSelectedRemote(known);
    setRemoteSearch("");
    setRemoteStatus("正在获取模型…");
    setRemoteBusy(true);
    setRemoteDialog(true);
    try {
      const result = await post("/api/settings/models", { providerId });
      setRemoteProfiles(result.profiles || {});
      setRemoteModels(
        [...new Set([...known, ...(result.models || [])])].sort(),
      );
      setRemoteStatus(
        result.models?.length
          ? "获取到 " + result.models.length + " 个模型"
          : "服务商没有返回模型",
      );
    } catch (error) {
      setRemoteStatus(error?.message || String(error));
      onError?.(error);
    } finally {
      setRemoteBusy(false);
    }
  }
  async function syncRemoteModels() {
    setRemoteBusy(true);
    setRemoteStatus("正在保存…");
    try {
      for (const modelId of selectedRemote.filter((id) => !knownRemote.has(id)))
        await post("/api/settings", {
          action: "save_model",
          model: modelPayload(
            {
              ...emptyModel(providerId), name: modelId, model: modelId,
              ...(remoteProfiles[modelId]?.profile ? {
                contextWindow: remoteProfiles[modelId].profile.contextWindow || 128000,
                capabilities: {
                  image: remoteProfiles[modelId].profile.capabilities.includes('image-recognition'),
                  audio: remoteProfiles[modelId].profile.capabilities.includes('audio-recognition'),
                  video: remoteProfiles[modelId].profile.capabilities.includes('video-recognition'),
                  thinking: remoteProfiles[modelId].profile.capabilities.includes('reasoning'),
                },
              } : {}),
            },
            providerId,
          ),
          activate: false,
        });
      for (const item of providerModels.filter(
        (model) => !selectedRemote.includes(model.model),
      ))
        await post("/api/settings", {
          action: "delete_model",
          modelId: item.id,
        });
      setRemoteDialog(false);
      await onSaved();
    } catch (error) {
      setRemoteStatus(error?.message || String(error));
      onError?.(error);
      await onSaved();
    } finally {
      setRemoteBusy(false);
    }
  }
  async function testModel() {
    setStatus("");
    setModelTestStatus({ tone: "pending", message: "测试中…" });
    try {
      const result = await post("/api/settings/test", {
        providerId,
        model: modelDraft.model,
        reasoningSettings: modelDraft.reasoningSettings,
      });
      setModelTestStatus({
        tone: result.ok ? "success" : "error",
        message: result.message,
      });
    } catch (error) {
      reportError(error);
    }
  }
  function providerRequestPreview(draft) {
    if (!draft) return "";
    const raw = String(draft.baseUrl || "").trim().replace(/\/+$/, "");
    if (!raw) return "填写 API 地址后显示完整请求地址";
    const versioned = /\/v1(?:beta)?$/i.test(raw) ? raw : `${raw}/${draft.protocol === "gemini" ? "v1beta" : "v1"}`;
    const endpoint = protocols.find((item) => item.id === draft.protocol)?.endpoint || (draft.protocol === "gemini" ? "/models/{model}:generateContent" : "/chat/completions");
    return `${versioned}${endpoint}`;
  }
  return (
    <>
      <div className="page-content model-manager">
        <section className="provider-pane">
          <div className="pane-head">
            <div>
              <h2>服务商</h2>
              <p>选择服务商配置连接和模型</p>
            </div>
            <button onClick={() => editProvider()}>
              <Plus size={14} />
              添加
            </button>
          </div>
          <div className="entity-list provider-list">
            {providers.map((item) => (
              <div
                className={
                  "entity-row " + (item.id === providerId ? "active" : "")
                }
                key={item.id}
              >
                <button
                  className="entity-main"
                  onClick={() => selectProvider(item.id)}
                >
                  <span className="entity-icon">
                    <Server size={15} />
                  </span>
                  <span>
                    <b>{item.name}</b>
                    <small>
                      {protocols.find(
                        (protocol) => protocol.id === item.protocol,
                      )?.name || item.protocol}
                    </small>
                  </span>
                  <ChevronRight size={14} />
                </button>
                {!item.managed && (
                  <button title="编辑服务商" onClick={() => editProvider(item)}>
                    <Settings2 size={14} />
                  </button>
                )}
                {!item.managed && (
                  <button
                    title="删除服务商"
                    onClick={() => removeProvider(item)}
                  >
                    <Trash2 size={14} />
                  </button>
                )}
              </div>
            ))}
            {!providers.length && (
              <div className="empty-list">还没有服务商</div>
            )}
          </div>
        </section>
        <section className="models-pane provider-workspace">
          {provider ? (
            <>
              <div className="provider-summary">
                <div className="provider-summary-title">
                  <span className="entity-icon">
                    <Server size={16} />
                  </span>
                  <div>
                    <h2>{provider.name}</h2>
                    <p>
                      {provider.managed
                        ? "MLIAPI · 魔力值 / 百万 tokens"
                        : protocols.find(
                            (item) => item.id === provider.protocol,
                          )?.name || provider.protocol}
                    </p>
                  </div>
                </div>
                {!provider.managed && (
                  <button onClick={() => editProvider(provider)}>
                    <Settings2 size={14} />
                    编辑服务商
                  </button>
                )}
              </div>
              <div className="provider-connection">
                {provider.managed ? (
                  <div>
                    <small>
                      {!account?.authenticated ? "账户状态" : subject?.subjectType === "enterprise"
                        ? `${subject.name}可用魔力值`
                        : "可用魔力值"}
                    </small>
                    <b>{account?.authenticated ? `${Number(balance || 0).toFixed(6)} 魔力值` : "未登录"}</b>
                  </div>
                ) : (
                  <>
                    <div>
                      <small>API 地址</small>
                      <b>{provider.baseUrl}</b>
                    </div>
                    <div>
                      <small>API Key</small>
                      <b>
                        {provider.hasKey
                          ? provider.keyHint || "已配置"
                          : "未配置"}
                      </b>
                    </div>
                  </>
                )}
              </div>
              {!provider.managed && (
                <div className="model-workspace-head model-workspace-actions" aria-label="模型操作">
                  <div className="pane-head-actions">
                    <button onClick={fetchModels}>
                      <RefreshCw size={14} />
                      获取模型
                    </button>
                    <button onClick={() => editModel()}>
                      <Plus size={14} />
                      添加模型
                    </button>
                  </div>
                </div>
              )}
              <section className="model-catalog">
                <header>
                  <h3>
                    此服务商的模型 <span>{providerModels.length}</span>
                  </h3>
                </header>
                <div className="model-catalog-list">
                  {providerModels.map((item) => (
                    <div className="model-catalog-row" key={item.id}>
                      <button
                        className="model-catalog-select"
                        onClick={() => editModel(item)}
                      >
                        <span className="entity-icon">
                          <Bot size={15} />
                        </span>
                        <span className="model-catalog-name">
                          <b>
                            {item.name}
                            {item.scopeType === "enterprise" && (
                              <i className="enterprise-tag">企业</i>
                            )}
                          </b>
                          <small>
                            {!provider.managed && <>{item.model} · </>}
                            {Number(item.contextWindow).toLocaleString()} tokens
                            {item.capabilities && (
                              <>
                                {" "}
                                ·{" "}
                                {[
                                  item.capabilities.image && "图片",
                                  item.capabilities.video && "视频",
                                  item.capabilities.thinking && "思考",
                                  item.capabilities.webSearch && "联网",
                                ]
                                  .filter(Boolean)
                                  .join(" · ") || "文本"}
                              </>
                            )}
                          </small>
                        </span>
                        {item.id === info?.activeModelId && (
                          <span className="active-badge">当前</span>
                        )}
                        <ChevronRight size={15} />
                      </button>
                      <div
                        className="model-catalog-prices"
                        title={item.pricing?.priceDetails || undefined}
                        aria-label={item.pricing?.priceDetails || undefined}
                      >
                        {provider.managed ? (
                          <span>MLIAPI</span>
                        ) : (
                          <>
                            <span>
                              输入 <b>{modelPrice(item.pricing?.inputPer1M)}</b>
                            </span>
                            <span>
                              输出{" "}
                              <b>{modelPrice(item.pricing?.outputPer1M)}</b>
                            </span>
                            {item.pricing?.cacheCreationEnabled && (
                              <span>
                                缓存创建{" "}
                                <b>
                                  {modelPrice(item.pricing.cacheCreationPer1M)}
                                </b>
                              </span>
                            )}
                            {item.pricing?.cacheReadEnabled && (
                              <span>
                                缓存读取{" "}
                                <b>{modelPrice(item.pricing.cacheReadPer1M)}</b>
                              </span>
                            )}
                            <small>
                              {item.pricing?.currency || "USD"} / 1M tokens
                            </small>
                          </>
                        )}
                      </div>
                      {!provider.managed && (
                        <button
                          className="model-catalog-delete"
                          title={"删除模型 " + item.name}
                          onClick={() => removeModel(item)}
                        >
                          <Trash2 size={14} />
                        </button>
                      )}
                    </div>
                  ))}
                  {!providerModels.length && (
                    <div className="empty-list">
                      {provider.managed && !account?.authenticated ? (
                        <div className="model-login-required">
                          <span>未登录，无法获取模型</span>
                          <button type="button" className="primary-action" onClick={onLogin}>立即登录</button>
                        </div>
                      ) : provider.managed
                        ? "后台尚未发布可用模型"
                        : "还没有模型，点击“添加模型”开始配置"}
                    </div>
                  )}
                </div>
              </section>
            </>
          ) : (
            <div className="model-empty-workspace">
              <Server size={30} />
              <b>先添加服务商</b>
              <span>添加后会在这里显示连接信息和模型列表。</span>
            </div>
          )}
        </section>
      </div>
      {providerDialog && (
        <Modal
          title={providerDraft.id ? "编辑服务商" : "添加服务商"}
          onClose={() => setProviderDialog(false)}
        >
          <div className="dialog-form">
            <label>
              名称
              <input
                value={providerDraft.name}
                onChange={(event) =>
                  setProviderDraft({
                    ...providerDraft,
                    name: event.target.value,
                  })
                }
                placeholder="例如 OpenAI Production"
              />
            </label>
            <label className="provider-dialog-label">
              协议
              <select
                value={providerDraft.protocol}
                onChange={(event) => {
                  const nextProtocol = event.target.value;
                  const knownDefaults = ["https://api.openai.com/v1", "https://api.anthropic.com/v1", "https://generativelanguage.googleapis.com/v1beta"];
                  const nextBase = knownDefaults.includes(providerDraft.baseUrl) || !providerDraft.baseUrl.trim()
                    ? nextProtocol === "anthropic" ? "https://api.anthropic.com/v1" : nextProtocol === "gemini" ? "https://generativelanguage.googleapis.com/v1beta" : "https://api.openai.com/v1"
                    : providerDraft.baseUrl;
                  setProviderDraft({ ...providerDraft, protocol: nextProtocol, baseUrl: nextBase });
                }}
              >
                {protocols.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="provider-dialog-label">
              API 地址
              <input
                value={providerDraft.baseUrl}
                onChange={(event) =>
                  setProviderDraft({
                    ...providerDraft,
                    baseUrl: event.target.value,
                  })
                }
              />
              <small className="provider-request-preview">完整请求地址：{providerRequestPreview(providerDraft)}</small>
            </label>
            <label className="provider-dialog-label">
              API Key
              <div className="provider-key-input">
                <input
                  type={showProviderKey ? "text" : "password"}
                  value={providerDraft.apiKey}
                  onChange={(event) => setProviderDraft({ ...providerDraft, apiKey: event.target.value })}
                  placeholder={providerDraft.hasKey ? "已配置 " + (providerDraft.keyHint || "") : "输入 API Key"}
                  autoComplete="new-password"
                />
                <button type="button" className="provider-key-toggle" aria-label={showProviderKey ? "隐藏完整 API Key" : "显示完整 API Key"} title={showProviderKey ? "隐藏完整 API Key" : "显示完整 API Key"} onClick={() => setShowProviderKey((value) => !value)}>
                  <Eye size={16} />
                </button>
              </div>
            </label>
            <div className="dialog-status">{status}</div>
            <div className="dialog-actions">
              <button onClick={() => setProviderDialog(false)}>取消</button>
              <button className="primary-action" onClick={saveProvider}>
                保存
              </button>
            </div>
          </div>
        </Modal>
      )}
      {modelDialog && (
        <Modal
          title={modelDraft.id ? "编辑模型" : "添加模型"}
          onClose={() => setModelDialog(false)}
          wide
        >
          <div className="dialog-form model-dialog-form">
            <label>
              显示名称
              <input
                value={modelDraft.name}
                onChange={(event) =>
                  setModelDraft({ ...modelDraft, name: event.target.value })
                }
                placeholder="例如 GPT-5 Mini"
              />
            </label>
            <label>
              模型 ID
              <input
                value={modelDraft.model}
                onChange={(event) =>
                  setModelDraft({ ...modelDraft, model: event.target.value })
                }
                placeholder="例如 gpt-5"
              />
            </label>
            <label className="context-field">
              上下文窗口
              <div className="context-choice">
                <select
                  value={
                    customContext ? "custom" : String(modelDraft.contextWindow)
                  }
                  onChange={(event) => {
                    const custom = event.target.value === "custom";
                    setCustomContext(custom);
                    if (!custom)
                      setModelDraft({
                        ...modelDraft,
                        contextWindow: Number(event.target.value),
                      });
                  }}
                >
                  {CONTEXT_PRESETS.map((value) => (
                    <option key={value} value={value}>
                      {value === 32768
                        ? "32K"
                        : value === 65536
                          ? "64K"
                          : value === 1000000
                            ? "1M"
                            : value / 1000 + "K"}
                    </option>
                  ))}
                  <option value="custom">自定义</option>
                </select>
                {customContext && (
                  <input
                    type="number"
                    min="1000"
                    value={modelDraft.contextWindow}
                    onChange={(event) =>
                      setModelDraft({
                        ...modelDraft,
                        contextWindow: event.target.value,
                      })
                    }
                  />
                )}
              </div>
            </label>
            <ReasoningSettings model={modelDraft} protocol={provider?.protocol} onChange={reasoningSettings => setModelDraft({ ...modelDraft, reasoningSettings })}/>
            <fieldset className="model-input-capabilities">
              <legend>原生输入能力</legend>
              {[
                ["image", "图片"],
                ["pdf", "PDF"],
                ["file", "文件（Responses）"],
                ["audio", "音频（Chat）"],
              ].map(([key, label]) => (
                <label key={key}>
                  <input
                    type="checkbox"
                    checked={Boolean(modelDraft.capabilities?.[key])}
                    onChange={(event) =>
                      setModelDraft({
                        ...modelDraft,
                        capabilities: {
                          ...modelDraft.capabilities,
                          [key]: event.target.checked,
                        },
                      })
                    }
                  />
                  {label}
                </label>
              ))}
            </fieldset>
            <label>
              货币
              <select
                value={modelDraft.currency}
                onChange={(event) =>
                  setModelDraft({ ...modelDraft, currency: event.target.value })
                }
              >
                {!MODEL_CURRENCIES.some(
                  ([code]) => code === modelDraft.currency,
                ) && (
                  <option value={modelDraft.currency}>
                    {modelDraft.currency}
                  </option>
                )}
                {MODEL_CURRENCIES.map(([code, name]) => (
                  <option key={code} value={code}>
                    {code} · {name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              输入价格 / 1M tokens
              <input
                type="number"
                min="0"
                step="0.000001"
                value={modelDraft.input}
                onChange={(event) =>
                  setModelDraft({ ...modelDraft, input: event.target.value })
                }
              />
            </label>
            <label>
              输出价格 / 1M tokens
              <input
                type="number"
                min="0"
                step="0.000001"
                value={modelDraft.output}
                onChange={(event) =>
                  setModelDraft({ ...modelDraft, output: event.target.value })
                }
              />
            </label>
            <div className="cache-price-field">
              <label className="cache-price-toggle">
                <input
                  type="checkbox"
                  checked={modelDraft.cacheCreationEnabled}
                  onChange={(event) =>
                    setModelDraft({
                      ...modelDraft,
                      cacheCreationEnabled: event.target.checked,
                    })
                  }
                />
                缓存创建 / 1M tokens
              </label>
              <input
                aria-label="缓存创建价格 / 1M tokens"
                type="number"
                min="0"
                step="0.000001"
                disabled={!modelDraft.cacheCreationEnabled}
                value={modelDraft.cacheCreation}
                onChange={(event) =>
                  setModelDraft({
                    ...modelDraft,
                    cacheCreation: event.target.value,
                  })
                }
              />
            </div>
            <div className="cache-price-field">
              <label className="cache-price-toggle">
                <input
                  type="checkbox"
                  checked={modelDraft.cacheReadEnabled}
                  onChange={(event) =>
                    setModelDraft({
                      ...modelDraft,
                      cacheReadEnabled: event.target.checked,
                    })
                  }
                />
                缓存读取 / 1M tokens
              </label>
              <input
                aria-label="缓存读取价格 / 1M tokens"
                type="number"
                min="0"
                step="0.000001"
                disabled={!modelDraft.cacheReadEnabled}
                value={modelDraft.cacheRead}
                onChange={(event) =>
                  setModelDraft({
                    ...modelDraft,
                    cacheRead: event.target.value,
                  })
                }
              />
            </div>
            <div
              className={
                "dialog-status" +
                (modelTestStatus ? " is-" + modelTestStatus.tone : "")
              }
              role="status"
            >
              {modelTestStatus?.message || status}
            </div>
            <div className="dialog-actions">
              <button
                onClick={testModel}
                disabled={
                  !modelDraft.model || modelTestStatus?.tone === "pending"
                }
              >
                测试连接
              </button>
              <button
                onClick={() => saveModel(false)}
                disabled={!modelDraft.name || !modelDraft.model}
              >
                保存
              </button>
              <button
                className="primary-action"
                onClick={() => saveModel(true)}
                disabled={!modelDraft.name || !modelDraft.model}
              >
                保存并使用
              </button>
            </div>
          </div>
        </Modal>
      )}
      {remoteDialog && (
        <Modal
          title="获取模型"
          onClose={() => !remoteBusy && setRemoteDialog(false)}
          wide
        >
          <div className="remote-models">
            <div className="remote-toolbar">
              <span>
                {remoteStatus} · 已选 {selectedRemote.length} 个
                {remoteSearch.trim() &&
                  " · 匹配 " + visibleRemoteModels.length + " 个"}
              </span>
              <div>
                <button
                  disabled={remoteBusy || !visibleRemoteModels.length}
                  onClick={() =>
                    setSelectedRemote((selected) =>
                      selectVisibleModels(selected, visibleRemoteModels, true),
                    )
                  }
                >
                  {remoteSearch.trim() ? "全选结果" : "全选"}
                </button>
                <button
                  disabled={
                    remoteBusy ||
                    !visibleRemoteModels.some((id) =>
                      selectedRemote.includes(id),
                    )
                  }
                  onClick={() =>
                    setSelectedRemote((selected) =>
                      selectVisibleModels(selected, visibleRemoteModels, false),
                    )
                  }
                >
                  {remoteSearch.trim() ? "清空结果" : "清空"}
                </button>
              </div>
            </div>
            <label className="remote-search">
              <Search size={15} />
              <input
                type="search"
                autoFocus
                aria-label="搜索模型"
                placeholder="搜索模型 ID…"
                value={remoteSearch}
                onChange={(event) => setRemoteSearch(event.target.value)}
              />
            </label>
            <div className="remote-list">
              {visibleRemoteModels.map((id) => (
                <label key={id}>
                  <input
                    type="checkbox"
                    disabled={remoteBusy}
                    checked={selectedRemote.includes(id)}
                    onChange={(event) =>
                      setSelectedRemote((selected) =>
                        selectVisibleModels(
                          selected,
                          [id],
                          event.target.checked,
                        ),
                      )
                    }
                  />
                  <span>{id}</span>
                  {remoteProfiles[id]?.profile && <small title={remoteProfiles[id].profile.id}>{remoteProfiles[id].profile.vendor} · {remoteProfiles[id].profile.family || remoteProfiles[id].profile.id}</small>}
                  {remoteProfiles[id]?.method === 'ambiguous' && <small>识别冲突</small>}
                  {knownRemote.has(id) && <small>已添加</small>}
                </label>
              ))}
              {!visibleRemoteModels.length && (
                <div className="empty-list">
                  {remoteBusy
                    ? "正在获取模型…"
                    : remoteSearch.trim()
                      ? "没有匹配的模型"
                      : "没有可用模型"}
                </div>
              )}
            </div>
            <div className="dialog-actions">
              <button
                disabled={remoteBusy}
                onClick={() => setRemoteDialog(false)}
              >
                取消
              </button>
              <button
                className="primary-action"
                disabled={remoteBusy}
                onClick={syncRemoteModels}
              >
                保存更改
              </button>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}
function InlineUiRequest({ request, onResolve, onError }) {
  const [busy, setBusy] = useState(false);
  async function resolve(value) {
    if (busy) return;
    setBusy(true);
    try {
      await onResolve(value);
    } catch (error) {
      onError(error);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section
      className="inline-ui-request"
      role="region"
      aria-label={request.title || "Agent 确认请求"}
    >
      <span className="inline-request-icon">
        <Code2 size={17} />
      </span>
      <div>
        <b>{request.title || request.text}</b>
        {request.title && request.text && <p>{request.text}</p>}
        {request.detail && <small>{request.detail}</small>}
      </div>
      <div className="inline-request-actions">
        <button disabled={busy} onClick={() => resolve(false)}>
          {request.cancelLabel || "取消"}
        </button>
        <button
          className="primary-action"
          disabled={busy}
          onClick={() => resolve(true)}
        >
          {busy ? (
            <LoaderCircle className="spin" size={14} />
          ) : (
            <Check size={14} />
          )}{" "}
          {request.confirmLabel || "确认"}
        </button>
      </div>
    </section>
  );
}

function UiRequestDialog({ request, onResolve }) {
  const [value, setValue] = useState("");
  const isChoice = ["select", "choose"].includes(request.kind);
  const title = request.title || request.text || "Agent 需要你的选择";
  return (
    <Modal title={title} onClose={() => onResolve(false)}>
      <div className="ui-request-dialog">
        {request.detail && <p>{request.detail}</p>}
        {request.kind === 'oauth' && /^https?:\/\//.test(request.url || '') && <p><McpAuthorization id={request.authorizationId}/><span> · 授权完成后自动继续</span></p>}
        {request.kind === "input" || request.kind === "secret" ? (
          <label>
            <span>{request.text || "请输入"}</span>
            <input
              type={request.kind === "secret" ? "password" : "text"}
              autoComplete={request.kind === "secret" ? "new-password" : "off"}
              autoFocus
              value={value}
              onChange={(event) => setValue(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") onResolve(value);
              }}
              placeholder={request.placeholder || ""}
            />
          </label>
        ) : isChoice ? (
          <div className="ui-request-options">
            {(request.options || []).map((option, index) => {
              const label =
                typeof option === "string"
                  ? option
                  : option.label || option.name || option.value;
              const itemValue =
                typeof option === "string"
                  ? option
                  : (option.value ?? option.id);
              return (
                <button
                  key={`${String(itemValue)}-${index}`}
                  onClick={() => onResolve(itemValue)}
                >
                  {label}
                </button>
              );
            })}
          </div>
        ) : request.kind === 'oauth' ? <button onClick={() => onResolve(false)}>取消授权</button> : (
          <div className="ui-request-actions">
            <button onClick={() => onResolve(false)}>取消</button>
            <button className="primary-action" onClick={() => onResolve(true)}>
              {request.confirmLabel || "确认"}
            </button>
          </div>
        )}
        {request.kind === "secret" && <div className="ui-request-actions"><button onClick={() => onResolve(false)}>取消</button><button className="primary-action" disabled={!value.trim()} onClick={() => onResolve(value)}>保存并继续</button></div>}
      </div>
    </Modal>
  );
}

function Modal({ title, onClose, wide = false, children }) {
  return (
    <div
      className="dialog-layer"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <section
        className={`dialog-card ${wide ? "wide" : ""}`}
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <header>
          <h3>{title}</h3>
          <button title="关闭" onClick={onClose}>
            <X size={17} />
          </button>
        </header>
        {children}
      </section>
    </div>
  );
}
function ExpertLibrary({
  info,
  current,
  pending,
  running,
  onApply,
  onClear,
  onToggle,
  onRefresh,
}) {
  return (
    <ExpertSkillLibrary
      info={info}
      current={current}
      pending={pending}
      running={running}
      onApply={onApply}
      onClear={onClear}
      onToggle={onToggle}
      onRefresh={onRefresh}
    />
  );
}
function EstimatedCostHelp() {
  const tooltipId = React.useId();
  const [position, setPosition] = useState(null);
  function show(event) {
    const bounds = event.currentTarget.getBoundingClientRect();
    const width = Math.min(280, window.innerWidth - 24);
    const left = Math.max(
      12,
      Math.min(
        bounds.left + bounds.width / 2 - width / 2,
        window.innerWidth - width - 12,
      ),
    );
    setPosition({
      left,
      top: Math.max(12, bounds.top - 10),
      width,
      transform: "translateY(-100%)",
    });
  }
  return (
    <>
      <button
        type="button"
        className="cost-help"
        aria-label="预估费用说明"
        aria-describedby={position ? tooltipId : undefined}
        onMouseEnter={show}
        onMouseLeave={() => setPosition(null)}
        onFocus={show}
        onBlur={() => setPosition(null)}
        onClick={(event) => (position ? setPosition(null) : show(event))}
        onKeyDown={(event) => {
          if (event.key === "Escape") setPosition(null);
        }}
      >
        <CircleAlert size={14} strokeWidth={1.7} />
      </button>
      {position &&
        createPortal(
          <div
            id={tooltipId}
            className="cost-tooltip"
            role="tooltip"
            style={position}
          >
            按调用时保存的模型价格和 tokens
            计算的预估费用，并非实际扣费。实际扣费以服务商账单或魔力值结算记录为准。
          </div>,
          document.body,
        )}
    </>
  );
}
function Analytics({ info }) {
  const [warning, setWarning] = useState("");
  const pageSize = 100;
  const [logs, setLogs] = useState([]),
    [total, setTotal] = useState(0),
    [aggregate, setAggregate] = useState({
      totalTokens: 0,
      totalCost: 0,
      averageMs: 0,
    }),
    [models, setModels] = useState([]),
    [selected, setSelected] = useState(null),
    [detail, setDetail] = useState(null),
    [tab, setTab] = useState("summary"),
    [error, setError] = useState(""),
    [offset, setOffset] = useState(0),
    [nextOffset, setNextOffset] = useState(0),
    [hasMore, setHasMore] = useState(false),
    [loading, setLoading] = useState(false),
    [dateFilter, setDateFilter] = useState("today"),
    [modelFilter, setModelFilter] = useState("all");
  const modelNames = new Map(
    (info?.models || []).map((item) => [
      String(item.model),
      item.name || item.model,
    ]),
  );
  const displayModel = (model) => modelNames.get(String(model)) || model;
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const from =
    dateFilter === "yesterday"
      ? new Date(start.getTime() - 86400000)
      : dateFilter === "7d"
        ? new Date(start.getTime() - 6 * 86400000)
        : dateFilter === "month"
          ? new Date(now.getFullYear(), now.getMonth(), 1)
          : start;
  const until =
    dateFilter === "yesterday"
      ? start
      : dateFilter === "month"
        ? new Date(now.getTime() + 86400000)
        : new Date(now.getTime() + 86400000);
  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    const params = new URLSearchParams({
      limit: String(pageSize),
      offset: String(offset),
      from: String(from.getTime()),
      to: String(until.getTime()),
      summary: "1",
    });
    if (modelFilter !== "all") params.set("model", modelFilter);
    get(`/api/logs?${params}`)
      .then((data) => {
        if (!active) return;
        const page = data.logs || [];
        setWarning(data.warning || "");
        setLogs((current) => (offset === 0 ? page : [...current, ...page]));
        setTotal(Number(data.total || 0));
        setAggregate(
          data.summary || { totalTokens: 0, totalCost: 0, averageMs: 0 },
        );
        setModels(data.models || []);
        setNextOffset(Number(data.offset || offset) + page.length);
        setHasMore(Boolean(data.hasMore));
      })
      .catch((reason) => {
        if (active) setError(reason.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [dateFilter, modelFilter, offset]);
  useEffect(() => {
    setOffset(0);
    setSelected(null);
    setDetail(null);
    setTab("summary");
  }, [dateFilter, modelFilter]);
  useEffect(() => {
    if (!selected) return;
    let active = true;
    setDetail(null);
    get(`/api/logs/${selected.id}`)
      .then((data) => {
        if (active) setDetail(data.log);
      })
      .catch((reason) => {
        if (active) setError(reason.message);
      });
    return () => {
      active = false;
    };
  }, [selected?.id]);
  const select = (item) => {
    setSelected(selected?.id === item.id ? null : item);
    setTab("summary");
  };
  return (
    <div className="page-content analytics-page">
      <div className="analytics-toolbar">
        <div className="analytics-filters">
          <label>
            时间
            <select
              value={dateFilter}
              onChange={(e) => setDateFilter(e.target.value)}
            >
              <option value="today">今天</option>
              <option value="yesterday">昨天</option>
              <option value="7d">近 7 天</option>
              <option value="month">本月</option>
            </select>
          </label>
          <label>
            模型
            <select
              value={modelFilter}
              onChange={(e) => setModelFilter(e.target.value)}
            >
              <option value="all">全部模型</option>
              {models.map((model) => (
                <option key={model} value={model}>
                  {displayModel(model)}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="stat-strip">
          <div>
            <small>筛选调用</small>
            <b>{total}</b>
          </div>
          <div>
            <small>Tokens</small>
            <b>{Number(aggregate.totalTokens || 0).toLocaleString()}</b>
          </div>
          <div>
            <small className="cost-label">
              预估费用
              <EstimatedCostHelp />
            </small>
            <b>{Number(aggregate.totalCost || 0).toFixed(6)}</b>
          </div>
          <div>
            <small>平均耗时</small>
            <b>{Math.round(Number(aggregate.averageMs || 0))} ms</b>
          </div>
        </div>
      </div>
      <section className="analytics-list">
        <div className="list-head">
          调用记录{" "}
          <small>
            已加载 {logs.length} 条 · 共 {total} 条
          </small>
        </div>
        <div className="analytics-table-head">
          <span>模型 / 时间</span>
          <span>Tokens</span>
          <span className="cost-label">
            预估费用 / 耗时
            <EstimatedCostHelp />
          </span>
          <span></span>
        </div>
        <div className="analytics-table-body">
          {error && <div className="form-error">{error}</div>}
          {warning && (
            <div className="app-center-notice" role="status">
              {warning}
            </div>
          )}
          {logs.map((entry) => (
            <article
              className={`call-row ${selected?.id === entry.id ? "selected" : ""}`}
              key={entry.id}
            >
              <button className="call-row-main" onClick={() => select(entry)}>
                <span className="call-row-summary">
                  <b>
                    {displayModel(
                      entry.provider?.modelName ||
                        entry.provider?.model ||
                        "未知模型",
                    )}
                  </b>
                  <small>
                    {entry.provider?.name ||
                      entry.provider?.protocol ||
                      "Provider"}{" "}
                    · {new Date(entry.ts).toLocaleString()}
                  </small>
                </span>
                <span className="call-row-tokens">
                  {Number(entry.metrics?.totalTokens || 0).toLocaleString()}
                </span>
                <span className="call-row-metrics">
                  <b>{Number(entry.metrics?.cost || 0).toFixed(6)}</b>
                  <small>{Math.round(entry.metrics?.totalMs || 0)} ms</small>
                </span>
                <ChevronDown
                  className={
                    selected?.id === entry.id
                      ? "row-chevron open"
                      : "row-chevron"
                  }
                  size={15}
                />
              </button>
              {selected?.id === entry.id && (
                <div className="call-detail">
                  <div className="call-detail-head">
                    <div>
                      <small>{entry.provider?.protocol || "Provider"}</small>
                      <b>
                        {displayModel(
                          entry.provider?.modelName ||
                            entry.provider?.model ||
                            "未知模型",
                        )}
                      </b>
                    </div>
                    <span>{new Date(entry.ts).toLocaleString()}</span>
                  </div>
                  <div className="detail-tabs">
                    <button
                      className={tab === "summary" ? "active" : ""}
                      onClick={() => setTab("summary")}
                    >
                      摘要
                    </button>
                    <button
                      className={tab === "request" ? "active" : ""}
                      onClick={() => setTab("request")}
                    >
                      请求
                    </button>
                    <button
                      className={tab === "response" ? "active" : ""}
                      onClick={() => setTab("response")}
                    >
                      响应
                    </button>
                  </div>
                  {tab === "summary" ? (
                    <CallSummary item={entry} />
                  ) : (
                    <div className="json-panel">
                      <div className="json-panel-head">
                        <span>
                          {tab === "request" ? "完整请求内容" : "完整返回内容"}
                        </span>
                        <small>敏感字段已脱敏</small>
                      </div>
                      <pre>
                        {detail
                          ? redact(
                              JSON.stringify(
                                tab === "request"
                                  ? detail.request
                                  : detail.response,
                                null,
                                2,
                              ),
                            )
                          : "正在读取完整记录…"}
                      </pre>
                    </div>
                  )}
                </div>
              )}
            </article>
          ))}
          {!logs.length && !error && (
            <div className="empty-list">
              {loading ? "正在加载调用记录…" : "当前筛选暂无调用记录"}
            </div>
          )}
          {hasMore && (
            <button
              className="analytics-more"
              disabled={loading}
              onClick={() => setOffset(nextOffset)}
            >
              {loading
                ? "正在加载…"
                : `加载更多（还剩 ${Math.max(0, total - logs.length)} 条）`}
            </button>
          )}
        </div>
      </section>
    </div>
  );
}
function CallSummary({ item }) {
  const metrics = item.metrics || {},
    billing = item.billing || {},
    usage = item.response?.usage;
  const creationReported = usage?.cache_creation_input_tokens != null;
  const readReported =
    usage?.cache_read_input_tokens != null ||
    usage?.prompt_cache_hit_tokens != null ||
    usage?.prompt_tokens_details?.cached_tokens != null ||
    usage?.input_tokens_details?.cached_tokens != null;
  const billingText =
    billing.status === "settled" || billing.status === "server_settled"
      ? `已扣 ${billing.magicValue ?? billing.points} 魔力值`
      : billing.status === "failed"
        ? `结算失败：${billing.error || billing.code || "未知原因"}`
        : billing.status === "not_configured"
          ? "已计价，未配置魔力值结算密钥"
          : billing.status === "not_authenticated"
            ? "调用时未登录，未结算"
            : "本次未扣魔力值";
  const number = (value) =>
    value == null ? "未提供" : Number(value).toLocaleString();
  return (
    <div className="call-summary">
      <div className="metric-grid">
        <div>
          <small>首个输出 (TTFT)</small>
          <b>
            {metrics.firstTokenMs == null
              ? "未提供"
              : `${Math.round(metrics.firstTokenMs)} ms`}
          </b>
        </div>
        <div>
          <small>总用时</small>
          <b>
            {metrics.totalMs == null
              ? "未提供"
              : `${Math.round(metrics.totalMs)} ms`}
          </b>
        </div>
        <div>
          <small>吞吐量</small>
          <b>
            {metrics.throughputTokensPerSecond == null
              ? "未提供"
              : `${Number(metrics.throughputTokensPerSecond).toFixed(2)} tok/s`}
          </b>
        </div>
        <div>
          <small>预估费用</small>
          <b>{Number(metrics.cost || 0).toFixed(6)}</b>
        </div>
      </div>
      <div className="token-breakdown">
        <div>
          <span>协议类型</span>
          <b>{item.provider?.protocol || "未提供"}</b>
        </div>
        <div>
          <span>输入 tokens</span>
          <b>
            {number(metrics.promptTokens)}
            {metrics.estimatedTokens ? " · 估算" : ""}
          </b>
        </div>
        <div>
          <span>输出 tokens</span>
          <b>
            {number(metrics.completionTokens)}
            {metrics.estimatedTokens ? " · 估算" : ""}
          </b>
        </div>
        <div>
          <span>缓存创建 tokens</span>
          <b>
            {creationReported ? number(metrics.cacheCreationTokens) : "未提供"}
          </b>
        </div>
        <div>
          <span>缓存读取 tokens</span>
          <b>{readReported ? number(metrics.cacheReadTokens) : "未提供"}</b>
        </div>
        {usage?.prompt_cache_miss_tokens != null && (
          <div>
            <span>缓存未命中 tokens</span>
            <b>{number(usage.prompt_cache_miss_tokens)}</b>
          </div>
        )}
        <div>
          <span>总 tokens</span>
          <b>{number(metrics.totalTokens)}</b>
        </div>
        <div>
          <span>魔力值结算</span>
          <b>{billingText}</b>
        </div>
      </div>
      <details className="call-metadata">
        <summary>返回元数据与原始用量</summary>
        <pre>
          {JSON.stringify(
            { metadata: item.response?.metadata || null, usage: usage || null },
            null,
            2,
          )}
        </pre>
      </details>
      <p className="analytics-note">
        费用按该次调用时保存的模型价格计算，因此修改价格不会改写历史记录。
      </p>
    </div>
  );
}
function DebugSettings({ onError }) {
  const supported =
    typeof window.desktop?.getDebugConsoleStatus === "function" &&
    typeof window.desktop?.setDebugConsole === "function";
  const [open, setOpen] = useState(false);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!supported) return;
    let active = true;
    let revision = 0;
    const unsubscribe = window.desktop.onDebugConsoleChanged?.((status) => {
      revision++;
      if (active) {
        setOpen(status.open === true);
        setReady(true);
      }
    });
    const initialRevision = revision;
    window.desktop
      .getDebugConsoleStatus()
      .then((status) => {
        if (active && revision === initialRevision) {
          setOpen(status.open === true);
          setReady(true);
        }
      })
      .catch((error) => {
        if (active) onError?.(error);
      });
    return () => {
      active = false;
      unsubscribe?.();
    };
  }, [supported, onError]);
  async function toggle(enabled) {
    setBusy(true);
    try {
      const status = await window.desktop.setDebugConsole(enabled);
      setOpen(status.open === true);
    } catch (error) {
      onError?.(error);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="page-content">
      <section className="section-block">
        <div className="section-head">
          <div>
            <h2>调试</h2>
            <p>查看界面日志、网络请求和运行错误。</p>
          </div>
        </div>
        <label className="setting-toggle">
          <span>
            <b>开发者控制台</b>
            <small>
              {supported
                ? "开启后打开独立的开发者工具窗口，关闭开关可收起控制台。"
                : "浏览器版请按 F12 或 Ctrl + Shift + J；macOS 按 ⌘ + Option + J。"}
            </small>
          </span>
          <input
            type="checkbox"
            role="switch"
            aria-label="开发者控制台"
            checked={open}
            disabled={!supported || !ready || busy}
            onChange={(event) => toggle(event.target.checked)}
          />
        </label>
      </section>
    </div>
  );
}
function SettingsPage({
  account,
  onLogin,
  target,
  info,
  current,
  onSaved,
  onError,
  onDesktop,
  onMode,
  onOpenSession,
}) {
  const [tab, setTab] = useState(target?.tab || "models");
  const settingsTabsRef = useRef(null);
  const [settingsTabScroll, setSettingsTabScroll] = useState({ left: false, right: false });
  useEffect(() => {
    if (target?.tab) setTab(target.tab);
  }, [target]);
  useEffect(() => {
    const element = settingsTabsRef.current;
    if (!element) return undefined;
    const updateScrollState = () => setSettingsTabScroll({ left: element.scrollLeft > 2, right: element.scrollLeft + element.clientWidth < element.scrollWidth - 2 });
    updateScrollState();
    element.addEventListener("scroll", updateScrollState, { passive: true });
    const observer = new ResizeObserver(updateScrollState);
    observer.observe(element);
    return () => { element.removeEventListener("scroll", updateScrollState); observer.disconnect(); };
  }, []);
  function scrollSettingsTabs(direction) {
    settingsTabsRef.current?.scrollBy({ left: direction * Math.max(180, settingsTabsRef.current.clientWidth * 0.65), behavior: "smooth" });
  }
  return (
    <>
      <div className="settings-tabs-shell">
        <button className="settings-tabs-arrow" type="button" aria-label="向左滚动设置" disabled={!settingsTabScroll.left} onClick={() => scrollSettingsTabs(-1)}><ChevronLeft size={18} /></button>
        <div className="settings-tabs" ref={settingsTabsRef} onWheel={(event) => { if (Math.abs(event.deltaY) > Math.abs(event.deltaX)) { event.currentTarget.scrollLeft += event.deltaY; event.preventDefault(); } }} role="tablist" aria-label="设置">
        <button role="tab" aria-selected={tab === "appearance"} className={tab === "appearance" ? "active" : ""} onClick={() => setTab("appearance")}><Images size={16}/>主题</button>
        <button
          role="tab"
          aria-selected={tab === "models"}
          className={tab === "models" ? "active" : ""}
          onClick={() => setTab("models")}
        >
          <Bot size={16} />
          模型配置
        </button>
        <button
          role="tab"
          aria-selected={tab === "permissions"}
          className={tab === "permissions" ? "active" : ""}
          onClick={() => setTab("permissions")}
        >
          <Shield size={16} />
          权限配置
        </button>
        <button role="tab" aria-selected={tab === "mcp"} className={tab === "mcp" ? "active" : ""} onClick={() => setTab("mcp")}><Settings2 size={16} />MCP 服务</button>
        <button role="tab" aria-selected={tab === "credentials"} className={tab === "credentials" ? "active" : ""} onClick={() => setTab("credentials")}><KeyRound size={16} />密码存储</button>
        <button role="tab" aria-selected={tab === "acp"} className={tab === "acp" ? "active" : ""} onClick={() => setTab("acp")}><Bot size={16} />外部 Agent</button>
        <button
          role="tab"
          aria-selected={tab === "voice"}
          className={tab === "voice" ? "active" : ""}
          onClick={() => setTab("voice")}
        >
          <Activity size={16} />
          语音与声纹
        </button>
        <button
          role="tab"
          aria-selected={tab === "memory"}
          className={tab === "memory" ? "active" : ""}
          onClick={() => setTab("memory")}
        >
          <BookOpen size={16} />
          记忆
        </button>
        <button
          role="tab"
          aria-selected={tab === "channels"}
          className={tab === "channels" ? "active" : ""}
          onClick={() => setTab("channels")}
        >
          <MessageCircle size={16} />
          连接渠道
        </button>
        <button
          role="tab"
          aria-selected={tab === "debug"}
          className={tab === "debug" ? "active" : ""}
          onClick={() => setTab("debug")}
        >
          <SquareTerminal size={16} />
          调试
        </button>
        <button
          role="tab"
          aria-selected={tab === "updates"}
          className={tab === "updates" ? "active" : ""}
          onClick={() => setTab("updates")}
        >
          <RefreshCw size={16} />
          应用更新
        </button>
        </div>
        <button className="settings-tabs-arrow" type="button" aria-label="向右滚动设置" disabled={!settingsTabScroll.right} onClick={() => scrollSettingsTabs(1)}><ChevronRight size={18} /></button>
      </div>
      {tab === "appearance" ? (
        <AppearanceSettings />
      ) : tab === "models" ? (
        <Models info={info} account={account} onLogin={onLogin} onSaved={onSaved} onError={onError} />
      ) : tab === "mcp" ? (
        <McpSettings get={get} post={post} />
      ) : tab === "credentials" ? (
        <CredentialVaultSettings get={get} post={post} onError={onError} />
      ) : tab === "acp" ? (
        <AcpSettings get={get} post={post} />
      ) : tab === "voice" ? (
        <div className="page-content">
          <SpeechModelSettings />
          <TtsSettings />
          <VoiceProfilesSettings />
        </div>
      ) : tab === "memory" ? (
        <MemorySettings
          key={info?.workspace}
          workspace={info?.workspace}
          get={get}
          post={post}
          api={api}
          onError={onError}
          onSaved={onSaved}
          onOpenSession={onOpenSession}
        />
      ) : tab === "channels" ? (
        <ChannelPage onError={onError} />
      ) : tab === "debug" ? (
        <DebugSettings onError={onError} />
      ) : tab === "updates" ? (
        <DesktopUpdateSettings />
      ) : (
        <PermissionsPage
          info={info}
          current={current}
          onDesktop={onDesktop}
          onMode={onMode}
          onError={onError}
        />
      )}
    </>
  );
}
function PermissionsPage({ info, current, onDesktop, onMode, onError }) {
  const [rules, setRules] = useState([]),
    [saved, setSaved] = useState(false);
  useEffect(() => {
    get("/api/permissions").then((d) => setRules(d.allow || []));
  }, []);
  async function save() {
    await post("/api/permissions", {
      allow: rules.filter((r) => r.tool.trim()),
    });
    setSaved(true);
    setTimeout(() => setSaved(false), 1200);
  }
  const tools = info?.tools || [];
  return (
    <div className="page-content">
      <SandboxSettings get={get} post={post} onError={onError}>
        <div className="section-head">
          <div>
            <h2>权限与桌面会话</h2>
            <p>
              {current
                ? `作用于“${current.title}”，也可在任务输入框中随时切换。`
                : "权限策略可在打开任务后切换；桌面会话开关对所有任务生效。"}
            </p>
          </div>
        </div>
        <div className="policy-list" aria-label="权限策略">
          {Object.entries(MODE).map(([key, value]) => (
            <button
              className={`policy-row ${modeKey(current?.mode) === key ? "active" : ""}`}
              key={key}
              onClick={() => onMode(key)}
              disabled={!current}
            >
              <span className={`mode-icon ${value.tone}`}>
                <Shield size={16} />
              </span>
              <span>
                <b>{value.label}</b>
                <small>{value.desc}</small>
              </span>
              <span className="policy-note">
                {modeKey(current?.mode) === key ? (
                  <>
                    <Check size={14} />
                    当前策略
                  </>
                ) : (
                  "选择"
                )}
              </span>
            </button>
          ))}
        </div>
        <div className="setting-toggle desktop-session-toggle">
          <span>
            <b>桌面会话</b>
            <small>允许所有任务请求截图、鼠标和键盘操作。</small>
          </span>
          <button
            type="button"
            className="desktop-session-switch"
            role="switch"
            aria-label="桌面会话"
            aria-checked={Boolean(info?.uiPreferences?.desktopEnabled)}
            onClick={() => onDesktop(!info?.uiPreferences?.desktopEnabled)}
          >
            <span />
          </button>
        </div>
      </SandboxSettings>
      <section className="section-block">
        <div className="section-head">
          <div>
            <h2>永久允许规则</h2>
            <p>匹配的工具调用将不再逐次询问；规则保存在当前项目中。</p>
          </div>
          <button
            onClick={() => setRules([...rules, { tool: "", pattern: "" }])}
          >
            <Plus size={14} />
            添加规则
          </button>
        </div>
        <div className="rules-help tool-catalog">
          <span className="tool-catalog-label">可用工具</span>
          <div className="tool-catalog-list">
            {tools.length ? tools.map((tool) => (
              <span className="tool-pill" key={tool.name}>
                {tool.name}<small>{tool.permission || "L0"}</small>
              </span>
            )) : <span className="tool-catalog-empty">打开任务后加载工具列表</span>}
          </div>
        </div>
        {rules.map((r, i) => (
          <div className="rule-row" key={i}>
            <input
              list="permission-tool-names"
              value={r.tool}
              aria-label="工具名"
              placeholder="工具名"
              onChange={(e) =>
                setRules(
                  rules.map((x, j) =>
                    j === i ? { ...x, tool: e.target.value } : x,
                  ),
                )
              }
            />
            <input
              value={r.pattern || ""}
              aria-label="参数模式"
              placeholder="参数模式，例如 git *"
              onChange={(e) =>
                setRules(
                  rules.map((x, j) =>
                    j === i ? { ...x, pattern: e.target.value } : x,
                  ),
                )
              }
            />
            <button
              className="remove-rule"
              title="删除规则"
              onClick={() => setRules(rules.filter((_, j) => j !== i))}
            >
              <Trash2 size={14} />
            </button>
          </div>
        ))}
        <datalist id="permission-tool-names">
          {tools.map((tool) => (
            <option key={tool.name} value={tool.name}>
              {tool.description || tool.plugin || ""}
            </option>
          ))}
        </datalist>
        {!rules.length && <div className="empty-list">没有永久允许规则</div>}
        <div className="form-actions">
          <span>{saved ? "规则已保存" : ""}</span>
          <button className="primary-action" onClick={save}>
            保存规则
          </button>
        </div>
      </section>
    </div>
  );
}
function Markdown({ text }) {
  return (
    <Streamdown className="markdown-text" mode="streaming" controls={false}>
      {redact(text)}
    </Streamdown>
  );
}
function inline(text) {
  return String(text)
    .split(/(`[^`]+`|\*\*[^*]+\*\*|\*[^*]+\*)/g)
    .map((x, i) =>
      x.startsWith("`") ? (
        <code key={i}>{x.slice(1, -1)}</code>
      ) : x.startsWith("**") ? (
        <strong key={i}>{x.slice(2, -2)}</strong>
      ) : x.startsWith("*") ? (
        <em key={i}>{x.slice(1, -1)}</em>
      ) : (
        x
      ),
    );
}
function redact(value) {
  return String(value ?? "")
    .replace(/\bsk-[\w-]{12,}\b/g, "sk-***已脱敏***")
    .replace(
      /("?(?:apiKey|api_key|authorization)"?\s*[:=]\s*["']?)[^"'\s,}]+/gi,
      "$1***已脱敏***",
    );
}
function formatContent(value) {
  return redact(
    typeof value === "string" ? value : JSON.stringify(value, null, 2),
  );
}
function preview(value) {
  const x = JSON.stringify(value || {});
  return x.length > 90 ? `${x.slice(0, 90)}…` : x;
}
createRoot(document.getElementById("root")).render(
  <AppearanceProvider>
    <div
      className={window.desktop?.isElectron ? "desktop-root" : "browser-root"}
    >
      <DesktopTitlebar />
      <App />
    </div>
    <ActionPopoverHost />
  </AppearanceProvider>,
);
