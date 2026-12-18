"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const loadGame = require("./helpers/load-game.cjs");
const fixture = require("./helpers/journey-builds.json")[0];
const skills = require("./helpers/gold-basics-build.json");

const visuals = require("../static/js/gold-fire-basics.js");
function make(order = skills, ember = false) {
  const compiledSkills = structuredClone(order);
  if (ember==="forging") {
    Object.assign(compiledSkills[0],{final_reach:32,final_targets:3,final_fire_share:.25});
    Object.assign(compiledSkills[1],{mechanic:"thunder_cross",startup:.075,advance_time:.100,
      advance_distance:160,recovery:.100,retreat_time:.120,retreat_distance:120,
      brake:.140,recast_window:1.2,range:18,low:20,high:56,fire_range_scale:1.2});
  }
  if (ember) Object.assign(compiledSkills.find(skill=>skill?.mechanic==="swallow_return"),
    {advance_time:.125, advance_distance:ember==='trails'||ember==='flow'?192:96});
  const g = loadGame([], null, 71).createSwordPractice({
    ...structuredClone(fixture), cultivation_version:1, element_pair:["metal","fire"],
    normal_sword_profile:ember==="forging"?"qingfeng_v3":ember==="flow"?"qingfeng_v2":"qingfeng_v1", action_profile:"gold_fire_v1",
    sword_guard_profile:ember==="forging"?"sword_guard_v2":"sword_guard_v1", gold_fire_skill_profile:"gold_fire_skills_v1",
    gold_fire_basic_profile:"gold_fire_basics_v2", combo:null, minds:[],
    ...(ember && {gold_fire_basic_revision:ember==="forging"?"forge_crossing_v1":ember==="trails"||ember==="flow"?"blade_trails_v1":"ember_motion_v1"}),
    skills:compiledSkills, bead_stats:{}, palace_stats:{},
  });
  g.stats.qiRegen=0;
  g.stats.qiMax=g.player.qi=100;
  g.stats.crit=0;
  g.enemies=[];
  g.updateFireEnemy=()=>{};
  g.advanceBattleFrame(1/60);
  const events=[];
  g.events.subscribe(e=>events.push(e));
  return {g,events,target:(x, kind="melee")=>{
    const e=g.enemy(kind,"sample",x,10000);
    g.enemies.push(e);
    return e;
  }};
}
function advance(g, seconds, fps=120) {
  for(let i=0; i<Math.round(seconds*fps); i++) g.advanceBattleFrame(1/fps);
}
function press(g, action, after=.3) {
  g.performAction(action);
  advance(g,after);
}
const facts = (events, outcome) => events.filter(event=>event.outcome===outcome);

test("085 forge spends one charge per actual ground strike, survives guard, ignores lift and expiry",()=>{
  const {g,events}=make();
  press(g,"dao");
  assert.equal(g.forgedEdge.remaining,4);
  g.keys.add("down");press(g,"slash",.6);g.keys.delete("down");
  assert.equal(g.forgedEdge.remaining,4);
  press(g,"slash");
  press(g,"slash");
  assert.equal(g.forgedEdge.remaining,2);
  press(g,"block",.5);
  press(g,"slash");
  press(g,"slash");
  assert.deepEqual(facts(events,"forge_spent").map(e=>e.amount),[3,2,1,0]);
  assert.equal(g.forgedEdge,null);
  g.player.skillCooldowns[0]=0;
  press(g,"dao");
  advance(g,8.1);
  assert.equal(g.forgedEdge,null);
});

test("085 forge locks direct damage and added reach, respects wall and doesn't spend before active",()=>{
  for (const wall of [false,true]) {
    const {g,target,events}=make();
    const edge=g.player.x+g.player.w;
    const e=target(edge+93);
    if(wall) g.platforms.push({id:"wall",collision:"solid",x:edge+87,y:g.floorY-100,w:8,h:100});
    press(g,"dao");
    g.performAction("slash");advance(g,.017);
    g.damagePlayer(2,g.player.x+200,"fixture","hit");
    assert.equal(g.forgedEdge.remaining,4);
    advance(g,.4);
    g.player.x = edge-g.player.w;
    g.player.vx = 0;
    press(g,"slash");
    assert.equal(g.forgedEdge.remaining,3);
    const hits=events.filter(hit=>hit.type==="enemy_hit" && hit.target_id===e.id);
    assert.equal(hits.length,wall?0:1);
    if(!wall) assert.equal(hits[0].amount,g.slashBaseDamage()*1.2);
  }
});

