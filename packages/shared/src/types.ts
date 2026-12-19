export type SyncStatus = "ok" | "error" | "missing";
export type ThumbnailStatus = "pending" | "generating" | "ready" | "error";
export type ThumbnailSource = "auto" | "manual";
export type ModelExtension = "stl" | "3mf" | "obj" | "step" | "stp";
export type ModelSortField = "title" | "createdAt" | "lastSyncedAt";
export type SortOrder = "asc" | "desc";

/**
 * Image/PDF/document extensions recognized as model *attachments* (build photos,
 * instruction sheets) — a first-class file category distinct from
 * ModelExtension. Never a candidate for the 3D viewer or the
 * primary-file/thumbnail-source ranking (see apps/server/src/lib/fs-utils.ts's
 * EXTENSION_RANK and pickPrimaryFile). Kept here (not just server-side) since
 * the web app also needs to classify a FileEntry to decide gallery-vs-pdf
 * rendering in the Attachments tab.
 */
export const ATTACHMENT_IMAGE_EXTENSIONS = ["png", "jpg", "jpeg", "webp", "gif"] as const;
export const ATTACHMENT_PDF_EXTENSIONS = ["pdf"] as const;
/** Source/document files (SolidCraft `.sc` checkpoints, `.md` READMEs): stored and downloadable, never previewed in 3D. */
export const ATTACHMENT_DOCUMENT_EXTENSIONS = ["sc", "md"] as const;
export type AttachmentKind = "image" | "pdf" | "document";

/** Classifies a file extension as an attachment kind, or null if it's not an attachment (e.g. a model file). */
export function classifyAttachmentExtension(extension: string): AttachmentKind | null {
  const ext = extension.toLowerCase();
  if ((ATTACHMENT_IMAGE_EXTENSIONS as readonly string[]).includes(ext)) return "image";
  if ((ATTACHMENT_PDF_EXTENSIONS as readonly string[]).includes(ext)) return "pdf";
  if ((ATTACHMENT_DOCUMENT_EXTENSIONS as readonly string[]).includes(ext)) return "document";
  return null;
}

/**
 * admin: full access, including user/role management and instance settings.
 * editor: create/upload/edit/tag/favorite models and projects, but cannot
 *   delete models/projects, manage users, or change instance settings.
 * viewer: read-only — browse, view, download, no mutations.
 */
export type UserRole = "admin" | "editor" | "viewer";

export interface AdminUser {
  id: number;
  name: string | null;
  email: string | null;
  role: UserRole;
  isLocalOwner: boolean;
  createdAt: number;
}

/** One "OIDC group claim value -> app role" rule. */
export interface OidcRoleMapping {
  id: number;
  groupName: string;
  role: UserRole;
  /** Env var name (e.g. "OIDC_ADMIN_GROUPS") that force-enforces this mapping's role on every boot, or null for a plain admin-configured mapping. */
  lockedBy: string | null;
}

export interface OidcRoleMappingConfig {
  // The claim in the ID token whose value lists the user's OIDC groups
  // (provider-specific — e.g. "groups" for Authelia/Authentik/Keycloak).
  groupsClaim: string;
  /** Set to "OIDC_GROUPS_CLAIM" when that env var forces groupsClaim, else null. */
  groupsClaimLockedBy: string | null;
  /** Role assigned when none of a user's groups match a mapping below. Null means that fallback is disabled: such a user is refused login entirely. */
  defaultRole: UserRole | null;
  /** Set to "OIDC_DEFAULT_ROLE" when that env var forces defaultRole, else null. */
  defaultRoleLockedBy: string | null;
  mappings: OidcRoleMapping[];
}

export type ConfigCategory = "library" | "server" | "thumbnails" | "sso" | "rate-limiting";

/**
 * Where a config value's effective value came from. "env" always wins and is
 * read-only in the admin UI; "override" is a DB-stored value (only possible
 * for a field whose env var is unset); "default" is the built-in fallback
 * used when neither is set; "unset" means there's no value at all.
 */
export type ConfigValueSource = "env" | "override" | "default" | "unset";

/** One env-var-backed instance setting, for the admin Config viewer. */
export interface ConfigItem {
  /** The env var name, e.g. "OIDC_CLIENT_SECRET". */
  key: string;
  label: string;
  description: string;
  category: ConfigCategory;
  /** True for values that should never be sent to the client in full (client secrets, session secret). */
  secret: boolean;
  /** True only for the small subset of values that can be set in-app when their env var is unset. */
  editable: boolean;
  source: ConfigValueSource;
  /** The effective value as a string, or a fixed masked placeholder when secret, or null when unset. */
  value: string | null;
}

/**
 * A personal API token's public metadata — never includes the token secret
 * itself, which is only ever returned once, at creation (see ApiTokenCreated
 * below). Authenticates as its owning user with their current role, via
 * `Authorization: Bearer <token>`.
 */
