export function ledgerUrl(ledger: number): string {
  return `https://stellar.expert/explorer/testnet/ledger/${ledger}`;
}

export function txUrl(txHash: string): string {
  return `https://stellar.expert/explorer/testnet/tx/${txHash}`;
}

export function shortHash(hash: string, head = 12, tail = 8): string {
  if (hash.length <= head + tail + 1) return hash;
  return `${hash.slice(0, head)}…${hash.slice(-tail)}`;
}

export function formatClt(iso: string, withSeconds = true): string {
  const date = new Date(iso);
  const day = new Intl.DateTimeFormat("es-CL", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "America/Santiago",
  })
    .format(date)
    .replace(/\./g, "");
  const time = new Intl.DateTimeFormat("es-CL", {
    hour: "2-digit",
    minute: "2-digit",
    second: withSeconds ? "2-digit" : undefined,
    hourCycle: "h23",
    timeZone: "America/Santiago",
  }).format(date);
  return `${day} · ${time} CLT`;
}

export function formatClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const minutes = Math.floor(safe / 60);
  const seconds = safe % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

export function spanDaysInclusive(isos: string[]): number {
  if (isos.length === 0) return 0;
  const fmt = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Santiago",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const days = isos.map((iso) => fmt.format(new Date(iso)));
  const min = days.reduce((a, b) => (a < b ? a : b));
  const max = days.reduce((a, b) => (a > b ? a : b));
  const ms = Date.parse(`${max}T00:00:00Z`) - Date.parse(`${min}T00:00:00Z`);
  return Math.round(ms / 86_400_000) + 1;
}

export function dayWord(count: number): string {
  return count === 1 ? "día" : "días";
}

export function hitoWord(count: number): string {
  return count === 1 ? "hito" : "hitos";
}

export function elapsedLabel(fromIso: string, toIso: string): string {
  const hours = Math.round(
    (new Date(toIso).getTime() - new Date(fromIso).getTime()) / 3_600_000,
  );
  if (hours < 48) return `+${Math.max(1, hours)} h después`;
  const days = Math.max(1, Math.round(hours / 24));
  return `+${days} ${days === 1 ? "día" : "días"} después`;
}

export function relativeFromNow(iso: string, now = Date.now()): string {
  const delta = Math.max(0, now - new Date(iso).getTime());
  const minutes = Math.round(delta / 60_000);
  if (minutes < 1) return "hace un momento";
  if (minutes < 60) return `hace ${minutes} min`;
  const hours = Math.round(minutes / 60);
  if (hours < 36) return `hace ${hours} h`;
  const days = Math.round(hours / 24);
  return `hace ${days} ${days === 1 ? "día" : "días"}`;
}
