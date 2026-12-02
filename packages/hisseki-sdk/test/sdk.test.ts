import {
  Account,
  Asset,
  FeeBumpTransaction,
  Keypair,
  Networks,
  Operation,
  TransactionBuilder,
  rpc,
} from '@stellar/stellar-sdk';
import { describe, expect, it } from 'vitest';
import {
  DirectSubmissionAdapter,
  FeeBumpRelayerAdapter,
  HissekiClient,
  HissekiProtocolError,
  InMemoryMockTransport,
  OpenZeppelinRelayerAdapter,
  SorobanTransport,
  configureHisseki,
  decodeVerificationBundle,
  canonicalWorkId,
  deriveChallengeCode,
  formatDuration,
  formatWorkExplorerUrl,
  hexToBytes,
  isValidChallengeCode,
  sealFollowUpError,
  workRecordAfterSeal,
  issueChallenge,
  openWork,
  recordMilestone,
  sealWork,
  sha256Hex,
  verify,
} from '../src/index.js';

const ARTIST = 'GARTISTHISSEKIEXAMPLE';
const STRANGER = 'GSTRANGERHISSEKIEXAMPLE';
const HASH_A = '11'.repeat(32);
const HASH_B = '22'.repeat(32);
const FINAL_HASH = '33'.repeat(32);
const TIMELAPSE_HASH = '44'.repeat(32);

describe('crypto', () => {
  it('hashes abc with SHA-256 in hex', async () => {
    await expect(sha256Hex('abc')).resolves.toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
  });

  it('accepts only HK-XXXX from the unambiguous alphabet', () => {
    expect(isValidChallengeCode('HK-UA7K')).toBe(true);
    expect(isValidChallengeCode('HK-2ZC2')).toBe(true);
    expect(isValidChallengeCode('HK-0O1I')).toBe(false);
    expect(isValidChallengeCode('HK-ua7k')).toBe(false);
    expect(isValidChallengeCode('HK-ABCD1')).toBe(false);
    expect(isValidChallengeCode('AB-2345')).toBe(false);
  });

  it('matches the contract challenge vector HK-ULUF', async () => {
    const salt = Uint8Array.from({ length: 16 }, (_, index) => index + 1);
    const shared = {
      workId: 'work-1',
      ledgerSequence: 100,
      ledgerTimestamp: 1_700_000_000,
      salt,
      contractAddress: 'CADQOBYHA4DQOBYHA4DQOBYHA4DQOBYHA4DQOBYHA4DQOBYHA4DQP5KR',
    };
    const code = await deriveChallengeCode({ ...shared, nonce: 1n });
    expect(code).toBe('HK-ULUF');
    const again = await deriveChallengeCode({ ...shared, nonce: 2n });
    expect(again).not.toBe(code);
    expect(isValidChallengeCode(again)).toBe(true);
    const otherSalt = await deriveChallengeCode({
      ...shared,
      nonce: 1n,
      salt: new Uint8Array(16).fill(16),
    });
    expect(otherSalt).not.toBe(code);
  });

  it('formats Stellar Expert links for testnet and mainnet', () => {
    expect(formatWorkExplorerUrl('testnet', 'ab'.repeat(32))).toBe(
      `https://stellar.expert/explorer/testnet/tx/${'ab'.repeat(32)}`,
    );
    expect(formatWorkExplorerUrl('mainnet', 'C'.repeat(56))).toBe(
      `https://stellar.expert/explorer/public/contract/${'C'.repeat(56)}`,
    );
  });

  it('formats durations between milestones', () => {
    expect(formatDuration(0)).toBe('0 seconds');
    expect(formatDuration(1)).toBe('1 second');
    expect(formatDuration(90)).toBe('1 minute 30 seconds');
    expect(formatDuration(86_400)).toBe('1 day');
    expect(formatDuration(90_061)).toBe('1 day 1 hour 1 minute 1 second');
  });
});

