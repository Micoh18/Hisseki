import Link from "next/link";
import { Artwork } from "@/components/artwork";
import { DEMO_WORK_ID } from "@/lib/protocol/ids";
import { MarkWord } from "@/components/brand";
import { ChallengeStamp } from "@/components/stamp";

export default function HomePage() {
  return (
    <div className="hk-page">
      <header className="hk-topbar">
        <MarkWord />
        <nav className="hk-nav">
          <Link href={`/w/${DEMO_WORK_ID}`}>Verificar</Link>
          <Link href="/compare">Comparar</Link>
          <Link href="/studio/login">Estudio</Link>
          <Link href="/protocol">Protocolo</Link>
        </nav>
      </header>
      <main className="hk-home">
        <div className="hk-hero">
        <p className="hk-kicker">Proof of human process · Stellar</p>
        <h1>
          El trazo se puede imitar.
          <br />
          El rastro, no.
        </h1>
        <p className="hk-lede">
          Hisseki acompaña a quien crea: pide un código, lo deja en el lienzo y registra el hito.
          Quien verifica abre un enlace y ve el tiempo entre hitos. Sin wallets, sin seed phrases
          y sin comisiones para el artista.
        </p>
        <div className="hk-cta-row">
          <Link className="btn btn-ink" href={`/w/${DEMO_WORK_ID}`}>Ver la obra demo</Link>
          <Link className="btn btn-ghost" href="/compare">Comparar con una imagen</Link>
          <Link className="btn btn-ghost" href="/studio/login">Entrar al estudio</Link>
        </div>
        </div>

        <div className="hk-home-band">
          <article className="hk-feature">
            <div className="hk-frame">
              <Artwork variant="day" stage={3} />
              <div className="hk-frame-stamp">
                <ChallengeStamp code="HK-19C4" ledger={54847810} />
              </div>
            </div>
            <p className="hk-kicker" style={{ marginTop: 14 }}>Obra demo · {DEMO_WORK_ID}</p>
            <h2>3 hitos · 4 días · 3 ledgers</h2>
            <p className="hk-lede" style={{ marginBottom: 12 }}>
              Ilustración digital de Tucara, anclada en Stellar Testnet. La ficha pública no pide cuenta.
            </p>
            <Link className="btn btn-ghost" href={`/w/${DEMO_WORK_ID}`}>Abrir la ficha verificada</Link>
          </article>
          <div style={{ display: "grid", gap: 12 }}>
            <Link className="hk-linkcard" href="/compare">
              <span>Demo day</span>
              <strong>Pantalla partida</strong>
              <p style={{ margin: 0, color: "var(--color-text-secondary)" }}>Cinco segundos frente a cuatro días de proceso.</p>
            </Link>
            <Link className="hk-linkcard" href="/studio/login">
              <span>Artista</span>
              <strong>Estudio</strong>
              <p style={{ margin: 0, color: "var(--color-text-secondary)" }}>Passkey en el dispositivo. Hisseki cubre el registro.</p>
            </Link>
            <Link className="hk-linkcard" href="/protocol">
              <span>Builder tools</span>
              <strong>Protocolo</strong>
              <p style={{ margin: 0, color: "var(--color-text-secondary)" }}>Cinco métodos para cualquier app creativa.</p>
            </Link>
          </div>
        </div>

        <div className="hk-steps">
          <article className="hk-step">
            <em>01</em>
            <h3>Pide el código</h3>
            <p>Hisseki emite un desafío ligado al ledger de ese instante. No se puede conocer antes.</p>
          </article>
          <article className="hk-step">
            <em>02</em>
            <h3>Trabaja en el tiempo</h3>
            <p>El código vive en una capa del lienzo. Horas o días después, otro código, otro ledger.</p>
          </article>
          <article className="hk-step">
            <em>03</em>
            <h3>Sella y comparte</h3>
            <p>La exportación y el timelapse dejan su huella. El QR abre la línea de tiempo.</p>
          </article>
        </div>
        <p className="hk-fine">Build Your Bridge 2026 · track Open / Builder Tools · stellar-testnet · protocolo hisseki/v0</p>
      </main>
    </div>
  );
}
