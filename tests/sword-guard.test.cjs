"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const load=require("./helpers/load-game.cjs");
const build=require("./helpers/journey-builds.json")[0];
const controller=require("../static/js/combat-controller.js");
const actions=require("../static/js/action-state.js");
const art=require("../static/js/character-art.js");
const manifest=require("../static/sprites/player/manifest.json");

function fixture(options={}) {
  const {createSwordPractice}=load();
  const game=createSwordPractice({...structuredClone(build),cultivation_version:1,
    element_pair:["metal","fire"],action_profile:"gold_fire_v1",normal_sword_profile:"qingfeng_v1",
    ...(options.ember && {gold_fire_basic_profile:"gold_fire_basics_v2",
      gold_fire_basic_revision:"ember_motion_v1"}), ...(options.legacy ? {} : {sword_guard_profile:"sword_guard_v1"}),skills:[null,null,null,null]},null);
  game.stats.qiRegen=0;
  game.player.qi=30;
  game.enemies=[];
  const events=[];
  game.events.subscribe(event=>events.push(event));
  return {game,p:game.player,events};
}

function step(g,time,rate=120) {
  for (let left=time;left>1e-9;left-=1/rate) g.update(Math.min(left,1/rate));
}

function tap(g,code) {
  const key={code,preventDefault(){}};
  g.keyDown(key);g.keyUp(key);
}

function defend(g,at) {
  tap(g,"KeyK");step(g,at);
}

function strike(g,{source="attacker",from=1,heavy=false,instance={},guardable=true,move="slash",impact}={}) {
  // Keep sourceX on the left to distinguish the old position test from incoming direction.
  return g.damagePlayer(34,g.player.x-10,source,move,{guardable,incoming:{instance,from,heavy,impact}});
}

function close(actual,expected) {
  assert.ok(Math.abs(actual-expected)<1e-7,`${actual} != ${expected}`);
}

test("single K tap uses exact half-open windows, with light and whiff recovery",()=>{
  for (const [ms,expected] of [[89,"player_parried"],[90,"player_blocked"],[219,"player_blocked"],[220,"player_hurt"]]) {
    const {game,p,events}=fixture();
    defend(game,ms/1000);
    strike(game);
    assert.equal(events[0].type,expected,`${ms}ms`);
    if (expected==="player_blocked") {
      assert.equal(p.guardAction.kind,"light");
      step(game,.109);assert.equal(p.guardAction.kind,"light");
      step(game,.001);assert.equal(p.guardAction,null);
    }
  }
  const {game,p}=fixture();
  game.keyDown({code:"KeyK",preventDefault(){}});
  step(game,.22);assert.equal(p.guardAction.kind,"miss");
  step(game,.119);assert.equal(p.guardAction.kind,"miss");
  step(game,.001);assert.equal(p.guardAction,null);
  game.keyDown({code:"KeyK",repeat:true,preventDefault(){}});
  step(game,.8);assert.equal(p.guardAction,null);
  game.keyUp({code:"KeyK"});
  defend(game,.01);assert.equal(p.guardAction.kind,"ready");
});

test("one guard spends on one instance, duplicate collisions are idempotent, new segments hit independently",()=>{
  const {game,p,events}=fixture();
  defend(game,.05);
  const hp=p.hp, instance={};
  strike(game,{instance,heavy:true});
  assert.equal(events[0].type,"player_parried");assert.equal(p.qi,38);
  assert.equal(p.invuln,0);assert.equal(p.x,360);assert.equal(p.hp,hp);
  strike(game,{instance,heavy:true});assert.equal(p.hp,hp);
  strike(game,{heavy:true});assert.ok(p.hp<hp);
  assert.deepEqual(events.map(e=>e.type),["player_parried","player_hurt"]);
});

test("back-facing and environmental damage bypass guard, while a front range hit can be heavy",()=>{
  const bossType={kind:"boss"}, common={kind:"melee",variant:"skirmisher"};
  assert.equal(controller.heavyEnemyAttack(bossType,"wave"),true);
  assert.equal(controller.heavyEnemyAttack(bossType,"delayed_slash"),true);
  assert.equal(controller.heavyEnemyAttack(bossType,"frost"),false);
  assert.equal(controller.heavyEnemyAttack(common,"slash"),false);
  assert.equal(controller.heavyEnemyAttack(common,"dash"),true);
  for (const hit of [{from:-1},{guardable:false,move:"vines"},{guardable:false,move:"hazard"}]) {
    const {game,p,events}=fixture();
    defend(game,.08);strike(game,hit);
    assert.equal(events[0].type,"player_hurt");assert.equal(p.qi,30);
  }
  const {game,p,events}=fixture();
  const boss=game.enemy("boss","山君",p.x+93,200,"boss");
  boss.face=-1;
  game.beginEnemyAttack(boss,"slam",.01);
  defend(game,.10);
  game.enemyWeaponHit(boss,p.x-2,p.y+6,135,50,23,"slam",20);
  game.enemyWeaponHit(boss,p.x-2,p.y+6,135,50,23,"slam",20);
  assert.deepEqual(events.map(e=>[e.type,e.outcome]),[["player_blocked","heavy"],["player_hurt","sword_block"]]);
  assert.equal(p.qi,10);
  game.beginEnemyAttack(boss,"slam",.01);
  game.enemyWeaponHit(boss,p.x-2,p.y+6,135,50,23,"slam",20);
  assert.equal(events.at(-1).outcome,null);
});

