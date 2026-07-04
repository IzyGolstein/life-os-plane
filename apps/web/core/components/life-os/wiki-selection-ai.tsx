import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { LoaderCircle, MessageSquare, Send, Sparkles, ThumbsDown, ThumbsUp, X } from "lucide-react";
// plane imports
import type { EditorRefApi } from "@plane/editor";
import { lifeOsAuthHeaders, lifeOsTenantId } from "@/helpers/life-os-auth.helper";

type Props = {
  editorRef: EditorRefApi | null;
  enabled: boolean;
  pageId: string;
};

type PanelMode = "trigger" | "chat";
type DepthMode = "instant" | "minute" | "deep";

type AssistantState = {
  panel: PanelMode;
  left: number;
  top: number;
  selectedText: string;
  selectionAnchor: string;
  depth: DepthMode;
  draft: string;
  messages: ChatMessage[];
  error: string;
  isLoading: boolean;
};

type ChatMessage = {
  id: string;
  role: "user" | "agent";
  text: string;
  html?: string;
  runPath?: string;
  error?: boolean;
};

type FeedbackChoice = "like" | "dislike";

type MessageFeedbackState = {
  choice?: FeedbackChoice;
  note: string;
  isOpen: boolean;
  status: "idle" | "saving" | "saved" | "error";
  error: string;
  candidateId: string;
};

type WikiThreadSummary = {
  id: string;
  selectionText: string;
  selectionAnchor: string;
  messageCount: number;
  updatedAt: string;
  lastMessage: string;
};

type ThreadRangeIndex = {
  thread: WikiThreadSummary;
  ranges: Range[];
};

type ThreadMarker = {
  id: string;
  thread: WikiThreadSummary;
  left: number;
  top: number;
  width: number;
  height: number;
};

type AgentContextPreview = {
  contextProfile: string;
  skills: AgentContextSkill[];
  markdown: AgentContextMarkdown[];
  selectedProjectFiles: AgentContextFile[];
  availableProjectFiles: AgentContextFile[];
  projectFilesMode: string;
};

type AgentContextSkill = {
  id: string;
  name: string;
  localPath: string;
};

type AgentContextMarkdown = {
  path: string;
  reason: string;
};

type AgentContextFile = {
  id: string;
  filename: string;
};

const CHAT_WIDTH = 480;
const CHAT_HEIGHT = 620;
const TRIGGER_WIDTH = 142;
const TRIGGER_HEIGHT = 36;
const HIGHLIGHT_NAME = "life-os-agent-thread";
const LIFE_OS_PROJECT_ID = "life-os-plane";
const LIFE_OS_API_BASE = "/life-api/life-os";
const DEPTH_OPTIONS: { id: DepthMode; label: string; description: string }[] = [
  { id: "instant", label: "Instant", description: "Quick direct answer" },
  { id: "minute", label: "1 min", description: "Think briefly before answering" },
  { id: "deep", label: "Deep", description: "Fuller reasoning" },
];

function lifeOsApi(path: string) {
  return `${LIFE_OS_API_BASE}${path}`;
}

