import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ChangeEvent } from "react";
import { Download, FileText, Paperclip } from "lucide-react";
import type { TFileHandler } from "@plane/editor";
import { Button } from "@plane/propel/button";
import { CloseIcon } from "@plane/propel/icons";
import { TOAST_TYPE, setToast } from "@plane/propel/toast";

type TLifeOsPageAsset = {
  id: string;
  attributes?: {
    name?: string;
    size?: number;
    type?: string;
  };
  asset_url?: string;
  download_url?: string;
};

type Props = {
  disabled?: boolean;
  fileHandler: TFileHandler;
  pageId: string;
  projectId: string;
  workspaceSlug: string;
};

const SUPPORTED_EXTENSIONS = /\.(gif|jpe?g|md|markdown|pdf|png|txt|webp)$/i;
const SUPPORTED_MIME_TYPES = new Set([
  "application/pdf",
  "image/gif",
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
  "text/markdown",
  "text/plain",
]);

export function LifeOsPageAttachments(props: Props) {
  const { disabled = false, fileHandler, pageId, projectId, workspaceSlug } = props;
  const [assets, setAssets] = useState<TLifeOsPageAsset[]>([]);
  const [deletingAssetId, setDeletingAssetId] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const assetsUrl = useMemo(
    () => `/api/assets/v2/workspaces/${workspaceSlug}/projects/${projectId}/pages/${pageId}/attachments/`,
    [pageId, projectId, workspaceSlug]
  );

  const loadAssets = useCallback(async () => {
    setIsLoading(true);
    try {
      const response = await fetch(assetsUrl);
      if (!response.ok) throw new Error("Could not load page attachments");
      setAssets(await response.json());
    } catch {
      setAssets([]);
    } finally {
      setIsLoading(false);
    }
  }, [assetsUrl]);

  useEffect(() => {
    void loadAssets();
  }, [loadAssets]);

  const uploadFile = useCallback(
    async (rawFile: File) => {
      const file = normalizeUploadFile(rawFile);
      if (!isSupportedFile(file)) {
        setToast({
          type: TOAST_TYPE.ERROR,
          title: "Attachment not uploaded",
          message: "Use PDF, image, text, or Markdown files.",
        });
        return;
      }
      if (file.size > fileHandler.validation.maxFileSize) {
        setToast({
          type: TOAST_TYPE.ERROR,
          title: "Attachment not uploaded",
          message: `File must be ${Math.round(fileHandler.validation.maxFileSize / 1024 / 1024)}MB or less.`,
        });
        return;
      }

      setIsUploading(true);
      try {
        await fileHandler.upload(`life-os-page-attachment-${pageId}-${Date.now()}`, file);
        await loadAssets();
        setToast({
          type: TOAST_TYPE.SUCCESS,
          title: "Attachment uploaded",
          message: "The file is attached to this wiki page.",
        });
      } catch {
        setToast({
          type: TOAST_TYPE.ERROR,
          title: "Attachment not uploaded",
          message: "File could not be attached. Try uploading again.",
        });
      } finally {
        setIsUploading(false);
      }
    },
    [fileHandler, loadAssets, pageId]
  );

  const removeAsset = useCallback(
    async (assetId: string) => {
      setDeletingAssetId(assetId);
      try {
        await fileHandler.delete(assetId);
        await loadAssets();
        setToast({
          type: TOAST_TYPE.SUCCESS,
          title: "Attachment removed",
          message: "The file was removed from this wiki page.",
        });
      } catch {
        setToast({
          type: TOAST_TYPE.ERROR,
          title: "Attachment not removed",
          message: "File could not be removed. Try again.",
        });
      } finally {
        setDeletingAssetId(null);
      }
    },
    [fileHandler, loadAssets]
  );

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (file) void uploadFile(file);
  };

  return (
    <div
      data-testid="life-os-page-attachments"
      className="mb-2 flex min-h-7 flex-wrap items-center gap-1.5 text-12 text-secondary"
    >
      <input
        ref={inputRef}
        type="file"
        className="hidden"
        accept=".pdf,.png,.jpg,.jpeg,.webp,.gif,.txt,.md,.markdown,application/pdf,image/png,image/jpeg,image/webp,image/gif,text/plain,text/markdown"
        onChange={handleFileChange}
      />
      <Button
        variant="secondary"
        size="sm"
        prependIcon={<Paperclip className="h-3.5 w-3.5" />}
        onClick={() => inputRef.current?.click()}
        disabled={disabled || isUploading}
        loading={isUploading}
      >
        Attachments
      </Button>
      {assets.length > 0 && (
        <span className="inline-flex h-6 items-center rounded-sm bg-surface-1 px-1.5 text-11 text-tertiary">
          {assets.length}
        </span>
      )}
      {isLoading ? (
        <span className="inline-flex h-6 items-center rounded-sm bg-surface-1 px-2 text-11 text-tertiary">Loading...</span>
      ) : (
        assets.map((asset) => {
          const name = asset.attributes?.name || "attachment";
          const size = formatFileSize(asset.attributes?.size);
          const isDeleting = deletingAssetId === asset.id;
          return (
            <span
              key={asset.id}
              className="group inline-flex h-7 max-w-full items-center overflow-hidden rounded-sm border border-subtle bg-surface-1 text-12 text-secondary"
            >
              <a
                href={asset.download_url || asset.asset_url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-w-0 items-center gap-1.5 py-0.5 pr-1 pl-2 hover:text-primary"
                title={name}
              >
                <FileText className="h-3.5 w-3.5 flex-shrink-0" />
                <span className="max-w-44 truncate">{name}</span>
                {size && <span className="flex-shrink-0 text-11 text-tertiary">{size}</span>}
                <Download className="h-3 w-3 flex-shrink-0 text-tertiary" />
              </a>
              {!disabled && (
                <button
                  type="button"
                  data-testid="life-os-page-attachment-remove"
                  aria-label={`Remove attachment ${name}`}
                  title="Remove attachment"
                  className="grid h-full w-6 flex-shrink-0 place-items-center border-l border-subtle text-tertiary transition-colors hover:bg-layer-1 hover:text-primary disabled:cursor-wait disabled:opacity-50"
                  disabled={isDeleting}
                  onClick={() => void removeAsset(asset.id)}
                >
                  <CloseIcon className="h-3 w-3" />
                </button>
              )}
            </span>
          );
        })
      )}
    </div>
  );
}

function normalizeUploadFile(file: File): File {
  if (file.type) return file;
  const lowerName = file.name.toLowerCase();
  if (lowerName.endsWith(".md") || lowerName.endsWith(".markdown")) {
    return new File([file], file.name, { type: "text/markdown" });
  }
  if (lowerName.endsWith(".txt")) return new File([file], file.name, { type: "text/plain" });
  if (lowerName.endsWith(".pdf")) return new File([file], file.name, { type: "application/pdf" });
  return file;
}

function isSupportedFile(file: File): boolean {
  return SUPPORTED_MIME_TYPES.has(file.type) || SUPPORTED_EXTENSIONS.test(file.name);
}

function formatFileSize(size?: number): string {
  if (!size) return "";
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${Math.round(size / 1024)} KB`;
  return `${(size / 1024 / 1024).toFixed(1)} MB`;
}
