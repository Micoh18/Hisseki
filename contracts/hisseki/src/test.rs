extern crate std;

use super::*;
use soroban_sdk::events::Event as _;
use soroban_sdk::testutils::storage::{Instance as _, Persistent as _};
use soroban_sdk::testutils::{Address as _, Events, Ledger as _};
use soroban_sdk::{vec, Address, BytesN, Env, IntoVal, String, Symbol, Vec};

const KNOWN_CONTRACT: &str = "CADQOBYHA4DQOBYHA4DQOBYHA4DQOBYHA4DQOBYHA4DQOBYHA4DQP5KR";

fn setup(ttl: u64) -> (Env, Address, Address) {
    setup_with(ttl, 0)
}

fn setup_with(ttl: u64, min_interval: u64) -> (Env, Address, Address) {
    let env = Env::default();
    env.ledger().set_timestamp(1_700_000_000);
    env.ledger().set_sequence_number(100);
    env.ledger().set_min_persistent_entry_ttl(16);
    env.ledger().set_min_temp_entry_ttl(1);
    env.ledger().set_max_entry_ttl(3_110_400);
    let admin = Address::generate(&env);
    let contract_id = env.register(HissekiContract, (&admin, ttl, min_interval));
    (env, admin, contract_id)
}

fn client<'a>(env: &'a Env, contract_id: &'a Address) -> HissekiContractClient<'a> {
    HissekiContractClient::new(env, contract_id)
}

fn s(env: &Env, value: &str) -> String {
    String::from_str(env, value)
}

fn medium(env: &Env) -> Symbol {
    Symbol::new(env, "digital")
}

fn hash(env: &Env, byte: u8) -> BytesN<32> {
    BytesN::from_array(env, &[byte; 32])
}

fn hashes(env: &Env, byte: u8) -> Vec<BytesN<32>> {
    vec![env, hash(env, byte)]
}

fn advance(env: &Env, seconds: u64, ledgers: u32) {
    let timestamp = env.ledger().timestamp().saturating_add(seconds);
    let sequence = env.ledger().sequence().saturating_add(ledgers);
    env.ledger().set_timestamp(timestamp);
    env.ledger().set_sequence_number(sequence);
}

fn code_bytes(code: &String) -> [u8; 7] {
    let mut out = [0u8; 7];
    code.copy_into_slice(&mut out);
    out
}

fn open(env: &Env, api: &HissekiContractClient<'_>, artist: &Address, slug: &str) -> String {
    let slug_s = s(env, slug);
    let opened = api.open_work(artist, &slug_s, &medium(env));
    let expected = canonical_work_id(env, artist, &slug_s).unwrap();
    assert_eq!(opened.work_id, expected);
    assert!(opened.active_challenge_id.is_none());
    assert_eq!(env.events().all().events().len(), 1);
    opened.work_id
}

fn assert_hk(code: &String) {
    let bytes = code_bytes(code);
    assert_eq!(&bytes[0..3], b"HK-");
    for ch in bytes[3..].iter() {
        assert!(
            CHALLENGE_ALPHABET.contains(ch),
            "character {} is outside the unambiguous alphabet",
            ch
        );
        assert!(*ch != b'0' && *ch != b'O' && *ch != b'1' && *ch != b'I');
    }
}

