"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { FC, ReactNode } from "react";
import {
  ActionBarPrimitive,
  AssistantRuntimeProvider,
  AuiIf,
  BranchPickerPrimitive,
  ComposerPrimitive,
  ErrorPrimitive,
  MessagePartPrimitive,
  MessagePrimitive,
  ThreadPrimitive,
  useAuiState,
  useLocalRuntime,
} from "@assistant-ui/react";
import type { ChatModelAdapter, ThreadMessage, ThreadMessageLike } from "@assistant-ui/react";
import {
  ArrowDownIcon,
  ArrowUpIcon,
  MessageSquareIcon,
  GitBranchIcon,
  PlusIcon,
  CheckIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  CopyIcon,
  FileTextIcon,
  PencilIcon,
  RefreshCwIcon,
  SquareIcon,
  XIcon,
} from "lucide-react";
import { observer } from "mobx-react";
import { useParams } from "next/navigation";
import { PageHead } from "@/components/core/page-title";
import { AppSidebarToggleButton } from "@/components/sidebar/sidebar-toggle-button";
import { lifeOsAuthHeaders } from "@/helpers/life-os-auth.helper";
import { cn } from "@plane/utils";

type AgentProvider = "codex_cli" | "claude_code";

type LifeOsChatRun = {
  id?: string;
  status?: string;
  provider?: string;
  intent?: string;
  promptPacketPath?: string;
  runPath?: string;
  logPath?: string;
  error?: string;
  response?: string;
  events?: LifeOsChatEvent[];
};

type LifeOsChatEvent = {
  id?: string;
  event?: string;
  phase?: string;
  message?: string;
  text?: string;
  createdAt?: string;
};

type LifeOsChatMessage = {
  id?: string;
  role?: "assistant" | "user" | "system";
  text?: string;
  provider?: string;
  runId?: string;
  createdAt?: string;
};

type LifeOsChatThread = {
  id?: string;
  title?: string;
  projectId?: string;
  messageCount?: number;
  lastMessage?: string;
  latestRunId?: string;
  latestRunStatus?: string;
  messages?: LifeOsChatMessage[];
  createdAt?: string;
  updatedAt?: string;
};

type LifeOsChatResponse = {
  ok?: boolean;
  error?: string;
  response?: string;
  thread?: LifeOsChatThread;
  run?: LifeOsChatRun;
  prompt_packet_path?: string;
};

type LifeOsChatThreadsResponse = {
  ok?: boolean;
  error?: string;
  threads?: LifeOsChatThread[];
};

type LifeOsChatThreadResponse = {
  ok?: boolean;
  error?: string;
  thread?: LifeOsChatThread;
  runs?: LifeOsChatRun[];
};

type GitStatusResponse = {
  ok?: boolean;
  error?: string;
  repo_id?: string;
  branch?: string;
  status?: string;
  diff_stat?: string;
};

type GitCommitResponse = GitStatusResponse & {
  commit?: string;
  output?: string;
  after?: GitStatusResponse;
};

const LIFE_OS_API_BASE = "/life-api/life-os";

function lifeOsApi(path: string) {
  return `${LIFE_OS_API_BASE}${path}`;
}

