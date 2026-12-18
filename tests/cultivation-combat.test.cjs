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

const v1 = (slots=skills) => ({
  gold_fire_skill_profile:"gold_fire_skills_v1",
  action_profile:"gold_fire_v1", normal_sword_profile:"qingfeng_v1", sword_guard_profile:"sword_guard_v1",
  skills:slots,
});

const thrustV1 = {...skills[0], startup:.11, active:.05, recovery:.17, vertical_reach:40,
  tip_distance:180, tip_bonus:4};
const fireV1 = {...skills[1], startup:.08, active:.05, recovery:.15, cooldown:2,
  range:124, max_targets:1, vertical_reach:46, burn_duration:3};
const retreatV1 = {...skills[2], startup:.12, active:.05, recovery:.20, range:144, vertical_reach:46,
  retreat_distance:72, retreat_first:true, defend_after:.27, defend_min_retreat:24};
const ultimateV1 = {...skills[3], startup:.24, active:.07, recovery:.14, range:330, vertical_reach:65,
  damage:34, recall_buffer:.34, recall_open:.42, recall_auto:.62};
const v1Skills = [thrustV1,fireV1,retreatV1,ultimateV1];

test("V1 thrust locks facing and gives only the first eligible center at 180 the tip bonus", () => {
  for (const face of [-1,1]) {
    const {g,target}=make(v1([thrustV1,...skills.slice(1)]));
    g.player.x=500;
    g.player.face=face;
    const at = d => {
      const e=target(0);
      e.x=g.player.x+g.player.w/2+face*d-e.w/2;
      return e;
    };
    const near=at(179.9), tip=at(180), far=at(300);
    const events=hits(g,"journey_metal_thrust");
    g.performAction("dao");
    advance(g,1);
    g.keys.add(face>0 ? "left" : "right");
    g.stats.speed=0;
    advance(g,10);
    assert.deepEqual(events.map(event=>[event.target_id,event.amount]),[[near.id,18],[tip.id,22]]);
    assert.equal(far.hp,10000);
    assert.equal(g.player.swordMomentum,10);
  }
});

test("V1 thrust clips against solids at a tie and ignores one-way ledges", () => {
  const {g,target}=make(v1([{...thrustV1, range:330, cost:10},...skills.slice(1)]));
  const p=g.player, origin=p.x+p.w/2, y=p.y+p.h/2;
  g.platforms.push(
    {x:origin+180,y:y-50,w:10,h:100,collision:"oneway"},
    {x:origin+260,y:y-50,w:10,h:100,collision:"solid"},
  );
  const at = d => {
    const e=target(0);
    e.x=origin+d-e.w/2;
    return e;
  };
  const tip=at(180);
  at(260); at(300);
  const events=hits(g,"journey_metal_thrust");
  cast(g,"dao");
  assert.deepEqual(events.map(event=>[event.target_id,event.amount]),[[tip.id,22]]);
  assert.equal(g.player.qi,90);
  assert.equal(g.swordEffects.find(effect=>effect.kind==="thrust_trace").range,260);
});

for (const hz of [30,60,120]) test(`V1 fire preserves three ticks at ${hz} Hz after thrust cashes one`, () => {
  const {g,target}=make(v1([thrustV1,fireV1,...skills.slice(2)]));
  const e=target(g.player.x+95);
  const natural=hits(g,"lab_burn"), cash=hits(g,"fire_brand_cashout");
  const run = seconds => { for(let i=0;i<Math.round(seconds*hz);i++) g.update(1/hz); };
  g.performAction("dao2");
  run(.4);
  assert.ok(e.fireBrandUntil > g.elapsed);
  e.x+=105;
  g.performAction("dao");
  run(.4);
  assert.equal(cash.length,1);
  assert.equal(cash[0].periodic,true);
  assert.equal(natural.length,0);
  assert.equal(e.fireBrandUntil,undefined);
  assert.equal(g.player.swordMomentum,20);
  run(3.1);
  assert.equal(natural.length,2);
  assert.equal(natural.reduce((sum,event)=>sum+event.amount,cash[0].amount),3*g.lab.skill.burn_damage);
});

