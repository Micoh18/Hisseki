import Link from "next/link";

export function BrandLockup({ href = "/" }: { href?: string }) {
  return (
    <Link href={href} className="hk-topbar-left" aria-label="Hisseki, inicio">
      <img className="hk-lockup" src="/assets/hisseki-logo-lockup-horizontal.svg" alt="Hisseki" />
    </Link>
  );
}

export function MarkWord() {
  return (
    <span className="hk-topbar-left">
      <img className="hk-lockup-mark" src="/assets/hisseki-logo-mark.svg" alt="" />
      <span className="hk-word">
        <strong>Hisseki</strong>
        <span>Proof of human process</span>
      </span>
    </span>
  );
}
