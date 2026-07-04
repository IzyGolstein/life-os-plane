import { useCallback, useEffect, useRef, useState } from "react";
import { Bot, LoaderCircle } from "lucide-react";
// hooks
import { useIssueDetail } from "@/hooks/store/use-issue-detail";

const LIFE_OS_BRIDGE_PATH = "/life-api";

type Props = {
  workspaceSlug: string;
  projectId: string;
  issueId: string;
};

type AgentRun = {
  id: string;
  provider?: string;
  status?: string;
  sourcePrompt?: string;
  completedAt?: string;
};

const TERMINAL_STATUSES = new Set(["completed", "failed", "stopped", "canceled"]);

export function LifeOsIssueAgentStatus(props: Props) {
  const { workspaceSlug, projectId, issueId } = props;
  const {
    activity: { fetchActivities },
    comment: { fetchComments },
  } = useIssueDetail();
  const [activeRuns, setActiveRuns] = useState<AgentRun[]>([]);
  const hadActiveRunRef = useRef(false);
  const lastTerminalRunRef = useRef("");

  const refreshPlaneActivity = useCallback(async () => {
    const results = await Promise.allSettled([
      fetchComments(workspaceSlug, projectId, issueId, "mutate"),
      fetchActivities(workspaceSlug, projectId, issueId, "mutate"),
    ]);
    const failed = results.filter((result) => result.status === "rejected");
    if (failed.length > 0) {
      console.debug("Life OS best-effort activity refresh did not complete after agent status poll", failed);
    }
  }, [fetchActivities, fetchComments, issueId, projectId, workspaceSlug]);

  useEffect(() => {
    if (!issueId) return;
    let isMounted = true;

    const poll = async () => {
      try {
        const params = new URLSearchParams({ issue_id: issueId });
        const response = await fetch(`${LIFE_OS_BRIDGE_PATH}/life-os/agent-runs?${params.toString()}`);
        const data = await response.json();
        if (!response.ok) throw new Error(data?.error || `HTTP ${response.status}`);
        const nextActiveRuns = Array.isArray(data?.active) ? data.active : [];
        const recentRuns = Array.isArray(data?.recent) ? data.recent : [];
        const latestTerminalRun = recentRuns.find((run: AgentRun) => TERMINAL_STATUSES.has(String(run.status || "")));
        const hadActiveRun = hadActiveRunRef.current;
        const hasActiveRun = nextActiveRuns.length > 0;

        if (!isMounted) return;
        setActiveRuns(nextActiveRuns);

        if (
          (hadActiveRun && !hasActiveRun) ||
          (latestTerminalRun?.id &&
            latestTerminalRun.id !== lastTerminalRunRef.current &&
            isFreshTerminalRun(latestTerminalRun))
        ) {
          lastTerminalRunRef.current = String(latestTerminalRun?.id || "");
          void refreshPlaneActivity();
        }
        hadActiveRunRef.current = hasActiveRun;
      } catch {
        if (!isMounted) return;
        setActiveRuns([]);
        hadActiveRunRef.current = false;
      }
    };

    void poll();
    const intervalId = window.setInterval(poll, 1500);
    return () => {
      isMounted = false;
      window.clearInterval(intervalId);
    };
  }, [issueId, refreshPlaneActivity]);

  if (activeRuns.length <= 0) return null;

  const run = activeRuns[0];
  const label =
    run.status === "waiting_for_approval"
      ? "Life OS Agent planned a run"
      : run.status === "queued"
        ? "Life OS Agent is queued"
        : run.status === "canceling"
          ? "Life OS Agent is canceling"
          : "Life OS Agent is typing";
  const showSpinner = run.status === "queued" || run.status === "running" || run.status === "canceling";

  return (
    <div
      data-testid="life-os-issue-agent-status"
      className="flex items-center gap-2 rounded-md border border-subtle bg-surface-2 px-3 py-2 text-12 text-secondary"
    >
      <span className="grid size-6 shrink-0 place-items-center rounded border border-subtle bg-surface-1 text-accent-primary">
        <Bot className="size-3.5" />
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5 font-medium text-primary">
          {showSpinner ? <LoaderCircle className="size-3.5 animate-spin text-accent-primary" /> : null}
          <span>{label}</span>
        </div>
        <div className="truncate text-11 text-tertiary">
          {run.provider || "codex_cli"} · {run.id}
        </div>
      </div>
    </div>
  );
}

function isFreshTerminalRun(run: AgentRun) {
  const completedAt = run.completedAt ? Date.parse(run.completedAt) : NaN;
  if (!Number.isFinite(completedAt)) return false;
  return Date.now() - completedAt < 120_000;
}
