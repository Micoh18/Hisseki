"use client";

import { useEffect, useState } from "react";
import { QrDownloads } from "@/components/verification/qr-tools";
import { Button, ButtonLink, buttonClass } from "@/components/ui/button";
import { CopyLinkButton } from "@/components/ui/copy-button";
import { Icon } from "@/components/ui/icon";
import { siteUrl } from "@/lib/env";
import { StudioLoading, StudioPage, useStudioSession } from "../../../_components/shell";
import { useWork } from "../../../_components/use-work";
import { PendingUploads, WorkHeader, WorkMessage, pendingUploads, workTitle } from "../../../_components/work-parts";

export function ShareView({ slug }: { slug: string }) {
  const session = useStudioSession();
  const { state, reload } = useWork(session, slug);
  const [svg, setSvg] = useState<string | null>(null);
  // The public origin, not the one this tab is on (a preview or localhost link must not be shared).
  const url = `${siteUrl()}/w/${session.address}/${encodeURIComponent(slug)}`;

  useEffect(() => {
    let cancelled = false;
    void import("qrcode").then(({ default: QRCode }) =>
      QRCode.toString(url, {
        type: "svg",
        margin: 2,
        errorCorrectionLevel: "M",
        color: { dark: "#141413", light: "#ffffff" },
      }).then((markup) => {
        if (!cancelled) setSvg(markup);
      }),
    );
    return () => {
      cancelled = true;
    };
  }, [url]);

  if (state.kind === "loading") return <StudioLoading label="Opening your work…" />;
  if (state.kind === "error") {
    return (
      <WorkMessage title="We could not open this work" action={<Button kind="outline" onClick={() => void reload()}>Try again</Button>}>
        {state.message}
      </WorkMessage>
    );
  }
  if (state.kind === "missing") {
    return (
      <WorkMessage title="This work is not in your studio" action={<ButtonLink href="/studio" kind="outline">Back to my works</ButtonLink>}>
        The link may be wrong, or the work belongs to another artist.
      </WorkMessage>
    );
  }

  const { timeline, files, local } = state;
  const title = workTitle(files, slug);
  const sealed = timeline.status === "sealed";
  const pending = pendingUploads(timeline, files, local);

  return (
    <StudioPage>
      <WorkHeader slug={slug} title={title} timeline={timeline} crumb="Share" />
      <PendingUploads session={session} slug={slug} items={pending} onDone={() => void reload()} />

      <div className="grid gap-6 md:grid-cols-[minmax(0,1fr)_320px]">
        <section className="flex flex-col gap-5 rounded-lg border border-hairline bg-canvas p-6 md:p-8">
          <div className="flex flex-col gap-2">
            <h2 className="text-display-s text-ink">{sealed ? "Your work is sealed" : "Share the process so far"}</h2>
            <p className="text-body-m text-secondary">
              {sealed
                ? "Anyone with this link can check every milestone, the closing code and the files, with no account."
                : "The work is not sealed yet. The page shows the milestones saved so far."}
            </p>
          </div>
          <div className="flex flex-col gap-2">
            <span className="text-label-s text-secondary">Public link</span>
            <p className="break-all rounded-sm bg-subtle px-3 py-2 font-mono text-[13px] text-ink">{url}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <CopyLinkButton value={url}>Copy link</CopyLinkButton>
            {/* A plain link: the client router cache could show the page as it was minutes ago. */}
            <a href={url} target="_blank" rel="noopener" className={buttonClass("ink", "m")}>
              <Icon name="external-link" size={18} />
              Open public page
            </a>
          </div>
        </section>

        <section className="flex flex-col items-center gap-3 rounded-lg border border-hairline bg-canvas p-6">
          <h2 className="self-start text-heading-s text-ink">QR code</h2>
          {svg ? (
            <div
              className="aspect-square w-full max-w-[240px] [&>svg]:size-full"
              role="img"
              aria-label={`QR code for ${url}`}
              // Markup generated locally by the qrcode library from our own URL.
              dangerouslySetInnerHTML={{ __html: svg }}
            />
          ) : (
            <div className="aspect-square w-full max-w-[240px] animate-pulse rounded-md bg-subtle" aria-hidden />
          )}
          {svg && <QrDownloads url={url} svg={svg} slug={slug} />}
          <p className="text-center text-body-s text-secondary">Print it next to the piece or add it to your portfolio.</p>
        </section>
      </div>
    </StudioPage>
  );
}
