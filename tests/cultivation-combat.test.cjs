"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const loadGame = require("./helpers/load-game.cjs");
const fixture = require("./helpers/journey-builds.json")[0];

const skills = [
  {id:"metal_thrust",element:"metal",damage:18,range:300,cost:12,cooldown:1.5,max_targets:2},
  {id:"fire_brand",element:"fire",damage:18,range:170,cost:12,cooldown:1.5,burn_duration:3},
  {id:"retreat_slash",element:"metal",damage:14,range:90,cost:14,cooldown:4,max_targets:2},
  {id:"sword_ultimate",element:"metal",damage:24,range:340,cost:0,cooldown:0,max_targets:4},
];

function make(overrides = {}) {
  const api = loadGame();
  const g = api.createSwordPractice({...structuredClone(fixture), cultivation_version:1,
    element_pair:["metal","fire"], combo:null, minds:[], skills:structuredClone(skills),
    bead_stats:{}, palace_stats:{}, ...overrides},null,"pounce");
  g.stats.qiRegen = 0;
  g.stats.qiMax = 100;
  g.player.qi = 100;
  g.enemies = [];
  g.updateFireEnemy = () => {};
  function target(x) {
    const enemy = g.enemy("melee","test target",x,10000,"melee");
    g.enemies.push(enemy);
    return enemy;
  }
  return {g,target};
}

function advance(g, frames) {
  for(let i=0;i<frames;i++)g.update(1/60);
}
function cast(g, action, frames=12) {
  g.performAction(action);
  advance(g,frames);
}
function hits(g, action) {
  const found = [];
  g.events.subscribe(event => {
    if (event.type === "enemy_hit" && event.action_id === action) found.push(event);
  });
  return found;
}

test("new metal skill picks two front targets and earns ten meter once", () => {
  const {g,target}=make();
  const far=target(600), first=target(450), second=target(490), rear=target(245);
  const events=hits(g,"journey_metal_thrust");
  cast(g,"dao");
  assert.deepEqual(events.map(event=>event.target_id),[first.id,second.id]);
  assert.equal(g.player.swordMomentum,10);
  assert.equal(g.player.qi,88);
  assert.equal(far.hp,10000);
  assert.equal(rear.hp,10000);
});

test("thrust keeps release timing, mirrored range and cost for both enhancements", () => {
  for (const face of [-1, 1]) {
    for (const skill of [{...skills[0], range:330}, {...skills[0], cost:10}]) {
      const {g, target} = make({skills:[skill, ...skills.slice(1)]});
      const p = g.player;
      p.x = 460;
      p.face = face;
      const at = distance => {
        const enemy = target(0);
        enemy.x = p.x + p.w / 2 + face * distance - enemy.w / 2;
        return enemy;
      };
      const rear = at(-45), outside = at(354), middle = at(315), near = at(164);
      const events = hits(g, "journey_metal_thrust");
      g.performAction("dao");
      advance(g, 1);
      assert.equal(p.qi, 100 - skill.cost);
      advance(g, 6);
      assert.equal(events.length, 0);
      advance(g, 1);
      const ids = skill.range === 330 ? [near.id, middle.id] : [near.id];
      assert.deepEqual(events.map(event => event.target_id), ids);
      assert.equal(rear.hp, 10000);
      assert.equal(outside.hp, 10000);
      const trace = g.swordEffects.find(effect => effect.kind === "thrust_trace");
      assert.equal(trace.face, face);
      assert.equal(trace.range, skill.range);
      assert.equal(Math.sign(trace.origin[0] - trace.x), face);
      advance(g, 24);
      assert.equal(events.length, ids.length);
      assert.ok(!g.swordEffects.includes(trace));
    }
  }
});

test("new fire skill burns and ticks without adding extra momentum", () => {
  const {g,target}=make();
  const front=target(460);
  cast(g,"dao2");
  assert.ok(front.labBurn>2.5);
  advance(g,70);
  assert.equal(front.hp,9978);
  assert.equal(g.player.swordMomentum,10);
});

test("changing basic slot changes key and a retreat slash stops at terrain", () => {
  const {g,target}=make({skills:[skills[2],skills[1],skills[0],skills[3]]});
  g.platforms.push({id:"wall",x:290,y:390,w:20,h:90,collision:"solid"});
  const front=target(425);
  cast(g,"dao");
  assert.equal(front.hp,9986);
  assert.equal(g.player.x,310);
  assert.equal(g.player.invuln,0);
  assert.equal(g.player.skillCooldowns[2],0);
});

test("retreat without a target stops at platform lip", () => {
  const {g}=make();
  g.platforms=[{id:"ledge",x:340,y:480,w:240,h:100,collision:"floor"}];
  g.player.onGround=true;
  cast(g,"dao3");
  assert.ok(g.player.x<350&&g.player.x+g.player.w/2>=340);
  assert.equal(g.player.swordMomentum,0);
});