export interface ApiToken {
  id: number;
  label: string;
  createdAt: number;
  expiresAt: number | null;
  lastUsedAt: number | null;
}

/** Returned only from the create-token endpoint — `token` is the plaintext secret, shown exactly once and unrecoverable after that. */
export interface ApiTokenCreated extends ApiToken {
  token: string;
}

/**
 * Global, instance-wide snapshot for the Settings/Stats page (issue #73) —
 * deliberately not scoped to any user, model, or project. Backed by
 * apps/server/src/api/routes/stats.ts, which reuses issue #71's Prometheus
 * metrics data (thumbnail queue state, last-scan stats) rather than
 * recomputing them a second way.
 */
export interface InstanceStats {
  storage: {
    /** Actual bytes used under LIBRARY_ROOT on disk (recursive, includes .git/.thumbnails). */
    libraryUsedBytes: number;
    /** Total size of the volume LIBRARY_ROOT is mounted on. */
    volumeTotalBytes: number;
    /** Free space on that volume, including the portion reserved for root. */
    volumeFreeBytes: number;
    /** Free space on that volume available to unprivileged users. */
    volumeAvailableBytes: number;
  };
  counts: {
    /** Active (non-trashed) models only. */
    models: number;
    projects: number;
    tags: number;
    /** Active models grouped by thumbnailStatus — every ThumbnailStatus key is always present, defaulting to 0. */
    thumbnailStatus: Record<ThumbnailStatus, number>;
  };
  thumbnailQueue: {
    /** Jobs queued but not yet started. */
    pending: number;
    /** Jobs currently rendering. */
    active: number;
  };
  sync: {
    /** Unix ms timestamp the most recent full-library scan finished, or null if none has completed since this process started. */
    lastScanAt: number | null;
    lastScanDurationSeconds: number | null;
    /** Active models currently in syncStatus "error". */
    errorModelCount: number;
    /** Active models currently in syncStatus "missing". */
    missingModelCount: number;
  };
  instance: {
    version: string;
    oidcEnabled: boolean;
    libraryRoot: string;
  };
}

export interface Tag {
  id: number;
  name: string;
  color: string;
}

/** One other active model this model shares an identical-content file with — see lib/duplicates.ts. */
export interface DuplicateModelRef {
  modelId: number;
  modelTitle: string;
}

export interface TagWithCount extends Tag {
  modelCount: number;
}

export interface Model {
  id: number;
  fsId: string;
  path: string;
  title: string;
  description: string;
  primaryFilePath: string | null;
  thumbnailPath: string | null;
  thumbnailStatus: ThumbnailStatus;
  thumbnailSource: ThumbnailSource;
  lastSyncedCommitSha: string | null;
  lastSyncedAt: number | null;
  syncStatus: SyncStatus;
  syncError: string | null;
  missingSince: number | null;
  favorite: boolean;
  // Where this model came from (Thingiverse/Printables/MakerWorld/etc.), or
  // null if unset.
  sourceUrl: string | null;
  // Always null on every Model returned by the normal model routes (they
  // filter trashed rows out) — present so a trashed model briefly in flight
  // through a shared code path still type-checks. See TrashedModel for the
  // shape actually used by the Trash view.
  deletedAt: number | null;
  // Non-null means archived: hidden from the default GET /api/models list
  // but otherwise fully intact — distinct from deletedAt (trash), which is a
  // soft-delete pending purge. Archiving has no retention/purge semantics.
  archivedAt: number | null;
  createdAt: number;
  updatedAt: number;
  tags: Tag[];
  // Other active models sharing a file with an identical content hash — see
  // lib/duplicates.ts. Empty when this model has no flagged duplicates.
  duplicateModels: DuplicateModelRef[];
}

/** One row in the Trash view — a model whose directory was moved to LIBRARY_ROOT/.trash/ pending restore or auto-purge. */
export interface TrashedModel {
  id: number;
  title: string;
  thumbnailPath: string | null;
  thumbnailStatus: ThumbnailStatus;
  deletedAt: number;
}

export interface FileEntry {
  relativePath: string;
  sizeBytes: number;
  mtime: number;
  extension: string;
}

export interface GitLogEntry {
  sha: string;
  message: string;
  authorName: string;
  authorEmail: string;
  date: string;
}

/** One path's change between two commits, from `git diff --name-status`. */
export interface FileChangeEntry {
  path: string;
  status: "added" | "modified" | "removed";
}

/**
 * The response of GET /api/models/:id/diff?from=<sha>&to=<sha> — the
 * intervening commit log (see GitLogEntry) plus a file-level change list,
 * used by the project pin-bump UI to preview a bump before confirming it.
 * No geometric/visual mesh diff — file-list only, see issue #68.
 */
