import json
from copy import deepcopy
from itertools import product

import pytest

import journey
import sword_cultivation as cultivation
from database import get_db


def post(client, current, action, **values):
    reply = client.post("/api/journey", json={
        "revision": current["revision"], "owner_id": None, "action": action, **values,
    })
    assert reply.status_code == 200, reply.get_json()
    return reply.get_json()


def draft(state, **updates):
    return {key: deepcopy(state[cultivation.KEY][key]) for key in cultivation.EDITABLE} | updates


def test_every_ordered_pair_can_save_and_only_metal_fire_compiles_skills():
    state = journey.default_journey()
    cultivation.initialize(state, journey.new_bead)
    for primary, secondary in product(cultivation.ELEMENTS, repeat=2):
        state[cultivation.KEY] = cultivation.make_draft(state, draft(state, primary=primary, secondary=secondary))
        compiled = journey.compile_journey(state)
        assert compiled["element_pair"] == [primary, secondary]
        assert compiled["skill_unlocks"]["metal_thrust"] is ([primary, secondary] == cultivation.METAL_FIRE)
        expected_profile = "gold_fire_v1" if [primary, secondary] == cultivation.METAL_FIRE else None
        assert compiled.get("action_profile") == expected_profile
        assert compiled.get("normal_sword_profile") == (cultivation.QINGFENG_FORGING_PROFILE if expected_profile else None)
        assert compiled.get("sword_guard_profile") == ("sword_guard_v2" if expected_profile else None)
        assert compiled.get("gold_fire_skill_profile") == (cultivation.SKILL_PROFILE if expected_profile else None)
        assert compiled.get("gold_fire_basic_profile") == (cultivation.BASIC_PROFILE if expected_profile else None)


def test_sets_and_sockets_do_not_change_paired_skills():
    state = journey.default_journey()
    cultivation.initialize(state, journey.new_bead)
    forge = ["qian.core", "qian.trace", "qian.mind"]
    state["beads"].extend(journey.new_bead(key) for key in forge[1:])
    slots = ["metal_thrust", "fire_brand", None, None]
    state[cultivation.KEY] = cultivation.make_draft(state, draft(state, slots=slots, sockets=forge[:2]))
    two = journey.compile_journey(state)
    state[cultivation.KEY] = cultivation.make_draft(state, draft(state, sockets=forge))
    three = journey.compile_journey(state)
    assert not two["set_progress"][0]["active"]
    assert three["set_progress"][0]["active"]
    assert three["bead_stats"]["slash_damage"] == two["bead_stats"]["slash_damage"] + 2.5
    assert three["skills"] == two["skills"]
    assert three["element_pair"] == two["element_pair"]


def test_v2_trial_victories_unlock_four_slots_and_preserve_preset(client):
    current = client.get("/api/journey?cultivation=1").get_json()
    assert not current["cultivation_migration"]["required"]
    assert not current["state"][cultivation.KEY]["confirmed"]
    attempt = client.post("/api/journey", json={
        "revision": current["revision"], "owner_id": None, "action": "cultivate",
        cultivation.KEY: draft(current["state"], slots=["sword_ultimate", None, None, None]),
    })
    assert attempt.status_code == 400
    current = post(client, current, "cultivate", cultivation_v2=draft(
        current["state"], slots=["metal_thrust", "fire_brand", None, None],
    ))
    for victories in (1, 2, 3):
        trial = post(client, current, "start", realm_id="wood")
        trial_id = trial["state"]["active_trial"]["id"]
        assert trial["trial_compiled"]["action_profile"] == "gold_fire_v1"
        assert trial["trial_compiled"]["normal_sword_profile"] == cultivation.QINGFENG_FLOW_PROFILE
        assert trial["trial_compiled"]["gold_fire_skill_profile"] == cultivation.SKILL_PROFILE
        assert trial["trial_compiled"]["gold_fire_basic_profile"] == cultivation.BASIC_PROFILE
        assert trial["trial_compiled"]["skills"][0]["mechanic"] == "forge_edge"
        assert trial["trial_compiled"]["skills"][1]["mechanic"] == "leap_slam"
        values = dict(trial_id=trial_id, win=True, exit_id="exit",
                      defeated_ids=[f"enemy-{number}" for number in range(1, 7)])
        current = post(client, trial, "settle", **values)
        assert current["state"][cultivation.KEY]["victories"] == victories
        assert post(client, trial, "settle", **values)["replayed"]
    slots = ["fire_brand", "retreat_slash", "metal_thrust", "sword_ultimate"]
    current = post(client, current, "cultivate", cultivation_v2=draft(
        current["state"], slots=slots, enhancement="long",
    ))
    assert current["compiled"]["skills"][0]["fire_damage"] == 15
    assert current["compiled"]["skills"][2]["reach_bonus"] == 24
    assert current["compiled"]["skills"][3]["recall_auto"] == .62
    current = post(client, current, "cultivate", cultivation_v2=draft(
        current["state"], primary="fire", secondary="metal", slots=[None] * 4, enhancement=None,
    ))
    assert current["compiled"]["skills"] == [None] * 4
    trial = post(client, current, "start", realm_id="fire")
    current = post(client, trial, "abandon", trial_id=trial["state"]["active_trial"]["id"])
    current = post(client, current, "cultivate", cultivation_v2=draft(
        current["state"], primary="metal", secondary="fire",
    ))
    assert [item["id"] for item in current["compiled"]["skills"]] == slots


