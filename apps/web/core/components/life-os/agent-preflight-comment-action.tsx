import { useCallback, useEffect, useState } from "react";
import { LoaderCircle, Play } from "lucide-react";
// plane imports
import { Button } from "@plane/propel/button";
import { TOAST_TYPE, setToast } from "@plane/propel/toast";
// hooks
import { useIssueDetail } from "@/hooks/store/use-issue-detail";

const LIFE_OS_BRIDGE_PATH = "/life-api";

type Props = {
  workspaceSlug: string;
  projectId?: string;
  issueId: string;
  runId: string;
};

type AgentRun = {
  id?: string;
  status?: string;
  provider?: string;
};

type AgentRunsResponse = {
  active?: AgentRun[];
  recent?: AgentRun[];
};

type AgentStartResponse = {
  ok?: boolean;
  run?: AgentRun;
  error?: string;
};

export function LifeOsAgentPreflightCommentAction(props: Props) {
  const { workspaceSlug, projectId, issueId, runId } = props;
  const [status, setStatus] = useState<string>("loading");
  const [isStarting, setIsStarting] = useState(false);
  const {
    activity: { fetchActivities },
    comment: { fetchComments },
  } = useIssueDetail();

  const refreshPlaneActivity = useCallback(async () => {
    if (!projectId) return;
    const results = await Promise.allSettled([
      fetchComments(workspaceSlug, projectId, issueId, "mutate"),
      fetchActivities(workspaceSlug, projectId, issueId, "mutate"),
    ]);
    const failed = results.filter((result) => result.status === "rejected");
    if (failed.length > 0) {
      console.debug("Life OS best-effort activity refresh did not complete after agent start", failed);
    }
  }, [fetchActivities, fetchComments, issueId, projectId, workspaceSlug]);

  const refreshRunStatus = useCallback(async () => {
    const params = new URLSearchParams({ issue_id: issueId });
    if (projectId) params.set("project_id", projectId);
    const response = await fetch(`${LIFE_OS_BRIDGE_PATH}/life-os/agent-runs?${params.toString()}`);
    const payload = (await response.json().catch(() => ({}))) as AgentRunsResponse & { error?: string };
    if (!response.ok) throw new Error(payload.error || `HTTP ${response.status}`);
    const runs = [...(payload.active || []), ...(payload.recent || [])];
    const run = runs.find((candidate) => candidate.id === runId);
    setStatus(String(run?.status || "missing"));
  }, [issueId, runId]);

  useEffect(() => {
    let isMounted = true;
    refreshRunStatus().catch(() => {
      if (isMounted) setStatus("unknown");
    });
    return () => {
      isMounted = false;
    };
  }, [refreshRunStatus]);

  const handleStart = async () => {
    setIsStarting(true);
    try {
      const response = await fetch(`${LIFE_OS_BRIDGE_PATH}/life-os/agent-runs/start`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ run_id: runId }),
      });
      const payload = (await response.json().catch(() => ({}))) as AgentStartResponse;
      if (!response.ok || payload.ok === false) {
        throw new Error(payload.error || `HTTP ${response.status}`);
      }
      setStatus(String(payload.run?.status || "queued"));
      setToast({ type: TOAST_TYPE.SUCCESS, title: "Codex run queued" });
      void refreshPlaneActivity();
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unknown bridge error";
      setToast({ type: TOAST_TYPE.ERROR, title: "Could not start Codex", message });
    } finally {
      setIsStarting(false);
    }
  };

  if (status === "missing") return null;

  return (
    <div className="mt-2 flex flex-wrap items-center gap-2">
      {status === "waiting_for_approval" || status === "unknown" ? (
        <Button variant="primary" size="sm" onClick={handleStart} loading={isStarting}>
          <Play className="mr-1.5 size-3.5" />
          Run Codex
        </Button>
      ) : (
        <span className="inline-flex h-7 items-center gap-1 rounded border border-subtle bg-surface-1 px-2 text-11 font-medium text-secondary">
          {status === "loading" ? <LoaderCircle className="size-3 animate-spin" /> : null}
          {status === "loading" ? "Checking run" : `Run ${status}`}
        </span>
      )}
      <span className="text-11 text-tertiary">{runId}</span>
    </div>
  );
}