test("085 slam yields the same two real grounded pulses across frame rates",()=>{
  const snapshots=[];
  for(const fps of [30,60,120]){
    const {g,target,events}=make();
    const e=target(g.player.x+46);
    g.performAction("dao2");
    advance(g,.30,fps);
    assert.equal(e.hp,10000);
    assert.ok(g.player.y+g.player.h < g.floorY-8);
    advance(g,.90,fps);
    const both=events.filter(ev=>ev.type==="enemy_hit" && ev.target_id===e.id);
    assert.deepEqual(both.map(e=>e.phase),["slam","fire"]);
    assert.equal(both[0].cast_id,both[1].cast_id);
    assert.ok(facts(events,"slam_fire")[0].time-facts(events,"slam_land")[0].time>=.18);
    snapshots.push(both.map(e=>[e.amount,e.time.toFixed(5)]));
  }
  assert.deepEqual(snapshots[0],snapshots[1]);
  assert.deepEqual(snapshots[1],snapshots[2]);
});

test("085 slam rejects low ceiling and keeps a landed fire pulse through pause and damage",()=>{
  for(const ceiling of [false,true]){
    const {g,events,target}=make();
    target(g.player.x+55);
    if(ceiling)
      g.platforms.push({id:"roof",collision:"solid",x:330,y:385,w:115,h:24});
    g.performAction("dao2");
    for(let i=0;i<120&&!facts(events,"slam_land").length;i++) advance(g,1/120);
    if(ceiling) {
      assert.equal(facts(events,"slam_land").length,0);continue;
    }
    g.setPause(true);
    advance(g,1);
    assert.equal(facts(events,"slam_fire").length,0);
    g.setPause(false);
    g.damagePlayer(1,g.player.x+120,"fixture","hit");
    advance(g,.5);
    assert.equal(facts(events,"slam_fire").length,1);
  }
});

test("085 slam clips walls, launches normal enemies, and only staggers vulnerable bosses",()=>{
  const {g,events,target}=make();
  const edge=g.player.x+g.player.w/2;
  const left=target(edge-72);
  const boss=target(edge+23,"boss");
  const busy=target(edge+39,"boss");
  busy.attackState="windup";
  const blocked=target(edge+81);
  g.platforms.push({id:"wall",collision:"solid",x:edge+76,y:g.floorY-150,w:4,h:150});
  g.performAction("dao2");
  for(let i=0;i<100&&!facts(events,"slam_land").length;i++) advance(g,1/120);
  assert.ok(left.slamLift);
  assert.ok(boss.slamStaggerUntil>g.elapsed);
  assert.equal(busy.slamStaggerUntil,undefined);
  advance(g,.5);
  assert.equal(blocked.hp,10000);
  assert.equal(left.slamLift,undefined);
});

test("085 swallow lands before authorizing the actual slot, retreat is free, forged follow hits once",()=>{
  const {g,events,target}=make([skills[2],skills[1],skills[0],skills[3]]);
  const edge=g.player.x+g.player.w;
  target(edge+88);
  press(g,"dao3");
  const qi=g.player.qi;
  press(g,"dao",.55);
  assert.equal(g.basicRecast.slot,0);
  assert.equal(g.player.qi,qi-14);
  g.player.qi=0;
  const from=g.player.x;
  press(g,"dao",.3);
  assert.ok(Math.abs(from-g.player.x-72)<.1);
  assert.equal(g.player.qi,0);
  const e=target(g.player.x+g.player.w+38);
  press(g,"slash",.29);
  assert.equal(g.forgedEdge.remaining,3);
  const hit=events.filter(e=>e.skill_variant==="forged_swallow" && e.type==="enemy_hit");
  assert.equal(hit.length,1);
  assert.equal(hit[0].target_id,e.id);
  assert.ok(Math.abs(hit[0].amount - g.slashBaseDamage()*1.25)<1e-8);
  press(g,"slash",.3);
  assert.equal(events.filter(e=>e.type==="slash_started").at(-1).sword_form,"huilan");
});

