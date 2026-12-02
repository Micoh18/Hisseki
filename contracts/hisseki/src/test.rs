extern crate std;

use super::*;
use soroban_sdk::testutils::{Address as _, Events, Ledger as _};
use soroban_sdk::{vec, Address, BytesN, Env, IntoVal, String, Symbol, Vec};

const KNOWN_CONTRACT: &str = "CADQOBYHA4DQOBYHA4DQOBYHA4DQOBYHA4DQOBYHA4DQOBYHA4DQP5KR";

fn setup(ttl: u64) -> (Env, Address, Address) {
    let env = Env::default();
    env.ledger().set_timestamp(1_700_000_000);
    env.ledger().set_sequence_number(100);
    env.ledger().set_min_persistent_entry_ttl(16);
    env.ledger().set_min_temp_entry_ttl(1);
    env.ledger().set_max_entry_ttl(3_110_400);
    let admin = Address::generate(&env);
    let contract_id = env.register(HissekiContract, (&admin, ttl));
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
    let work_id = s(&env, "sketch-01");

    let opened = api.open_work(&artist, &work_id, &medium(&env));
    assert_eq!(opened.artist, artist);
    assert_eq!(opened.status, WorkStatus::InProcess);
    assert_eq!(opened.milestone_count, 0);
    assert_eq!(opened.opened_ledger, 100);
    assert_eq!(opened.opened_at, 1_700_000_000);
    assert_eq!(env.events().all().events().len(), 1);

    let opening = api.issue_challenge(&work_id, &artist);
    assert_eq!(opening.challenge_id, 1);
    assert_eq!(opening.issued_ledger, 100);
    assert_eq!(opening.issued_at, 1_700_000_000);
    assert_eq!(opening.expires_at, 1_700_000_000 + 1800);
    assert_hk(&opening.code);
    assert!(env.as_contract(&contract_id, || {
        env.storage()
            .temporary()
            .has(&DataKey::ActiveChallenge(work_id.clone(), opening.challenge_id))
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
    assert_eq!(first.challenge_issued_at, 1_700_000_000);
    assert_eq!(first.ledger, 110);
    assert_eq!(first.timestamp, 1_700_000_060);
    let auths = env.auths();
    assert_eq!(auths.len(), 1);
    assert_eq!(auths[0].0, artist);
    assert!(!env.as_contract(&contract_id, || {
        env.storage()
            .temporary()
            .has(&DataKey::ActiveChallenge(work_id.clone(), opening.challenge_id))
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
    let seal = api.seal_work(&work_id, &final_hash, &Some(timelapse.clone()));
    assert_eq!(env.events().all().events().len(), 1);
    let expected_span = env.ledger().timestamp() - first.timestamp;
    assert_eq!(seal.span_seconds, expected_span);
    assert_eq!(seal.milestone_count, 2);
    assert_eq!(seal.final_export_hash, final_hash);
    assert_eq!(seal.timelapse_hash, Some(timelapse));
    assert!(seal.span_seconds >= 86_400);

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
    assert_eq!(bundle.milestones.get(0).unwrap().challenge_code, opening.code);
    assert_eq!(bundle.milestones.get(1).unwrap().challenge_code, closing.code);

    let counter: u64 = env.as_contract(&contract_id, || {
        env.storage().instance().get(&DataKey::WorkCounter).unwrap()
    });
    let nonce: u64 = env.as_contract(&contract_id, || {
        env.storage().instance().get(&DataKey::ChallengeNonce).unwrap()
    });
    assert_eq!(counter, 1);
    assert_eq!(nonce, 3);
}

#[test]
fn expired_challenge_is_rejected_and_not_consumed_as_success() {
    let (env, _admin, contract_id) = setup(60);
    env.mock_all_auths();
    let api = client(&env, &contract_id);
    let artist = Address::generate(&env);
    let work_id = s(&env, "expiring");
    api.open_work(&artist, &work_id, &medium(&env));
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
        env.storage()
            .temporary()
            .has(&DataKey::ActiveChallenge(work_id.clone(), late.challenge_id))
    }));
}

#[test]
fn challenge_replay_is_rejected() {
    let (env, _admin, contract_id) = setup(1800);
    env.mock_all_auths();
    let api = client(&env, &contract_id);
    let artist = Address::generate(&env);
    let work_id = s(&env, "replay");
    api.open_work(&artist, &work_id, &medium(&env));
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
    let work_id = s(&env, "private");
    let med = medium(&env);

    env.mock_auths(&[soroban_sdk::testutils::MockAuth {
        address: &artist,
        invoke: &soroban_sdk::testutils::MockAuthInvoke {
            contract: &contract_id,
            fn_name: "open_work",
            args: (&artist, work_id.clone(), med.clone()).into_val(&env),
            sub_invokes: &[],
        },
    }]);
    api.open_work(&artist, &work_id, &med);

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
            args: (work_id.clone(), hash(&env, 1), None::<BytesN<32>>).into_val(&env),
            sub_invokes: &[],
        },
    }]);
    let seal = api.try_seal_work(&work_id, &hash(&env, 1), &None);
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
}

