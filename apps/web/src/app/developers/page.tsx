import type { Metadata } from "next";
import { Container, Eyebrow } from "@/components/landing/primitives";
import { SiteFooter } from "@/components/landing/site-footer";
import { SiteNav } from "@/components/landing/site-nav";
import { CopyPill } from "@/components/ui/copy-button";
import { Icon, type IconName } from "@/components/ui/icon";
import { chainEnv } from "@/lib/env";
import { networkLabel } from "@/lib/hisseki";
import { CodeBlock } from "./code-block";

const DESCRIPTION =
  "Proof of human process for any creative app: issue challenges, anchor milestones and verify a work's timeline on Stellar, without the artist touching a wallet.";

export const metadata: Metadata = {
  title: "Protocol / SDK",
  description: DESCRIPTION,
  alternates: { canonical: "/developers" },
  openGraph: { type: "article", siteName: "Hisseki", title: "Hisseki Protocol SDK", description: DESCRIPTION, url: "/developers" },
};

const REPO_URL = "https://github.com/Micoh18/Hisseki";
const SDK_URL = `${REPO_URL}/tree/main/packages/hisseki-sdk`;

const LAYERS: { icon: IconName; tag: string; title: string; body: string; strong?: boolean }[] = [
  {
    icon: "layers",
    tag: "builder",
    title: "Hisseki app / other apps",
    body: "The Hisseki studio, drawing plugins, portfolios, contests and galleries can all run the same flow.",
  },
  {
    icon: "code",
    tag: "protocol",
    title: "Hisseki Protocol SDK",
    body: "5 primitives · passkey signers · SHA-256 hashes computed on the client · a relayer that pays the fees.",
    strong: true,
  },
  {
    icon: "shield-check",
    tag: "stellar",
    title: "Stellar",
    body: "Challenges tied to ledgers, milestones anchored in order and a public, read-only verification.",
  },
];

const PRIMITIVES = [
  {
    method: "openWork()",
    body: "Opens a work for the artist and returns its canonical id, artist/slug. The artist signs; the relayer pays.",
    code: `const { work } =
  await hisseki.openWork(artist, {
    workId: 'studio-sketch-01',
    medium: 'digital',
  })
const workId = work.workId
// 'G…/studio-sketch-01'`,
  },
  {
    method: "issueChallenge()",
    body: "Issues a one-time HK- code derived from the ledger it lands in and a fresh salt: nobody can know it earlier or backdate it.",
    code: `const { challenge } =
  await hisseki.issueChallenge(workId, {
    caller: artist,
  })
challenge.code // 'HK-7QF2'`,
  },
  {
    method: "recordMilestone()",
    body: "Anchors a milestone with the fingerprints of its captures, the ones that show the code. It consumes the challenge.",
    code: `await hisseki.recordMilestone(
  workId,
  challenge.challengeId,
  [await sha256Hex(pngBytes)],
  'underdrawing',
  { artist },
)`,
  },
  {
    method: "sealWork()",
    body: "Seals the work with one last challenge, the final export's hash and, optionally, the timelapse's hash.",
    code: `const { challenge: closing } =
  await hisseki.issueChallenge(workId, {
    caller: artist,
  })
await hisseki.sealWork(
  workId,
  closing.challengeId,
  await sha256Hex(finalPng),
  await sha256Hex(timelapseMp4),
  { artist },
)`,
  },
  {
    method: "verify()",
    body: "Returns the verifiable timeline. Public and read-only: no wallet, no key, no fee.",
    code: `const timeline =
  await hisseki.verify(workId)
timeline.status // 'sealed'
timeline.summary`,
  },
];

const OFFLINE = `import { HissekiClient, InMemoryMockTransport, sha256Hex } from '@hisseki/sdk'

// Same rules as the contract (codes, salts, TTL, one live challenge per work), no network.
const hisseki = new HissekiClient({ transport: new InMemoryMockTransport({ network: 'testnet' }) })
const artist = 'G…ARTIST'
const bytes = (s: string) => new TextEncoder().encode(s)

const { work } = await hisseki.openWork(artist, { workId: 'studio-sketch-01', medium: 'digital' })
const { challenge } = await hisseki.issueChallenge(work.workId, { caller: artist })
await hisseki.recordMilestone(work.workId, challenge.challengeId,
  [await sha256Hex(bytes('sketch'))], 'underdrawing', { artist })

const closing = await hisseki.issueChallenge(work.workId, { caller: artist })
await hisseki.sealWork(work.workId, closing.challenge.challengeId,
  await sha256Hex(bytes('final')), await sha256Hex(bytes('timelapse')), { artist })

console.log((await hisseki.verify(work.workId)).summary)`;

const INSTALL = `git clone ${REPO_URL}.git
cd Hisseki
npm ci
npm run build:sdk   # builds packages/hisseki-sdk/dist
npm test            # SDK test suite`;

