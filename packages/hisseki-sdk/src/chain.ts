import {
  Account,
  Address,
  Contract,
  Keypair,
  Operation,
  TransactionBuilder,
  authorizeEntry,
  nativeToScVal,
  rpc,
  scValToNative,
  type Transaction,
  type xdr,
} from '@stellar/stellar-sdk';
import {
  decodeChallenge,
  decodeConfig,
  decodeMilestone,
  decodeSeal,
  decodeVerificationBundle,
  decodeWork,
} from './decode.js';
import { HissekiProtocolError, hissekiErrorFromMessage } from './errors.js';
import { assembleTimeline } from './timeline.js';
import type {
  AuthSigner,
  HissekiNetwork,
  IssueChallengeResult,
  OpenWorkResult,
  PreparedSorobanCall,
  ProtocolConfig,
  ProtocolTransport,
  RecordMilestoneResult,
  RelayerAdapter,
  RelayerSubmitResult,
  SealRecord,
  SealWorkResult,
  VerificationTimeline,
  WorkRecord,
} from './types.js';

export interface HissekiRpc {
  getAccount(address: string): Promise<{ accountId(): string; sequenceNumber(): string }>;
  simulateTransaction(
    tx: Transaction,
    addlResources?: undefined,
    authMode?: rpc.Api.SimulationAuthMode,
  ): Promise<rpc.Api.SimulateTransactionResponse>;
  getTransaction?(hash: string): Promise<rpc.Api.GetTransactionResponse>;
  sendTransaction?(tx: Transaction): Promise<{ hash: string; status: string }>;
}

export function networkDefaults(network: HissekiNetwork): { rpcUrl: string; passphrase: string } {
  switch (network) {
    case 'mainnet':
      return {
        rpcUrl: 'https://mainnet.sorobanrpc.com',
        passphrase: 'Public Global Stellar Network ; September 2015',
      };
    case 'futurenet':
      return {
        rpcUrl: 'https://rpc-futurenet.stellar.org',
        passphrase: 'Test SDF Future Network ; October 2022',
      };
    case 'local':
      return {
        rpcUrl: 'http://localhost:8000/soroban/rpc',
        passphrase: 'Standalone Network ; February 2017',
      };
    case 'testnet':
      return {
        rpcUrl: 'https://soroban-testnet.stellar.org',
        passphrase: 'Test SDF Network ; September 2015',
      };
    default: {
      const exhaustive: never = network;
      return exhaustive;
    }
  }
}

/**
 * Simulation source used when no `sourceAccount` is configured. Simulation
 * only needs a syntactically valid account; this one is never asked to sign.
 * Fixed rather than random so server renders stay deterministic (derived from
 * sha256("hisseki-simulation-source")).
 */
export const DEFAULT_SIMULATION_SOURCE = 'GCZELQE33AJT5PQTQ34QAEINE2GMBJNG3X3FRWHM4HRMJMLFIEEDJ3YC';

/** Ledgers an auth signature stays valid after simulation (~10 minutes). */
export const AUTH_VALIDITY_LEDGERS = 120;

