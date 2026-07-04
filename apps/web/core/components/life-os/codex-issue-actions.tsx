/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Bot,
  CircleCheck,
  Clipboard,
  FileText,
  Play,
  RefreshCw,
  RotateCcw,
  Square,
  TriangleAlert,
  UserCheck,
  X,
} from "lucide-react";
// plane imports
import { Button } from "@plane/propel/button";
import { TOAST_TYPE, setToast } from "@plane/propel/toast";
import { Tooltip } from "@plane/propel/tooltip";
import { copyTextToClipboard, getTextContent } from "@plane/utils";
// hooks
import { useIssueDetail } from "@/hooks/store/use-issue-detail";
import { useProject } from "@/hooks/store/use-project";

const LIFE_OS_BRIDGE_PATH = "/life-api";

type Props = {
  workspaceSlug: string;
  projectId: string;
  issueId: string;
};

type ResolvedSkill = {
  id?: string;
  name?: string;
  local_path?: string;
  prompt_summary?: string;
  summary?: string;
  source_groups?: string[];
};

type RunPlanSummary = {
  runId: string;
  status: string;
  provider: AgentProvider;
  sandbox: string;
  contextQuery: string;
  contextProfile: string;
  validation: string;
  skills: ResolvedSkill[];
  skillIds: string[];
  questions: string[];
  risks: string[];
  error?: string;
  runPath?: string;
  logPath?: string;
  artifacts?: RunArtifact[];
  parentRunId?: string;
  completedAt?: string;
};

type AgentPreflightResult = {
  ok?: boolean;
  run?: {
    id?: string;
    status?: string;
    provider?: AgentProvider;
  };
  plan?: {
    provider?: AgentProvider;
    sandbox?: string;
    contextQuery?: string;
    contextProfile?: string;
    validation?: string;
    skills?: ResolvedSkill[];
    skillIds?: string[];
    questions?: string[];
    risks?: string[];
  };
};

type AgentStartResult = {
  ok?: boolean;
  run?: {
    id?: string;
    status?: string;
    error?: string;
    runPath?: string;
    logPath?: string;
    artifacts?: RunArtifact[];
    parentRunId?: string;
    completedAt?: string;
  };
};

type AgentArtifactResponse = {
  ok?: boolean;
  artifacts?: RunArtifact[];
  error?: string;
};

type AgentRun = {
  id?: string;
  status?: string;
  provider?: AgentProvider;
  error?: string;
  plan?: {
    provider?: AgentProvider;
    sandbox?: string;
    contextQuery?: string;
    contextProfile?: string;
    validation?: string;
    skills?: ResolvedSkill[];
    skillIds?: string[];
    questions?: string[];
    risks?: string[];
  };
  sandbox?: string;
  skills?: ResolvedSkill[];
  skillIds?: string[];
  runPath?: string;
  logPath?: string;
  artifacts?: RunArtifact[];
  parentRunId?: string;
  completedAt?: string;
};

type RunArtifact = {
  id?: string;
  kind?: string;
  label?: string;
  path?: string;
  url?: string;
};

type AgentRunsResponse = {
  ok?: boolean;
  active?: AgentRun[];
  recent?: AgentRun[];
  events?: Record<string, CodexEvent[]>;
  error?: string;
};

type CodexEvent = {
  id: string;
  event: string;
  at?: string;
  phase?: string;
  label?: string;
  message?: string;
  stream?: string;
  text?: string;
  error?: string;
};

type AgentProvider = "codex_cli" | "claude_code";

const PROVIDER_LABELS: Record<AgentProvider, string> = {
  codex_cli: "Codex",
  claude_code: "Claude",
};

const TERMINAL_RUN_STATUSES = new Set(["completed", "failed", "stopped", "canceled"]);

const messageId = () => `${Date.now()}-${Math.random().toString(36).slice(2)}`;

