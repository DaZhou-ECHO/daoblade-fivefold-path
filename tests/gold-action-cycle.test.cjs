"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const load = require("./helpers/load-game.cjs");
const fixture = require("./helpers/journey-builds.json")[0];
const controller = require("../static/js/combat-controller");
const actionState = require("../static/js/action-state");
const art = require("../static/js/character-art");
const manifest = require("../static/sprites/player/manifest.json");

function arena(gold=true, pair=["metal","fire"]) {
  const api=load();
  const g=api.createSwordPractice({...structuredClone(fixture),cultivation_version:1,element_pair:pair,
    action_profile:gold?"gold_fire_v1":undefined, combo:null,minds:[],skills:[null,null,null,null]}, null,"pounce");
  g.stats.crit=0;g.stats.qiRegen=0;g.player.qi=100;g.stats.qiMax=100;g.player.x=350;
  g.enemies=[];g.updateEnemyZones=()=>{};
  const events=[];g.events.subscribe(e=>events.push(e));
  const target=(x)=>{const e=g.enemy("dummy","test",x,1000);g.enemies.push(e);return e;};
  return {g,events,target};
}
function advance(g,duration,rate=120) {
  for(let t=0;t<duration-1e-8;t+=1/rate)g.advanceBattleFrame(Math.min(1/rate,duration-t));
}
function wave(g,seconds=0) {
  g.performAction("qi"); advance(g,seconds); g.releaseSwordInput();
  advance(g,.4);
}

test("all six frames in each gold cut are reachable and legacy clips are kept",()=>{
  for(let combo=1;combo<=3;combo++){
    const key="goldSlash"+combo, clip=manifest.clips[key];
    assert.equal(clip.frameCount,6);
    for(let i=0;i<6;i++){
      const progress=art.previewTime(key,i,clip);
      const phase=progress<=.18?"windup":progress<.78?"active":"recovery";
      assert.equal(art.clipIndex({action_id:"slash",progress,phase},clip),i);
    }
    assert.equal(manifest.clips["slash"+combo].frameCount,4);
  }
});

test("gold finisher is 1.55 x first cut and keeps per-target single hit and recovery",()=>{
  const {g,events,target}=arena();
  const first=target(435), second=target(441);
  for(const [combo,elapsed] of [[1,0],[2,.37],[3,.37]]){
    const hitIdsBefore=events.filter(e=>e.type==="enemy_hit").length;
    advance(g,elapsed);
    g.player.x=350;
    g.performAction("slash");advance(g,.25);
    const hits=events.filter(e=>e.type==="enemy_hit").slice(hitIdsBefore);
    assert.equal(hits.length,2);
    assert.equal(hits[0].combo,combo);
    assert.equal(hits[0].amount,g.slashBaseDamage()*[0,1,1.12,1.55][combo]);
    assert.deepEqual(hits.map(e=>e.target_id),[first.id,second.id]);
    // Preserve the interval between attack starts after testing each full hit window.
    if(combo<3)g.player.lastSlashAt=g.elapsed-.03;
    else assert.equal(controller.permit(g.player,"dash").status,"buffered");
  }
});

test("both dodge directions lock relative facing, charge sequentially and respect solids",()=>{
  for(const rate of [30,60,120]){
    const {g,events}=arena();
    const p=g.player;
    g.performAction("dash_back");advance(g,.17,rate);
    assert.equal(p.face,1);
    assert.ok(Math.abs(events.find(e=>e.action_id==="dash_back"&&e.outcome==="completed").amount-114)<.1);
    assert.equal(p.dashCharges,2);
    g.performAction("dash");advance(g,.18,rate);
    g.performAction("dash");advance(g,.18,rate);
    assert.equal(p.dashCharges,0);
    assert.equal(g.performAction("dash"),undefined);
    assert.equal(g.lastActionResult.reason,"empty");
    advance(g,4.51,rate);
    assert.equal(p.dashCharges,1);
    advance(g,5,rate);
    assert.equal(p.dashCharges,2);
    advance(g,5,rate);
    assert.equal(p.dashCharges,3);
  }
  const {g,events}=arena();
  g.platforms.push({id:"wall",x:300,y:375,w:34,h:105,collision:"solid"});
  g.performAction("dash_back");advance(g,1/30);
  const health=g.player.hp;
  g.damagePlayer(3,0,"test","test");
  assert.equal(g.player.hp,health);
  advance(g,.15);
  assert.equal(Math.round(events.find(e=>e.action_id==="dash_back"&&e.outcome==="completed").amount),16);
  g.damagePlayer(3,0,"test","test");
  assert.ok(g.player.hp<health);
});