interface CallSigning {
  signerSecret?: string;
  authSigner?: AuthSigner;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

function scString(value: string): xdr.ScVal {
  return nativeToScVal(value, { type: 'string' });
}

function scSymbol(value: string): xdr.ScVal {
  return nativeToScVal(value, { type: 'symbol' });
}

function scAddress(value: string): xdr.ScVal {
  return Address.fromString(value).toScVal();
}

function scU64(value: bigint): xdr.ScVal {
  return nativeToScVal(value, { type: 'u64' });
}

function scBytes32(hex: string): xdr.ScVal {
  const normalized = hex.startsWith('0x') ? hex.slice(2) : hex;
  if (!/^[0-9a-fA-F]{64}$/.test(normalized)) {
    throw new HissekiProtocolError('InvalidInput', 'Expected a 32-byte hex hash');
  }
  const bytes = new Uint8Array(32);
  for (let i = 0; i < 32; i += 1) {
    bytes[i] = Number.parseInt(normalized.slice(i * 2, i * 2 + 2), 16);
  }
  return nativeToScVal(bytes);
}

function scOptionalBytes32(hex?: string): xdr.ScVal {
  if (!hex) return nativeToScVal(null);
  return scBytes32(hex);
}

function scBytes32Vec(hexes: string[]): xdr.ScVal {
  return nativeToScVal(hexes.map((hex) => {
    const normalized = hex.startsWith('0x') ? hex.slice(2) : hex;
    const bytes = new Uint8Array(32);
    for (let i = 0; i < 32; i += 1) {
      bytes[i] = Number.parseInt(normalized.slice(i * 2, i * 2 + 2), 16);
    }
    return bytes;
  }));
}

/**
 * verify() failed after a submitted seal. The work record is not invented:
 * `openedAt` is only known from the verified timeline.
 */
export function sealFollowUpError(txHash: string | undefined, cause: unknown): HissekiProtocolError {
  const code = cause instanceof HissekiProtocolError ? cause.code : 'InvalidInput';
  const detail = cause instanceof Error ? cause.message : String(cause);
  const submitted = txHash ? ` Transaction ${txHash} was submitted.` : '';
  return new HissekiProtocolError(
    code,
    `verify() failed after seal_work, so no work record was synthesized.${submitted} ${detail}`,
  );
}

/** Use the verified work as-is. Timestamps come from the chain, not the seal. */
export function workRecordAfterSeal(seal: SealRecord, work: WorkRecord): WorkRecord {
  if (work.workId !== seal.workId) {
    throw new HissekiProtocolError('InvalidInput', 'verify() after seal_work returned a different work id');
  }
  return work;
}

function simulationError(sim: rpc.Api.SimulateTransactionResponse): HissekiProtocolError {
  const message = rpc.Api.isSimulationError(sim) ? sim.error : 'Simulation failed';
  return hissekiErrorFromMessage(message) ?? new HissekiProtocolError('InvalidInput', message);
}

/**
 * Turn a failed relayer submission into the error callers should see.
 * Prefer the relayer's own error object or message. Never invent a result.
 */
export function relayerSubmissionError(result: RelayerSubmitResult): Error {
  const raw = result.raw;
  if (raw instanceof Error) return raw;
  if (typeof raw === 'string' && raw.trim()) return new Error(raw);
  if (raw && typeof raw === 'object') {
    const record = raw as { message?: unknown; error?: unknown };
    if (record.message instanceof Error) return record.message;
    if (typeof record.message === 'string' && record.message) return new Error(record.message);
    if (record.error instanceof Error) return record.error;
    if (typeof record.error === 'string' && record.error) return new Error(record.error);
  }
  return new HissekiProtocolError(
    'InvalidInput',
    `Relayer submission failed (${result.hash}, status ${result.status})`,
  );
}

export interface SorobanTransportOptions {
  contractId: string;
  network: HissekiNetwork;
  rpcUrl?: string;
  networkPassphrase?: string;
  sourceAccount?: string;
  signerSecret?: string;
  authSigner?: AuthSigner;
  relayer?: RelayerAdapter;
  rpc?: HissekiRpc;
  confirmationAttempts?: number;
  confirmationDelayMs?: number;
}

/**
 * RPC-backed transport. `verify` is a read-only `simulateTransaction` and needs
 * no wallet. Writes simulate, sign the artist's auth entries, and submit
 * through the configured relayer so the artist is not the fee source.
 */
export class SorobanTransport implements ProtocolTransport {
  readonly network: HissekiNetwork;
  readonly contractId: string;
  private readonly rpcUrl: string;
  private readonly passphrase: string;
  private readonly sourceAccount?: string;
  private readonly signerSecret?: string;
  private readonly authSigner?: AuthSigner;
  private readonly relayer?: RelayerAdapter;
  private readonly rpc?: HissekiRpc;
  private readonly confirmationAttempts: number;
  private readonly confirmationDelayMs: number;
  private readonly contract: Contract;

  constructor(options: SorobanTransportOptions) {
    const defaults = networkDefaults(options.network);
    this.network = options.network;
    this.contractId = options.contractId;
    this.rpcUrl = options.rpcUrl ?? defaults.rpcUrl;
    this.passphrase = options.networkPassphrase ?? defaults.passphrase;
    this.sourceAccount = options.sourceAccount;
    this.signerSecret = options.signerSecret;
    this.authSigner = options.authSigner;
    this.relayer = options.relayer;
    this.rpc = options.rpc;
    this.confirmationAttempts = options.confirmationAttempts ?? 8;
    this.confirmationDelayMs = options.confirmationDelayMs ?? 1000;
    this.contract = new Contract(options.contractId);
  }

  private async workAfterSeal(workId: string, seal: SealRecord, txHash?: string): Promise<WorkRecord> {
    let timeline: VerificationTimeline;
    try {
      timeline = await this.verify(workId);
    } catch (error) {
      throw sealFollowUpError(txHash, error);
    }
    return workRecordAfterSeal(seal, timeline.work);
  }

  /** Per-call signer first, then the transport default. An external signer wins over a secret. */
  private signing(input: { signerSecret?: string; authSigner?: AuthSigner }): CallSigning {
    if (input.authSigner) return { authSigner: input.authSigner };
    if (input.signerSecret) return { signerSecret: input.signerSecret };
    if (this.authSigner) return { authSigner: this.authSigner };
    return { signerSecret: this.signerSecret };
  }