#[test]
fn full_lifecycle_across_ledgers_then_verify() {
    let (env, admin, contract_id) = setup(1800);
    env.mock_all_auths();
    let api = client(&env, &contract_id);
    let artist = Address::generate(&env);
    let work_id = open(&env, &api, &artist, "sketch-01");

    let opened = api.verify(&work_id).work;
    assert_eq!(opened.artist, artist);
    assert_eq!(opened.status, WorkStatus::InProcess);
    assert_eq!(opened.milestone_count, 0);
    assert_eq!(opened.opened_ledger, 100);
    assert_eq!(opened.opened_at, 1_700_000_000);

    let opening = api.issue_challenge(&work_id, &artist);
    assert_eq!(opening.challenge_id, 1);
    assert_eq!(opening.issued_ledger, 100);
    assert_eq!(opening.issued_at, 1_700_000_000);
    assert_eq!(opening.expires_at, 1_700_000_000 + 1800);
    assert_hk(&opening.code);
    assert_eq!(opening.salt.len(), 16);
    assert_eq!(opening.work_id, work_id);
    let expected_code = derive_challenge_code(
        &env,
        &ChallengeParts {
            work_id: &work_id,
            ledger_sequence: opening.issued_ledger,
            ledger_timestamp: opening.issued_at,
            nonce: opening.challenge_id,
            salt: &opening.salt,
            contract_address: &contract_id,
        },
    );
    assert_eq!(opening.code, expected_code);
    assert!(env.as_contract(&contract_id, || {
        env.storage().temporary().has(&DataKey::ActiveChallenge(
            work_id.clone(),
            opening.challenge_id,
        ))
    }));

    // Stay inside the 30-minute validity window and the temporary-entry TTL.
    advance(&env, 60, 10);
    let first = api.record_milestone(
        &work_id,
        &opening.challenge_id,
        &hashes(&env, 1),
        &s(&env, "underdrawing"),
    );
    assert_eq!(first.index, 0);
    assert_eq!(first.challenge_code, opening.code);
    assert_eq!(first.challenge_issued_ledger, 100);
    assert_eq!(first.salt, opening.salt);
    assert_eq!(first.challenge_issued_at, 1_700_000_000);
    assert_eq!(first.ledger, 110);
    assert_eq!(first.timestamp, 1_700_000_060);
    let auths = env.auths();
    assert_eq!(auths.len(), 1);
    assert_eq!(auths[0].0, artist);
    assert!(!env.as_contract(&contract_id, || {
        env.storage().temporary().has(&DataKey::ActiveChallenge(
            work_id.clone(),
            opening.challenge_id,
        ))
    }));

    // Closing milestone is a fresh challenge, issued by the protocol relayer.
    advance(&env, 86_400, 17_280);
    let closing = api.issue_challenge(&work_id, &admin);
    assert_eq!(closing.challenge_id, 2);
    assert_ne!(closing.code, opening.code);
    assert_hk(&closing.code);
    assert!(closing.issued_ledger > first.ledger);

    advance(&env, 120, 24);
    let second = api.record_milestone(
        &work_id,
        &closing.challenge_id,
        &hashes(&env, 2),
        &s(&env, "closing"),
    );
    assert_eq!(second.index, 1);

    let final_hash = hash(&env, 9);
    let timelapse = hash(&env, 8);
    let sealing = api.issue_challenge(&work_id, &artist);
    let seal = api.seal_work(
        &work_id,
        &sealing.challenge_id,
        &final_hash,
        &Some(timelapse.clone()),
    );
    assert_eq!(env.events().all().events().len(), 1);
    let expected_span = env.ledger().timestamp() - first.timestamp;
    assert_eq!(seal.span_seconds, expected_span);
    assert_eq!(seal.milestone_count, 2);
    assert_eq!(seal.final_export_hash, final_hash);
    assert_eq!(seal.timelapse_hash, Some(timelapse));
    assert_eq!(seal.challenge_id, sealing.challenge_id);
    assert_eq!(seal.challenge_code, sealing.code);
    assert_eq!(seal.challenge_salt, sealing.salt);
    assert_eq!(seal.challenge_issued_ledger, sealing.issued_ledger);
    assert_eq!(seal.challenge_issued_at, sealing.issued_at);
    assert!(seal.span_seconds >= 86_400);
    assert!(!env.as_contract(&contract_id, || {
        env.storage().temporary().has(&DataKey::ActiveChallenge(
            work_id.clone(),
            sealing.challenge_id,
        ))
    }));

    api.verify(&work_id);
    assert!(env.auths().is_empty());

    let bundle = api.verify(&work_id);
    assert_eq!(bundle.milestone_count, 2);
    assert_eq!(bundle.milestones.len(), 2);
    assert_eq!(bundle.work.status, WorkStatus::Sealed);
    assert_eq!(bundle.span_seconds, expected_span);
    let SealState::Sealed(sealed) = bundle.seal else {
        panic!("expected a seal record");
    };
    assert_eq!(sealed.span_seconds, expected_span);
    assert_eq!(sealed.final_export_hash, final_hash);
    assert_eq!(sealed.challenge_id, sealing.challenge_id);
    assert_eq!(sealed.challenge_code, sealing.code);
    assert_eq!(sealed.challenge_salt, sealing.salt);
    assert_eq!(
        bundle.milestones.get(0).unwrap().challenge_code,
        opening.code
    );
    assert_eq!(
        bundle.milestones.get(1).unwrap().challenge_code,
        closing.code
    );

    let counter: u64 = env.as_contract(&contract_id, || {
        env.storage().instance().get(&DataKey::WorkCounter).unwrap()
    });
    let nonce: u64 = env.as_contract(&contract_id, || {
        env.storage()
            .instance()
            .get(&DataKey::ChallengeNonce)
            .unwrap()
    });
    assert_eq!(counter, 1);
    assert_eq!(nonce, 4);
    let config = api.get_config();
    assert_eq!(config.admin, admin);
    assert_eq!(config.challenge_ttl_secs, 1800);
    assert_eq!(config.min_milestone_interval_secs, 0);
}

#[test]
fn expired_challenge_is_rejected_and_not_consumed_as_success() {
    let (env, _admin, contract_id) = setup(60);
    env.mock_all_auths();
    let api = client(&env, &contract_id);
    let artist = Address::generate(&env);
    let work_id = open(&env, &api, &artist, "expiring");
    let challenge = api.issue_challenge(&work_id, &artist);

    advance(&env, 59, 1);
    api.record_milestone(
        &work_id,
        &challenge.challenge_id,
        &hashes(&env, 3),
        &s(&env, "in-window"),
    );

    let late = api.issue_challenge(&work_id, &artist);
    advance(&env, 60, 1);
    let rejected = api.try_record_milestone(
        &work_id,
        &late.challenge_id,
        &hashes(&env, 4),
        &s(&env, "too-late"),
    );
    assert_eq!(rejected, Err(Ok(HissekiError::ChallengeExpired)));
    assert!(env.as_contract(&contract_id, || {
        env.storage().temporary().has(&DataKey::ActiveChallenge(
            work_id.clone(),
            late.challenge_id,
        ))
    }));
}

#[test]
fn challenge_replay_is_rejected() {
    let (env, _admin, contract_id) = setup(1800);
    env.mock_all_auths();
    let api = client(&env, &contract_id);
    let artist = Address::generate(&env);
    let work_id = open(&env, &api, &artist, "replay");
    let challenge = api.issue_challenge(&work_id, &artist);
    api.record_milestone(
        &work_id,
        &challenge.challenge_id,
        &hashes(&env, 5),
        &s(&env, "once"),
    );
    let again = api.try_record_milestone(
        &work_id,
        &challenge.challenge_id,
        &hashes(&env, 6),
        &s(&env, "twice"),
    );
    assert_eq!(again, Err(Ok(HissekiError::ChallengeNotFound)));
}

