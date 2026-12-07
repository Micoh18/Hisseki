import { Lockup } from "@/components/ui/brand";
import { ButtonLink } from "@/components/ui/button";

export default function WorkNotFound() {
  return (
    <div className="flex min-h-full flex-col bg-archive">
      <header className="border-b border-hairline px-6 py-4 lg:px-12">
        <Lockup />
      </header>
      <main className="mx-auto flex w-full max-w-xl flex-1 flex-col items-start justify-center gap-4 px-6 py-16">
        <p className="text-overline text-secondary">Verification</p>
        <h1 className="text-display-l text-ink">No work at this address</h1>
        <p className="text-body-m text-secondary">
          Stellar has no Hisseki record for this link, or it is not available publicly. Check that the link or QR code
          was copied in full.
        </p>
        <ButtonLink href="/" kind="outline">
          Back to Hisseki
        </ButtonLink>
      </main>
    </div>
  );
}
