"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { Artwork, type ArtworkVariant } from "@/components/artwork";
import { MarkWord } from "@/components/brand";
import { IconLink, IconQr } from "@/components/icons";
import { ShareModal } from "@/components/modals";
import { DEMO_ANCHOR_LABEL, type TransportMode, type WorkRecord } from "@/lib/protocol/types";
import { dayWord, hitoWord, relativeFromNow, spanDaysInclusive } from "@/lib/protocol/stellar";

type Filter = "all" | "open" | "sealed";

function dayLabel(iso: string): string {
  return new Intl.DateTimeFormat("es-CL", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "America/Santiago",
  })
    .format(new Date(iso))
    .replace(/\./g, "");
}

function clock(iso: string): string {
  return new Intl.DateTimeFormat("es-CL", {
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone: "America/Santiago",
  }).format(new Date(iso));
}

function sameDay(iso: string, now: number): boolean {
  const fmt = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Santiago",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  return fmt.format(new Date(iso)) === fmt.format(new Date(now));
}

function nextStep(work: WorkRecord): string {
  if (work.milestones.length === 0) return "Siguiente: M1 · Inicio";
  if (work.milestones.length === 1) return "Siguiente: M2 · Avance";
  return "Siguiente: Cierre y Sello";
}

export function StudioBoard({
  artist,
  demo,
  works,
  now,
  mode = "demo",
}: {
  artist: { displayName: string; handle: string };
  demo: boolean;
  works: WorkRecord[];
  now: number;
  mode?: TransportMode;
}) {
  const router = useRouter();
  const [filter, setFilter] = useState<Filter>("all");
  const [creating, setCreating] = useState(false);
  const [title, setTitle] = useState("");
  const [medium, setMedium] = useState("Ilustración digital");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [shareId, setShareId] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);

  const visible = useMemo(() => {
    return works.filter((work) => {
      if (filter === "open") return work.status === "InProcess";
      if (filter === "sealed") return work.status === "Sealed";
      return true;
    });
  }, [works, filter]);

  const sealedCount = works.filter((work) => work.status === "Sealed").length;
  const openCount = works.length - sealedCount;

  async function createWork(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    const response = await fetch("/api/works", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ title: title.trim() || null, medium }),
    });
    const body = (await response.json()) as { ok: boolean; workId?: string; message?: string };
    setBusy(false);
    if (!body.ok || !body.workId) {
      setError(body.message ?? "No se pudo abrir la obra.");
      return;
    }
    router.push(`/studio/work/${body.workId}`);
    router.refresh();
  }

  async function copyLink(id: string) {
    const url = `${window.location.origin}/w/${id}`;
    await navigator.clipboard.writeText(url);
    setCopied(id);
  }

  async function logout() {
    await fetch("/api/auth/session", { method: "DELETE" });
    router.push("/studio/login");
    router.refresh();
  }

  return (
    <div className="hk-page">
      <header className="hk-topbar">
        <MarkWord />
        <nav className="hk-nav">
          <Link href="/studio" className="is-active">Mis obras</Link>
          <Link href="/protocol">Protocolo / SDK</Link>
        </nav>
        <div className="hk-user">
          <div>
            <strong>{artist.displayName}</strong>
            <small className="mono">@{artist.handle} · {demo ? "Sesión demo" : "Passkey"}</small>
          </div>
          <span className="hk-avatar">{artist.displayName.slice(0, 1).toUpperCase()}</span>
          <button className="btn btn-quiet" type="button" onClick={logout}>Salir</button>
        </div>
      </header>

      <main className="hk-studio">
        <div className="hk-studio-head">
          <div>
            <h1>Mis obras</h1>
            <p>
              {works.length} {works.length === 1 ? "obra" : "obras"} · {sealedCount} {sealedCount === 1 ? "sellada" : "selladas"} · {openCount} en proceso
            </p>
            <p className="mono" style={{ color: "var(--color-text-muted)", fontSize: 12 }}>
              {mode === "testnet" ? "Stellar Testnet · OpenZeppelin Channels" : DEMO_ANCHOR_LABEL}
            </p>
          </div>
          <div className="hk-filters">
            <button className={`hk-pill ${filter === "all" ? "hk-pill-ink" : ""}`} type="button" onClick={() => setFilter("all")}>Todas</button>
            <button className={`hk-pill ${filter === "open" ? "hk-pill-ink" : ""}`} type="button" onClick={() => setFilter("open")}>En proceso</button>
            <button className={`hk-pill ${filter === "sealed" ? "hk-pill-ink" : ""}`} type="button" onClick={() => setFilter("sealed")}>Selladas</button>
            <button className="btn btn-ink" type="button" onClick={() => setCreating(true)}>+ Nueva obra</button>
          </div>
        </div>

        {visible.length === 0 ? (
          <p className="hk-note">Todavía no hay obras en este filtro. Abre una con «Nueva obra».</p>
        ) : (
          <div className="hk-grid">
            {visible.map((work) => {
              const variant: ArtworkVariant = work.preview ?? (work.status === "Sealed" ? "day" : "sketch");
              const stage = work.status === "Sealed" ? 3 : (Math.min(work.milestones.length, 2) as 0 | 1 | 2);
              const last = work.milestones.at(-1);
              const days = spanDaysInclusive(work.milestones.map((item) => item.timestamp));
              const publicReady = work.status === "Sealed" || work.milestones.length > 0;
              return (
                <article key={work.id} className="hk-card">
                  <div className="hk-card-art">
                    <Artwork variant={variant} stage={stage} />
                    {work.status === "Sealed" ? (
                      <span className="badge hk-pill hk-pill-sealed">
                        <img src="/assets/hisseki-logo-mark.svg" alt="" width={12} height={12} /> Sealed
                      </span>
                    ) : null}
                  </div>
                  <div className="hk-card-body">
                    <h2>{work.title ?? "Sin título"}</h2>
                    <p className="meta">
                      {work.medium}
                      {work.status === "Sealed" && work.seal
                        ? ` · sellada ${dayLabel(work.seal.sealedAt)}`
                        : last
                          ? ` · último hito ${relativeFromNow(last.timestamp, now)}`
                          : sameDay(work.createdAt, now)
                            ? ` · iniciada hoy ${clock(work.createdAt)}`
                            : ` · iniciada ${relativeFromNow(work.createdAt, now)}`}
                    </p>
                    {work.status === "Sealed" ? (
                      <div className="hk-card-row">
                        {work.seal?.txHash && /^[0-9a-fA-F]{64}$/.test(work.seal.txHash) ? (
                          <span className="hk-pill hk-pill-verified">Verified on Stellar</span>
                        ) : (
                          <span className="hk-pill hk-pill-muted">{DEMO_ANCHOR_LABEL}</span>
                        )}
                        <span className="mono" style={{ color: "var(--color-text-secondary)", fontSize: 13 }}>
                          {work.milestones.length} {hitoWord(work.milestones.length)} · {Math.max(days, 1)} {dayWord(Math.max(days, 1))}
                        </span>
                      </div>
                    ) : (
                      <>
                        <div className="hk-card-row">
                          <span className="hk-pill hk-pill-muted">En proceso</span>
                          <span className="mono" style={{ fontSize: 13 }}>{work.milestones.length}/3 {hitoWord(3)}</span>
                        </div>
                        <div className="hk-progress" aria-hidden>
                          <i style={{ width: `${Math.min(100, (work.milestones.length / 3) * 100)}%` }} />
                        </div>
                      </>
                    )}
                    {work.status === "Sealed" ? (
                      <div className="hk-card-actions">
                        <button className="btn btn-ghost" type="button" disabled={!publicReady} onClick={() => setShareId(work.id)}>
                          <IconQr /> Ver QR
                        </button>
                        <button className="btn btn-ghost" type="button" onClick={() => copyLink(work.id)}>
                          <IconLink /> {copied === work.id ? "Copiado" : "Copiar enlace"}
                        </button>
                      </div>
                    ) : (
                      <div className="hk-next">
                        <span>{nextStep(work)}</span>
                        <Link href={`/studio/work/${work.id}`}>Continuar →</Link>
                      </div>
                    )}
                    {work.status === "Sealed" && (
                      <Link className="btn btn-quiet" href={`/w/${work.id}`}>Abrir ficha pública</Link>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}

        <p className="hk-note">
          Cada hito se firma con tu Passkey y se ancla en Stellar sin costo para ti (el protocolo cubre los fees). El hash SHA-256 de cada captura se calcula en tu navegador.
        </p>
      </main>

      {creating && (
        <div className="hk-modal-back" role="presentation" onClick={() => setCreating(false)}>
          <form className="hk-modal" onClick={(event) => event.stopPropagation()} onSubmit={createWork}>
            <h2>Nueva obra</h2>
            <p>Se abre un registro vacío. El primer hito lo anclas tú, con un código que aún no existe.</p>
            <label className="hk-field">
              <span>Título (puedes cambiarlo después)</span>
              <input className="hk-input" value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Sin título" />
            </label>
            <label className="hk-field">
              <span>Medio</span>
              <input className="hk-input" value={medium} onChange={(event) => setMedium(event.target.value)} />
            </label>
            {error && <p className="hk-error">{error}</p>}
            <div style={{ display: "flex", gap: 8 }}>
              <button className="btn btn-ink" type="submit" disabled={busy}>{busy ? "Abriendo…" : "Abrir obra"}</button>
              <button className="btn btn-ghost" type="button" onClick={() => setCreating(false)}>Cancelar</button>
            </div>
          </form>
        </div>
      )}

      {shareId && (
        <ShareModal
          url={`${window.location.origin}/w/${shareId}`}
          onClose={() => setShareId(null)}
        />
      )}
    </div>
  );
}
