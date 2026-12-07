import type { AuthSigner } from "@hisseki/sdk";
import { Address, xdr as xdr17 } from "@hisseki/sdk/stellar";
import { toWalletError } from "./errors";
import { attachWallet, getKit } from "./kit";
import type { WalletSession } from "./session";

/** Address an auth entry asks to authorize, or null for source-account credentials. */
function entryAddress(entry: xdr17.SorobanAuthorizationEntry): string | null {
  const credentials = entry.credentials;
  switch (credentials.type) {
    case "sorobanCredentialsAddress":
      return Address.fromScAddress(credentials.address.address).toString();
    case "sorobanCredentialsAddressV2":
      return Address.fromScAddress(credentials.addressV2.address).toString();
    case "sorobanCredentialsAddressWithDelegates":
      return Address.fromScAddress(credentials.addressWithDelegates.addressCredentials.address).toString();
    default:
      return null;
  }
}

/**
 * Sign one base64 auth entry with the session passkey. One native prompt.
 * Returns the signed entry as base64 (passkey-kit upgrades V1 address
 * credentials to address-bound V2 before signing).
 */
export async function signEntryXdr(
  session: WalletSession,
  entryXdr: string,
  validUntilLedger: number,
): Promise<string> {
  try {
    const kit = await getKit();
    await attachWallet(kit, session.address, session.credentialId);
    const [{ PasskeySigner }, { xdr: xdr16 }] = await Promise.all([
      import("passkey-kit"),
      import("@stellar/stellar-sdk"),
    ]);
    const entry = xdr16.SorobanAuthorizationEntry.fromXDR(entryXdr, "base64");
    const signed = await kit.signAuthEntry(entry, new PasskeySigner(session.credentialId), {
      expiration: validUntilLedger,
    });
    return signed.toXDR("base64");
  } catch (error) {
    throw toWalletError(error);
  }
}

/** `AuthSigner` for `HissekiClient`: signs the session wallet's entries, leaves others untouched. */
export function passkeyAuthSigner(session: WalletSession): AuthSigner {
  return async (entries, ctx) => {
    const out: xdr17.SorobanAuthorizationEntry[] = [];
    for (const entry of entries) {
      if (entryAddress(entry) !== session.address) {
        out.push(entry);
        continue;
      }
      const signed = await signEntryXdr(session, entry.toXDR("base64"), ctx.validUntilLedger);
      out.push(xdr17.SorobanAuthorizationEntry.fromXDR(signed, "base64"));
    }
    return out;
  };
}
