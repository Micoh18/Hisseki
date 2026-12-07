import {
  FeeBumpTransaction,
  Keypair,
  Transaction,
  TransactionBuilder,
  rpc,
} from '@stellar/stellar-sdk';
import { HissekiProtocolError, hissekiErrorFromMessage } from './errors.js';
import type { PreparedSorobanCall, RelayerAdapter, RelayerSubmitResult } from './types.js';

const DEFAULT_CHANNELS_URL = 'https://channels.openzeppelin.com/testnet';

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

function channelsBody(prepared: PreparedSorobanCall): Record<string, unknown> {
  if (prepared.funcXdr) {
    return { func: prepared.funcXdr, auth: prepared.authXdr ?? [] };
  }
  if (prepared.transactionXdr) {
    return { xdr: prepared.transactionXdr };
  }
  throw new HissekiProtocolError(
    'InvalidInput',
    'OpenZeppelin Channels needs func+auth XDR or a signed transaction XDR',
  );
}

interface ChannelsPayload {
  hash?: string;
  txHash?: string;
  status?: string;
  result?: { hash?: string; status?: string };
  /** Channels envelope: `{ success, data: { hash, status, transactionId }, error }`. */
  success?: boolean;
  data?: { hash?: string; status?: string; transactionId?: string };
  error?: string;
}

/** A contract error named in the relayer's details wins over a generic rejection. */
function rejected(detail: string): HissekiProtocolError {
  return (
    hissekiErrorFromMessage(detail) ??
    new HissekiProtocolError('InvalidInput', `OpenZeppelin relayer rejected the submission: ${detail}`)
  );
}

function readHash(payload: unknown): { hash: string; status: RelayerSubmitResult['status'] } {
  const body = payload as ChannelsPayload;
  if (body.success === false) {
    throw rejected(`${body.error ?? 'unknown error'} ${JSON.stringify(body.data ?? {})}`);
  }
  const hash = body.hash ?? body.txHash ?? body.result?.hash ?? body.data?.hash;
  if (!hash) {
    throw new HissekiProtocolError('InvalidInput', 'Relayer response did not include a transaction hash');
  }
  const statusRaw = (body.status ?? body.result?.status ?? body.data?.status ?? 'pending').toLowerCase();
  const status: RelayerSubmitResult['status'] =
    statusRaw === 'success' || statusRaw === 'confirmed' || statusRaw === 'successful'
      ? 'success'
      : statusRaw === 'error' || statusRaw === 'failed'
        ? 'error'
        : 'pending';
  return { hash, status };
}

/**
 * OpenZeppelin Stellar Channels / Relayer.
 * Testnet default: https://channels.openzeppelin.com/testnet
 * The service pays the fee. Send `func` + `auth`, or a signed inner envelope.
 */
export class OpenZeppelinRelayerAdapter implements RelayerAdapter {
  private readonly apiKey: string;
  private readonly baseUrl: string;
  private readonly fetchImpl: FetchLike;

  constructor(options: { apiKey: string; baseUrl?: string; fetchImpl?: FetchLike }) {
    if (!options.apiKey) {
      throw new HissekiProtocolError('InvalidInput', 'OpenZeppelin Channels requires an API key');
    }
    this.apiKey = options.apiKey;
    this.baseUrl = options.baseUrl ?? DEFAULT_CHANNELS_URL;
    this.fetchImpl = options.fetchImpl ?? fetch;
  }

  async submitSorobanCall(preparedTxOrAuth: PreparedSorobanCall): Promise<RelayerSubmitResult> {
    const response = await this.fetchImpl(this.baseUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(channelsBody(preparedTxOrAuth)),
    });
    const text = await response.text();
    if (!response.ok) {
      throw rejected(`HTTP ${response.status}: ${text}`);
    }
    const parsed: unknown = text ? JSON.parse(text) : {};
    const { hash, status } = readHash(parsed);
    return { hash, status, raw: parsed };
  }
}

export interface FeeBumpOptions {
  /** Sponsor secret. The sponsor pays the fee; they do not authorize the contract call. */
  sponsorSecret: string;
  networkPassphrase: string;
  rpcUrl: string;
  /** Max fee per operation in stroops. Should be at least 10× the inner fee. */
  baseFee?: string;
  /**
   * Signs the inner transaction when it has no source signature yet.
   * A keypair must be the inner source account. A callback must leave a
   * signature that verifies under that source account.
   */
  innerSigner?: Keypair | ((tx: Transaction) => void);
  /** Replace RPC submission in tests. Receives the signed fee-bump XDR. */
  sendTransaction?: (xdr: string) => Promise<RelayerSubmitResult>;
}

