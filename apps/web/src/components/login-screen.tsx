"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { browserSupportsWebAuthn, startAuthentication, startRegistration } from "@simplewebauthn/browser";
import { MarkWord } from "@/components/brand";
import { DEMO_WORK_ID } from "@/lib/protocol/ids";
import { IconCheck, IconKey } from "@/components/icons";

type Api = { ok: boolean; message?: string; artistId?: string; options?: unknown };

async function post(url: string, body: unknown): Promise<Api> {
  const response = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  return (await response.json()) as Api;
}

export function LoginScreen() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handle = name.trim().replace(/^@/, "");

  async function withPasskey() {
    setError(null);
    if (!handle) {
      setError("Escribe un nombre corto para crear o recuperar tu acceso.");
      return;
    }
    if (!browserSupportsWebAuthn()) {
      setError("Este dispositivo no admite acceso con huella. Prueba el modo demo o entra desde tu celular.");
      return;
    }
    setBusy(true);
    try {
      const login = await post("/api/auth/passkey/login/options", { handle });
      if (login.ok && login.options) {
        const assertion = await startAuthentication({ optionsJSON: login.options as never });
        const verified = await post("/api/auth/passkey/login/verify", { response: assertion });
        if (!verified.ok) throw new Error(verified.message ?? "No pudimos confirmar el acceso.");
        router.push("/studio");
        router.refresh();
        return;
      }

      const fresh = await post("/api/auth/passkey/register/options", {
        handle,
        displayName: handle,
      });
      if (!fresh.ok || !fresh.options || !fresh.artistId) {
        throw new Error(fresh.message ?? login.message ?? "No pudimos preparar el acceso.");
      }
      const attestation = await startRegistration({ optionsJSON: fresh.options as never });
      const created = await post("/api/auth/passkey/register/verify", {
        artistId: fresh.artistId,
        response: attestation,
      });
      if (!created.ok) throw new Error(created.message ?? "No pudimos guardar la Passkey.");
      router.push("/studio");
      router.refresh();
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : "No pudimos usar la Passkey.";
      if (/not allowed|abort|cancel/i.test(message)) {
        setError("Cancelaste el acceso en el dispositivo.");
      } else {
        setError(message);
      }
    } finally {
      setBusy(false);
    }
  }

  async function demo() {
    setError(null);
    setBusy(true);
    const result = await post("/api/auth/demo", {
      handle: handle || "tucara",
      displayName: handle || "Tucara",
    });
    setBusy(false);
    if (!result.ok) {
      setError(result.message ?? "No pudimos abrir la sesión demo.");
      return;
    }
    router.push("/studio");
    router.refresh();
  }

  return (
    <div className="hk-page">
      <header className="hk-topbar">
        <MarkWord />
        <Link href={`/w/${DEMO_WORK_ID}`} className="hk-crumb">
          ¿Jurado, cliente o galería? Verifica una obra →
        </Link>
      </header>
      <main className="hk-login">
        <section className="hk-login-card">
          <img className="mark" src="/assets/hisseki-seal-hanko.svg" alt="Sello 筆跡" />
          <p className="eyebrow">Acceso artista</p>
          <h1>«Protege el proceso de tu obra.»</h1>
          <p className="sub">«Sin wallets, sin seed phrases y sin comisiones.»</p>
          <label className="hk-field">
            <span>Nombre de artista (opcional · solo al registrarte)</span>
            <input
              className="hk-input"
              value={name}
              placeholder="@tu_handle"
              autoComplete="username"
              onChange={(event) => setName(event.target.value)}
            />
          </label>
          <button className="btn btn-ink" type="button" disabled={busy} onClick={withPasskey} style={{ width: "100%" }}>
            <IconKey /> {busy ? "Esperando al dispositivo…" : "Continuar con Passkey"}
          </button>
          <p className="hk-login-note">
            Tu Passkey vive en tu dispositivo (Face ID, huella o llave de seguridad). Hisseki nunca ve tu clave y cubre los fees de red en Stellar.
          </p>
          {error && <p className="hk-error">{error}</p>}
          <div className="hk-assurances">
            <span><IconCheck size={12} /> Sin seed phrases</span>
            <span><IconKey size={12} /> Passkey nativa</span>
            <span><IconCheck size={12} /> 0 comisiones</span>
          </div>
          <button className="btn btn-quiet" type="button" disabled={busy} onClick={demo}>
            Probar sin autenticador (sesión demo)
          </button>
        </section>
      </main>
      <p className="hk-login-foot">Proof of Human Process on Stellar · Build Your Bridge 2026</p>
    </div>
  );
}