#[test]
fn unauthorized_callers_are_rejected() {
    let (env, admin, contract_id) = setup(1800);
    let api = client(&env, &contract_id);
    let artist = Address::generate(&env);
    let stranger = Address::generate(&env);
    let slug = s(&env, "private");
    let med = medium(&env);

    env.mock_auths(&[soroban_sdk::testutils::MockAuth {
        address: &artist,
        invoke: &soroban_sdk::testutils::MockAuthInvoke {
            contract: &contract_id,
            fn_name: "open_work",
            args: (&artist, slug.clone(), med.clone()).into_val(&env),
            sub_invokes: &[],
        },
    }]);
    let opened = api.open_work(&artist, &slug, &med);
    let work_id = opened.work_id;

    env.mock_all_auths();
    let challenge = api.issue_challenge(&work_id, &artist);
    let denied = api.try_issue_challenge(&work_id, &stranger);
    assert_eq!(denied, Err(Ok(HissekiError::Unauthorized)));
    // Admin / protocol relayer is allowed.
    let from_admin = api.issue_challenge(&work_id, &admin);
    assert_eq!(from_admin.work_id, work_id);

    env.mock_auths(&[soroban_sdk::testutils::MockAuth {
        address: &stranger,
        invoke: &soroban_sdk::testutils::MockAuthInvoke {
            contract: &contract_id,
            fn_name: "record_milestone",
            args: (
                work_id.clone(),
                challenge.challenge_id,
                hashes(&env, 7),
                s(&env, "nope"),
            )
                .into_val(&env),
            sub_invokes: &[],
        },
    }]);
    let record = api.try_record_milestone(
        &work_id,
        &challenge.challenge_id,
        &hashes(&env, 7),
        &s(&env, "nope"),
    );
    assert!(matches!(record, Err(Err(_))));

    env.mock_auths(&[soroban_sdk::testutils::MockAuth {
        address: &stranger,
        invoke: &soroban_sdk::testutils::MockAuthInvoke {
            contract: &contract_id,
            fn_name: "seal_work",
            args: (
                work_id.clone(),
                from_admin.challenge_id,
                hash(&env, 1),
                None::<BytesN<32>>,
            )
                .into_val(&env),
            sub_invokes: &[],
        },
    }]);
    let seal = api.try_seal_work(&work_id, &from_admin.challenge_id, &hash(&env, 1), &None);
    assert!(matches!(seal, Err(Err(_))));

    env.mock_auths(&[soroban_sdk::testutils::MockAuth {
        address: &stranger,
        invoke: &soroban_sdk::testutils::MockAuthInvoke {
            contract: &contract_id,
            fn_name: "set_challenge_ttl",
            args: (60u64,).into_val(&env),
            sub_invokes: &[],
        },
    }]);
    let ttl = api.try_set_challenge_ttl(&60);
    assert!(matches!(ttl, Err(Err(_))));

    env.mock_auths(&[soroban_sdk::testutils::MockAuth {
        address: &admin,
        invoke: &soroban_sdk::testutils::MockAuthInvoke {
            contract: &contract_id,
            fn_name: "set_challenge_ttl",
            args: (60u64,).into_val(&env),
            sub_invokes: &[],
        },
    }]);
    api.set_challenge_ttl(&60);
    let stored: u64 = env.as_contract(&contract_id, || {
        env.storage()
            .instance()
            .get(&DataKey::ChallengeTtlSecs)
            .unwrap()
    });
    assert_eq!(stored, 60);

    env.mock_auths(&[soroban_sdk::testutils::MockAuth {
        address: &stranger,
        invoke: &soroban_sdk::testutils::MockAuthInvoke {
            contract: &contract_id,
            fn_name: "set_min_milestone_interval",
            args: (60u64,).into_val(&env),
            sub_invokes: &[],
        },
    }]);
    let interval = api.try_set_min_milestone_interval(&60);
    assert!(matches!(interval, Err(Err(_))));

    env.mock_auths(&[soroban_sdk::testutils::MockAuth {
        address: &admin,
        invoke: &soroban_sdk::testutils::MockAuthInvoke {
            contract: &contract_id,
            fn_name: "set_min_milestone_interval",
            args: (60u64,).into_val(&env),
            sub_invokes: &[],
        },
    }]);
    api.set_min_milestone_interval(&60);
    assert_eq!(api.get_config().min_milestone_interval_secs, 60);
}

#[test]
fn sealed_work_rejects_further_mutation() {
    let (env, _admin, contract_id) = setup(1800);
    env.mock_all_auths();
    let api = client(&env, &contract_id);
    let artist = Address::generate(&env);
    let work_id = open(&env, &api, &artist, "final");

    let missing = api.try_seal_work(&work_id, &0, &hash(&env, 1), &None);
    assert_eq!(missing, Err(Ok(HissekiError::NoMilestones)));

    let challenge = api.issue_challenge(&work_id, &artist);
    api.record_milestone(
        &work_id,
        &challenge.challenge_id,
        &hashes(&env, 2),
        &s(&env, "only"),
    );
    let sealing = api.issue_challenge(&work_id, &artist);
    api.seal_work(&work_id, &sealing.challenge_id, &hash(&env, 3), &None);

    let seal_again = api.try_seal_work(&work_id, &sealing.challenge_id, &hash(&env, 4), &None);
    assert_eq!(seal_again, Err(Ok(HissekiError::WorkAlreadySealed)));
    let record_again = api.try_record_milestone(
        &work_id,
        &challenge.challenge_id,
        &hashes(&env, 5),
        &s(&env, "after"),
    );
    assert_eq!(record_again, Err(Ok(HissekiError::WorkAlreadySealed)));
    let issue_again = api.try_issue_challenge(&work_id, &artist);
    assert_eq!(issue_again, Err(Ok(HissekiError::WorkAlreadySealed)));

    let bundle = api.verify(&work_id);
    assert_eq!(bundle.work.status, WorkStatus::Sealed);
    assert!(matches!(bundle.seal, SealState::Sealed(_)));
    assert_eq!(bundle.work.timelapse_hash, None);
    assert_eq!(bundle.milestone_count, 1);
}

