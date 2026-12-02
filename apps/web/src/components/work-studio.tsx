"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Artwork } from "@/components/artwork";
import { MarkWord } from "@/components/brand";
import { IconCheck, IconCopy, IconDownload, IconKey, IconUpload } from "@/components/icons";
import { ChallengeStamp, downloadStampPng } from "@/components/stamp";
import { sha256HexFile } from "@/lib/client/sha256";
import { dayWord, spanDaysInclusive } from "@/lib/protocol/stellar";
import { DEMO_ANCHOR_LABEL, type ChallengeKind, type IssuedChallenge, type TransportMode, type WorkRecord } from "@/lib/protocol/types";

const STEPS = [
  { id: 0, kicker: "Paso 1", title: "Inicio / Boceto", kind: "start" as ChallengeKind, label: "Boceto / inicio" },
  { id: 1, kicker: "Paso 2", title: "Avance", kind: "progress" as ChallengeKind, label: "Avance de la pieza" },
  { id: 2, kicker: "Paso 3", title: "Cierre y Sello", kind: "close" as ChallengeKind, label: "Exportación final" },
];

type HashedFile = { name: string; size: number; hash: string };

async function post<T>(url: string, body: unknown): Promise<T & { ok: boolean; message?: string }> {
  const response = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  return (await response.json()) as T & { ok: boolean; message?: string };
}

function useNow(active: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [active]);
  return now;
}