const bridgePost = async <T,>(path: string, payload: Record<string, unknown>): Promise<T> => {
  const response = await fetch(`${LIFE_OS_BRIDGE_PATH}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok || result?.ok === false) {
    throw new Error(result?.error || result?.message || `Life OS bridge returned HTTP ${response.status}`);
  }
  return result as T;
};

const bridgeGet = async <T,>(path: string): Promise<T> => {
  const response = await fetch(`${LIFE_OS_BRIDGE_PATH}${path}`);
  const result = await response.json().catch(() => ({}));
  if (!response.ok || result?.ok === false) {
    throw new Error(result?.error || result?.message || `Life OS bridge returned HTTP ${response.status}`);
  }
  return result as T;
};

const compactOutput = (value: string, limit = 700) => (value.length > limit ? `${value.slice(0, limit)}...` : value);

const runStatusLabel = (status: string) => {
  if (status === "waiting_for_approval") return "planned";
  if (status === "queued") return "queued";
  if (status === "running") return "running";
  if (status === "canceling") return "canceling";
  if (status === "completed") return "completed";
  if (status === "failed") return "failed";
  if (status === "canceled") return "canceled";
  if (status === "stopped") return "stopped";
  return status || "unknown";
};

const normalizeRunEvents = (events: CodexEvent[] = []) =>
  events.map((event) => ({
    ...event,
    id: event.id || messageId(),
    label: event.label || event.phase || event.event,
  }));

const runArtifacts = (runPlan: RunPlanSummary | null) => {
  if (!runPlan) return [];
  const artifacts: RunArtifact[] = [...(runPlan.artifacts || [])];
  if (runPlan.runPath && !artifacts.some((item) => item.path === runPlan.runPath)) {
    artifacts.push({ id: "runPath", kind: "result", label: "RunResult", path: runPlan.runPath, url: `/life-files/${runPlan.runPath}` });
  }
  if (runPlan.logPath && !artifacts.some((item) => item.path === runPlan.logPath)) {
    artifacts.push({ id: "logPath", kind: "log", label: "Log", path: runPlan.logPath, url: `/life-files/${runPlan.logPath}` });
  }
  return artifacts.filter((item) => item.path || item.url);
};

const runCanCancel = (status: string) => Boolean(status) && !TERMINAL_RUN_STATUSES.has(status);

const runCanRetry = (status: string) => ["failed", "canceled", "stopped"].includes(status);

const runPlanFromRun = (run: AgentRun, fallbackProvider: AgentProvider): RunPlanSummary => {
  const plan = run.plan || {};
  return {
    runId: run.id || "",
    status: run.status || "unknown",
    provider: run.provider || plan.provider || fallbackProvider,
    sandbox: run.sandbox || plan.sandbox || "workspace-write",
    contextQuery: plan.contextQuery || "",
    contextProfile: plan.contextProfile || "minimal",
    validation: plan.validation || "",
    skills: run.skills || plan.skills || [],
    skillIds: run.skillIds || plan.skillIds || [],
    questions: plan.questions || [],
    risks: plan.risks || [],
    error: run.error || "",
    runPath: run.runPath || "",
    logPath: run.logPath || "",
    artifacts: run.artifacts || [],
    parentRunId: run.parentRunId || "",
    completedAt: run.completedAt || "",
  };
};

export function LifeOsCodexIssueActions({ workspaceSlug, projectId, issueId }: Props) {
  const [providerId, setProviderId] = useState<AgentProvider>("codex_cli");
  const [isAgentPanelCollapsed, setIsAgentPanelCollapsed] = useState(true);
  const [isPreparing, setIsPreparing] = useState(false);
  const [isStartingRun, setIsStartingRun] = useState(false);
  const [isCancelingRun, setIsCancelingRun] = useState(false);
  const [isRetryingRun, setIsRetryingRun] = useState(false);
  const [isRefreshingRun, setIsRefreshingRun] = useState(false);
  const [lastResult, setLastResult] = useState<string>("");
  const [runPlan, setRunPlan] = useState<RunPlanSummary | null>(null);
  const [codexEvents, setCodexEvents] = useState<CodexEvent[]>([]);
  const lastTerminalRunRef = useRef("");
  const {
    activity: { fetchActivities },
    comment: { fetchComments },
    issue: { getIssueById },
  } = useIssueDetail();
  const { getProjectById } = useProject();

  const issue = getIssueById(issueId);
  const project = getProjectById(projectId);
  const issueIdentifier = project && issue ? `${project.identifier}-${issue.sequence_id}` : issueId;
  const description = getTextContent(issue?.description_html || "").trim();

  const refreshPlaneActivity = useCallback(async () => {
    const results = await Promise.allSettled([
      fetchComments(workspaceSlug, projectId, issueId, "mutate"),
      fetchActivities(workspaceSlug, projectId, issueId, "mutate"),
    ]);
    const failed = results.filter((result) => result.status === "rejected");
    if (failed.length > 0) {
      console.debug("Life OS best-effort activity refresh did not complete after agent action", failed);
    }
  }, [fetchActivities, fetchComments, issueId, projectId, workspaceSlug]);

  const loadExistingAgentRun = useCallback(async () => {
    if (!issueId || !projectId) return;
    try {
      const params = new URLSearchParams({ issue_id: issueId, project_id: projectId });
      const payload = await bridgeGet<AgentRunsResponse>(`/life-os/agent-runs?${params.toString()}`);
      const runs = [...(payload.active || []), ...(payload.recent || [])];
      const run = runs[0];
      if (!run?.id) return;
      const nextPlan = runPlanFromRun(run, providerId);
      setRunPlan(nextPlan);
      const events = normalizeRunEvents(payload.events?.[nextPlan.runId] || []);
      setCodexEvents(events);
      setLastResult(
        nextPlan.status === "waiting_for_approval"
          ? `Run ${nextPlan.runId} is ready. Click Run Codex to start backend execution.`
          : `Run ${nextPlan.runId} is ${runStatusLabel(nextPlan.status)}.`
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unknown bridge error";
      setLastResult(`Could not load existing agent run: ${message}`);
    }
  }, [issueId, projectId, providerId]);

  useEffect(() => {
    setRunPlan(null);
    setCodexEvents([]);
    setLastResult("");
    lastTerminalRunRef.current = "";
    void loadExistingAgentRun();
  }, [loadExistingAgentRun]);

  const syncRunPlanStatus = useCallback(
    async (runId: string, options?: { silent?: boolean }) => {
      if (!runId) return null;
      if (!options?.silent) setIsRefreshingRun(true);
      try {
        const params = new URLSearchParams({ issue_id: issueId, project_id: projectId });
        const payload = await bridgeGet<AgentRunsResponse>(`/life-os/agent-runs?${params.toString()}`);
        const runs = [...(payload.active || []), ...(payload.recent || [])];
        const run = runs.find((candidate) => candidate.id === runId);
        if (!run) {
          if (!options?.silent) setLastResult(`Run ${runId} was not found in Life OS backend state.`);
          return null;
        }
        const nextStatus = String(run.status || "unknown");
        setRunPlan((current) =>
          current && current.runId === runId
            ? {
                ...current,
                status: nextStatus,
                error: run.error || "",
                runPath: run.runPath || "",
                logPath: run.logPath || "",
                artifacts: run.artifacts || [],
                parentRunId: run.parentRunId || current.parentRunId || "",
                completedAt: run.completedAt || "",
              }
            : current
        );
        const events = normalizeRunEvents(payload.events?.[runId] || []);
        if (events.length) setCodexEvents(events);
        if (!options?.silent || TERMINAL_RUN_STATUSES.has(nextStatus)) {
          if (nextStatus === "completed") {
            setLastResult(`Codex run ${runId} completed${run.runPath ? `. RunResult: ${run.runPath}` : "."}`);
          } else if (nextStatus === "failed") {
            setLastResult(`Codex run ${runId} failed: ${run.error || "Unknown error"}`);
          } else if (nextStatus === "canceled") {
            setLastResult(`Codex run ${runId} was canceled.`);
          } else {
            setLastResult(`Codex run ${runId} is ${runStatusLabel(nextStatus)}.`);
          }
        }
        if (
          TERMINAL_RUN_STATUSES.has(nextStatus) &&
          runId !== lastTerminalRunRef.current &&
          run.completedAt &&
          Date.now() - Date.parse(run.completedAt) < 120_000
        ) {
          lastTerminalRunRef.current = runId;
          void refreshPlaneActivity();
        }
        return run;
      } finally {
        if (!options?.silent) setIsRefreshingRun(false);
      }
    },
    [issueId, projectId, refreshPlaneActivity]
  );

  useEffect(() => {
    if (!runPlan?.runId || TERMINAL_RUN_STATUSES.has(runPlan.status)) return;
    const intervalId = window.setInterval(() => {
      void syncRunPlanStatus(runPlan.runId, { silent: true });
    }, 2000);
    return () => window.clearInterval(intervalId);
  }, [runPlan?.runId, runPlan?.status, syncRunPlanStatus]);

  const draftPrompt = useMemo(() => {
    if (!issue) return "";
    const url = typeof window !== "undefined" ? window.location.href : "";
    return [
      `You are ${PROVIDER_LABELS[providerId]} working through the Life OS agent bridge.`,
      "",
      "Use the repo instructions and relevant skills before editing. Keep this as one bounded slice.",
      "",
      `Workspace: ${workspaceSlug}`,
      `Plane project: ${project?.name || projectId}`,
      `Work item: ${issueIdentifier}`,
      `URL: ${url}`,
      "",
      "Task:",
      issue.name,
      "",
      "Context from Plane:",
      description || "_No description yet._",
      "",
      "Expected result:",
      "- Produce a reviewable change or a clear blocker.",
      "- Preserve existing user changes.",
      "- Validate with the smallest relevant checks.",
    ].join("\n");
  }, [description, issue, issueIdentifier, project?.name, projectId, providerId, workspaceSlug]);

  const preflightExtraInstructions = useMemo(
    () =>
      [
        "This task originated in Plane and should be handled through a Life OS provider-neutral agent run.",
        "The first step is a preflight comment with selected skills, context, sandbox, risks, and validation.",
        "Do not execute provider code until Alex clicks the explicit Run Codex button.",
      ].join("\n"),
    []
  );

  if (!issue) return null;

  const handleCopyPrompt = async () => {
    try {
      await copyTextToClipboard(draftPrompt);
      setToast({
        type: TOAST_TYPE.SUCCESS,
        title: "Agent prompt copied",
        message: "Draft prompt copied.",
      });
    } catch (_error) {
      setToast({ type: TOAST_TYPE.ERROR, title: "Could not copy agent prompt" });
    }
  };

  const handlePrepareAgent = async () => {
    setIsPreparing(true);
    setRunPlan(null);
    setCodexEvents((current) => [
      ...current,
      {
        id: messageId(),
        event: "status",
        label: `planning with ${PROVIDER_LABELS[providerId]}`,
        message: "Resolving Life OS skills, context, sandbox, risks, and validation before execution.",
      },
    ]);
    setLastResult("Preparing Life OS Agent preflight...");
    try {
      const preflight = await bridgePost<AgentPreflightResult>("/life-os/agent-runs/preflight", {
        issue_id: issueId,
        project_id: projectId,
        provider: providerId,
        sandbox: "workspace-write",
        context_query: [issue.name, description].filter(Boolean).join("\n\n"),
        extra_instructions: preflightExtraInstructions,
      });
      const plan: RunPlanSummary = {
        runId: preflight.run?.id || "",
        status: preflight.run?.status || "waiting_for_approval",
        provider: preflight.plan?.provider || providerId,
        sandbox: preflight.plan?.sandbox || "workspace-write",
        contextQuery: preflight.plan?.contextQuery || issue.name,
        contextProfile: preflight.plan?.contextProfile || "minimal",
        validation: preflight.plan?.validation || "",
        skills: preflight.plan?.skills || [],
        skillIds: preflight.plan?.skillIds || [],
        questions: preflight.plan?.questions || [],
        risks: preflight.plan?.risks || [],
        logPath: "",
        artifacts: [],
        parentRunId: "",
      };
      setRunPlan(plan);
      setCodexEvents((current) => [
        ...current,
        {
          id: messageId(),
          event: "status",
          label: "waiting for approval",
          message: `${PROVIDER_LABELS[providerId]} preflight is ready. Click Run Codex when you want backend execution to start.`,
        },
      ]);
      const skillLine =
        plan.skills.map((skill) => skill.id || skill.name).filter(Boolean).join(", ") ||
        plan.skillIds.join(", ") ||
        "_none_";
      const resultLines = [
        `Run id: ${plan.runId || "_not returned_"}`,
        `Status: ${plan.status}`,
        `Provider: ${PROVIDER_LABELS[plan.provider] || plan.provider}`,
        `Sandbox: ${plan.sandbox}`,
        `Context profile: ${plan.contextProfile}`,
        `Skills: ${skillLine}`,
      ];
      if (plan.validation) resultLines.push(`Validation: ${plan.validation}`);
      const summaryText = resultLines.join("\n");
      setLastResult(summaryText);
      await refreshPlaneActivity();
      setToast({ type: TOAST_TYPE.SUCCESS, title: "Agent preflight ready", message: "A preflight comment was posted to this ticket." });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unknown bridge error";
      setLastResult(`Agent preflight failed: ${message}`);
      setToast({ type: TOAST_TYPE.ERROR, title: "Agent preflight failed", message });
    } finally {
      setIsPreparing(false);
    }
  };

  const handleStartRun = async () => {
    if (!runPlan?.runId || runPlan.status !== "waiting_for_approval") return;
    if (runPlan.provider !== "codex_cli") {
      setToast({
        type: TOAST_TYPE.ERROR,
        title: "Headless run unavailable",
        message: "Only Codex can run headlessly right now. Use Claude through a handoff until its adapter is added.",
      });
      return;
    }
    setIsStartingRun(true);
    setLastResult(`Starting Codex run ${runPlan.runId}...`);
    try {
      const result = await bridgePost<AgentStartResult>("/life-os/agent-runs/start", { run_id: runPlan.runId });
      const nextStatus = result.run?.status || "queued";
      setRunPlan((current) =>
        current
          ? {
              ...current,
              status: nextStatus,
              error: result.run?.error || "",
              runPath: result.run?.runPath || "",
              logPath: result.run?.logPath || "",
              artifacts: result.run?.artifacts || [],
              parentRunId: result.run?.parentRunId || current.parentRunId || "",
              completedAt: result.run?.completedAt || "",
            }
          : current
      );
      setCodexEvents((current) => [
        ...current,
        {
          id: messageId(),
          event: "status",
          label: "queued",
          message: `Codex run ${runPlan.runId} was approved and queued by the backend.`,
        },
      ]);
      setLastResult(`Codex run ${runPlan.runId} is ${nextStatus}. Watch ticket comments for the result.`);
      setToast({ type: TOAST_TYPE.SUCCESS, title: "Codex run queued" });
      void refreshPlaneActivity();
      void syncRunPlanStatus(runPlan.runId, { silent: true });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unknown bridge error";
      setLastResult(`Codex start failed: ${message}`);
      setToast({ type: TOAST_TYPE.ERROR, title: "Codex start failed", message });
    } finally {
      setIsStartingRun(false);
    }
  };

  const handleCancelRun = async () => {
    if (!runPlan?.runId || !runCanCancel(runPlan.status)) return;
    setIsCancelingRun(true);
    setLastResult(`Canceling Codex run ${runPlan.runId}...`);
    try {
      const result = await bridgePost<AgentStartResult>("/life-os/agent-runs/cancel", { run_id: runPlan.runId });
      const nextStatus = result.run?.status || "canceling";
      setRunPlan((current) =>
        current
          ? {
              ...current,
              status: nextStatus,
              error: result.run?.error || current.error || "",
              runPath: result.run?.runPath || current.runPath || "",
              logPath: result.run?.logPath || current.logPath || "",
              artifacts: result.run?.artifacts || current.artifacts || [],
              completedAt: result.run?.completedAt || current.completedAt || "",
            }
          : current
      );
      setCodexEvents((current) => [
        ...current,
        {
          id: messageId(),
          event: "status",
          label: runStatusLabel(nextStatus),
          message: `Cancel requested for Codex run ${runPlan.runId}.`,
        },
      ]);
      setLastResult(`Codex run ${runPlan.runId} is ${runStatusLabel(nextStatus)}.`);
      setToast({ type: TOAST_TYPE.SUCCESS, title: "Cancel requested" });
      void syncRunPlanStatus(runPlan.runId, { silent: true });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unknown bridge error";
      setLastResult(`Cancel failed: ${message}`);
      setToast({ type: TOAST_TYPE.ERROR, title: "Cancel failed", message });
    } finally {
      setIsCancelingRun(false);
    }
  };

  const handleRetryRun = async () => {
    if (!runPlan?.runId || !runCanRetry(runPlan.status)) return;
    setIsRetryingRun(true);
    setLastResult(`Creating retry for ${runPlan.runId}...`);
    try {
      const result = await bridgePost<AgentStartResult>("/life-os/agent-runs/retry", { run_id: runPlan.runId });
      const retryRunId = result.run?.id || "";
      setRunPlan((current) =>
        current
          ? {
              ...current,
              runId: retryRunId,
              status: result.run?.status || "waiting_for_approval",
              error: "",
              runPath: "",
              logPath: "",
              artifacts: [],
              parentRunId: result.run?.parentRunId || current.runId,
              completedAt: "",
            }
          : current
      );
      lastTerminalRunRef.current = "";
      setCodexEvents((current) => [
        ...current,
        {
          id: messageId(),
          event: "status",
          label: "retry ready",
          message: `Retry ${retryRunId || "_unknown_"} is waiting for approval.`,
        },
      ]);
      setLastResult(`Retry ${retryRunId || "_unknown_"} is ready. Click Run Codex to start it.`);
      setToast({ type: TOAST_TYPE.SUCCESS, title: "Retry ready" });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unknown bridge error";
      setLastResult(`Retry failed: ${message}`);
      setToast({ type: TOAST_TYPE.ERROR, title: "Retry failed", message });
    } finally {
      setIsRetryingRun(false);
    }
  };

  const handleRefreshArtifacts = async () => {
    if (!runPlan?.runId) return;
    try {
      const result = await bridgeGet<AgentArtifactResponse>(`/life-os/agent-runs/${runPlan.runId}/artifacts`);
      setRunPlan((current) => (current ? { ...current, artifacts: result.artifacts || current.artifacts || [] } : current));
      setToast({ type: TOAST_TYPE.SUCCESS, title: "Artifacts refreshed" });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unknown bridge error";
      setToast({ type: TOAST_TYPE.ERROR, title: "Could not load artifacts", message });
    }
  };

  const artifacts = runArtifacts(runPlan);

  if (isAgentPanelCollapsed) {
    return (
      <section className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-subtle bg-surface-2 px-3 py-2">
        <button
          type="button"
          onClick={() => setIsAgentPanelCollapsed(false)}
          className="flex min-w-0 items-center gap-2 text-left text-12 text-secondary hover:text-primary"
        >
          <Bot className="size-3.5 shrink-0" />
          <span className="font-medium text-primary">Agent</span>
          {runPlan ? (
            <span className="inline-flex items-center gap-1 rounded bg-accent-primary/10 px-2 py-0.5 text-11 font-medium text-accent-primary">
              {runStatusLabel(runPlan.status)}
            </span>
          ) : (
            <span className="truncate">Assign Life OS Agent to prepare a run.</span>
          )}
        </button>
        <div className="flex shrink-0 items-center gap-2">
          {runPlan?.status === "waiting_for_approval" && runPlan.provider === "codex_cli" ? (
            <Button variant="primary" size="sm" onClick={handleStartRun} loading={isStartingRun}>
              <Play className="mr-1.5 size-3.5" />
              Run Codex
            </Button>
          ) : null}
          <Button variant="secondary" size="sm" onClick={() => setIsAgentPanelCollapsed(false)}>
            Open
          </Button>
        </div>
      </section>
    );
  }

  return (
    <section className="rounded-md border border-subtle bg-surface-2 p-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-13 font-semibold text-primary">
            <Bot className="size-4" />
            Agent
            {runPlan && (
              <span className="inline-flex items-center gap-1 rounded bg-accent-primary/10 px-2 py-0.5 text-11 font-medium text-accent-primary">
                {runPlan.status === "completed" ? (
                  <CircleCheck className="size-3" />
                ) : runPlan.status === "failed" || runPlan.status === "stopped" || runPlan.status === "canceled" ? (
                  <TriangleAlert className="size-3" />
                ) : (
                  <UserCheck className="size-3" />
                )}
                {runStatusLabel(runPlan.status)}
              </span>
            )}
          </div>
          <p className="mt-1 max-w-3xl text-12 leading-5 text-secondary">
            Manual agent tools. Normal flow: assign Life OS Agent, then click Run Codex on its preflight comment.
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <select
            className="h-7 rounded-sm border border-subtle bg-surface-1 px-2 text-12 text-primary outline-none"
            value={providerId}
            onChange={(event) => setProviderId(event.target.value as AgentProvider)}
            aria-label="Agent provider"
          >
            <option value="codex_cli">Codex</option>
            <option value="claude_code">Claude</option>
          </select>
          <Tooltip tooltipContent="Copy the prepared prompt, or a draft prompt before preparation">
            <Button variant="secondary" size="sm" onClick={handleCopyPrompt}>
              <Clipboard className="mr-1.5 size-3.5" />
              Copy prompt
            </Button>
          </Tooltip>
          {runPlan?.status === "waiting_for_approval" && runPlan.provider === "codex_cli" ? (
            <Tooltip tooltipContent="Approve the preflight plan and queue backend Codex execution">
              <Button variant="primary" size="sm" onClick={handleStartRun} loading={isStartingRun}>
                <Play className="mr-1.5 size-3.5" />
                Run Codex
              </Button>
            </Tooltip>
          ) : null}
          {runPlan && runCanCancel(runPlan.status) ? (
            <Tooltip tooltipContent="Ask the backend to stop this provider run">
              <Button variant="secondary" size="sm" onClick={handleCancelRun} loading={isCancelingRun}>
                <Square className="mr-1.5 size-3.5" />
                Cancel
              </Button>
            </Tooltip>
          ) : null}
          {runPlan && runCanRetry(runPlan.status) ? (
            <Tooltip tooltipContent="Create a new waiting run from the same plan">
              <Button variant="secondary" size="sm" onClick={handleRetryRun} loading={isRetryingRun}>
                <RotateCcw className="mr-1.5 size-3.5" />
                Retry
              </Button>
            </Tooltip>
          ) : null}
          <Tooltip tooltipContent="Fallback: write a preflight comment if assignment did not create one">
            <Button
              variant="secondary"
              size="sm"
              onClick={handlePrepareAgent}
              loading={isPreparing}
            >
              <UserCheck className="mr-1.5 size-3.5" />
              Manual preflight
            </Button>
          </Tooltip>
          <Tooltip tooltipContent="Close agent tools">
            <button
              type="button"
              className="inline-flex size-7 items-center justify-center rounded text-secondary hover:bg-surface-3 hover:text-primary"
              onClick={() => setIsAgentPanelCollapsed(true)}
              aria-label="Close agent tools"
            >
              <X className="size-4" />
            </button>
          </Tooltip>
        </div>
      </div>
      {runPlan ? (
        <div className="mt-3 rounded-md border border-subtle bg-surface-1 px-3 py-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-11 text-secondary">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-medium text-primary">Run {runPlan.runId}</span>
              <span>{runStatusLabel(runPlan.status)}</span>
              <span>{PROVIDER_LABELS[runPlan.provider] || runPlan.provider}</span>
              <span>{runPlan.sandbox}</span>
              <span>{runPlan.contextProfile}</span>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              {runPlan.runPath ? (
                <a
                  href={`/life-files/${runPlan.runPath}`}
                  target="_blank"
                  rel="noreferrer"
                  className="font-medium text-accent-primary hover:underline"
                >
                  Open RunResult
                </a>
              ) : null}
              {runPlan.logPath ? (
                <a
                  href={`/life-files/${runPlan.logPath}`}
                  target="_blank"
                  rel="noreferrer"
                  className="font-medium text-accent-primary hover:underline"
                >
                  Open log
                </a>
              ) : null}
              {runPlan.runId ? (
                <button
                  type="button"
                  onClick={() => void handleRefreshArtifacts()}
                  className="font-medium text-accent-primary hover:underline"
                >
                  Artifacts
                </button>
              ) : null}
              <Button variant="secondary" size="sm" onClick={() => void syncRunPlanStatus(runPlan.runId)} loading={isRefreshingRun}>
                <RefreshCw className="mr-1.5 size-3.5" />
                Refresh status
              </Button>
            </div>
          </div>
          {runPlan.error ? (
            <div className="mt-2 rounded border border-red-500/30 bg-red-500/5 px-2 py-1.5 text-11 leading-5 text-red-500">
              {compactOutput(runPlan.error, 800)}
            </div>
          ) : null}
          {artifacts.length ? (
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              {artifacts.map((artifact) => (
                <a
                  key={`${artifact.kind || "file"}-${artifact.path || artifact.url}`}
                  href={artifact.url || (artifact.path ? `/life-files/${artifact.path}` : "#")}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 rounded border border-subtle bg-surface-2 px-2 py-1 text-11 font-medium text-secondary hover:text-primary"
                >
                  <FileText className="size-3" />
                  {artifact.label || artifact.kind || "Artifact"}
                </a>
              ))}
            </div>
          ) : null}
          {runPlan.questions.length || runPlan.risks.length ? (
            <div className="mt-2 grid gap-2 md:grid-cols-2">
              {runPlan.questions.length ? (
                <div>
                  <div className="mb-1 text-11 font-medium text-tertiary">Questions</div>
                  <ul className="list-disc space-y-0.5 pl-4 text-11 leading-5 text-secondary">
                    {runPlan.questions.map((question) => (
                      <li key={question}>{question}</li>
                    ))}
                  </ul>
                </div>
              ) : null}
              {runPlan.risks.length ? (
                <div>
                  <div className="mb-1 text-11 font-medium text-tertiary">Risks</div>
                  <ul className="list-disc space-y-0.5 pl-4 text-11 leading-5 text-secondary">
                    {runPlan.risks.map((risk) => (
                      <li key={risk}>{risk}</li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}
      {runPlan?.skills.length ? (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {runPlan.skills.map((skill) => (
            <span
              key={skill.id || skill.name}
              className="rounded border border-subtle bg-surface-1 px-2 py-1 text-11 text-secondary"
              title={skill.local_path || skill.prompt_summary || skill.summary || ""}
            >
              {skill.id || skill.name}
            </span>
          ))}
        </div>
      ) : null}
      <div className="mt-3 rounded-md border border-subtle bg-surface-1">
        <div className="flex items-center justify-between gap-2 border-b border-subtle px-3 py-2">
          <div className="text-12 font-medium text-primary">Run log</div>
          <div className="text-11 text-tertiary">{lastResult || "Assign Life OS Agent to prepare a run, then use Run Codex."}</div>
        </div>
        <div className="max-h-64 space-y-2 overflow-auto px-3 py-3">
          {codexEvents.length === 0 ? (
            <div className="text-12 leading-5 text-tertiary">No run events yet.</div>
          ) : (
            codexEvents.slice(-8).map((event) => (
              <div key={event.id} className="rounded-md bg-surface-2 px-3 py-2 text-11 leading-5 text-secondary">
                <div className="font-medium text-tertiary">{event.label || event.phase || event.event}</div>
                <div className="whitespace-pre-wrap">
                  {compactOutput(event.message || event.text || event.error || "", event.event === "provider_output" ? 260 : 500)}
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </section>
  );
}
