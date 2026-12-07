/** Wire shape of `POST /api/relay`. Documented in ./README.md. */

export interface RelayRequest {
  /** Base64 `xdr.HostFunction`: a Hisseki contract call or a passkey-wallet deployment. */
  func: string;
  /** Base64 `xdr.SorobanAuthorizationEntry` list, already signed. */
  auth: string[];
}

export interface RelaySuccess {
  /** Transaction hash on the configured network. */
  hash: string;
  /** `success` once Channels confirmed inclusion; `pending` if it returned before that. */
  status: "success" | "pending";
}

export type RelayErrorCode =
  | "invalid_request"
  | "not_allowed"
  | "rate_limited"
  | "relayer_unconfigured"
  | "relayer_failed"
  /** A `HissekiErrorCode` such as `WorkNotFound` when the contract rejected the call. */
  | (string & {});

export interface RelayFailure {
  error: { code: RelayErrorCode; message: string };
}