test("085 swallow does not grant early, missed, wall-blocked, expired or hurt recasts",()=>{
  for(const state of ["early","miss","wall","expired","hurt"]){
    const {g,target}=make();
    const edge=g.player.x+g.player.w;
    target(edge+(state==="miss"?310:88));
    if(state==="wall")
      g.platforms.push({id:"wall",collision:"solid",x:edge+26,y:g.floorY-110,w:8,h:110});
    if(state==="early"){
      press(g,"dao3",.12);
      press(g,"dao3",.48);
      assert.ok(g.basicRecast);
      assert.equal(g.basicFollow,undefined);
      continue;
    }
    press(g,"dao3",.50);
    if(state==="expired") advance(g,1.25);
    if(state==="hurt") g.damagePlayer(1,g.player.x+120,"fixture","hit");
    assert.ok(!g.basicRecast,state);
  }
});

test("085 swallow has a precise support limit and wall brake still authorizes a single draw",()=>{
  for(const wall of [true,false]){
    const {g,target,events}=make();
    const edge=g.player.x+g.player.w;
    target(edge+60);
    const foot = g.player.y+g.player.h;
    const x = g.player.x;
    if(wall) g.platforms.push({id:"rear",collision:"solid",x:x-10,y:foot-100,w:10,h:100});
    else Object.assign(g.platforms[0],{x:x+g.player.w/2-2,w:960-x});
    press(g,"dao3",.5);
    assert.ok(g.basicRecast);
    press(g,"dao3",.31);
    assert.ok(g.player.onGround && g.basicFollow);
    assert.ok(g.player.x>=x-3);
    press(g,"slash",.3);
    assert.equal(events.filter(e=>e.type==="slash_started" && e.outcome==="swallow_follow").length,1);
    assert.ok(!g.basicFollow);
  }
});

test("085 fire checks occupancy at burst time and one-way supports are authoritative",()=>{
  const {g,target,events}=make();
  const edge=g.player.x+g.player.w/2;
  const departing=target(edge+48);
  const entering=target(edge+135);
  const platform={id:"catch",collision:"oneway",x:edge-120,y:g.floorY-35,w:240,h:8};
  g.platforms.push(platform);
  g.performAction("dao2");
  for(let i=0;i<120&&!facts(events,"slam_land").length;i++) advance(g,1/120);
  assert.equal(g.player.groundPlatform,"catch");
  assert.equal(facts(events,"slam_land")[0].position[1],platform.y);
  departing.x=edge+180;
  entering.x=edge+55;
  advance(g,.6);
  const phases=e=>events.filter(ev=>ev.type==="enemy_hit" && ev.target_id===e.id).map(ev=>ev.phase);
  assert.deepEqual(phases(departing),["slam"]);
  assert.deepEqual(phases(entering),["fire"]);
});

test("085 pause retains live cast, drops old recast request, and expiry resets the short form",()=>{
  const {g,target}=make();
  target(g.player.x+g.player.w+60);
  g.performAction("dao3");advance(g,.03);
  const phase=g.player.basicAction.phase;
  g.setPause(true);advance(g,1);
  assert.equal(g.player.basicAction.phase,phase);
  assert.equal(Object.keys(g.intents).length,0);
  g.setPause(false);advance(g,.48);
  assert.ok(g.basicRecast);
  press(g,"dao3",.3);
  assert.ok(g.basicFollow);
  advance(g,1.1);
  press(g,"slash");
  assert.notEqual(g.player.slashVariant,"swallow_follow");
});