for (const direction of [
  {name: "right", face: 1, reverse: "KeyA"},
  {name: "left", face: -1, reverse: "KeyD"},
]) {
  test(`retreat slash keeps its ${direction.name}-facing strike when the opposite key is held`, () => {
    const {g, target} = make();
    const p = g.player;
    const step = () => g.update(1 / 120);
    const groundY = p.y + p.h;
    p.face = direction.face;
    const front = target(p.x + direction.face * 54);
    const rear = target(p.x - direction.face * 54);
    const landed = hits(g, "journey_retreat_slash");
    let releaseX;
    g.events.subscribe(event => {
      if (event.type === "enemy_hit" && event.action_id === "journey_retreat_slash") releaseX = p.x;
    });

    g.keyDown({code: "KeyR", preventDefault() {}});
    g.keyUp({code: "KeyR"});
    step();
    assert.equal(g.swordCast?.face, direction.face);
    assert.equal(p.qi, 86);
    assert.equal(p.skillCooldowns[2], 4);
    assert.equal(landed.length, 0);
    assert.equal(p.swordMomentum, 0);

    g.keyDown({code: direction.reverse, preventDefault() {}});
    for (let frame = 0; frame < 20 && g.swordCast; frame += 1) {
      assert.equal(p.face, direction.face);
      step();
    }
    assert.equal(g.swordCast, null);
    assert.equal(p.face, direction.face);
    assert.ok(Math.abs(p.x - releaseX + direction.face * 72) < 1e-6);
    assert.equal(p.y + p.h, groundY);
    assert.equal(p.onGround, true);
    assert.equal(g.swordEffects[0]?.face, direction.face);
    assert.deepEqual(landed.map(event => event.target_id), [front.id]);
    assert.equal(front.hp, 9986);
    assert.equal(rear.hp, 10000);
    assert.equal(p.swordMomentum, 10);

    step();
    assert.equal(p.face, -direction.face);
    g.keyUp({code: direction.reverse});
    advance(g, 30);
    assert.equal(landed.length, 1);
    assert.equal(p.qi, 86);
    assert.equal(p.swordMomentum, 10);
  });
}

test("damage before retreat slash release leaves only ordinary hit knockback", () => {
  const {g, target} = make();
  const {g: damageOnly, target: controlTarget} = make();
  const front = target(410);
  const control = controlTarget(410);
  const landed = hits(g, "journey_retreat_slash");
  cast(g, "dao3", 1);
  advance(damageOnly, 1);
  assert.ok(g.swordCast?.remaining > 0);
  const hp = g.player.hp;
  g.damagePlayer(12, front.x, front.id, "slash");
  damageOnly.damagePlayer(12, control.x, control.id, "slash");
  assert.ok(g.player.hp < hp && g.player.hurt > 0);
  advance(g, 9);
  advance(damageOnly, 9);
  assert.equal(g.swordCast, null);
  assert.equal(g.swordEffects.length, 0);
  assert.equal(g.player.x, damageOnly.player.x);
  assert.equal(g.player.y, damageOnly.player.y);
  assert.equal(g.player.hp, damageOnly.player.hp);
  assert.equal(front.hp, front.maxHp);
  assert.equal(landed.length, 0);
  assert.equal(g.player.swordMomentum, 0);
  assert.equal(g.player.qi, 86);
  assert.ok(g.player.skillCooldowns[2] > 0 && g.player.skillCooldowns[2] < 4);

  advance(g, 20);
  assert.equal(landed.length, 0);
  assert.equal(g.player.swordMomentum, 0);
});

test("ultimate waits for full charge, checks direction, and harms each enemy once", () => {
  const {g,target}=make();
  g.player.face=-1;
  const targets=[target(295),target(265),target(215),target(165),target(115)];
  const rear=target(450);
  const events=hits(g,"journey_sword_ultimate");
  g.player.swordMomentum=90;
  cast(g,"ultimate");
  assert.equal(events.length,0);
  g.player.swordMomentum=100;
  cast(g,"ultimate");
  advance(g,30);
  assert.deepEqual(events.map(event=>event.target_id),targets.slice(0,4).map(e=>e.id));
  assert.equal(rear.hp,10000);
  assert.equal(g.player.swordMomentum,0);
  assert.equal(g.player.qi,100);
});

test("interrupted ultimate preserves its meter; released miss spends it", () => {
  const {g}=make();
  g.player.swordMomentum=100;
  cast(g,"ultimate",1);
  g.player.hurt=.3;
  advance(g,30);
  assert.equal(g.player.swordMomentum,100);
  cast(g,"ultimate");
  assert.equal(g.player.swordMomentum,0);
});