#[test]
fn sealed_work_rejects_further_mutation() {
    let (env, _admin, contract_id) = setup(1800);
    env.mock_all_auths();
    let api = client(&env, &contract_id);
    let artist = Address::generate(&env);
    let work_id = s(&env, "final");
    api.open_work(&artist, &work_id, &medium(&env));

    let missing = api.try_seal_work(&work_id, &hash(&env, 1), &None);
    assert_eq!(missing, Err(Ok(HissekiError::NoMilestones)));

    let challenge = api.issue_challenge(&work_id, &artist);
    api.record_milestone(
        &work_id,
        &challenge.challenge_id,
        &hashes(&env, 2),
        &s(&env, "only"),
    );
    api.seal_work(&work_id, &hash(&env, 3), &None);

    let seal_again = api.try_seal_work(&work_id, &hash(&env, 4), &None);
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
    let code = derive_challenge_code(&env, &work_id, 100, 1_700_000_000, 1, &contract);
    assert_eq!(code, s(&env, "HK-UA7K"));
    assert_hk(&code);

    let again = derive_challenge_code(&env, &work_id, 100, 1_700_000_000, 1, &contract);
    assert_eq!(code, again);
    let other_nonce = derive_challenge_code(&env, &work_id, 100, 1_700_000_000, 2, &contract);
    assert_ne!(code, other_nonce);
    assert_hk(&other_nonce);

    for nonce in 1..40u64 {
        assert_hk(&derive_challenge_code(
            &env, &work_id, 100, 1_700_000_000, nonce, &contract,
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

    let work_id = s(&env, &"b".repeat(64));
    api.open_work(&artist, &work_id, &med);
    let duplicate = api.try_open_work(&artist, &work_id, &med);
    assert_eq!(duplicate, Err(Ok(HissekiError::WorkAlreadyExists)));
    let missing = api.try_verify(&s(&env, "missing-work"));
    assert_eq!(missing, Err(Ok(HissekiError::WorkNotFound)));

    let challenge = api.issue_challenge(&work_id, &artist);
    let mut eight = Vec::new(&env);
    for i in 0..8u8 {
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
    let work_id = s(&env, "many");
    api.open_work(&artist, &work_id, &medium(&env));

    for i in 0..64u32 {
        let challenge = api.issue_challenge(&work_id, &artist);
        advance(&env, 1, 1);
        let milestone = api.record_milestone(
            &work_id,
            &challenge.challenge_id,
            &hashes(&env, (i % 250) as u8),
            &s(&env, "step"),
        );
        assert_eq!(milestone.index, i);
    }

    let overflow = api.try_issue_challenge(&work_id, &artist);
    assert_eq!(overflow, Err(Ok(HissekiError::InvalidInput)));
    let bundle = api.verify(&work_id);
    assert_eq!(bundle.milestone_count, 64);
    assert_eq!(bundle.span_seconds, 63);
}

#[test]
#[should_panic]
fn constructor_rejects_ttl_below_minimum() {
    let env = Env::default();
    env.ledger().set_max_entry_ttl(3_110_400);
    let admin = Address::generate(&env);
    env.register(HissekiContract, (&admin, 30u64));
}

#[test]
fn in_process_verify_reports_elapsed_span_without_a_seal() {
    let (env, _admin, contract_id) = setup(1800);
    env.mock_all_auths();
    let api = client(&env, &contract_id);
    let artist = Address::generate(&env);
    let work_id = s(&env, "open");
    api.open_work(&artist, &work_id, &medium(&env));

    let early = api.verify(&work_id);
    assert_eq!(early.milestone_count, 0);
    assert_eq!(early.span_seconds, 0);
    assert!(matches!(early.seal, SealState::Unsealed));

    let first = api.issue_challenge(&work_id, &artist);
    api.record_milestone(&work_id, &first.challenge_id, &hashes(&env, 1), &s(&env, "a"));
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