test("085 forge, swallow, and both slam hits compose deterministically at 30/60/120 fps",()=>{
  const records=[];
  for(const fps of [30,60,120]){
    const {g,events,target}=make();
    target(g.player.x+g.player.w+94);
    const cast=(action,seconds)=>{g.performAction(action);advance(g,seconds,fps);};
    cast("dao",.3);
    cast("dao3",.6);
    cast("dao3",.3);
    target(g.player.x+g.player.w+52);
    cast("slash",.3);
    cast("dao2",1.3);
    records.push({hits:events.filter(e=>e.type==="enemy_hit").map(e=>[e.phase,e.skill_variant,e.amount]),
      left:g.forgedEdge.remaining, qi:g.player.qi.toFixed(4), x:g.player.x.toFixed(4),
      recast:g.basicRecast, follow:g.basicFollow, momentum:g.player.swordMomentum});
  }
  assert.equal(records[0].left,3);
  assert.ok(records[0].hits.some(([phase])=>phase==="fire"));
  assert.ok(records[0].hits.some(([,variant])=>variant==="forged_swallow"));
  assert.deepEqual(records[0],records[1]);
  assert.deepEqual(records[1],records[2]);
});

test("085 missing landing cancels both slam stages",()=>{
  const {g,events}=make();
  g.performAction("dao2");
  for(let i=0;i<60&&g.player.basicAction?.phase!=="rise";i++) advance(g,1/120);
  g.platforms=[];
  advance(g,1.25);
  assert.equal(facts(events,"slam_land").length,0);
  assert.equal(facts(events,"slam_fire").length,0);
  assert.equal(g.player.basicAction,null);
});

test("087 gold edge persists independently of rendering and unbuffed fourth warms up and fades",()=>{
  const {g,events}=make(skills,true);
  g.performAction("dao");
  advance(g,.13);
  assert.equal(visuals.bladeVfx(g).kind,"ignite");
  advance(g,.25);
  assert.equal(visuals.bladeVfx(g).kind,"forge");
  assert.equal(g.forgedEdge.remaining,4);
  const before=JSON.stringify([g.forgedEdge,events]);
  for(let i=0;i<8;i++) visuals.bladeVfx(g);
  assert.equal(JSON.stringify([g.forgedEdge,events]),before);
  advance(g,8);
  assert.equal(visuals.bladeVfx(g),null);
  for (const delay of [.22,.24,.32]) press(g,"slash",delay);
  g.performAction("slash");
  advance(g,.08);
  assert.equal(visuals.bladeVfx(g),null);
  advance(g,.10);
  assert.equal(visuals.bladeVfx(g).kind,"luoyue");
  advance(g,.18);
  assert.equal(visuals.bladeVfx(g),null);
  assert.equal(events.filter(e=>e.type==="enemy_hit").length,0);
});

test("087 swallow reaches a distant target once while retaining true walls and frozen 085 range",()=>{
  for(const rate of [30,60,120]) {
    for(const [ember,wall] of [[true,false],[true,true],[false,false]]) {
      const {g,events,target}=make(skills,ember);
      const edge=g.player.x+g.player.w;
      const enemy=target(edge+155);
      if(wall)g.platforms.push({id:"test-wall",collision:"solid",x:edge+41,y:g.floorY-100,w:10,h:100});
      g.performAction("dao3");
      advance(g,.45,rate);
      assert.equal(events.filter(e=>e.target_id===enemy.id&&e.type==="enemy_hit").length,ember&&!wall?1:0);
      assert.equal(Boolean(g.basicRecast),ember&&!wall);
      if(wall)assert.ok(g.player.x+g.player.w <= edge+41+1e-5);
    }
    const {g}=make(skills,true);
    const start=g.player.x;
    g.performAction("dao3");
    advance(g,.35,rate);
    assert.ok(Math.abs(g.player.x-start-96)<1e-6);
  }
});

test("088 finisher timing, no-hit traces and one empowered attack",()=>{
  const {g,events}=make(skills,"trails");
  for(const d of [.22,.24,.32])press(g,"slash",d);
  g.performAction("slash");
  advance(g,.18);
  assert.equal(g.player.qingfengStrike.form.windup,.21);
  assert.equal(g.player.qingfengStrike.hits.size,0);
  assert.equal(g.bladeSamples.filter(s=>s.id===g.player.attackId).length,0);
  advance(g,.06);
  assert.ok(g.bladeSamples.some(s=>s.id===g.player.attackId));
  assert.ok(g.bladeSamples.length<=32);
  assert.equal(events.filter(e=>e.type==="enemy_hit").length,0);
  advance(g,.7);
  assert.equal(g.bladeSamples.length,0);
});