const GASLESS = `import { HissekiClient, OpenZeppelinRelayerAdapter } from '@hisseki/sdk'

const hisseki = new HissekiClient({
  contractId, network: 'testnet',
  // A passkey smart wallet (or any external signer) signs the auth entries…
  authSigner: async (entries, { validUntilLedger }) =>
    Promise.all(entries.map((e) => wallet.signIfMine(e, validUntilLedger))),
  // …and OpenZeppelin Channels pays the network fee. Keep this key on a server.
  relayer: new OpenZeppelinRelayerAdapter({
    apiKey: process.env.CHANNELS_API_KEY!,
    baseUrl: 'https://channels.openzeppelin.com/testnet',
  }),
})`;

function explorerContractUrl(network: string, contractId: string): string | null {
  if (network === "testnet") return `https://stellar.expert/explorer/testnet/contract/${contractId}`;
  if (network === "mainnet") return `https://stellar.expert/explorer/public/contract/${contractId}`;
  return null;
}

export default function DevelopersPage() {
  const chain = chainEnv();
  const network = networkLabel(chain.network);
  const explorer = explorerContractUrl(chain.network, chain.contractId);

  const verifySnippet = `import { HissekiClient } from '@hisseki/sdk'

// No wallet, no secret, no fee: a read-only simulation on Stellar RPC.
const reader = new HissekiClient({
  contractId: '${chain.contractId}',
  network: '${chain.network}',
})

const timeline = await reader.verify('G…ARTIST/studio-sketch-01')
timeline.status                    // 'in_process' | 'sealed'
timeline.milestones[0].evidenceHashes
timeline.seal?.challengeCode       // the closing HK- code
timeline.explorer.contractUrl`;

  return (
    <div className="flex min-h-full flex-col bg-archive">
      <SiteNav />
      <main className="flex-1">
        <section aria-labelledby="dev-title" className="py-10 lg:py-14">
          <Container className="flex flex-col gap-7">
            <header className="flex flex-col gap-3">
              <Eyebrow>Open / Builder Tools</Eyebrow>
              <h1 id="dev-title" className="font-serif text-[40px] leading-[46px] tracking-[-0.01em] text-ink lg:text-display-l">
                Hisseki Protocol SDK
              </h1>
              <p className="max-w-[860px] text-body-l text-secondary">
                Proof of human process for any creative app: issue challenges, anchor milestones and verify a work&apos;s
                timeline on Stellar, without the artist touching a wallet.
              </p>
            </header>

            <ol aria-label="Protocol stack" className="flex flex-col items-stretch gap-3 lg:flex-row lg:gap-4">
              {LAYERS.map((layer, i) => (
                <li key={layer.title} className="contents">
                  {i > 0 && (
                    <span className="flex items-center justify-center text-secondary lg:self-stretch" aria-hidden>
                      <Icon name="arrow-right" size={24} className="rotate-90 lg:rotate-0" />
                    </span>
                  )}
                  <div
                    className={`flex flex-1 flex-col gap-2.5 rounded-lg bg-canvas px-6 py-[22px] ${
                      layer.strong ? "border-[1.5px] border-ink" : "border border-hairline"
                    }`}
                  >
                    <div className="flex items-center justify-between text-ink">
                      <Icon name={layer.icon} size={22} />
                      <span className="text-mono-xs text-muted uppercase">{layer.tag}</span>
                    </div>
                    <h2 className="text-heading-m text-ink">{layer.title}</h2>
                    <p className="text-body-s text-secondary">{layer.body}</p>
                  </div>
                </li>
              ))}
            </ol>
          </Container>
        </section>

        <section aria-labelledby="primitives-title" className="pb-10 lg:pb-14">
          <Container className="flex flex-col gap-3.5">
            <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
              <h2 id="primitives-title" className="text-overline text-muted">
                The SDK&apos;s 5 primitives
              </h2>
              <p className="text-mono-s text-muted">TypeScript · @hisseki/sdk</p>
            </div>
            <ol className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {PRIMITIVES.map((p, i) => (
                <li key={p.method} className="flex min-w-0 flex-col gap-3 rounded-lg border border-hairline bg-canvas p-6">
                  <h3 className="flex items-baseline gap-2">
                    <span className="text-mono-xs text-muted">{String(i + 1).padStart(2, "0")}</span>
                    <span className="font-mono text-[16px] leading-[22px] font-bold text-ink">{p.method}</span>
                  </h3>
                  <p className="text-body-s text-secondary">{p.body}</p>
                  <div className="mt-auto">
                    <CodeBlock code={p.code} label={`${p.method} example`} />
                  </div>
                </li>
              ))}
              <li className="flex flex-col gap-3 rounded-lg border border-hairline bg-subtle p-6">
                <h3 className="flex items-baseline gap-2">
                  <span className="text-mono-xs text-muted">+</span>
                  <span className="font-mono text-[16px] leading-[22px] font-bold text-ink">Helpers</span>
                </h3>
                <ul className="flex flex-col gap-2 text-body-s text-secondary">
                  <li>
                    <code className="text-mono-s text-ink">sha256Hex(bytes)</code> — the fingerprint every file is anchored
                    with.
                  </li>
                  <li>
                    <code className="text-mono-s text-ink">deriveChallengeCode(…)</code> — recompute any HK- code from its
                    published salt and ledger.
                  </li>
                  <li>
                    <code className="text-mono-s text-ink">InMemoryMockTransport</code> — the contract&apos;s rules,
                    offline, for tests.
                  </li>
                </ul>
              </li>
            </ol>
          </Container>
        </section>

        <section aria-labelledby="verify-title" className="border-t border-hairline bg-canvas py-10 lg:py-14">
          <Container className="grid gap-8 lg:grid-cols-2">
            <div className="flex min-w-0 flex-col gap-3.5">
              <Eyebrow>Walletless verify</Eyebrow>
              <h2 id="verify-title" className="font-serif text-[32px] leading-[38px] text-ink">
                Check any work from your own code.
              </h2>
              <p className="text-body-m text-secondary">
                <code className="text-mono-s text-ink">verify</code> reads the contract with a simulated call. Anyone can
                run it: a gallery, a contest jury, a client. It returns every milestone, its ledger and time, the
                fingerprints of its files and the seal.
              </p>
              <CodeBlock code={verifySnippet} label="walletless verify example" />
            </div>
            <div className="flex min-w-0 flex-col gap-3.5">
              <Eyebrow>Try it offline</Eyebrow>
              <h2 className="font-serif text-[32px] leading-[38px] text-ink">The whole flow, no network.</h2>
              <p className="text-body-m text-secondary">
                The mock transport enforces the same rules as the contract, so you can build and test an integration
                before touching testnet.
              </p>
              <CodeBlock code={OFFLINE} label="offline example" />
            </div>
          </Container>
        </section>

        <section aria-labelledby="use-title" className="py-10 lg:py-14">
          <Container className="grid gap-8 lg:grid-cols-2">
            <div className="flex min-w-0 flex-col gap-3.5">
              <Eyebrow>Get the SDK</Eyebrow>
              <h2 id="use-title" className="font-serif text-[32px] leading-[38px] text-ink">
                Build it from the repository.
              </h2>
              <p className="text-body-m text-secondary">
                The SDK is not published to npm yet. It lives in{" "}
                <a href={SDK_URL} className="text-ink underline underline-offset-2 hover:no-underline">
                  packages/hisseki-sdk
                </a>{" "}
                and builds with the rest of the monorepo (Node 20 or later).
              </p>
              <CodeBlock code={INSTALL} label="install commands" />
            </div>
            <div className="flex min-w-0 flex-col gap-3.5">
              <Eyebrow>Gasless writes</Eyebrow>
              <h2 className="font-serif text-[32px] leading-[38px] text-ink">The artist signs. Someone else pays.</h2>
              <p className="text-body-m text-secondary">
                Writes take an <code className="text-mono-s text-ink">authSigner</code>, such as a passkey smart wallet,
                and a relayer. Hisseki uses OpenZeppelin Channels; <code className="text-mono-s text-ink">FeeBumpRelayerAdapter</code>{" "}
                lets you sponsor fees with your own account.
              </p>
              <CodeBlock code={GASLESS} label="gasless client example" />
            </div>
          </Container>
        </section>

        <section aria-labelledby="contract-title" className="border-t border-hairline bg-canvas py-10 lg:py-14">
          <Container className="flex flex-col gap-5">
            <h2 id="contract-title" className="text-overline text-muted">
              Contract · {network}
            </h2>
            <dl className="grid gap-x-8 gap-y-4 sm:grid-cols-[max-content_1fr]">
              <dt className="text-label-s text-secondary">Contract id</dt>
              <dd className="min-w-0">
                <CopyPill value={chain.contractId} display={<span className="break-all">{chain.contractId}</span>} label="contract id" />
              </dd>
              <dt className="text-label-s text-secondary">Explorer</dt>
              <dd>
                {explorer ? (
                  <a href={explorer} className="inline-flex items-center gap-1.5 text-body-s text-ink underline underline-offset-2 hover:no-underline">
                    Stellar Expert
                    <Icon name="external-link" size={14} />
                  </a>
                ) : (
                  <span className="text-body-s text-secondary">No public explorer for this network.</span>
                )}
              </dd>
              <dt className="text-label-s text-secondary">Source</dt>
              <dd>
                <a href={REPO_URL} className="inline-flex items-center gap-1.5 text-body-s text-ink underline underline-offset-2 hover:no-underline">
                  github.com/Micoh18/Hisseki
                  <Icon name="external-link" size={14} />
                </a>
              </dd>
            </dl>
          </Container>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}
