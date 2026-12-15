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

const CHALLENGE_DOMAIN: &[u8] = b"HISSEKI/CHALLENGE/v2";
pub(crate) const CHALLENGE_ALPHABET: &[u8; 32] = b"23456789ABCDEFGHJKLMNPQRSTUVWXYZ";

pub(crate) const MIN_CHALLENGE_TTL_SECS: u64 = 60;
pub(crate) const MAX_CHALLENGE_TTL_SECS: u64 = 7_200;
/// Local slug supplied to `open_work`. The stored id is `artist/slug`.
pub(crate) const MAX_SLUG_BYTES: u32 = 64;
/// `strkey` (56) + `/` + slug (64) = 121. 128 leaves a little room.
pub(crate) const MAX_CANONICAL_WORK_ID_BYTES: u32 = 128;
pub(crate) const MAX_LABEL_BYTES: u32 = 64;
pub(crate) const MIN_EVIDENCE_HASHES: u32 = 1;
pub(crate) const MAX_EVIDENCE_HASHES: u32 = 8;
pub(crate) const MAX_MILESTONES: u32 = 64;
pub(crate) const MIN_MILESTONES_TO_SEAL: u32 = 1;
/// Upper bound for the admin-configured gap between milestones. 7 days.
/// `0` is allowed and disables the gap (demo and test mode).
pub(crate) const MAX_MIN_MILESTONE_INTERVAL_SECS: u64 = 604_800;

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
    /// `record_milestone` arrived before `min_milestone_interval_secs` elapsed.
    MilestoneTooSoon = 9,
}

/// Instance keys (`Admin`, `ChallengeTtlSecs`, `MinMilestoneIntervalSecs`,
/// `WorkCounter`, `ChallengeNonce`), persistent keys (`Work`, `Milestone`),
/// and temporary keys (`ActiveChallenge`).
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum DataKey {
    Admin,
    ChallengeTtlSecs,
    MinMilestoneIntervalSecs,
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
    /// The one live challenge for this work, if any. Replaced on the next issue.
    pub active_challenge_id: Option<u64>,
    pub final_export_hash: Option<BytesN<32>>,
    pub timelapse_hash: Option<BytesN<32>>,
    pub sealed_ledger: Option<u32>,
    pub sealed_at: Option<u64>,
    pub span_seconds: Option<u64>,
    /// Closing challenge consumed by `seal_work`. Set only once the work is sealed.
    pub seal_challenge_id: Option<u64>,
    pub seal_challenge_code: Option<String>,
    pub seal_challenge_salt: Option<BytesN<16>>,
    pub seal_challenge_issued_ledger: Option<u32>,
    pub seal_challenge_issued_at: Option<u64>,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Challenge {
    pub challenge_id: u64,
    pub work_id: String,
    pub code: String,
    /// 16 bytes from `env.prng()`, published so the code stays reproducible.
    pub salt: BytesN<16>,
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
    pub salt: BytesN<16>,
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
    /// Live challenge consumed by this seal. Binds the final export to one ledger challenge.
    pub challenge_id: u64,
    pub challenge_code: String,
    pub challenge_salt: BytesN<16>,
    pub challenge_issued_ledger: u32,
    pub challenge_issued_at: u64,
}

/// Read-only view of the values set at deploy and by the admin setters.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Config {
    pub admin: Address,
    pub challenge_ttl_secs: u64,
    pub min_milestone_interval_secs: u64,
}

/// `Option<SealRecord>` is not a supported contract type (custom UDTs do not
/// implement the `From` conversion `Option` requires). `SealState` is the
/// on-chain equivalent: absent or present.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
#[allow(clippy::large_enum_variant)]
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
    pub salt: BytesN<16>,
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
    pub salt: BytesN<16>,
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
    /// Closing challenge consumed by this seal.
    pub challenge_id: u64,
    pub challenge_code: String,
}

