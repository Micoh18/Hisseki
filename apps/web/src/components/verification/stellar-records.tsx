"use client";

import { deriveChallengeCode, hexToBytes } from "@hisseki/sdk";
import { useState } from "react";
import { CopyPill } from "@/components/ui/copy-button";
import { Icon } from "@/components/ui/icon";
import { formatUtc, shortHash } from "@/lib/format";

/** One on-chain record (milestone or seal), as plain data for the browser. */
export interface StellarRecord {
  step: string;
  challengeCode: string;
  challengeId: string;
  salt: string;
  issuedLedger: number;
  issuedAt: number;
  recordedLedger: number;
  recordedAt: number;
  issuedLedgerUrl: string | null;
  recordedLedgerUrl: string | null;
  hashes: { label: string; sha256: string }[];
}

type Check = { state: "idle" } | { state: "running" } | { state: "done"; codes: (string | null)[] };

/**
 * Per-milestone audit table plus a browser-side recomputation of every
 * challenge code with `deriveChallengeCode` from @hisseki/sdk: the same
 * preimage the Soroban contract hashes (work id, issue ledger and its close
 * time, nonce, salt, contract id). Nothing is sent anywhere.
 */
export function StellarRecords({
  workId,
  contractId,
  records,
}: {
  workId: string;
  contractId: string;
  records: StellarRecord[];
}) {
  const [check, setCheck] = useState<Check>({ state: "idle" });

  const recompute = async () => {
    setCheck({ state: "running" });
    const codes = await Promise.all(
      records.map(async (record) => {
        try {
          return await deriveChallengeCode({
            workId,
            ledgerSequence: record.issuedLedger,
            ledgerTimestamp: record.issuedAt,
            nonce: BigInt(record.challengeId),
            salt: hexToBytes(record.salt),
            contractAddress: contractId,
          });
        } catch {
          return null;
        }
      }),
    );
    setCheck({ state: "done", codes });
  };

  const result = (i: number) => (check.state === "done" ? check.codes[i] : undefined);
  const matches = check.state === "done" ? check.codes.filter((code, i) => code === records[i]!.challengeCode).length : 0;

  return (
    <div className="flex flex-col gap-4">
      {/* Desktop: one row per record. */}
      <div className="hidden overflow-x-auto rounded-sm border border-hairline lg:block" tabIndex={0} role="region" aria-label="On-chain records">
        <table className="w-full min-w-[880px] border-collapse text-left">
          <thead className="bg-subtle">
            <tr className="text-overline text-secondary">
              <th scope="col" className="px-3 py-2 font-semibold">Step</th>
              <th scope="col" className="px-3 py-2 font-semibold">Code</th>
              <th scope="col" className="px-3 py-2 font-semibold">Nonce · salt</th>
              <th scope="col" className="px-3 py-2 font-semibold">Issued ledger</th>
              <th scope="col" className="px-3 py-2 font-semibold">Recorded ledger</th>
              <th scope="col" className="px-3 py-2 font-semibold">Recorded (UTC)</th>
              <th scope="col" className="px-3 py-2 font-semibold">SHA-256</th>
            </tr>
          </thead>
          <tbody>
            {records.map((record, i) => (
              <tr key={record.step} className="border-t border-hairline align-top">
                <th scope="row" className="px-3 py-2.5 text-label-m whitespace-nowrap text-ink">{record.step}</th>
                <td className="px-3 py-2.5">
                  <div className="flex flex-col items-start gap-1">
                    <span className="text-mono-m text-ink">{record.challengeCode}</span>
                    <RecomputeResult expected={record.challengeCode} actual={result(i)} />
                  </div>
                </td>
                <td className="px-3 py-2.5">
                  <div className="flex flex-col items-start gap-1">
                    <span className="text-mono-s text-secondary">#{record.challengeId}</span>
                    <CopyPill value={record.salt} display={shortHash(record.salt, 8, 4)} label={`${record.step} salt`} />
                  </div>
                </td>
                <td className="px-3 py-2.5">
                  <LedgerLink ledger={record.issuedLedger} url={record.issuedLedgerUrl} />
                  <p className="text-mono-s text-secondary">{formatUtc(record.issuedAt)}</p>
                </td>
                <td className="px-3 py-2.5">
                  <LedgerLink ledger={record.recordedLedger} url={record.recordedLedgerUrl} />
                </td>
                <td className="px-3 py-2.5 text-mono-s whitespace-nowrap text-secondary">{formatUtc(record.recordedAt)}</td>
                <td className="px-3 py-2.5">
                  <ul className="flex flex-col gap-1">
                    {record.hashes.map((hash) => (
                      <li key={hash.label} className="flex flex-col items-start gap-0.5">
                        <span className="text-label-s text-secondary">{hash.label}</span>
                        <CopyPill value={hash.sha256} display={shortHash(hash.sha256, 8, 6)} label={`${record.step} ${hash.label} hash`} />
                      </li>
                    ))}
                  </ul>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Mobile: one card per record. */}
      <ul className="flex flex-col gap-3 lg:hidden">
        {records.map((record, i) => (
          <li key={record.step} className="rounded-md border border-hairline bg-canvas p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-heading-s text-ink">{record.step}</p>
              <span className="text-mono-m text-ink">{record.challengeCode}</span>
            </div>
            <div className="mt-1">
              <RecomputeResult expected={record.challengeCode} actual={result(i)} />
            </div>
            <dl className="mt-3 grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-2">
              <dt className="text-label-s text-secondary">Nonce</dt>
              <dd className="text-mono-s text-secondary">#{record.challengeId}</dd>
              <dt className="text-label-s text-secondary">Salt</dt>
              <dd>
                <CopyPill value={record.salt} display={shortHash(record.salt, 8, 4)} label={`${record.step} salt`} />
              </dd>
              <dt className="text-label-s text-secondary">Issued</dt>
              <dd className="flex flex-col">
                <LedgerLink ledger={record.issuedLedger} url={record.issuedLedgerUrl} />
                <span className="text-mono-s text-secondary">{formatUtc(record.issuedAt)}</span>
              </dd>
              <dt className="text-label-s text-secondary">Recorded</dt>
              <dd className="flex flex-col">
                <LedgerLink ledger={record.recordedLedger} url={record.recordedLedgerUrl} />
                <span className="text-mono-s text-secondary">{formatUtc(record.recordedAt)}</span>
              </dd>
              {record.hashes.map((hash) => (
                <div key={hash.label} className="contents">
                  <dt className="text-label-s text-secondary">{hash.label}</dt>
                  <dd>
                    <CopyPill value={hash.sha256} display={shortHash(hash.sha256, 8, 6)} label={`${record.step} ${hash.label} hash`} />
                  </dd>
                </div>
              ))}
            </dl>
          </li>
        ))}
      </ul>

      <div className="flex flex-col gap-3 rounded-md border border-hairline bg-subtle p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 flex-col gap-1">
          <p className="text-label-m text-ink">Recompute every code in this browser</p>
          <p className="text-body-s text-secondary">
            Each HK code is SHA-256 of the work id, the ledger it was issued in and that ledger&apos;s close time, the
            nonce, the salt and the contract id. Nobody could know it before that ledger closed.
          </p>
        </div>
        <div className="flex shrink-0 flex-col items-start gap-1.5 sm:items-end">
          <button
            type="button"
            onClick={recompute}
            disabled={check.state === "running" || records.length === 0}
            className="inline-flex items-center justify-center gap-2 rounded-sm border border-strong bg-canvas px-4 py-2 text-label-m text-ink transition-colors hover:bg-hairline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Icon name="code" size={18} />
            {check.state === "running" ? "Recomputing…" : check.state === "done" ? "Recompute again" : "Recompute codes"}
          </button>
          <p aria-live="polite" className="text-label-s">
            {check.state === "done" &&
              (matches === records.length ? (
                <span className="text-verified">
                  {matches} of {records.length} codes match the chain
                </span>
              ) : (
                <span className="text-vermilion">
                  {matches} of {records.length} codes match the chain
                </span>
              ))}
          </p>
        </div>
      </div>
    </div>
  );
}

function RecomputeResult({ expected, actual }: { expected: string; actual: string | null | undefined }) {
  if (actual === undefined) return null;
  if (actual === expected) {
    return (
      <span className="inline-flex items-center gap-1 text-label-s text-verified">
        <Icon name="check" size={12} />
        Recomputed {actual}
      </span>
    );
  }
  return <span className="text-label-s text-vermilion">{actual ? `Recomputed ${actual}: mismatch` : "Could not recompute"}</span>;
}

function LedgerLink({ ledger, url }: { ledger: number; url: string | null }) {
  const text = `#${ledger}`;
  if (!url) return <span className="text-mono-s text-secondary">{text}</span>;
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex w-fit items-center gap-1 text-mono-s text-secondary underline-offset-2 hover:text-ink hover:underline"
    >
      {text}
      <Icon name="external-link" size={12} label={`ledger ${ledger} on Stellar Expert, opens in a new tab`} />
    </a>
  );
}
