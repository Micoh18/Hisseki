import { bytesToHex } from "@noble/hashes/utils.js";
import { sha256Incremental, type HashWorkerMessage, type HashWorkerRequest } from "./hash-core";

/** Bytes read per step when streaming a large file in the worker. */
export const HASH_CHUNK_BYTES = 4 * 1024 * 1024;

/** Smaller steps when the main thread has to do the work, so each one stays short. */
const MAIN_THREAD_CHUNK_BYTES = 1024 * 1024;

/**
 * Up to this size the file is digested in one call by WebCrypto (native and
 * fastest). Above it, WebCrypto would need the whole file in memory because
 * `crypto.subtle.digest` has no streaming mode, so the file is hashed
 * incrementally instead, in a Web Worker when available.
 */
export const WEBCRYPTO_MAX_BYTES = 32 * 1024 * 1024;

export interface HashProgress {
  bytesHashed: number;
  totalBytes: number;
  /** 0…1 */
  fraction: number;
}

export interface HashOptions {
  signal?: AbortSignal;
  /** "auto" (default) picks by size and support. The others exist for tests. */
  strategy?: "auto" | "webcrypto" | "worker" | "main-thread";
}

function abortError(signal?: AbortSignal) {
  return signal?.reason instanceof Error ? signal.reason : new DOMException("Hashing was cancelled", "AbortError");
}

function throwIfAborted(signal?: AbortSignal) {
  if (signal?.aborted) throw abortError(signal);
}

/** Lets the browser paint and handle input between chunks. */
function yieldToBrowser(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

class WorkerUnavailable extends Error {}

function hashInWorker(file: Blob, onBytes: (n: number) => void, signal?: AbortSignal): Promise<string> {
  return new Promise((resolve, reject) => {
    let worker: Worker;
    try {
      worker = new Worker(new URL("./hash.worker.ts", import.meta.url), { type: "module" });
    } catch {
      reject(new WorkerUnavailable());
      return;
    }
    let started = false;
    const finish = () => {
      worker.terminate();
      signal?.removeEventListener("abort", onAbort);
    };
    const onAbort = () => {
      finish();
      reject(abortError(signal));
    };
    signal?.addEventListener("abort", onAbort, { once: true });
    worker.onerror = (event) => {
      event.preventDefault();
      finish();
      // A worker that fails before its first message never loaded: fall back.
      reject(started ? new Error(event.message || "Hashing failed") : new WorkerUnavailable());
    };
    worker.onmessage = (event: MessageEvent<HashWorkerMessage>) => {
      started = true;
      const msg = event.data;
      if (msg.type === "progress") onBytes(msg.bytesHashed);
      else if (msg.type === "done") {
        finish();
        resolve(msg.sha256);
      } else {
        finish();
        reject(msg.name === "NotReadableError" ? new DOMException(msg.message, "NotReadableError") : new Error(msg.message));
      }
    };
    const request: HashWorkerRequest = { file, chunkBytes: HASH_CHUNK_BYTES };
    worker.postMessage(request);
  });
}

/**
 * SHA-256 of a file, lowercase hex without prefix — the same format the
 * contract anchors. Small files go through WebCrypto. Large ones are streamed
 * in chunks in a Web Worker (main-thread fallback with short steps), so a
 * 200 MB timelapse neither loads whole into memory nor freezes the tab.
 */
export async function sha256File(
  file: Blob,
  onProgress?: (progress: HashProgress) => void,
  options: HashOptions = {},
): Promise<string> {
  const { signal, strategy = "auto" } = options;
  const totalBytes = file.size;
  const report = (bytesHashed: number) =>
    onProgress?.({ bytesHashed, totalBytes, fraction: totalBytes === 0 ? 1 : bytesHashed / totalBytes });

  throwIfAborted(signal);
  report(0);

  // `crypto.subtle` is undefined outside secure contexts (plain-http LAN testing).
  const subtle = typeof crypto !== "undefined" && crypto.subtle ? crypto.subtle : null;
  if (strategy === "webcrypto" || (strategy === "auto" && subtle && totalBytes <= WEBCRYPTO_MAX_BYTES)) {
    if (!subtle) throw new Error("WebCrypto is not available in this context");
    const digest = await subtle.digest("SHA-256", await file.arrayBuffer());
    throwIfAborted(signal);
    report(totalBytes);
    return bytesToHex(new Uint8Array(digest));
  }

  if ((strategy === "auto" || strategy === "worker") && typeof Worker !== "undefined") {
    try {
      return await hashInWorker(file, report, signal);
    } catch (error) {
      if (!(error instanceof WorkerUnavailable) || strategy === "worker") throw error;
    }
  }

  return sha256Incremental(file, MAIN_THREAD_CHUNK_BYTES, report, yieldToBrowser, () => !!signal?.aborted);
}

/** "e3b0c442 98fc1c14 …" — eight-character groups for reading a digest aloud. */
export function groupHex(hex: string, size = 8): string {
  return hex.match(new RegExp(`.{1,${size}}`, "g"))?.join(" ") ?? hex;
}
