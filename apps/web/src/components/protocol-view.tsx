"use client";

import Link from "next/link";
import { useState } from "react";
import { MarkWord } from "@/components/brand";
import { IconCopy } from "@/components/icons";
import {
  TESTNET_ADMIN,
  TESTNET_CHALLENGE_TTL_SECS,
  TESTNET_CONTRACT_EXPLORER,
  TESTNET_CONTRACT_ID,
  TESTNET_MIN_MILESTONE_INTERVAL_SECS,
} from "@/lib/protocol/testnet";

const SNIPPETS: { name: string; summary: string; code: string }[] = [
  {
    name: "canonicalWorkId + openWork",
    summary: "El slug es local. El id on-chain es G…/slug. La URL amigable tucara/slug es un alias.",
    code: "const workId = canonicalWorkId(artist, slug)\n// artist es la dirección G…\n// workId = \"G…/obra-demo-01\"\n\nconst opened = await hisseki.openWork(artist, {\n  workId: slug,\n  medium: 'digital',\n})",
  },
  {
    name: "issueChallenge()",
    summary: "Emite un HK-XXXX con un salt de 16 bytes. Si el envío on-chain falla, el error llega a la interfaz: no hay código simulado de respaldo.",
    code: "const issued = await hisseki.issueChallenge(workId, {\n  caller: artist,\n})\n// issued.challenge.code  →  HK-XXXX\n// issued.challenge.salt  →  32 hex\n// issued.challenge.challengeId  →  u64",
  },
  {
    name: "recordMilestone()",
    summary: "Ancla el hito con el challengeId y copia el salt. options.artist es obligatorio.",
    code: "await hisseki.recordMilestone(\n  workId,\n  issued.challenge.challengeId,\n  [canvasHash],\n  'Boceto / inicio',\n  { artist },\n)",
  },
  {
    name: "sealWork()",
    summary: "El sello consume el desafío de cierre. challengeId va en segundo lugar. El relayer paga el fee.",
    code: "const sealed = await hisseki.sealWork(\n  workId,\n  issued.challenge.challengeId,\n  exportHash,\n  timelapseHash,\n  { artist },\n)\n// sealed.seal.challengeId\n// sealed.seal.challengeCode\n// sealed.seal.challengeSalt\n// sealed.seal.challengeIssuedLedger\n// sealed.seal.challengeIssuedAt",
  },
  {
    name: "verify()",
    summary: "Lectura pública del id canónico. tucara/obra-demo-01 y work_demo_01 son alias de la demo.",
    code: "const timeline = await hisseki.verify(workId)\n// sin Contract ID: Demo local,\n// sin enlace a stellar.expert",
  },
  {
    name: "deriveChallengeCode()",
    summary: "Recomputa el HK-XXXX con el salt publicado. El salt mide 16 bytes; sin él el código no se deriva.",
    code: "const code = deriveChallengeCode({\n  workId,\n  ledgerSequence,\n  ledgerTimestamp,\n  nonce,\n  salt, // Uint8Array de 16 bytes\n  contractAddress,\n})",
  },
];

const MANIFEST = `{
  "protocol": "hisseki/v0",
  "work_id": "G…/obra-demo-01",
  "alias": "tucara/obra-demo-01",
  "status": "sealed",
  "network": "stellar-testnet"
}`;

export function ProtocolView() {
  const [workId, setWorkId] = useState("tucara/obra-demo-01");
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
      const path = workId
        .trim()
        .split("/")
        .map((part) => encodeURIComponent(part))
        .join("/");
      const response = await fetch(`/api/verify/${path}`);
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
        <p className="intro" style={{ marginTop: 8 }}>
          Contrato en Stellar Testnet:{" "}
          <a href={TESTNET_CONTRACT_EXPLORER} target="_blank" rel="noreferrer">{TESTNET_CONTRACT_ID}</a>
          . Admin {TESTNET_ADMIN}. challenge_ttl_secs={TESTNET_CHALLENGE_TTL_SECS}, min_milestone_interval_secs={TESTNET_MIN_MILESTONE_INTERVAL_SECS}.
        </p>

        <h2 style={{ fontSize: 14, letterSpacing: "0.12em", textTransform: "uppercase", color: "var(--color-text-muted)" }}>
          primitivas del SDK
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
          <p>
            Consulta pública contra el adaptador local. La misma ficha que abre{" "}
            <span className="mono">/w/tucara/obra-demo-01</span>. El alias{" "}
            <span className="mono">work_demo_01</span> también responde.
          </p>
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
