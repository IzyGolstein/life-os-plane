/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import {
  Bot,
  CheckCircle2,
  ChevronDown,
  Columns3,
  FileText,
  GalleryVerticalEnd,
  Inbox,
  ListFilter,
  Loader2,
  PanelRight,
  Plus,
  RefreshCw,
  Save,
  Search,
  ShieldCheck,
} from "lucide-react";
// components
import { PageHead } from "@/components/core/page-title";
import { cn } from "@plane/utils";

type ViewKey = "board" | "wiki" | "runs";
type WorkStatus = "Backlog" | "Ready" | "Running" | "Review" | "Done";
type WikiStatus = "Draft" | "Active" | "Archived";
type RunStatus = "Draft" | "Ready" | "Running" | "Needs review" | "Done";
type Priority = "High" | "Medium" | "Low";
type ProviderKey = "codex_cli" | "claude_code";

type ProviderPreview = {
  provider: ProviderKey;
  installed: boolean;
  executable?: string | null;
  setup_hint?: string | null;
  command_preview?: string[];
};

type ContextItem = {
  old_path?: string;
  new_path?: string;
  title?: string;
};

type ContextPreview = {
  profile: string;
  included: ContextItem[];
  excluded: Array<{ path: string; reason: string }>;
};

type PilotWorkItem = {
  id: string;
  title: string;
  status: WorkStatus;
  priority: Priority;
  provider: ProviderKey;
  externalId: string;
  contextQuery: string;
  description: string;
  acceptance: string;
  linkedWikiPageId?: string;
  createdAt?: string;
  updatedAt?: string;
};

type WikiPage = {
  id: string;
  title: string;
  status: WikiStatus;
  sourcePath: string;
  body: string;
  createdAt?: string;
  updatedAt?: string;
};

type AgentRun = {
  id: string;
  workItemId: string;
  title: string;
  provider: ProviderKey;
  status: RunStatus;
  mode: string;
  summary: string;
  commandPreview: string[];
  createdAt?: string;
  updatedAt?: string;
};

type PilotState = {
  project: {
    id: string;
    name: string;
    workspace: string;
    description: string;
  };
  workItems: PilotWorkItem[];
  wikiPages: WikiPage[];
  agentRuns: AgentRun[];
  updatedAt?: string;
};

const views: Array<{ key: ViewKey; label: string; icon: ReactNode }> = [
  { key: "board", label: "Board", icon: <Columns3 className="h-4 w-4" /> },
  { key: "wiki", label: "Wiki", icon: <FileText className="h-4 w-4" /> },
  { key: "runs", label: "Agent runs", icon: <Bot className="h-4 w-4" /> },
];

const workStatuses: WorkStatus[] = ["Backlog", "Ready", "Running", "Review", "Done"];
const priorities: Priority[] = ["High", "Medium", "Low"];
const providers: ProviderKey[] = ["codex_cli", "claude_code"];
const wikiStatuses: WikiStatus[] = ["Draft", "Active", "Archived"];
const runStatuses: RunStatus[] = ["Draft", "Ready", "Running", "Needs review", "Done"];

const workStatusColor: Record<WorkStatus, string> = {
  Backlog: "bg-slate-400",
  Ready: "bg-blue-500",
  Running: "bg-amber-500",
  Review: "bg-green-500",
  Done: "bg-gray-500",
};

const runStatusColor: Record<RunStatus, string> = {
  Draft: "bg-slate-400",
  Ready: "bg-blue-500",
  Running: "bg-amber-500",
  "Needs review": "bg-green-500",
  Done: "bg-gray-500",
};

const bridgeGet = async <T,>(path: string): Promise<T> => {
  const response = await fetch(`/life-api${path}`);
  const result = await response.json().catch(() => ({}));
  if (!response.ok || result?.ok === false) throw new Error(result?.error || `Life OS backend returned HTTP ${response.status}`);
  return result as T;
};