export interface ModelDiff {
  commits: GitLogEntry[];
  files: FileChangeEntry[];
}

export interface ModelListResult {
  data: Model[];
  total: number;
}

export interface ModelDetail extends Model {
  files: FileEntry[];
  // Image/PDF files (see classifyAttachmentExtension) found in the model
  // directory, kept separate from `files` (which stays model-file-only, as
  // it was before attachments existed) so the Attachments tab doesn't need
  // to re-filter, and so `files` continues to be exactly the set of viewer/
  // primary-file candidates.
  attachments: FileEntry[];
  gitLog: GitLogEntry[];
}

/** One {model, pinned commit} pair within a Project — the "submodule pointer." */
export interface PinnedModel {
  modelId: number;
  modelTitle: string;
  thumbnailPath: string | null;
  thumbnailStatus: ThumbnailStatus;
  // Lets the Project UI flag a pinned model whose directory has gone missing.
  modelSyncStatus: SyncStatus;
  pinnedCommitSha: string;
  pinnedCommitMessage: string;
  pinnedAt: number;
  // True when pinnedCommitSha no longer matches the model's current lastSyncedCommitSha.
  isOutdated: boolean;
  // Non-null means this pin has been marked printed (and records when).
  // Per-pin, not per-model: the same model can be pinned into multiple
  // projects and printed in one but not another.
  printedAt: number | null;
}

export interface Project {
  id: number;
  title: string;
  description: string;
  pinCount: number;
  // First few pins, for a list-view thumbnail mosaic without an extra fetch per project.
  previewPins: Pick<PinnedModel, "modelId" | "thumbnailPath" | "thumbnailStatus">[];
  // True when a custom thumbnail (uploaded via POST /api/projects/:id/thumbnail)
  // is set — fetch it from GET /api/projects/:id/thumbnail. When false, the
  // web app falls back to the auto-generated mosaic of previewPins.
  hasCustomThumbnail: boolean;
  // Non-null means this project is archived (hidden from the default list
  // view, but otherwise fully intact and editable) — see schema.ts's
  // projects.archivedAt doc comment. Null means active.
  archivedAt: number | null;
  createdAt: number;
  updatedAt: number;
}

/**
 * A persistent, dismissible notice on a project — currently used only for
 * "a pinned model was permanently removed from the library" (see issue #69
 * and the server's lib/project-notices.ts). Not a general activity timeline.
 */
export interface ProjectActivityNotice {
  id: number;
  message: string;
  createdAt: number;
}

export interface ProjectDetail extends Project {
  pins: PinnedModel[];
  // Non-dismissed notices only — see lib/project-notices.ts's getActiveNoticesForProject.
  notices: ProjectActivityNotice[];
}

/**
 * One item's outcome within a bulk (`POST .../bulk`) operation — see issue
 * #61. `TId` is `number` for models/projects/project-pins (all keyed by
 * model/project id) and `string` for files within a model (keyed by
 * relativePath, since files have no numeric id of their own). Every bulk
 * endpoint in this app returns `BulkResponse<TId>` so the client can report
 * partial failures item-by-item instead of one opaque all-or-nothing error —
 * an item that's vanished between page load and the bulk action (deleted by
 * someone else, a file already removed, ...) is a `success: false` entry
 * here, never a thrown error that aborts the rest of the batch.
 */
export interface BulkResult<TId = number> {
  id: TId;
  success: boolean;
  error?: string;
}

export interface BulkResponse<TId = number> {
  results: BulkResult<TId>[];
}

export type ModelBulkAction =
  | "delete"
  | "favorite"
  | "unfavorite"
  | "archive"
  | "unarchive"
  | "add-tag"
  | "remove-tag";

/**
 * Body of `POST /api/models/bulk`. `tagName` is required (and validated
 * once, up front) for `"add-tag"`; `tagId` is required for `"remove-tag"`.
 * Every other action ignores both fields.
 */
export interface ModelsBulkRequest {
  ids: number[];
  action: ModelBulkAction;
  tagName?: string;
  tagId?: number;
}

/** Body of `POST /api/models/:id/files/bulk` — `ids` are relativePaths within that one model. */
export interface ModelFilesBulkRequest {
  ids: string[];
  action: "delete";
}

export type ProjectPinsBulkAction = "remove" | "bump" | "mark-printed" | "mark-unprinted";

/** Body of `POST /api/projects/:id/pins/bulk` — `ids` are modelIds already pinned to that project. */
export interface ProjectPinsBulkRequest {
  ids: number[];
  action: ProjectPinsBulkAction;
}

export type ProjectBulkAction = "delete" | "archive" | "unarchive";

/** Body of `POST /api/projects/bulk` — `ids` are project ids. */
export interface ProjectsBulkRequest {
  ids: number[];
  action: ProjectBulkAction;
}