describe('HissekiClient protocol', () => {
  function client() {
    const transport = new InMemoryMockTransport({ admin: 'GADMIN' });
    return { transport, client: new HissekiClient({ transport, network: 'testnet' }) };
  }

  it('runs the full lifecycle and formats a walletless timeline', async () => {
    const { transport, client: api } = client();
    const opened = await api.openWork(ARTIST, { workId: 'work-1', medium: 'digital' });
    const workId = opened.work.workId;
    expect(workId).toBe(canonicalWorkId(ARTIST, 'work-1'));
    expect(opened.work.status).toBe('in_process');
    expect(opened.confirmed).toBe(true);

    const first = await api.issueChallenge(workId, { caller: ARTIST });
    const derived = await deriveChallengeCode({
      workId,
      ledgerSequence: first.challenge.issuedLedger,
      ledgerTimestamp: first.challenge.issuedAt,
      nonce: BigInt(first.challenge.challengeId),
      salt: hexToBytes(first.challenge.salt),
      contractAddress: transport.contractId,
    });
    expect(first.challenge.code).toBe(derived);
    expect(first.challenge.salt).toHaveLength(32);
    expect(first.challenge.challengeId).toBe('1');
    expect(first.challenge.expiresAt - first.challenge.issuedAt).toBe(1800);

    transport.advance(60, 10);
    const evidence = [await sha256Hex('stroke-1'), await sha256Hex('stroke-2')];
    const milestone = await api.recordMilestone(workId, first.challenge.challengeId, evidence, 'underdrawing', {
      artist: ARTIST,
    });
    expect(milestone.milestone.challengeCode).toBe(first.challenge.code);
    expect(milestone.milestone.salt).toBe(first.challenge.salt);
    expect(milestone.milestone.evidenceHashes).toEqual(evidence);

    transport.advance(86_400, 100);
    const closing = await api.issueChallenge(workId, { caller: 'GADMIN' });
    expect(closing.challenge.code).not.toBe(first.challenge.code);
    expect(isValidChallengeCode(closing.challenge.code)).toBe(true);
    transport.advance(30, 4);
    await api.recordMilestone(workId, Number(closing.challenge.challengeId), [HASH_B], 'closing', {
      artist: ARTIST,
    });

    const sealed = await api.sealWork(workId, FINAL_HASH, TIMELAPSE_HASH, { artist: ARTIST });
    expect(sealed.seal.milestoneCount).toBe(2);
    expect(sealed.seal.spanSeconds).toBe(86_400 + 30);
    expect(sealed.seal.timelapseHash).toBe(TIMELAPSE_HASH);
    expect(sealed.work.status).toBe('sealed');
    expect(sealed.work.openedAt).toBe(opened.work.openedAt);

    const timeline = await api.verify(workId);
    expect(timeline.milestoneCount).toBe(2);
    expect(timeline.spanSeconds).toBe(86_430);
    expect(timeline.intervals).toHaveLength(1);
    expect(timeline.intervals[0]?.human).toBe('1 day 30 seconds');
    expect(timeline.summary).toContain(`Sealed digital work ${workId}`);
    expect(timeline.summary).toContain('2 milestones');
    expect(timeline.explorer.contractUrl).toContain('/contract/');
    expect(timeline.explorer.transactions.length).toBeGreaterThanOrEqual(4);
    expect(timeline.explorer.transactions[0]?.url).toContain('stellar.expert/explorer/testnet/tx/');
    expect(timeline.seal?.finalExportHash).toBe(FINAL_HASH);
  });

  it('exposes the same methods as functions after configureHisseki', async () => {
    const transport = new InMemoryMockTransport();
    configureHisseki({ transport });
    const opened = await openWork(ARTIST, { workId: 'fn-1' });
    const challenge = await issueChallenge(opened.work.workId, { caller: ARTIST });
    await recordMilestone(opened.work.workId, challenge.challenge.challengeId, [HASH_A], 'mark', {
      artist: ARTIST,
    });
    await sealWork(opened.work.workId, FINAL_HASH, undefined, { artist: ARTIST });
    const timeline = await verify(opened.work.workId);
    expect(timeline.status).toBe('sealed');
    expect(timeline.seal?.timelapseHash).toBeUndefined();
    expect(timeline.summary).toContain('1 milestone');
  });

  it('rejects expired challenges, replays, strangers, and edits after seal', async () => {
    const { transport, client: api } = client();
    transport.challengeTtlSecs = 60;
    const workId = (await api.openWork(ARTIST, { workId: 'rules' })).work.workId;
    await expect(api.issueChallenge(workId)).rejects.toMatchObject({ code: 'InvalidInput' });
    const challenge = await api.issueChallenge(workId, { caller: ARTIST });
    transport.advance(60, 1);
    await expect(
      api.recordMilestone(workId, challenge.challenge.challengeId, [HASH_A], 'late', { artist: ARTIST }),
    ).rejects.toMatchObject({
      code: 'ChallengeExpired',
    });

    transport.advance(0, 1);
    const fresh = await api.issueChallenge(workId, { caller: ARTIST });
    await expect(api.recordMilestone(workId, fresh.challenge.challengeId, [HASH_A], 'once')).rejects.toMatchObject({
      code: 'InvalidInput',
    });
    await api.recordMilestone(workId, fresh.challenge.challengeId, [HASH_A], 'once', { artist: ARTIST });
    await expect(
      api.recordMilestone(workId, fresh.challenge.challengeId, [HASH_B], 'twice', { artist: ARTIST }),
    ).rejects.toMatchObject({
      code: 'ChallengeNotFound',
    });

    await expect(api.issueChallenge(workId, { caller: STRANGER })).rejects.toMatchObject({ code: 'Unauthorized' });
    await expect(
      api.recordMilestone(workId, fresh.challenge.challengeId, [HASH_A], 'nope', { artist: STRANGER }),
    ).rejects.toMatchObject({
      code: 'Unauthorized',
    });

    const empty = new HissekiClient({ transport: new InMemoryMockTransport() });
    const emptyId = (await empty.openWork(ARTIST, { workId: 'empty' })).work.workId;
    await expect(empty.sealWork(emptyId, FINAL_HASH)).rejects.toMatchObject({ code: 'InvalidInput' });
    await expect(empty.sealWork(emptyId, FINAL_HASH, undefined, { artist: ARTIST })).rejects.toMatchObject({
      code: 'NoMilestones',
    });

    await expect(api.sealWork(workId, FINAL_HASH)).rejects.toMatchObject({ code: 'InvalidInput' });
    await api.sealWork(workId, FINAL_HASH, undefined, { artist: ARTIST });
    await expect(api.issueChallenge(workId, { caller: ARTIST })).rejects.toMatchObject({ code: 'WorkAlreadySealed' });
    await expect(api.sealWork(workId, HASH_B, undefined, { artist: ARTIST })).rejects.toMatchObject({
      code: 'WorkAlreadySealed',
    });
    await expect(api.recordMilestone(workId, '9', [HASH_A], 'after', { artist: ARTIST })).rejects.toMatchObject({
      code: 'WorkAlreadySealed',
    });
  });

  it('enforces input bounds and the admin TTL window', async () => {
    const { transport, client: api } = client();
    await expect(api.openWork(ARTIST, { workId: '' })).rejects.toMatchObject({ code: 'InvalidInput' });
    await expect(api.openWork(ARTIST, { workId: 'a'.repeat(65) })).rejects.toMatchObject({ code: 'InvalidInput' });
    await expect(api.openWork(ARTIST, { workId: 'a/b' })).rejects.toMatchObject({ code: 'InvalidInput' });
    await expect(api.openWork(ARTIST, { workId: 'ok', medium: '' })).rejects.toMatchObject({ code: 'InvalidInput' });
    await expect(api.openWork(ARTIST, { workId: 'ok', medium: 'has space' })).rejects.toMatchObject({
      code: 'InvalidInput',
    });
    const workId = (await api.openWork(ARTIST, { workId: 'ok' })).work.workId;
    await expect(api.openWork(ARTIST, { workId: 'ok' })).rejects.toMatchObject({ code: 'WorkAlreadyExists' });
    const other = (await api.openWork(STRANGER, { workId: 'ok' })).work.workId;
    expect(other).toBe(canonicalWorkId(STRANGER, 'ok'));
    expect(other).not.toBe(workId);
    const challenge = await api.issueChallenge(workId, { caller: ARTIST });
    const replaced = await api.issueChallenge(workId, { caller: ARTIST });
    expect(replaced.challenge.challengeId).not.toBe(challenge.challenge.challengeId);
    await expect(
      api.recordMilestone(workId, challenge.challenge.challengeId, [HASH_A], 'stale', { artist: ARTIST }),
    ).rejects.toMatchObject({ code: 'ChallengeNotFound' });
    await expect(
      api.recordMilestone(workId, replaced.challenge.challengeId, [], 'x', { artist: ARTIST }),
    ).rejects.toMatchObject({ code: 'InvalidInput' });
    await expect(
      api.recordMilestone(
        workId,
        replaced.challenge.challengeId,
        Array.from({ length: 9 }, () => HASH_A),
        'x',
        { artist: ARTIST },
      ),
    ).rejects.toMatchObject({ code: 'InvalidInput' });
    await expect(
      api.recordMilestone(workId, replaced.challenge.challengeId, [HASH_A], 'd'.repeat(65), { artist: ARTIST }),
    ).rejects.toMatchObject({
      code: 'InvalidInput',
    });
    expect(() => transport.setChallengeTtl(STRANGER, 60)).toThrow(HissekiProtocolError);
    expect(() => transport.setChallengeTtl('GADMIN', 59)).toThrow(HissekiProtocolError);
    transport.setChallengeTtl('GADMIN', 7200);
    await expect(api.issueChallenge(canonicalWorkId(ARTIST, 'bounds-missing'), { caller: ARTIST })).rejects.toMatchObject({
      code: 'WorkNotFound',
    });
    const wide = (await api.openWork(ARTIST, { workId: 'wide' })).work.workId;
    const longLived = await api.issueChallenge(wide, { caller: ARTIST });
    expect(longLived.challenge.expiresAt - longLived.challenge.issuedAt).toBe(7200);
  });
});

