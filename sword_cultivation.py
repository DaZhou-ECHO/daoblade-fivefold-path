"""Versioned sword cultivation. Beads and palace stats never compile active skills."""
from copy import deepcopy

VERSION = 1
KEY = "cultivation_v2"
ELEMENTS = {"metal": "金", "wood": "木", "water": "水", "fire": "火", "earth": "土"}
METAL_FIRE = ["metal", "fire"]
STATS = {
    "metal": ("slash_damage", .5), "wood": ("max_hp", 2), "water": ("qi_regen", .15),
    "fire": ("max_qi", 1), "earth": ("defense", .25),
}
# 已支持旧百分比词条按小幅固定值计入，保留原词条供玩家核对。
HISTORICAL_NUMERIC_AFFIXES = {
    "attack": ("slash_damage", .1), "hp": ("max_hp", .5), "qiMax": ("max_qi", .25),
    "qiRegen": ("qi_regen", .02), "defense": ("defense", .1),
}
PALACES = {
    "qian": ("乾", {"slash_damage": 2}, "普通劈砍基础伤害 +2"),
    "kun": ("坤", {"max_hp": 15}, "最大气血 +15"),
    "zhen": ("震", {}, "劈砍轻击退"),
    "xun": ("巽", {"move_speed": 12}, "移动速度 +12"),
    "kan": ("坎", {"qi_cast_discount": 2}, "基础剑气耗气 −2，最低 1"),
    "li": ("离", {"max_qi": 10}, "最大剑意 +10"),
    "gen": ("艮", {"defense": 2}, "防御 +2"),
    "dui": ("兑", {"qi_regen": 1}, "自然回气 +1/秒"),
}
SETS = (
    {"id": "edge", "name": "锋纹", "members": ["qian.core", "qian.trace", "qian.mind"], "stat": "slash_damage", "bonus": 2},
    {"id": "flame", "name": "焰纹", "members": ["li.core", "li.trace", "li.mind"], "stat": "max_qi", "bonus": 8},
)
SETS_BY_BEAD = {key: item["id"] for item in SETS for key in item["members"]}
SKILLS = {
    "metal_thrust": dict(name="贯锋剑", element="metal", type="basic", required_wins=0,
                         description="沿前方窄线穿透至多两人，射程末四分之一的首个合格目标额外受伤。",
                         damage=18, cost=12, cooldown=1.5, range=300, max_targets=2,
                         vertical_reach=40, tip_start=0.75, tip_bonus=4),
    "fire_brand": dict(name="离火引", element="fire", type="basic", required_wins=0,
                       description="点燃身前最近的一名敌人，再次命中刷新灼烧。", damage=18, cost=12, cooldown=1.5,
                       range=124, max_targets=1, vertical_reach=46, burn_duration=3),
    "retreat_slash": dict(name="掠锋退斩", element="metal", type="basic", required_wins=1,
                           description="先退步，再从实际停点朝原方向回斩。地形会截短后撤，可被打断。",
                           damage=14, cost=14, cooldown=4, range=144, max_targets=2,
                           vertical_reach=46, retreat_distance=72, retreat_first=True),
    "sword_ultimate": dict(name="万剑归宗", element="metal", type="ultimate", required_wins=3,
                           description="剑势满时向前唤出群剑，最多伤及四个目标。", damage=120, cost=0,
                           cooldown=0, range=340, max_targets=4),
}
THRUST_ENHANCEMENTS = {
    "long": {"name": "长锋", "range": 330},
    "light": {"name": "轻锋", "cost": 10},
}
FIRE_BRAND_ADVANCED_DURATION = 4
SKILL_PROFILE = "gold_fire_skills_v1"
SKILL_RULES = {
    "metal_thrust": dict(
        startup=.11, active=.05, recovery=.17, tip_distance=180,
        description="沿窄线穿透至多两敌。180 起的首个剑尖目标 +4，命中离火符可提前兑现一跳。",
    ),
    "fire_brand": dict(
        startup=.08, active=.05, recovery=.15, cooldown=2,
        description="近身点燃最近一敌。离火符可由剑尖或归宗提前兑现原有灼烧，蓄剑气只留普通火。",
    ),
    "retreat_slash": dict(
        startup=.12, active=.05, recovery=.20, defend_after=.27, defend_min_retreat=24,
        description="从实际退步停点回斩，无闪避免伤。退满 24 且命中，收招后段可接格挡或闪避。",
    ),
    "sword_ultimate": dict(
        startup=.24, active=.07, recovery=.14, range=330, vertical_reach=65, damage=170,
        recall_buffer=.34, recall_open=.42, recall_auto=.62,
        description="满剑势布剑，布好后可移动。再次点按提前收剑，或等待自动收剑。最多一敌兑现两跳离火。",
    ),
}