#[contractimpl]
impl HissekiContract {
    /// One-shot initializer. Runs only at deployment, so the admin, challenge
    /// TTL, and milestone interval cannot be front-run by a separate `initialize`.
    pub fn __constructor(
        env: Env,
        admin: Address,
        challenge_ttl_secs: u64,
        min_milestone_interval_secs: u64,
    ) {
        if !ttl_in_bounds(challenge_ttl_secs) || !interval_in_bounds(min_milestone_interval_secs) {
            panic_with_error!(&env, HissekiError::InvalidInput);
        }
        let instance = env.storage().instance();
        instance.set(&DataKey::Admin, &admin);
        instance.set(&DataKey::ChallengeTtlSecs, &challenge_ttl_secs);
        instance.set(
            &DataKey::MinMilestoneIntervalSecs,
            &min_milestone_interval_secs,
        );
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
        // `work_id` is the artist's local slug. The stored key is `artist/slug`,
        // so a third party cannot occupy a human-readable id.
        validate_slug(&work_id)?;
        if medium == Symbol::new(&env, "") {
            return Err(HissekiError::InvalidInput);
        }
        artist.require_auth();

        let canonical = canonical_work_id(&env, &artist, &work_id)?;
        let key = DataKey::Work(canonical.clone());
        if env.storage().persistent().has(&key) {
            return Err(HissekiError::WorkAlreadyExists);
        }

        let work = Work {
            artist: artist.clone(),
            work_id: canonical.clone(),
            medium: medium.clone(),
            status: WorkStatus::InProcess,
            opened_ledger: env.ledger().sequence(),
            opened_at: env.ledger().timestamp(),
            milestone_count: 0,
            active_challenge_id: None,
            final_export_hash: None,
            timelapse_hash: None,
            sealed_ledger: None,
            sealed_at: None,
            span_seconds: None,
            seal_challenge_id: None,
            seal_challenge_code: None,
            seal_challenge_salt: None,
            seal_challenge_issued_ledger: None,
            seal_challenge_issued_at: None,
        };
        save_work(&env, &work);
        bump_work_counter(&env);
        extend_instance(&env);

        WorkOpened {
            work_id: canonical,
            artist,
            medium,
            opened_ledger: work.opened_ledger,
            opened_at: work.opened_at,
        }
        .publish(&env);

        Ok(work)
    }