#[test]
fn challenge_code_uses_unambiguous_alphabet_and_known_vector() {
    let env = Env::default();
    let work_id = s(&env, "work-1");
    let contract = Address::from_str(&env, KNOWN_CONTRACT);
    let salt = BytesN::from_array(
        &env,
        &[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16],
    );
    let code = derive_challenge_code(
        &env,
        &ChallengeParts {
            work_id: &work_id,
            ledger_sequence: 100,
            ledger_timestamp: 1_700_000_000,
            nonce: 1,
            salt: &salt,
            contract_address: &contract,
        },
    );
    assert_eq!(code, s(&env, "HK-ULUF"));
    assert_hk(&code);

    let again = derive_challenge_code(
        &env,
        &ChallengeParts {
            work_id: &work_id,
            ledger_sequence: 100,
            ledger_timestamp: 1_700_000_000,
            nonce: 1,
            salt: &salt,
            contract_address: &contract,
        },
    );
    assert_eq!(code, again);
    let other_nonce = derive_challenge_code(
        &env,
        &ChallengeParts {
            work_id: &work_id,
            ledger_sequence: 100,
            ledger_timestamp: 1_700_000_000,
            nonce: 2,
            salt: &salt,
            contract_address: &contract,
        },
    );
    assert_ne!(code, other_nonce);
    assert_hk(&other_nonce);
    let other_salt = BytesN::from_array(&env, &[16; 16]);
    assert_ne!(
        code,
        derive_challenge_code(
            &env,
            &ChallengeParts {
                work_id: &work_id,
                ledger_sequence: 100,
                ledger_timestamp: 1_700_000_000,
                nonce: 1,
                salt: &other_salt,
                contract_address: &contract,
            },
        )
    );

    for nonce in 1..40u64 {
        assert_hk(&derive_challenge_code(
            &env,
            &ChallengeParts {
                work_id: &work_id,
                ledger_sequence: 100,
                ledger_timestamp: 1_700_000_000,
                nonce,
                salt: &salt,
                contract_address: &contract,
            },
        ));
    }

    // 0 -> '2', 31 -> 'Z', 10 -> 'C', 32 & 31 = 0 -> '2'
    let mapped = code_from_bytes(
        &env,
        &[
            0, 31, 10, 32, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
            0, 0, 0, 0,
        ],
    );
    assert_eq!(mapped, s(&env, "HK-2ZC2"));
}

#[test]
fn input_bounds_and_ttl_bounds_are_enforced() {
    let (env, _admin, contract_id) = setup(1800);
    env.mock_all_auths();
    let api = client(&env, &contract_id);
    let artist = Address::generate(&env);
    let med = medium(&env);

    let empty = api.try_open_work(&artist, &s(&env, ""), &med);
    assert_eq!(empty, Err(Ok(HissekiError::InvalidInput)));
    let too_long = s(&env, &"a".repeat(65));
    let long = api.try_open_work(&artist, &too_long, &med);
    assert_eq!(long, Err(Ok(HissekiError::InvalidInput)));

    let slug = s(&env, &"b".repeat(64));
    let opened = api.open_work(&artist, &slug, &med);
    let work_id = opened.work_id;
    assert!(work_id.len() > MAX_SLUG_BYTES);
    let duplicate = api.try_open_work(&artist, &slug, &med);
    assert_eq!(duplicate, Err(Ok(HissekiError::WorkAlreadyExists)));
    let missing =
        api.try_verify(&canonical_work_id(&env, &artist, &s(&env, "missing-work")).unwrap());
    assert_eq!(missing, Err(Ok(HissekiError::WorkNotFound)));
    let bare = api.try_verify(&s(&env, "missing-work"));
    assert_eq!(bare, Err(Ok(HissekiError::InvalidInput)));
    let slashed = api.try_open_work(&artist, &s(&env, "a/b"), &med);
    assert_eq!(slashed, Err(Ok(HissekiError::InvalidInput)));

    let challenge = api.issue_challenge(&work_id, &artist);
    let mut eight = Vec::new(&env);
    for i in 1..=8u8 {
        eight.push_back(hash(&env, i));
    }
    let label_ok = s(&env, &"c".repeat(64));
    api.record_milestone(&work_id, &challenge.challenge_id, &eight, &label_ok);

    let next = api.issue_challenge(&work_id, &artist);
    let empty_hashes: Vec<BytesN<32>> = Vec::new(&env);
    let no_hashes = api.try_record_milestone(
        &work_id,
        &next.challenge_id,
        &empty_hashes,
        &s(&env, "empty"),
    );
    assert_eq!(no_hashes, Err(Ok(HissekiError::InvalidInput)));

    let mut nine = eight.clone();
    nine.push_back(hash(&env, 9));
    let too_many = api.try_record_milestone(&work_id, &next.challenge_id, &nine, &s(&env, "nine"));
    assert_eq!(too_many, Err(Ok(HissekiError::InvalidInput)));

    let long_label = api.try_record_milestone(
        &work_id,
        &next.challenge_id,
        &hashes(&env, 1),
        &s(&env, &"d".repeat(65)),
    );
    assert_eq!(long_label, Err(Ok(HissekiError::InvalidInput)));

    // An all-zero hash is a placeholder, not evidence: rejected on record and
    // on seal, and the live challenge is not consumed.
    let mut with_zero = hashes(&env, 1);
    with_zero.push_back(hash(&env, 0));
    let zero_evidence =
        api.try_record_milestone(&work_id, &next.challenge_id, &with_zero, &s(&env, "zero"));
    assert_eq!(zero_evidence, Err(Ok(HissekiError::InvalidInput)));
    let zero_export = api.try_seal_work(&work_id, &next.challenge_id, &hash(&env, 0), &None);
    assert_eq!(zero_export, Err(Ok(HissekiError::InvalidInput)));
    let zero_timelapse = api.try_seal_work(
        &work_id,
        &next.challenge_id,
        &hash(&env, 1),
        &Some(hash(&env, 0)),
    );
    assert_eq!(zero_timelapse, Err(Ok(HissekiError::InvalidInput)));
    assert_eq!(
        api.verify(&work_id).work.active_challenge_id,
        Some(next.challenge_id)
    );

    let low = api.try_set_challenge_ttl(&59);
    assert_eq!(low, Err(Ok(HissekiError::InvalidInput)));
    let high = api.try_set_challenge_ttl(&7_201);
    assert_eq!(high, Err(Ok(HissekiError::InvalidInput)));
    api.set_challenge_ttl(&7_200);
    let edge = api.issue_challenge(&work_id, &artist);
    assert_eq!(edge.expires_at, env.ledger().timestamp() + 7_200);

    api.set_challenge_ttl(&60);
}