test("088 airborne slam commits once after touch, then erupts independently",()=>{
  for (const departure of [4,113]) {
    const {g,target,events}=make(skills,"trails");
    const e=target(g.player.x+56);
    g.player.y-=departure;
    g.player.onGround=false;
    g.player.vy=280;
    g.performAction("dao2");
    advance(g,.08);
    assert.equal(events.filter(x=>x.type==="enemy_hit").length,0);
    advance(g,.53);
    const hits=events.filter(x=>x.type==="enemy_hit"&&x.target_id===e.id);
    assert.deepEqual(hits.map(x=>x.phase),["slam","fire"]);
    assert.equal(hits[0].cast_id,hits[1].cast_id);
  }
});

test("slam visuals select airborne preparation until support, and show three grounded dive cels",()=>{
  const Renderer = require("../static/js/character-art.js").Renderer;
  const {createActionState} = require("../static/js/action-state.js");
  const manifest = require("../static/sprites/player/manifest.json");
  const renderer = new Renderer();
  renderer.status = "ready";
  renderer.manifest = manifest;
  renderer.images = Object.fromEntries(Object.keys(manifest.clips).map(key=>["clip:"+key,{}]));

  for (const airborne of [false,true]) {
    const {g,events}=make(skills,"trails");
    if (airborne) {
      g.player.y-=5;
      g.player.vy=80;
      g.player.onGround=false;
    }
    g.performAction("dao2");
    const seen = new Set();
    const dive = new Set();
    for(let i=0; i<114; i++) {
      advance(g,1/120);
      const view = visuals.view(g);
      if(!view) continue;
      const state = createActionState(g.player,view);
      const frame = renderer.frameFromState(state);
      if (g.player.basicAction.phase==="windup")
        assert.equal(frame.imageKey,g.player.onGround ? "clip:slamWindup" : "clip:slamAirWindup");
      seen.add(frame.imageKey);
      if (frame.imageKey==="clip:slamDive") dive.add(frame.index);
    }
    assert.ok(seen.has("clip:slamWindup") && seen.has("clip:slamLand"));
    assert.equal(seen.has("clip:slamAirWindup"),airborne);
    if(!airborne) assert.deepEqual([...dive],[0,1,2]);
    for (const outcome of ["slam_land","slam_fire"]) assert.equal(facts(events,outcome).length,1);
  }
});

test("088 swallow moves up to 192, delays cooldown, and uses same slot",()=>{
  for (const hit of [true,false]) {
    const {g,target}=make([skills[2],skills[1],skills[0],skills[3]],"trails");
    const start=g.player.x;
    if(hit)target(start+g.player.w+220);
    g.performAction("dao");
    advance(g,.18);
    assert.equal(g.player.skillCooldowns[0],0);
    advance(g,.25);
    if(!hit){
      assert.ok(Math.abs(g.player.x-start-192)<1e-6);
      assert.ok(g.player.skillCooldowns[0]>4.35);
      continue;
    }
    assert.equal(g.basicRecast.slot,0);
    assert.equal(g.player.skillCooldowns[0],0);
    g.performAction("dao");
    advance(g,.21);
    assert.ok(g.player.skillCooldowns[0]>4.4);
    assert.ok(g.basicFollow);
  }
});