test("V1 thrust will not cash ordinary fire or pass the tip right to a second marked target", () => {
  const {g,target}=make(v1([thrustV1,fireV1,...skills.slice(2)]));
  const first=target(g.player.x+190), second=target(g.player.x+240);
  for(const enemy of [first,second]) {
    enemy.labBurn=3;
    enemy.labBurnTick=1;
  }
  second.fireBrandUntil=3;
  const cash=hits(g,"fire_brand_cashout");
  cast(g,"dao");
  assert.equal(cash.length,0);
  assert.equal(second.fireBrandUntil,3);
});

test("V1 retreat only opens a late defensive cancel after an actual retreat and hit", () => {
  for(const blocked of [false,true]){
    const {g,target}=make(v1([thrustV1,fireV1,retreatV1,skills[3]]));
    const p=g.player;
    if(blocked) g.platforms.push({x:p.x-18,y:p.y,w:18,h:p.h,collision:"solid"});
    const e=target(p.x+48);
    const impact=hits(g,"journey_retreat_slash");
    g.performAction("dao3");
    advance(g,10);
    assert.equal(impact[0].target_id,e.id);
    assert.equal(p.invuln,0);
    assert.equal(p.retreatDefendAt!==undefined,!blocked);
    advance(g,3);
    assert.equal(g.player.dashCharges,3);
    g.performAction("dash_back");
    advance(g,5);
    assert.equal(g.player.dashCharges,blocked ? 3 : 2);
    if(!blocked) assert.equal(p.qiCast,0);
  }
});

test("V1 ultimate freezes its world line, samples live positions, and cashes at most two ticks on one enemy", () => {
  const {g,target}=make(v1(v1Skills));
  const p=g.player, origin=p.x+p.w/2;
  const incoming=target(p.x+440), leaving=target(p.x+32);
  const marked=target(p.x+115), other=target(p.x+180);
  const fourth=target(p.x+230), fifth=target(p.x+285);
  for(const e of [marked,other]){
    e.labBurn=e.fireBrandUntil=3;
    e.labBurnTick=1;
  }
  const direct=hits(g,"journey_sword_ultimate"), cash=hits(g,"fire_brand_cashout");
  p.swordMomentum=99;
  cast(g,"ultimate",16);
  assert.equal(g.swordArray,null);
  assert.equal(p.swordMomentum,99);
  p.swordMomentum=100;
  cast(g,"ultimate",16);
  assert.equal(g.swordArray.x,origin);
  assert.equal(p.swordMomentum,0);
  assert.equal(direct.length,0);
  g.keys.add("left");
  advance(g,6);
  assert.ok(p.x+p.w/2<origin);
  assert.equal(g.swordArray.x,origin);
  leaving.x=origin-100;
  incoming.x=origin+55;
  cast(g,"ultimate",6);
  assert.deepEqual(direct.map(e=>e.target_id),[incoming.id,marked.id,other.id,fourth.id]);
  assert.deepEqual(direct.map(e=>e.amount),[34,34,34,34]);
  assert.equal(cash.length,1);
  assert.equal(cash[0].target_id,marked.id);
  assert.equal(cash[0].amount,2*g.lab.skill.burn_damage);
  assert.equal(fifth.hp,10000);
  advance(g,25);
  assert.equal(direct.length,4);
  assert.equal(p.qiCast,0);
  assert.equal(p.swordMomentum,0);
});

test("V1 ultimate cancels on accepted dodge or real damage, but preserves the pre-deploy meter", () => {
  for(const mode of ["startup","damage","dash","empty-dash"]){
    const {g,target}=make(v1(v1Skills)), p=g.player;
    target(p.x+120);
    const direct=hits(g,"journey_sword_ultimate");
    p.swordMomentum=100;
    cast(g,"ultimate",mode==="startup" ? 10 : 16);
    if(mode.endsWith("dash")){
      if(mode==="empty-dash")p.dashCharges=0;
      g.performAction("dash_back");
    }else{
      g.damagePlayer(9,p.x+200,"enemy","slash");
    }
    advance(g,48);
    assert.equal(p.swordMomentum,mode==="startup" ? 100 : 0);
    assert.equal(direct.length,mode==="empty-dash" ? 1 : 0);
    assert.ok(!g.swordArray && p.qiCast===0);
  }
});