#[test]
fn milestone_cap_is_64() {
    let (env, _admin, contract_id) = setup(7_200);
    env.mock_all_auths();
    let api = client(&env, &contract_id);
    let artist = Address::generate(&env);
    let work_id = open(&env, &api, &artist, "many");

    for i in 0..64u32 {
        let challenge = api.issue_challenge(&work_id, &artist);
        advance(&env, 1, 1);
        let milestone = api.record_milestone(
            &work_id,
            &challenge.challenge_id,
            &hashes(&env, (i % 250) as u8 + 1),
            &s(&env, "step"),
        );
        assert_eq!(milestone.index, i);
    }

    let open_archive = api.verify(&work_id);
    assert_eq!(open_archive.milestone_count, 64);
    assert_eq!(open_archive.work.status, WorkStatus::InProcess);
    assert_eq!(open_archive.span_seconds, 63);

    // A full archive can still mint the challenge `seal_work` consumes.
    let closing = api.issue_challenge(&work_id, &artist);
    let overflow = api.try_record_milestone(
        &work_id,
        &closing.challenge_id,
        &hashes(&env, 1),
        &s(&env, "overflow"),
    );
    assert_eq!(overflow, Err(Ok(HissekiError::InvalidInput)));
    assert_eq!(api.verify(&work_id).milestone_count, 64);
    assert!(env.as_contract(&contract_id, || {
        env.storage().temporary().has(&DataKey::ActiveChallenge(
            work_id.clone(),
            closing.challenge_id,
        ))
    }));

    let final_hash = hash(&env, 9);
    let seal = api.seal_work(&work_id, &closing.challenge_id, &final_hash, &None);
    assert_eq!(seal.milestone_count, 64);
    assert_eq!(seal.challenge_id, closing.challenge_id);
    assert_eq!(seal.challenge_code, closing.code);
    let published = WorkSealed {
        work_id: work_id.clone(),
        final_export_hash: final_hash.clone(),
        sealed_ledger: seal.sealed_ledger,
        sealed_at: seal.sealed_at,
        span_seconds: seal.span_seconds,
        milestone_count: 64,
        challenge_id: closing.challenge_id,
        challenge_code: closing.code.clone(),
    };
    assert_eq!(
        env.events().all().events(),
        std::vec![published.to_xdr(&env, &contract_id)]
    );
    let bundle = api.verify(&work_id);
    assert_eq!(bundle.work.status, WorkStatus::Sealed);
    assert_eq!(bundle.milestone_count, 64);
    let SealState::Sealed(sealed) = bundle.seal else {
        panic!("expected a seal record");
    };
    assert_eq!(sealed.challenge_id, closing.challenge_id);
    assert_eq!(sealed.challenge_code, closing.code);
}

#[test]
#[should_panic]
fn constructor_rejects_ttl_below_minimum() {
    let env = Env::default();
    env.ledger().set_max_entry_ttl(3_110_400);
    let admin = Address::generate(&env);
    env.register(HissekiContract, (&admin, 30u64, 0u64));
}

#[test]
#[should_panic]
fn constructor_rejects_interval_above_maximum() {
    let env = Env::default();
    env.ledger().set_max_entry_ttl(3_110_400);
    let admin = Address::generate(&env);
    env.register(
        HissekiContract,
        (&admin, 1800u64, MAX_MIN_MILESTONE_INTERVAL_SECS + 1),
    );
}

#[test]
fn in_process_verify_reports_elapsed_span_without_a_seal() {
    let (env, _admin, contract_id) = setup(1800);
    env.mock_all_auths();
    let api = client(&env, &contract_id);
    let artist = Address::generate(&env);
    let work_id = open(&env, &api, &artist, "open");

    let early = api.verify(&work_id);
    assert_eq!(early.milestone_count, 0);
    assert_eq!(early.span_seconds, 0);
    assert!(matches!(early.seal, SealState::Unsealed));

    let first = api.issue_challenge(&work_id, &artist);
    api.record_milestone(
        &work_id,
        &first.challenge_id,
        &hashes(&env, 1),
        &s(&env, "a"),
    );
    advance(&env, 600, 10);
    let second = api.issue_challenge(&work_id, &artist);
    api.record_milestone(
        &work_id,
        &second.challenge_id,
        &hashes(&env, 2),
        &s(&env, "b"),
    );
    let bundle = api.verify(&work_id);
    assert!(matches!(bundle.seal, SealState::Unsealed));
    assert_eq!(bundle.work.status, WorkStatus::InProcess);
    assert_eq!(bundle.span_seconds, 600);
    assert_eq!(bundle.milestone_count, 2);
}