BASIC_PROFILE = "gold_fire_basics_v2"
BASIC_REVISION = "ember_motion_v1"
TRAILS_REVISION = "blade_trails_v1"
FORGING_REVISION = "forge_crossing_v1"
ROTATING_SLAM_REVISION = "forge_crossing_slam_v1"
QINGFENG_FORGING_PROFILE = "qingfeng_v3"
QINGFENG_FLOW_PROFILE = "qingfeng_v2"
BASIC_RULES = {
    "metal_thrust": dict(
        name="炉火缠锋", mechanic="forge_edge", damage=0, cost=12, cooldown=10,
        startup=.12, recovery=.10, duration=8, charges=4,
        damage_scale=1.20, reach_bonus=14,
        description="附刃后八秒内强化四次地面青锋出剑。挥空也计一次，可暂停连段转防。",
    ),
    "fire_brand": dict(
        name="旋锋震炉", mechanic="leap_slam", element="metal", damage=24, cost=22, cooldown=8,
        startup=.10, jump_speed=440, air_speed=140, dive_speed=640, min_height=8, air_limit=1,
        recovery=.26, fire_delay=.18, range=108, hit_top=-76, hit_bottom=4,
        fire_range=116, fire_top=-128, fire_damage=12, max_targets=5, lift_speed=280, boss_stagger=.16,
        description="跃起转体，落地以金锋击飞近敌。短延迟后同点爆火，首领仅在可硬直时失衡。",
    ),
    "retreat_slash": dict(
        name="惊鸿折锋", mechanic="swallow_return", damage=16, cost=14, cooldown=4.5,
        startup=.075, advance_time=.10, advance_distance=58, recovery=.14,
        range=74, low=22, high=52, recast_window=1.20,
        retreat_distance=72, retreat_time=.12, brake=.06, follow_window=1,
        follow_windup=.055, follow_active=.075, follow_recovery=.110,
        follow_scale=1.25, follow_reach=28, follow_low=22, follow_high=49,
        description="踏步窄刺。命中并收势后再次点按本槽可撤步，随后普攻变为折步拔锋。",
    ),
}


def basic_skill(skill_id, enhancement=None, victories=0, *, ember=False, trails=False, forging=False, rotating_slam=False):
    if skill_id == "sword_ultimate":
        return v1_skill({"id": skill_id, **SKILLS[skill_id]})
    base = SKILLS[skill_id]
    skill = {"id": skill_id, "type": base["type"], "element": base["element"],
             "required_wins": base["required_wins"], **BASIC_RULES[skill_id]}
    if rotating_slam and skill_id == "retreat_slash":
        return {
            **skill, **BASIC_RULES["fire_brand"],
            "fire_damage": BASIC_RULES["fire_brand"]["fire_damage"] + (3 if victories >= 2 else 0),
            "description": "跃起转身下砸，落地先出金锋并击飞近敌，短延迟后原地喷火。也可从空中起手。",
        }
    if ember and skill_id == "retreat_slash":
        skill.update(advance_time=.125, advance_distance=96)
    if trails and skill_id == "retreat_slash":
        skill.update(advance_time=.125, advance_distance=192)
    if trails and skill_id == "fire_brand":
        skill["description"] = "可在地面或空中起手。触地击飞并裂地，短延迟后喷火。"
    if victories >= 2:
        if skill_id == "metal_thrust":
            skill["reach_bonus"] += 10 if enhancement == "long" else 0
            skill["cost"] -= 2 if enhancement == "light" else 0
        if skill_id == "fire_brand":
            skill["fire_damage"] += 3
    if forging and skill_id == "fire_brand":
        skill.update(name="惊雷回焰", mechanic="thunder_cross", startup=.075, advance_time=.100,
                     advance_distance=160, recovery=.100, retreat_time=.120, retreat_distance=120,
                     brake=.140, recast_window=1.2, range=18, low=20, high=56, fire_range_scale=1.2,
                     description="前冲金锋。挥空也可再次按同槽，后撤途中向前斩出火焰。")
    if forging and skill_id == "metal_thrust":
        skill.update(final_reach=32, final_targets=3, final_fire_share=.25,
                     description="前三次附金锋，第四次出剑转为金火广斩。挥空也消耗次数。")
    return skill


def v1_skill(skill):
    return {**skill, **SKILL_RULES.get(skill["id"], {})}


