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
  deriveChallengeCode,
  formatDuration,
  formatWorkExplorerUrl,
  isValidChallengeCode,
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

  it('matches the contract challenge vector HK-UA7K', async () => {
    const code = await deriveChallengeCode({
      workId: 'work-1',
      ledgerSequence: 100,
      ledgerTimestamp: 1_700_000_000,
      nonce: 1n,
      contractAddress: 'CADQOBYHA4DQOBYHA4DQOBYHA4DQOBYHA4DQOBYHA4DQOBYHA4DQP5KR',
    });
    expect(code).toBe('HK-UA7K');
    const again = await deriveChallengeCode({
      workId: 'work-1',
      ledgerSequence: 100,
      ledgerTimestamp: 1_700_000_000,
      nonce: 2n,
      contractAddress: 'CADQOBYHA4DQOBYHA4DQOBYHA4DQOBYHA4DQOBYHA4DQP5KR',
    });
    expect(again).not.toBe(code);
    expect(isValidChallengeCode(again)).toBe(true);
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
    expect(opened.work.status).toBe('in_process');
    expect(opened.confirmed).toBe(true);

    const first = await api.issueChallenge('work-1');
    expect(first.challenge.code).toBe('HK-UA7K');
    expect(first.challenge.challengeId).toBe('1');
    expect(first.challenge.expiresAt - first.challenge.issuedAt).toBe(1800);

    transport.advance(60, 10);
    const evidence = [await sha256Hex('stroke-1'), await sha256Hex('stroke-2')];
    const milestone = await api.recordMilestone('work-1', first.challenge.challengeId, evidence, 'underdrawing');
    expect(milestone.milestone.challengeCode).toBe('HK-UA7K');
    expect(milestone.milestone.evidenceHashes).toEqual(evidence);

    transport.advance(86_400, 100);
    const closing = await api.issueChallenge('work-1', { caller: 'GADMIN' });
    expect(closing.challenge.code).not.toBe(first.challenge.code);
    expect(isValidChallengeCode(closing.challenge.code)).toBe(true);
    transport.advance(30, 4);
    await api.recordMilestone('work-1', Number(closing.challenge.challengeId), [HASH_B], 'closing');

    const sealed = await api.sealWork('work-1', FINAL_HASH, TIMELAPSE_HASH);
    expect(sealed.seal.milestoneCount).toBe(2);
    expect(sealed.seal.spanSeconds).toBe(86_400 + 30);
    expect(sealed.seal.timelapseHash).toBe(TIMELAPSE_HASH);
    expect(sealed.work.status).toBe('sealed');

    const timeline = await api.verify('work-1');
    expect(timeline.milestoneCount).toBe(2);
    expect(timeline.spanSeconds).toBe(86_430);
    expect(timeline.intervals).toHaveLength(1);
    expect(timeline.intervals[0]?.human).toBe('1 day 30 seconds');
    expect(timeline.summary).toContain('Sealed digital work work-1');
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
    const challenge = await issueChallenge(opened.work.workId);
    await recordMilestone(opened.work.workId, challenge.challenge.challengeId, [HASH_A], 'mark');
    await sealWork(opened.work.workId, FINAL_HASH);
    const timeline = await verify(opened.work.workId);
    expect(timeline.status).toBe('sealed');
    expect(timeline.seal?.timelapseHash).toBeUndefined();
    expect(timeline.summary).toContain('1 milestone');
  });

  it('rejects expired challenges, replays, strangers, and edits after seal', async () => {
    const { transport, client: api } = client();
    transport.challengeTtlSecs = 60;
    await api.openWork(ARTIST, { workId: 'rules' });
    const challenge = await api.issueChallenge('rules');
    transport.advance(60, 1);
    await expect(api.recordMilestone('rules', challenge.challenge.challengeId, [HASH_A], 'late')).rejects.toMatchObject({
      code: 'ChallengeExpired',
    });

    transport.advance(0, 1);
    const fresh = await api.issueChallenge('rules');
    await api.recordMilestone('rules', fresh.challenge.challengeId, [HASH_A], 'once');
    await expect(api.recordMilestone('rules', fresh.challenge.challengeId, [HASH_B], 'twice')).rejects.toMatchObject({
      code: 'ChallengeNotFound',
    });

    await expect(api.issueChallenge('rules', { caller: STRANGER })).rejects.toBeInstanceOf(HissekiProtocolError);
    await expect(api.recordMilestone('rules', fresh.challenge.challengeId, [HASH_A], 'nope', { artist: STRANGER })).rejects.toMatchObject({
      code: 'Unauthorized',
    });

    const empty = new HissekiClient({ transport: new InMemoryMockTransport() });
    await empty.openWork(ARTIST, { workId: 'empty' });
    await expect(empty.sealWork('empty', FINAL_HASH)).rejects.toMatchObject({ code: 'NoMilestones' });

    await api.sealWork('rules', FINAL_HASH);
    await expect(api.issueChallenge('rules')).rejects.toMatchObject({ code: 'WorkAlreadySealed' });
    await expect(api.sealWork('rules', HASH_B)).rejects.toMatchObject({ code: 'WorkAlreadySealed' });
    await expect(api.recordMilestone('rules', '9', [HASH_A], 'after')).rejects.toMatchObject({
      code: 'WorkAlreadySealed',
    });
  });

  it('enforces input bounds and the admin TTL window', async () => {
    const { transport, client: api } = client();
    await expect(api.openWork(ARTIST, { workId: '' })).rejects.toMatchObject({ code: 'InvalidInput' });
    await expect(api.openWork(ARTIST, { workId: 'a'.repeat(65) })).rejects.toMatchObject({ code: 'InvalidInput' });
    await expect(api.openWork(ARTIST, { workId: 'ok', medium: 'has space' })).rejects.toMatchObject({
      code: 'InvalidInput',
    });
    await api.openWork(ARTIST, { workId: 'ok' });
    await expect(api.openWork(ARTIST, { workId: 'ok' })).rejects.toMatchObject({ code: 'WorkAlreadyExists' });
    const challenge = await api.issueChallenge('ok');
    await expect(api.recordMilestone('ok', challenge.challenge.challengeId, [], 'x')).rejects.toMatchObject({
      code: 'InvalidInput',
    });
    await expect(
      api.recordMilestone('ok', challenge.challenge.challengeId, Array.from({ length: 9 }, () => HASH_A), 'x'),
    ).rejects.toMatchObject({ code: 'InvalidInput' });
    await expect(api.recordMilestone('ok', challenge.challenge.challengeId, [HASH_A], 'd'.repeat(65))).rejects.toMatchObject({
      code: 'InvalidInput',
    });
    expect(() => transport.setChallengeTtl(STRANGER, 60)).toThrow(HissekiProtocolError);
    expect(() => transport.setChallengeTtl('GADMIN', 59)).toThrow(HissekiProtocolError);
    transport.setChallengeTtl('GADMIN', 7200);
    const widened = await api.issueChallenge('bounds-missing').catch((error: unknown) => error);
    expect(widened).toBeInstanceOf(HissekiProtocolError);
    await api.openWork(ARTIST, { workId: 'wide' });
    const longLived = await api.issueChallenge('wide');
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
          challenge_code: 'HK-UA7K',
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
    expect(decoded.milestones[0]?.challengeCode).toBe('HK-UA7K');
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
});