test("088 three sword qi shots are free, non-penetrating and launch at 832",()=>{
  for(const fps of [30,60,120]){
    const {g,events,target}=make(skills,"trails");
    const e=target(g.player.x+114);
    const behind=target(g.player.x+320);
    g.player.qi=0;
    g.performAction("qi");
    advance(g,.067,fps);
    assert.equal(g.projectiles[0].vx,832);
    advance(g,.30,fps);
    const deadline=g.trailQi.due;
    press(g,"qi",.35);
    press(g,"qi",.54);
    assert.equal(g.trailQi.charges,0);
    assert.equal(g.player.qi,0);
    assert.equal(g.trailQi.due,deadline);
    assert.deepEqual(facts(events,"trail_qi_burst").length,1);
    assert.ok(!events.some(x=>x.target_id===behind.id));
    assert.equal(e.trailMark.pending,3);
    const hp=e.hp;
    g.hitEnemy(e,10,false,false,"sword_riposte","metal");
    assert.equal(hp-e.hp,13);
    g.hitEnemy(e,10,false,false,"journey_sword_ultimate","metal");
    assert.equal(hp-e.hp,26);
    advance(g,1.04);
    const expired=e.hp;
    g.hitEnemy(e,10,false,false,"slash","metal");
    assert.equal(expired-e.hp,10);
    advance(g,6);
    assert.equal(g.trailQi.charges,3);
    assert.equal(events.filter(x=>x.action_id==="gold_qi_burn"&&x.type==="enemy_hit").length,2);
  }
});

test("088 fire sword qi detonates at a wall and cannot damage through it",()=>{
  const {g,events,target}=make(skills,"trails");
  const edge=g.player.x+g.player.w;
  g.platforms.push({id:"wall",collision:"solid",x:edge+130,y:g.floorY-135,w:8,h:135});
  g.trailQi.charges=g.player.trailQiCharges=1;
  const nearby=target(edge+90), hidden=target(edge+141);
  nearby.y-=57;
  press(g,"qi",.42);
  assert.equal(facts(events,"trail_qi_burst").length,1);
  assert.ok(Math.abs(facts(events,"trail_qi_burst")[0].position[0]-edge-130)<.1);
  assert.ok(events.some(x=>x.type==="enemy_hit" && x.target_id===nearby.id));
  assert.ok(!events.some(x=>x.target_id===hidden.id));
  assert.equal(nearby.labBurn,undefined);
});

test("088 late reserved wave leaves the next set full, and interruption reserves nothing",()=>{
  const {g}=make(skills,"trails");
  g.trailQi.charges=g.player.trailQiCharges=1;
  g.trailQi.due=g.elapsed+.065;
  g.performAction("qi");
  advance(g,.075);
  assert.equal(g.trailQi.charges,3);
  assert.equal(g.trailQi.pose.stage,2);
  advance(g,.15);
  assert.equal(g.trailQi.charges,3);
  assert.equal(g.trailQi.due,null);
  advance(g,.32);
  g.performAction("qi");
  advance(g,.02);
  g.setPause(true);
  g.setPause(false);
  advance(g,.22);
  assert.equal(g.trailQi.charges,3);
});

test("089 Q extends the upgraded normal form while simultaneous Q and R preserve the original draw",()=>{
  const controller=require("../static/js/combat-controller.js");
  const {g,target}=make(skills,"flow");
  press(g,"dao");
  g.performAction("slash");
  advance(g,.08);
  assert.ok(Math.abs(controller.formFor(g.player).range-117.2)<1e-8);
  advance(g,.31);
  target(g.player.x+g.player.w+54);
  press(g,"dao3",.44);
  assert.ok(g.basicRecast);
  press(g,"dao3",.23);
  assert.ok(g.basicFollow);
  g.performAction("slash");
  advance(g,.08);
  assert.equal(g.player.slashVariant,"swallow_follow");
  assert.equal(controller.formFor(g.player).range,114);
  assert.equal(g.player.qingfengStrike.flow,false);
  assert.equal(g.forgedEdge.remaining,2);
});

test("forging uses gold only until the fourth spent attack, settled once per target",()=>{
  const {g,target,events}=make(skills,"forging");
  const x=g.player.x;
  const e=target(x+55);
  press(g,"dao");
  for(let i=0;i<4;i++){
    g.player.x=x;g.player.vx=0;
    press(g,"slash",.7);
  }
  const hits=events.filter(ev=>ev.type==="enemy_hit" && ev.target_id===e.id);
  assert.deepEqual(facts(events,"forge_spent").map(ev=>ev.amount),[3,2,1,0]);
  assert.equal(hits.length,4);
  assert.ok(hits.slice(0,3).every(ev=>ev.element==="metal" && !ev.element_mix));
  assert.deepEqual({...hits[3].element_mix},{metal:.75,fire:.25});
  assert.equal(hits[3].element_damage.metal+hits[3].element_damage.fire,hits[3].amount);
  assert.equal(e.burn,0);
});