def test_existing_save_migration_closes_trial_and_preserves_assets(app, client):
    current = client.get("/api/journey").get_json()
    before = post(client, current, "start", realm_id="fire")
    trial = before["state"]["active_trial"]
    before_beads = before["state"]["beads"]
    current = client.get("/api/journey?cultivation=1").get_json()
    preview = current["cultivation_migration"]
    assert preview["required"] and preview["ends_trial"]
    after = post(client, current, "migrate_cultivation", revisions=preview["revisions"])
    assert after["state"]["active_trial"] is None
    assert after["state"]["progress"] == before["state"]["progress"]
    actual_beads = {item["id"]: item for item in after["state"]["beads"]}
    assert all(actual_beads[item["id"]] == item for item in before_beads)
    assert "cultivation_archive" not in after["state"]
    repeated = post(client, current, "migrate_cultivation", revisions=preview["revisions"])
    assert repeated["replayed"] and repeated["revision"] == after["revision"]

    with app.app_context():
        row = get_db().execute("SELECT receipt_json FROM journey_results WHERE slot='local' AND trial_id=?",
                               (trial["id"],)).fetchone()
        assert json.loads(row["receipt_json"])["reason"] == "cultivation_upgrade"




def test_pending_sources_keep_all_bead_instances_and_numeric_affixes(app, client):
    from array_lab import default_lab_state
    from shared_rules import default_state

    legacy = default_state()
    legacy["inventory"] = [{
        "id": "legacy-gold-1", "name": "旧金珠", "element": "metal", "quality": 1, "level": 17, "xp": 4,
        "affixes": [{"key": "attack", "label": "锋锐", "value": 10},
                    {"key": "armorBreak", "label": "断甲", "value": 8}],
    }]
    lab = default_lab_state()
    with app.app_context():
        db = get_db()
        db.execute("INSERT INTO game_saves (slot,state_json,revision) VALUES ('local',?,1)",
                   (json.dumps(legacy),))
        db.execute("INSERT INTO array_lab_saves (slot,state_json,revision) VALUES ('local',?,1)",
                   (json.dumps(lab),))
        db.commit()
    current = client.get("/api/journey?cultivation=1").get_json()
    preview = current["cultivation_migration"]
    assert preview["required"] and preview["bead_count"] == 1 + len(lab["beads"])
    upgraded = post(client, current, "migrate_cultivation", revisions=preview["revisions"])
    records = {b["id"]: b for b in upgraded["state"]["cultivation_legacy_beads"]}
    old = records["legacy:legacy-gold-1"]
    assert old["level"] == 17 and old["xp"] == 4 and old["affixes"] == legacy["inventory"][0]["affixes"]
    assert set(records) == {"legacy:legacy-gold-1", *("lab:" + bead["id"] for bead in lab["beads"])}
    saved = post(client, upgraded, "cultivate", cultivation_v2=draft(upgraded["state"], sockets=[old["id"]]))
    traits = saved["compiled"]["bead_catalog"][old["id"]]
    assert traits["stats"] == {"slash_damage": 2.5}
    assert [item["stat"] for item in traits["affixes"]] == ["slash_damage", None]


