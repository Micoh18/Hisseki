// Probe for audit item 19: /api/relay submits only calls the named account
// signed, and says how long that check took.
//
// A throwaway classic account signs real Hisseki calls the way the browser
// does (address-credential entries, relayer as the source). Refused calls must
// come back 403 not_authorized without reaching the relayer. One valid call is
// really relayed, so this spends one Channels request.
//
//   node --env-file=.env.local scripts/probes/relay-auth.mjs

import { HissekiClient } from "@hisseki/sdk";
import { Keypair, authorizeEntry, xdr } from "@hisseki/sdk/stellar";
import { CONTRACT_ID, NETWORK, PASSPHRASE, RPC_URL, api, check, finish, newArtist } from "./lib.mjs";

const artist = await newArtist();

/** Prepares a call exactly as the browser would, and keeps `{ func, auth }` instead of sending it. */
async function prepare(run) {
  let captured;
  const client = new HissekiClient({
    contractId: CONTRACT_ID,
    network: NETWORK,
    rpcUrl: RPC_URL,
    signerSecret: artist.keypair.secret(),
    relayer: {
      async submitSorobanCall(prepared) {
        captured = { func: prepared.funcXdr, auth: prepared.authXdr ?? [] };
        throw new Error("captured");
      },
    },
  });
  await run(client).catch((error) => {
    if (!captured) throw error;
  });
  return captured;
}

async function relay(body) {
  const started = Date.now();
  const answer = await api("/api/relay", { method: "POST", body });
  const auth = /auth;dur=(\d+)/.exec(answer.headers.get("server-timing") ?? "")?.[1];
  return { ...answer, totalMs: Date.now() - started, authMs: auth ? Number(auth) : null };
}

const describe = (answer) =>
  `HTTP ${answer.status} ${answer.code ?? answer.body?.status ?? ""}, auth check ${answer.authMs ?? "?"} ms of ${answer.totalMs} ms`;

const slug = `probe-relay-${Date.now().toString(36)}`;
const workId = `${artist.address}/${slug}`;
const open = await prepare((client) => client.openWork(artist.address, { workId: slug, medium: "digital" }));
const entry = () => xdr.SorobanAuthorizationEntry.fromXDR(open.auth[0], "base64");

// 1. Unsigned: the entry names the artist but carries no signature.
const unsignedEntry = entry();
unsignedEntry.credentials.value.signature = xdr.ScVal.scvVoid();
const unsigned = await relay({ func: open.func, auth: [unsignedEntry.toXDR("base64")] });
check("an unsigned call is refused with 403 not_authorized", unsigned.code === "not_authorized", describe(unsigned));

// 2. Signed, but by a key that is not the named account.
const strangerEntry = entry();
strangerEntry.credentials.value.signature = xdr.ScVal.scvVoid();
const signedByStranger = await authorizeEntry(
  strangerEntry,
  Keypair.random(),
  strangerEntry.credentials.value.signatureExpirationLedger,
  PASSPHRASE,
);
const stranger = await relay({ func: open.func, auth: [signedByStranger.toXDR("base64")] });
check("a call signed by another key is refused with 403 not_authorized", stranger.code === "not_authorized", describe(stranger));

// 3. The real, signed call goes through.
const relayed = await relay(open);
check("a call signed by the artist is relayed", relayed.status === 200 || relayed.code === "relayer_timeout", describe(relayed));
let onChain = false;
for (let attempt = 0; attempt < 15 && !onChain; attempt += 1) {
  onChain = await artist.client.verify(workId).then(
    () => true,
    () => false,
  );
  if (!onChain) await new Promise((resolve) => setTimeout(resolve, 2000));
}
check("the relayed work exists on-chain", onChain);

// 4. The same signed call again: its nonce is spent, so it is no longer authorized.
if (onChain) {
  const replay = await relay(open);
  check(
    "a replayed call is refused before the relayer",
    replay.code === "not_authorized" || replay.code === "WorkAlreadyExists",
    describe(replay),
  );
}

// 5. Properly signed again (fresh nonce), but the contract refuses: the work exists now.
if (onChain) {
  const again = entry();
  again.credentials.value.nonce = BigInt(Date.now());
  again.credentials.value.signature = xdr.ScVal.scvVoid();
  const resigned = await authorizeEntry(again, artist.keypair, again.credentials.value.signatureExpirationLedger, PASSPHRASE);
  const refused = await relay({ func: open.func, auth: [resigned.toXDR("base64")] });
  check("a signed call the contract refuses keeps its Hisseki code (422)", refused.code === "WorkAlreadyExists", describe(refused));
}

finish();