describe('relayer adapters', () => {
  it('posts func and auth to OpenZeppelin Channels', async () => {
    let captured: { url: string; body: string; authorization: string } | undefined;
    const adapter = new OpenZeppelinRelayerAdapter({
      apiKey: 'test-key',
      baseUrl: 'https://channels.openzeppelin.com/testnet',
      fetchImpl: async (url, init) => {
        captured = {
          url,
          body: String(init?.body),
          authorization: new Headers(init?.headers).get('Authorization') ?? '',
        };
        return new Response(JSON.stringify({ hash: 'ab'.repeat(32), status: 'pending' }), { status: 200 });
      },
    });
    const result = await adapter.submitSorobanCall({
      method: 'open_work',
      contractId: 'C'.repeat(56),
      network: 'testnet',
      networkPassphrase: Networks.TESTNET,
      rpcUrl: 'https://soroban-testnet.stellar.org',
      funcXdr: 'FUNC',
      authXdr: ['AUTH'],
    });
    expect(result.hash).toBe('ab'.repeat(32));
    expect(result.status).toBe('pending');
    expect(captured?.url).toBe('https://channels.openzeppelin.com/testnet');
    expect(captured?.authorization).toBe('Bearer test-key');
    expect(JSON.parse(captured?.body ?? '{}')).toEqual({ func: 'FUNC', auth: ['AUTH'] });
  });

  it('wraps an inner transaction in a sponsor-signed fee bump', async () => {
    const artist = Keypair.random();
    const sponsor = Keypair.random();
    const destination = Keypair.random().publicKey();
    const inner = new TransactionBuilder(new Account(artist.publicKey(), '100'), {
      fee: '100',
      networkPassphrase: Networks.TESTNET,
    })
      .addOperation(
        Operation.payment({
          destination,
          asset: Asset.native(),
          amount: '1',
        }),
      )
      .setTimeout(30)
      .build();
    inner.sign(artist);

    const adapter = new FeeBumpRelayerAdapter({
      sponsorSecret: sponsor.secret(),
      networkPassphrase: Networks.TESTNET,
      rpcUrl: 'http://127.0.0.1:1',
      sendTransaction: async (xdr) => {
        const tx = TransactionBuilder.fromXDR(xdr, Networks.TESTNET);
        expect(tx).toBeInstanceOf(FeeBumpTransaction);
        const bump = tx as FeeBumpTransaction;
        expect(bump.signatures.length).toBe(1);
        return { hash: 'cd'.repeat(32), status: 'pending' as const };
      },
    });
    const result = await adapter.submitSorobanCall({
      method: 'seal_work',
      contractId: 'C'.repeat(56),
      network: 'testnet',
      networkPassphrase: Networks.TESTNET,
      rpcUrl: 'http://127.0.0.1:1',
      transactionXdr: inner.toXDR(),
    });
    expect(result.status).toBe('pending');
  });

  it('rejects an inner transaction that is not signed by its source', async () => {
    const source = Keypair.random();
    const stranger = Keypair.random();
    const sponsor = Keypair.random();
    const unsigned = new TransactionBuilder(new Account(source.publicKey(), '100'), {
      fee: '100',
      networkPassphrase: Networks.TESTNET,
    })
      .addOperation(
        Operation.payment({
          destination: Keypair.random().publicKey(),
          asset: Asset.native(),
          amount: '1',
        }),
      )
      .setTimeout(30)
      .build();
    const adapter = new FeeBumpRelayerAdapter({
      sponsorSecret: sponsor.secret(),
      networkPassphrase: Networks.TESTNET,
      rpcUrl: 'http://127.0.0.1:1',
      sendTransaction: async () => ({ hash: '00'.repeat(32), status: 'pending' as const }),
    });
    await expect(
      adapter.submitSorobanCall({
        method: 'seal_work',
        contractId: 'C'.repeat(56),
        network: 'testnet',
        networkPassphrase: Networks.TESTNET,
        rpcUrl: 'http://127.0.0.1:1',
        transactionXdr: unsigned.toXDR(),
      }),
    ).rejects.toMatchObject({ code: 'InvalidInput' });

    unsigned.sign(stranger);
    await expect(
      adapter.submitSorobanCall({
        method: 'seal_work',
        contractId: 'C'.repeat(56),
        network: 'testnet',
        networkPassphrase: Networks.TESTNET,
        rpcUrl: 'http://127.0.0.1:1',
        transactionXdr: unsigned.toXDR(),
      }),
    ).rejects.toMatchObject({ code: 'InvalidInput' });
  });

  it('accepts an innerSigner callback that signs the source account', async () => {
    const source = Keypair.random();
    const sponsor = Keypair.random();
    const unsigned = new TransactionBuilder(new Account(source.publicKey(), '100'), {
      fee: '100',
      networkPassphrase: Networks.TESTNET,
    })
      .addOperation(
        Operation.payment({
          destination: Keypair.random().publicKey(),
          asset: Asset.native(),
          amount: '1',
        }),
      )
      .setTimeout(30)
      .build();
    const adapter = new FeeBumpRelayerAdapter({
      sponsorSecret: sponsor.secret(),
      networkPassphrase: Networks.TESTNET,
      rpcUrl: 'http://127.0.0.1:1',
      innerSigner: (tx) => tx.sign(source),
      sendTransaction: async (xdr) => {
        const tx = TransactionBuilder.fromXDR(xdr, Networks.TESTNET);
        expect(tx).toBeInstanceOf(FeeBumpTransaction);
        return { hash: 'cd'.repeat(32), status: 'pending' as const };
      },
    });
    const result = await adapter.submitSorobanCall({
      method: 'seal_work',
      contractId: 'C'.repeat(56),
      network: 'testnet',
      networkPassphrase: Networks.TESTNET,
      rpcUrl: 'http://127.0.0.1:1',
      transactionXdr: unsigned.toXDR(),
    });
    expect(result.status).toBe('pending');
  });

  it('signs and submits directly for CLI testing', async () => {
    const signer = Keypair.random();
    const unsigned = new TransactionBuilder(new Account(signer.publicKey(), '5'), {
      fee: '100',
      networkPassphrase: Networks.TESTNET,
    })
      .addOperation(
        Operation.payment({
          destination: Keypair.random().publicKey(),
          asset: Asset.native(),
          amount: '1',
        }),
      )
      .setTimeout(30)
      .build();
    expect(unsigned.signatures).toHaveLength(0);

    const adapter = new DirectSubmissionAdapter({
      signerSecret: signer.secret(),
      networkPassphrase: Networks.TESTNET,
      rpcUrl: 'http://127.0.0.1:1',
      sendTransaction: async (xdr) => {
        const tx = TransactionBuilder.fromXDR(xdr, Networks.TESTNET);
        expect(tx.signatures).toHaveLength(1);
        return { hash: 'ef'.repeat(32), status: 'success' as const };
      },
    });
    const result = await adapter.submitSorobanCall({
      method: 'open_work',
      contractId: 'C'.repeat(56),
      network: 'testnet',
      networkPassphrase: Networks.TESTNET,
      rpcUrl: 'http://127.0.0.1:1',
      transactionXdr: unsigned.toXDR(),
    });
    expect(result.status).toBe('success');
  });
});