const bridgePost = async <T,>(path: string, payload: Record<string, unknown>): Promise<T> => {
  const response = await fetch(`/life-api${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok || result?.ok === false) throw new Error(result?.error || `Life OS backend returned HTTP ${response.status}`);
  return result as T;
};

export default function LifeOsWikiPage() {
  const [activeView, setActiveView] = useState<ViewKey>("board");
  const [state, setState] = useState<PilotState | null>(null);
  const [selectedWorkItemId, setSelectedWorkItemId] = useState("");
  const [selectedWikiPageId, setSelectedWikiPageId] = useState("");
  const [selectedRunId, setSelectedRunId] = useState("");
  const [workDraft, setWorkDraft] = useState<PilotWorkItem | null>(null);
  const [wikiDraft, setWikiDraft] = useState<WikiPage | null>(null);
  const [runDraft, setRunDraft] = useState<AgentRun | null>(null);
  const [contextPreview, setContextPreview] = useState<ContextPreview | null>(null);
  const [providerPreview, setProviderPreview] = useState<ProviderPreview | null>(null);
  const [query, setQuery] = useState("");
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  const loadState = useCallback(async () => {
    setIsLoading(true);
    setError("");
    try {
      const nextState = await bridgeGet<PilotState>("/pilot/state");
      setState(nextState);
      setSelectedWorkItemId((current) => keepOrFirst(current, nextState.workItems));
      setSelectedWikiPageId((current) => keepOrFirst(current, nextState.wikiPages));
      setSelectedRunId((current) => keepOrFirst(current, nextState.agentRuns));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Life OS backend request failed");
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadState();
  }, [loadState]);

  const selectedWorkItem = useMemo(
    () => state?.workItems.find((item) => item.id === selectedWorkItemId) ?? null,
    [selectedWorkItemId, state?.workItems]
  );
  const selectedWikiPage = useMemo(
    () => state?.wikiPages.find((page) => page.id === selectedWikiPageId) ?? null,
    [selectedWikiPageId, state?.wikiPages]
  );
  const selectedRun = useMemo(() => state?.agentRuns.find((run) => run.id === selectedRunId) ?? null, [selectedRunId, state?.agentRuns]);

  useEffect(() => {
    if (!selectedWorkItem) return;
    setWorkDraft(selectedWorkItem);
  }, [selectedWorkItem?.id]);

  useEffect(() => {
    if (!selectedWikiPage) return;
    setWikiDraft(selectedWikiPage);
  }, [selectedWikiPage?.id]);

  useEffect(() => {
    if (!selectedRun) return;
    setRunDraft(selectedRun);
  }, [selectedRun?.id]);

  const refreshPreviews = useCallback(async (item: PilotWorkItem | null) => {
    if (!item) return;
    setIsLoading(true);
    setError("");
    try {
      const [context, provider] = await Promise.all([
        bridgePost<ContextPreview>("/context/preview", { query: item.contextQuery || item.title }),
        bridgePost<ProviderPreview>("/providers/preview", { provider: item.provider, task_path: item.externalId || item.id }),
      ]);
      setContextPreview(context);
      setProviderPreview(provider);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Life OS backend request failed");
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshPreviews(selectedWorkItem);
  }, [refreshPreviews, selectedWorkItem?.id]);

  const saveWorkItem = async () => {
    if (!workDraft) return;
    setIsSaving(true);
    setError("");
    try {
      const nextState = await bridgePost<PilotState>("/pilot/work-items/upsert", { item: workDraft });
      setState(nextState);
      setSelectedWorkItemId(workDraft.id || nextState.workItems[0]?.id || "");
      await refreshPreviews(workDraft);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save work item");
    } finally {
      setIsSaving(false);
    }
  };

  const saveWikiPage = async () => {
    if (!wikiDraft) return;
    setIsSaving(true);
    setError("");
    try {
      const nextState = await bridgePost<PilotState>("/pilot/wiki-pages/upsert", { item: wikiDraft });
      setState(nextState);
      setSelectedWikiPageId(wikiDraft.id || nextState.wikiPages[0]?.id || "");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save wiki page");
    } finally {
      setIsSaving(false);
    }
  };

  const prepareRun = async () => {
    const item = workDraft ?? selectedWorkItem;
    if (!item?.id) return;
    setIsSaving(true);
    setError("");
    try {
      const nextState = await bridgePost<PilotState>("/pilot/agent-runs/prepare", { workItemId: item.id });
      setState(nextState);
      setSelectedRunId(nextState.agentRuns[0]?.id || "");
      setRunDraft(nextState.agentRuns[0] ?? null);
      setActiveView("runs");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not prepare agent run");
    } finally {
      setIsSaving(false);
    }
  };

  const saveRun = async () => {
    if (!runDraft) return;
    setIsSaving(true);
    setError("");
    try {
      const nextState = await bridgePost<PilotState>("/pilot/agent-runs/upsert", { item: runDraft });
      setState(nextState);
      setSelectedRunId(runDraft.id || nextState.agentRuns[0]?.id || "");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save agent run");
    } finally {
      setIsSaving(false);
    }
  };

  const createWorkItem = () => {
    const item: PilotWorkItem = {
      id: nextLocalId(state?.workItems ?? [], "LIFE"),
      title: "New Life OS work item",
      status: "Backlog",
      priority: "Medium",
      provider: "codex_cli",
      externalId: "new_life_os_work_item",
      contextQuery: "Опиши задачу для Codex через Plane work item",
      description: "",
      acceptance: "",
      linkedWikiPageId: selectedWikiPageId,
    };
    setActiveView("board");
    setSelectedWorkItemId(item.id);
    setWorkDraft(item);
  };

  const createWikiPage = () => {
    const page: WikiPage = {
      id: nextLocalId(state?.wikiPages ?? [], "WIKI"),
      title: "New wiki page",
      status: "Draft",
      sourcePath: "projects/life-os/wiki/new-page.md",
      body: "",
    };
    setActiveView("wiki");
    setSelectedWikiPageId(page.id);
    setWikiDraft(page);
  };

  const visibleWorkItems = useMemo(() => {
    const items = state?.workItems ?? [];
    const merged = workDraft && !items.some((item) => item.id === workDraft.id) ? [workDraft, ...items] : items.map((item) => (item.id === workDraft?.id ? workDraft : item));
    return filterByQuery(merged, query, (item) => `${item.id} ${item.title} ${item.description} ${item.provider}`);
  }, [query, state?.workItems, workDraft]);

  const visibleWikiPages = useMemo(
    () => {
      const pages = state?.wikiPages ?? [];
      const merged =
        wikiDraft && !pages.some((page) => page.id === wikiDraft.id) ? [wikiDraft, ...pages] : pages.map((page) => (page.id === wikiDraft?.id ? wikiDraft : page));
      return filterByQuery(merged, query, (page) => `${page.id} ${page.title} ${page.body} ${page.sourcePath}`);
    },
    [query, state?.wikiPages, wikiDraft]
  );

  const visibleRuns = useMemo(() => {
    const runs = state?.agentRuns ?? [];
    const merged = runDraft && !runs.some((run) => run.id === runDraft.id) ? [runDraft, ...runs] : runs.map((run) => (run.id === runDraft?.id ? runDraft : run));
    return filterByQuery(merged, query, (run) => `${run.id} ${run.title} ${run.workItemId} ${run.summary} ${run.provider}`);
  }, [query, runDraft, state?.agentRuns]);

  return (
    <>
      <PageHead title="Life OS Board" />
      <main className="flex h-screen w-full overflow-hidden bg-surface-1 text-primary">
        <aside className="flex w-64 shrink-0 flex-col border-r border-subtle bg-surface-2">
          <div className="flex h-11 items-center gap-2 border-b border-subtle px-3">
            <div className="grid h-6 w-6 place-items-center rounded bg-custom-primary-500 text-white">
              <GalleryVerticalEnd className="h-3.5 w-3.5" />
            </div>
            <div className="min-w-0">
              <div className="truncate text-sm font-semibold">Life OS</div>
              <div className="truncate text-[11px] text-tertiary">{state?.project.workspace ?? "Plane workspace"}</div>
            </div>
          </div>
          <nav className="flex flex-col gap-1 p-2 text-sm">
            {views.map((view) => (
              <SidebarItem key={view.key} active={activeView === view.key} icon={view.icon} label={view.label} onClick={() => setActiveView(view.key)} />
            ))}
          </nav>
          <div className="mt-2 border-t border-subtle px-3 py-3">
            <div className="mb-2 text-xs font-medium uppercase text-tertiary">Projects</div>
            <button
              type="button"
              onClick={() => setActiveView("board")}
              className="flex w-full items-center justify-between rounded px-2 py-1.5 text-left text-sm hover:bg-surface-3"
            >
              <span className="truncate">{state?.project.name ?? "Life OS Plane"}</span>
              <span className="text-xs text-tertiary">{state?.workItems.length ?? 0}</span>
            </button>
          </div>
          <div className="mt-auto border-t border-subtle p-3 text-xs leading-5 text-tertiary">
            Markdown is canonical. Plane UI edits are persisted through Life OS Core.
          </div>
        </aside>

        <section className="flex min-w-0 flex-1 flex-col">
          <header className="flex h-11 shrink-0 items-center justify-between border-b border-subtle bg-surface-1 px-4">
            <div className="flex min-w-0 items-center gap-2">
              <h1 className="truncate text-sm font-semibold">{viewTitle(activeView)}</h1>
              <ChevronDown className="h-4 w-4 shrink-0 text-tertiary" />
              {state?.updatedAt && <span className="truncate text-xs text-tertiary">Updated {state.updatedAt}</span>}
            </div>
            <div className="flex items-center gap-2">
              <label className="flex h-8 w-64 items-center gap-2 rounded border border-subtle bg-surface-1 px-2 text-xs text-tertiary">
                <Search className="h-3.5 w-3.5 shrink-0" />
                <input
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  className="min-w-0 flex-1 bg-transparent text-xs text-primary outline-none"
                  placeholder="Search current view"
                />
              </label>
              <button type="button" className="inline-flex h-8 items-center gap-1.5 rounded border border-subtle px-2.5 text-xs hover:bg-surface-2">
                <ListFilter className="h-3.5 w-3.5" />
                Filters
              </button>
              <button type="button" onClick={loadState} className="inline-flex h-8 items-center gap-1.5 rounded border border-subtle px-2.5 text-xs hover:bg-surface-2">
                <RefreshCw className={cn("h-3.5 w-3.5", isLoading && "animate-spin")} />
                Refresh
              </button>
              {activeView === "wiki" ? (
                <PrimaryButton onClick={createWikiPage} label="Wiki page" icon={<Plus className="h-3.5 w-3.5" />} />
              ) : (
                <PrimaryButton onClick={createWorkItem} label="Work item" icon={<Plus className="h-3.5 w-3.5" />} />
              )}
            </div>
          </header>

          <div className="flex min-h-0 flex-1">
            <div className="min-w-0 flex-1 border-r border-subtle">
              {!state ? (
                <LoadingPane />
              ) : activeView === "board" ? (
                <BoardView items={visibleWorkItems} selectedId={selectedWorkItemId} onSelect={(id) => setSelectedWorkItemId(id)} />
              ) : activeView === "wiki" ? (
                <WikiList pages={visibleWikiPages} selectedId={selectedWikiPageId} onSelect={(id) => setSelectedWikiPageId(id)} />
              ) : (
                <RunsList runs={visibleRuns} selectedId={selectedRunId} onSelect={(id) => setSelectedRunId(id)} />
              )}
            </div>

            <aside className="flex w-[460px] shrink-0 flex-col bg-surface-1">
              <div className="flex h-11 items-center justify-between border-b border-subtle px-4">
                <div className="flex min-w-0 items-center gap-2 text-sm font-semibold">
                  <PanelRight className="h-4 w-4 shrink-0 text-tertiary" />
                  <span className="truncate">Detail</span>
                </div>
                <div className="flex items-center gap-2">
                  {activeView === "board" && (
                    <button type="button" onClick={prepareRun} className="inline-flex h-7 items-center gap-1.5 rounded px-2 text-xs hover:bg-surface-2">
                      <Bot className="h-3.5 w-3.5" />
                      Prepare run
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={activeView === "wiki" ? saveWikiPage : activeView === "runs" ? saveRun : saveWorkItem}
                    disabled={isSaving || (activeView === "wiki" ? !wikiDraft : activeView === "board" ? !workDraft : !runDraft)}
                    className="inline-flex h-7 items-center gap-1.5 rounded bg-custom-primary-100 px-2 text-xs font-medium text-custom-primary-1000 disabled:opacity-50"
                  >
                    {isSaving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
                    Save
                  </button>
                </div>
              </div>

              <div className="min-h-0 flex-1 overflow-auto">
                {activeView === "board" ? (
                  <WorkItemDetail
                    draft={workDraft}
                    contextPreview={contextPreview}
                    providerPreview={providerPreview}
                    isLoading={isLoading}
                    onChange={setWorkDraft}
                    onRefresh={() => refreshPreviews(workDraft ?? selectedWorkItem)}
                  />
                ) : activeView === "wiki" ? (
                  <WikiDetail draft={wikiDraft} onChange={setWikiDraft} />
                ) : (
                  <RunDetail draft={runDraft} workItem={state?.workItems.find((item) => item.id === runDraft?.workItemId) ?? null} onChange={setRunDraft} />
                )}

                {error && <div className="mx-4 mb-4 rounded border border-red-300 bg-red-50 p-3 text-sm text-red-700">{error}</div>}
              </div>
            </aside>
          </div>
        </section>
      </main>
    </>
  );
}

function BoardView({ items, selectedId, onSelect }: { items: PilotWorkItem[]; selectedId: string; onSelect: (id: string) => void }) {
  return (
    <div className="flex h-full gap-3 overflow-auto p-4">
      {workStatuses.map((status) => {
        const columnItems = items.filter((item) => item.status === status);
        return (
          <section key={status} className="flex w-72 shrink-0 flex-col rounded border border-subtle bg-surface-2">
            <div className="flex h-10 items-center justify-between border-b border-subtle px-3">
              <div className="flex items-center gap-2 text-sm font-semibold">
                <span className={cn("h-2 w-2 rounded-full", workStatusColor[status])} />
                {status}
              </div>
              <span className="text-xs text-tertiary">{columnItems.length}</span>
            </div>
            <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-auto p-2">
              {columnItems.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelect(item.id)}
                  className={cn(
                    "rounded border border-subtle bg-surface-1 p-3 text-left shadow-sm hover:border-custom-primary-300",
                    selectedId === item.id && "border-custom-primary-500 ring-1 ring-custom-primary-200"
                  )}
                >
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-tertiary">{item.id}</span>
                    <span className="rounded bg-surface-2 px-1.5 py-0.5 text-[11px] text-secondary">{item.priority}</span>
                  </div>
                  <div className="line-clamp-2 text-sm font-medium leading-5">{item.title}</div>
                  <div className="mt-2 truncate text-xs text-tertiary">{item.provider}</div>
                </button>
              ))}
              {columnItems.length === 0 && <div className="rounded border border-dashed border-subtle p-3 text-xs text-tertiary">No work items</div>}
            </div>
          </section>
        );
      })}
    </div>
  );
}

function WikiList({ pages, selectedId, onSelect }: { pages: WikiPage[]; selectedId: string; onSelect: (id: string) => void }) {
  return (
    <div className="h-full overflow-auto">
      <div className="grid h-9 grid-cols-[96px_1fr_120px_260px] items-center border-b border-subtle bg-surface-2 px-4 text-xs font-medium text-tertiary">
        <div>ID</div>
        <div>Title</div>
        <div>Status</div>
        <div>Source</div>
      </div>
      {pages.map((page) => (
        <button
          key={page.id}
          type="button"
          onClick={() => onSelect(page.id)}
          className={cn(
            "grid min-h-12 w-full grid-cols-[96px_1fr_120px_260px] items-center border-b border-subtle px-4 text-left text-sm hover:bg-surface-2",
            selectedId === page.id && "bg-custom-primary-50"
          )}
        >
          <div className="font-medium text-tertiary">{page.id}</div>
          <div className="truncate pr-4 font-medium">{page.title}</div>
          <div className="text-xs text-secondary">{page.status}</div>
          <div className="truncate text-xs text-tertiary">{page.sourcePath}</div>
        </button>
      ))}
    </div>
  );
}

function RunsList({ runs, selectedId, onSelect }: { runs: AgentRun[]; selectedId: string; onSelect: (id: string) => void }) {
  return (
    <div className="h-full overflow-auto">
      <div className="grid h-9 grid-cols-[96px_1fr_110px_120px_120px] items-center border-b border-subtle bg-surface-2 px-4 text-xs font-medium text-tertiary">
        <div>ID</div>
        <div>Run</div>
        <div>Status</div>
        <div>Provider</div>
        <div>Work item</div>
      </div>
      {runs.map((run) => (
        <button
          key={run.id}
          type="button"
          onClick={() => onSelect(run.id)}
          className={cn(
            "grid min-h-12 w-full grid-cols-[96px_1fr_110px_120px_120px] items-center border-b border-subtle px-4 text-left text-sm hover:bg-surface-2",
            selectedId === run.id && "bg-custom-primary-50"
          )}
        >
          <div className="font-medium text-tertiary">{run.id}</div>
          <div className="truncate pr-4 font-medium">{run.title}</div>
          <div className="flex items-center gap-1.5 text-xs text-secondary">
            <span className={cn("h-2 w-2 rounded-full", runStatusColor[run.status])} />
            {run.status}
          </div>
          <div className="truncate text-xs text-secondary">{run.provider}</div>
          <div className="truncate text-xs text-tertiary">{run.workItemId}</div>
        </button>
      ))}
    </div>
  );
}

function WorkItemDetail({
  draft,
  contextPreview,
  providerPreview,
  isLoading,
  onChange,
  onRefresh,
}: {
  draft: PilotWorkItem | null;
  contextPreview: ContextPreview | null;
  providerPreview: ProviderPreview | null;
  isLoading: boolean;
  onChange: (draft: PilotWorkItem) => void;
  onRefresh: () => void;
}) {
  if (!draft) return <EmptyDetail message="Select or create a work item." />;
  const update = <K extends keyof PilotWorkItem>(key: K, value: PilotWorkItem[K]) => onChange({ ...draft, [key]: value });
  return (
    <>
      <Section title="Work item">
        <Field label="ID">
          <input value={draft.id} onChange={(event) => update("id", event.target.value)} className={inputClassName} />
        </Field>
        <Field label="Title">
          <input value={draft.title} onChange={(event) => update("title", event.target.value)} className={inputClassName} />
        </Field>
        <div className="grid grid-cols-2 gap-2">
          <Field label="Status">
            <Select value={draft.status} options={workStatuses} onChange={(value) => update("status", value as WorkStatus)} />
          </Field>
          <Field label="Priority">
            <Select value={draft.priority} options={priorities} onChange={(value) => update("priority", value as Priority)} />
          </Field>
        </div>
        <Field label="Provider">
          <Select value={draft.provider} options={providers} onChange={(value) => update("provider", value as ProviderKey)} />
        </Field>
        <Field label="Description">
          <textarea value={draft.description} onChange={(event) => update("description", event.target.value)} className={textareaClassName} rows={4} />
        </Field>
        <Field label="Acceptance">
          <textarea value={draft.acceptance} onChange={(event) => update("acceptance", event.target.value)} className={textareaClassName} rows={3} />
        </Field>
      </Section>

      <Section title="Life OS context">
        <Field label="Context query">
          <textarea value={draft.contextQuery} onChange={(event) => update("contextQuery", event.target.value)} className={textareaClassName} rows={3} />
        </Field>
        <button type="button" onClick={onRefresh} className="mb-3 inline-flex h-7 items-center gap-1.5 rounded border border-subtle px-2 text-xs hover:bg-surface-2">
          {isLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
          Preview context
        </button>
        <div className="mb-2 text-xs text-tertiary">profile: {contextPreview?.profile ?? "not loaded"}</div>
        <div className="flex flex-col gap-2">
          {(contextPreview?.included ?? []).slice(0, 5).map((item) => (
            <div key={`${item.old_path}-${item.new_path}`} className="rounded border border-subtle px-3 py-2">
              <div className="truncate text-sm font-medium">{item.title || item.new_path}</div>
              <div className="mt-1 truncate text-xs text-tertiary">{item.new_path}</div>
            </div>
          ))}
          {(contextPreview?.included ?? []).length === 0 && <div className="text-xs text-tertiary">No context selected yet.</div>}
        </div>
      </Section>

      <Section title="Provider">
        <div className="rounded border border-subtle p-3">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-sm font-semibold">
                <ShieldCheck className="h-4 w-4 text-green-600" />
                {providerPreview?.provider ?? draft.provider}
              </div>
              <div className="mt-1 truncate text-xs text-tertiary">{providerPreview?.executable || providerPreview?.setup_hint || "Checking provider"}</div>
            </div>
            <span className={cn("rounded px-2 py-1 text-xs font-medium", providerPreview?.installed ? "bg-green-50 text-green-700" : "bg-amber-50 text-amber-700")}>
              {providerPreview?.installed ? "ready" : "missing"}
            </span>
          </div>
          <div className="mt-3 rounded bg-surface-2 p-2 text-xs leading-5 text-secondary">
            {(providerPreview?.command_preview ?? []).join(" ") || "No command preview yet"}
          </div>
        </div>
      </Section>

      <Section title="Mirror">
        <div className="grid grid-cols-1 gap-2 text-xs">
          <MirrorRow label="external_source" value="life_os_markdown" />
          <MirrorRow label="external_id" value={draft.externalId || "not set"} />
          <MirrorRow label="canonical owner" value="Markdown/Git" />
        </div>
      </Section>
    </>
  );
}

function WikiDetail({ draft, onChange }: { draft: WikiPage | null; onChange: (draft: WikiPage) => void }) {
  if (!draft) return <EmptyDetail message="Select or create a wiki page." />;
  const update = <K extends keyof WikiPage>(key: K, value: WikiPage[K]) => onChange({ ...draft, [key]: value });
  return (
    <>
      <Section title="Wiki page">
        <Field label="ID">
          <input value={draft.id} onChange={(event) => update("id", event.target.value)} className={inputClassName} />
        </Field>
        <Field label="Title">
          <input value={draft.title} onChange={(event) => update("title", event.target.value)} className={inputClassName} />
        </Field>
        <Field label="Status">
          <Select value={draft.status} options={wikiStatuses} onChange={(value) => update("status", value as WikiStatus)} />
        </Field>
        <Field label="Markdown source">
          <input value={draft.sourcePath} onChange={(event) => update("sourcePath", event.target.value)} className={inputClassName} />
        </Field>
      </Section>
      <Section title="Body">
        <textarea value={draft.body} onChange={(event) => update("body", event.target.value)} className={cn(textareaClassName, "min-h-80 font-mono text-xs")} />
      </Section>
    </>
  );
}

function RunDetail({ draft, workItem, onChange }: { draft: AgentRun | null; workItem: PilotWorkItem | null; onChange: (draft: AgentRun) => void }) {
  if (!draft) return <EmptyDetail message="Select an agent run or prepare one from a work item." />;
  const update = <K extends keyof AgentRun>(key: K, value: AgentRun[K]) => onChange({ ...draft, [key]: value });
  return (
    <>
      <Section title="Run">
        <div className="mb-2 flex items-center gap-2">
          <span className={cn("h-2 w-2 rounded-full", runStatusColor[draft.status])} />
          <span className="text-xs font-medium text-tertiary">{draft.id}</span>
        </div>
        <Field label="Title">
          <input value={draft.title} onChange={(event) => update("title", event.target.value)} className={inputClassName} />
        </Field>
        <div className="grid grid-cols-2 gap-2">
          <Field label="Status">
            <Select value={draft.status} options={runStatuses} onChange={(value) => update("status", value as RunStatus)} />
          </Field>
          <Field label="Provider">
            <Select value={draft.provider} options={providers} onChange={(value) => update("provider", value as ProviderKey)} />
          </Field>
        </div>
        <Field label="Summary">
          <textarea value={draft.summary} onChange={(event) => update("summary", event.target.value)} className={textareaClassName} rows={4} />
        </Field>
      </Section>
      <Section title="Linked work item">
        <div className="rounded border border-subtle p-3">
          <div className="text-xs font-medium text-tertiary">{draft.workItemId}</div>
          <div className="mt-1 text-sm font-medium">{workItem?.title ?? "Work item not found"}</div>
        </div>
      </Section>
      <Section title="Execution contract">
        <Field label="Mode">
          <input value={draft.mode} onChange={(event) => update("mode", event.target.value)} className={inputClassName} />
        </Field>
        <div className="grid grid-cols-1 gap-2 text-xs">
          <MirrorRow label="provider" value={draft.provider} />
          <MirrorRow label="status" value={draft.status} />
          <MirrorRow label="mode" value={draft.mode || "dry_run"} />
        </div>
        <div className="mt-3 rounded bg-surface-2 p-3 text-xs leading-5 text-secondary">{draft.commandPreview.join(" ") || "No command preview"}</div>
      </Section>
      <Section title="Safety">
        <div className="flex items-start gap-2 rounded border border-subtle p-3 text-sm leading-6 text-secondary">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-green-600" />
          Browser actions create or update run records only. Provider execution is a backend action and is not triggered here.
        </div>
      </Section>
    </>
  );
}

function SidebarItem({ icon, label, active = false, onClick }: { icon: ReactNode; label: string; active?: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "flex items-center gap-2 rounded px-2 py-1.5 text-left hover:bg-surface-3",
        active ? "bg-surface-3 font-medium text-primary" : "text-secondary"
      )}
    >
      {icon}
      {label}
    </button>
  );
}

function PrimaryButton({ icon, label, onClick }: { icon: ReactNode; label: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="inline-flex h-8 items-center gap-1.5 rounded bg-custom-primary-100 px-2.5 text-xs font-medium text-custom-primary-1000">
      {icon}
      {label}
    </button>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="border-b border-subtle p-4">
      <h3 className="mb-3 text-xs font-semibold uppercase text-tertiary">{title}</h3>
      {children}
    </section>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="mb-3 block">
      <span className="mb-1 block text-xs font-medium text-tertiary">{label}</span>
      {children}
    </label>
  );
}

function Select({ value, options, onChange }: { value: string; options: string[]; onChange: (value: string) => void }) {
  return (
    <select value={value} onChange={(event) => onChange(event.target.value)} className={inputClassName}>
      {options.map((option) => (
        <option key={option} value={option}>
          {option}
        </option>
      ))}
    </select>
  );
}

function MirrorRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-3 rounded border border-subtle px-3 py-2">
      <span className="text-tertiary">{label}</span>
      <span className="truncate font-medium">{value}</span>
    </div>
  );
}

function EmptyDetail({ message }: { message: string }) {
  return <div className="p-4 text-sm text-tertiary">{message}</div>;
}

function LoadingPane() {
  return (
    <div className="grid h-full place-items-center text-sm text-tertiary">
      <div className="flex items-center gap-2">
        <Loader2 className="h-4 w-4 animate-spin" />
        Loading Life OS state
      </div>
    </div>
  );
}

function keepOrFirst<T extends { id: string }>(current: string, items: T[]): string {
  if (current && items.some((item) => item.id === current)) return current;
  return items[0]?.id ?? "";
}

function nextLocalId(items: Array<{ id: string }>, prefix: string): string {
  const next = Math.max(
    0,
    ...items
      .map((item) => item.id.replace(`${prefix}-`, ""))
      .map((value) => Number.parseInt(value, 10))
      .filter((value) => Number.isFinite(value))
  );
  return `${prefix}-${next + 1}`;
}

function filterByQuery<T>(items: T[], query: string, toText: (item: T) => string): T[] {
  const normalized = query.trim().toLowerCase();
  if (!normalized) return items;
  return items.filter((item) => toText(item).toLowerCase().includes(normalized));
}

function viewTitle(view: ViewKey): string {
  if (view === "wiki") return "Wiki";
  if (view === "runs") return "Agent runs";
  return "Board";
}

const inputClassName =
  "h-8 w-full rounded border border-subtle bg-surface-1 px-2 text-sm text-primary outline-none focus:border-custom-primary-400";
const textareaClassName =
  "w-full resize-none rounded border border-subtle bg-surface-1 px-2 py-2 text-sm leading-5 text-primary outline-none focus:border-custom-primary-400";
