"use client";

import Link from "next/link";
import { useState } from "react";
import { MarkWord } from "@/components/brand";
import { IconCopy } from "@/components/icons";

const SNIPPETS: { name: string; summary: string; code: string }[] = [
  {
    name: "openWork()",
    summary: "Abre una obra para el artista autenticado con Passkey y devuelve su work_id.",
    code: "const workId = await hisseki.openWork(artist)",
  },
  {
    name: "issueChallenge()",
    summary: "Emite un desafío HK único ligado al ledger actual: no se conoce antes ni se puede antedatar.",
    code: "const { challenge, ledgerRef } =\n  await hisseki.issueChallenge(workId)",
  },
  {
    name: "recordMilestone()",
    summary: "Ancla el hito con los hashes de evidencia. Sin fees para el artista.",
    code: "await hisseki.recordMilestone(workId,\n  challenge, [canvasHash], 'Boceto / inicio')",
  },
  {
    name: "sealWork()",
    summary: "Sella la obra con la huella de la exportación y del timelapse. Acepta un desafío de cierre.",
    code: "const sealRef = await hisseki.sealWork(\n  workId, exportHash, timelapseHash)",
  },
  {
    name: "verify()",
    summary: "Devuelve la línea de tiempo verificable. Público, de solo lectura y sin auth.",
    code: "const timeline =\n  await hisseki.verify('work_demo_01')",
  },
];

const MANIFEST = `{
  "protocol": "hisseki/v0",
  "work_id": "work_demo_01",
  "status": "sealed",
  "network": "stellar-testnet"
}`;

export function ProtocolView() {
  const [workId, setWorkId] = useState("work_demo_01");
  const [output, setOutput] = useState<string>("Pulsa verificar para leer la ficha pública.");
  const [copied, setCopied] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function copy(value: string, key: string) {
    await navigator.clipboard.writeText(value);
    setCopied(key);
  }

  async function run() {
    setBusy(true);
    try {
      const response = await fetch(`/api/verify/${encodeURIComponent(workId.trim())}`);
      const body = await response.json();
      setOutput(JSON.stringify(body, null, 2));
    } catch {
      setOutput("No se pudo consultar el verificador. Reintenta.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="hk-page">
      <header className="hk-topbar">
        <MarkWord />
        <nav className="hk-nav">
          <Link href="/studio">Mis obras</Link>
          <Link href="/protocol" className="is-active">Protocolo / SDK</Link>
        </nav>
      </header>
      <main className="hk-protocol">
        <p className="hk-kicker">Open / builder tools track</p>
        <h1>Hisseki Protocol SDK</h1>
        <p className="intro">
          Proof of Human Process para cualquier app creativa: emite desafíos, ancla hitos y verifica procesos en Stellar, sin que el artista toque una wallet. La huella SHA-256 se calcula en el cliente con <span className="mono">sha256Hex</span>.
        </p>

        <div className="hk-layers">
          <article className="hk-layer">
            <small>BUILDER</small>
            <h3>App Hisseki / Otras apps</h3>
            <p>Estudio Hisseki, plugins de dibujo, portfolios, concursos y galerías integran el mismo flujo.</p>
          </article>
          <span className="hk-arrow" aria-hidden>→</span>
          <article className="hk-layer is-focus">
            <small>PROTOCOL</small>
            <h3>Hisseki Protocol SDK</h3>
            <p>5 primitivas · Passkeys · hashes SHA-256 en cliente · relayer que cubre los fees.</p>
          </article>
          <span className="hk-arrow" aria-hidden>→</span>
          <article className="hk-layer">
            <small>STELLAR-TESTNET</small>
            <h3>Stellar</h3>
            <p>Desafíos ligados a ledgers, anclaje ordenado de hitos y verificación pública de solo lectura.</p>
          </article>
        </div>
        <p className="mono" style={{ color: "var(--color-text-muted)", fontSize: 12, marginTop: 0 }}>
          SDK TypeScript · @hisseki/sdk
        </p>

        <h2 style={{ fontSize: 14, letterSpacing: "0.12em", textTransform: "uppercase", color: "var(--color-text-muted)" }}>
          5 primitivas del SDK
        </h2>
        <div className="hk-primitives">
          {SNIPPETS.map((snippet, index) => (
            <article key={snippet.name} className="hk-snippet">
              <header>
                <strong>
                  <span style={{ color: "var(--color-accent-vermilion)" }}>{String(index + 1).padStart(2, "0")} </span>
                  {snippet.name}
                </strong>
                <button className="hk-copy" type="button" onClick={() => copy(snippet.code, snippet.name)}>
                  <IconCopy /> {copied === snippet.name ? "Copiado" : "Copiar"}
                </button>
              </header>
              <p>{snippet.summary}</p>
              <pre>{snippet.code}</pre>
            </article>
          ))}
          <article className="hk-manifest">
            <header>
              <strong>Manifiesto hisseki/v0</strong>
              <button className="hk-copy" type="button" onClick={() => copy(MANIFEST, "manifest")}>
                <IconCopy /> {copied === "manifest" ? "Copiado" : "Copiar"}
              </button>
            </header>
            <p>Formato abierto que cualquier app puede leer para mostrar la línea de tiempo verificada.</p>
            <pre>{MANIFEST}</pre>
          </article>
        </div>

        <section className="hk-snippet hk-lab">
          <header>
            <strong>verify() en vivo</strong>
          </header>
          <p>Consulta pública contra el adaptador local. La misma ficha que abre <span className="mono">/w/work_demo_01</span>.</p>
          <div className="hk-lab-row">
            <input className="hk-input" value={workId} onChange={(event) => setWorkId(event.target.value)} aria-label="work_id" />
            <button className="btn btn-ink" type="button" disabled={busy} onClick={run}>
              {busy ? "Consultando…" : "Verificar"}
            </button>
          </div>
          <pre>{output}</pre>
        </section>
      </main>
    </div>
  );
}
