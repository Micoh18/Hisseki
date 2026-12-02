import Link from "next/link";
import { Artwork } from "@/components/artwork";
import { DEMO_WORK_ID } from "@/lib/protocol/ids";
import { MarkWord } from "@/components/brand";
import { ChallengeStamp } from "@/components/stamp";

export default function ComparePage() {
  return (
    <div className="hk-page">
      <header className="hk-topbar">
        <MarkWord />
        <span className="mono" style={{ color: "var(--color-text-muted)", fontSize: 12 }}>hisseki.app/compare</span>
      </header>
      <div className="hk-compare-top">
        <span>Demo day · pantalla partida · 00:00–00:25</span>
      </div>
      <div className="hk-compare">
        <section className="hk-pane is-ai">
          <div className="hk-pane-frame">
            <div>
              <svg width="36" height="36" viewBox="0 0 24 24" aria-hidden>
                <rect x="3" y="4" width="18" height="14" rx="2" fill="none" stroke="#8c8a82" />
                <circle cx="8" cy="9" r="1.2" fill="#8c8a82" />
                <path d="M4 16l5-4 3 2 3-2 5 4" fill="none" stroke="#8c8a82" />
              </svg>
              <p>Imagen generada por IA · placeholder</p>
              <p className="mono">prompt → render en 5 s</p>
            </div>
          </div>
          <p className="hk-kicker">Imagen generada por IA</p>
          <h2>5 segundos</h2>
          <div className="hk-pills">
            <span className="hk-pill">5 segundos</span>
            <span className="hk-pill">0 hitos</span>
            <span className="hk-pill">Sin rastro verificable</span>
          </div>
        </section>
        <section className="hk-pane is-human">
          <div className="hk-frame">
            <Artwork variant="day" stage={3} />
            <div className="hk-placeholder-note">
              <strong>Placeholder · Ilustración de Tucara</strong>
              Reemplazar con la exportación final (PNG/JPG)
            </div>
            <div className="hk-frame-stamp">
              <ChallengeStamp code="HK-19C4" ledger={54899412} />
            </div>
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", gap: 12 }}>
            <div>
              <p className="hk-eyebrow-red">ILUSTRACIÓN REAL DE TUCARA</p>
              <h2>4 días de proceso</h2>
              <div className="hk-pills">
                <span className="hk-pill hk-pill-sealed">
                  <img src="/assets/hisseki-logo-mark.svg" alt="" width={14} height={14} /> Hisseki Sealed
                </span>
                <span className="hk-pill">3 hitos</span>
                <span className="hk-pill">4 días verificados en Stellar</span>
              </div>
              <Link className="btn btn-ink" href={`/w/${DEMO_WORK_ID}`}>Ver línea de tiempo verificada →</Link>
            </div>
            <img className="hk-compare-mark" src="/assets/hisseki-logo-mark.svg" alt="" width={48} height={48} />
          </div>
        </section>
      </div>
    </div>
  );
}