def test_default_api_requires_new_cultivation(tmp_path):
    from app import create_app

    app = create_app({"TESTING": True, "SECRET_KEY": "test", "DATABASE": str(tmp_path / "new.sqlite3")})
    client = app.test_client()
    data = client.get("/api/journey").get_json()
    assert cultivation.KEY in data["state"]
    payload = {"owner_id": None, "revision": data["revision"]}
    assert client.post("/api/journey", json={**payload, "action": "start", "realm_id": "fire"}).status_code == 400
    assert client.post("/api/journey/practice-preview", json={**payload, "recipe_id": "li-gen"}).status_code == 400
    assert client.get("/api/journey/unify-preview").status_code == 410


def test_stale_migration_preview_does_not_rewrite_newer_trial_state(client):
    current = client.get("/api/journey").get_json()
    old = post(client, current, "start", realm_id="fire")
    preview = client.get("/api/journey?cultivation=1").get_json()
    trial = old["state"]["active_trial"]
    changed = post(client, old, "checkpoint", trial_id=trial["id"],
                   defeated_ids=["enemy-1", "enemy-2", "enemy-3"])

    stale = client.post("/api/journey", json={
        "action": "migrate_cultivation", "owner_id": None,
        "revision": changed["revision"], "revisions": preview["cultivation_migration"]["revisions"],
    })
    assert stale.status_code == 409
    latest = client.get("/api/journey?cultivation=1").get_json()
    assert latest["revision"] == changed["revision"]
    assert latest["state"]["active_trial"]["checkpoint"] == "swordstone"
    assert latest["cultivation_migration"]["required"] is True


def test_migration_validation_failure_rolls_back_trial_receipt(app, client, monkeypatch):
    original = client.get("/api/journey").get_json()
    old = post(client, original, "start", realm_id="fire")
    trial_id = old["state"]["active_trial"]["id"]
    preview = client.get("/api/journey?cultivation=1").get_json()
    validate = journey.validate_build

    def reject_converted_build(state):
        if cultivation.KEY in state:
            raise ValueError("test migration rollback")
        return validate(state)

    with monkeypatch.context() as patch:
        patch.setattr(journey, "validate_build", reject_converted_build)
        rejected = client.post("/api/journey", json={
            "action": "migrate_cultivation", "owner_id": None,
            "revision": old["revision"], "revisions": preview["cultivation_migration"]["revisions"],
        })
    assert rejected.status_code == 400
    current = client.get("/api/journey").get_json()
    assert current["revision"] == old["revision"]
    assert current["state"] == old["state"]
    with app.app_context():
        receipt = get_db().execute(
            "SELECT 1 FROM journey_results WHERE slot=? AND trial_id=?", ("local", trial_id)
        ).fetchone()
        assert receipt is None

