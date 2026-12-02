import "server-only";
import fs from "node:fs";
import path from "node:path";
import { buildDemoStore } from "./demo";
import type { StoreData } from "./types";

const DATA_DIR = path.join(process.cwd(), ".data");
const DATA_FILE = path.join(DATA_DIR, "hisseki-store.json");

function isStore(value: unknown): value is StoreData {
  if (!value || typeof value !== "object") return false;
  const record = value as StoreData;
  return (
    record.version === 2 &&
    typeof record.challengeNonce === "number" &&
    Array.isArray(record.works) &&
    Array.isArray(record.artists)
  );
}

export function loadStore(): StoreData {
  try {
    const raw = fs.readFileSync(DATA_FILE, "utf8");
    const parsed: unknown = JSON.parse(raw);
    if (isStore(parsed)) return parsed;
  } catch {
    // Primera ejecución, o archivo a medias: se siembra la demo.
  }
  const seeded = buildDemoStore();
  saveStore(seeded);
  return seeded;
}

export function saveStore(store: StoreData): void {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const tmp = `${DATA_FILE}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(store), "utf8");
  fs.renameSync(tmp, DATA_FILE);
}
