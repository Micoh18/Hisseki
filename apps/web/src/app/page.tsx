import { Lockup, Seal } from "@/components/ui/brand";
import { VerifyForm } from "@/components/verify-form";

export default function Home() {
  return (
    <div className="flex min-h-full flex-col bg-archive">
      <header className="border-b border-hairline px-6 py-4 lg:px-12">
        <Lockup />
      </header>
      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col justify-center gap-10 px-6 py-20">
        <div className="flex flex-col gap-5">
          <Seal size={72} />
          <p className="text-overline text-muted">Proof of human process on Stellar</p>
          <h1 className="text-display-xl text-ink">An AI image takes five seconds. Your work took days.</h1>
          <p className="max-w-xl text-body-m text-secondary">
            Hisseki anchors each stage of an artwork to Stellar with a code that did not exist before you drew it.
            Anyone can check the process from a link or QR code, without an account or a wallet.
          </p>
        </div>
        <VerifyForm />
      </main>
    </div>
  );
}