describe('contract return decoding and RPC verify', () => {
  it('decodes a verification bundle, including an unsealed state', () => {
    const decoded = decodeVerificationBundle({
      work: {
        artist: ARTIST,
        work_id: 'work-1',
        medium: 'digital',
        status: ['InProcess'],
        opened_ledger: 100,
        opened_at: 1_700_000_000,
        milestone_count: 1,
        final_export_hash: null,
        timelapse_hash: null,
        sealed_ledger: null,
        sealed_at: null,
        span_seconds: null,
      },
      milestones: [
        {
          index: 0,
          work_id: 'work-1',
          challenge_id: 1n,
          challenge_code: 'HK-ULUF',
          salt: new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16]),
          challenge_issued_ledger: 100,
          challenge_issued_at: 1_700_000_000,
          ledger: 110,
          timestamp: 1_700_000_060,
          evidence_hashes: [new Uint8Array(32).fill(0xab)],
          label: 'sketch',
        },
      ],
      seal: ['Unsealed'],
      span_seconds: 0,
      milestone_count: 1,
    });
    expect(decoded.work.status).toBe('in_process');
    expect(decoded.seal).toBeUndefined();
    expect(decoded.milestones[0]?.challengeCode).toBe('HK-ULUF');
    expect(decoded.milestones[0]?.salt).toBe('0102030405060708090a0b0c0d0e0f10');
    expect(decoded.milestones[0]?.evidenceHashes[0]).toBe('ab'.repeat(32));
  });

  it('maps a simulated contract error without submitting', async () => {
    const source = Keypair.random().publicKey();
    const transport = new SorobanTransport({
      contractId: 'CADQOBYHA4DQOBYHA4DQOBYHA4DQOBYHA4DQOBYHA4DQOBYHA4DQP5KR',
      network: 'testnet',
      confirmationAttempts: 0,
      rpc: {
        async getAccount() {
          return { accountId: () => source, sequenceNumber: () => '1' };
        },
        async simulateTransaction() {
          return {
            id: 'sim',
            latestLedger: 10,
            events: [],
            _parsed: true,
            error: 'HostError: Error(Contract, #2)',
          } as rpc.Api.SimulateTransactionErrorResponse;
        },
      },
    });
    await expect(transport.verify('missing')).rejects.toMatchObject({ code: 'WorkNotFound' });
  });

  it('does not invent openedAt when verify fails after seal', () => {
    const seal = {
      workId: `${ARTIST}/piece`,
      finalExportHash: FINAL_HASH,
      sealedLedger: 220,
      sealedAt: 1_700_086_490,
      spanSeconds: 86_430,
      milestoneCount: 2,
    };
    const verified = {
      artist: ARTIST,
      workId: seal.workId,
      medium: 'digital',
      status: 'sealed' as const,
      openedLedger: 100,
      openedAt: 1_700_000_000,
      milestoneCount: 2,
      sealedLedger: seal.sealedLedger,
      sealedAt: seal.sealedAt,
      spanSeconds: seal.spanSeconds,
    };
    const work = workRecordAfterSeal(seal, verified);
    expect(work.openedAt).toBe(1_700_000_000);
    expect(work.openedAt).not.toBe(seal.sealedAt);
    expect(() => workRecordAfterSeal(seal, { ...verified, workId: `${ARTIST}/other` })).toThrow(
      HissekiProtocolError,
    );
    const error = sealFollowUpError('ab'.repeat(32), new HissekiProtocolError('WorkNotFound', 'missing'));
    expect(error.code).toBe('WorkNotFound');
    expect(error.message).toContain('ab'.repeat(32));
    expect(error.message).toContain('no work record was synthesized');
  });
});