def test_formal_cultivation_replay_does_not_overwrite_a_newer_trial(app, client):
    app.config["LEGACY_DIAGNOSTICS"] = False
    other_window = app.test_client()
    guest = {"save_id": "guest"}
    endpoint = "/api/journey?save_id=guest"
    fresh = client.get(endpoint).get_json()
    equipped = ["metal_thrust", "fire_brand", None, None]
    saved = post(client, fresh, "cultivate", **guest, cultivation_v2=draft(
        fresh["state"], slots=equipped,
    ))
    cached = other_window.get(endpoint).get_json()
    started = post(client, saved, "start", **guest, realm_id="fire", map_id="ridge")
    trial = started["state"]["active_trial"]
    frozen = trial["compiled"]
    assert trial["layout_revision"] == "d07"
    assert frozen["element_pair"] == cultivation.METAL_FIRE
    assert [skill["id"] if skill else None for skill in frozen["skills"]] == equipped

    change = {
        **guest, "owner_id": None, "action": "cultivate",
        "cultivation_v2": draft(cached["state"], palace="kun", sockets=["qian.core"]),
    }
    stale = other_window.post("/api/journey", json={**change, "revision": cached["revision"]})
    assert stale.status_code == 409
    locked = other_window.post("/api/journey", json={**change, "revision": started["revision"]})
    assert locked.status_code == 400
    assert "冻结" in locked.get_json()["error"]
    unchanged = other_window.get(endpoint).get_json()
    assert unchanged["revision"] == started["revision"]
    assert unchanged["state"] == started["state"]
    assert unchanged["trial_compiled"] == frozen

    layout = journey.trial_layout(trial)
    checkpoint = post(client, started, "checkpoint", **guest, trial_id=trial["id"],
                      defeated_ids=layout["checkpoint"]["cleared_ids"])
    assert checkpoint["state"]["active_trial"]["compiled"] == frozen
    victory = {
        **guest, "trial_id": trial["id"], "win": True,
        "defeated_ids": layout["required_ids"], "exit_id": layout["exit"]["id"],
    }
    settled = post(client, checkpoint, "settle", **victory)
    receipt = settled["receipt"]
    assert receipt["outcome"] == "victory" and receipt["cultivation_victories"] == 1
    assert settled["state"]["progress"]["victories"] == 1
    assert settled["state"]["progress"]["route_clears"]["fire:ridge"] == 1
    assert settled["compiled"]["skill_unlocks"]["retreat_slash"]
    assert {award["id"]: award["amount"] for award in receipt["xp_awards"]} == {
        "qian.core": 20, "li.core": 20,
    }
    assert {drop["id"] for drop in receipt["drops"]} == {"li.core", "li.trace", "li.mind"}

    pending = post(client, settled, "cultivate", **guest, cultivation_v2=draft(
        settled["state"], primary="fire", secondary="metal", palace="kun",
        sockets=["qian.core"], slots=[None] * 4,
    ))
    newer = post(client, pending, "start", **guest, realm_id="fire", map_id="ridge")
    next_trial = newer["state"]["active_trial"]
    assert next_trial["id"] != trial["id"]
    assert next_trial["compiled"]["element_pair"] == ["fire", "metal"]
    assert next_trial["compiled"]["skills"] == [None] * 4

    replay = post(other_window, checkpoint, "settle", **victory)
    assert replay["replayed"] and replay["receipt"] == receipt
    assert replay["revision"] == newer["revision"]
    assert replay["state"] == newer["state"]
    assert replay["trial_compiled"] == next_trial["compiled"]

    conflicting_replay = other_window.post("/api/journey", json={
        **victory, "action": "settle", "owner_id": None,
        "revision": checkpoint["revision"], "win": False,
    })
    assert conflicting_replay.status_code == 400
    assert "不能改写结果" in conflicting_replay.get_json()["error"]

    with app.app_context():
        db = get_db()
        saved_row = db.execute(
            "SELECT state_json, revision FROM journey_saves WHERE slot=?", ("local",),
        ).fetchone()
        assert saved_row["revision"] == newer["revision"]
        raw_state = json.loads(saved_row["state_json"])
        assert raw_state["active_trial"] == next_trial
        assert raw_state["beads"] == settled["state"]["beads"]
        assert raw_state["progress"]["victories"] == settled["state"]["progress"]["victories"]
        assert raw_state[cultivation.KEY]["victories"] == 1
        result_rows = db.execute(
            "SELECT trial_id, receipt_json FROM journey_results WHERE slot=?", ("local",),
        ).fetchall()
        assert len(result_rows) == 1 and result_rows[0]["trial_id"] == trial["id"]
        assert json.loads(result_rows[0]["receipt_json"]) == receipt


@pytest.mark.parametrize("previous_normal_profile, previous_guard", [
    (None, None), ("qingfeng_v1", None), ("qingfeng_v1", "sword_guard_v1"),
], ids=["078-three-cuts", "081-four-forms", "082-sword-guard"])
def test_previous_active_trial_reloads_with_frozen_combat_profiles(app, client, previous_normal_profile, previous_guard):
    current = client.get("/api/journey?cultivation=1").get_json()
    current = post(client, current, "cultivate", cultivation_v2=draft(
        current["state"], slots=["metal_thrust", "fire_brand", None, None],
    ))
    trial = post(client, current, "start", realm_id="fire")
    assert trial["trial_compiled"]["normal_sword_profile"] == cultivation.QINGFENG_FLOW_PROFILE
    assert trial["trial_compiled"]["sword_guard_profile"] == "sword_guard_v1"
    # Restore the shape used by each previous release, without rewriting it on load.
    with app.app_context():
        db = get_db()
        state, _ = journey.read_journey("local")
        capacity = journey.CONFIG["ranks"][state["rank"]]["capacity"]
        compiled = cultivation.compile_build(state, capacity, skill_v1=False)
        state["active_trial"]["compiled"] = compiled
        if previous_normal_profile is None:
            compiled.pop("normal_sword_profile")
        if previous_guard is None:
            compiled.pop("sword_guard_profile")
        db.execute("UPDATE journey_saves SET state_json=? WHERE slot='local'", (json.dumps(state),))
        db.commit()

    loaded = client.get("/api/journey?cultivation=1").get_json()
    assert loaded["state"]["active_trial"]["id"] == trial["state"]["active_trial"]["id"]
    assert loaded["compiled"]["normal_sword_profile"] == cultivation.QINGFENG_FLOW_PROFILE
    assert loaded["compiled"]["sword_guard_profile"] == "sword_guard_v1"
    assert loaded["trial_compiled"]["action_profile"] == "gold_fire_v1"
    assert loaded["trial_compiled"].get("normal_sword_profile") == previous_normal_profile
    assert loaded["trial_compiled"].get("sword_guard_profile") == previous_guard
    assert "gold_fire_skill_profile" not in loaded["trial_compiled"]
    assert loaded["trial_compiled"]["skills"][1]["cooldown"] == 1.5
    assert loaded["trial_compiled"]["skills"][0]["tip_start"] == .75


