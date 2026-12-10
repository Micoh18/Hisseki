// Probe for audit item 20: the proof of control is accepted only when the
// enforcing simulation ends with the Hisseki contract's WorkNotFound.
//
// Uses a proof-gated route that changes nothing for an unregistered work:
// with a valid proof it answers 409 work_not_registered, otherwise 401.
// The unit test (test/simulation-error.test.ts) covers the message shapes a
// live RPC cannot be made to produce on demand.
//
//   node --env-file=.env.local scripts/probes/proof.mjs

import { Keypair, authorizeEntry, nativeToScVal, xdr } from "@hisseki/sdk/stellar";
import { PASSPHRASE, api, check, finish, newArtist, proofFor } from "./lib.mjs";

const artist = await newArtist();

function attempt(proof) {
  return api("/api/evidence/upload-url", {
    method: "POST",
    body: {
      artist: artist.address,
      slug: "probe-no-such-work",
      kind: "final_export",
      mimeType: "image/png",
      byteSize: 1024,
      proof,
    },
  });
}

async function challenge() {
  const { body } = await api(`/api/proof?address=${artist.address}`);
  return { entry: xdr.SorobanAuthorizationEntry.fromXDR(body.entry, "base64"), until: body.validUntilLedger };
}

const valid = await attempt(await proofFor(artist));
check("a valid proof passes", valid.code === "work_not_registered", `HTTP ${valid.status} ${valid.code}`);

const stranger = await challenge();
const signedByStranger = await authorizeEntry(stranger.entry, Keypair.random(), stranger.until, PASSPHRASE);
const refused = await attempt(signedByStranger.toXDR("base64"));
check("a proof signed by another key is refused", refused.code === "invalid_proof", `HTTP ${refused.status} ${refused.code}`);

// The signature slot carries the text the old substring rule looked for.
const marker = await challenge();
marker.entry.credentials.address.signatureExpirationLedger = marker.until;
marker.entry.credentials.address.signature = nativeToScVal("Error(Contract, #2)", { type: "string" });
const withMarker = await attempt(marker.entry.toXDR("base64"));
check(
  "a signature that only spells the expected error is refused",
  withMarker.code === "invalid_proof",
  `HTTP ${withMarker.status} ${withMarker.code}`,
);

const unsigned = await attempt((await challenge()).entry.toXDR("base64"));
check("an unsigned proof is refused", unsigned.code === "invalid_proof", `HTTP ${unsigned.status} ${unsigned.code}`);

finish();