test("forging crossing recasts after a miss at every frame rate, once and without another cost",()=>{
  for(const fps of [30,60,120]){
    const {g,target,events}=make(skills,"forging");
    const x=g.player.x, center=x+g.player.w/2;
    g.performAction("dao2");
    advance(g,.4,fps);
    assert.ok(Math.abs(g.player.x-x-160)<1e-6,g.player.x-x);
    assert.equal(g.player.qi,78);
    assert.equal(visuals.recast(g,1),true);
    const e=target(center+100+100);
    g.performAction("dao2");
    advance(g,.4,fps);
    assert.ok(Math.abs(g.player.x-x-40)<1e-6,g.player.x-x);
    assert.equal(g.player.qi,78);
    const fire=events.filter(e=>e.type==="skill_released" && e.phase==="thunder_fire");
    assert.equal(fire.length,1);
    assert.ok(Math.abs(fire[0].position[0]-center-100)<1e-6,fire[0].position[0]);
    assert.equal(events.filter(ev=>ev.type==="enemy_hit" && ev.target_id===e.id).length,1);
    assert.equal(visuals.recast(g,1),false);
  }
});

test("forging hold stays raised, spends qi for successive hits and releases immediately",()=>{
  const {g,events}=make(skills,"forging");
  const k={code:"KeyK",preventDefault(){}};
  g.keyDown(k);advance(g,.60);
  assert.equal(g.player.guardAction?.kind,"ready");
  for(let i=0;i<2;i++)g.damagePlayer(8,g.player.x+50,"source","test",
    {guardable:true,incoming:{from:1,instance:{}}});
  assert.deepEqual(events.filter(e=>e.type==="player_blocked").map(e=>e.guard_cost),[12,12]);
  assert.equal(g.player.qi,76);
  g.keyUp(k);
  assert.equal(g.player.guardAction,null);
});

test("forging perfect counter is independent; heavy guard staggers two strides before the buffered dash",()=>{
  const {g,target,events}=make(skills,"forging");
  const p=g.player, k={code:"KeyK",preventDefault(){}};
  const strike=(enemy,heavy)=>g.damagePlayer(8,p.x+50,enemy.id,"fixture",
    {guardable:true,incoming:{from:1,heavy,instance:{}}});
  const e=target(p.x+65);
  g.keyDown(k);advance(g,.025);strike(e,false);
  assert.equal(p.guardAction.kind,"riposte");
  g.keyUp(k);
  advance(g,.37);
  const ripostes=events.filter(e=>e.type==="enemy_hit" && e.action_id==="sword_riposte");
  assert.equal(ripostes.length,1);
  assert.equal(ripostes[0].amount,g.slashBaseDamage()*1.55);
  const x=p.x;
  g.keyDown(k);advance(g,.12);strike(e,true);
  assert.equal(p.guardAction.kind,"stagger");
  assert.equal(p.qi,80);
  g.performAction("dash");
  advance(g,.20);
  assert.equal(p.dash,0);
  assert.ok(Math.abs(p.x-(x-28))<1e-7);
  advance(g,.06);
  assert.ok(p.dash>0);
});

test("forging ordinary Luoyue first hits at 240ms, with no mixed damage without Q",()=>{
  const {g,target,events}=make(skills,"forging");
  g.performAction("slash");advance(g,.21);
  g.performAction("slash");advance(g,.24);
  g.performAction("slash");advance(g,.31);
  g.performAction("slash");advance(g,.05);
  const e=target(g.player.x+60);
  assert.equal(g.player.qingfengStrike?.form?.id,"luoyue");
  assert.equal(g.player.qingfengStrike.form.windup,.240);
  advance(g,.17);
  assert.equal(e.hp,10000);
  advance(g,.13);
  const hits=events.filter(ev=>ev.type==="enemy_hit" && ev.target_id===e.id);
  assert.equal(hits.length,1);
  assert.equal(hits[0].element_mix,undefined);
});