def use_v1_skills(compiled):
    if compiled.get("action_profile") == "gold_fire_v1":
        compiled["gold_fire_skill_profile"] = SKILL_PROFILE
        compiled["skills"] = [v1_skill(skill) if skill else None for skill in compiled["skills"]]
    return compiled


def thrust_stats(enhancement):
    skill = SKILLS["metal_thrust"]
    option = THRUST_ENHANCEMENTS.get(enhancement, {})
    return {stat: option.get(stat, skill[stat]) for stat in ("range", "cost")}


CONFIG = {
    "version": VERSION, "elements": ELEMENTS, "sets": SETS,
    "skills": [{"id": key, **skill} for key, skill in SKILLS.items()],
    "gold_fire_skill_profile": SKILL_PROFILE,
    "gold_fire_basic_profile": BASIC_PROFILE,
    "gold_fire_basics": [basic_skill(key) for key in SKILLS],
    "gold_fire_basic_upgrades": {
        key: basic_skill("metal_thrust", key, 2) for key in ("long", "light")
    },
    "gold_fire_advanced_slam": basic_skill("fire_brand", victories=2),
    "gold_fire_skills": [v1_skill({"id": key, **skill}) for key, skill in SKILLS.items()],
    "thrust_enhancements": [
        {"id": key, "name": option["name"], **thrust_stats(key)}
        for key, option in THRUST_ENHANCEMENTS.items()
    ],
    "fire_brand_advanced_duration": FIRE_BRAND_ADVANCED_DURATION,
    "palaces": [{"id": key, "name": name, "description": desc} for key, (name, _, desc) in PALACES.items()],
}
EDITABLE = {"primary", "secondary", "sockets", "palace", "enhancement", "slots"}


def initialize(state, new_bead):
    """Keep existing bead identities. Grant each instructional bead only if absent."""
    owned = {b["id"] for b in state["beads"]}
    for key in ("qian.core", "li.core"):
        if key not in owned:
            state["beads"].append(new_bead(key))
    state[KEY] = {
        "primary": "metal", "secondary": "fire", "sockets": ["qian.core", "li.core"],
        "palace": "gen", "victories": 0, "enhancement": None, "slots": [None] * 4,
        "confirmed": False,
    }


def beads_for(state):
    return {bead["id"]: bead for bead in state["beads"] + state.get("cultivation_legacy_beads", [])}


def make_draft(state, values):
    if not isinstance(values, dict) or set(values) != EDITABLE:
        raise ValueError("本命剑培养字段无效")
    previous = state[KEY]
    values = deepcopy(values)
    if [values["primary"], values["secondary"]] != METAL_FIRE:
        if values["enhancement"] is not None or values["slots"] != [None] * 4:
            raise ValueError("待完成组合不能装配招式")
        # 金火剑诀装配留在存档，切回时恢复。
        values["enhancement"] = previous["enhancement"]
        values["slots"] = deepcopy(previous["slots"])
    return {**values, "victories": previous["victories"], "confirmed": True}


def validate(state, capacity):
    build = state[KEY]
    if set(build) != EDITABLE | {"victories", "confirmed"}:
        raise ValueError("本命剑培养数据无效")
    for key, allowed in (("primary", ELEMENTS), ("secondary", ELEMENTS), ("palace", PALACES)):
        if type(build[key]) is not str or build[key] not in allowed:
            raise ValueError("五行或八宫选择无效")
    wins = build["victories"]
    if type(wins) is not int or not 0 <= wins <= 3 or type(build["confirmed"]) is not bool:
        raise ValueError("剑诀进度无效")
    sockets, owned = build["sockets"], beads_for(state)
    if (
        not isinstance(sockets, list) or len(sockets) > capacity
        or any(type(key) is not str or key not in owned for key in sockets)
        or len(sockets) != len(set(sockets))
    ):
        raise ValueError("剑槽容量、珠子归属或重复装配无效")
    enhancement = build["enhancement"]
    if enhancement is not None and (type(enhancement) is not str or enhancement not in THRUST_ENHANCEMENTS or wins < 2):
        raise ValueError("贯锋剑强化尚未解锁")
    slots = build["slots"]
    if not isinstance(slots, list) or len(slots) != 4:
        raise ValueError("需要三个基础槽和一个终极槽")
    equipped = []
    for index, key in enumerate(slots):
        if key is None:
            continue
        if type(key) is not str or key not in SKILLS:
            raise ValueError("招式无效")
        skill = SKILLS[key]
        if (skill["type"] == "ultimate") != (index == 3) or wins < skill["required_wins"] or not build["confirmed"]:
            raise ValueError("该招式未解锁或不适用于此槽")
        equipped.append(key)
    if len(set(equipped)) != len(equipped):
        raise ValueError("同一招式不可重复装备")


