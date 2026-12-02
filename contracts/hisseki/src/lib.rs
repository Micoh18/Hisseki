//! Hisseki (筆跡) — proof of human creative process on Stellar.
//!
//! An artist opens a work, receives ledger-anchored `HK-XXXX` challenges,
//! records SHA-256 evidence for each milestone, and seals the work. Anyone
//! can `verify` the timeline without a wallet. Records are `InProcess` or
//! `Sealed` and are never deleted.

#![no_std]

use soroban_sdk::{
    contract, contracterror, contractevent, contractimpl, contractmeta, contracttype,
    panic_with_error, Address, Bytes, BytesN, Env, String, Symbol, Vec,
};

const CHALLENGE_DOMAIN: &[u8] = b"HISSEKI/CHALLENGE/v1";
pub(crate) const CHALLENGE_ALPHABET: &[u8; 32] = b"23456789ABCDEFGHJKLMNPQRSTUVWXYZ";

pub(crate) const MIN_CHALLENGE_TTL_SECS: u64 = 60;
pub(crate) const MAX_CHALLENGE_TTL_SECS: u64 = 7_200;
pub(crate) const MAX_WORK_ID_BYTES: u32 = 64;
pub(crate) const MAX_LABEL_BYTES: u32 = 64;
pub(crate) const MIN_EVIDENCE_HASHES: u32 = 1;
pub(crate) const MAX_EVIDENCE_HASHES: u32 = 8;
pub(crate) const MAX_MILESTONES: u32 = 64;
pub(crate) const MIN_MILESTONES_TO_SEAL: u32 = 1;

/// ~5s ledger close. Used only to size temporary-entry TTL, not validity.
const LEDGER_APPROX_SECS: u64 = 5;
const DAY_IN_LEDGERS: u32 = 17_280;
const TTL_THRESHOLD: u32 = 30 * DAY_IN_LEDGERS;
const TTL_EXTEND_TO: u32 = 120 * DAY_IN_LEDGERS;

contractmeta!(key = "title", val = "Hisseki");
contractmeta!(
    key = "description",
    val = "Proof of human creative process on Stellar"
);

#[contract]
pub struct HissekiContract;

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum HissekiError {
    WorkAlreadyExists = 1,
    WorkNotFound = 2,
    WorkAlreadySealed = 3,
    Unauthorized = 4,
    ChallengeNotFound = 5,
    ChallengeExpired = 6,
    InvalidInput = 7,
    NoMilestones = 8,
}