/** True when one envelope signature verifies under the inner source account. */
export function innerSourceHasSigned(inner: Transaction): boolean {
  if (inner.signatures.length === 0) return false;
  let source: Keypair;
  try {
    source = Keypair.fromPublicKey(inner.source);
  } catch {
    return false;
  }
  const hash = inner.hash();
  return inner.signatures.some((decorated) => {
    try {
      return source.verify(hash, decorated.signature);
    } catch {
      return false;
    }
  });
}

function ensureInnerSigned(inner: Transaction, innerSigner: FeeBumpOptions['innerSigner']): void {
  if (!innerSourceHasSigned(inner) && innerSigner) {
    if (typeof innerSigner === 'function') {
      innerSigner(inner);
    } else {
      if (innerSigner.publicKey() !== inner.source) {
        throw new HissekiProtocolError(
          'InvalidInput',
          'Fee-bump inner signer must be the transaction source account',
        );
      }
      inner.sign(innerSigner);
    }
  }
  if (!innerSourceHasSigned(inner)) {
    throw new HissekiProtocolError(
      'InvalidInput',
      'Fee-bump inner transaction must be signed by its source account',
    );
  }
}

/**
 * Self-hosted relayer. Wraps an already-signed inner transaction in a fee-bump
 * transaction signed by the sponsor keypair.
 */
export class FeeBumpRelayerAdapter implements RelayerAdapter {
  constructor(private readonly options: FeeBumpOptions) {}

  buildFeeBump(innerXdr: string): FeeBumpTransaction {
    const sponsor = Keypair.fromSecret(this.options.sponsorSecret);
    const inner = TransactionBuilder.fromXDR(innerXdr, this.options.networkPassphrase);
    if (!(inner instanceof Transaction)) {
      throw new HissekiProtocolError('InvalidInput', 'Fee-bump inner envelope must be a regular transaction');
    }
    ensureInnerSigned(inner, this.options.innerSigner);
    const feeBump = TransactionBuilder.buildFeeBumpTransaction(
      sponsor,
      this.options.baseFee ?? '1000000',
      inner,
      this.options.networkPassphrase,
    );
    feeBump.sign(sponsor);
    return feeBump;
  }

  async submitSorobanCall(preparedTxOrAuth: PreparedSorobanCall): Promise<RelayerSubmitResult> {
    if (!preparedTxOrAuth.transactionXdr) {
      throw new HissekiProtocolError(
        'InvalidInput',
        'FeeBumpRelayerAdapter requires a signed inner transaction XDR',
      );
    }
    const feeBump = this.buildFeeBump(preparedTxOrAuth.transactionXdr);
    const xdr = feeBump.toXDR();
    if (this.options.sendTransaction) {
      return this.options.sendTransaction(xdr);
    }
    const server = new rpc.Server(this.options.rpcUrl, {
      allowHttp: this.options.rpcUrl.startsWith('http://'),
    });
    const result = await server.sendTransaction(feeBump);
    return {
      hash: result.hash,
      status: result.status === 'ERROR' ? 'error' : 'pending',
      raw: result,
    };
  }
}

export interface DirectSubmissionOptions {
  signerSecret: string;
  rpcUrl: string;
  networkPassphrase: string;
  sendTransaction?: (xdr: string) => Promise<RelayerSubmitResult>;
}

/**
 * Signs the inner transaction with the caller's key and submits it to RPC.
 * The caller pays the fee. Useful for builders and CLI tests, not for the
 * zero-fee artist flow.
 */
export class DirectSubmissionAdapter implements RelayerAdapter {
  constructor(private readonly options: DirectSubmissionOptions) {}

  sign(transactionXdr: string): Transaction {
    const tx = TransactionBuilder.fromXDR(transactionXdr, this.options.networkPassphrase);
    if (!(tx instanceof Transaction)) {
      throw new HissekiProtocolError('InvalidInput', 'Direct submission expects a regular transaction');
    }
    const signer = Keypair.fromSecret(this.options.signerSecret);
    if (tx.signatures.length === 0) {
      tx.sign(signer);
    }
    return tx;
  }

  async submitSorobanCall(preparedTxOrAuth: PreparedSorobanCall): Promise<RelayerSubmitResult> {
    if (!preparedTxOrAuth.transactionXdr) {
      throw new HissekiProtocolError('InvalidInput', 'DirectSubmissionAdapter requires a transaction XDR');
    }
    const signed = this.sign(preparedTxOrAuth.transactionXdr);
    const xdr = signed.toXDR();
    if (this.options.sendTransaction) {
      return this.options.sendTransaction(xdr);
    }
    const server = new rpc.Server(this.options.rpcUrl, {
      allowHttp: this.options.rpcUrl.startsWith('http://'),
    });
    const result = await server.sendTransaction(signed);
    return {
      hash: result.hash,
      status: result.status === 'ERROR' ? 'error' : 'pending',
      raw: result,
    };
  }
}