  private server(): HissekiRpc {
    if (this.rpc) return this.rpc;
    return new rpc.Server(this.rpcUrl, { allowHttp: this.rpcUrl.startsWith('http://') });
  }

  async openWork(input: {
    artist: string;
    workId: string;
    medium: string;
    signerSecret?: string;
    authSigner?: AuthSigner;
  }): Promise<OpenWorkResult> {
    const native = await this.invoke(
      'open_work',
      [scAddress(input.artist), scString(input.workId), scSymbol(input.medium)],
      this.signing(input),
      false,
    );
    return {
      work: decodeWork(native.value),
      txHash: native.txHash,
      confirmed: native.confirmed,
      network: this.network,
      contractId: this.contractId,
    };
  }

  async issueChallenge(input: {
    workId: string;
    caller?: string;
    signerSecret?: string;
    authSigner?: AuthSigner;
  }): Promise<IssueChallengeResult> {
    if (!input.caller) {
      throw new HissekiProtocolError(
        'InvalidInput',
        'issueChallenge on RPC requires options.caller (the artist or protocol admin)',
      );
    }
    const native = await this.invoke(
      'issue_challenge',
      [scString(input.workId), scAddress(input.caller)],
      this.signing(input),
      false,
      { requireConfirmedResult: true },
    );
    return {
      challenge: decodeChallenge(native.value),
      txHash: native.txHash,
      confirmed: native.confirmed,
      network: this.network,
      contractId: this.contractId,
    };
  }

  async recordMilestone(input: {
    workId: string;
    challengeId: string;
    evidenceHashes: string[];
    label: string;
    signerSecret?: string;
    authSigner?: AuthSigner;
  }): Promise<RecordMilestoneResult> {
    const native = await this.invoke(
      'record_milestone',
      [
        scString(input.workId),
        scU64(BigInt(input.challengeId)),
        scBytes32Vec(input.evidenceHashes),
        scString(input.label),
      ],
      this.signing(input),
      false,
    );
    return {
      milestone: decodeMilestone(native.value),
      txHash: native.txHash,
      confirmed: native.confirmed,
      network: this.network,
      contractId: this.contractId,
    };
  }

  async sealWork(input: {
    workId: string;
    challengeId: string;
    finalExportHash: string;
    timelapseHash?: string;
    signerSecret?: string;
    authSigner?: AuthSigner;
  }): Promise<SealWorkResult> {
    const native = await this.invoke(
      'seal_work',
      [
        scString(input.workId),
        scU64(BigInt(input.challengeId)),
        scBytes32(input.finalExportHash),
        scOptionalBytes32(input.timelapseHash),
      ],
      this.signing(input),
      false,
    );
    const seal = decodeSeal(native.value);
    const work = await this.workAfterSeal(input.workId, seal, native.txHash);
    return {
      seal,
      work,
      txHash: native.txHash,
      confirmed: native.confirmed,
      network: this.network,
      contractId: this.contractId,
    };
  }

  async getConfig(): Promise<ProtocolConfig> {
    const native = await this.invoke('get_config', [], {}, true);
    return decodeConfig(native.value);
  }

  async verify(workId: string): Promise<VerificationTimeline> {
    const native = await this.invoke('verify', [scString(workId)], {}, true);
    const bundle = decodeVerificationBundle(native.value);
    return assembleTimeline({
      network: this.network,
      contractId: this.contractId,
      work: bundle.work,
      milestones: bundle.milestones,
      seal: bundle.seal,
      transactions: native.txHash
        ? [{ hash: native.txHash, url: '', label: 'verify (simulation)' }]
        : [],
    });
  }