export function LifeOsWikiSelectionAI(props: Props) {
  const { editorRef, enabled, pageId } = props;
  const popoverRef = useRef<HTMLDivElement>(null);
  const messagesRef = useRef<HTMLDivElement>(null);
  const threadRequestRef = useRef(0);
  const submitRequestRef = useRef(0);
  const highlightRangesRef = useRef<ThreadRangeIndex[]>([]);
  const [assistant, setAssistant] = useState<AssistantState | null>(null);
  const [threads, setThreads] = useState<WikiThreadSummary[]>([]);
  const [markers, setMarkers] = useState<ThreadMarker[]>([]);
  const [contextPreview, setContextPreview] = useState<AgentContextPreview | null>(null);
  const [contextError, setContextError] = useState("");
  const [isContextLoading, setIsContextLoading] = useState(false);
  const [messageFeedback, setMessageFeedback] = useState<Record<string, MessageFeedbackState>>({});

  const close = useCallback(() => {
    setAssistant(null);
    setContextPreview(null);
    setContextError("");
    setMessageFeedback({});
  }, []);

  const refreshThreads = useCallback(async () => {
    if (!enabled || !pageId) return;
    try {
      const params = new URLSearchParams({ page_id: pageId });
      const response = await fetch(`${lifeOsApi("/wiki-agent/threads")}?${params.toString()}`, {
        headers: lifeOsAuthHeaders(),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data?.error || `HTTP ${response.status}`);
      setThreads(mapThreadSummaries(data?.threads));
    } catch {
      setThreads([]);
    }
  }, [enabled, pageId]);

  useEffect(() => {
    void refreshThreads();
  }, [refreshThreads]);

  const openPanelForSelection = useCallback(
    (
      selectedText: string,
      rect: DOMRect | Pick<DOMRect, "left" | "right" | "bottom">,
      panel: PanelMode,
      selectionAnchor = ""
    ) => {
      const width = panel === "chat" ? CHAT_WIDTH : TRIGGER_WIDTH;
      const height = panel === "chat" ? CHAT_HEIGHT : TRIGGER_HEIGHT;
      const left = clamp(
        rect.left + Math.max(0, rect.right - rect.left) / 2 - width / 2,
        12,
        window.innerWidth - width - 12
      );
      const top = clamp(rect.bottom + 8, 12, Math.max(12, window.innerHeight - height - 12));
      setAssistant({
        panel,
        left,
        top,
        selectedText: selectedText.slice(0, 4000),
        selectionAnchor,
        depth: "instant",
        draft: "",
        messages: [],
        error: "",
        isLoading: false,
      });
    },
    []
  );

  const updateFromSelection = useCallback(() => {
    if (!enabled || !editorRef) return;
    const selection = window.getSelection();
    if (!selection || selection.rangeCount === 0 || selection.isCollapsed) return;
    const activeElement = document.activeElement;
    if (activeElement && popoverRef.current?.contains(activeElement)) return;
    const anchorNode = selection.anchorNode;
    const pageContainer = document.getElementById("page-content-container");
    if (!anchorNode || !pageContainer?.contains(anchorNode)) return;

    const selectedText = normalizeSelectedText(editorRef.getSelectedText(), selection.toString()).trim();
    if (!selectedText) return;

    const rect = selection.getRangeAt(0).getBoundingClientRect();
    if (rect.width <= 0 && rect.height <= 0) return;
    openPanelForSelection(
      selectedText,
      rect,
      "trigger",
      selectionAnchorForRange(pageContainer, selection.getRangeAt(0), selectedText)
    );
  }, [editorRef, enabled, openPanelForSelection]);

  useEffect(() => {
    if (!enabled) return;
    const handleMouseUp = (event: MouseEvent) => {
      if (popoverRef.current?.contains(event.target as Node)) return;
      window.setTimeout(updateFromSelection, 0);
    };
    const handleKeyUp = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        close();
        return;
      }
      window.setTimeout(updateFromSelection, 0);
    };
    document.addEventListener("mouseup", handleMouseUp);
    document.addEventListener("keyup", handleKeyUp);
    return () => {
      document.removeEventListener("mouseup", handleMouseUp);
      document.removeEventListener("keyup", handleKeyUp);
    };
  }, [close, enabled, updateFromSelection]);

  useEffect(() => {
    if (!enabled) return;
    const handleClick = (event: MouseEvent) => {
      if (popoverRef.current?.contains(event.target as Node)) return;
      const hit = hitTestThread(event.clientX, event.clientY, highlightRangesRef.current);
      if (!hit) return;
      const rect = firstVisibleRect(hit.ranges) || {
        left: event.clientX,
        right: event.clientX,
        bottom: event.clientY,
      };
      window.setTimeout(() => {
        openPanelForSelection(hit.thread.selectionText, rect, "trigger", hit.thread.selectionAnchor);
      }, 0);
    };
    document.addEventListener("click", handleClick);
    return () => document.removeEventListener("click", handleClick);
  }, [enabled, openPanelForSelection]);

  useEffect(() => {
    if (!enabled) return undefined;
    let frame = 0;
    const updateHighlights = () => {
      window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(() => {
        const pageContainer = document.getElementById("page-content-container");
        const highlightApi = getHighlightApi();
        highlightRangesRef.current = [];
        setMarkers([]);
        highlightApi?.registry.delete(HIGHLIGHT_NAME);
        if (!pageContainer || threads.length === 0) return;

        const rangeIndex = buildThreadRanges(pageContainer, threads, popoverRef.current);
        highlightRangesRef.current = rangeIndex;
        setMarkers(buildThreadMarkers(rangeIndex));
        const ranges = rangeIndex.flatMap((item) => item.ranges);
        if (highlightApi && ranges.length > 0) {
          highlightApi.registry.set(HIGHLIGHT_NAME, new highlightApi.Highlight(...ranges));
        }
      });
    };
    updateHighlights();
    window.addEventListener("resize", updateHighlights);
    window.addEventListener("scroll", updateHighlights, true);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("resize", updateHighlights);
      window.removeEventListener("scroll", updateHighlights, true);
      getHighlightApi()?.registry.delete(HIGHLIGHT_NAME);
      highlightRangesRef.current = [];
      setMarkers([]);
    };
  }, [enabled, threads]);

  const threadMarkers = markers.map((marker) => (
    <span
      key={marker.id}
      data-testid="life-os-wiki-thread-marker"
      aria-hidden="true"
      className="pointer-events-none fixed z-40 rounded-[2px]"
      style={{
        left: marker.left,
        top: marker.top,
        width: marker.width,
        height: marker.height,
        backgroundColor: "rgba(234, 179, 8, 0.16)",
        border: 0,
        boxShadow: "inset 0 -1px 0 rgba(202, 138, 4, 0.35)",
        outline: "none",
      }}
    />
  ));

  useEffect(() => {
    if (!assistant || assistant.panel !== "chat" || !messagesRef.current) return;
    messagesRef.current.scrollTop = messagesRef.current.scrollHeight;
  }, [assistant]);

  const activeSelectionText = assistant?.panel === "chat" ? assistant.selectedText : "";
  const activeSelectionAnchor = assistant?.panel === "chat" ? assistant.selectionAnchor : "";

  const refreshAgentContext = useCallback(
    async (selectedText: string) => {
      if (!enabled || !selectedText.trim()) return;
      setIsContextLoading(true);
      setContextError("");
      try {
        const response = await fetch(lifeOsApi("/agent-context/preview"), {
          method: "POST",
          headers: lifeOsAuthHeaders({ "Content-Type": "application/json" }),
          body: JSON.stringify({
            surface: "wiki_selection",
            tenant_id: lifeOsTenantId(),
            project_id: LIFE_OS_PROJECT_ID,
            page_id: pageId,
            selected_text: selectedText,
            selected_attachment_ids: [],
            include_project_attachments: false,
          }),
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data?.error || `HTTP ${response.status}`);
        setContextPreview(mapAgentContextPreview(data));
      } catch (error) {
        setContextPreview(null);
        setContextError(error instanceof Error ? error.message : "Context preview unavailable");
      } finally {
        setIsContextLoading(false);
      }
    },
    [enabled, pageId]
  );

  useEffect(() => {
    if (!activeSelectionText) return;
    void refreshAgentContext(activeSelectionText);
  }, [activeSelectionText, activeSelectionAnchor, refreshAgentContext]);

  useEffect(() => {
    if (!activeSelectionText || !pageId) return;
    const requestId = threadRequestRef.current + 1;
    threadRequestRef.current = requestId;
    const selectedText = activeSelectionText;
    const selectionAnchor = activeSelectionAnchor;

    const loadThread = async () => {
      try {
        const params = new URLSearchParams({
          page_id: pageId,
          selected_text: selectedText,
          selection_anchor: selectionAnchor,
        });
        const response = await fetch(`${lifeOsApi("/wiki-agent/thread")}?${params.toString()}`, {
          headers: lifeOsAuthHeaders(),
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data?.error || `HTTP ${response.status}`);
        const messages = mapThreadMessages(data?.thread?.messages);
        setAssistant((current) => {
          if (
            !current ||
            current.panel !== "chat" ||
            current.selectedText !== selectedText ||
            current.selectionAnchor !== selectionAnchor ||
            threadRequestRef.current !== requestId ||
            current.isLoading
          ) {
            return current;
          }
          return { ...current, messages, error: "" };
        });
      } catch (error) {
        const message = error instanceof Error ? error.message : "Failed to load agent thread";
        setAssistant((current) => {
          if (
            !current ||
            current.panel !== "chat" ||
            current.selectedText !== selectedText ||
            current.selectionAnchor !== selectionAnchor ||
            threadRequestRef.current !== requestId ||
            current.isLoading
          ) {
            return current;
          }
          return { ...current, error: message };
        });
      }
    };

    void loadThread();
  }, [activeSelectionAnchor, activeSelectionText, pageId]);

  const activeThread = useMemo(
    () => (assistant ? findThreadForSelection(threads, assistant.selectedText, assistant.selectionAnchor) : undefined),
    [assistant, threads]
  );

  const submit = async () => {
    if (!assistant || assistant.panel !== "chat" || assistant.isLoading) return;
    const requestId = submitRequestRef.current + 1;
    submitRequestRef.current = requestId;
    const requestSelectionText = assistant.selectedText;
    const requestSelectionAnchor = assistant.selectionAnchor;
    const question = assistant.draft.trim() || "Помоги с выделенным фрагментом";
    const depth = assistant.depth;
    const userMessage: ChatMessage = {
      id: newMessageId(),
      role: "user",
      text: question,
    };
    setAssistant((current) =>
      current
        ? {
            ...current,
            draft: "",
            error: "",
            isLoading: true,
            messages: [...current.messages, userMessage],
          }
        : current
    );
    try {
      const response = await fetch(lifeOsApi("/wiki-agent/ask"), {
        method: "POST",
        headers: lifeOsAuthHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({
          provider: "codex_cli",
          tenant_id: lifeOsTenantId(),
          project_id: LIFE_OS_PROJECT_ID,
          page_id: pageId,
          selected_text: requestSelectionText,
          selection_anchor: requestSelectionAnchor,
          prompt: question,
          task: question,
          depth,
          execute_provider: true,
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data?.error || `HTTP ${response.status}`);
      const answerHtml = data?.response_html || escapeHtml(data?.response || "");
      const persistedMessages = mapThreadMessages(data?.thread?.messages);
      const threadSummary = threadSummaryFromPayload(data?.thread);
      if (threadSummary) setThreads((current) => upsertThreadSummary(current, threadSummary));
      setAssistant((current) =>
        current &&
        current.panel === "chat" &&
        current.selectedText === requestSelectionText &&
        current.selectionAnchor === requestSelectionAnchor &&
        submitRequestRef.current === requestId
          ? {
              ...current,
              error: data?.execution_error || "",
              isLoading: false,
              messages:
                persistedMessages.length > 0
                  ? markLastAgentError(persistedMessages, Boolean(data?.execution_error))
                  : [
                      ...current.messages,
                      {
                        id: newMessageId(),
                        role: "agent",
                        text: data?.response || plainTextFromPossibleHtml(answerHtml),
                        html: answerHtml,
                        runPath: data?.run_path || "",
                        error: Boolean(data?.execution_error),
                      },
                    ],
            }
          : current
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : "Agent request failed";
      setAssistant((current) =>
        current &&
        current.panel === "chat" &&
        current.selectedText === requestSelectionText &&
        current.selectionAnchor === requestSelectionAnchor &&
        submitRequestRef.current === requestId
          ? {
              ...current,
              error: message,
              isLoading: false,
              messages: [
                ...current.messages,
                {
                  id: newMessageId(),
                  role: "agent",
                  text: message,
                  error: true,
                },
              ],
            }
          : current
      );
    }
  };

  const insertResponse = (message: ChatMessage) => {
    if (!message.html) return;
    editorRef?.insertText(message.html, true);
    close();
  };

  const updateFeedbackNote = (chatMessageId: string, note: string) => {
    setMessageFeedback((current) => ({
      ...current,
      [chatMessageId]: {
        ...emptyFeedbackState(),
        ...current[chatMessageId],
        note,
        isOpen: true,
        status: current[chatMessageId]?.status === "saving" ? "saving" : "idle",
        error: "",
      },
    }));
  };

  const toggleFeedbackNote = (chatMessageId: string) => {
    setMessageFeedback((current) => {
      const existing = current[chatMessageId] || emptyFeedbackState();
      return {
        ...current,
        [chatMessageId]: {
          ...existing,
          isOpen: !existing.isOpen,
          error: "",
        },
      };
    });
  };

  const submitFeedback = async (message: ChatMessage, choice: FeedbackChoice, noteOverride?: string) => {
    if (!assistant || assistant.panel !== "chat") return;
    const note = typeof noteOverride === "string" ? noteOverride : messageFeedback[message.id]?.note || "";
    const selectedText = assistant.selectedText;
    const userQuestion = previousUserMessage(assistant.messages, message.id) || "Help with the selected wiki text.";
    const answerText = plainTextFromPossibleHtml(message.html || message.text || "");
    setMessageFeedback((current) => ({
      ...current,
      [message.id]: {
        ...emptyFeedbackState(),
        ...current[message.id],
        choice,
        note,
        isOpen: choice === "dislike" || Boolean(current[message.id]?.isOpen),
        status: "saving",
        error: "",
      },
    }));
    try {
      const response = await fetch(lifeOsApi("/feedback/candidates/from-plane"), {
        method: "POST",
        headers: lifeOsAuthHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({
          create: true,
          issue_id: pageId,
          comment_id: message.id,
          labels: choice === "like" ? ["good-pattern"] : ["needs-eval"],
          status: choice === "like" ? "accepted" : "rejected",
          url: typeof window !== "undefined" ? window.location.href : "",
          surface: "wiki_chat",
          page_id: pageId,
          run_path: message.runPath || "",
          comment_html: feedbackCommentHtml({
            choice,
            note,
            selectedText,
            userQuestion,
            answerText,
          }),
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || data?.ok === false) throw new Error(data?.error || `HTTP ${response.status}`);
      setMessageFeedback((current) => ({
        ...current,
        [message.id]: {
          ...emptyFeedbackState(),
          ...current[message.id],
          choice,
          note,
          isOpen: choice === "dislike" || Boolean(note),
          status: "saved",
          error: "",
          candidateId: String(data?.candidate?.id || ""),
        },
      }));
    } catch (error) {
      setMessageFeedback((current) => ({
        ...current,
        [message.id]: {
          ...emptyFeedbackState(),
          ...current[message.id],
          choice,
          note,
          isOpen: true,
          status: "error",
          error: error instanceof Error ? error.message : "Could not save feedback",
        },
      }));
    }
  };

  if (!assistant) {
    return (
      <>
        <style>{`::highlight(${HIGHLIGHT_NAME}) { background-color: rgba(234, 179, 8, 0.22); color: inherit; }`}</style>
        {threadMarkers}
      </>
    );
  }

  if (assistant.panel === "trigger") {
    return (
      <>
        <style>{`::highlight(${HIGHLIGHT_NAME}) { background-color: rgba(234, 179, 8, 0.22); color: inherit; }`}</style>
        {threadMarkers}
        <div
          ref={popoverRef}
          data-testid="life-os-wiki-selection-trigger"
          role="presentation"
          className="shadow-lg fixed z-50 inline-flex h-9 items-center gap-1 rounded-md border border-subtle-1 bg-surface-2 px-1.5"
          style={{ left: assistant.left, top: assistant.top }}
          onMouseDown={(event) => event.stopPropagation()}
        >
          <button
            type="button"
            aria-label={activeThread ? "Open chat" : "Open Ask Agent"}
            className="inline-flex h-7 items-center gap-1.5 rounded-sm px-2 text-12 font-medium text-primary hover:bg-layer-1"
            onClick={() =>
              setAssistant((current) =>
                current
                  ? {
                      ...current,
                      panel: "chat",
                      left: clamp(
                        current.left + TRIGGER_WIDTH / 2 - CHAT_WIDTH / 2,
                        12,
                        window.innerWidth - CHAT_WIDTH - 12
                      ),
                      top: clamp(current.top, 12, Math.max(12, window.innerHeight - CHAT_HEIGHT - 12)),
                    }
                  : current
              )
            }
          >
            <Sparkles className="size-3.5 text-accent-primary" />
            {activeThread ? "Open chat" : "Ask Agent"}
          </button>
          <button
            type="button"
            aria-label="Close Ask Agent trigger"
            className="grid size-6 place-items-center rounded-sm text-tertiary hover:bg-layer-1 hover:text-primary"
            onClick={close}
          >
            <X className="size-3" />
          </button>
        </div>
      </>
    );
  }

  return (
    <>
      <style>{`::highlight(${HIGHLIGHT_NAME}) { background-color: rgba(234, 179, 8, 0.22); color: inherit; }`}</style>
      {threadMarkers}
      <div
        ref={popoverRef}
        data-testid="life-os-wiki-selection-ai"
        role="presentation"
        className="shadow-2xl fixed z-50 flex max-h-[620px] w-[480px] flex-col overflow-hidden rounded-xl border border-subtle-1 bg-surface-1"
        style={{ left: assistant.left, top: assistant.top }}
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="flex items-center gap-2 border-b border-subtle-1 px-3 py-3">
          <div className="grid size-7 shrink-0 place-items-center rounded-lg border border-subtle bg-surface-2">
            <Sparkles className="size-3.5 text-accent-primary" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-13 font-semibold text-primary">Wiki Chat</div>
            <div className="truncate text-11 text-tertiary">
              Codex CLI · {DEPTH_OPTIONS.find((option) => option.id === assistant.depth)?.label}
            </div>
          </div>
          <button
            type="button"
            aria-label="Close agent chat"
            className="grid size-5 place-items-center rounded-sm text-secondary hover:bg-layer-1 hover:text-primary"
            onClick={close}
          >
            <X className="size-3.5" />
          </button>
        </div>

        <div className="border-b border-subtle-1 bg-surface-1 px-3 py-2">
          <div className="mb-1 flex items-center gap-1.5 text-11 font-medium text-tertiary">
            <MessageSquare className="size-3" />
            Selection
            {activeThread ? (
              <span className="text-11 text-accent-primary">{activeThread.messageCount} messages</span>
            ) : null}
          </div>
          <div className="line-clamp-3 text-12 leading-5 text-secondary">{assistant.selectedText}</div>
        </div>

        <div className="border-b border-subtle-1 bg-surface-1 px-3 py-2">
          <div className="grid grid-cols-3 gap-1 rounded-2xl border border-subtle bg-surface-2 p-0.5">
            {DEPTH_OPTIONS.map((option) => (
              <button
                key={option.id}
                type="button"
                data-testid={`life-os-wiki-depth-${option.id}`}
                aria-pressed={assistant.depth === option.id}
                title={option.description}
                className={`h-7 rounded-full px-2 text-11 font-medium transition-colors ${
                  assistant.depth === option.id
                    ? "bg-accent-primary text-on-color"
                    : "text-secondary hover:bg-layer-1 hover:text-primary"
                }`}
                onClick={() => setAssistant((current) => (current ? { ...current, depth: option.id } : current))}
              >
                {option.label}
              </button>
            ))}
          </div>
        </div>

        <AgentContextPreviewBlock preview={contextPreview} error={contextError} isLoading={isContextLoading} />

        <div ref={messagesRef} className="min-h-0 flex-1 space-y-4 overflow-auto bg-surface-1 px-4 py-4">
          {assistant.messages.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-subtle bg-surface-2 px-4 py-3 text-13 leading-5 text-secondary">
              Ask Codex about this wiki fragment.
            </div>
          ) : (
            assistant.messages.map((message) => (
              <div
                key={message.id}
                data-testid={`life-os-wiki-selection-ai-message-${message.role}`}
                className={`rounded-2xl px-3 py-2.5 ${
                  message.role === "agent"
                    ? message.error
                      ? "border-red-300 bg-red-50 text-red-700 border"
                      : "border border-subtle bg-surface-1"
                    : "ml-10 border border-subtle bg-surface-2"
                }`}
              >
                <div className="mb-1 flex items-center justify-between gap-2">
                  <span className="text-11 font-medium text-tertiary">
                    {message.role === "agent" ? "Codex" : "You"}
                  </span>
                  {message.role === "agent" && message.runPath ? (
                    <a
                      href={`/life-files/${message.runPath}`}
                      target="_blank"
                      rel="noreferrer"
                      className="text-11 font-medium text-accent-primary hover:underline"
                    >
                      RunResult
                    </a>
                  ) : null}
                </div>
                {message.html ? (
                  <div
                    data-testid="life-os-wiki-selection-ai-response"
                    className="text-12 leading-5 text-primary"
                    dangerouslySetInnerHTML={{ __html: message.html }}
                  />
                ) : (
                  <div className="text-12 leading-5 whitespace-pre-wrap text-primary">{message.text}</div>
                )}
                {message.role === "agent" && message.html ? (
                  <div className="mt-2 flex justify-end">
                    <button
                      type="button"
                      className="rounded-full border border-subtle bg-surface-1 px-2.5 py-1 text-11 font-medium text-secondary hover:bg-layer-1 hover:text-primary"
                      onClick={() => insertResponse(message)}
                    >
                      Insert below
                    </button>
                  </div>
                ) : null}
                {message.role === "agent" ? (
                  <AgentMessageFeedback
                    feedback={messageFeedback[message.id] || emptyFeedbackState()}
                    onNoteChange={(note) => updateFeedbackNote(message.id, note)}
                    onSaveNote={() =>
                      void submitFeedback(
                        message,
                        messageFeedback[message.id]?.choice || "dislike",
                        messageFeedback[message.id]?.note || ""
                      )
                    }
                    onSubmit={(choice) => void submitFeedback(message, choice)}
                    onToggleNote={() => toggleFeedbackNote(message.id)}
                  />
                ) : null}
              </div>
            ))
          )}
          {assistant.isLoading ? (
            <div className="inline-flex items-center gap-2 rounded-2xl border border-subtle bg-surface-2 px-3 py-2 text-12 text-secondary">
              <LoaderCircle className="size-3.5 animate-spin" />
              Codex is working...
            </div>
          ) : null}
        </div>

        <div className="border-t border-subtle-1 bg-surface-1 p-3">
          <form
            className="shadow-sm focus-within:border-accent-primary focus-within:ring-accent-primary/20 rounded-2xl border border-subtle-1 bg-surface-1 px-3 py-2 focus-within:ring-2"
            onSubmit={(event) => {
              event.preventDefault();
              void submit();
            }}
          >
            <textarea
              className="max-h-28 min-h-14 w-full resize-none bg-transparent text-13 leading-5 text-primary outline-none placeholder:text-placeholder"
              value={assistant.draft}
              disabled={assistant.isLoading}
              placeholder="Ask Agent what to do..."
              onChange={(event) =>
                setAssistant((current) => (current ? { ...current, draft: event.target.value } : current))
              }
              onKeyDown={(event) => {
                if (event.key !== "Enter" || event.shiftKey) return;
                event.preventDefault();
                void submit();
              }}
            />
            <div className="mt-1 flex items-center justify-between gap-2">
              <div className="min-w-0 truncate text-11 text-tertiary">{assistant.error || "Ready"}</div>
              <button
                type="submit"
                aria-label="Send to Agent"
                className="inline-flex h-8 items-center gap-1.5 rounded-full bg-accent-primary px-3 text-11 font-medium text-on-color hover:bg-accent-primary-hover disabled:cursor-not-allowed disabled:opacity-50"
                disabled={assistant.isLoading}
              >
                {assistant.isLoading ? (
                  <LoaderCircle className="size-3.5 animate-spin" />
                ) : (
                  <Send className="size-3.5" />
                )}
                Send
              </button>
            </div>
          </form>
        </div>
      </div>
    </>
  );
}

function AgentMessageFeedback(props: {
  feedback: MessageFeedbackState;
  onNoteChange: (note: string) => void;
  onSaveNote: () => void;
  onSubmit: (choice: FeedbackChoice) => void;
  onToggleNote: () => void;
}) {
  const { feedback, onNoteChange, onSaveNote, onSubmit, onToggleNote } = props;
  const isSaving = feedback.status === "saving";
  return (
    <div className="mt-2 border-t border-subtle pt-2">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1">
          <button
            type="button"
            data-testid="life-os-wiki-feedback-like"
            aria-label="Mark answer useful"
            title="Useful"
            className={`grid size-7 place-items-center rounded-full transition-colors ${
              feedback.choice === "like"
                ? "bg-green-500/10 text-green-600"
                : "text-tertiary hover:bg-layer-1 hover:text-primary"
            }`}
            disabled={isSaving}
            onClick={() => onSubmit("like")}
          >
            <ThumbsUp className="size-3.5" />
          </button>
          <button
            type="button"
            data-testid="life-os-wiki-feedback-dislike"
            aria-label="Mark answer not useful"
            title="Not useful"
            className={`grid size-7 place-items-center rounded-full transition-colors ${
              feedback.choice === "dislike"
                ? "bg-red-500/10 text-red-600"
                : "text-tertiary hover:bg-layer-1 hover:text-primary"
            }`}
            disabled={isSaving}
            onClick={() => onSubmit("dislike")}
          >
            <ThumbsDown className="size-3.5" />
          </button>
          <button
            type="button"
            className="rounded-full px-2 py-1 text-11 font-medium text-tertiary hover:bg-layer-1 hover:text-primary"
            onClick={onToggleNote}
          >
            {feedback.isOpen ? "Hide note" : "Add note"}
          </button>
        </div>
        <div className={`min-w-0 truncate text-11 ${feedback.status === "error" ? "text-red-600" : "text-tertiary"}`}>
          {feedback.status === "saving" ? "Saving..." : feedback.status === "saved" ? "Feedback saved" : feedback.error}
        </div>
      </div>
      {feedback.isOpen ? (
        <div className="mt-2 rounded-xl border border-subtle bg-surface-2 p-2">
          <textarea
            value={feedback.note}
            disabled={isSaving}
            placeholder="What should Codex learn from this?"
            className="max-h-24 min-h-14 w-full resize-none bg-transparent text-12 leading-5 text-primary outline-none placeholder:text-tertiary"
            onChange={(event) => onNoteChange(event.target.value)}
          />
          <div className="mt-1 flex items-center justify-end gap-2">
            <button
              type="button"
              className="rounded-full bg-accent-primary px-3 py-1.5 text-11 font-medium text-on-color hover:bg-accent-primary-hover disabled:cursor-not-allowed disabled:opacity-50"
              disabled={isSaving}
              onClick={onSaveNote}
            >
              Save note
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function AgentContextPreviewBlock(props: { preview: AgentContextPreview | null; error: string; isLoading: boolean }) {
  const { preview, error, isLoading } = props;
  if (isLoading) {
    return (
      <div className="border-b border-subtle-1 bg-surface-2 px-3 py-2">
        <div className="inline-flex items-center gap-2 text-11 text-tertiary">
          <LoaderCircle className="size-3 animate-spin" />
          Loading agent context
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="text-red-600 border-b border-subtle-1 bg-surface-2 px-3 py-2 text-11">
        Context unavailable: {error}
      </div>
    );
  }

  if (!preview) return null;
  const skills = preview.skills.slice(0, 3);
  const markdown = preview.markdown.slice(0, 2);
  const fileCount = preview.selectedProjectFiles.length;

  return (
    <div className="border-b border-subtle-1 bg-surface-2 px-3 py-2">
      <div className="mb-1 flex items-center justify-between gap-2">
        <div className="text-11 font-medium text-tertiary">Context</div>
        <div className="text-11 text-tertiary">
          {preview.contextProfile || "default"} · {preview.markdown.length} docs · {fileCount} files
        </div>
      </div>
      <div className="space-y-1 text-11 leading-4 text-secondary">
        <div className="truncate">
          Skills: {skills.length > 0 ? skills.map((skill) => skill.id).join(", ") : "none"}
          {preview.skills.length > skills.length ? ` +${preview.skills.length - skills.length}` : ""}
        </div>
        <div className="truncate">
          Markdown: {markdown.length > 0 ? markdown.map((item) => item.path).join(", ") : "none"}
          {preview.markdown.length > markdown.length ? ` +${preview.markdown.length - markdown.length}` : ""}
        </div>
        <div className="truncate">
          Project files:{" "}
          {fileCount > 0
            ? preview.selectedProjectFiles.map((file) => file.filename).join(", ")
            : preview.projectFilesMode === "all_project_files"
              ? "all"
              : "explicit only"}
        </div>
      </div>
    </div>
  );
}

function emptyFeedbackState(): MessageFeedbackState {
  return {
    note: "",
    isOpen: false,
    status: "idle",
    error: "",
    candidateId: "",
  };
}

function previousUserMessage(messages: ChatMessage[], chatMessageId: string) {
  const messageIndex = messages.findIndex((message) => message.id === chatMessageId);
  const previousMessages = messageIndex >= 0 ? messages.slice(0, messageIndex) : messages;
  for (let index = previousMessages.length - 1; index >= 0; index -= 1) {
    if (previousMessages[index].role === "user") return previousMessages[index].text;
  }
  return "";
}

function feedbackCommentHtml(input: {
  answerText: string;
  choice: FeedbackChoice;
  note: string;
  selectedText: string;
  userQuestion: string;
}) {
  const selected = truncateForFeedback(input.selectedText, 800);
  const answer = truncateForFeedback(input.answerText, 1200);
  const wanted = input.userQuestion || "Help with the selected wiki text.";
  const gap =
    input.choice === "like"
      ? input.note || "This answer was useful enough to preserve as a positive pattern."
      : input.note || "Alex marked this answer as not useful; review the gap before changing skills or prompts.";
  const mechanism =
    input.choice === "like"
      ? "Positive feedback signal from wiki chat."
      : "User dislike signal from wiki chat; this should become a reviewed learning candidate.";
  const remedy =
    input.choice === "like"
      ? "Keep this as a project-note pattern unless repeated."
      : "Turn the gap into an eval or skill lesson only after review.";
  return [
    `<p>Wanted: ${escapeHtml(wanted)}</p>`,
    `<p>Got: ${escapeHtml(answer || "Codex produced an empty answer.")}</p>`,
    `<p>Gap: ${escapeHtml(gap)}</p>`,
    `<p>Mechanism: ${escapeHtml(mechanism)}</p>`,
    `<p>Remedy: ${escapeHtml(remedy)}</p>`,
    selected ? `<p>Selected wiki text: ${escapeHtml(selected)}</p>` : "",
  ].join("");
}

function truncateForFeedback(value: string, limit: number) {
  const text = normalizePlainText(value);
  return text.length > limit ? `${text.slice(0, limit - 1)}...` : text;
}

function newMessageId() {
  return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function mapThreadMessages(value: unknown): ChatMessage[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((message, index): ChatMessage | undefined => {
      if (!message || typeof message !== "object") return undefined;
      const item = message as Record<string, unknown>;
      const role = item.role === "agent" ? "agent" : "user";
      return {
        id: String(item.id || `${index}-${role}`),
        role,
        text: String(item.text || ""),
        html: typeof item.html === "string" && item.html ? item.html : undefined,
        runPath: typeof item.runPath === "string" ? item.runPath : "",
      };
    })
    .filter((message): message is ChatMessage => !!message);
}

function mapThreadSummaries(value: unknown): WikiThreadSummary[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((thread): WikiThreadSummary | undefined => {
      if (!thread || typeof thread !== "object") return undefined;
      const item = thread as Record<string, unknown>;
      const selectionText = String(item.selectionText || "").trim();
      if (!selectionText) return undefined;
      return {
        id: String(item.id || ""),
        selectionText,
        selectionAnchor: String(item.selectionAnchor || ""),
        messageCount: Number(item.messageCount || 0),
        updatedAt: String(item.updatedAt || ""),
        lastMessage: String(item.lastMessage || ""),
      };
    })
    .filter((thread): thread is WikiThreadSummary => !!thread);
}

function mapAgentContextPreview(value: unknown): AgentContextPreview {
  if (!value || typeof value !== "object") {
    return {
      contextProfile: "",
      skills: [],
      markdown: [],
      selectedProjectFiles: [],
      availableProjectFiles: [],
      projectFilesMode: "explicit_selection",
    };
  }
  const item = value as Record<string, unknown>;
  return {
    contextProfile: String(item.context_profile || item.contextProfile || ""),
    skills: mapAgentContextSkills(item.skills),
    markdown: mapAgentContextMarkdown(item.markdown),
    selectedProjectFiles: mapAgentContextFiles(item.selected_project_files || item.selectedProjectFiles),
    availableProjectFiles: mapAgentContextFiles(item.available_project_files || item.availableProjectFiles),
    projectFilesMode: String(item.project_files_mode || item.projectFilesMode || "explicit_selection"),
  };
}

function mapAgentContextSkills(value: unknown): AgentContextSkill[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((skill): AgentContextSkill | undefined => {
      if (!skill || typeof skill !== "object") return undefined;
      const item = skill as Record<string, unknown>;
      const id = String(item.id || item.name || "").trim();
      if (!id) return undefined;
      return {
        id,
        name: String(item.name || id),
        localPath: String(item.local_path || item.localPath || ""),
      };
    })
    .filter((skill): skill is AgentContextSkill => !!skill)
    .slice(0, 8);
}

function mapAgentContextMarkdown(value: unknown): AgentContextMarkdown[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((entry): AgentContextMarkdown | undefined => {
      if (!entry || typeof entry !== "object") return undefined;
      const item = entry as Record<string, unknown>;
      const path = String(item.new_path || item.old_path || item.path || "").trim();
      if (!path) return undefined;
      return {
        path,
        reason: String(item.reason || ""),
      };
    })
    .filter((entry): entry is AgentContextMarkdown => !!entry)
    .slice(0, 12);
}

function mapAgentContextFiles(value: unknown): AgentContextFile[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((entry): AgentContextFile | undefined => {
      if (!entry || typeof entry !== "object") return undefined;
      const item = entry as Record<string, unknown>;
      const id = String(item.id || "").trim();
      const filename = String(item.filename || "").trim();
      if (!id || !filename) return undefined;
      return { id, filename };
    })
    .filter((entry): entry is AgentContextFile => !!entry)
    .slice(0, 12);
}

function threadSummaryFromPayload(value: unknown): WikiThreadSummary | undefined {
  if (!value || typeof value !== "object") return undefined;
  const item = value as Record<string, unknown>;
  const selectionText = String(item.selectionText || "").trim();
  const messages = Array.isArray(item.messages) ? item.messages : [];
  if (!selectionText || messages.length === 0) return undefined;
  const lastMessage = messages[messages.length - 1];
  return {
    id: String(item.id || ""),
    selectionText,
    selectionAnchor: String(item.selectionAnchor || ""),
    messageCount: messages.length,
    updatedAt: String(item.updatedAt || ""),
    lastMessage:
      lastMessage && typeof lastMessage === "object" ? String((lastMessage as Record<string, unknown>).text || "") : "",
  };
}

function upsertThreadSummary(threads: WikiThreadSummary[], next: WikiThreadSummary) {
  const withoutNext = threads.filter((thread) => thread.id !== next.id);
  return [next, ...withoutNext];
}

function findThreadForSelection(threads: WikiThreadSummary[], selectedText: string, selectionAnchor: string) {
  const normalizedSelected = normalizePlainText(selectedText);
  const exact = threads.find((thread) => {
    if (normalizePlainText(thread.selectionText) !== normalizedSelected) return false;
    return thread.selectionAnchor === selectionAnchor;
  });
  if (exact) return exact;
  return threads.find(
    (thread) => normalizePlainText(thread.selectionText) === normalizedSelected && !thread.selectionAnchor
  );
}

function markLastAgentError(messages: ChatMessage[], isError: boolean) {
  if (!isError) return messages;
  let lastAgentIndex = -1;
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    if (messages[index].role === "agent") {
      lastAgentIndex = index;
      break;
    }
  }
  if (lastAgentIndex < 0) return messages;
  return messages.map((message, index) =>
    index === lastAgentIndex ? Object.assign({}, message, { error: true }) : message
  );
}

function buildThreadRanges(
  root: HTMLElement,
  threads: WikiThreadSummary[],
  excludedRoot: HTMLElement | null
): ThreadRangeIndex[] {
  const textNodes = collectTextNodes(root, excludedRoot);
  const uniqueThreads = dedupeThreadsBySelection(threads);
  return uniqueThreads
    .map((thread): ThreadRangeIndex => {
      return { thread, ranges: rangesForThread(textNodes, thread) };
    })
    .filter((item) => item.ranges.length > 0);
}

function collectTextNodes(root: HTMLElement, excludedRoot: HTMLElement | null) {
  const nodes: Text[] = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode: (node) => {
      const parent = node.parentElement;
      if (!parent) return NodeFilter.FILTER_REJECT;
      if (excludedRoot?.contains(parent)) return NodeFilter.FILTER_REJECT;
      if (parent.closest('[data-testid="life-os-wiki-selection-ai"], [data-testid="life-os-wiki-selection-trigger"]')) {
        return NodeFilter.FILTER_REJECT;
      }
      if (!(node.nodeValue || "").trim()) return NodeFilter.FILTER_REJECT;
      return NodeFilter.FILTER_ACCEPT;
    },
  });
  let node = walker.nextNode();
  while (node) {
    nodes.push(node as Text);
    node = walker.nextNode();
  }
  return nodes;
}

function dedupeThreadsBySelection(threads: WikiThreadSummary[]) {
  const seen = new Set<string>();
  const result: WikiThreadSummary[] = [];
  for (const thread of threads) {
    const key = `${normalizePlainText(thread.selectionText)}::${thread.selectionAnchor}`;
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(thread);
  }
  return result.slice(0, 20);
}

function candidateNeedles(value: string) {
  const trimmed = value.replace(/\s+/g, " ").trim();
  const candidates = [trimmed, trimmed.slice(0, 220), trimmed.slice(0, 120)]
    .map((candidate) => candidate.trim())
    .filter((candidate) => candidate.length >= 4);
  return Array.from(new Set(candidates));
}

function rangesForThread(textNodes: Text[], thread: WikiThreadSummary) {
  const occurrence = occurrenceFromAnchor(thread.selectionAnchor);
  for (const needle of candidateNeedles(thread.selectionText)) {
    const ranges = rangesForNeedle(textNodes, needle, occurrence);
    if (ranges.length > 0) return ranges;
  }
  return [];
}

function rangesForNeedle(textNodes: Text[], needle: string, targetOccurrence: number | null) {
  const ranges: Range[] = [];
  let seenOccurrence = 0;
  for (const node of textNodes) {
    const text = node.nodeValue || "";
    let index = text.indexOf(needle);
    while (index >= 0 && ranges.length < 3) {
      if (targetOccurrence === null || seenOccurrence === targetOccurrence) {
        const range = document.createRange();
        range.setStart(node, index);
        range.setEnd(node, index + needle.length);
        ranges.push(range);
        if (targetOccurrence !== null) return ranges;
      }
      seenOccurrence += 1;
      index = text.indexOf(needle, index + needle.length);
    }
  }
  return ranges;
}

function selectionAnchorForRange(root: HTMLElement, range: Range, selectedText: string) {
  const needle = normalizePlainText(selectedText);
  if (!needle) return "";
  const beforeRange = document.createRange();
  beforeRange.selectNodeContents(root);
  beforeRange.setEnd(range.startContainer, range.startOffset);
  const beforeText = normalizePlainText(beforeRange.toString());
  const occurrence = countOccurrences(beforeText, needle);
  return `occurrence:${occurrence};prefix:${hashString(beforeText.slice(-240))}`;
}

function occurrenceFromAnchor(value: string) {
  const match = /(?:^|;)occurrence:(\d+)(?:;|$)/.exec(value);
  if (!match) return null;
  return Number(match[1]);
}

function countOccurrences(haystack: string, needle: string) {
  if (!needle) return 0;
  let count = 0;
  let index = haystack.indexOf(needle);
  while (index >= 0) {
    count += 1;
    index = haystack.indexOf(needle, index + needle.length);
  }
  return count;
}

function hashString(value: string) {
  let hash = 0;
  for (let index = 0; index < value.length; index += 1) {
    hash = (Math.imul(31, hash) + value.charCodeAt(index)) | 0;
  }
  return Math.abs(hash).toString(36);
}

function hitTestThread(clientX: number, clientY: number, rangeIndex: ThreadRangeIndex[]) {
  for (const item of rangeIndex) {
    for (const range of item.ranges) {
      for (const rect of Array.from(range.getClientRects())) {
        if (
          clientX >= rect.left - 2 &&
          clientX <= rect.right + 2 &&
          clientY >= rect.top - 2 &&
          clientY <= rect.bottom + 2
        ) {
          return item;
        }
      }
    }
  }
  return undefined;
}

function buildThreadMarkers(rangeIndex: ThreadRangeIndex[]): ThreadMarker[] {
  return rangeIndex
    .flatMap((item) =>
      item.ranges.flatMap((range, itemRangeIndex) =>
        Array.from(range.getClientRects())
          .filter((rect) => rect.width >= 4 && rect.height >= 4)
          .map((rect, rectIndex) => ({
            id: `${item.thread.id}-${itemRangeIndex}-${rectIndex}`,
            thread: item.thread,
            left: rect.left,
            top: rect.top,
            width: rect.width,
            height: rect.height,
          }))
      )
    )
    .slice(0, 40);
}

function firstVisibleRect(ranges: Range[]) {
  for (const range of ranges) {
    const rect = Array.from(range.getClientRects()).find((item) => item.width > 0 && item.height > 0);
    if (rect) return rect;
  }
  return undefined;
}

function getHighlightApi() {
  const css = globalThis.CSS as unknown as
    | { highlights?: { set: (name: string, value: unknown) => void; delete: (name: string) => void } }
    | undefined;
  const Highlight = (globalThis as unknown as { Highlight?: new (...ranges: Range[]) => unknown }).Highlight;
  if (!css?.highlights || !Highlight) return undefined;
  return { registry: css.highlights, Highlight };
}

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value));
}

function normalizeSelectedText(editorText: string | null | undefined, domText: string) {
  const normalizedEditorText = plainTextFromPossibleHtml(editorText || "");
  const normalizedDomText = plainTextFromPossibleHtml(domText || "");
  if (looksLikeHtml(editorText || "") && normalizedDomText) return normalizedDomText;
  return normalizedEditorText || normalizedDomText;
}

function normalizePlainText(value: string) {
  return plainTextFromPossibleHtml(value).replace(/\s+/g, " ").trim();
}

function plainTextFromPossibleHtml(value: string) {
  const text = String(value || "");
  if (!looksLikeHtml(text)) return text;
  const container = document.createElement("div");
  container.innerHTML = text;
  return (container.textContent || container.innerText || text).replace(/\s+/g, " ").trim();
}

function looksLikeHtml(value: string) {
  return /<\/?[a-z][\s\S]*>/i.test(value) || /&(?:[a-z]+|#\d+);/i.test(value);
}

function escapeHtml(value: string) {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
