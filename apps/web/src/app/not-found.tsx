import Link from "next/link";
import { MarkWord } from "@/components/brand";

export default function NotFound() {
  return (
    <div className="hk-page">
      <header className="hk-topbar">
        <MarkWord />
      </header>
      <main className="hk-home">
        <p className="hk-kicker">404</p>
        <h1 className="hk-title">No encontramos esta obra.</h1>
        <p className="hk-lede">Puede que aún no tenga hitos públicos, o que el enlace esté incompleto.</p>
        <Link className="btn btn-ink" href="/">Volver al inicio</Link>
      </main>
    </div>
  );
}