test("separate actual projectiles with penetrated centers use travel direction, and still count independently",()=>{
  const {game,p,events}=fixture();
  defend(game,.03);
  const enemy=game.enemy("ranged","木偶",p.x+230,200);
  game.enemyShot(enemy,-1); game.enemyShot(enemy,-1);
  game.projectiles.forEach(shot=>{shot.x=p.x+3;shot.y=p.y+28;});
  game.updateProjectiles(1/120);
  assert.deepEqual(events.map(e=>[e.type,e.source_id]),[["player_parried",enemy.id],["player_hurt",enemy.id]]);
  assert.equal(game.projectiles.length,0);assert.equal(p.guardAction,null);
});

test("normal blocks retain damage mitigation, lock for 1500ms, and break at insufficient qi",()=>{
  for (const [heavy,cost] of [[false,12],[true,20]]) {
    const {game,p,events}=fixture();
    const hp=p.hp;
    defend(game,.10);strike(game,{heavy});
    assert.equal(p.qi,30-cost);
    close(hp-p.hp,Math.max(1,34*(1-game.stats.block)-game.stats.defense));
    assert.equal(events[0].guard_cost,cost);
    step(game,1.499);tap(game,"KeyK");assert.equal(game.lastActionResult.reason,"guard_cooldown");
    step(game,.001);defend(game,.001);assert.equal(p.guardAction.kind,"ready");
  }
  const {game,p,events}=fixture();
  p.qi=19;
  game.keyDown({code:"KeyK",preventDefault(){}});step(game,.10);strike(game,{heavy:true});
  assert.equal(p.qi,0);assert.equal(p.guardBreak,.45);
  assert.equal(events[0].type,"player_guard_broken");
  step(game,.46);assert.equal(p.blocking,false);
});

test("airborne perfect guard retains vertical physics and does not start an air combo",()=>{
  const {game,p,events}=fixture();
  p.y-=120;p.onGround=false;p.vy=100;
  defend(game,.05);
  const y=p.y, vy=p.vy;
  strike(game,{heavy:true});
  assert.equal(events[0].type,"player_parried");assert.equal(p.guardAction.kind,"light");
  assert.equal(p.vy,vy);assert.equal(p.slash,0);
  step(game,.06);
  assert.ok(!p.onGround && p.y>y && p.vy>vy);
});

test("riposte rechecks the attacker during its active phase and never uses a substitute",()=>{
  for (const type of ["hit","evade","far","wall","above","dead","removed"]) {
    const {game,p,events}=fixture();
    const e=game.enemy("dummy","原攻击者",p.x+p.w+(type==="far" ? 92.1 : 40),200);
    const other=game.enemy("dummy","另一靶",p.x+p.w+25,200);
    e.goldVulnerableUntil=10;
    if (type==="wall") game.platforms.push({x:p.x+p.w+8,y:p.y,w:10,h:p.h,collision:"solid"});
    if (type==="above") e.y-=100;
    game.enemies=[e,other];
    const qi=p.qi, momentum=p.swordMomentum;
    defend(game,.05);strike(game,{source:e.id,heavy:true});
    const starts=["hit","evade","dead","removed"].includes(type);
    assert.equal(p.guardAction.kind,starts?"riposte":"light");
    if (type==="evade") e.x+=110;
    if (type==="dead") e.dead=true;
    if (type==="removed") game.enemies=[other];
    step(game,.069);
    assert.equal(events.filter(v=>v.type==="enemy_hit").length,0);
    step(game,.001);
    const hits=events.filter(v=>v.type==="enemy_hit");
    assert.equal(hits.length,type==="hit"?1:0);
    if (hits.length) {
      assert.equal(hits[0].target_id,e.id);assert.equal(hits[0].action_id,"sword_riposte");
      assert.equal(hits[0].amount,game.slashBaseDamage()*controller.gold.finisherScale);
      assert.equal(hits[0].critical,false);
    }
    step(game,.199);
    if (starts) assert.equal(p.guardAction.kind,"riposte");
    step(game,.001);
    assert.equal(p.guardAction,null);assert.equal(p.qi,qi+8);assert.equal(p.swordMomentum,momentum);
    assert.equal(e.goldVulnerableUntil,10);assert.ok(!e.labBurn);
    assert.equal(events.filter(v=>v.type==="enemy_hit").length,hits.length);
  }
});

