# ADR-028: Unified Storage Abstraction, Local Disk Adapter, Signed URLs & Lifecycle Management

- **Status**: ACCEPTED / IMPLEMENTED / VERIFIED
- **Date**: 2026-12-17
- **Relates To**: `TDR-030`, `src/valdevra/storage.ts`, `src/valdevra/cloudArtifacts.ts`, `src/valdevra/artifacts.ts`, `src/valdevra/security.ts`, `packages/server`, `packages/types`

## 1. Context

Category 23 (Storage Infrastructure) of the Valdevra.js Master Project Prompt specifies unified storage abstractions, local and remote/object storage adapters, uploads, downloads, byte-range streaming, file/size/MIME validation, signed URL interfaces, object metadata, access controls, lifecycle management, deletion, and diagnostics. Prior to this phase:
- `src/valdevra/artifacts.ts` and `src/valdevra/cloudArtifacts.ts` provided versioned artifact records and S3/GCS backends, but `S3ArtifactBackend` only exposed `presignGetUrl()` (lacking presigned `PUT` and arbitrary methods), `listObjectKeys()` and `gcsListObjects()` only fetched a single page without `ContinuationToken`/`nextPageToken` pagination, and cloud object keys were not uniformly checked for null bytes, backslashes, or `.`/`..` traversal segments.
- There was no local filesystem storage adapter (`createLocalStorageAdapter`), unified `ObjectStorageAdapter` + `StorageDisk` abstraction with MIME magic-byte inspection, ACL/tenant authorization, HTTP `206` byte-range / `304` ETag downloads, single-use signed upload/download tokens, retention/prefix lifecycle cleanup, multi-disk `StorageRegistry`, or storage quota/latency health probes.

## 2. Decision

1. **Cloud Storage Pagination, Key Safety & Presigned `PUT` (`src/valdevra/cloudArtifacts.ts`)**:
   - Add `assertSafeCloudKey()` rejecting null bytes (`\0`, `%00`), ASCII control characters, backslashes (`\`), and `.`/`..` path segments across S3/GCS operations and presigners.
   - Extend `createAwsV4PresignedUrl()` with optional signed `headers?: Record<string, string>` (defaulting to `'host'`-only when omitted) and expose `presignUrl()` and `presignPutUrl()` on `S3ArtifactBackend` while preserving `presignGetUrl()`.
   - Loop `ContinuationToken`/`IsTruncated` with XML entity unescaping in `listObjectKeys()`, and loop `nextPageToken` in `gcsListObjects()`.
2. **Unified Object Storage Engine (`src/valdevra/storage.ts`, `@valdevra/server`, `@valdevra/server/adapters`, `@valdevra/types`)**:
   - **Typed Contracts & Normalization**: Define `ObjectStorageAdapter`, `StorageDisk`, `StorageRegistry`, `ValdevraStorageError` (`StorageErrorCode` + HTTP `statusCode`), and fail-closed `normalizeStorageKey()`. Named `ObjectStorageAdapter` to coexist cleanly alongside browser key-value `StorageAdapter` in `@valdevra/types`.
   - **Portable Memory & Lazy Node Local Disk Adapters**:
     - `createMemoryStorageAdapter()` implements full byte-range streaming, paginated prefix listing, copy, metadata updates, and TTL tracking in Edge/Node/browser runtimes.
     - `createLocalStorageAdapter()` lazily imports `node:fs/promises` and `node:path` inside its runtime resolver (`loadBuiltin`) so `@valdevra/server` stays free of top-level `node:*` imports for Edge Workers; confines object files and `.valdevra-meta/*.meta.json` sidecars via `resolveSafePath()` + `path.sep` boundary checks, writes atomically via `.part.<hex>` temp files + `rename()`, and closes `FileHandle` streams cleanly.
   - **Bi-Directional Artifact & Cloud Bridges**: `createArtifactStorageAdapter()` wraps any `ArtifactStorageBackend` (`createMemoryArtifactBackend`, `createS3ArtifactBackend`, `createGcsArtifactBackend`) into `ObjectStorageAdapter` (forwarding native S3 presigners), while `createArtifactBackendFromStorage()` adapts any `ObjectStorageAdapter` back into `ArtifactStorageBackend`.
   - **`createStorageDisk()` High-Level API**: Enforces upload size/quota/MIME/extension/`validateUploadFile()` magic-byte checks; enforces `private`/`public-read`/`authenticated`/`owner-only` ACLs, `tenantId` isolation, `allowedActors`, and custom `authorize` hooks; issues and verifies HMAC-SHA256 single-use or multi-use signed `GET`/`PUT` URLs (`jti` replay protection, `maxBytes`, `contentType`, or native S3 delegation); serves Web Fetch `Request -> Response` downloads (`200`, `HEAD`, `304 If-None-Match`, `206 Partial Content`, `416`, `X-Content-Type-Options: nosniff`); executes TTL + `StorageLifecycleRule[]` prefix retention pruning; and exposes `getDiagnostics()`/`checkHealth()`.
   - **Multi-Disk Registry & Health Probes (`createStorageRegistry`, `checkStorageHealth`, `createStorageHealthProbe`)**: Manages named disks (`register`, `require`, `setDefault`, `checkAllHealth`, `closeAll`, `dispose`) and timeout-isolated latency/quota/connectivity health probes (`healthy`/`degraded`/`unhealthy`).

## 3. Eight-Value Evaluation

| Core Value | Impact Assessment |
| --- | --- |
| **Lightweight** | Zero external dependencies (`multer`, `busboy`, `@aws-sdk/client-s3` not needed); Edge/Worker compatibility preserved via lazy dynamic `node:fs/promises` resolution inside `createLocalStorageAdapter()`. |
| **Independent** | Framework owns `ObjectStorageAdapter`, `StorageDisk`, local disk layout, signed URL tokens, HTTP handlers, lifecycle rules, and multi-disk orchestration. |
| **Compatible** | Bridges seamlessly with existing `ArtifactStorageBackend` (`createS3ArtifactBackend`, `createGcsArtifactBackend`) via `createArtifactStorageAdapter()` / `createArtifactBackendFromStorage()`, supports Web `ReadableStream` & `Request -> Response`, and exposes ES2022 `dispose()` + `Symbol.asyncDispose`. |
| **Professional** | Complete typed `ValdevraStorageError` hierarchy, byte-range + ETag HTTP semantics, structured diagnostics (`getDiagnostics()`), and deterministic paginated listings. |
| **Performance** | Incremental streaming (`putStream`/`getStream`), bounded byte-range disk reads (`fs.open` + `read()`), and ETag `304 Not Modified` short-circuiting avoid unnecessary memory buffering and transfers. |
| **Secure** | Path-traversal and null-byte normalization (`normalizeStorageKey` + `resolveSafePath`), magic-byte MIME verification (`validateUploadFile`), executable-extension denial, fail-closed ACL + tenant isolation, and HMAC-SHA256 `jti`-tracked single-use signed URLs. |
| **Fast** | Direct zero-copy memory/stream handoffs, single-pass atomic disk renames, and native S3 presigned URL delegation eliminate proxy hops when desired. |
| **Stability** | Atomic `.part.<hex>` temp writes prevent partial/corrupted files on crash, `FileHandle` cleanup runs in `finally`/cancel paths, quota caps block disk exhaustion, and lifecycle pruning clears expired blobs deterministically. |
