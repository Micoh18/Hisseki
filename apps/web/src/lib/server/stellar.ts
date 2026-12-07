import "server-only";

/**
 * The single import point for stellar-sdk 17 in the off-chain backend.
 *
 * `@hisseki/sdk` depends on @stellar/stellar-sdk 17.4.0 (class-based XDR API).
 * apps/web pins a different major for passkey-kit, so the backend takes the
 * SDK's own copy through `@hisseki/sdk/stellar` and never the hoisted one.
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
} from "@hisseki/sdk/stellar";
