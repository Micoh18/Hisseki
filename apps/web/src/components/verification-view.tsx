"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Artwork, stageForTime } from "@/components/artwork";
import { MarkWord } from "@/components/brand";
import { IconCheck, IconExternal, IconImage, IconPlay, IconQr } from "@/components/icons";
import { ReportModal, ShareModal } from "@/components/modals";
import { ChallengeStamp } from "@/components/stamp";
import { TimelapsePlayer } from "@/components/timelapse-player";
import type { Timeline } from "@/lib/protocol/types";
import { dayWord, formatClt, hitoWord, shortHash } from "@/lib/protocol/stellar";

export function VerificationView({ timeline }: { timeline: Timeline }) {
  const [mode, setMode] = useState<"final" | "timelapse">("final");
  const [highlight, setHighlight] = useState(false);
  const [share, setShare] = useState(false);
  const [report, setReport] = useState(false);
  const [time, setTime] = useState(0);
  const [seek, setSeek] = useState<number | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [origin, setOrigin] = useState("");

  useEffect(() => {
    setOrigin(window.location.origin);
  }, []);

  const markers = useMemo(() => {
    const source = timeline.timelapse?.markers ?? [];
    const labels = ["M1 Inicio", "M2 Avance", "M3 Cierre"];
    return source.map((marker, index) => ({
      id: marker.id,
      label: labels[index] ?? marker.label,
      seconds: marker.seconds,
      close: index === source.length - 1,
    }));
  }, [timeline.timelapse]);

  const duration = timeline.timelapse?.durationSeconds ?? 400;
  const stage = mode === "timelapse" ? stageForTime(time, markers) : 3;
  const stampMilestone =
    mode === "timelapse"
      ? stampForStage(timeline, stage)
      : timeline.milestones.filter((item) => item.kind !== "close").at(-1) ?? timeline.milestones.at(-1);

  const variant = timeline.preview === "night" ? "night" : timeline.preview === "sketch" ? "sketch" : "day";
  const sealed = timeline.status === "Sealed";
  const url = `${origin}/w/${timeline.workId}`;

  async function copy(value: string, key: string) {
    await navigator.clipboard.writeText(value);
    setCopied(key);
  }

  return (
    <div className="hk-page">
      <header className="hk-topbar">
        <MarkWord />
        <div className="hk-topbar-right">
          {sealed ? (
            <span className="hk-pill hk-pill-sealed">
              <img src="/assets/hisseki-logo-mark.svg" alt="" width={14} height={14} /> Sealed
            </span>
          ) : (
            <span className="hk-pill hk-pill-muted">En proceso</span>
          )}
          <span className="hk-sep hk-verified-desktop" />
          <AnchorPill timeline={timeline} className="hk-verified-desktop" />
          <button className="btn btn-ghost" type="button" onClick={() => setShare(true)}>
            <IconQr /> <span className="hk-share-label">QR / Compartir</span>
          </button>
        </div>
      </header>

      <div className="hk-verify-wrap">
        <div className="hk-verify">
          <section>
            <div className="hk-stage-head">
              <span className="hk-crumb mono">hisseki.app/w/{timeline.workId}</span>
              <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end" }}>
                <div className="hk-toggle" role="tablist" aria-label="Vista de la obra">
                  <button type="button" className={mode === "final" ? "is-on" : ""} onClick={() => setMode("final")}>
                    <IconImage /> Obra final
                  </button>
                  <button type="button" className={mode === "timelapse" ? "is-on" : ""} onClick={() => setMode("timelapse")}>
                    <IconPlay /> Timelapse verificado
                  </button>
                </div>
                {mode === "final" && stampMilestone && (
                  <label className="hk-check">
                    <input type="checkbox" checked={highlight} onChange={(event) => setHighlight(event.target.checked)} />
                    Resaltar esquina del desafío
                  </label>
                )}
              </div>
            </div>
            <div className="hk-frame">
              <Artwork variant={variant} stage={stage} />
              {(timeline.demoFixture || timeline.workId.endsWith("/obra-demo-01") || timeline.workId === "tucara/obra-demo-01") && (
                <div className="hk-placeholder-note">
                  <strong>Placeholder · Ilustración digital real de Tucara</strong>
                  Reemplazar con la exportación final (PNG/JPG)
                </div>
              )}
              {stampMilestone && (mode === "final" || stage > 0) && (
                <div className={`hk-frame-stamp ${highlight && mode === "final" ? "is-hot" : ""}`}>
                  <ChallengeStamp code={stampMilestone.challenge} ledger={timeline.isOnChain ? stampMilestone.ledger : undefined} />
                </div>
              )}
            </div>
            {mode === "timelapse" && (
              <TimelapsePlayer
                duration={duration}
                markers={markers}
                hash={timeline.timelapseHash}
                seekTo={seek}
                onTime={setTime}
              />
            )}
          </section>

          <aside className="hk-dossier">
            <div>
              <p className="hk-kicker">Proof of human process · ficha de la obra</p>
              <h1 className="hk-title">{timeline.title ?? "Sin título"}</h1>
              <div className="hk-artist">
                <span className="hk-avatar">{timeline.artist.displayName.slice(0, 1)}</span>
                <span>
                  {timeline.artist.displayName} <span className="mono">@{timeline.artist.handle}</span> · {timeline.medium}
                </span>
              </div>
            </div>

            {timeline.moderation.status === "under_review" && (
              <div className="hk-note">Esta obra está en revisión por un reporte. El registro en Stellar sigue disponible.</div>
            )}
            {timeline.moderation.status === "revoked" && (
              <div className="hk-note">Sello retirado tras revisión. La evidencia anclada permanece visible.</div>
            )}

            <div className="hk-metrics">
              <div className="hk-metric">
                <strong>
                  {timeline.process.milestoneCount} {hitoWord(timeline.process.milestoneCount)}
                </strong>
                <span>{sealed ? "verificados" : "registrados"}</span>
              </div>
              <div className="hk-metric">
                <strong>
                  {Math.max(timeline.process.spanDays, 1)} {dayWord(Math.max(timeline.process.spanDays, 1))}
                </strong>
                <span>de proceso</span>
              </div>
              <div className="hk-metric">
                <strong>{timeline.isOnChain ? `${timeline.process.ledgerCount} ledgers` : "Demo local"}</strong>
                <span>{timeline.isOnChain ? "en Stellar" : "sin anclaje aún"}</span>
              </div>
            </div>

            <AnchorPill timeline={timeline} />

            <div>
              <p className="hk-kicker">Línea de tiempo verificada</p>
              <div className="hk-timeline">
                {timeline.milestones.map((milestone, index) => {
                  const marker = markers[index];
                  const isClose = milestone.kind === "close" || index === timeline.milestones.length - 1 && sealed;
                  return (
                    <article key={milestone.id} className={`hk-mile ${isClose && sealed ? "is-sealed" : ""}`}>
                      <span className="hk-rail" />
                      <div className="hk-mile-head">
                        <h3>
                          M{index + 1} · {milestone.label}
                        </h3>
                        <time className="mono">{formatClt(milestone.timestamp)}</time>
                        {milestone.elapsedFromPrevious && <span className="hk-pill hk-pill-muted">{milestone.elapsedFromPrevious}</span>}
                        {isClose && sealed ? (
                          <span className="hk-pill hk-pill-sealed">Sealed</span>
                        ) : (
                          <>
                            {milestone.kind === "start" && <span className="hk-pill">Inicio</span>}
                            <span className="hk-pill hk-pill-verified"><IconCheck /> Verificado</span>
                          </>
                        )}
                      </div>
                      <div className="hk-mile-body">
                        <button
                          className="hk-thumb"
                          type="button"
                          aria-label={`Saltar el timelapse a ${milestone.label}`}
                          onClick={() => {
                            setMode("timelapse");
                            setSeek(marker?.seconds ?? 0);
                          }}
                        >
                          <Artwork variant={variant} stage={(Math.min(index + 1, 3) as 1 | 2 | 3)} />
                        </button>
                        <div>
                          <div className="hk-code">
                            <em>DESAFÍO</em>
                            <b className="mono">{milestone.challenge}</b>
                          </div>
                          {milestone.ledgerUrl && milestone.ledger !== undefined ? (
                            <a className="hk-ledger-link mono" href={milestone.ledgerUrl} target="_blank" rel="noreferrer">
                              Ledger #{milestone.ledger} <IconExternal />
                            </a>
                          ) : (
                            <span className="hk-ledger-link mono">{timeline.anchorLabel}</span>
                          )}
                          {milestone.txUrl && milestone.txHash && (
                            <div>
                              <a className="hk-ledger-link mono" href={milestone.txUrl} target="_blank" rel="noreferrer">
                                tx {shortHash(milestone.txHash, 8, 6)}
                              </a>
                            </div>
                          )}
                        </div>
                      </div>
                      {(milestone.kind === "close" || (sealed && index === timeline.milestones.length - 1)) && (
                        <div>
                          {timeline.exportHash && (
                            <div className="hk-hashrow">
                              <span>Exportación final · SHA-256</span>
                              <button className="mono" type="button" onClick={() => copy(timeline.exportHash!, "export")}>
                                {copied === "export" ? "Copiado" : shortHash(timeline.exportHash)} <IconExternal />
                              </button>
                            </div>
                          )}
                          {timeline.timelapseHash && (
                            <div className="hk-hashrow">
                              <span>Timelapse · SHA-256</span>
                              <button className="mono" type="button" onClick={() => copy(timeline.timelapseHash!, "time")}>
                                {copied === "time" ? "Copiado" : shortHash(timeline.timelapseHash)} <IconExternal />
                              </button>
                            </div>
                          )}
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            </div>

            {!sealed && <p className="hk-note">Esta obra aún no está sellada. Se muestran los hitos ya anclados.</p>}
            {sealed && !timeline.timelapseHash && (
              <p className="hk-note">Proceso registrado · sin timelapse. Los hitos y la exportación sí están anclados.</p>
            )}

            <div className="hk-sealbox">
              <div>
                <h3>Sello Hisseki · verificable sin cuenta ni wallet</h3>
                <p>La línea de tiempo es pública. {timeline.anchorLabel}.</p>
                {timeline.seal?.challengeCode && (
                  <p className="mono" style={{ fontSize: 12 }}>
                    Cierre {timeline.seal.challengeCode}
                    {timeline.seal.challengeSalt ? ` · salt ${timeline.seal.challengeSalt}` : ""}
                    {timeline.isOnChain && timeline.seal.challengeId ? ` · challenge ${timeline.seal.challengeId}` : ""}
                  </p>
                )}
                <button className="btn btn-ghost" type="button" onClick={() => copy(url, "url")}>
                  {copied === "url" ? "Enlace copiado" : "Copiar enlace de verificación"}
                </button>
              </div>
              <img className="hk-qr" src={`/api/qr?data=${encodeURIComponent(url)}`} alt="QR de verificación" />
            </div>

            <div className="hk-mobile-actions">
              {timeline.auditUrl ? (
                <a className="btn btn-ink" href={timeline.auditUrl} target="_blank" rel="noreferrer">Ver en Stellar Expert</a>
              ) : (
                <span className="btn btn-ghost">{timeline.anchorLabel}</span>
              )}
              <button className="btn btn-ghost" type="button" onClick={() => copy(url, "url")}>
                {copied === "url" ? "Enlace copiado" : "Copiar enlace de verificación"}
              </button>
            </div>

            <div className="hk-fine">
              <span className="hk-pill hk-pill-sealed"><img src="/assets/hisseki-logo-mark.svg" alt="" width={12} height={12} /> Sealed by Hisseki</span>
              <span>{timeline.anchorLabel} · protocolo hisseki/v0</span>
              <button className="hk-report-link" type="button" onClick={() => setReport(true)}>Reportar esta obra</button>
              <Link href="/protocol">Protocolo</Link>
            </div>
          </aside>
        </div>
      </div>
      {share && <ShareModal url={url} onClose={() => setShare(false)} />}
      {report && <ReportModal workId={timeline.workId} onClose={() => setReport(false)} />}
    </div>
  );
}

function AnchorPill({ timeline, className }: { timeline: Timeline; className?: string }) {
  if (timeline.isOnChain && timeline.auditUrl) {
    return (
      <a className={`hk-pill hk-pill-verified ${className ?? ""}`} href={timeline.auditUrl} target="_blank" rel="noreferrer">
        <IconCheck /> Verified on Stellar <IconExternal />
      </a>
    );
  }
  return <span className={`hk-pill hk-pill-muted ${className ?? ""}`}>{timeline.anchorLabel}</span>;
}

function stampForStage(timeline: Timeline, stage: 0 | 1 | 2 | 3) {
  if (stage <= 0) return null;
  const index = Math.min(stage, timeline.milestones.length) - 1;
  return timeline.milestones[Math.max(0, index)] ?? null;
}