#[test]
fn empty_medium_is_rejected() {
    let (env, _admin, contract_id) = setup(1800);
    env.mock_all_auths();
    let api = client(&env, &contract_id);
    let artist = Address::generate(&env);
    let empty = Symbol::new(&env, "");
    let rejected = api.try_open_work(&artist, &s(&env, "blank"), &empty);
    assert_eq!(rejected, Err(Ok(HissekiError::InvalidInput)));
    let opened = api.open_work(&artist, &s(&env, "blank"), &medium(&env));
    assert_eq!(opened.medium, medium(&env));
}

#[test]
fn a_new_challenge_replaces_the_previous_active_one() {
    let (env, _admin, contract_id) = setup(1800);
    env.mock_all_auths();
    let api = client(&env, &contract_id);
    let artist = Address::generate(&env);
    let work_id = open(&env, &api, &artist, "one-live");

    let first = api.issue_challenge(&work_id, &artist);
    let second = api.issue_challenge(&work_id, &artist);
    assert_ne!(first.challenge_id, second.challenge_id);
    assert_ne!(first.salt, second.salt);
    assert_ne!(first.code, second.code);
    assert_eq!(first.issued_ledger, second.issued_ledger);
    assert_eq!(first.issued_at, second.issued_at);

    assert!(!env.as_contract(&contract_id, || {
        env.storage().temporary().has(&DataKey::ActiveChallenge(
            work_id.clone(),
            first.challenge_id,
        ))
    }));
    assert!(env.as_contract(&contract_id, || {
        env.storage().temporary().has(&DataKey::ActiveChallenge(
            work_id.clone(),
            second.challenge_id,
        ))
    }));
    let stored: Work = env.as_contract(&contract_id, || {
        env.storage()
            .persistent()
            .get(&DataKey::Work(work_id.clone()))
            .unwrap()
    });
    assert_eq!(stored.active_challenge_id, Some(second.challenge_id));

    let stale = api.try_record_milestone(
        &work_id,
        &first.challenge_id,
        &hashes(&env, 1),
        &s(&env, "old"),
    );
    assert_eq!(stale, Err(Ok(HissekiError::ChallengeNotFound)));

    let milestone = api.record_milestone(
        &work_id,
        &second.challenge_id,
        &hashes(&env, 2),
        &s(&env, "fresh"),
    );
    assert_eq!(milestone.salt, second.salt);
    assert_eq!(milestone.challenge_code, second.code);
}

#[test]
fn work_ids_are_bound_to_the_artist() {
    let (env, _admin, contract_id) = setup(1800);
    env.mock_all_auths();
    let api = client(&env, &contract_id);
    let artist = Address::generate(&env);
    let other = Address::generate(&env);
    let slug = s(&env, "mona-lisa");

    let first = api.open_work(&artist, &slug, &medium(&env));
    let second = api.open_work(&other, &slug, &medium(&env));
    assert_ne!(first.work_id, second.work_id);
    assert_eq!(
        first.work_id,
        canonical_work_id(&env, &artist, &slug).unwrap()
    );
    assert_eq!(
        second.work_id,
        canonical_work_id(&env, &other, &slug).unwrap()
    );
    assert_eq!(api.verify(&first.work_id).work.artist, artist);
    assert_eq!(api.verify(&second.work_id).work.artist, other);

    let forged = api.try_open_work(&other, &first.work_id, &medium(&env));
    assert_eq!(forged, Err(Ok(HissekiError::InvalidInput)));
}

fn persistent_ttl(env: &Env, contract_id: &Address, key: &DataKey) -> u32 {
    env.as_contract(contract_id, || env.storage().persistent().get_ttl(key))
}

fn age_until_ttl_is_short(env: &Env, contract_id: &Address, key: &DataKey) {
    let remaining = persistent_ttl(env, contract_id, key);
    let sequence = env.ledger().sequence();
    env.ledger()
        .set_sequence_number(sequence + remaining - 1_000);
}

#[test]
fn seal_and_permissionless_extend_refresh_the_whole_archive() {
    let (env, _admin, contract_id) = setup(1800);
    env.mock_all_auths();
    let api = client(&env, &contract_id);
    let artist = Address::generate(&env);
    let work_id = open(&env, &api, &artist, "archive");
    let challenge = api.issue_challenge(&work_id, &artist);
    api.record_milestone(
        &work_id,
        &challenge.challenge_id,
        &hashes(&env, 1),
        &s(&env, "mark"),
    );

    let work_key = DataKey::Work(work_id.clone());
    let milestone_key = DataKey::Milestone(work_id.clone(), 0);
    age_until_ttl_is_short(&env, &contract_id, &milestone_key);
    assert!(persistent_ttl(&env, &contract_id, &milestone_key) < TTL_THRESHOLD);

    let sealing = api.issue_challenge(&work_id, &artist);
    api.seal_work(&work_id, &sealing.challenge_id, &hash(&env, 9), &None);
    assert!(persistent_ttl(&env, &contract_id, &work_key) >= TTL_EXTEND_TO - 10);
    assert!(persistent_ttl(&env, &contract_id, &milestone_key) >= TTL_EXTEND_TO - 10);
    let instance_ttl = env.as_contract(&contract_id, || env.storage().instance().get_ttl());
    assert!(instance_ttl >= TTL_EXTEND_TO - 10);

    age_until_ttl_is_short(&env, &contract_id, &milestone_key);
    env.mock_auths(&[]);
    api.extend_work_ttl(&work_id);
    assert!(env.auths().is_empty());
    assert!(persistent_ttl(&env, &contract_id, &work_key) >= TTL_EXTEND_TO - 10);
    assert!(persistent_ttl(&env, &contract_id, &milestone_key) >= TTL_EXTEND_TO - 10);

    let missing = canonical_work_id(&env, &artist, &s(&env, "absent")).unwrap();
    assert_eq!(
        api.try_extend_work_ttl(&missing),
        Err(Ok(HissekiError::WorkNotFound))
    );
}