test("V1 manual and automatic recalls each settle once over 100 replays", () => {
  const {g,target}=make(v1(v1Skills)), p=g.player;
  target(p.x+110);
  const impacts=hits(g,"journey_sword_ultimate");
  let deployments=0, releases=0;
  g.events.subscribe(event=>{
    if(event.outcome==="array_deployed") deployments++;
    if(event.type==="skill_released" && event.action_id==="sword_ultimate") releases++;
  });
  for(const mode of ["manual","automatic"]){
    for(let replay=0;replay<100;replay++){
      const before=impacts.length;
      p.swordMomentum=100;
      cast(g,"ultimate",22);
      assert.equal(p.swordMomentum,0);
      assert.ok(g.swordArray);
      if(mode==="manual"){
        g.performAction("ultimate");
        g.performAction("ultimate");
        advance(g,5);
        assert.equal(impacts.length,before+1);
      }else{
        advance(g,5);
        assert.equal(impacts.length,before);
      }
      advance(g,30);
      assert.equal(impacts.length,before+1);
      assert.equal(p.qiCast,0);
      assert.equal(g.swordArray,null);
    }
  }
  assert.equal(deployments,200);
  assert.equal(releases,200);
});

test("V1 paused array retains its position and timeout but discards a buffered recall", () => {
  const {g,target}=make(v1(v1Skills)), p=g.player;
  target(p.x+90);
  const impact=hits(g,"journey_sword_ultimate");
  p.swordMomentum=100;
  cast(g,"ultimate",22);
  g.performAction("ultimate");
  assert.equal(g.swordArray.requested,true);
  const elapsed=g.elapsed, array=g.swordArray;
  g.setPause(true);
  advance(g,60);
  assert.equal(g.elapsed,elapsed);
  assert.equal(g.swordArray,array);
  g.setPause(false);
  advance(g,8);
  assert.equal(impact.length,0);
  advance(g,18);
  assert.equal(impact.length,1);
});

