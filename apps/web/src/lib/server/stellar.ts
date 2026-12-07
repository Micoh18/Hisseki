import "server-only";

/**
 * The single import point for stellar-sdk 17 in the off-chain backend.
 *
 * `@hisseki/sdk` depends on @stellar/stellar-sdk 17.4.0 (class-based XDR API).
 * The wallet layer pins a different major in apps/web for passkey-kit, so once
 * `@hisseki/sdk/stellar` (a re-export of the SDK's own copy) is available,
 * change this line to `export * from "@hisseki/sdk/stellar";` and nothing else.
 */
export {
  Account,
  Address,
  Keypair,
  Operation,
  TransactionBuilder,
  authorizeEntry,
  nativeToScVal,
  rpc,
  scValToNative,
  xdr,
} from "@stellar/stellar-sdk";