fn challenge_is_live(
    env: &Env,
    contract_id: &Address,
    work_id: &String,
    challenge_id: u64,
) -> bool {
    env.as_contract(contract_id, || {
        env.storage()
            .temporary()
            .has(&DataKey::ActiveChallenge(work_id.clone(), challenge_id))
    })
}

#[test]
fn seal_consumes_a_live_challenge_and_persists_it() {
    let (env, _admin, contract_id) = setup(1800);
    env.mock_all_auths();
    let api = client(&env, &contract_id);
    let artist = Address::generate(&env);
    let work_id = open(&env, &api, &artist, "seal-live");

    let opening = api.issue_challenge(&work_id, &artist);
    api.record_milestone(
        &work_id,
        &opening.challenge_id,
        &hashes(&env, 1),
        &s(&env, "study"),
    );

    let without = api.try_seal_work(&work_id, &opening.challenge_id, &hash(&env, 9), &None);
    assert_eq!(without, Err(Ok(HissekiError::ChallengeNotFound)));
    let unknown = api.try_seal_work(&work_id, &99, &hash(&env, 9), &None);
    assert_eq!(unknown, Err(Ok(HissekiError::ChallengeNotFound)));

    let closing = api.issue_challenge(&work_id, &artist);
    let replaced = api.issue_challenge(&work_id, &artist);
    assert!(!challenge_is_live(
        &env,
        &contract_id,
        &work_id,
        closing.challenge_id
    ));
    let stale = api.try_seal_work(&work_id, &closing.challenge_id, &hash(&env, 9), &None);
    assert_eq!(stale, Err(Ok(HissekiError::ChallengeNotFound)));
    assert!(challenge_is_live(
        &env,
        &contract_id,
        &work_id,
        replaced.challenge_id
    ));

    let final_hash = hash(&env, 9);
    let seal = api.seal_work(&work_id, &replaced.challenge_id, &final_hash, &None);
    assert_eq!(seal.challenge_id, replaced.challenge_id);
    assert_eq!(seal.challenge_code, replaced.code);
    assert_eq!(seal.challenge_salt, replaced.salt);
    assert_eq!(seal.challenge_issued_ledger, replaced.issued_ledger);
    assert_eq!(seal.challenge_issued_at, replaced.issued_at);
    assert_eq!(seal.final_export_hash, final_hash);
    assert!(!challenge_is_live(
        &env,
        &contract_id,
        &work_id,
        replaced.challenge_id
    ));

    let stored: Work = env.as_contract(&contract_id, || {
        env.storage()
            .persistent()
            .get(&DataKey::Work(work_id.clone()))
            .unwrap()
    });
    assert_eq!(stored.status, WorkStatus::Sealed);
    assert_eq!(stored.active_challenge_id, None);
    assert_eq!(stored.seal_challenge_id, Some(replaced.challenge_id));
    assert_eq!(stored.seal_challenge_code, Some(replaced.code.clone()));
    assert_eq!(stored.seal_challenge_salt, Some(replaced.salt.clone()));
    assert_eq!(
        stored.seal_challenge_issued_ledger,
        Some(replaced.issued_ledger)
    );
    assert_eq!(stored.seal_challenge_issued_at, Some(replaced.issued_at));

    let SealState::Sealed(verified) = api.verify(&work_id).seal else {
        panic!("expected a seal record");
    };
    assert_eq!(verified.challenge_code, replaced.code);
    assert_eq!(verified.challenge_salt, replaced.salt);

    let replay = api.try_record_milestone(
        &work_id,
        &replaced.challenge_id,
        &hashes(&env, 2),
        &s(&env, "replay"),
    );
    assert_eq!(replay, Err(Ok(HissekiError::WorkAlreadySealed)));
}