for(const [pressed,expected] of [[.339,.62],[.340,.42],[.419,.42],[.420,.42],[.619,.62],[.620,.62]]){
  test(`V1 recall input at ${pressed*1000}ms resolves around ${expected*1000}ms only once`,()=>{
    const {g,target}=make(v1(v1Skills));
    target(g.player.x+90);
    const impact=hits(g,"journey_sword_ultimate");
    g.player.swordMomentum=100;
    g.performAction("ultimate");
    g.update(1/120);
    const launched=g.swordCast.started;
    g.update(pressed);
    g.performAction("ultimate");
    g.update(.7-pressed);
    assert.equal(impact.length,1);
    assert.ok(Math.abs(impact[0].time-launched-expected) <= 1/120+1e-6);
  });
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

const refined = [
  {...skills[0], vertical_reach:40, tip_start:.75, tip_bonus:4},
  {...skills[1], range:124, vertical_reach:46, max_targets:1},
  {...skills[2], range:144, vertical_reach:46, retreat_first:true},
  skills[3],
];

test("refined thrust rewards only the first tip target, mirrored with exact height and distance boundaries", () => {
  for (const face of [-1, 1]) {
    for (const range of [300,330]) {
      const {g,target} = make({skills:[{...refined[0],range}, ...refined.slice(1)]});
      const p = g.player;
      p.x = 460; p.face = face;
      const place = (dx, dy = 0) => {
        const enemy = target(0);
        enemy.x = p.x + p.w / 2 + dx * face - enemy.w / 2;
        enemy.y = p.y + p.h / 2 - enemy.h / 2 + dy;
        return enemy;
      };
      const offPlane = place(40,41), tip = place(range*.75,40);
      const second = place(range), outside = place(range+.01), rear = place(-10);
      const events = hits(g,"journey_metal_thrust");
      cast(g,"dao");
      assert.deepEqual(events.map(event=>[event.target_id,event.amount]), [[tip.id,22],[second.id,18]]);
      assert.equal(g.events.recent.filter(event=>event.outcome==="tip_hit").length,1);
      assert.ok([offPlane,outside,rear].every(enemy=>enemy.hp===10000));
      assert.equal(p.swordMomentum,10);
    }
  }
});

test("refined fire brands the nearest valid target only, refreshes ticks and clears naturally", () => {
  const {g,target} = make({skills:[refined[1],refined[0],...refined.slice(2)]});
  const high = target(374), near = target(405), farther = target(450);
  high.y -= 64;
  cast(g,"dao");
  assert.equal(near.hp,9982);
  assert.equal(farther.hp,10000);
  assert.equal(high.hp,10000);
  assert.equal(near.fireBrandMark,3);
  advance(g,90);
  assert.equal(near.hp,9978);
  cast(g,"dao");
  assert.ok(near.labBurn>2.8 && near.labBurnTick>.8);
  advance(g,180);
  assert.equal(near.labBurn,0);
  assert.equal(near.hp,9948);
  assert.equal(g.player.swordMomentum,20);
});

test("refined retreat steps before release and strikes from the open or blocked stop", () => {
  for (const face of [-1,1]) {
    for (const wall of [false,true]) {
      const {g,target} = make({skills:refined});
      const p = g.player;
      const start = 460;
      p.x=start;p.face=face;
      if (wall) g.platforms.push({id:"wall",x:face===1 ? start-40 : start+p.w+20,y:374,w:20,h:106,collision:"solid"});
      const near=target(0), far=target(0);
      near.x=start+p.w/2+face*55-near.w/2;
      far.x=start+p.w/2+face*100-far.w/2;
      const events=hits(g,"journey_retreat_slash");
      g.performAction("dao3");advance(g,5);
      assert.ok((start-p.x)*face>0);
      assert.equal(events.length,0);
      advance(g,7);
      assert.equal(Math.round((start-p.x)*face),wall?20:72);
      assert.deepEqual(events.map(event=>event.target_id),wall?[near.id,far.id]:[near.id]);
      assert.equal(p.invuln,0);
      assert.equal(g.events.recent.find(event=>event.action_id==="retreat_slash" && event.type==="skill_detail").outcome,
        wall?"retreat_blocked":"retreat");
    }
  }
});

test("refined retreat interruption keeps actual movement but never releases or hits", () => {
  const {g,target} = make({skills:refined});
  const p=g.player, start=p.x, front=target(410);
  g.performAction("dao3");advance(g,5);
  assert.ok(p.x<start);
  assert.equal(p.invuln,0);
  g.damagePlayer(12,front.x,front.id,"slash");
  advance(g,30);
  assert.equal(front.hp,10000);
  assert.equal(g.events.recent.filter(event=>event.action_id==="retreat_slash" && event.type==="skill_released").length,0);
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

test("084 thrust saves the same high and low bands used at the release sample", () => {
  const {g,target}=make(v1(v1Skills));
  const p=g.player, x=p.x+p.w/2, y=p.y+p.h/2;
  g.platforms.push({x:x+156,y:y-5,w:12,h:45,collision:"solid"});
  function at(distance,dy) {
    const enemy=target(0);
    enemy.x=x+distance-enemy.w/2;
    enemy.y=y+dy-enemy.h/2;
    enemy.kind="dummy";
    return enemy;
  }
  const high=at(180.01,-25), low=at(180,13), late=at(380,-25);
  const events=hits(g,"journey_metal_thrust");
  g.performAction("dao");
  let effect;
  for(let step=0;step<30&&!effect;step++){
    g.update(1/120);
    effect=g.swordEffects.find(item=>item.kind==="thrust_trace");
  }
  assert.ok(effect,"the thrust released within the fixture window");
  assert.deepEqual(events.map(e=>[e.target_id,e.amount]),[[high.id,22]]);
  assert.equal(effect.bands.find(b=>y-25>b.top&&y-25<b.bottom).reach,300);
  assert.equal(effect.bands.find(b=>y+13>b.top&&y+13<b.bottom).reach,156);
  late.x=x+181-late.w/2;
  advance(g,4);
  assert.equal(events.length,1,"entering during the displayed release does not resample");
  assert.ok(!events.some(e=>e.target_id===low.id||e.target_id===late.id));
});

test("084 retreat cue follows the real 24px boundary without extending the cancel window", () => {
  for (const distance of [23.99,24,24.01]) {
    const {g,target}=make(v1(v1Skills));
    const p=g.player;
    g.platforms.push({x:p.x-distance-18,y:p.y,w:18,h:p.h,collision:"solid"});
    target(p.x+48);
    g.performAction("dao3");
    advance(g,12);
    const effect=g.swordEffects.find(e=>e.kind==="retreat_crescent");
    assert.ok(Math.abs(effect.retreatMoved-distance)<.001);
    assert.equal(p.retreatDefendAt!==undefined,distance>=24);
    assert.doesNotMatch(g.skillCue()?.text||"",/可转防/);
    advance(g,6);
    assert.equal(/可转防/.test(g.skillCue()?.text||""),distance>=24);
  }
});

test("084 array cues project the original clock and manual recall remains single", () => {
  const {g,target}=make(v1(v1Skills));
  target(g.player.x+80);
  g.player.swordMomentum=100;
  const direct=hits(g,"journey_sword_ultimate");
  g.performAction("ultimate");
  advance(g,5);
  assert.match(g.skillCue().text,/聚剑/);
  advance(g,11);
  const array=g.swordArray;
  assert.ok(array);
  assert.equal(g.skillCue().button,null);
  assert.equal(direct.length,0);
  advance(g,10);
  const cue=g.skillCue(true);
  assert.equal(cue.button,"收");
  assert.match(cue.text,/自动/);
  const time=g.elapsed;
  const combat=require("../static/js/sword-combat.js");
  const context=new Proxy({globalAlpha:1},{get:(target,key)=>target[key] ?? (()=>{})});
  const before=JSON.stringify({
    array:g.swordArray,qi:g.player.qi,momentum:g.player.swordMomentum,
    health:g.enemies.map(e=>e.hp),events:g.events.recent,
  });
  for(const decorated of [true,false,false])combat.draw(g,context,decorated);
  assert.equal(JSON.stringify({
    array:g.swordArray,qi:g.player.qi,momentum:g.player.swordMomentum,
    health:g.enemies.map(e=>e.hp),events:g.events.recent,
  }),before);
  assert.equal(g.skillCue(true).text,cue.text);
  assert.equal(g.elapsed,time);
  assert.equal(array.requested,false);
  g.performAction("ultimate");
  advance(g,4);
  assert.equal(direct.length,1);
  assert.match(g.skillCue().text,/命中 1/);
});

test("084 marked fire cannot be extended or paid twice through ordinary burns", () => {
  const controller=require("../static/js/combat-controller.js");
  for (const hz of [30,60,120]) {
    const {g,target}=make(v1(v1Skills));
    const e=target(g.player.x+92);
    const run=seconds=>{for(let i=0;i<Math.round(seconds*hz);i++)g.update(1/hz);};
    const natural=hits(g,"lab_burn"), paid=hits(g,"fire_brand_cashout");
    controller.applyGoldBurn(e,2);
    assert.equal(e.fireBrandUntil,undefined);
    g.performAction("dao2");
    run(.4);
    const expires=e.fireBrandUntil;
    controller.applyGoldBurn(e,2);
    assert.equal(e.fireBrandUntil,expires);
    e.x+=104;
    g.performAction("dao");
    run(.4);
    assert.equal(e.fireBrandUntil,undefined);
    assert.equal(paid.length,1);
    g.player.swordMomentum=100;
    g.performAction("ultimate");
    run(.8);
    assert.equal(paid.length,1);
    run(2.4);
    assert.equal(natural.length,2);
    assert.equal([...natural,...paid].reduce((sum,event)=>sum+event.amount,0),3*g.lab.skill.burn_damage);
  }
});

test("107 new compilation pays 5x direct recall, frozen V1 and fire conversion stay independent",()=>{
  const current=require('./helpers/gold-basics-build.json').find(s=>s.id==='sword_ultimate');
  for(const skill of [current,ultimateV1]){
    const {g,target}=make(v1([...v1Skills.slice(0,3),skill]));
    const e=target(g.player.x+107);e.labBurn=e.fireBrandUntil=3;e.labBurnTick=1;
    const direct=hits(g,'journey_sword_ultimate'),cash=hits(g,'fire_brand_cashout');
    g.player.swordMomentum=100;cast(g,'ultimate',70);
    assert.deepEqual(direct.map(h=>h.amount),[skill===current?170:34]);
    assert.deepEqual(cash.map(h=>h.amount),[2*g.lab.skill.burn_damage]);
    assert.equal(g.player.swordMomentum,0);
  }
});