test("heavy guard steps use collision and gravity, then accept only a charged C",()=>{
  const outcomes=[];
  for (const rate of [30,60,120]) {
    const {game,p,events}=fixture();
    defend(game,.10);strike(game,{heavy:true});
    const x=p.x, charges=p.dashCharges;
    for (const code of ["KeyJ","KeyQ","KeyE","KeyX"]) tap(game,code);
    assert.deepEqual(Object.keys(game.intents),[]);assert.equal(game.swordCharge,null);
    tap(game,"KeyC");
    step(game,.085,rate);close(x-p.x,12);
    step(game,.084,rate);assert.equal(p.dashCharges,charges);
    step(game,.001,rate);close(x-p.x,28);
    assert.equal(p.dashKind,"back");assert.equal(p.dashCharges,charges-1);
    assert.equal(p.guardAction,null);
    step(game,.15,rate);
    assert.equal(events.filter(e=>e.action_id==="dash_back" && e.outcome==="started").length,1);
    outcomes.push([p.x,p.qi,p.dashCharges]);
  }
  outcomes.forEach(([x,qi,charges])=>{close(x,outcomes[0][0]);assert.deepEqual([qi,charges],outcomes[0].slice(1));});

  for (const terrain of ["wall","edge"]) {
    const {game,p}=fixture();
    const x=p.x;
    p.dashCharges=0;p.dashRefill=5;
    if (terrain==="wall") game.platforms.push({x:x-15,y:p.y,w:7,h:p.h,collision:"solid"});
    else {p.y-=70;game.platforms.push({id:"edge",x:x+p.w-3,y:p.y+p.h,w:90,h:12,collision:"oneway"});}
    defend(game,.10);strike(game,{heavy:true});
    const y=p.y;
    tap(game,"KeyC");step(game,.239);
    assert.equal(p.guardAction.kind,"stagger");assert.equal(p.dashCharges,0);
    close(x-p.x,terrain==="wall"?8:28);
    if (terrain==="edge") assert.ok(p.y>y&&!p.onGround);
    step(game,.001);assert.equal(p.guardAction,null);assert.equal(p.dash,0);
  }
});

test("legacy K still holds and the three new body clips render with weapon grip fallback",()=>{
  const {game,p}=fixture({legacy:true});
  game.keyDown({code:"KeyK",preventDefault(){}});step(game,.65);
  assert.ok(p.blocking);assert.equal(p.guardAction,undefined);
  game.keyUp({code:"KeyK"});assert.equal(p.blocking,false);

  assert.ok(art.validManifest(manifest));
  const renderer=new art.Renderer();renderer.status="ready";renderer.manifest=manifest;
  for (const [kind,clip,count,duration] of [["light","guardLight",4,.11],["riposte","guardRiposte",6,.27],["stagger","guardStagger",5,.24]]) {
    renderer.images["clip:"+clip]={};
    const samples=new Set();
    for (let i=0;i<120;i++) {
      const state=actions.createActionState({...p,guardAction:{kind,duration,facing:-1,started:0},animTime:i*duration/120});
      assert.equal(state.facing,-1);
      const frame=renderer.frameFromState(state);
      assert.equal(frame.imageKey,"clip:"+clip);
      samples.add(JSON.stringify(frame.hand));
    }
    assert.ok(samples.size>=count);
    delete renderer.images["clip:"+clip];
    assert.equal(renderer.frame({...p,guardAction:{kind,duration,facing:-1,started:0},animTime:.03}).rig,true);
  }
  const ctx={fillRect(){},save(){},restore(){},translate(){},rotate(){},scale(){}};
  const stagger={...p,animTime:.10,guardAction:{kind:"stagger",duration:.24,facing:1,started:0}};
  game.drawPlayerCanvas(ctx,stagger);
  game.drawPlayerCanvas(ctx,{...stagger,hp:0});
});

test("087 heavy guard buffers a direction-locked front dash and rejects the former rear action",()=>{
  for (const rate of [30,60,120]) {
    const {game,p,events}=fixture({ember:true});
    defend(game,.10);strike(game,{heavy:true});
    tap(game,"KeyC");
    assert.equal(p.guardAction.frontDash,undefined);
    game.performAction("dash_back");
    assert.equal(game.lastActionResult.reason,"disabled");
    const charges=p.dashCharges;
    game.keys.add("left");
    tap(game,"ShiftLeft");
    game.keys.delete("left");
    game.keys.add("right");
    step(game,.168,rate);
    assert.equal(p.dashCharges,charges);
    step(game,.003,rate);
    assert.equal(p.dashKind,"front");
    assert.equal(p.dashDirection,-1);
    assert.equal(p.dashCharges,charges-1);
    assert.equal(events.filter(e=>e.action_id==="dash_front").length,1);
  }
});

test("087 guard clears queued front dash on focus loss and matching pointer cancellation",()=>{
  for(const clear of ["focus","touch"]) {
    const {game,p}=fixture({ember:true});
    defend(game,.10);strike(game,{heavy:true});
    const charges=p.dashCharges;
    if(clear==="focus"){
      game.performAction("dash");
      game.clearInput();
    } else {
      game.touchPointers.set(42,{action:"dash",button:{}});
      game.performAction("dash",42);
      game.touchPointers.set(43,{action:"dash",button:{}});
      game.endTouchPointer(43,true);
      assert.equal(p.guardAction.frontDash.pointerId,42);
      game.endTouchPointer(42,true);
    }
    step(game,.25);
    assert.equal(p.dashCharges,charges);
    assert.equal(p.guardAction,null);
  }
});