#[test]
fn seal_rejects_an_expired_challenge_without_consuming_it() {
    let (env, _admin, contract_id) = setup(60);
    env.mock_all_auths();
    let api = client(&env, &contract_id);
    let artist = Address::generate(&env);
    let work_id = open(&env, &api, &artist, "seal-expiry");
    let opening = api.issue_challenge(&work_id, &artist);
    api.record_milestone(
        &work_id,
        &opening.challenge_id,
        &hashes(&env, 1),
        &s(&env, "mark"),
    );

    let closing = api.issue_challenge(&work_id, &artist);
    // Inclusive bound: the expiry timestamp itself is still valid.
    advance(&env, 60, 1);
    assert_eq!(env.ledger().timestamp(), closing.expires_at);
    let seal = api.seal_work(&work_id, &closing.challenge_id, &hash(&env, 4), &None);
    assert_eq!(seal.challenge_id, closing.challenge_id);
    assert!(!challenge_is_live(
        &env,
        &contract_id,
        &work_id,
        closing.challenge_id
    ));

    let (env, _admin, contract_id) = setup(60);
    env.mock_all_auths();
    let api = client(&env, &contract_id);
    let artist = Address::generate(&env);
    let work_id = open(&env, &api, &artist, "seal-late");
    let opening = api.issue_challenge(&work_id, &artist);
    api.record_milestone(
        &work_id,
        &opening.challenge_id,
        &hashes(&env, 1),
        &s(&env, "mark"),
    );
    let closing = api.issue_challenge(&work_id, &artist);
    advance(&env, 61, 1);
    assert!(env.ledger().timestamp() > closing.expires_at);
    let rejected = api.try_seal_work(&work_id, &closing.challenge_id, &hash(&env, 4), &None);
    assert_eq!(rejected, Err(Ok(HissekiError::ChallengeExpired)));
    assert!(challenge_is_live(
        &env,
        &contract_id,
        &work_id,
        closing.challenge_id
    ));
    let stored: Work = env.as_contract(&contract_id, || {
        env.storage()
            .persistent()
            .get(&DataKey::Work(work_id.clone()))
            .unwrap()
    });
    assert_eq!(stored.status, WorkStatus::InProcess);
    assert_eq!(stored.seal_challenge_id, None);
}

#[test]
fn milestone_interval_rejects_early_records_and_allows_the_boundary() {
    let (env, admin, contract_id) = setup_with(1800, 100);
    env.mock_all_auths();
    let api = client(&env, &contract_id);
    let artist = Address::generate(&env);
    let work_id = open(&env, &api, &artist, "paced");

    let config = api.get_config();
    assert_eq!(config.admin, admin);
    assert_eq!(config.challenge_ttl_secs, 1800);
    assert_eq!(config.min_milestone_interval_secs, 100);

    let first = api.issue_challenge(&work_id, &artist);
    let milestone = api.record_milestone(
        &work_id,
        &first.challenge_id,
        &hashes(&env, 1),
        &s(&env, "first"),
    );
    assert_eq!(milestone.index, 0);
    assert_eq!(milestone.timestamp, 1_700_000_000);

    let second = api.issue_challenge(&work_id, &artist);
    let too_soon = api.try_record_milestone(
        &work_id,
        &second.challenge_id,
        &hashes(&env, 2),
        &s(&env, "early"),
    );
    assert_eq!(too_soon, Err(Ok(HissekiError::MilestoneTooSoon)));
    assert!(challenge_is_live(
        &env,
        &contract_id,
        &work_id,
        second.challenge_id
    ));
    assert_eq!(api.verify(&work_id).milestone_count, 1);

    advance(&env, 99, 1);
    let still_early = api.try_record_milestone(
        &work_id,
        &second.challenge_id,
        &hashes(&env, 2),
        &s(&env, "early"),
    );
    assert_eq!(still_early, Err(Ok(HissekiError::MilestoneTooSoon)));
    assert!(challenge_is_live(
        &env,
        &contract_id,
        &work_id,
        second.challenge_id
    ));

    advance(&env, 1, 1);
    assert_eq!(
        env.ledger().timestamp(),
        milestone.timestamp.saturating_add(100)
    );
    let accepted = api.record_milestone(
        &work_id,
        &second.challenge_id,
        &hashes(&env, 2),
        &s(&env, "on-time"),
    );
    assert_eq!(accepted.index, 1);
    assert!(!challenge_is_live(
        &env,
        &contract_id,
        &work_id,
        second.challenge_id
    ));

    api.set_min_milestone_interval(&0);
    assert_eq!(api.get_config().min_milestone_interval_secs, 0);
    let third = api.issue_challenge(&work_id, &artist);
    let rapid = api.record_milestone(
        &work_id,
        &third.challenge_id,
        &hashes(&env, 3),
        &s(&env, "rapid"),
    );
    assert_eq!(rapid.index, 2);
    assert_eq!(rapid.timestamp, accepted.timestamp);

    api.set_min_milestone_interval(&MAX_MIN_MILESTONE_INTERVAL_SECS);
    assert_eq!(
        api.get_config().min_milestone_interval_secs,
        MAX_MIN_MILESTONE_INTERVAL_SECS
    );
    let over = api.try_set_min_milestone_interval(&(MAX_MIN_MILESTONE_INTERVAL_SECS + 1));
    assert_eq!(over, Err(Ok(HissekiError::InvalidInput)));
    assert_eq!(
        api.get_config().min_milestone_interval_secs,
        MAX_MIN_MILESTONE_INTERVAL_SECS
    );

    // Challenges expire within two hours, so the long gap happens before issue.
    advance(&env, MAX_MIN_MILESTONE_INTERVAL_SECS - 1, 1);
    let fourth = api.issue_challenge(&work_id, &artist);
    let blocked = api.try_record_milestone(
        &work_id,
        &fourth.challenge_id,
        &hashes(&env, 4),
        &s(&env, "week"),
    );
    assert_eq!(blocked, Err(Ok(HissekiError::MilestoneTooSoon)));
    assert!(challenge_is_live(
        &env,
        &contract_id,
        &work_id,
        fourth.challenge_id
    ));
    advance(&env, 1, 1);
    let week_later = api.record_milestone(
        &work_id,
        &fourth.challenge_id,
        &hashes(&env, 4),
        &s(&env, "week"),
    );
    assert_eq!(week_later.index, 3);
    assert_eq!(
        week_later.timestamp,
        rapid.timestamp + MAX_MIN_MILESTONE_INTERVAL_SECS
    );
}
