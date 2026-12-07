/// Hashing worker: keeps the page responsive while a large timelapse is fingerprinted.
import { sha256Incremental, type HashWorkerMessage, type HashWorkerRequest } from "./hash-core";

const scope = self as unknown as {
  onmessage: ((event: MessageEvent<HashWorkerRequest>) => void) | null;
  postMessage: (message: HashWorkerMessage) => void;
};

scope.onmessage = async (event) => {
  const { file, chunkBytes } = event.data;
  try {
    const sha256 = await sha256Incremental(file, chunkBytes, (bytesHashed) =>
      scope.postMessage({ type: "progress", bytesHashed }),
    );
    scope.postMessage({ type: "done", sha256 });
  } catch (error) {
    const e = error instanceof Error ? error : new Error(String(error));
    scope.postMessage({ type: "error", name: e.name, message: e.message });
  }
};
