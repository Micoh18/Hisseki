import {
  Account,
  Address,
  Asset,
  FeeBumpTransaction,
  Keypair,
  Networks,
  Operation,
  SorobanDataBuilder,
  TransactionBuilder,
  nativeToScVal,
  rpc,
  xdr,
} from '@stellar/stellar-sdk';
import { describe, expect, it } from 'vitest';
import {
  DirectSubmissionAdapter,
  FeeBumpRelayerAdapter,
  HissekiClient,
  HissekiProtocolError,
  InMemoryMockTransport,
  MAX_MILESTONES,
  MAX_MIN_MILESTONE_INTERVAL_SECS,
  hissekiErrorFromMessage,
  OpenZeppelinRelayerAdapter,
  SorobanTransport,
  configureHisseki,
  decodeConfig,
  decodeSeal,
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
import type { PreparedSorobanCall } from '../src/index.js';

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

    const sealing = await api.issueChallenge(workId, { caller: ARTIST });
    const sealed = await api.sealWork(workId, sealing.challenge.challengeId, FINAL_HASH, TIMELAPSE_HASH, {
      artist: ARTIST,
    });
    expect(sealed.seal.milestoneCount).toBe(2);
    expect(sealed.seal.spanSeconds).toBe(86_400 + 30);
    expect(sealed.seal.timelapseHash).toBe(TIMELAPSE_HASH);
    expect(sealed.seal.challengeId).toBe(sealing.challenge.challengeId);
    expect(sealed.seal.challengeCode).toBe(sealing.challenge.code);
    expect(sealed.seal.challengeSalt).toBe(sealing.challenge.salt);
    expect(sealed.seal.challengeIssuedLedger).toBe(sealing.challenge.issuedLedger);
    expect(sealed.seal.challengeIssuedAt).toBe(sealing.challenge.issuedAt);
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
    expect(timeline.seal?.challengeCode).toBe(sealing.challenge.code);
    expect(await api.getConfig()).toEqual({
      admin: 'GADMIN',
      challengeTtlSecs: 1800,
      minMilestoneIntervalSecs: 0,
    });
  });

  it('exposes the same methods as functions after configureHisseki', async () => {
    const transport = new InMemoryMockTransport();
    configureHisseki({ transport });
    const opened = await openWork(ARTIST, { workId: 'fn-1' });
    const challenge = await issueChallenge(opened.work.workId, { caller: ARTIST });
    await recordMilestone(opened.work.workId, challenge.challenge.challengeId, [HASH_A], 'mark', {
      artist: ARTIST,
    });
    const sealing = await issueChallenge(opened.work.workId, { caller: ARTIST });
    await sealWork(opened.work.workId, sealing.challenge.challengeId, FINAL_HASH, undefined, { artist: ARTIST });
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
    await expect(empty.sealWork(emptyId, '1', FINAL_HASH)).rejects.toMatchObject({ code: 'InvalidInput' });
    await expect(empty.sealWork(emptyId, '1', FINAL_HASH, undefined, { artist: ARTIST })).rejects.toMatchObject({
      code: 'NoMilestones',
    });

    await expect(api.sealWork(workId, '1', FINAL_HASH)).rejects.toMatchObject({ code: 'InvalidInput' });
    const sealing = await api.issueChallenge(workId, { caller: ARTIST });
    await api.sealWork(workId, sealing.challenge.challengeId, FINAL_HASH, undefined, { artist: ARTIST });
    await expect(api.issueChallenge(workId, { caller: ARTIST })).rejects.toMatchObject({ code: 'WorkAlreadySealed' });
    await expect(api.sealWork(workId, sealing.challenge.challengeId, HASH_B, undefined, { artist: ARTIST })).rejects.toMatchObject({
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

  it('seals only with the live challenge and copies it onto the seal', async () => {
    const { transport, client: api } = client();
    transport.challengeTtlSecs = 60;
    const workId = (await api.openWork(ARTIST, { workId: 'seal-c1' })).work.workId;
    const opening = await api.issueChallenge(workId, { caller: ARTIST });
    await api.recordMilestone(workId, opening.challenge.challengeId, [HASH_A], 'study', { artist: ARTIST });

    await expect(api.sealWork(workId, opening.challenge.challengeId, FINAL_HASH, undefined, { artist: ARTIST })).rejects.toMatchObject({
      code: 'ChallengeNotFound',
    });
    await expect(api.sealWork(workId, '99', FINAL_HASH, undefined, { artist: ARTIST })).rejects.toMatchObject({
      code: 'ChallengeNotFound',
    });

    const stale = await api.issueChallenge(workId, { caller: ARTIST });
    const live = await api.issueChallenge(workId, { caller: ARTIST });
    await expect(api.sealWork(workId, stale.challenge.challengeId, FINAL_HASH, undefined, { artist: ARTIST })).rejects.toMatchObject({
      code: 'ChallengeNotFound',
    });

    transport.advance(61, 1);
    await expect(api.sealWork(workId, live.challenge.challengeId, FINAL_HASH, undefined, { artist: ARTIST })).rejects.toMatchObject({
      code: 'ChallengeExpired',
    });
    await expect(api.sealWork(workId, live.challenge.challengeId, FINAL_HASH, undefined, { artist: ARTIST })).rejects.toMatchObject({
      code: 'ChallengeExpired',
    });

    const fresh = await api.issueChallenge(workId, { caller: ARTIST });
    transport.advance(60, 1);
    const sealed = await api.sealWork(workId, fresh.challenge.challengeId, FINAL_HASH, undefined, { artist: ARTIST });
    expect(sealed.seal.challengeId).toBe(fresh.challenge.challengeId);
    expect(sealed.seal.challengeCode).toBe(fresh.challenge.code);
    expect(sealed.seal.challengeSalt).toBe(fresh.challenge.salt);
    expect(sealed.seal.challengeIssuedAt).toBe(fresh.challenge.issuedAt);
    const timeline = await api.verify(workId);
    expect(timeline.seal?.challengeCode).toBe(fresh.challenge.code);
    await expect(
      api.recordMilestone(workId, fresh.challenge.challengeId, [HASH_B], 'again', { artist: ARTIST }),
    ).rejects.toMatchObject({ code: 'WorkAlreadySealed' });
  });

  it('enforces minMilestoneIntervalSecs and admin bounds', async () => {
    const transport = new InMemoryMockTransport({ admin: 'GADMIN', minMilestoneIntervalSecs: 100 });
    const api = new HissekiClient({ transport });
    expect(await api.getConfig()).toMatchObject({ minMilestoneIntervalSecs: 100 });
    const workId = (await api.openWork(ARTIST, { workId: 'paced' })).work.workId;
    const first = await api.issueChallenge(workId, { caller: ARTIST });
    const recorded = await api.recordMilestone(workId, first.challenge.challengeId, [HASH_A], 'first', {
      artist: ARTIST,
    });
    const second = await api.issueChallenge(workId, { caller: ARTIST });
    await expect(
      api.recordMilestone(workId, second.challenge.challengeId, [HASH_B], 'early', { artist: ARTIST }),
    ).rejects.toMatchObject({ code: 'MilestoneTooSoon' });
    transport.advance(99, 1);
    await expect(
      api.recordMilestone(workId, second.challenge.challengeId, [HASH_B], 'early', { artist: ARTIST }),
    ).rejects.toMatchObject({ code: 'MilestoneTooSoon' });
    transport.advance(1, 1);
    const accepted = await api.recordMilestone(workId, second.challenge.challengeId, [HASH_B], 'on-time', {
      artist: ARTIST,
    });
    expect(accepted.milestone.timestamp - recorded.milestone.timestamp).toBe(100);

    expect(() => transport.setMinMilestoneInterval(STRANGER, 0)).toThrow(HissekiProtocolError);
    expect(() => transport.setMinMilestoneInterval('GADMIN', -1)).toThrow(HissekiProtocolError);
    expect(() => transport.setMinMilestoneInterval('GADMIN', MAX_MIN_MILESTONE_INTERVAL_SECS + 1)).toThrow(
      HissekiProtocolError,
    );
    transport.setMinMilestoneInterval('GADMIN', 0);
    expect((await api.getConfig()).minMilestoneIntervalSecs).toBe(0);
    const third = await api.issueChallenge(workId, { caller: ARTIST });
    const rapid = await api.recordMilestone(workId, third.challenge.challengeId, [HASH_A], 'rapid', {
      artist: ARTIST,
    });
    expect(rapid.milestone.index).toBe(2);
    expect(hissekiErrorFromMessage('HostError: Error(Contract, #9)')?.code).toBe('MilestoneTooSoon');
  });

  it('seals a 64-milestone work and rejects a 65th record', async () => {
    const { client: api } = client();
    const workId = (await api.openWork(ARTIST, { workId: 'full-archive' })).work.workId;
    for (let index = 0; index < MAX_MILESTONES; index += 1) {
      const challenge = await api.issueChallenge(workId, { caller: ARTIST });
      const recorded = await api.recordMilestone(workId, challenge.challenge.challengeId, [HASH_A], 'step', {
        artist: ARTIST,
      });
      expect(recorded.milestone.index).toBe(index);
    }

    const closing = await api.issueChallenge(workId, { caller: ARTIST });
    await expect(
      api.recordMilestone(workId, closing.challenge.challengeId, [HASH_B], 'overflow', { artist: ARTIST }),
    ).rejects.toMatchObject({ code: 'InvalidInput' });
    expect((await api.verify(workId)).milestoneCount).toBe(MAX_MILESTONES);
    expect((await api.verify(workId)).status).toBe('in_process');

    const sealed = await api.sealWork(workId, closing.challenge.challengeId, FINAL_HASH, undefined, {
      artist: ARTIST,
    });
    expect(sealed.work.status).toBe('sealed');
    expect(sealed.seal.milestoneCount).toBe(MAX_MILESTONES);
    expect(sealed.seal.challengeId).toBe(closing.challenge.challengeId);
    expect(sealed.seal.challengeCode).toBe(closing.challenge.code);
    const timeline = await api.verify(workId);
    expect(timeline.status).toBe('sealed');
    expect(timeline.milestoneCount).toBe(64);
    expect(timeline.seal?.challengeCode).toBe(closing.challenge.code);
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
      challengeId: '3',
      challengeCode: 'HK-ULUF',
      challengeSalt: '0102030405060708090a0b0c0d0e0f10',
      challengeIssuedLedger: 200,
      challengeIssuedAt: 1_700_086_000,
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

  it('decodes a seal record and config, including the closing challenge', () => {
    const salt = new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16]);
    const seal = decodeSeal({
      work_id: `${ARTIST}/piece`,
      final_export_hash: new Uint8Array(32).fill(0x33),
      timelapse_hash: null,
      sealed_ledger: 220,
      sealed_at: 1_700_086_490,
      span_seconds: 86_430,
      milestone_count: 2,
      challenge_id: 3n,
      challenge_code: 'HK-ULUF',
      challenge_salt: salt,
      challenge_issued_ledger: 200,
      challenge_issued_at: 1_700_086_000,
    });
    expect(seal.challengeId).toBe('3');
    expect(seal.challengeCode).toBe('HK-ULUF');
    expect(seal.challengeSalt).toBe('0102030405060708090a0b0c0d0e0f10');
    expect(decodeConfig([ARTIST, 1800, 0])).toEqual({
      admin: ARTIST,
      challengeTtlSecs: 1800,
      minMilestoneIntervalSecs: 0,
    });
    expect(
      decodeConfig({
        admin: ARTIST,
        challenge_ttl_secs: 60,
        min_milestone_interval_secs: 100,
      }),
    ).toEqual({
      admin: ARTIST,
      challengeTtlSecs: 60,
      minMilestoneIntervalSecs: 100,
    });
  });

  it('rejects issueChallenge with the real submission error and never returns a simulated challenge', async () => {
    const artist = Keypair.random().publicKey();
    const workId = `${artist}/sketch`;
    const contractId = 'CADQOBYHA4DQOBYHA4DQOBYHA4DQOBYHA4DQOBYHA4DQOBYHA4DQP5KR';
    const simulatedCode = 'HK-SIM1';
    const confirmedCode = 'HK-REAL';

    function challengeVal(code: string): xdr.ScVal {
      return nativeToScVal({
        challenge_id: 7n,
        work_id: workId,
        code,
        salt: new Uint8Array(16).fill(4),
        issued_ledger: 100,
        issued_at: 1_700_000_000,
        expires_at: 1_700_001_800,
      });
    }

    function simulation(): rpc.Api.SimulateTransactionSuccessResponse {
      return {
        id: 'sim',
        latestLedger: 10,
        events: [],
        _parsed: true,
        minResourceFee: '100',
        transactionData: new SorobanDataBuilder(),
        result: { auth: [], retval: challengeVal(simulatedCode) },
      };
    }

    function transport(options: {
      relayer: { submitSorobanCall: () => Promise<{ hash: string; status: 'pending' | 'error' | 'success' | 'mock'; raw?: unknown }> };
      getTransaction?: () => Promise<rpc.Api.GetTransactionResponse>;
      confirmationAttempts?: number;
    }) {
      return new SorobanTransport({
        contractId,
        network: 'testnet',
        sourceAccount: artist,
        confirmationAttempts: options.confirmationAttempts ?? 1,
        confirmationDelayMs: 0,
        relayer: options.relayer,
        rpc: {
          async getAccount() {
            return { accountId: () => artist, sequenceNumber: () => '1' };
          },
          async simulateTransaction() {
            return simulation();
          },
          getTransaction: options.getTransaction,
        },
      });
    }

    const rpcError = new Error('soroban rpc sendTransaction failed: tx_insufficient_fee');
    const throwing = transport({
      relayer: {
        async submitSorobanCall() {
          throw rpcError;
        },
      },
    });
    await expect(throwing.issueChallenge({ workId, caller: artist })).rejects.toBe(rpcError);

    const statusError = transport({
      relayer: {
        async submitSorobanCall() {
          return {
            hash: 'ab'.repeat(32),
            status: 'error' as const,
            raw: { message: 'tx_bad_seq' },
          };
        },
      },
    });
    await expect(statusError.issueChallenge({ workId, caller: artist })).rejects.toThrow('tx_bad_seq');

    const unconfirmed = transport({
      confirmationAttempts: 2,
      relayer: {
        async submitSorobanCall() {
          return { hash: 'cd'.repeat(32), status: 'pending' as const };
        },
      },
      async getTransaction() {
        return {
          status: rpc.Api.GetTransactionStatus.NOT_FOUND,
          txHash: 'cd'.repeat(32),
          latestLedger: 11,
          latestLedgerCloseTime: 1,
          oldestLedger: 1,
          oldestLedgerCloseTime: 1,
        };
      },
    });
    await expect(unconfirmed.issueChallenge({ workId, caller: artist })).rejects.toThrow(
      /did not yield a confirmed issue_challenge result; refusing a simulated value/,
    );

    const anchored = transport({
      relayer: {
        async submitSorobanCall() {
          return { hash: 'ef'.repeat(32), status: 'pending' as const };
        },
      },
      async getTransaction() {
        return {
          status: rpc.Api.GetTransactionStatus.SUCCESS,
          txHash: 'ef'.repeat(32),
          latestLedger: 12,
          latestLedgerCloseTime: 1,
          oldestLedger: 1,
          oldestLedgerCloseTime: 1,
          ledger: 12,
          createdAt: 1,
          applicationOrder: 1,
          feeBump: false,
          envelopeXdr: {} as rpc.Api.GetSuccessfulTransactionResponse['envelopeXdr'],
          resultXdr: {} as rpc.Api.GetSuccessfulTransactionResponse['resultXdr'],
          resultMetaXdr: {} as rpc.Api.GetSuccessfulTransactionResponse['resultMetaXdr'],
          returnValue: challengeVal(confirmedCode),
          events: { transactionEventsXdr: [], contractEventsXdr: [] },
        };
      },
    });
    const issued = await anchored.issueChallenge({ workId, caller: artist });
    expect(issued.confirmed).toBe(true);
    expect(issued.challenge.code).toBe(confirmedCode);
    expect(issued.challenge.code).not.toBe(simulatedCode);
    expect(issued.txHash).toBe('ef'.repeat(32));
  });
});

describe('external auth signing (authSigner)', () => {
  const contractId = 'CADQOBYHA4DQOBYHA4DQOBYHA4DQOBYHA4DQOBYHA4DQOBYHA4DQP5KR';
  const wallet = 'CAAQCAIBAEAQCAIBAEAQCAIBAEAQCAIBAEAQCAIBAEAQCAIBAEAQC526';
  const source = Keypair.random().publicKey();

  function unsignedEntry(nonce: bigint): xdr.SorobanAuthorizationEntry {
    return new xdr.SorobanAuthorizationEntry({
      credentials: xdr.SorobanCredentials.sorobanCredentialsAddress(
        new xdr.SorobanAddressCredentials({
          address: new Address(wallet).toScAddress(),
          nonce,
          signatureExpirationLedger: 0,
          signature: xdr.ScVal.scvVoid(),
        }),
      ),
      rootInvocation: new xdr.SorobanAuthorizedInvocation({
        function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(
          new xdr.InvokeContractArgs({
            contractAddress: new Address(contractId).toScAddress(),
            functionName: 'open_work',
            args: [],
          }),
        ),
        subInvocations: [],
      }),
    });
  }

  function signedEntry(entry: xdr.SorobanAuthorizationEntry, until: number): xdr.SorobanAuthorizationEntry {
    const creds = entry.credentials;
    if (creds.type !== 'sorobanCredentialsAddress') throw new Error('unexpected credentials');
    const current = creds.value;
    return new xdr.SorobanAuthorizationEntry({
      credentials: xdr.SorobanCredentials.sorobanCredentialsAddress(
        new xdr.SorobanAddressCredentials({
          address: current.address,
          nonce: current.nonce,
          signatureExpirationLedger: until,
          signature: nativeToScVal(new Uint8Array(64).fill(9)),
        }),
      ),
      rootInvocation: entry.rootInvocation,
    });
  }

  function workVal(): xdr.ScVal {
    return nativeToScVal({
      artist: wallet,
      work_id: `${wallet}/sketch`,
      medium: nativeToScVal('digital', { type: 'symbol' }),
      status: [nativeToScVal('InProcess', { type: 'symbol' })],
      opened_ledger: 10,
      opened_at: 1_700_000_000,
      milestone_count: 0,
    });
  }

  function success(fee: string, latestLedger: number, auth: xdr.SorobanAuthorizationEntry[]) {
    return {
      id: 'sim',
      latestLedger,
      events: [],
      _parsed: true as const,
      minResourceFee: fee,
      transactionData: new SorobanDataBuilder().setResourceFee(BigInt(fee)),
      result: { auth, retval: workVal() },
    } satisfies rpc.Api.SimulateTransactionSuccessResponse;
  }

  function setup(options: {
    authSigner?: (entries: xdr.SorobanAuthorizationEntry[], ctx: { validUntilLedger: number; networkPassphrase: string }) => Promise<xdr.SorobanAuthorizationEntry[]>;
    enforced?: rpc.Api.SimulateTransactionResponse;
    signerSecret?: string;
  }) {
    const simulations: { tx: import('@stellar/stellar-sdk').Transaction; authMode?: string }[] = [];
    const submitted: PreparedSorobanCall[] = [];
    const transport = new SorobanTransport({
      contractId,
      network: 'testnet',
      sourceAccount: source,
      confirmationAttempts: 0,
      signerSecret: options.signerSecret,
      authSigner: options.authSigner,
      relayer: {
        async submitSorobanCall(prepared) {
          submitted.push(prepared);
          return { hash: 'ab'.repeat(32), status: 'pending' };
        },
      },
      rpc: {
        async getAccount() {
          return { accountId: () => source, sequenceNumber: () => '41' };
        },
        async simulateTransaction(tx, _resources, authMode) {
          simulations.push({ tx, authMode });
          if (simulations.length === 1) return success('1000', 500, [unsignedEntry(7n)]);
          return options.enforced ?? success('5000', 501, []);
        },
      },
    });
    return { transport, simulations, submitted };
  }

  it('signs through the callback, re-simulates in enforcing mode, and submits the signed entries', async () => {
    let seen: { count: number; ctx: { validUntilLedger: number; networkPassphrase: string } } | undefined;
    const { transport, simulations, submitted } = setup({
      async authSigner(entries, ctx) {
        seen = { count: entries.length, ctx };
        return entries.map((entry) => signedEntry(entry, ctx.validUntilLedger));
      },
    });

    const opened = await transport.openWork({ artist: wallet, workId: 'sketch', medium: 'digital' });
    expect(opened.work.artist).toBe(wallet);
    expect(seen).toEqual({ count: 1, ctx: { validUntilLedger: 620, networkPassphrase: Networks.TESTNET } });

    expect(simulations).toHaveLength(2);
    expect(simulations[0]?.authMode).toBeUndefined();
    expect(simulations[1]?.authMode).toBe('enforce');
    const resimulated = simulations[1]?.tx.operations[0];
    expect(resimulated?.type).toBe('invokeHostFunction');
    if (resimulated?.type !== 'invokeHostFunction') throw new Error('unreachable');
    expect(resimulated.auth).toHaveLength(1);

    expect(submitted).toHaveLength(1);
    const call = submitted[0]!;
    const auth = (call.authXdr ?? []).map((raw) => xdr.SorobanAuthorizationEntry.fromXDR(raw, 'base64'));
    expect(auth).toHaveLength(1);
    const creds = auth[0]!.credentials;
    if (creds.type !== 'sorobanCredentialsAddress') throw new Error('unexpected credentials');
    expect(creds.value.signatureExpirationLedger).toBe(620);

    // The envelope takes its resources from the enforcing simulation and keeps
    // the source sequence + 1, even though the call was built twice.
    const envelope = TransactionBuilder.fromXDR(call.transactionXdr!, Networks.TESTNET);
    if (envelope instanceof FeeBumpTransaction) throw new Error('unexpected fee bump');
    expect(envelope.fee).toBe('5100');
    expect(envelope.sequence).toBe('42');
  });

  it('prefers a per-call authSigner over the client signerSecret', async () => {
    let calls = 0;
    const { transport, submitted } = setup({ signerSecret: Keypair.random().secret() });
    await transport.openWork({
      artist: wallet,
      workId: 'sketch',
      medium: 'digital',
      async authSigner(entries, ctx) {
        calls += 1;
        return entries.map((entry) => signedEntry(entry, ctx.validUntilLedger));
      },
    });
    expect(calls).toBe(1);
    expect(submitted).toHaveLength(1);
  });

  it('refuses a callback that drops or adds entries, before submitting', async () => {
    const { transport, simulations, submitted } = setup({
      async authSigner() {
        return [];
      },
    });
    await expect(transport.openWork({ artist: wallet, workId: 'sketch', medium: 'digital' })).rejects.toThrow(
      /authSigner must return 1 entries/,
    );
    expect(simulations).toHaveLength(1);
    expect(submitted).toHaveLength(0);
  });

  it('surfaces an enforcing-simulation failure as a protocol error and does not submit', async () => {
    const { transport, submitted } = setup({
      async authSigner(entries, ctx) {
        return entries.map((entry) => signedEntry(entry, ctx.validUntilLedger));
      },
      enforced: {
        id: 'sim',
        latestLedger: 501,
        events: [],
        _parsed: true,
        error: 'HostError: Error(Contract, #4)',
      },
    });
    await expect(transport.openWork({ artist: wallet, workId: 'sketch', medium: 'digital' })).rejects.toMatchObject({
      code: 'Unauthorized',
    });
    expect(submitted).toHaveLength(0);
  });

  it('propagates a rejection from the signer unchanged', async () => {
    const cancelled = new Error('The user cancelled the passkey prompt');
    const { transport, submitted } = setup({
      async authSigner() {
        throw cancelled;
      },
    });
    await expect(transport.openWork({ artist: wallet, workId: 'sketch', medium: 'digital' })).rejects.toBe(cancelled);
    expect(submitted).toHaveLength(0);
  });

  it('passes authSigner from HissekiClient config through to the transport', async () => {
    let calls = 0;
    const client = new HissekiClient({
      contractId,
      network: 'testnet',
      async authSigner(entries) {
        calls += 1;
        return entries;
      },
      relayer: {
        async submitSorobanCall() {
          return { hash: 'cd'.repeat(32), status: 'pending' };
        },
      },
    });
    const transport = client.transport as SorobanTransport;
    expect(transport).toBeInstanceOf(SorobanTransport);
    // Reach the private field through the public signing path: an unresolvable
    // RPC fails before signing, so assert on the stored default instead.
    expect((transport as unknown as { authSigner?: unknown }).authSigner).toBeTypeOf('function');
    expect(calls).toBe(0);
  });
});

describe('OpenZeppelin Channels response envelope', () => {
  const prepared: PreparedSorobanCall = {
    method: 'open_work',
    contractId: 'C'.repeat(56),
    network: 'testnet',
    networkPassphrase: Networks.TESTNET,
    rpcUrl: 'https://soroban-testnet.stellar.org',
    funcXdr: 'FUNC',
    authXdr: ['AUTH'],
  };

  function adapter(status: number, body: unknown) {
    return new OpenZeppelinRelayerAdapter({
      apiKey: 'test-key',
      fetchImpl: async () => new Response(JSON.stringify(body), { status }),
    });
  }

  it('reads hash and status from { success, data }', async () => {
    const result = await adapter(200, {
      success: true,
      data: { hash: 'ef'.repeat(32), status: 'confirmed', transactionId: 'tx-1' },
    }).submitSorobanCall(prepared);
    expect(result.hash).toBe('ef'.repeat(32));
    expect(result.status).toBe('success');
  });

  it('rejects success: false and maps a Hisseki contract error from the details', async () => {
    await expect(
      adapter(200, {
        success: false,
        error: 'Relayer execution failed',
        data: { details: { message: 'HostError: Error(Contract, #3)' } },
      }).submitSorobanCall(prepared),
    ).rejects.toMatchObject({ code: 'WorkAlreadySealed' });
    await expect(
      adapter(400, { success: false, error: 'Invalid `func` or `auth` encoding' }).submitSorobanCall(prepared),
    ).rejects.toThrow(/HTTP 400/);
  });
});