def bead_traits(key, bead):
    stat, rate = STATS[bead["element"]]
    bonuses = {stat: min(bead["level"], 3) * rate}
    affixes = []
    for affix in bead.get("affixes", []):
        converted = HISTORICAL_NUMERIC_AFFIXES.get(affix["key"])
        if converted:
            stat, rate = converted
            bonus = round(min(affix["value"], 100) * rate, 4)
            bonuses[stat] = bonuses.get(stat, 0) + bonus
        else:
            stat, bonus = None, 0
        affixes.append({**affix, "stat": stat, "bonus": bonus})
    return {"stats": {stat: round(value, 4) for stat, value in bonuses.items()},
            "set_id": SETS_BY_BEAD.get(key), "affixes": affixes}


def basic_revision(*, trails, forging, rotating_slam):
    if forging:
        return ROTATING_SLAM_REVISION if rotating_slam else FORGING_REVISION
    return TRAILS_REVISION if trails else BASIC_REVISION


def compile_build(state, capacity, *, skill_v1=True, basics_v2=True, ember=True,
                  trails=False, sword_flow=False, forging=False, rotating_slam=False):
    validate(state, capacity)
    build = state[KEY]
    forging = forging and sword_flow and ember and trails and basics_v2
    rotating_slam = rotating_slam and forging
    pair = [build["primary"], build["secondary"]]
    catalog = {key: bead_traits(key, bead) for key, bead in beads_for(state).items()}
    sockets = set(build["sockets"])
    stats = {stat: 0 for stat, _ in STATS.values()}
    for key in sockets:
        for stat, value in catalog[key]["stats"].items():
            stats[stat] += value
    sets = []
    for entry in SETS:
        missing = [key for key in entry["members"] if key not in sockets]
        active = not missing
        sets.append({"id": entry["id"], "name": entry["name"], "count": 3 - len(missing),
                     "active": active, "missing": missing})
        if active:
            stats[entry["stat"]] += entry["bonus"]
    unlocks = {key: pair == METAL_FIRE and build["confirmed"] and build["victories"] >= skill["required_wins"]
               for key, skill in SKILLS.items()}
    skills = []
    for key in build["slots"]:
        if not unlocks.get(key):
            skills.append(None)
            continue
        skill = {"id": key, **SKILLS[key]}
        if key == "metal_thrust":
            skill.update(thrust_stats(build["enhancement"]))
        if key == "fire_brand" and build["victories"] >= 2:
            skill["burn_duration"] = FIRE_BRAND_ADVANCED_DURATION
        skills.append(skill)
    compiled = {
        "cultivation_version": VERSION, "element_pair": pair, "palace": build["palace"],
        "palace_stats": dict(PALACES[build["palace"]][1]),
        "bead_stats": {key: round(value, 4) for key, value in stats.items()},
        "bead_catalog": catalog, "set_progress": sets, "skill_unlocks": unlocks, "skills": skills,
        "combat_version": 3, "campaign": True, "ruleset_id": state["ruleset_id"],
        **({
            "action_profile": "gold_fire_v1",
            "normal_sword_profile": QINGFENG_FORGING_PROFILE if forging else QINGFENG_FLOW_PROFILE if sword_flow and ember and trails and basics_v2 else "qingfeng_v1",
            "sword_guard_profile": "sword_guard_v2" if forging else "sword_guard_v1",
        } if pair == METAL_FIRE and build["confirmed"] else {}),
        "used": len(sockets), "capacity": capacity, "rank": state["rank"], "combo": None,
        "connected": [], "inactive": {}, "minds": [], "mind_levels": {},
        "effective_bead_ids": sorted(sockets), "training": deepcopy(state["training"]),
        "cosmetic": state["cosmetics"]["equipped"], "skill": {"enabled": any(skills), "burn_damage": 4},
    }
    if not skill_v1:
        return compiled
    use_v1_skills(compiled)
    if basics_v2 and compiled.get("action_profile") == "gold_fire_v1":
        compiled["gold_fire_basic_profile"] = BASIC_PROFILE
        if ember:
            compiled["gold_fire_basic_revision"] = basic_revision(
                trails=trails, forging=forging, rotating_slam=rotating_slam)
        compiled["skills"] = [
            basic_skill(skill["id"], build["enhancement"], build["victories"],
                        ember=ember, trails=trails, forging=forging,
                        rotating_slam=rotating_slam) if skill else None
            for skill in compiled["skills"]
        ]
    return compiled
