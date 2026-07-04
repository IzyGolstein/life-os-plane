import { useCallback, useEffect, useRef, useState } from "react";
import { useParams } from "next/navigation";
import { Download, ExternalLink, Eye, FileCode2, FileImage, FileText, LoaderCircle, Paperclip, Trash2, Upload, X } from "lucide-react";
import { Header, EHeaderVariant, EModalPosition, EModalWidth, ModalCore } from "@plane/ui";
import { ListLayout } from "@/components/core/list";
import { PageTabNavigation } from "@/components/pages/list/tab-navigation";
import {
  lifeOsAuthHeaders,
  lifeOsCurrentUser,
  lifeOsTenantId,
  lifeOsUserId,
} from "@/helpers/life-os-auth.helper";

type ProjectContextPreview = {
  attachments: ProjectContextAttachment[];
};

type ProjectContextAttachment = {
  id: string;
  filename: string;
  contentType: string;
  extractionStatus: string;
  size: number;
  openUrl: string;
  downloadUrl: string;
  textUrl: string;
  textPreview: string;
};

type ProjectFilesState = ReturnType<typeof useProjectFilesState>;

const LIFE_OS_API_BASE = "/life-api/life-os";

function lifeOsApi(path: string) {
  return `${LIFE_OS_API_BASE}${path}`;
}

export function LifeOsAttachedProjectFilesView(props: { projectId: string; workspaceSlug: string }) {
  const state = useProjectFilesState(props.projectId, "wiki-attached-tab");
  const { attachments, closePreview, error, inputRef, isLoading, isUploading, refresh, uploadFile, viewerAttachment } = state;

  useEffect(() => {
    void refresh();
  }, [refresh]);

  return (
    <div data-testid="life-os-attached-files-view" className="relative flex h-full w-full flex-col overflow-hidden">
      <Header variant={EHeaderVariant.SECONDARY}>
        <Header.LeftItem>
          <PageTabNavigation workspaceSlug={props.workspaceSlug} projectId={props.projectId} pageType="attached" />
        </Header.LeftItem>
        <Header.RightItem className="items-center gap-2">
          {attachments.length > 0 ? (
            <span className="text-12 text-tertiary">
              {attachments.length} {attachments.length === 1 ? "file" : "files"}
            </span>
          ) : null}
          <ProjectFileInputButton state={state} label="Attach file" variant="primary" />
        </Header.RightItem>
      </Header>

      {error ? (
        <div className="shrink-0 border-b border-red-200 bg-red-50 px-4 py-2 text-12 text-red-700">{error}</div>
      ) : null}

      {isLoading ? (
        <div className="flex h-full items-center justify-center gap-2 text-12 text-secondary">
          <LoaderCircle className="size-3.5 animate-spin" />
          Loading attached files
        </div>
      ) : attachments.length === 0 ? (
        <div className="flex h-full items-center justify-center px-6">
          <div className="max-w-md rounded-md border border-dashed border-subtle bg-surface-1 px-5 py-4 text-center">
            <div className="mx-auto grid size-9 place-items-center rounded bg-surface-2 text-tertiary">
              <Paperclip className="size-4" />
            </div>
            <div className="mt-3 text-14 font-medium text-primary">No project files attached</div>
            <div className="mt-1 text-12 leading-5 text-secondary">
              Add PDFs, images, code, docs, or notes that belong to this project.
            </div>
            <div className="mt-3 flex justify-center">
              <ProjectFileInputButton state={state} label="Attach file" variant="primary" />
            </div>
          </div>
        </div>
      ) : (
        <ListLayout>
          {attachments.map((attachment) => (
            <ProjectFileListRow key={attachment.id} attachment={attachment} state={state} />
          ))}
        </ListLayout>
      )}

      <input
        ref={inputRef}
        className="sr-only"
        data-testid="life-os-project-files-input"
        type="file"
        disabled={isUploading}
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) void uploadFile(file);
        }}
      />

      <ProjectFilePreviewModal attachment={viewerAttachment} onClose={closePreview} />
    </div>
  );
}