/// Instance keys (`Admin`, `ChallengeTtlSecs`, `WorkCounter`, `ChallengeNonce`),
/// persistent keys (`Work`, `Milestone`), and temporary keys (`ActiveChallenge`).
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum DataKey {
    Admin,
    ChallengeTtlSecs,
    WorkCounter,
    ChallengeNonce,
    Work(String),
    Milestone(String, u32),
    ActiveChallenge(String, u64),
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum WorkStatus {
    InProcess,
    Sealed,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Work {
    pub artist: Address,
    pub work_id: String,
    pub medium: Symbol,
    pub status: WorkStatus,
    pub opened_ledger: u32,
    pub opened_at: u64,
    pub milestone_count: u32,
    pub final_export_hash: Option<BytesN<32>>,
    pub timelapse_hash: Option<BytesN<32>>,
    pub sealed_ledger: Option<u32>,
    pub sealed_at: Option<u64>,
    pub span_seconds: Option<u64>,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Challenge {
    pub challenge_id: u64,
    pub work_id: String,
    pub code: String,
    pub issued_ledger: u32,
    pub issued_at: u64,
    pub expires_at: u64,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Milestone {
    pub index: u32,
    pub work_id: String,
    pub challenge_id: u64,
    pub challenge_code: String,
    pub challenge_issued_ledger: u32,
    pub challenge_issued_at: u64,
    pub ledger: u32,
    pub timestamp: u64,
    pub evidence_hashes: Vec<BytesN<32>>,
    pub label: String,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct SealRecord {
    pub work_id: String,
    pub final_export_hash: BytesN<32>,
    pub timelapse_hash: Option<BytesN<32>>,
    pub sealed_ledger: u32,
    pub sealed_at: u64,
    pub span_seconds: u64,
    pub milestone_count: u32,
}

/// `Option<SealRecord>` is not a supported contract type (custom UDTs do not
/// implement the `From` conversion `Option` requires). `SealState` is the
/// on-chain equivalent: absent or present.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum SealState {
    Unsealed,
    Sealed(SealRecord),
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct VerificationBundle {
    pub work: Work,
    pub milestones: Vec<Milestone>,
    pub seal: SealState,
    pub span_seconds: u64,
    pub milestone_count: u32,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct WorkOpened {
    #[topic]
    pub work_id: String,
    pub artist: Address,
    pub medium: Symbol,
    pub opened_ledger: u32,
    pub opened_at: u64,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct ChallengeIssued {
    #[topic]
    pub work_id: String,
    pub challenge_id: u64,
    pub code: String,
    pub issued_ledger: u32,
    pub issued_at: u64,
    pub expires_at: u64,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct MilestoneRecorded {
    #[topic]
    pub work_id: String,
    pub index: u32,
    pub challenge_id: u64,
    pub challenge_code: String,
    pub ledger: u32,
    pub timestamp: u64,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct WorkSealed {
    #[topic]
    pub work_id: String,
    pub final_export_hash: BytesN<32>,
    pub sealed_ledger: u32,
    pub sealed_at: u64,
    pub span_seconds: u64,
    pub milestone_count: u32,
}

#[contractimpl]
impl HissekiContract {
    /// One-shot initializer. Runs only at deployment, so the admin and TTL
    /// cannot be front-run by a separate `initialize` call.
    pub fn __constructor(env: Env, admin: Address, challenge_ttl_secs: u64) {
        if !ttl_in_bounds(challenge_ttl_secs) {
            panic_with_error!(&env, HissekiError::InvalidInput);
        }
        let instance = env.storage().instance();
        instance.set(&DataKey::Admin, &admin);
        instance.set(&DataKey::ChallengeTtlSecs, &challenge_ttl_secs);
        instance.set(&DataKey::WorkCounter, &0u64);
        instance.set(&DataKey::ChallengeNonce, &1u64);
        extend_instance(&env);
    }

    pub fn open_work(
        env: Env,
        artist: Address,
        work_id: String,
        medium: Symbol,
    ) -> Result<Work, HissekiError> {
        validate_work_id(&work_id)?;
        artist.require_auth();

        let key = DataKey::Work(work_id.clone());
        if env.storage().persistent().has(&key) {
            return Err(HissekiError::WorkAlreadyExists);
        }

        let work = Work {
            artist: artist.clone(),
            work_id: work_id.clone(),
            medium: medium.clone(),
            status: WorkStatus::InProcess,
            opened_ledger: env.ledger().sequence(),
            opened_at: env.ledger().timestamp(),
            milestone_count: 0,
            final_export_hash: None,
            timelapse_hash: None,
            sealed_ledger: None,
            sealed_at: None,
            span_seconds: None,
        };
        save_work(&env, &work);
        bump_work_counter(&env);
        extend_instance(&env);

        WorkOpened {
            work_id,
            artist,
            medium,
            opened_ledger: work.opened_ledger,
            opened_at: work.opened_at,
        }
        .publish(&env);

        Ok(work)
    }

    /// Artist or protocol admin (relayer) may mint a single-use challenge.
    pub fn issue_challenge(
        env: Env,
        work_id: String,
        caller: Address,
    ) -> Result<Challenge, HissekiError> {
        validate_work_id(&work_id)?;
        caller.require_auth();

        let work = load_work(&env, &work_id)?;
        if work.status != WorkStatus::InProcess {
            return Err(HissekiError::WorkAlreadySealed);
        }
        let admin = load_admin(&env);
        if caller != work.artist && caller != admin {
            return Err(HissekiError::Unauthorized);
        }
        if work.milestone_count >= MAX_MILESTONES {
            return Err(HissekiError::InvalidInput);
        }

        let ttl = load_ttl(&env);
        let challenge_id = take_nonce(&env);
        let issued_ledger = env.ledger().sequence();
        let issued_at = env.ledger().timestamp();
        let code = derive_challenge_code(
            &env,
            &work_id,
            issued_ledger,
            issued_at,
            challenge_id,
            &env.current_contract_address(),
        );
        let challenge = Challenge {
            challenge_id,
            work_id: work_id.clone(),
            code: code.clone(),
            issued_ledger,
            issued_at,
            expires_at: issued_at.saturating_add(ttl),
        };

        let key = DataKey::ActiveChallenge(work_id.clone(), challenge_id);
        env.storage().temporary().set(&key, &challenge);
        let live_ledgers = challenge_ttl_ledgers(ttl);
        env.storage()
            .temporary()
            .extend_ttl(&key, live_ledgers, live_ledgers);
        extend_instance(&env);

        ChallengeIssued {
            work_id,
            challenge_id,
            code,
            issued_ledger,
            issued_at,
            expires_at: challenge.expires_at,
        }
        .publish(&env);

        Ok(challenge)
    }

    pub fn record_milestone(
        env: Env,
        work_id: String,
        challenge_id: u64,
        evidence_hashes: Vec<BytesN<32>>,
        label: String,
    ) -> Result<Milestone, HissekiError> {
        validate_work_id(&work_id)?;
        validate_label(&label)?;
        validate_evidence(&evidence_hashes)?;

        let mut work = load_work(&env, &work_id)?;
        work.artist.require_auth();
        if work.status != WorkStatus::InProcess {
            return Err(HissekiError::WorkAlreadySealed);
        }
        if work.milestone_count >= MAX_MILESTONES {
            return Err(HissekiError::InvalidInput);
        }

        let key = DataKey::ActiveChallenge(work_id.clone(), challenge_id);
        let challenge: Challenge = env
            .storage()
            .temporary()
            .get(&key)
            .ok_or(HissekiError::ChallengeNotFound)?;
        if env.ledger().timestamp() >= challenge.expires_at {
            return Err(HissekiError::ChallengeExpired);
        }

        // Single-use: drop the temporary entry before writing the permanent trail.
        env.storage().temporary().remove(&key);

        let index = work.milestone_count;
        let milestone = Milestone {
            index,
            work_id: work_id.clone(),
            challenge_id,
            challenge_code: challenge.code.clone(),
            challenge_issued_ledger: challenge.issued_ledger,
            challenge_issued_at: challenge.issued_at,
            ledger: env.ledger().sequence(),
            timestamp: env.ledger().timestamp(),
            evidence_hashes,
            label,
        };
        let milestone_key = DataKey::Milestone(work_id.clone(), index);
        env.storage().persistent().set(&milestone_key, &milestone);
        env.storage()
            .persistent()
            .extend_ttl(&milestone_key, TTL_THRESHOLD, TTL_EXTEND_TO);

        work.milestone_count = index.saturating_add(1);
        save_work(&env, &work);
        extend_instance(&env);

        MilestoneRecorded {
            work_id,
            index,
            challenge_id,
            challenge_code: challenge.code,
            ledger: milestone.ledger,
            timestamp: milestone.timestamp,
        }
        .publish(&env);

        Ok(milestone)
    }

    pub fn seal_work(
        env: Env,
        work_id: String,
        final_export_hash: BytesN<32>,
        timelapse_hash: Option<BytesN<32>>,
    ) -> Result<SealRecord, HissekiError> {
        validate_work_id(&work_id)?;
        let mut work = load_work(&env, &work_id)?;
        work.artist.require_auth();
        if work.status != WorkStatus::InProcess {
            return Err(HissekiError::WorkAlreadySealed);
        }
        if work.milestone_count < MIN_MILESTONES_TO_SEAL {
            return Err(HissekiError::NoMilestones);
        }

        let first = load_milestone(&env, &work_id, 0)?;
        let sealed_at = env.ledger().timestamp();
        let sealed_ledger = env.ledger().sequence();
        let span_seconds = sealed_at.saturating_sub(first.timestamp);

        work.status = WorkStatus::Sealed;
        work.final_export_hash = Some(final_export_hash.clone());
        work.timelapse_hash = timelapse_hash.clone();
        work.sealed_ledger = Some(sealed_ledger);
        work.sealed_at = Some(sealed_at);
        work.span_seconds = Some(span_seconds);
        save_work(&env, &work);
        extend_instance(&env);

        let seal = SealRecord {
            work_id: work_id.clone(),
            final_export_hash: final_export_hash.clone(),
            timelapse_hash,
            sealed_ledger,
            sealed_at,
            span_seconds,
            milestone_count: work.milestone_count,
        };

        WorkSealed {
            work_id,
            final_export_hash,
            sealed_ledger,
            sealed_at,
            span_seconds,
            milestone_count: work.milestone_count,
        }
        .publish(&env);

        Ok(seal)
    }

    /// Public, walletless read of the full audit trail.
    pub fn verify(env: Env, work_id: String) -> Result<VerificationBundle, HissekiError> {
        validate_work_id(&work_id)?;
        let work = load_work(&env, &work_id)?;
        let mut milestones = Vec::new(&env);
        for index in 0..work.milestone_count {
            milestones.push_back(load_milestone(&env, &work_id, index)?);
        }

        let span_seconds = if let Some(sealed_span) = work.span_seconds {
            sealed_span
        } else if work.milestone_count == 0 {
            0
        } else {
            let first = milestones.get(0).unwrap();
            let last = milestones.get(work.milestone_count - 1).unwrap();
            last.timestamp.saturating_sub(first.timestamp)
        };

        let seal = match work.status {
            WorkStatus::Sealed => SealState::Sealed(SealRecord {
                work_id: work.work_id.clone(),
                final_export_hash: work.final_export_hash.clone().unwrap(),
                timelapse_hash: work.timelapse_hash.clone(),
                sealed_ledger: work.sealed_ledger.unwrap(),
                sealed_at: work.sealed_at.unwrap(),
                span_seconds,
                milestone_count: work.milestone_count,
            }),
            WorkStatus::InProcess => SealState::Unsealed,
        };

        Ok(VerificationBundle {
            milestone_count: work.milestone_count,
            work,
            milestones,
            seal,
            span_seconds,
        })
    }

    pub fn set_challenge_ttl(env: Env, new_ttl_secs: u64) -> Result<(), HissekiError> {
        let admin = load_admin(&env);
        admin.require_auth();
        if !ttl_in_bounds(new_ttl_secs) {
            return Err(HissekiError::InvalidInput);
        }
        env.storage()
            .instance()
            .set(&DataKey::ChallengeTtlSecs, &new_ttl_secs);
        extend_instance(&env);
        Ok(())
    }
}

fn ttl_in_bounds(ttl_secs: u64) -> bool {
    (MIN_CHALLENGE_TTL_SECS..=MAX_CHALLENGE_TTL_SECS).contains(&ttl_secs)
}

fn validate_work_id(work_id: &String) -> Result<(), HissekiError> {
    let len = work_id.len();
    if len == 0 || len > MAX_WORK_ID_BYTES {
        return Err(HissekiError::InvalidInput);
    }
    Ok(())
}

fn validate_label(label: &String) -> Result<(), HissekiError> {
    if label.len() > MAX_LABEL_BYTES {
        return Err(HissekiError::InvalidInput);
    }
    Ok(())
}

fn validate_evidence(hashes: &Vec<BytesN<32>>) -> Result<(), HissekiError> {
    let len = hashes.len();
    if len < MIN_EVIDENCE_HASHES || len > MAX_EVIDENCE_HASHES {
        return Err(HissekiError::InvalidInput);
    }
    Ok(())
}

fn extend_instance(env: &Env) {
    env.storage()
        .instance()
        .extend_ttl(TTL_THRESHOLD, TTL_EXTEND_TO);
}

fn challenge_ttl_ledgers(ttl_secs: u64) -> u32 {
    let ledgers = ttl_secs.div_ceil(LEDGER_APPROX_SECS).saturating_add(1);
    u32::try_from(ledgers).unwrap_or(u32::MAX).max(1)
}

fn load_admin(env: &Env) -> Address {
    env.storage().instance().get(&DataKey::Admin).unwrap()
}

fn load_ttl(env: &Env) -> u64 {
    env.storage()
        .instance()
        .get(&DataKey::ChallengeTtlSecs)
        .unwrap()
}

fn bump_work_counter(env: &Env) {
    let current: u64 = env
        .storage()
        .instance()
        .get(&DataKey::WorkCounter)
        .unwrap_or(0);
    env.storage()
        .instance()
        .set(&DataKey::WorkCounter, &current.saturating_add(1));
}

fn take_nonce(env: &Env) -> u64 {
    let current: u64 = env
        .storage()
        .instance()
        .get(&DataKey::ChallengeNonce)
        .unwrap();
    env.storage()
        .instance()
        .set(&DataKey::ChallengeNonce, &current.saturating_add(1));
    current
}

fn load_work(env: &Env, work_id: &String) -> Result<Work, HissekiError> {
    env.storage()
        .persistent()
        .get(&DataKey::Work(work_id.clone()))
        .ok_or(HissekiError::WorkNotFound)
}

fn save_work(env: &Env, work: &Work) {
    let key = DataKey::Work(work.work_id.clone());
    env.storage().persistent().set(&key, work);
    env.storage()
        .persistent()
        .extend_ttl(&key, TTL_THRESHOLD, TTL_EXTEND_TO);
}

fn load_milestone(env: &Env, work_id: &String, index: u32) -> Result<Milestone, HissekiError> {
    env.storage()
        .persistent()
        .get(&DataKey::Milestone(work_id.clone(), index))
        .ok_or(HissekiError::WorkNotFound)
}

fn append_u32(env: &Env, buf: &mut Bytes, value: u32) {
    buf.append(&Bytes::from_array(env, &value.to_be_bytes()));
}

fn append_u64(env: &Env, buf: &mut Bytes, value: u64) {
    buf.append(&Bytes::from_array(env, &value.to_be_bytes()));
}

fn append_lp_raw(env: &Env, buf: &mut Bytes, raw: &Bytes) {
    append_u32(env, buf, raw.len());
    buf.append(raw);
}

fn append_lp_slice(env: &Env, buf: &mut Bytes, raw: &[u8]) {
    append_lp_raw(env, buf, &Bytes::from_slice(env, raw));
}

fn append_lp_string(env: &Env, buf: &mut Bytes, value: &String) {
    append_lp_raw(env, buf, &value.to_bytes());
}

/// `HK-XXXX` from SHA-256 over the canonical preimage. Never uses `env.prng()`.
///
/// Preimage (big-endian, each byte string length-prefixed with a u32):
/// `domain || work_id || ledger_sequence || ledger_timestamp || nonce || contract_address`
///
/// The four characters are `ALPHABET[digest[i] & 31]` for `i` in `0..4`.
/// Alphabet is the 32-character unambiguous set (no `0`, `O`, `1`, `I`).
pub(crate) fn derive_challenge_code(
    env: &Env,
    work_id: &String,
    ledger_sequence: u32,
    ledger_timestamp: u64,
    nonce: u64,
    contract_address: &Address,
) -> String {
    let mut preimage = Bytes::new(env);
    append_lp_slice(env, &mut preimage, CHALLENGE_DOMAIN);
    append_lp_string(env, &mut preimage, work_id);
    append_u32(env, &mut preimage, ledger_sequence);
    append_u64(env, &mut preimage, ledger_timestamp);
    append_u64(env, &mut preimage, nonce);
    append_lp_string(env, &mut preimage, &contract_address.to_string());

    let digest = env.crypto().sha256(&preimage);
    code_from_digest(env, &digest)
}

fn code_from_digest(env: &Env, digest: &soroban_sdk::crypto::Hash<32>) -> String {
    code_from_bytes(env, &digest.to_array())
}

pub(crate) fn code_from_bytes(env: &Env, bytes: &[u8; 32]) -> String {
    let mut chars = [0u8; 7];
    chars[0] = b'H';
    chars[1] = b'K';
    chars[2] = b'-';
    for i in 0..4 {
        let idx = (bytes[i] & 31) as usize;
        chars[3 + i] = CHALLENGE_ALPHABET[idx];
    }
    String::from(&Bytes::from_array(env, &chars))
}

#[cfg(test)]
mod test;