function LifeOsChatPage() {
  const params = useParams();
  const workspaceSlug = paramValue(params?.workspaceSlug) || "life-os";
  const routeProjectId = paramValue(params?.projectId);
  const [provider, setProvider] = useState<AgentProvider>("codex_cli");
  const [projectId, setProjectId] = useState(routeProjectId);
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);
  const [threadId, setThreadId] = useState("");
  const [threadLoadKey, setThreadLoadKey] = useState("new-chat");
  const [initialMessages, setInitialMessages] = useState<ThreadMessageLike[]>([]);
  const [threads, setThreads] = useState<LifeOsChatThread[]>([]);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [historyError, setHistoryError] = useState("");
  const [lastRun, setLastRun] = useState<LifeOsChatRun | null>(null);
  const [lastError, setLastError] = useState("");
  const providerRef = useRef(provider);
  const projectIdRef = useRef(projectId);
  const threadIdRef = useRef(threadId);

  useEffect(() => {
    providerRef.current = provider;
  }, [provider]);

  useEffect(() => {
    if (routeProjectId) setProjectId(routeProjectId);
  }, [routeProjectId]);

  useEffect(() => {
    projectIdRef.current = projectId;
  }, [projectId]);

  useEffect(() => {
    threadIdRef.current = threadId;
  }, [threadId]);

  const refreshThreads = async () => {
    setHistoryError("");
    const response = await fetch(lifeOsApi("/chat/threads"), {
      headers: lifeOsAuthHeaders(),
    });
    const payload = (await response.json().catch(() => ({}))) as LifeOsChatThreadsResponse;
    if (!response.ok || payload.ok === false) {
      throw new Error(payload.error || `Life OS chat threads returned HTTP ${response.status}`);
    }
    setThreads(payload.threads || []);
  };

  const loadThread = async (nextThreadId: string) => {
    if (!nextThreadId) return;
    setLastError("");
    setHistoryError("");
    const response = await fetch(`${lifeOsApi("/chat/thread")}?thread_id=${encodeURIComponent(nextThreadId)}`, {
      headers: lifeOsAuthHeaders(),
    });
    const payload = (await response.json().catch(() => ({}))) as LifeOsChatThreadResponse;
    if (!response.ok || payload.ok === false || !payload.thread) {
      throw new Error(payload.error || `Life OS chat thread returned HTTP ${response.status}`);
    }
    const loadedThread = payload.thread;
    const messages = messagesToInitialThreadMessages(loadedThread.messages || []);
    threadIdRef.current = loadedThread.id || nextThreadId;
    setThreadId(loadedThread.id || nextThreadId);
    setProjectId(routeProjectId || loadedThread.projectId || "");
    setInitialMessages(messages);
    setThreadLoadKey(`${loadedThread.id || nextThreadId}:${loadedThread.updatedAt || messages.length}`);
    setLastRun((payload.runs || [])[0] || null);
  };

  const upsertThreadInHistory = (thread: LifeOsChatThread, run: LifeOsChatRun | null) => {
    if (!thread.id) return;
    const summary: LifeOsChatThread = {
      ...thread,
      lastMessage:
        thread.lastMessage ||
        [...(thread.messages || [])].reverse().find((message) => message.text)?.text?.slice(0, 240) ||
        "",
      latestRunId: run?.id || thread.latestRunId || "",
      latestRunStatus: run?.status || thread.latestRunStatus || "",
      messageCount: thread.messageCount ?? (thread.messages || []).length,
      updatedAt: thread.updatedAt || new Date().toISOString(),
    };
    setThreads((current) => {
      const withoutThread = current.filter((item) => item.id !== summary.id);
      return [summary, ...withoutThread].sort((left, right) => String(right.updatedAt || "").localeCompare(String(left.updatedAt || "")));
    });
  };

  const startNewThread = () => {
    threadIdRef.current = "";
    setThreadId("");
    setInitialMessages([]);
    setThreadLoadKey(`new-chat:${Date.now()}`);
    setLastRun(null);
    setLastError("");
  };

  useEffect(() => {
    let mounted = true;
    setHistoryLoading(true);
    refreshThreads()
      .catch((error: Error) => {
        if (mounted) setHistoryError(error.message);
      })
      .finally(() => {
        if (mounted) setHistoryLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, []);

  const handleThreadStarted = (thread: LifeOsChatThread, run: LifeOsChatRun | null) => {
    if (thread.id) {
      threadIdRef.current = thread.id;
      setThreadId(thread.id);
    }
    setLastRun(run);
    upsertThreadInHistory(thread, run);
  };

  const handleThreadGenerated = async (nextThreadId: string, run: LifeOsChatRun | null) => {
    if (nextThreadId) {
      threadIdRef.current = nextThreadId;
      setThreadId(nextThreadId);
    }
    setLastRun(run);
    try {
      await refreshThreads();
      if (nextThreadId) await loadThread(nextThreadId);
    } catch (error) {
      setHistoryError(error instanceof Error ? error.message : "Failed to refresh chat history");
    }
  };

  return (
    <div className="flex h-full min-h-0 flex-col bg-surface-1 text-primary">
      <PageHead title="Life OS Chat" />
      <header className="flex min-h-14 flex-shrink-0 items-center justify-between gap-3 border-b border-subtle px-4">
        <div className="flex min-w-0 items-center gap-2">
          <AppSidebarToggleButton />
          {!isSidebarOpen ? (
            <IconButton title="Open chat history" className="size-8" onClick={() => setIsSidebarOpen(true)}>
              <MessageSquareIcon className="size-4" />
            </IconButton>
          ) : null}
          <div className="min-w-0">
            <div className="truncate text-15 font-semibold">{routeProjectId ? "Project Chat" : "Life OS Chat"}</div>
            <div className="truncate text-12 text-secondary">
              {routeProjectId ? `/${workspaceSlug}/projects/${routeProjectId}/chat` : `/${workspaceSlug}/chat`}
            </div>
          </div>
        </div>
        <div className="flex flex-shrink-0 items-center gap-2">
          <select
            value={provider}
            onChange={(event) => setProvider(event.target.value as AgentProvider)}
            className="h-8 rounded-full border border-subtle bg-surface-1 px-3 text-12 outline-none focus:border-accent-primary"
            aria-label="Provider"
          >
            <option value="codex_cli">Codex</option>
            <option value="claude_code" disabled>
              Claude later
            </option>
          </select>
          <input
            value={projectId}
            onChange={(event) => setProjectId(event.target.value)}
            disabled={Boolean(routeProjectId)}
            placeholder="Project context"
            className="hidden h-8 w-40 rounded-full border border-subtle bg-surface-1 px-3 text-12 outline-none placeholder:text-tertiary focus:border-accent-primary disabled:cursor-not-allowed disabled:opacity-70 md:block"
            aria-label="Project context"
          />
        </div>
      </header>
      {lastError ? (
        <div className="border-b border-red-200 bg-red-50 px-4 py-2 text-12 text-red-700">{lastError}</div>
      ) : null}
      <div className="flex min-h-0 flex-1">
        <ChatHistoryPanel
          activeThreadId={threadId}
          error={historyError}
          isOpen={isSidebarOpen}
          loading={historyLoading}
          projectId={projectId}
          threads={threads}
          onClose={() => setIsSidebarOpen(false)}
          onNewThread={startNewThread}
          onSelectThread={(nextThreadId) => {
            loadThread(nextThreadId).catch((error: Error) => setHistoryError(error.message));
          }}
        />
        <ChatRuntimeSession
          key={threadLoadKey}
          initialMessages={initialMessages}
          lastRun={lastRun}
          onThreadGenerated={handleThreadGenerated}
          onThreadStarted={handleThreadStarted}
          projectIdRef={projectIdRef}
          providerRef={providerRef}
          threadId={threadId}
          threadIdRef={threadIdRef}
          setLastError={setLastError}
          projectId={projectId}
        />
      </div>
    </div>
  );
}

const ChatRuntimeSession: FC<{
  initialMessages: readonly ThreadMessageLike[];
  lastRun: LifeOsChatRun | null;
  onThreadGenerated: (threadId: string, run: LifeOsChatRun | null) => void;
  onThreadStarted: (thread: LifeOsChatThread, run: LifeOsChatRun | null) => void;
  projectIdRef: React.MutableRefObject<string>;
  providerRef: React.MutableRefObject<AgentProvider>;
  setLastError: (error: string) => void;
  threadId: string;
  threadIdRef: React.MutableRefObject<string>;
  projectId: string;
}> = ({ initialMessages, lastRun, onThreadGenerated, onThreadStarted, projectIdRef, providerRef, setLastError, threadId, threadIdRef, projectId }) => {
  const adapter = useMemo<ChatModelAdapter>(
    () => ({
      async *run({ messages, abortSignal }) {
        setLastError("");
        const prompt = latestUserText(messages);
        if (!prompt) return;
        const response = await fetch(lifeOsApi("/chat/start"), {
          method: "POST",
          headers: lifeOsAuthHeaders({ "Content-Type": "application/json" }),
          body: JSON.stringify({
            thread_id: threadIdRef.current || undefined,
            prompt,
            provider: providerRef.current,
            project_id: projectIdRef.current || undefined,
            sandbox: "workspace-write",
            execute_provider: true,
          }),
        });
        const payload = (await response.json().catch(() => ({}))) as LifeOsChatResponse;
        if (!response.ok || payload.ok === false) {
          const error = payload.error || `Life OS chat returned HTTP ${response.status}`;
          setLastError(error);
          throw new Error(error);
        }
        const nextThreadId = payload.thread?.id || "";
        if (nextThreadId) threadIdRef.current = nextThreadId;
        const nextRun = payload.run || null;
        if (payload.thread) onThreadStarted(payload.thread, nextRun);

        const completed = await waitForChatRun(nextThreadId, nextRun?.id || "", abortSignal);
        const completedRun = findRun(completed.runs || [], nextRun?.id || "") || nextRun;
        if (completedRun?.status === "failed") {
          const error = completedRun.error || "Life OS chat run failed";
          setLastError(error);
          throw new Error(error);
        }
        const assistantMessage = findAssistantMessageForRun(completed.thread?.messages || [], completedRun?.id || "");
        const assistantText = assistantMessage?.text || completedRun?.response || "";
        yield {
          content: [{ type: "text", text: assistantText }],
          metadata: {
            custom: {
              runId: completedRun?.id,
              promptPacketPath: payload.prompt_packet_path || completedRun?.promptPacketPath,
              provider: completedRun?.provider,
            },
          },
        };
        onThreadGenerated(nextThreadId, completedRun || null);
      },
    }),
    [onThreadGenerated, onThreadStarted, projectIdRef, providerRef, setLastError, threadIdRef]
  );
  const runtime = useLocalRuntime(adapter, { initialMessages, unstable_enableMessageQueue: true });

  return (
    <AssistantRuntimeProvider runtime={runtime}>
      <Thread run={lastRun} threadId={threadId} projectId={projectId} />
    </AssistantRuntimeProvider>
  );
};

const ChatHistoryPanel: FC<{
  activeThreadId: string;
  error: string;
  isOpen: boolean;
  loading: boolean;
  onClose: () => void;
  onNewThread: () => void;
  onSelectThread: (threadId: string) => void;
  projectId: string;
  threads: LifeOsChatThread[];
}> = ({ activeThreadId, error, isOpen, loading, onClose, onNewThread, onSelectThread, projectId, threads }) => {
  const visibleThreads = projectId ? threads.filter((thread) => thread.projectId === projectId) : threads;
  return (
    <>
      {isOpen ? <button type="button" aria-label="Close navigation overlay" className="fixed inset-0 z-30 bg-black/20 sm:hidden" onClick={onClose} /> : null}
      <aside
        className={cn(
          "z-40 flex-shrink-0 overflow-hidden border-r border-subtle bg-surface-1 shadow-xl transition-[width,opacity,transform] duration-200 ease-out sm:shadow-none",
          "fixed inset-y-0 left-0 flex sm:relative sm:inset-auto",
          isOpen ? "w-72 translate-x-0 opacity-100" : "w-0 -translate-x-full opacity-0 pointer-events-none sm:translate-x-0"
        )}
      >
        <div className="flex h-full w-72 flex-shrink-0 flex-col">
          <div className="flex min-h-12 items-center justify-between gap-2 border-b border-subtle px-3">
            <div className="flex min-w-0 items-center gap-2 text-13 font-medium">
              <MessageSquareIcon className="size-4 text-secondary" />
              <span className="truncate">Chat history</span>
            </div>
            <div className="flex items-center gap-1">
              <IconButton title="New chat" className="size-8" onClick={onNewThread}>
                <PlusIcon className="size-4" />
              </IconButton>
              <IconButton title="Close chat history" className="size-8" onClick={onClose}>
                <XIcon className="size-4" />
              </IconButton>
            </div>
          </div>
          {error ? <div className="border-b border-red-200 bg-red-50 px-3 py-2 text-11 text-red-700">{error}</div> : null}
          <div className="min-h-0 flex-1 overflow-y-auto p-2">
            {loading ? <div className="px-2 py-3 text-12 text-tertiary">Loading history...</div> : null}
            {!loading && visibleThreads.length === 0 ? <div className="px-2 py-3 text-12 text-tertiary">No saved chats yet.</div> : null}
            <div className="flex flex-col gap-1">
              {visibleThreads.map((thread) => {
                const id = thread.id || "";
                const active = id && id === activeThreadId;
                return (
                  <button
                    key={id || thread.title}
                    type="button"
                    onClick={() => id && onSelectThread(id)}
                    className={cn(
                      "w-full rounded-lg px-3 py-2 text-left transition-colors hover:bg-surface-2",
                      active ? "bg-surface-2 text-primary" : "text-secondary"
                    )}
                  >
                    <div className="flex min-w-0 items-center justify-between gap-2">
                      <span className="truncate text-13 font-medium">{thread.title || "Untitled chat"}</span>
                      <div className="flex flex-shrink-0 items-center gap-1">
                        {thread.latestRunStatus === "running" ? (
                          <span className="rounded-full bg-blue-500/10 px-1.5 py-0.5 text-10 text-blue-500">running</span>
                        ) : null}
                        {thread.latestRunStatus === "failed" ? (
                          <span className="rounded-full bg-red-500/10 px-1.5 py-0.5 text-10 text-red-500">failed</span>
                        ) : null}
                        <span className="text-10 text-tertiary">{thread.messageCount || 0}</span>
                      </div>
                    </div>
                    {thread.lastMessage ? <div className="mt-1 line-clamp-2 text-11 leading-4 text-tertiary">{thread.lastMessage}</div> : null}
                  </button>
                );
              })}
            </div>
          </div>
          <GitCommitPanel />
        </div>
      </aside>
    </>
  );
};

function GitCommitPanel() {
  const [repoId, setRepoId] = useState("plane");
  const [message, setMessage] = useState("");
  const [status, setStatus] = useState<GitStatusResponse | null>(null);
  const [result, setResult] = useState<GitCommitResponse | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const refreshStatus = async () => {
    setLoading(true);
    setError("");
    setResult(null);
    try {
      const payload = await lifeOsPost<GitStatusResponse>(lifeOsApi("/git/status"), { repo_id: repoId });
      setStatus(payload);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Git status failed");
    } finally {
      setLoading(false);
    }
  };

  const commit = async () => {
    setLoading(true);
    setError("");
    try {
      const payload = await lifeOsPost<GitCommitResponse>(lifeOsApi("/git/commit"), { repo_id: repoId, message, confirm: true });
      setResult(payload);
      setStatus(payload.after || null);
      setMessage("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Git commit failed");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="border-t border-subtle p-3">
      <div className="mb-2 flex items-center gap-2 text-12 font-medium text-primary">
        <GitBranchIcon className="size-4 text-secondary" />
        Git commit
      </div>
      <div className="grid gap-2">
        <select
          value={repoId}
          onChange={(event) => setRepoId(event.target.value)}
          className="h-8 rounded border border-subtle bg-surface-1 px-2 text-12 outline-none focus:border-accent-primary"
        >
          <option value="plane">Plane UI</option>
          <option value="life-os">Life OS core</option>
        </select>
        <div className="text-10 leading-4 text-tertiary">Commit stages all changed files in the selected repo.</div>
        <input
          value={message}
          onChange={(event) => setMessage(event.target.value)}
          placeholder="Commit message"
          className="h-8 rounded border border-subtle bg-surface-1 px-2 text-12 outline-none placeholder:text-tertiary focus:border-accent-primary"
        />
        <div className="flex gap-2">
          <button type="button" onClick={refreshStatus} className="h-8 flex-1 rounded border border-subtle px-2 text-12 hover:bg-surface-2" disabled={loading}>
            Preview
          </button>
          <button
            type="button"
            onClick={commit}
            className="h-8 flex-1 rounded bg-accent-primary px-2 text-12 font-medium text-on-color hover:bg-accent-primary-hover disabled:cursor-not-allowed disabled:opacity-60"
            disabled={loading || message.trim().length < 8 || !status?.status?.trim()}
          >
            Commit
          </button>
        </div>
      </div>
      {status?.status ? <pre className="mt-2 max-h-24 overflow-auto whitespace-pre-wrap rounded bg-surface-2 p-2 text-10 leading-4 text-secondary">{status.status}</pre> : null}
      {result?.commit ? <div className="mt-2 rounded bg-green-500/10 px-2 py-1 text-11 text-green-600">Committed {result.commit}</div> : null}
      {error ? <div className="mt-2 rounded bg-red-500/10 px-2 py-1 text-11 text-red-600">{error}</div> : null}
    </div>
  );
}

const Thread: FC<{ run: LifeOsChatRun | null; threadId: string; projectId: string }> = ({ run, threadId, projectId }) => (
  <ThreadPrimitive.Root
    className="aui-root aui-thread-root flex min-h-0 flex-1 flex-col bg-surface-1"
    style={
      {
        "--thread-max-width": "44rem",
        "--composer-radius": "24px",
        "--composer-padding": "10px",
      } as React.CSSProperties
    }
  >
    <ThreadPrimitive.Viewport
      turnAnchor="top"
      data-slot="aui_thread-viewport"
      className="relative flex min-h-0 flex-1 flex-col overflow-y-auto scroll-smooth"
    >
      <div className="mx-auto flex w-full max-w-[var(--thread-max-width)] flex-1 flex-col px-4 pt-4">
        <AuiIf condition={(state) => state.thread.isEmpty}>
          <ThreadWelcome projectId={projectId} />
        </AuiIf>

        <div data-slot="aui_message-group" className="mb-10 flex flex-col gap-y-8 empty:hidden">
          <ThreadPrimitive.Messages>{() => <ThreadMessage />}</ThreadPrimitive.Messages>
        </div>

        <ThreadPrimitive.ViewportFooter className="aui-thread-viewport-footer sticky bottom-0 mt-auto flex flex-col gap-3 overflow-visible rounded-t-[var(--composer-radius)] bg-surface-1 pb-4 md:pb-6">
          <ThreadScrollToBottom />
          <RunTrace run={run} threadId={threadId} />
          <Composer />
        </ThreadPrimitive.ViewportFooter>
      </div>
    </ThreadPrimitive.Viewport>
  </ThreadPrimitive.Root>
);

const ThreadWelcome: FC<{ projectId: string }> = ({ projectId }) => (
  <div className="aui-thread-welcome-root my-auto flex grow flex-col">
    <div className="aui-thread-welcome-center flex w-full grow flex-col items-center justify-center">
      <div className="aui-thread-welcome-message flex w-full flex-col justify-center px-1">
        <h1 className="aui-thread-welcome-message-inner text-24 font-semibold tracking-normal text-primary">
          {projectId ? "Ask this project" : "Ask Life OS"}
        </h1>
        <p className="aui-thread-welcome-message-inner mt-2 max-w-xl text-16 leading-7 text-secondary">
          {projectId
            ? "Use project wiki, tasks, skills, personal notes, and previous runs without leaving the project."
            : "Ask a question, hand Codex a small repo task, or explore project context without first creating a ticket."}
        </p>
      </div>
    </div>
    <div className="aui-thread-welcome-suggestions grid w-full gap-2 pb-4 md:grid-cols-2">
      {(projectId ? projectSuggestions(projectId) : globalSuggestions()).map((prompt) => (
        <ThreadSuggestion key={prompt} prompt={prompt} />
      ))}
    </div>
  </div>
);

const ThreadSuggestion: FC<{ prompt: string }> = ({ prompt }) => (
  <ThreadPrimitive.Suggestion prompt={prompt} send asChild>
    <button
      type="button"
      className="aui-thread-welcome-suggestion flex min-h-12 items-start justify-start rounded-3xl border border-subtle bg-surface-1 px-4 py-3 text-left text-13 leading-5 text-primary transition-colors hover:bg-surface-2"
    >
      {prompt}
    </button>
  </ThreadPrimitive.Suggestion>
);

const ThreadMessage: FC = () => {
  const role = useAuiState((state) => state.message.role);
  const isEditing = useAuiState((state) => state.message.composer.isEditing);

  if (isEditing) return <EditComposer />;
  if (role === "user") return <UserMessage />;
  return <AssistantMessage />;
};

const AssistantMessage: FC = () => (
  <MessagePrimitive.Root
    data-slot="aui_assistant-message-root"
    data-role="assistant"
    className="aui-assistant-message-root relative px-2"
  >
    <div
      data-slot="aui_assistant-message-content"
      className="aui-assistant-message-content break-words px-2 text-14 leading-7 text-primary [contain-intrinsic-size:auto_24px] [content-visibility:auto]"
    >
      <MessagePrimitive.Parts>
        {({ part }) => {
          if (part.type === "text") return <MarkdownLikeText />;
          return null;
        }}
      </MessagePrimitive.Parts>
      <MessagePrimitive.If hasContent={false}>
        <span className="text-secondary">Codex is working...</span>
      </MessagePrimitive.If>
      <MessageError />
    </div>
    <div data-slot="aui_assistant-message-footer" className="ms-2 mt-1 flex min-h-7 items-center">
      <BranchPicker />
      <AssistantActionBar />
    </div>
  </MessagePrimitive.Root>
);

const UserMessage: FC = () => (
  <MessagePrimitive.Root
    data-slot="aui_user-message-root"
    data-role="user"
    className="aui-user-message-root grid auto-rows-auto grid-cols-[minmax(72px,1fr)_auto] content-start gap-y-2 px-2"
  >
    <div className="aui-user-message-content-wrapper relative col-start-2 min-w-0">
      <div className="aui-user-message-content peer max-w-[min(36rem,85vw)] rounded-2xl bg-surface-2 px-4 py-2.5 text-14 leading-6 text-primary empty:hidden">
        <MessagePrimitive.Parts>
          {({ part }) => {
            if (part.type === "text") return <PlainTextPart />;
            return null;
          }}
        </MessagePrimitive.Parts>
      </div>
      <div className="aui-user-action-bar-wrapper absolute start-0 top-1/2 -translate-x-full -translate-y-1/2 pe-2 peer-empty:hidden">
        <UserActionBar />
      </div>
    </div>
    <BranchPicker data-slot="aui_user-branch-picker" className="col-span-full col-start-1 row-start-3 -me-1 justify-end" />
  </MessagePrimitive.Root>
);

const Composer: FC = () => (
  <ComposerPrimitive.Root className="aui-composer-root relative flex w-full flex-col">
    <div
      data-slot="aui_composer-shell"
      className="aui-composer-shell flex w-full flex-col gap-2 rounded-[var(--composer-radius)] border border-subtle bg-surface-1 p-[var(--composer-padding)] shadow-sm transition-shadow focus-within:border-accent-primary focus-within:ring-2 focus-within:ring-accent-primary/20"
    >
      <ComposerPrimitive.Input
        placeholder="Send a message..."
        className="aui-composer-input max-h-36 min-h-10 w-full resize-none bg-transparent px-2 py-1 text-14 leading-6 outline-none placeholder:text-tertiary"
        rows={1}
        aria-label="Message input"
      />
      <div className="aui-composer-action-wrapper flex items-center justify-between">
        <div className="flex items-center gap-2 text-11 text-tertiary">
          <FileTextIcon className="size-3.5" />
          <span>PromptPacket + transcript are saved for each run</span>
        </div>
        <AuiIf condition={(state) => !state.thread.isRunning}>
          <ComposerPrimitive.Send asChild>
            <IconButton title="Send message" className="size-8 rounded-full bg-accent-primary text-on-color hover:bg-accent-primary-hover">
              <ArrowUpIcon className="size-4" />
            </IconButton>
          </ComposerPrimitive.Send>
        </AuiIf>
        <AuiIf condition={(state) => state.thread.isRunning}>
          <ComposerPrimitive.Cancel asChild>
            <IconButton title="Stop generating" className="size-8 rounded-full bg-accent-primary text-on-color">
              <SquareIcon className="size-3 fill-current" />
            </IconButton>
          </ComposerPrimitive.Cancel>
        </AuiIf>
      </div>
    </div>
  </ComposerPrimitive.Root>
);

const ThreadScrollToBottom: FC = () => (
  <ThreadPrimitive.ScrollToBottom asChild>
    <IconButton
      title="Scroll to bottom"
      className="aui-thread-scroll-to-bottom absolute -top-12 z-10 self-center rounded-full border border-subtle bg-surface-1 p-3 text-secondary shadow-sm hover:bg-surface-2 disabled:invisible"
    >
      <ArrowDownIcon className="size-4" />
    </IconButton>
  </ThreadPrimitive.ScrollToBottom>
);

const AssistantActionBar: FC = () => (
  <ActionBarPrimitive.Root
    hideWhenRunning
    autohide="not-last"
    className="aui-assistant-action-bar-root -ms-1 flex gap-1 text-tertiary"
  >
    <ActionBarPrimitive.Copy asChild>
      <IconButton title="Copy">
        <AuiIf condition={(state) => state.message.isCopied}>
          <CheckIcon className="size-4" />
        </AuiIf>
        <AuiIf condition={(state) => !state.message.isCopied}>
          <CopyIcon className="size-4" />
        </AuiIf>
      </IconButton>
    </ActionBarPrimitive.Copy>
    <ActionBarPrimitive.Reload asChild>
      <IconButton title="Refresh">
        <RefreshCwIcon className="size-4" />
      </IconButton>
    </ActionBarPrimitive.Reload>
  </ActionBarPrimitive.Root>
);

const UserActionBar: FC = () => (
  <ActionBarPrimitive.Root hideWhenRunning autohide="not-last" className="aui-user-action-bar-root flex flex-col items-end">
    <ActionBarPrimitive.Edit asChild>
      <IconButton title="Edit" className="p-3">
        <PencilIcon className="size-4" />
      </IconButton>
    </ActionBarPrimitive.Edit>
  </ActionBarPrimitive.Root>
);

const EditComposer: FC = () => (
  <MessagePrimitive.Root data-slot="aui_edit-composer-wrapper" className="flex flex-col px-2">
    <ComposerPrimitive.Root className="aui-edit-composer-root ms-auto flex w-full max-w-[85%] flex-col rounded-2xl bg-surface-2">
      <ComposerPrimitive.Input
        className="aui-edit-composer-input min-h-14 w-full resize-none bg-transparent p-4 text-14 leading-6 text-primary outline-none"
      />
      <div className="aui-edit-composer-footer mx-3 mb-3 flex items-center gap-2 self-end">
        <ComposerPrimitive.Cancel asChild>
          <button type="button" className="rounded px-3 py-1.5 text-13 text-secondary hover:bg-surface-1">
            Cancel
          </button>
        </ComposerPrimitive.Cancel>
        <ComposerPrimitive.Send asChild>
          <button type="button" className="rounded bg-accent-primary px-3 py-1.5 text-13 text-on-color hover:bg-accent-primary-hover">
            Update
          </button>
        </ComposerPrimitive.Send>
      </div>
    </ComposerPrimitive.Root>
  </MessagePrimitive.Root>
);

const BranchPicker: FC<BranchPickerPrimitive.Root.Props> = ({ className, ...rest }) => (
  <BranchPickerPrimitive.Root
    hideWhenSingleBranch
    className={cn("aui-branch-picker-root -ms-2 me-2 inline-flex items-center text-11 text-tertiary", className)}
    {...rest}
  >
    <BranchPickerPrimitive.Previous asChild>
      <IconButton title="Previous">
        <ChevronLeftIcon className="size-4" />
      </IconButton>
    </BranchPickerPrimitive.Previous>
    <span className="aui-branch-picker-state font-medium">
      <BranchPickerPrimitive.Number /> / <BranchPickerPrimitive.Count />
    </span>
    <BranchPickerPrimitive.Next asChild>
      <IconButton title="Next">
        <ChevronRightIcon className="size-4" />
      </IconButton>
    </BranchPickerPrimitive.Next>
  </BranchPickerPrimitive.Root>
);

const MessageError: FC = () => (
  <MessagePrimitive.Error>
    <ErrorPrimitive.Root className="aui-message-error-root mt-2 rounded border border-red-200 bg-red-50 p-3 text-13 text-red-700">
      <ErrorPrimitive.Message className="aui-message-error-message line-clamp-2" />
    </ErrorPrimitive.Root>
  </MessagePrimitive.Error>
);

const MarkdownLikeText: FC = () => {
  const text = useAuiState((state) => (state.part.type === "text" ? state.part.text : ""));
  return <div className="break-words text-14 leading-7 text-primary">{renderMarkdownBlocks(text)}</div>;
};

const PlainTextPart: FC = () => (
  <MessagePartPrimitive.Text component="span" className="whitespace-pre-wrap break-words" />
);

function RunTrace({ run, threadId }: { run: LifeOsChatRun | null; threadId: string }) {
  const [currentRun, setCurrentRun] = useState<LifeOsChatRun | null>(run);
  useEffect(() => {
    setCurrentRun(run);
  }, [run]);

  useEffect(() => {
    if (!threadId || !currentRun?.id) return;
    let stopped = false;
    const poll = async () => {
      try {
        const payload = await loadChatThread(threadId);
        const nextRun = findRun(payload.runs || [], currentRun.id || "");
        if (!stopped && nextRun) setCurrentRun(nextRun);
      } catch {
        // Keep the last known trace visible; the main message path reports errors.
      }
    };
    void poll();
    if (currentRun.status === "completed" || currentRun.status === "failed") return;
    const interval = window.setInterval(() => void poll(), 1400);
    return () => {
      stopped = true;
      window.clearInterval(interval);
    };
  }, [threadId, currentRun?.id, currentRun?.status]);

  const visibleRun = currentRun || run;
  if (!visibleRun && !threadId) return null;
  const events = visibleRun?.events || [];
  return (
    <details className="rounded-2xl border border-subtle bg-surface-2 px-3 py-2 text-11 text-secondary">
      <summary className="cursor-pointer select-none text-primary">
        {visibleRun?.status === "completed" ? "Run completed" : visibleRun?.status || "Thread ready"}
        {visibleRun?.intent ? ` · ${visibleRun.intent}` : ""}
        {events.length ? ` · ${events.length} events` : ""}
      </summary>
      <div className="mt-2 grid gap-1">
        <RunMeta label="Thread" value={threadId || "_"} />
        <RunMeta label="Run" value={visibleRun?.id || "_"} />
        <RunMeta label="PromptPacket" value={visibleRun?.promptPacketPath || "_"} />
        <RunMeta label="Transcript" value={visibleRun?.logPath || "_"} />
        {events.slice(-8).map((event) => (
          <div key={event.id || `${event.event}-${event.createdAt}`} className="mt-1 rounded bg-surface-1 px-2 py-1">
            <div className="font-medium text-tertiary">{event.phase || event.event || "event"}</div>
            <div className="whitespace-pre-wrap break-words">{compactTraceText(event.message || event.text || "")}</div>
          </div>
        ))}
      </div>
    </details>
  );
}

function RunMeta({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <span className="text-tertiary">{label}: </span>
      <span className="break-all text-secondary">{value}</span>
    </div>
  );
}

function IconButton({
  children,
  className,
  title,
  ...props
}: {
  children: ReactNode;
  className?: string;
  title: string;
} & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      className={cn(
        "inline-flex size-7 items-center justify-center rounded-full text-tertiary transition-colors hover:bg-surface-2 hover:text-primary disabled:cursor-not-allowed disabled:opacity-50",
        className
      )}
      {...props}
    >
      {children}
    </button>
  );
}

function latestUserText(messages: readonly ThreadMessage[]) {
  const latest = [...messages].reverse().find((message) => message.role === "user");
  if (!latest) return "";
  return latest.content
    .map((part) => (part.type === "text" ? part.text : ""))
    .join("")
    .trim();
}

function paramValue(value: string | string[] | undefined) {
  if (Array.isArray(value)) return value[0] || "";
  return value || "";
}

function globalSuggestions() {
  return [
    "Summarize what changed in Life OS today.",
    "What should I do next across my active projects?",
    "Find related wiki notes and make a compact answer.",
    "Create a small implementation plan for a Life OS improvement.",
  ];
}

function projectSuggestions(projectId: string) {
  if (!projectId) return globalSuggestions();
  return [
    "Summarize this project from wiki, tasks, skills, and recent runs.",
    "What should I do next in this project?",
    "Review the latest Codex run and tell me what should be saved.",
    "Create a small implementation plan for this project improvement.",
  ];
}

async function lifeOsPost<T>(path: string, payload: Record<string, unknown>): Promise<T> {
  const response = await fetch(path, {
    method: "POST",
    headers: lifeOsAuthHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify(payload),
  });
  const result = (await response.json().catch(() => ({}))) as T & { ok?: boolean; error?: string };
  if (!response.ok || result.ok === false) throw new Error(result.error || `Life OS returned HTTP ${response.status}`);
  return result as T;
}

async function loadChatThread(threadId: string, abortSignal?: AbortSignal): Promise<LifeOsChatThreadResponse> {
  const response = await fetch(`${lifeOsApi("/chat/thread")}?thread_id=${encodeURIComponent(threadId)}`, {
    headers: lifeOsAuthHeaders(),
    signal: abortSignal,
  });
  const payload = (await response.json().catch(() => ({}))) as LifeOsChatThreadResponse;
  if (!response.ok || payload.ok === false || !payload.thread) {
    throw new Error(payload.error || `Life OS chat thread returned HTTP ${response.status}`);
  }
  return payload;
}

function compactTraceText(value: string) {
  const text = String(value || "").trim();
  return text.length > 700 ? `${text.slice(0, 700)}...` : text || "_";
}

async function waitForChatRun(threadId: string, runId: string, abortSignal?: AbortSignal): Promise<LifeOsChatThreadResponse> {
  if (!threadId) throw new Error("Life OS chat did not return a thread id");
  if (abortSignal?.aborted) throw abortError();
  const payload = await loadChatThread(threadId, abortSignal);
  const run = findRun(payload.runs || [], runId) || (payload.runs || [])[0];
  if (!runId || run?.status === "completed" || run?.status === "failed") return payload;
  await delay(2500, abortSignal);
  return waitForChatRun(threadId, runId, abortSignal);
}

function findRun(runs: readonly LifeOsChatRun[], runId: string) {
  if (!runId) return runs[0] || null;
  return runs.find((run) => run.id === runId) || null;
}

function findAssistantMessageForRun(messages: readonly LifeOsChatMessage[], runId: string) {
  const assistantMessages = messages.filter((message) => message.role === "assistant");
  if (runId) {
    const matching = [...assistantMessages].reverse().find((message) => message.runId === runId);
    if (matching) return matching;
  }
  return assistantMessages[assistantMessages.length - 1] || null;
}

function delay(ms: number, abortSignal?: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    if (abortSignal?.aborted) {
      reject(abortError());
      return;
    }
    const timeout = window.setTimeout(resolve, ms);
    abortSignal?.addEventListener(
      "abort",
      () => {
        window.clearTimeout(timeout);
        reject(abortError());
      },
      { once: true }
    );
  });
}

