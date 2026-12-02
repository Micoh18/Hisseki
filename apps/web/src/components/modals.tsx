"use client";

import { useState } from "react";
import { IconCopy } from "./icons";

export function ShareModal({
  url,
  onClose,
}: {
  url: string;
  onClose: () => void;
}) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    await navigator.clipboard.writeText(url);
    setCopied(true);
  }
  return (
    <div className="hk-modal-back" role="presentation" onClick={onClose}>
      <div
        className="hk-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="share-title"
        onClick={(event) => event.stopPropagation()}
      >
        <h2 id="share-title">QR / Compartir</h2>
        <p>Cualquiera puede verificar la obra. No hace falta cuenta ni wallet.</p>
        <div className="hk-modal-qr">
          <img src={`/api/qr?data=${encodeURIComponent(url)}`} alt={`Código QR de ${url}`} />
          <code className="mono" style={{ fontSize: 12, wordBreak: "break-all" }}>{url}</code>
          <button className="btn btn-ink" type="button" onClick={copy}>
            <IconCopy /> {copied ? "Enlace copiado" : "Copiar enlace de verificación"}
          </button>
          <a className="btn btn-ghost" href={`/api/qr?data=${encodeURIComponent(url)}`} download="hisseki-qr.png">
            Descargar QR
          </a>
          <button className="btn btn-quiet" type="button" onClick={onClose}>Cerrar</button>
        </div>
      </div>
    </div>
  );
}

const REASONS: { id: string; label: string }[] = [
  { id: "proceso-falso", label: "El proceso parece falso o fabricado" },
  { id: "posible-ia", label: "Creo que la obra fue generada por IA" },
  { id: "copia", label: "Es copia o plagio" },
  { id: "suplantacion", label: "Suplantación de identidad" },
  { id: "inapropiado", label: "Contenido inapropiado o ilegal" },
  { id: "otro", label: "Otro" },
];

export function ReportModal({ workId, onClose }: { workId: string; onClose: () => void }) {
  const [reason, setReason] = useState("proceso-falso");
  const [detail, setDetail] = useState("");
  const [evidenceUrl, setEvidenceUrl] = useState("");
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setMessage(null);
    const response = await fetch("/api/reports", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ workId, reason, detail, evidenceUrl, email }),
    });
    const body = (await response.json()) as { ok: boolean; message?: string };
    setBusy(false);
    if (body.ok) setDone(true);
    setMessage(body.message ?? (body.ok ? "Gracias. Revisaremos el reporte." : "No se pudo enviar."));
  }

  return (
    <div className="hk-modal-back" role="presentation" onClick={onClose}>
      <form
        className="hk-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="report-title"
        onClick={(event) => event.stopPropagation()}
        onSubmit={submit}
      >
        <h2 id="report-title">Reportar esta obra</h2>
        <p>Un reporte no retira el sello. Lo revisa una persona. El registro en Stellar sigue visible.</p>
        {done ? (
          <p>{message}</p>
        ) : (
          <>
        <div className="hk-choice">
          {REASONS.map((item) => (
            <label key={item.id}>
              <input
                type="radio"
                name="reason"
                value={item.id}
                checked={reason === item.id}
                onChange={() => setReason(item.id)}
              />
              <span>{item.label}</span>
            </label>
          ))}
        </div>
        <label className="hk-field">
          <span>Cuéntanos qué viste</span>
          <textarea className="hk-area" maxLength={500} value={detail} onChange={(event) => setDetail(event.target.value)} />
        </label>
        <label className="hk-field">
          <span>Enlace de evidencia (opcional)</span>
          <input className="hk-input" value={evidenceUrl} onChange={(event) => setEvidenceUrl(event.target.value)} />
        </label>
        <label className="hk-field">
          <span>Tu correo (opcional)</span>
          <input className="hk-input" type="email" value={email} onChange={(event) => setEmail(event.target.value)} />
        </label>
        {message && !done && <p className="hk-error">{message}</p>}
        <div style={{ display: "flex", gap: 8 }}>
          <button className="btn btn-ink" type="submit" disabled={busy}>
            {busy ? "Enviando…" : "Enviar reporte"}
          </button>
          <button className="btn btn-ghost" type="button" onClick={onClose}>Cancelar</button>
        </div>
          </>
        )}
        {done && (
          <button className="btn btn-ghost" type="button" onClick={onClose}>Cerrar</button>
        )}
      </form>
    </div>
  );
}
