import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";

/**
 * Incremental SHA-256 over a Blob: never holds more than one chunk in memory.
 * Shared by the hashing worker and the main-thread fallback.
 */
export async function sha256Incremental(
  file: Blob,
  chunkBytes: number,
  onBytes: (bytesHashed: number) => void,
  between?: () => Promise<void>,
  isAborted?: () => boolean,
): Promise<string> {
  const hasher = sha256.create();
  let offset = 0;
  while (offset < file.size) {
    const end = Math.min(offset + chunkBytes, file.size);
    const chunk = new Uint8Array(await file.slice(offset, end).arrayBuffer());
    if (isAborted?.()) throw new DOMException("Hashing was cancelled", "AbortError");
    hasher.update(chunk);
    offset = end;
    onBytes(offset);
    if (between) await between();
  }
  return bytesToHex(hasher.digest());
}

export type HashWorkerRequest = { file: Blob; chunkBytes: number };
export type HashWorkerMessage =
  | { type: "progress"; bytesHashed: number }
  | { type: "done"; sha256: string }
  | { type: "error"; name: string; message: string };