def test_085_frozen_v1_and_shared_frontend_fixture(app, client):
    from pathlib import Path

    fixture = Path(__file__).parent / "helpers/gold-basics-build.json"
    assert json.loads(fixture.read_text("utf-8")) == cultivation.CONFIG["gold_fire_basics"]
    assert cultivation.basic_skill("metal_thrust", "light", 2)["cost"] == 10
    assert cultivation.basic_skill("metal_thrust", "long", 2)["reach_bonus"] == 24
    current = client.get("/api/journey?cultivation=1").get_json()
    current = post(client, current, "cultivate", cultivation_v2=draft(
        current["state"], slots=["fire_brand", "metal_thrust", None, None],
    ))
    started = post(client, current, "start", realm_id="fire")
    assert started["trial_compiled"]["skills"][0]["mechanic"] == "leap_slam"
    with app.app_context():
        db = get_db()
        state, _ = journey.read_journey("local")
        capacity = journey.CONFIG["ranks"][state["rank"]]["capacity"]
        legacy = cultivation.compile_build(state, capacity, basics_v2=False)
        state["active_trial"]["compiled"] = legacy
        db.execute("UPDATE journey_saves SET state_json=? WHERE slot='local'", (json.dumps(state),))
        db.commit()
    restored = client.get("/api/journey?cultivation=1").get_json()
    assert restored["trial_compiled"] == legacy
    assert restored["trial_compiled"]["skills"][0]["id"] == "fire_brand"
    assert restored["trial_compiled"]["skills"][0]["burn_duration"] == 3
    assert restored["compiled"]["gold_fire_basic_profile"] == cultivation.BASIC_PROFILE


def test_087_frozen_previous_basics_and_current_catalog(app, client):
    app.config["GOLD_FIRE_087_FIXTURE"] = True
    previous = cultivation.basic_skill("retreat_slash")
    current = cultivation.basic_skill("retreat_slash", ember=True)
    changed = {key for key, value in current.items() if value != previous[key]}
    assert changed == {"advance_time", "advance_distance"}
    assert (previous["advance_time"], previous["advance_distance"]) == (.10, 58)
    assert (current["advance_time"], current["advance_distance"]) == (.125, 96)
    assert cultivation.basic_skill("sword_ultimate", ember=True) == cultivation.basic_skill("sword_ultimate")
    initial = client.get("/api/journey?cultivation=1").get_json()
    catalog = initial["config"][cultivation.KEY]["gold_fire_basics"]
    assert next(item for item in catalog if item["id"] == "retreat_slash") == current
    initial = post(client, initial, "cultivate", cultivation_v2=draft(initial["state"]))
    started = post(client, initial, "start", realm_id="fire")
    assert started["trial_compiled"]["gold_fire_basic_revision"] == cultivation.BASIC_REVISION
    with app.app_context():
        db = get_db()
        state, _ = journey.read_journey("local")
        capacity = journey.CONFIG["ranks"][state["rank"]]["capacity"]
        old = cultivation.compile_build(state, capacity, ember=False)
        state["active_trial"]["compiled"] = old
        db.execute("UPDATE journey_saves SET state_json=? WHERE slot='local'", (json.dumps(state),))
        db.commit()
    restored = client.get("/api/journey?cultivation=1").get_json()
    assert restored["trial_compiled"] == old
    assert "gold_fire_basic_revision" not in old
    assert restored["compiled"]["gold_fire_basic_revision"] == cultivation.BASIC_REVISION