test("locked profiles keep base movement but cannot route missing abilities", () => {
  const {g}=make({element_pair:["fire","metal"],skills:[null,null,null,null]});
  cast(g,"dao3");
  cast(g,"ultimate");
  assert.equal(g.swordCast,null);
  assert.equal(g.player.qi,100);
  assert.equal(g.player.swordMomentum,0);
  assert.equal(g.player.x,350);
});

test("ordinary sword and piercing sword qi each contribute one action of momentum", () => {
  const {g,target}=make();
  target(415);
  target(450);
  const slashes=hits(g,"slash");
  const projectiles=hits(g,"qi");
  cast(g,"slash",26);
  assert.equal(slashes.length,2);
  assert.equal(g.player.swordMomentum,10);
  g.swordRelease=true;
  g.swordQi();
  advance(g,20);
  assert.equal(projectiles.length,2);
  assert.equal(g.player.swordMomentum,20);
  g.pause=true;
  g.advanceBattleFrame(.1);
  assert.equal(g.player.swordMomentum,20);
});


test("gold/fire entry build defeats the fire ridge required enemies and reaches the exit", async () => {
  const api = loadGame([], null, 20261202);
  const compiled = {...structuredClone(fixture), cultivation_version:1, element_pair:["metal","fire"],
    combo:null, minds:[], skills:[...structuredClone(skills.slice(0,2)),null,null],
    bead_stats:{slash_damage:.5,max_qi:1}, palace:"gen", palace_stats:{defense:2}};
  const trial = {id:"unit-071", realm_id:"fire", map_id:"ridge", combat_version:3, map_version:2, layout_revision:"d07",
    compiled, checkpoint:null, claimed_altars:[], opened_shortcuts:[]};
  const g = new api.BattleGame("fire", {labTrial:trial, labCompiled:compiled});
  const player = g.player;
  const finish = g.finish.bind(g);
  let finished;
  g.finish = win => (finished = finish(win));
  const requests = [];
  g.runUI = {trialAction: async (action, payload) => {
    requests.push({action, payload});
    if (action === "settle") {
      return {state:{active_trial:null}, receipt:{outcome:"victory",spirit:12,xp_awards:[],drops:[]}};
    }
    return {state:{active_trial:{...trial,checkpoint:action==="checkpoint"?"swordstone":null}}};
  }};
  // Drive the production simulation and exit; the API adapter records, rather than awards, the result.
  for (let frame=0;frame<60*150&&!requests.some(item=>item.action==="settle");frame++) {
    const target=g.enemies.filter(enemy=>!enemy.dead&&!enemy.optional)
      .sort((a,b)=>Math.abs(a.x-player.x)-Math.abs(b.x-player.x))[0];
    g.keys.delete("left");
    g.keys.delete("right");
    if (!target) {
      g.keys.add("right");
      if (g.canExit() && Math.abs(player.x-g.level.exit.x)<85) g.performAction("interact");
    } else {
      const distance=target.x-player.x;
      if (Math.abs(distance)>72) g.keys.add(distance>0?"right":"left");
      else if (!player.slash&&!player.qiCast&&!player.dash) player.face=distance<0?-1:1;
      if (Math.abs(distance)<155) {
        if (["windup","strike"].includes(target.attackState)&&player.slash<=0) {
          if (!g.keys.has("block")) { g.keys.add("block"); g.performAction("block"); }
        } else {
          g.keyUp({code:"KeyK"});
          if (player.skillCooldowns[1]<=0&&player.qi>=compiled.skills[1].cost) g.performAction("dao2");
          else if (player.skillCooldowns[0]<=0&&player.qi>=compiled.skills[0].cost) g.performAction("dao");
          else if (player.slashCooldown<=0) g.performAction("slash");
        }
      }
    }
    if (player.onGround&&g.platforms.some(surface=>surface.collision==="solid"&&surface.x>=player.x&&surface.x-player.x<100)) {
      g.keys.add("jump");
      g.performAction("jump");
    }
    g.update(1/60);
    if (g.labPending) await new Promise(resolve=>setImmediate(resolve));
  }
  await finished;
  const settlement=requests.find(item=>item.action==="settle")?.payload;
  assert.ok(settlement?.win, JSON.stringify({health:player.hp,x:player.x,
    remaining:g.enemies.filter(enemy=>!enemy.dead&&!enemy.optional).map(enemy=>[enemy.id,enemy.x,enemy.hp])}));
  assert.equal(settlement.exit_id,g.level.exit.id);
  assert.ok(g.level.required_ids.every(id=>settlement.defeated_ids.includes(id)));
});