    /// Artist or protocol admin (relayer) may mint a single-use challenge.
    /// A work holds at most one live challenge. Issuing again drops the previous
    /// one, so an artist can request a fresh code without waiting out the TTL
    /// and cannot grind several codes in parallel.
    pub fn issue_challenge(
        env: Env,
        work_id: String,
        caller: Address,
    ) -> Result<Challenge, HissekiError> {
        validate_canonical_work_id(&work_id)?;
        caller.require_auth();

        let mut work = load_work(&env, &work_id)?;
        if work.status != WorkStatus::InProcess {
            return Err(HissekiError::WorkAlreadySealed);
        }
        let admin = load_admin(&env);
        if caller != work.artist && caller != admin {
            return Err(HissekiError::Unauthorized);
        }
        // The 64-milestone cap lives in `record_milestone` only. A full archive
        // still needs one live challenge so `seal_work` can close it.

        invalidate_active_challenge(&env, &work_id, work.active_challenge_id);

        let ttl = load_ttl(&env);
        let challenge_id = take_nonce(&env);
        let issued_ledger = env.ledger().sequence();
        let issued_at = env.ledger().timestamp();
        // Host-seeded per invocation. Published on the challenge, so anyone can
        // recompute `HK-XXXX` without predicting it before inclusion.
        let salt_bytes: [u8; 16] = env.prng().gen();
        let salt = BytesN::from_array(&env, &salt_bytes);
        let code = derive_challenge_code(
            &env,
            &ChallengeParts {
                work_id: &work_id,
                ledger_sequence: issued_ledger,
                ledger_timestamp: issued_at,
                nonce: challenge_id,
                salt: &salt,
                contract_address: &env.current_contract_address(),
            },
        );
        let challenge = Challenge {
            challenge_id,
            work_id: work_id.clone(),
            code: code.clone(),
            salt: salt.clone(),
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

        work.active_challenge_id = Some(challenge_id);
        save_work(&env, &work);
        extend_instance(&env);

        ChallengeIssued {
            work_id,
            challenge_id,
            code,
            salt,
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
        validate_canonical_work_id(&work_id)?;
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
        if work.active_challenge_id != Some(challenge_id) {
            return Err(HissekiError::ChallengeNotFound);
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

        // Checked before the challenge is consumed, so a too-soon attempt can be retried.
        if work.milestone_count > 0 {
            let min_interval = load_min_interval(&env);
            if min_interval > 0 {
                let prev = load_milestone(&env, &work_id, work.milestone_count - 1)?;
                let earliest = prev.timestamp.saturating_add(min_interval);
                if env.ledger().timestamp() < earliest {
                    return Err(HissekiError::MilestoneTooSoon);
                }
            }
        }

        // Single-use: drop the temporary entry before writing the permanent trail.
        env.storage().temporary().remove(&key);

        let index = work.milestone_count;
        let milestone = Milestone {
            index,
            work_id: work_id.clone(),
            challenge_id,
            challenge_code: challenge.code.clone(),
            salt: challenge.salt.clone(),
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
        work.active_challenge_id = None;
        save_work(&env, &work);
        extend_instance(&env);

        MilestoneRecorded {
            work_id,
            index,
            challenge_id,
            challenge_code: challenge.code,
            salt: challenge.salt,
            ledger: milestone.ledger,
            timestamp: milestone.timestamp,
        }
        .publish(&env);

        Ok(milestone)
    }

    pub fn seal_work(
        env: Env,
        work_id: String,
        challenge_id: u64,
        final_export_hash: BytesN<32>,
        timelapse_hash: Option<BytesN<32>>,
    ) -> Result<SealRecord, HissekiError> {
        validate_canonical_work_id(&work_id)?;
        validate_hash(&final_export_hash)?;
        if let Some(hash) = &timelapse_hash {
            validate_hash(hash)?;
        }
        let mut work = load_work(&env, &work_id)?;
        work.artist.require_auth();
        if work.status != WorkStatus::InProcess {
            return Err(HissekiError::WorkAlreadySealed);
        }
        if work.milestone_count < MIN_MILESTONES_TO_SEAL {
            return Err(HissekiError::NoMilestones);
        }
        // The closing export must be bound to the one live challenge, same
        // single-use rule as `record_milestone`. A replaced or missing id is
        // `ChallengeNotFound`. An id that is live but past `expires_at` is
        // `ChallengeExpired` and is left in place.
        if work.active_challenge_id != Some(challenge_id) {
            return Err(HissekiError::ChallengeNotFound);
        }
        let key = DataKey::ActiveChallenge(work_id.clone(), challenge_id);
        let challenge: Challenge = env
            .storage()
            .temporary()
            .get(&key)
            .ok_or(HissekiError::ChallengeNotFound)?;
        if env.ledger().timestamp() > challenge.expires_at {
            return Err(HissekiError::ChallengeExpired);
        }

        let first = load_milestone(&env, &work_id, 0)?;
        let sealed_at = env.ledger().timestamp();
        let sealed_ledger = env.ledger().sequence();
        let span_seconds = sealed_at.saturating_sub(first.timestamp);

        env.storage().temporary().remove(&key);
        work.status = WorkStatus::Sealed;
        work.final_export_hash = Some(final_export_hash.clone());
        work.timelapse_hash = timelapse_hash.clone();
        work.sealed_ledger = Some(sealed_ledger);
        work.sealed_at = Some(sealed_at);
        work.span_seconds = Some(span_seconds);
        work.active_challenge_id = None;
        work.seal_challenge_id = Some(challenge.challenge_id);
        work.seal_challenge_code = Some(challenge.code.clone());
        work.seal_challenge_salt = Some(challenge.salt.clone());
        work.seal_challenge_issued_ledger = Some(challenge.issued_ledger);
        work.seal_challenge_issued_at = Some(challenge.issued_at);
        save_work(&env, &work);
        // Keep the work and every milestone on the same archive horizon.
        extend_archive(&env, &work_id, work.milestone_count);

        let seal = SealRecord {
            work_id: work_id.clone(),
            final_export_hash: final_export_hash.clone(),
            timelapse_hash,
            sealed_ledger,
            sealed_at,
            span_seconds,
            milestone_count: work.milestone_count,
            challenge_id: challenge.challenge_id,
            challenge_code: challenge.code,
            challenge_salt: challenge.salt,
            challenge_issued_ledger: challenge.issued_ledger,
            challenge_issued_at: challenge.issued_at,
        };

        WorkSealed {
            work_id,
            final_export_hash,
            sealed_ledger,
            sealed_at,
            span_seconds,
            milestone_count: seal.milestone_count,
            challenge_id: seal.challenge_id,
            challenge_code: seal.challenge_code.clone(),
        }
        .publish(&env);

        Ok(seal)
    }

    /// Public, walletless read of the full audit trail.
    pub fn verify(env: Env, work_id: String) -> Result<VerificationBundle, HissekiError> {
        validate_canonical_work_id(&work_id)?;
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
                challenge_id: work.seal_challenge_id.unwrap(),
                challenge_code: work.seal_challenge_code.clone().unwrap(),
                challenge_salt: work.seal_challenge_salt.clone().unwrap(),
                challenge_issued_ledger: work.seal_challenge_issued_ledger.unwrap(),
                challenge_issued_at: work.seal_challenge_issued_at.unwrap(),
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

    /// Admin updates the minimum seconds between milestones. `0` disables the gap.
    /// Bounded to `0..=604800`. Extends the instance TTL.
    pub fn set_min_milestone_interval(
        env: Env,
        new_interval_secs: u64,
    ) -> Result<(), HissekiError> {
        let admin = load_admin(&env);
        admin.require_auth();
        if !interval_in_bounds(new_interval_secs) {
            return Err(HissekiError::InvalidInput);
        }
        env.storage()
            .instance()
            .set(&DataKey::MinMilestoneIntervalSecs, &new_interval_secs);
        extend_instance(&env);
        Ok(())
    }

    /// Walletless read of the admin, challenge TTL, and milestone interval.
    pub fn get_config(env: Env) -> Config {
        Config {
            admin: load_admin(&env),
            challenge_ttl_secs: load_ttl(&env),
            min_milestone_interval_secs: load_min_interval(&env),
        }
    }

    /// Anyone may refresh the persistent TTL of a work and its milestones.
    /// No auth: a gallery, relayer, or verifier can keep a sealed proof alive.
    pub fn extend_work_ttl(env: Env, work_id: String) -> Result<(), HissekiError> {
        validate_canonical_work_id(&work_id)?;
        let work = load_work(&env, &work_id)?;
        extend_archive(&env, &work_id, work.milestone_count);
        Ok(())
    }
}

fn ttl_in_bounds(ttl_secs: u64) -> bool {
    (MIN_CHALLENGE_TTL_SECS..=MAX_CHALLENGE_TTL_SECS).contains(&ttl_secs)
}

fn interval_in_bounds(interval_secs: u64) -> bool {
    interval_secs <= MAX_MIN_MILESTONE_INTERVAL_SECS
}

fn validate_slug(slug: &String) -> Result<(), HissekiError> {
    let len = slug.len();
    if len == 0 || len > MAX_SLUG_BYTES || contains_byte(&slug.to_bytes(), b'/') {
        return Err(HissekiError::InvalidInput);
    }
    Ok(())
}

/// Canonical ids are `artist/slug` and are what `verify` takes.
fn validate_canonical_work_id(work_id: &String) -> Result<(), HissekiError> {
    let len = work_id.len();
    if len == 0 || len > MAX_CANONICAL_WORK_ID_BYTES {
        return Err(HissekiError::InvalidInput);
    }
    let bytes = work_id.to_bytes();
    let mut slash_at: Option<u32> = None;
    let mut i = 0u32;
    while i < bytes.len() {
        if bytes.get(i) == Some(b'/') {
            if slash_at.is_some() {
                return Err(HissekiError::InvalidInput);
            }
            slash_at = Some(i);
        }
        i += 1;
    }
    match slash_at {
        Some(at) if at > 0 && at + 1 < bytes.len() => Ok(()),
        _ => Err(HissekiError::InvalidInput),
    }
}

fn contains_byte(bytes: &Bytes, needle: u8) -> bool {
    let mut i = 0u32;
    while i < bytes.len() {
        if bytes.get(i) == Some(needle) {
            return true;
        }
        i += 1;
    }
    false
}

pub(crate) fn canonical_work_id(
    env: &Env,
    artist: &Address,
    slug: &String,
) -> Result<String, HissekiError> {
    let mut bytes = artist.to_string().to_bytes();
    bytes.push_back(b'/');
    bytes.append(&slug.to_bytes());
    if bytes.len() > MAX_CANONICAL_WORK_ID_BYTES {
        return Err(HissekiError::InvalidInput);
    }
    let len = bytes.len() as usize;
    let mut buf = [0u8; MAX_CANONICAL_WORK_ID_BYTES as usize];
    bytes.copy_into_slice(&mut buf[..len]);
    Ok(String::from_bytes(env, &buf[..len]))
}

fn validate_label(label: &String) -> Result<(), HissekiError> {
    if label.len() > MAX_LABEL_BYTES {
        return Err(HissekiError::InvalidInput);
    }
    Ok(())
}

fn validate_evidence(hashes: &Vec<BytesN<32>>) -> Result<(), HissekiError> {
    let len = hashes.len();
    if !(MIN_EVIDENCE_HASHES..=MAX_EVIDENCE_HASHES).contains(&len) {
        return Err(HissekiError::InvalidInput);
    }
    for hash in hashes.iter() {
        validate_hash(&hash)?;
    }
    Ok(())
}

/// An all-zero value is a placeholder, never the SHA-256 of real evidence.
fn validate_hash(hash: &BytesN<32>) -> Result<(), HissekiError> {
    if hash.to_array() == [0u8; 32] {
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

fn load_min_interval(env: &Env) -> u64 {
    env.storage()
        .instance()
        .get(&DataKey::MinMilestoneIntervalSecs)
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

fn extend_archive(env: &Env, work_id: &String, milestone_count: u32) {
    let work_key = DataKey::Work(work_id.clone());
    env.storage()
        .persistent()
        .extend_ttl(&work_key, TTL_THRESHOLD, TTL_EXTEND_TO);
    for index in 0..milestone_count {
        let key = DataKey::Milestone(work_id.clone(), index);
        env.storage()
            .persistent()
            .extend_ttl(&key, TTL_THRESHOLD, TTL_EXTEND_TO);
    }
    extend_instance(env);
}

fn invalidate_active_challenge(env: &Env, work_id: &String, challenge_id: Option<u64>) {
    let Some(challenge_id) = challenge_id else {
        return;
    };
    let key = DataKey::ActiveChallenge(work_id.clone(), challenge_id);
    if env.storage().temporary().has(&key) {
        env.storage().temporary().remove(&key);
    }
}

pub(crate) struct ChallengeParts<'a> {
    pub work_id: &'a String,
    pub ledger_sequence: u32,
    pub ledger_timestamp: u64,
    pub nonce: u64,
    pub salt: &'a BytesN<16>,
    pub contract_address: &'a Address,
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

/// `HK-XXXX` from SHA-256 over the canonical preimage.
///
/// The 16-byte salt is drawn from `env.prng()` at inclusion and stored on the
/// challenge. It is the only use of the PRNG. The code itself is the hash, so
/// a verifier recomputes it from the published fields and does not need the PRNG.
///
/// Preimage (big-endian; byte strings are u32-length-prefixed):
/// `domain || work_id || ledger_sequence || ledger_timestamp || nonce || salt || contract_address`
///
/// The four characters are `ALPHABET[digest[i] & 31]` for `i` in `0..4`.
/// Alphabet is the 32-character unambiguous set (no `0`, `O`, `1`, `I`).
pub(crate) fn derive_challenge_code(env: &Env, parts: &ChallengeParts<'_>) -> String {
    let mut preimage = Bytes::new(env);
    append_lp_slice(env, &mut preimage, CHALLENGE_DOMAIN);
    append_lp_string(env, &mut preimage, parts.work_id);
    append_u32(env, &mut preimage, parts.ledger_sequence);
    append_u64(env, &mut preimage, parts.ledger_timestamp);
    append_u64(env, &mut preimage, parts.nonce);
    append_lp_raw(
        env,
        &mut preimage,
        &Bytes::from_array(env, &parts.salt.to_array()),
    );
    append_lp_string(env, &mut preimage, &parts.contract_address.to_string());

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