test("horizontal sweep selects closest target independent of array order and prefers wall ties",()=>{
  const shot={x:10,y:4,w:10,h:8,vx:600};
  const close={id:"close",x:35,y:0,w:10,h:20};
  const far={id:"far",x:70,y:0,w:10,h:20};
  const wall={id:"wall",x:35,y:0,w:4,h:20};
  assert.equal(controller.firstContact(shot,80,[],[far,close]).object,close);
  assert.equal(controller.firstContact(shot,80,[wall],[far,close]).object,wall);
  assert.equal(controller.firstContact({...shot,x:85,vx:-600},-82,[],[close,far]).object,far);
});

test("tap gold wave is weak, never pierces, marks once and next J consumes it",()=>{
  const {g,events,target}=arena();
  const far=target(530),near=target(426);
  wave(g);
  const projectile=events.filter(e=>e.type==="enemy_hit"&&e.action_id==="gold_qi");
  assert.equal(projectile.length,1);assert.equal(projectile[0].target_id,near.id);
  assert.equal(projectile[0].amount,g.slashBaseDamage()*.2);
  assert.equal(far.hp,1000);assert.ok(near.goldVulnerableUntil>g.elapsed);assert.equal(near.labBurn||0,0);
  g.performAction("slash");advance(g,.2);
  const direct=events.find(e=>e.type==="enemy_hit"&&e.action_id==="slash");
  assert.equal(direct.amount,g.slashBaseDamage()*1.2);assert.equal(near.goldVulnerableUntil,0);
});

test("full charge burns twice, refresh keeps the earlier tick and blocking wall prevents status",()=>{
  const {g,events,target}=arena();
  const near=target(440);
  wave(g,.47);assert.ok(near.labBurn>0);
  advance(g,2);
  const ticks=events.filter(e=>e.type==="enemy_hit"&&e.action_id==="lab_burn");
  assert.deepEqual(ticks.map(e=>e.amount),[4,4]);
  const overlap={labBurn:1.25,labBurnTick:.35,fireBrandMark:2};
  controller.applyGoldBurn(overlap,3);
  assert.equal(overlap.labBurn,3);assert.equal(overlap.labBurnTick,.35);
  const stopped=arena(), untouched=stopped.target(440);
  stopped.g.platforms.push({id:"wall",x:415,y:390,w:15,h:90,collision:"solid"});
  wave(stopped.g,.47);assert.equal(untouched.hp,1000);assert.equal(untouched.goldVulnerableUntil,undefined);
});

test("front J is a first cut, back tap before landing releases once, cancelled or early input is discarded",()=>{
  {
    const {g,events}=arena();
    g.player.combo=2;g.player.lastSlashAt=0;
    g.performAction("dash");advance(g,.09);g.performAction("slash");advance(g,.16);
    assert.equal(g.player.combo,1);
    assert.equal(events.find(e=>e.type==="slash_started").outcome,"front_follow");
  }
  for(const options of [{wait:.09},{wait:.01},{wait:.09,cancel:true}]){
    const {g,events}=arena();
    g.performAction("dash_back");advance(g,options.wait);g.performAction("qi");g.releaseSwordInput();
    if(options.cancel)g.clearInput();
    advance(g,.23);
    const releases=events.filter(e=>e.type==="skill_detail"&&e.action_id==="gold_qi");
    assert.equal(releases.length,options.wait>.08&&!options.cancel?1:0);
    if(releases.length)assert.equal(releases[0].outcome,"back_follow");
  }
});

test("back held input charges after the dash and retains the back pose on release",()=>{
  const {g,events}=arena();
  g.performAction("dash_back");advance(g,.1);
  g.performAction("qi");advance(g,.48);
  assert.ok(g.swordCharge.elapsed<.45);
  advance(g,.09);g.releaseSwordInput();advance(g,.03);
  const outcome=events.find(e=>e.action_id==="gold_qi");
  assert.equal(outcome.amount,28);assert.equal(outcome.outcome,"back_follow");
  assert.equal(actionState.createActionState(g.player).action_variant,"back_follow");
  assert.equal(g.projectiles[0].charged,true);
});

test("old profile keeps original dodge or swordQi and non-gold cannot enable the new rules",()=>{
  for(const [flag,pair] of [[false,["metal","fire"]],[true,["fire","metal"]]]){
    const {g}=arena(flag,pair);
    assert.equal(g.goldAction,false);
    g.performAction("dash");advance(g,.05);
    assert.ok(g.player.dashCooldown>.7);
    assert.equal(g.player.dashCharges,3);
    advance(g,.32);g.performAction("qi");advance(g,.05);g.releaseSwordInput();advance(g,.03);
    assert.equal(g.projectiles[0]?.type,"swordQi");
  }
});