function abortError() {
  return new DOMException("Chat run was aborted", "AbortError");
}

function messagesToInitialThreadMessages(messages: readonly LifeOsChatMessage[]): ThreadMessageLike[] {
  return messages
    .filter((message) => message.role === "assistant" || message.role === "user" || message.role === "system")
    .map((message) => {
      const role = message.role || "assistant";
      const nextMessage: ThreadMessageLike = {
        id: message.id,
        role,
        content: [{ type: "text" as const, text: message.text || "" }],
        createdAt: parseDate(message.createdAt),
        ...(role === "assistant" ? { status: { type: "complete" as const, reason: "stop" as const } } : {}),
        metadata: {
          custom: {
            provider: message.provider,
            runId: message.runId,
          },
        },
      };
      return nextMessage;
    });
}

function parseDate(value?: string) {
  if (!value) return undefined;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? undefined : parsed;
}

function renderMarkdownBlocks(text: string): ReactNode[] {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const nodes: ReactNode[] = [];
  let index = 0;

  while (index < lines.length) {
    const line = lines[index] || "";
    if (!line.trim()) {
      index += 1;
      continue;
    }

    const fence = line.match(/^```(\w+)?\s*$/);
    if (fence) {
      const codeLines: string[] = [];
      index += 1;
      while (index < lines.length && !/^```\s*$/.test(lines[index] || "")) {
        codeLines.push(lines[index] || "");
        index += 1;
      }
      if (index < lines.length) index += 1;
      nodes.push(
        <pre key={`code-${index}`} className="mb-3 overflow-x-auto rounded-lg border border-subtle bg-surface-2 p-3 text-12 leading-5 text-primary last:mb-0">
          <code>{codeLines.join("\n")}</code>
        </pre>
      );
      continue;
    }

    const heading = line.match(/^(#{1,3})\s+(.+)$/);
    if (heading) {
      const level = heading[1].length;
      const content = renderInlineMarkdown(heading[2], `heading-${index}`);
      if (level === 1) {
        nodes.push(<h1 key={`h1-${index}`} className="mb-3 mt-5 text-22 font-semibold leading-8 text-primary first:mt-0">{content}</h1>);
      } else if (level === 2) {
        nodes.push(<h2 key={`h2-${index}`} className="mb-2 mt-5 text-18 font-semibold leading-7 text-primary first:mt-0">{content}</h2>);
      } else {
        nodes.push(<h3 key={`h3-${index}`} className="mb-2 mt-4 text-15 font-semibold leading-6 text-primary first:mt-0">{content}</h3>);
      }
      index += 1;
      continue;
    }

    if (/^\s*[-*]\s+/.test(line)) {
      const items: ReactNode[] = [];
      while (index < lines.length && /^\s*[-*]\s+/.test(lines[index] || "")) {
        const item = (lines[index] || "").replace(/^\s*[-*]\s+/, "");
        items.push(<li key={`ul-li-${index}`} className="pl-1">{renderInlineMarkdown(item, `ul-${index}`)}</li>);
        index += 1;
      }
      nodes.push(<ul key={`ul-${index}`} className="mb-3 list-disc space-y-1 pl-5 last:mb-0">{items}</ul>);
      continue;
    }

    if (/^\s*\d+\.\s+/.test(line)) {
      const items: ReactNode[] = [];
      while (index < lines.length && /^\s*\d+\.\s+/.test(lines[index] || "")) {
        const item = (lines[index] || "").replace(/^\s*\d+\.\s+/, "");
        items.push(<li key={`ol-li-${index}`} className="pl-1">{renderInlineMarkdown(item, `ol-${index}`)}</li>);
        index += 1;
      }
      nodes.push(<ol key={`ol-${index}`} className="mb-3 list-decimal space-y-1 pl-5 last:mb-0">{items}</ol>);
      continue;
    }

    if (/^>\s?/.test(line)) {
      const quoteLines: string[] = [];
      while (index < lines.length && /^>\s?/.test(lines[index] || "")) {
        quoteLines.push((lines[index] || "").replace(/^>\s?/, ""));
        index += 1;
      }
      nodes.push(
        <blockquote key={`quote-${index}`} className="mb-3 border-l-2 border-subtle pl-3 text-secondary last:mb-0">
          {renderInlineMarkdown(quoteLines.join(" "), `quote-${index}`)}
        </blockquote>
      );
      continue;
    }

    const paragraphLines: string[] = [];
    while (
      index < lines.length &&
      (lines[index] || "").trim() &&
      !(lines[index] || "").startsWith("```") &&
      !/^(#{1,3})\s+/.test(lines[index] || "") &&
      !/^\s*[-*]\s+/.test(lines[index] || "") &&
      !/^\s*\d+\.\s+/.test(lines[index] || "") &&
      !/^>\s?/.test(lines[index] || "")
    ) {
      paragraphLines.push((lines[index] || "").trim());
      index += 1;
    }
    nodes.push(<p key={`p-${index}`} className="mb-3 last:mb-0">{renderInlineMarkdown(paragraphLines.join(" "), `p-${index}`)}</p>);
  }

  return nodes;
}

function renderInlineMarkdown(value: string, keyPrefix: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  const pattern = /(`[^`]+`|\*\*[^*]+\*\*|\[[^\]]+\]\(([^)\s]+)\))/g;
  let cursor = 0;
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(value))) {
    if (match.index > cursor) nodes.push(value.slice(cursor, match.index));
    const token = match[0];
    const key = `${keyPrefix}-${match.index}`;
    if (token.startsWith("`")) {
      nodes.push(<code key={key} className="rounded bg-surface-2 px-1 py-0.5 text-13 text-primary">{token.slice(1, -1)}</code>);
    } else if (token.startsWith("**")) {
      nodes.push(<strong key={key} className="font-semibold text-primary">{token.slice(2, -2)}</strong>);
    } else {
      const link = token.match(/^\[([^\]]+)\]\(([^)\s]+)\)$/);
      const href = link?.[2] || "";
      if (link && safeMarkdownHref(href)) {
        nodes.push(
          <a key={key} className="text-accent-primary underline-offset-2 hover:underline" href={href} rel="noreferrer" target="_blank">
            {link[1]}
          </a>
        );
      } else {
        nodes.push(token);
      }
    }
    cursor = match.index + token.length;
  }

  if (cursor < value.length) nodes.push(value.slice(cursor));
  return nodes;
}

function safeMarkdownHref(href: string) {
  return /^(https?:|mailto:|\/)/i.test(href);
}

export default observer(LifeOsChatPage);