function clockLeft(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

export function WorkStudio({
  initial,
  demo,
  reportCount,
  mode = "demo",
}: {
  initial: WorkRecord;
  demo: boolean;
  reportCount: number;
  mode?: TransportMode;
}) {
  const [work, setWork] = useState(initial);
  const suggested = work.status === "Sealed" ? 2 : Math.min(work.milestones.length, 2);
  const [step, setStep] = useState(suggested);
  const [issued, setIssued] = useState<IssuedChallenge | null>(null);
  const [evidence, setEvidence] = useState<HashedFile | null>(null);
  const [exportFile, setExportFile] = useState<HashedFile | null>(null);
  const [timelapse, setTimelapse] = useState<HashedFile | null>(null);
  const [hashing, setHashing] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [origin, setOrigin] = useState("");
  const now = useNow(Boolean(issued));

  useEffect(() => {
    setOrigin(window.location.origin);
  }, []);

  const active = useMemo(() => {
    if (!work.activeChallengeCode) return null;
    return work.challenges.find((item) => item.code === work.activeChallengeCode && !item.used) ?? null;
  }, [work]);

  const current = STEPS[step];
  const shown =
    issued && issued.kind === current.kind
      ? issued
      : active && active.kind === current.kind
        ? {
            challenge: active.code,
            challengeId: active.challengeId,
            kind: active.kind,
            salt: active.salt,
            expiresAt: active.expiresAt,
            windowSeconds: active.windowSeconds,
            reused: true,
            isOnChain: mode === "testnet" && typeof active.ledger === "number" && Boolean(active.txHash),
            anchorLabel: mode === "testnet" ? "Stellar Testnet" : DEMO_ANCHOR_LABEL,
            ledgerRef:
              mode === "testnet" && active.ledger && active.txHash
                ? { ledger: active.ledger, txHash: active.txHash, at: active.issuedAt }
                : undefined,
          }
        : null;

  const remaining = shown ? Date.parse(shown.expiresAt) - now : 0;
  const spanDays = spanDaysInclusive(work.milestones.map((item) => item.timestamp));
  const expired = Boolean(shown) && remaining <= 0;
  const sealed = work.status === "Sealed";
  const publicUrl = `${origin}/w/${work.id}`;

  async function hashInto(
    file: File,
    slot: "evidence" | "export" | "timelapse",
  ) {
    setHashing(slot);
    setError(null);
    try {
      const hash = await sha256HexFile(file);
      const next = { name: file.name, size: file.size, hash };
      if (slot === "evidence") setEvidence(next);
      if (slot === "export") setExportFile(next);
      if (slot === "timelapse") setTimelapse(next);
    } catch {
      setError("No pudimos calcular la huella en este navegador.");
    } finally {
      setHashing(null);
    }
  }

  async function emit() {
    setBusy(true);
    setError(null);
    const body = await post<IssuedChallenge>(`/api/works/${work.id}/challenge`, { kind: current.kind });
    setBusy(false);
    if (!body.ok) {
      setError(body.message ?? "No se pudo emitir el desafío.");
      return;
    }
    if (body.kind !== current.kind) {
      setError("Hay un código vigente de un paso anterior. Regístralo antes de pedir otro.");
      setIssued(body);
      const previous = STEPS.findIndex((item) => item.kind === body.kind);
      if (previous >= 0) setStep(previous);
      return;
    }
    setIssued(body);
  }

  async function record() {
    if (!shown || !evidence) return;
    setBusy(true);
    setError(null);
    const body = await post<{ work?: WorkRecord }>(`/api/works/${work.id}/milestone`, {
      challenge: shown.challenge,
      evidenceHashes: [evidence.hash],
      label: current.label,
      fileName: evidence.name,
    });
    setBusy(false);
    if (!body.ok || !body.work) {
      setError(body.message ?? "No se pudo registrar el hito.");
      return;
    }
    setWork(body.work);
    setIssued(null);
    setEvidence(null);
    setStep(Math.min(body.work.milestones.length, 2));
  }

  async function seal() {
    if (!exportFile) return;
    const closing = shown && shown.kind === "close" && !expired ? shown : undefined;
    if (!closing?.challengeId) {
      setError("Emite el desafío de cierre antes de sellar. El sello lo exige.");
      return;
    }
    setBusy(true);
    setError(null);
    const body = await post<{ work?: WorkRecord }>(`/api/works/${work.id}/seal`, {
      exportHash: exportFile.hash,
      timelapseHash: timelapse?.hash,
      challengeId: closing.challengeId,
      closingChallenge: closing.challenge,
    });
    setBusy(false);
    if (!body.ok || !body.work) {
      setError(body.message ?? "No se pudo sellar la obra.");
      return;
    }
    setWork(body.work);
  }

  async function copyCode() {
    if (!shown) return;
    await navigator.clipboard.writeText(shown.challenge);
    setCopied(true);
  }

  async function copyLink() {
    await navigator.clipboard.writeText(publicUrl);
    setCopied(true);
  }

  return (
    <div className="hk-page">
      <header className="hk-topbar">
        <MarkWord />
        <nav className="hk-nav">
          <Link href="/studio">Mis obras</Link>
          <Link href="/protocol">Protocolo / SDK</Link>
        </nav>
      </header>
      <main className="hk-work">
        <div className="hk-work-top">
          <div>
            <p className="hk-crumb">
              <Link href="/studio">Mis obras</Link> / {work.title ?? "Sin título"}
            </p>
            <h1>{work.title ?? "Sin título"}</h1>
          </div>
          <div style={{ textAlign: "right" }}>
            <p className="mono" style={{ margin: 0, color: "var(--color-text-muted)", fontSize: 12 }}>{work.id}</p>
            <p className="mono" style={{ margin: 0, color: "var(--color-text-muted)", fontSize: 11 }}>{work.chainId}</p>
            <p className="mono" style={{ margin: "4px 0 0", color: "var(--color-text-muted)", fontSize: 11 }}>
              {mode === "testnet" ? "Stellar Testnet" : DEMO_ANCHOR_LABEL}
            </p>
            <span className={`hk-pill ${sealed ? "hk-pill-sealed" : "hk-pill-muted"}`}>
              {sealed ? "Sellada" : `En proceso · ${STEPS[Math.min(work.milestones.length, 2)].title}`}
            </span>
          </div>
        </div>

        {reportCount > 0 && (
          <p className="hk-note">
            Hay {reportCount} {reportCount === 1 ? "reporte" : "reportes"} en revisión. El registro anclado no cambia por sí solo.
          </p>
        )}

        {sealed && work.seal ? (
          <section className="hk-panel hk-confirm">
            <span className="hk-pill hk-pill-sealed">
              <img src="/assets/hisseki-logo-mark.svg" alt="" width={14} height={14} /> Sealed
            </span>
            <h2>Tu obra está sellada.</h2>
            <p>La ficha pública ya se puede compartir. Quien la abre no necesita cuenta ni wallet.</p>
            <div style={{ display: "flex", justifyContent: "center", margin: "12px 0" }}>
              <div className="hk-frame" style={{ width: 280 }}>
                <Artwork variant={work.preview ?? "day"} stage={3} />
              </div>
            </div>
            <img
              className="hk-qr"
              style={{ margin: "0 auto 12px" }}
              src={`/api/qr?data=${encodeURIComponent(publicUrl)}`}
              alt="QR de la ficha pública"
            />
            <div style={{ display: "flex", gap: 8, justifyContent: "center", flexWrap: "wrap" }}>
              <Link className="btn btn-ink" href={`/w/${work.id}`}>Abrir la ficha pública</Link>
              <button className="btn btn-ghost" type="button" onClick={copyLink}>{copied ? "Enlace copiado" : "Copiar enlace"}</button>
              <a className="btn btn-ghost" href={`/api/qr?data=${encodeURIComponent(publicUrl)}`} download={`hisseki-${work.id}-qr.png`}>
                Descargar QR
              </a>
            </div>
          </section>
        ) : (
          <>
            <div className="hk-stepper" role="tablist">
              {STEPS.map((item) => {
                const done = work.milestones.length > item.id;
                const currentStep = step === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    className={currentStep ? "is-current" : done ? "is-done" : ""}
                    onClick={() => setStep(item.id)}
                  >
                    <span className="hk-step-index">{item.id + 1}</span>
                    <span>
                      <em>{item.kicker}</em>
                      <strong>{item.title}</strong>
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="hk-work-grid">
              <section className="hk-panel">
                <p className="hk-kicker">Hito activo · M{step + 1}</p>
                <h2>{current.title}</h2>
                <p className="lead">
                  {step < 2
                    ? "Emite el desafío, colócalo en tu lienzo y registra una captura donde se vea el código."
                    : "La exportación final cierra el proceso. Emite el desafío de cierre: el sello lo exige."}
                </p>

                {step < 2 && work.milestones.length > step && (
                  <p className="hk-note">Este hito ya está anclado. Puedes seguir con el siguiente paso.</p>
                )}

                <div className="hk-block">
                  <h3>
                    1 · {step === 2 ? "Desafío de cierre" : mode === "testnet" ? "Desafío emitido en Stellar" : "Desafío local"}
                    {shown && !expired && <span className="hk-pill hk-pill-verified"><IconCheck /> Vigente</span>}
                  </h3>
                  {!shown && (
                    <button className="btn btn-ink" type="button" disabled={busy} onClick={emit}>
                      {step === 2 ? "Emitir desafío de cierre" : mode === "testnet" ? "Emitir desafío en Stellar" : "Emitir desafío local"}
                    </button>
                  )}
                  {shown && (
                    <div className="hk-challenge">
                      <div>
                        <p className="code mono">{shown.challenge}</p>
                        <p className="mono" style={{ margin: "4px 0", color: "var(--color-text-secondary)", fontSize: 12 }}>
                          {shown.ledgerRef ? `Ledger #${shown.ledgerRef.ledger}` : shown.anchorLabel}
                        </p>
                        <p className="mono" style={{ margin: "0 0 4px", color: "var(--color-text-muted)", fontSize: 11, wordBreak: "break-all" }}>
                          salt {shown.salt}
                        </p>
                        <p className={`hk-countdown mono ${remaining < 5 * 60 * 1000 ? "is-warn" : ""}`}>
                          {expired ? "Venció. Pide otro, es inmediato." : `Vigente ${clockLeft(remaining)} · ventana ${Math.round(shown.windowSeconds / 60)} min`}
                        </p>
                        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 8 }}>
                          <button className="btn btn-ghost" type="button" onClick={copyCode}>
                            <IconCopy /> {copied ? "Copiado" : "Copiar código"}
                          </button>
                          <button
                            className="btn btn-ghost"
                            type="button"
                            onClick={() => downloadStampPng(shown.challenge, shown.ledgerRef?.ledger)}
                          >
                            <IconDownload /> Descargar estampilla PNG
                          </button>
                          {expired && (
                            <button className="btn btn-ink" type="button" disabled={busy} onClick={emit}>Pedir otro código</button>
                          )}
                        </div>
                        <p style={{ margin: "8px 0 0", fontSize: 13, color: "var(--color-text-secondary)" }}>
                          Colócala en una capa dedicada o esquina de tu lienzo.
                        </p>
                      </div>
                      <div>
                        <ChallengeStamp code={shown.challenge} ledger={shown.ledgerRef?.ledger} />
                        <span className="hk-ledger-link mono">Vista previa · PNG transparente</span>
                      </div>
                    </div>
                  )}
                </div>

                {step < 2 && (
                  <div className="hk-block">
                    <h3>2 · Captura del lienzo con el desafío visible</h3>
                    <FileDrop
                      label={evidence ? evidence.name : "Elige la captura"}
                      hint={
                        evidence
                          ? `${formatBytes(evidence.size)} · calculado en el navegador`
                          : hashing === "evidence"
                            ? "Calculando SHA-256 en tu navegador…"
                            : "PNG, JPG o TIFF. El archivo no sale de tu equipo."
                      }
                      hash={evidence?.hash}
                      onFile={(file) => hashInto(file, "evidence")}
                    />
                    <div className="hk-block">
                      <h3>3 · {mode === "testnet" ? "Registrar el hito en Stellar" : "Registrar el hito en local"}</h3>
                      <button
                        className="btn btn-ink"
                        type="button"
                        disabled={busy || !shown || expired || !evidence || work.milestones.length > step}
                        onClick={record}
                      >
                        <IconKey /> {busy ? "Anclando…" : "Registrar hito (sin costo)"}
                      </button>
                      <p className="hk-login-note">
                        {demo
                          ? "Sesión demo: el hito se ancla sin pedir la huella. Con Passkey, la firma ocurre en tu dispositivo y el protocolo cubre el fee."
                          : "Firmas con tu Passkey · el protocolo cubre el fee de red."}
                      </p>
                    </div>
                  </div>
                )}
                {error && <p className="hk-error">{error}</p>}
              </section>

              <aside className={`hk-panel ${step < 2 ? "hk-preview-disabled" : ""}`}>
                <p className="hk-kicker">Vista previa · paso 3</p>
                <h2>Cierre y Sello</h2>
                <p className="lead">
                  {step < 2
                    ? "Se habilita después de registrar el avance."
                    : "Exporta la obra y emite el desafío de cierre. El sello lo consume."}
                </p>
                <FileDrop
                  label="Exportación final"
                  hint="PNG o TIFF con el desafío vigente visible en la capa o esquina"
                  hash={exportFile?.hash}
                  disabled={step < 2}
                  onFile={(file) => hashInto(file, "export")}
                />
                <div style={{ height: 10 }} />
                <FileDrop
                  label="Timelapse completo"
                  hint="MP4 o MOV. Se ancla su huella, no el archivo."
                  hash={timelapse?.hash}
                  disabled={step < 2}
                  onFile={(file) => hashInto(file, "timelapse")}
                />
                <div className="hk-summary" style={{ marginTop: 12 }}>
                  <div>
                    <span>Hitos previos</span>
                    <strong>{work.milestones.map((_, index) => `M${index + 1}`).join(" · ") || "—"}</strong>
                  </div>
                  <div>
                    <span>Lapso total</span>
                    <strong>{work.milestones.length === 0 ? "—" : `${spanDays} ${dayWord(spanDays)}`}</strong>
                  </div>
                  <div>
                    <span>Red</span>
                    <strong className="mono">{mode === "testnet" ? "stellar-testnet" : "demo local"}</strong>
                  </div>
                </div>
                <div style={{ height: 12 }} />
                <button
                  className="btn btn-vermilion"
                  type="button"
                  disabled={
                    step < 2 ||
                    busy ||
                    !exportFile ||
                    work.milestones.length < 1 ||
                    !(shown && shown.kind === "close" && !expired && shown.challengeId)
                  }
                  onClick={seal}
                >
                  <IconCheck /> {busy ? "Sellando…" : "Sellar obra con Hisseki"}
                </button>
                {step < 2 && <p className="hk-login-note">Primero registra inicio y avance. El sello pide al menos un hito previo.</p>}
                {step >= 2 && !(shown && shown.kind === "close" && !expired && shown.challengeId) && (
                  <p className="hk-login-note">Emite el desafío de cierre. Sin ese challengeId el sello no se envía.</p>
                )}
              </aside>
            </div>
          </>
        )}
      </main>
    </div>
  );
}

function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function FileDrop({
  label,
  hint,
  hash,
  disabled,
  onFile,
}: {
  label: string;
  hint: string;
  hash?: string;
  disabled?: boolean;
  onFile: (file: File) => void;
}) {
  return (
    <label className="hk-drop" style={disabled ? { pointerEvents: "none" } : undefined}>
      <input
        type="file"
        disabled={disabled}
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) onFile(file);
        }}
      />
      <IconUpload />
      <strong>{label}</strong>
      <span>{hint}</span>
      {hash && <code className="mono">SHA-256 {hash}</code>}
    </label>
  );
}