def test_088_new_trial_preserves_frozen_087(app, client):
    initial = client.get("/api/journey?cultivation=1").get_json()
    initial = post(client, initial, "cultivate", cultivation_v2=draft(initial["state"]))
    started = post(client, initial, "start", realm_id="fire")
    assert started["trial_compiled"]["gold_fire_basic_revision"] == cultivation.TRAILS_REVISION
    with app.app_context():
        db = get_db()
        state, _ = journey.read_journey("local")
        capacity = journey.CONFIG["ranks"][state["rank"]]["capacity"]
        old = cultivation.compile_build(state, capacity, trails=False)
        state["active_trial"]["compiled"] = old
        db.execute("UPDATE journey_saves SET state_json=? WHERE slot='local'", (json.dumps(state),))
        db.commit()
    restored = client.get("/api/journey?cultivation=1").get_json()
    assert restored["trial_compiled"] == old
    assert restored["trial_compiled"]["normal_sword_profile"] == "qingfeng_v1"
    assert restored["compiled"]["normal_sword_profile"] == cultivation.QINGFENG_FLOW_PROFILE
    assert restored["compiled"]["gold_fire_basic_revision"] == cultivation.TRAILS_REVISION
    current = restored["config"][cultivation.KEY]["gold_fire_basics"]
    assert next(s for s in current if s["id"] == "retreat_slash")["advance_distance"] == 192


def test_forging_revision_is_opt_in_for_frozen_trials(app, client):
    initial = client.get("/api/journey?cultivation=1").get_json()
    initial = post(client, initial, "cultivate", cultivation_v2=draft(initial["state"]))
    equipped = post(client, initial, "cultivate", cultivation_v2=draft(
        initial["state"], slots=["metal_thrust", "fire_brand", None, None]))
    before = post(client, equipped, "start", realm_id="fire")
    old = before["trial_compiled"]
    app.config["GOLD_FIRE_TUNING_FIXTURE"] = True
    resumed = client.get("/api/journey?cultivation=1").get_json()
    assert resumed["trial_compiled"] == old
    new = resumed["compiled"]
    assert new["gold_fire_basic_revision"] == "forge_crossing_v1"
    assert new["normal_sword_profile"] == "qingfeng_v3"
    assert new["sword_guard_profile"] == "sword_guard_v2"
    assert new["skills"][1]["mechanic"] == "thunder_cross"
    assert new["skills"][0]["final_fire_share"] == .25


def test_rotating_slam_keeps_old_frozen_skill_and_reuses_third_slot(app, client):
    app.config["GOLD_FIRE_TUNING_FIXTURE"] = True
    current = client.get("/api/journey?cultivation=1").get_json()
    post(client, current, "cultivate", cultivation_v2=draft(current["state"]))
    with app.app_context():
        state, _ = journey.read_journey("local")
        build = state[cultivation.KEY]
        build.update(victories=2, slots=["metal_thrust", "fire_brand", "retreat_slash", None])
        db = get_db()
        db.execute("UPDATE journey_saves SET state_json=? WHERE slot='local'", (json.dumps(state),))
        db.commit()
    current = client.get("/api/journey?cultivation=1").get_json()
    old = post(client, current, "start", realm_id="fire")
    assert old["trial_compiled"]["skills"][2]["mechanic"] == "swallow_return"
    app.config["GOLD_FIRE_SLAM_FIXTURE"] = True
    current = client.get("/api/journey?cultivation=1").get_json()
    assert current["trial_compiled"] == old["trial_compiled"]
    current = post(client, current, "abandon", trial_id=current["state"]["active_trial"]["id"])
    new = post(client, current, "start", realm_id="fire")["trial_compiled"]
    assert new["gold_fire_basic_revision"] == cultivation.ROTATING_SLAM_REVISION
    assert new["skills"][1]["mechanic"] == "thunder_cross"
    slam = new["skills"][2]
    assert slam["id"] == "retreat_slash"
    assert (slam["name"], slam["mechanic"]) == ("旋锋震炉", "leap_slam")
    assert (slam["cost"], slam["damage"], slam["fire_damage"], slam["required_wins"]) == (22, 24, 15, 1)


def test_107_ultimate_damage_compiled_once():
    import afang_experience
    assert cultivation.SKILLS["sword_ultimate"]["damage"] == 24 * 5
    active = afang_experience.preview_build()["skills"][-1]
    assert active["id"] == "sword_ultimate"
    assert active["damage"] == cultivation.basic_skill("sword_ultimate")["damage"] == 34 * 5
    assert cultivation.v1_skill(active) == active
    assert (active["max_targets"], active["recall_auto"], active["cost"]) == (4, .62, 0)