  private async invoke(
    method: string,
    args: xdr.ScVal[],
    signing: CallSigning,
    readOnly: boolean,
    options?: { requireConfirmedResult?: boolean },
  ): Promise<{ value: unknown; txHash?: string; confirmed: boolean }> {
    const server = this.server();
    const sourceKey = this.sourceAccount ?? DEFAULT_SIMULATION_SOURCE;
    let sourceId = sourceKey;
    let sequence = '0';
    try {
      const loaded = await server.getAccount(sourceKey);
      sourceId = loaded.accountId();
      sequence = loaded.sequenceNumber();
    } catch {
      // Simulation does not need a funded source. Keep the random key at sequence 0.
    }
    // TransactionBuilder bumps the account it is given, so every build starts
    // from a fresh copy of the loaded sequence.
    const build = (operation: xdr.Operation): Transaction =>
      new TransactionBuilder(new Account(sourceId, sequence), {
        fee: '100',
        networkPassphrase: this.passphrase,
      })
        .addOperation(operation)
        .setTimeout(60)
        .build();

    const tx = build(this.contract.call(method, ...args));

    const simulation = await server.simulateTransaction(tx);
    if (rpc.Api.isSimulationError(simulation) || rpc.Api.isSimulationRestore(simulation)) {
      throw simulationError(simulation);
    }
    if (!rpc.Api.isSimulationSuccess(simulation) || !simulation.result) {
      throw new HissekiProtocolError('InvalidInput', `${method} simulation returned no result`);
    }
    const simulated = scValToNative(simulation.result.retval);

    if (readOnly) {
      return { value: simulated, confirmed: true };
    }

    const original = tx.operations[0];
    if (!original || original.type !== 'invokeHostFunction') {
      throw new HissekiProtocolError('InvalidInput', 'Simulation did not return an invokeHostFunction');
    }

    const validUntilLedger = simulation.latestLedger + AUTH_VALIDITY_LEDGERS;
    let auth = simulation.result.auth;
    let assembleFrom: Transaction = tx;
    let resources: rpc.Api.SimulateTransactionSuccessResponse = simulation;
    if (signing.authSigner) {
      auth = await signing.authSigner(simulation.result.auth, {
        validUntilLedger,
        networkPassphrase: this.passphrase,
      });
      if (!Array.isArray(auth) || auth.length !== simulation.result.auth.length) {
        throw new HissekiProtocolError(
          'InvalidInput',
          `authSigner must return ${simulation.result.auth.length} entries in the original order`,
        );
      }
      // A contract-account signature makes `__check_auth` read the account's
      // signer entries, which recording mode never saw. Simulate again with the
      // signed entries, in enforcing mode, and take the footprint from there.
      assembleFrom = build(Operation.invokeHostFunction({ func: original.func, auth }));
      const enforced = await server.simulateTransaction(assembleFrom, undefined, 'enforce');
      if (rpc.Api.isSimulationError(enforced) || rpc.Api.isSimulationRestore(enforced)) {
        throw simulationError(enforced);
      }
      if (!rpc.Api.isSimulationSuccess(enforced)) {
        throw new HissekiProtocolError('InvalidInput', `${method} enforcing simulation failed`);
      }
      resources = enforced;
    } else if (signing.signerSecret) {
      const signer = Keypair.fromSecret(signing.signerSecret);
      auth = await Promise.all(
        simulation.result.auth.map((entry) =>
          authorizeEntry(entry, signer, validUntilLedger, this.passphrase),
        ),
      );
    }

    const assembled = rpc
      .assembleTransaction(assembleFrom, resources)
      .clearOperations()
      .addOperation(
        Operation.invokeHostFunction({
          func: original.func,
          auth,
        }),
      )
      .build();

    const prepared: PreparedSorobanCall = {
      method,
      contractId: this.contractId,
      network: this.network,
      networkPassphrase: this.passphrase,
      rpcUrl: this.rpcUrl,
      funcXdr: original.func.toXDR('base64'),
      authXdr: auth.map((entry) => entry.toXDR('base64')),
      transactionXdr: assembled.toXDR(),
    };

    if (!this.relayer) {
      throw new HissekiProtocolError(
        'InvalidInput',
        'A RelayerAdapter is required to submit a state-changing call. verify() does not need one.',
      );
    }
    // Let submission failures propagate. Do not catch them and substitute `simulated`.
    const submitted = await this.relayer.submitSorobanCall(prepared);
    if (submitted.status === 'error') {
      throw relayerSubmissionError(submitted);
    }
    const confirmedValue = await this.confirmReturnValue(server, submitted.hash);
    if (options?.requireConfirmedResult && confirmedValue === undefined) {
      throw new HissekiProtocolError(
        'InvalidInput',
        `Transaction ${submitted.hash} did not yield a confirmed ${method} result; refusing a simulated value`,
      );
    }
    return {
      value: confirmedValue ?? simulated,
      txHash: submitted.hash,
      confirmed: confirmedValue !== undefined,
    };
  }

  private async confirmReturnValue(server: HissekiRpc, hash: string): Promise<unknown | undefined> {
    if (!server.getTransaction || this.confirmationAttempts <= 0) return undefined;
    for (let attempt = 0; attempt < this.confirmationAttempts; attempt += 1) {
      if (attempt > 0 && this.confirmationDelayMs > 0) {
        await sleep(this.confirmationDelayMs);
      }
      const result = await server.getTransaction(hash);
      if (result.status === rpc.Api.GetTransactionStatus.SUCCESS) {
        return result.returnValue ? scValToNative(result.returnValue) : undefined;
      }
      if (result.status === rpc.Api.GetTransactionStatus.FAILED) {
        throw new HissekiProtocolError('InvalidInput', `Transaction ${hash} failed on-chain`);
      }
    }
    return undefined;
  }
}
