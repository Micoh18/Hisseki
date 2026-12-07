import type { PasskeyKit } from "passkey-kit";
import { walletConfig } from "./config";
import { assertPasskeySupport } from "./errors";

/*
 * passkey-kit 0.20.1 runs on @stellar/stellar-sdk 16 (its XDR API differs from
 * 17, which @hisseki/sdk uses). apps/web pins 16.4.1 so the kit and its
 * generated bindings share one instance. Values cross between the two only
 * as base64 XDR, which is identical on the wire.
 *
 * Everything here is loaded lazily and only in the browser.
 */

let kitPromise: Promise<PasskeyKit> | null = null;

export function getKit(): Promise<PasskeyKit> {
  assertPasskeySupport();
  kitPromise ??= (async () => {
    const [{ PasskeyKit }, { IndexedDBStorage }] = await Promise.all([
      import("passkey-kit"),
      import("passkey-kit/storage"),
    ]);
    const config = walletConfig();
    return new PasskeyKit({
      rpcUrl: config.rpcUrl,
      networkPassphrase: config.networkPassphrase,
      walletWasmHash: config.walletWasmHash,
      // Public records only: credential id, wallet address, public key and the
      // verified creation transaction. No private key material exists in JS.
      storage: new IndexedDBStorage(),
    });
  })();
  kitPromise.catch(() => {
    kitPromise = null;
  });
  return kitPromise;
}

/**
 * Point the kit at a wallet we already verified (on creation or sign-in)
 * without another passkey ceremony. A wrong address cannot be abused: the
 * wallet's own `__check_auth` rejects signatures from a passkey it does not hold.
 */
export async function attachWallet(kit: PasskeyKit, address: string, credentialId: string): Promise<void> {
  if (kit.contractId === address && kit.keyId === credentialId) return;
  const { PasskeyClient } = await import("passkey-kit");
  const config = walletConfig();
  kit.wallet = new PasskeyClient({
    contractId: address,
    rpcUrl: config.rpcUrl,
    networkPassphrase: config.networkPassphrase,
  });
  kit.keyId = credentialId;
}