export function LifeOsProjectFilesButton() {
  const { projectId } = useParams();
  const [isOpen, setIsOpen] = useState(false);
  const state = useProjectFilesState(projectId?.toString() || "life-os-plane", "project-header");
  const { attachments, error, inputRef, isLoading, isUploading, latest, refresh, uploadFile } = state;

  useEffect(() => {
    if (!isOpen) return;
    void refresh();
  }, [isOpen, refresh]);

  return (
    <div className="relative">
      <button
        type="button"
        data-testid="life-os-project-files-button"
        className="inline-flex h-8 items-center gap-1.5 rounded border border-subtle bg-surface-1 px-2 text-12 font-medium text-secondary hover:bg-layer-1 hover:text-primary"
        onClick={() => setIsOpen((value) => !value)}
      >
        <Paperclip className="size-3.5" />
        Project files
        {attachments.length > 0 ? <span className="text-11 text-tertiary">{attachments.length}</span> : null}
      </button>
      {isOpen ? (
        <div
          data-testid="life-os-project-files-panel"
          className="absolute right-0 top-9 z-50 w-[380px] overflow-hidden rounded-md border border-subtle-1 bg-surface-2 shadow-xl"
        >
          <div className="flex items-center justify-between gap-2 border-b border-subtle-1 px-3 py-2">
            <div className="min-w-0">
              <div className="text-12 font-medium text-primary">Project files</div>
              <div className="truncate text-11 text-tertiary">
                {latest ? `Latest: ${latest.filename}` : "Visible in the Wiki Attached tab"}
              </div>
            </div>
            <button
              type="button"
              aria-label="Close project files"
              className="grid size-6 place-items-center rounded-sm text-tertiary hover:bg-layer-1 hover:text-primary"
              onClick={() => setIsOpen(false)}
            >
              <X className="size-3.5" />
            </button>
          </div>
          <div className="max-h-72 overflow-auto px-3 py-2">
            {isLoading ? (
              <div className="flex items-center gap-2 py-3 text-12 text-secondary">
                <LoaderCircle className="size-3.5 animate-spin" />
                Loading project files
              </div>
            ) : attachments.length === 0 ? (
              <div className="rounded-md border border-dashed border-subtle bg-surface-1 px-3 py-2 text-12 leading-5 text-secondary">
                No files attached to this project yet.
              </div>
            ) : (
              <div className="space-y-1.5">
                {attachments.map((attachment) => (
                  <ProjectFileRow key={attachment.id} attachment={attachment} state={state} compact />
                ))}
              </div>
            )}
          </div>
          <div className="border-t border-subtle-1 px-3 py-2">
            <input
              ref={inputRef}
              className="sr-only"
              data-testid="life-os-project-files-input"
              type="file"
              disabled={isUploading}
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) void uploadFile(file);
              }}
            />
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0 truncate text-11 text-tertiary">{error || "PDF, code, docs, notes, data files"}</div>
              <ProjectFileInputButton state={state} label="Attach file" variant="accent" />
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function useProjectFilesState(projectId: string, sourceSurface: string) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [deletingAttachmentId, setDeletingAttachmentId] = useState("");
  const [viewerAttachment, setViewerAttachment] = useState<ProjectContextAttachment | null>(null);
  const [error, setError] = useState("");
  const [preview, setPreview] = useState<ProjectContextPreview | null>(null);
  const resolvedProjectId = projectId || "life-os-plane";

  const ensureProject = useCallback(async () => {
    const currentUser = lifeOsCurrentUser();
    const displayName = currentUser?.display_name || currentUser?.username || "Life OS user";
    const response = await fetch(lifeOsApi("/tenants/bootstrap"), {
      method: "POST",
      headers: lifeOsAuthHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({
        tenant_id: lifeOsTenantId(),
        user_id: lifeOsUserId(),
        display_name: displayName,
        profile: {
          display_name: displayName,
          summary: "Local Life OS pilot user. Use project files and durable Life OS markdown as context when answering.",
        },
        project: {
          id: resolvedProjectId,
          title: resolvedProjectId,
          summary: "Plane project-level files available to all Life OS agents in this project.",
        },
      }),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data?.error || `HTTP ${response.status}`);
  }, [resolvedProjectId]);

  const refresh = useCallback(async () => {
    setIsLoading(true);
    try {
      await ensureProject();
      const response = await fetch(lifeOsApi("/knowledge/context-preview"), {
        method: "POST",
        headers: lifeOsAuthHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({ tenant_id: lifeOsTenantId(), project_id: resolvedProjectId }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data?.error || `HTTP ${response.status}`);
      setPreview(mapProjectContextPreview(data));
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Project files unavailable");
    } finally {
      setIsLoading(false);
    }
  }, [ensureProject, resolvedProjectId]);

  const uploadFile = async (file: File) => {
    setIsUploading(true);
    setError("");
    try {
      await ensureProject();
      const form = new FormData();
      form.append("tenant_id", lifeOsTenantId());
      form.append("project_id", resolvedProjectId);
      form.append("source_surface", sourceSurface);
      form.append("file", file, file.name);
      const response = await fetch(lifeOsApi("/knowledge/project-files/ingest"), {
        method: "POST",
        headers: lifeOsAuthHeaders(),
        body: form,
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data?.error || `HTTP ${response.status}`);
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "File could not be attached");
    } finally {
      setIsUploading(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  const deleteFile = async (attachment: ProjectContextAttachment) => {
    if (!attachment.id) return;
    const confirmed = window.confirm(`Delete ${attachment.filename}?`);
    if (!confirmed) return;
    setDeletingAttachmentId(attachment.id);
    setError("");
    try {
      const response = await fetch(`${lifeOsApi("/knowledge/project-files")}/${encodeURIComponent(attachment.id)}`, {
        method: "DELETE",
        headers: lifeOsAuthHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({ tenant_id: lifeOsTenantId(), project_id: resolvedProjectId }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data?.error || `HTTP ${response.status}`);
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "File could not be deleted");
    } finally {
      setDeletingAttachmentId("");
    }
  };

  const attachments = preview?.attachments || [];
  const latest = attachments[attachments.length - 1];

  return {
    attachments,
    error,
    inputRef,
    isLoading,
    isUploading,
    deletingAttachmentId,
    viewerAttachment,
    latest,
    deleteFile,
    openPreview: setViewerAttachment,
    openFile: openAttachment,
    downloadFile: downloadAttachment,
    refresh,
    closePreview: () => setViewerAttachment(null),
    uploadFile,
  };
}

function ProjectFileInputButton(props: { state: ProjectFilesState; label: string; variant: "accent" | "primary" }) {
  const { inputRef, isUploading } = props.state;
  const className =
    props.variant === "primary"
      ? "inline-flex h-8 shrink-0 items-center gap-1.5 rounded bg-accent-primary px-3 text-12 font-medium text-on-color hover:bg-accent-primary-hover disabled:cursor-not-allowed disabled:opacity-60"
      : "inline-flex h-7 shrink-0 items-center gap-1.5 rounded-sm bg-accent-primary px-2 text-11 font-medium text-on-color hover:bg-accent-primary-hover disabled:cursor-not-allowed disabled:opacity-60";

  return (
    <button
      type="button"
      aria-label="Attach file to project"
      className={className}
      disabled={isUploading}
      onClick={() => inputRef.current?.click()}
    >
      {isUploading ? <LoaderCircle className="size-3.5 animate-spin" /> : <Upload className="size-3.5" />}
      {props.label}
    </button>
  );
}

function ProjectFileListRow(props: { attachment: ProjectContextAttachment; state: ProjectFilesState }) {
  const { attachment, state } = props;
  const isDeleting = state.deletingAttachmentId === attachment.id;
  return (
    <div
      data-testid="life-os-attached-file-row"
      className="group flex min-h-[56px] w-full items-center justify-between gap-4 border-b border-subtle bg-layer-transparent px-5 py-3 text-13 hover:bg-layer-transparent-hover"
    >
      <div className="flex min-w-0 items-center gap-3">
        <div className="grid size-8 shrink-0 place-items-center rounded bg-surface-2 text-tertiary">
          {iconForAttachment(attachment)}
        </div>
        <div className="min-w-0">
          <div className="truncate text-13 font-medium text-primary">{attachment.filename}</div>
          <div className="mt-0.5 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-11 text-tertiary">
            <span>{formatFileSize(attachment.size) || "Unknown size"}</span>
            <span>{labelForExtractionStatus(attachment.extractionStatus)}</span>
            <span className="max-w-[360px] truncate">{attachment.contentType}</span>
          </div>
          {attachment.textPreview ? (
            <div className="mt-1 line-clamp-1 max-w-3xl text-11 leading-4 text-secondary">{attachment.textPreview}</div>
          ) : null}
        </div>
      </div>
      {attachment.openUrl ? (
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            className="inline-flex h-7 items-center gap-1 rounded-sm border border-subtle bg-surface-1 px-2 text-11 font-medium text-secondary hover:bg-layer-1 hover:text-primary"
            onClick={() => void state.openFile(attachment)}
          >
            <ExternalLink className="size-3.5" />
            Open
          </button>
          <button
            type="button"
            aria-label={`Preview ${attachment.filename}`}
            className="inline-flex h-7 items-center gap-1 rounded-sm border border-subtle bg-surface-1 px-2 text-11 font-medium text-secondary hover:bg-layer-1 hover:text-primary"
            onClick={() => state.openPreview(attachment)}
          >
            <Eye className="size-3.5" />
            Preview
          </button>
          <button
            type="button"
            className="inline-flex h-7 items-center gap-1 rounded-sm border border-subtle bg-surface-1 px-2 text-11 font-medium text-secondary hover:bg-layer-1 hover:text-primary"
            onClick={() => void state.downloadFile(attachment)}
          >
            <Download className="size-3.5" />
            Download
          </button>
          <button
            type="button"
            aria-label={`Delete ${attachment.filename}`}
            className="inline-flex size-7 items-center justify-center rounded-sm border border-subtle bg-surface-1 text-tertiary hover:bg-red-50 hover:text-red-600 disabled:cursor-not-allowed disabled:opacity-60"
            disabled={isDeleting}
            onClick={() => void state.deleteFile(attachment)}
          >
            {isDeleting ? <LoaderCircle className="size-3.5 animate-spin" /> : <Trash2 className="size-3.5" />}
          </button>
        </div>
      ) : null}
    </div>
  );
}

function ProjectFileRow(props: { attachment: ProjectContextAttachment; state: ProjectFilesState; compact?: boolean }) {
  const { attachment, state, compact = false } = props;
  return (
    <div
      data-testid="life-os-project-file-item"
      className={compact ? "rounded border border-subtle bg-surface-1 px-2 py-1.5" : "px-3 py-2"}
    >
      <div className="flex items-center gap-2">
        <FileText className="size-3.5 shrink-0 text-tertiary" />
        <div className="min-w-0 flex-1 truncate text-12 font-medium text-primary">{attachment.filename}</div>
        {attachment.openUrl ? (
          <button
            type="button"
            className="shrink-0 text-11 font-medium text-accent-primary hover:underline"
            onClick={() => void state.openFile(attachment)}
          >
            Open
          </button>
        ) : null}
        <div className="shrink-0 text-11 text-tertiary">{formatFileSize(attachment.size)}</div>
      </div>
      <div className="mt-1 truncate text-11 text-tertiary">
        {labelForExtractionStatus(attachment.extractionStatus)} · {attachment.contentType}
      </div>
      {attachment.textPreview ? (
        <div className="mt-1 line-clamp-2 text-11 leading-4 text-secondary">{attachment.textPreview}</div>
      ) : null}
    </div>
  );
}

function ProjectFilePreviewModal(props: { attachment: ProjectContextAttachment | null; onClose: () => void }) {
  const { attachment, onClose } = props;
  const [text, setText] = useState("");
  const [objectUrl, setObjectUrl] = useState("");
  const [isLoadingText, setIsLoadingText] = useState(false);
  const [error, setError] = useState("");

  const kind = attachment ? previewKind(attachment) : "unsupported";
  const textUrl = attachment ? attachment.textUrl || (kind === "text" ? attachment.openUrl : "") : "";

  useEffect(() => {
    if (!attachment || !textUrl || (kind !== "text" && kind !== "extracted-text")) {
      setText("");
      setError("");
      setIsLoadingText(false);
      return;
    }
    const controller = new AbortController();
    setIsLoadingText(true);
    setError("");
    fetch(textUrl, { signal: controller.signal, headers: lifeOsAuthHeaders() })
      .then(async (response) => {
        const body = await response.text();
        if (!response.ok) throw new Error(body || `HTTP ${response.status}`);
        setText(body);
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setText("");
        setError(err instanceof Error ? err.message : "Could not load preview");
      })
      .finally(() => {
        if (!controller.signal.aborted) setIsLoadingText(false);
      });
    return () => controller.abort();
  }, [attachment, kind, textUrl]);

  useEffect(() => {
    if (!attachment || !attachment.openUrl || (kind !== "pdf" && kind !== "image")) {
      setObjectUrl("");
      return;
    }
    const controller = new AbortController();
    let nextObjectUrl = "";
    setError("");
    fetch(attachment.openUrl, { signal: controller.signal, headers: lifeOsAuthHeaders() })
      .then(async (response) => {
        if (!response.ok) throw new Error((await response.text()) || `HTTP ${response.status}`);
        const blob = await response.blob();
        nextObjectUrl = URL.createObjectURL(blob);
        setObjectUrl(nextObjectUrl);
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setObjectUrl("");
        setError(err instanceof Error ? err.message : "Could not load preview");
      });
    return () => {
      controller.abort();
      if (nextObjectUrl) URL.revokeObjectURL(nextObjectUrl);
    };
  }, [attachment, kind]);

  if (!attachment) return null;

  return (
    <ModalCore
      isOpen={!!attachment}
      handleClose={onClose}
      position={EModalPosition.CENTER}
      width={EModalWidth.VIIXL}
      className="overflow-hidden"
    >
      <div data-testid="life-os-project-file-preview" className="flex h-[82vh] min-h-[520px] flex-col bg-surface-1">
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-subtle-1 px-4 py-3">
          <div className="flex min-w-0 items-center gap-3">
            <div className="grid size-8 shrink-0 place-items-center rounded bg-surface-2 text-tertiary">
              {iconForAttachment(attachment)}
            </div>
            <div className="min-w-0">
              <div className="truncate text-14 font-medium text-primary">{attachment.filename}</div>
              <div className="mt-0.5 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-11 text-tertiary">
                <span>{formatFileSize(attachment.size) || "Unknown size"}</span>
                <span>{labelForExtractionStatus(attachment.extractionStatus)}</span>
                <span className="truncate">{attachment.contentType}</span>
              </div>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              className="inline-flex h-8 items-center gap-1.5 rounded-sm border border-subtle bg-surface-1 px-2.5 text-12 font-medium text-secondary hover:bg-layer-1 hover:text-primary"
              onClick={() => void openAttachment(attachment)}
            >
              <ExternalLink className="size-3.5" />
              Open
            </button>
            <button
              type="button"
              className="inline-flex h-8 items-center gap-1.5 rounded-sm border border-subtle bg-surface-1 px-2.5 text-12 font-medium text-secondary hover:bg-layer-1 hover:text-primary"
              onClick={() => void downloadAttachment(attachment)}
            >
              <Download className="size-3.5" />
              Download
            </button>
            <button
              type="button"
              aria-label="Close file preview"
              className="grid size-8 place-items-center rounded-sm text-secondary hover:bg-layer-1 hover:text-primary"
              onClick={onClose}
            >
              <X className="size-4" />
            </button>
          </div>
        </div>
        <div className="min-h-0 flex-1 bg-surface-2">
          {kind === "pdf" ? (
            objectUrl ? (
              <iframe title={attachment.filename} src={objectUrl} className="h-full w-full border-0 bg-white" />
            ) : (
              <PreviewLoadingOrError error={error} />
            )
          ) : kind === "image" ? (
            objectUrl ? (
              <div className="flex h-full items-center justify-center overflow-auto p-6">
                <img src={objectUrl} alt={attachment.filename} className="max-h-full max-w-full rounded border border-subtle bg-white object-contain" />
              </div>
            ) : (
              <PreviewLoadingOrError error={error} />
            )
          ) : kind === "text" || kind === "extracted-text" ? (
            <TextPreviewBody
              isLoading={isLoadingText}
              error={error}
              text={text}
              label={kind === "extracted-text" ? "Extracted text preview" : "Text preview"}
            />
          ) : (
            <div className="flex h-full items-center justify-center px-6">
              <div className="max-w-md rounded-md border border-dashed border-subtle bg-surface-1 px-5 py-4 text-center">
                <div className="mx-auto grid size-9 place-items-center rounded bg-surface-2 text-tertiary">
                  <FileText className="size-4" />
                </div>
                <div className="mt-3 text-14 font-medium text-primary">Preview unavailable</div>
                <div className="mt-1 text-12 leading-5 text-secondary">
                  This file type is stored for agents and can still be opened or downloaded.
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </ModalCore>
  );
}

function TextPreviewBody(props: { isLoading: boolean; error: string; text: string; label: string }) {
  if (props.isLoading) {
    return (
      <div className="flex h-full items-center justify-center gap-2 text-12 text-secondary">
        <LoaderCircle className="size-3.5 animate-spin" />
        Loading preview
      </div>
    );
  }
  if (props.error) {
    return <div className="m-4 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-12 text-red-700">{props.error}</div>;
  }
  return (
    <div className="flex h-full flex-col">
      <div className="shrink-0 border-b border-subtle-1 bg-surface-1 px-4 py-2 text-11 font-medium text-tertiary">
        {props.label}
      </div>
      <pre className="m-0 min-h-0 flex-1 overflow-auto whitespace-pre-wrap break-words bg-surface-1 px-4 py-3 font-mono text-12 leading-5 text-primary">
        {props.text || "No text preview available."}
      </pre>
    </div>
  );
}

function PreviewLoadingOrError(props: { error: string }) {
  if (props.error) {
    return <div className="m-4 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-12 text-red-700">{props.error}</div>;
  }
  return (
    <div className="flex h-full items-center justify-center gap-2 text-12 text-secondary">
      <LoaderCircle className="size-3.5 animate-spin" />
      Loading preview
    </div>
  );
}

async function openAttachment(attachment: ProjectContextAttachment) {
  if (!attachment.openUrl) return;
  const objectUrl = await attachmentObjectUrl(attachment.openUrl);
  window.open(objectUrl, "_blank", "noreferrer");
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 60_000);
}

async function downloadAttachment(attachment: ProjectContextAttachment) {
  const url = attachment.downloadUrl || attachment.openUrl;
  if (!url) return;
  const objectUrl = await attachmentObjectUrl(url);
  const link = document.createElement("a");
  link.href = objectUrl;
  link.download = attachment.filename || "attachment";
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1_000);
}

async function attachmentObjectUrl(url: string) {
  const response = await fetch(url, { headers: lifeOsAuthHeaders() });
  if (!response.ok) throw new Error((await response.text()) || `HTTP ${response.status}`);
  return URL.createObjectURL(await response.blob());
}

function previewKind(attachment: ProjectContextAttachment) {
  const name = attachment.filename.toLowerCase();
  const type = attachment.contentType.toLowerCase();
  if (type === "application/pdf" || name.endsWith(".pdf")) return "pdf";
  if (type.startsWith("image/")) return "image";
  if (
    type.startsWith("text/") ||
    type === "application/json" ||
    type === "application/x-ipynb+json" ||
    name.endsWith(".py") ||
    name.endsWith(".md") ||
    name.endsWith(".markdown") ||
    name.endsWith(".txt") ||
    name.endsWith(".json") ||
    name.endsWith(".csv") ||
    name.endsWith(".tsv") ||
    name.endsWith(".sql") ||
    name.endsWith(".yaml") ||
    name.endsWith(".yml")
  ) {
    return "text";
  }
  if (
    attachment.textUrl &&
    (type === "application/msword" ||
      type === "application/rtf" ||
      type === "application/vnd.openxmlformats-officedocument.wordprocessingml.document" ||
      name.endsWith(".doc") ||
      name.endsWith(".docx") ||
      name.endsWith(".rtf"))
  ) {
    return "extracted-text";
  }
  return "unsupported";
}

function iconForAttachment(attachment: ProjectContextAttachment) {
  const name = attachment.filename.toLowerCase();
  const type = attachment.contentType.toLowerCase();
  if (type.startsWith("image/")) return <FileImage className="size-4" />;
  if (
    type.startsWith("text/") ||
    type === "application/json" ||
    name.endsWith(".py") ||
    name.endsWith(".ipynb") ||
    name.endsWith(".sql")
  ) {
    return <FileCode2 className="size-4" />;
  }
  return <FileText className="size-4" />;
}

function mapProjectContextPreview(value: unknown): ProjectContextPreview {
  if (!value || typeof value !== "object") return { attachments: [] };
  const item = value as Record<string, unknown>;
  const attachments = Array.isArray(item.attachments) ? item.attachments : [];
  return {
    attachments: attachments
      .map((attachment): ProjectContextAttachment | undefined => {
        if (!attachment || typeof attachment !== "object") return undefined;
        const entry = attachment as Record<string, unknown>;
        return {
          id: String(entry.id || ""),
          filename: String(entry.filename || "attachment"),
          contentType: String(entry.content_type || entry.contentType || "application/octet-stream"),
          extractionStatus: String(entry.extraction_status || entry.extractionStatus || "stored"),
          size: Number(entry.size || 0),
          openUrl: String(entry.open_url || entry.openUrl || ""),
          downloadUrl: String(entry.download_url || entry.downloadUrl || ""),
          textUrl: String(entry.text_url || entry.textUrl || ""),
          textPreview: String(entry.text_preview || entry.textPreview || ""),
        };
      })
      .filter((attachment): attachment is ProjectContextAttachment => !!attachment)
      .slice(-12),
  };
}

function labelForExtractionStatus(status: string) {
  if (status === "extracted") return "Text indexed";
  if (status === "artifact_only") return "Stored as artifact";
  if (status === "pending_extraction") return "Stored, extraction pending";
  if (status === "extraction_failed") return "Stored, text not extracted";
  return status || "Stored";
}

function formatFileSize(size: number) {
  if (!Number.isFinite(size) || size <= 0) return "";
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${Math.round(size / 1024)} KB`;
  return `${(size / 1024 / 1024).toFixed(1)} MB`;
}
