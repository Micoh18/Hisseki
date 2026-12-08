import { Icon } from "@/components/ui/icon";
import { Disclosure } from "./disclosure";

const PROVES = [
  {
    title: "When",
    body: "Each milestone was recorded in a specific Stellar ledger, with that ledger's close time. Nobody can backdate it.",
  },
  {
    title: "In what order",
    body: "Milestones are numbered on-chain and cannot be reordered, removed or added later. The seal closes the record.",
  },
  {
    title: "Live challenge codes",
    body: "Each capture had to show an HK code derived from a ledger that had just closed, so a capture showing it could not have been made before that moment.",
  },
  {
    title: "Fingerprints",
    body: "The SHA-256 of every capture, the final export and the timelapse is anchored. Any change to a file, even one pixel, breaks the match.",
  },
];

const DOES_NOT = [
  "It does not prove that a human made every stroke. It makes a staged process slow to fake, not impossible.",
  "It does not detect AI or analyse the image.",
  "It does not certify style, quality or originality.",
  "It does not establish legal identity or copyright. The artist is a Stellar address, plus the profile they chose.",
];

/** "What does Hisseki verify?": scope of the proof, collapsed by default. */
export function WhatHissekiVerifies() {
  return (
    <Disclosure title="What does Hisseki verify?" aside={<span className="hidden text-label-s text-secondary sm:inline">Not an AI detector</span>}>
      <div className="grid gap-6 md:grid-cols-2">
        <div className="flex flex-col gap-3">
          <h3 className="text-overline text-verified">What it proves</h3>
          <ul className="flex flex-col gap-3">
            {PROVES.map((item) => (
              <li key={item.title} className="flex gap-2.5">
                <Icon name="check" size={16} className="mt-0.5 text-verified" />
                <p className="text-body-s text-secondary">
                  <strong className="font-semibold text-ink">{item.title}.</strong> {item.body}
                </p>
              </li>
            ))}
          </ul>
        </div>
        <div className="flex flex-col gap-3">
          <h3 className="text-overline text-secondary">What it does not</h3>
          <ul className="flex flex-col gap-3">
            {DOES_NOT.map((text) => (
              <li key={text} className="flex gap-2.5">
                <span className="mt-2 h-[1.5px] w-3 shrink-0 bg-strong" aria-hidden />
                <p className="text-body-s text-secondary">{text}</p>
              </li>
            ))}
          </ul>
          <p className="text-body-s text-secondary">
            What it adds up to: a dated, ordered trail of a human working on this piece over time, which anyone can check
            against Stellar without an account.
          </p>
        </div>
      </div>
    </Disclosure>
  );
}
