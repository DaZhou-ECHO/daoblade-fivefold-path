"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const load=require("./helpers/load-game.cjs");
const fixture=require("./helpers/journey-builds.json")[0];
const controller=require("../static/js/combat-controller.js");
const actions=require("../static/js/action-state.js");
const art=require("../static/js/character-art.js");
const playerManifest=require("../static/sprites/player/manifest.json");

function encounter({enabled=true,layout="near"}={}) {
  const {createSwordPractice}=load();
  const game=createSwordPractice({...structuredClone(fixture),cultivation_version:1,
    element_pair:["metal","fire"],action_profile:"gold_fire_v1",
    ...(enabled && {normal_sword_profile:"qingfeng_v1"}),skills:[null,null,null,null]},
  null,"pounce",{qingfengLayout:layout});
  game.stats.crit=0;
  game.stats.qiRegen=0;
  game.player.qi=30;
  const events=[];
  game.events.subscribe(event=>events.push(event));
  return {game,events};
}
const started=events=>events.filter(event=>event.type==="slash_started");
const swings=events=>events.filter(event=>event.type==="enemy_hit"&&event.action_id==="slash");
function step(game,time,rate=120) {
  for(let t=0;t<time-1e-9;t+=1/rate) game.update(Math.min(1/rate,time-t));
}
function wait(game,check,rate=120) {
  for(let i=0;i<rate*2;i++){
    if(check())return;
    game.update(1/rate);
  }
  assert.ok(check(),"simulation did not reach the expected state");
}
function first(game,rate=120) {
  game.performAction("slash");
  wait(game,()=>game.player.slash>0,rate);
}
function next(game,rate=120) {
  const p=game.player, strike=p.qingfengStrike;
  const form=controller.formFor(p);
  wait(game,()=>p.slashDuration-p.slash>=form.windup+form.active-.043-1e-8,rate);
  game.performAction("slash");
  wait(game,()=>Boolean(p.qingfengStrike && p.qingfengStrike!==strike),rate);
  assert.equal(p.qingfengStrike.stage,strike.stage+1);
}

test("four independently shaped attacks share ordered contact geometry, walls and locked facing",()=>{
  const {forms}=controller.qingfeng;
  const p={x:100,y:310,w:38,h:70,face:-1};
  const bind=(stage,elapsed)=>{
    const form=forms[stage-1];
    p.slashDuration=form.windup+form.active+form.recovery;
    p.slash=p.slashDuration-elapsed;
    p.qingfengStrike={stage,facing:1,hits:new Set()};
  };
  function enemy(id,x,y=328,h=40){return {id,x,y,h,w:12};}
  const distant=enemy("far",216), near=enemy("near",175), twin=enemy("a",175), high=enemy("high",166,320,5);
  bind(1,.06);
  assert.deepEqual(controller.swordContacts(p,[],[distant,near,twin]).map(v=>v.enemy.id),["a"]);
  assert.equal(controller.swordContacts(p,[],[distant]).length,1);
  bind(2,.06);
  assert.equal(controller.swordContacts(p,[],[distant]).length,0);
  assert.equal(controller.swordContacts(p,[],[near,twin]).length,2);
  bind(3,.09);
  assert.equal(controller.swordContacts(p,[],[high]).length,0);
  bind(3,.154);
  assert.equal(controller.swordContacts(p,[],[high]).length,1);
  bind(4,.16);
  assert.equal(controller.swordContacts(p,[{x:154,y:307,w:15,h:72,collision:"solid"}],[near]).length,0);
  assert.equal(controller.swordContacts(p,[{x:154,y:308,w:15,h:20,collision:"solid"}],[near]).length,1);
  p.qingfengStrike.facing=-1;
  assert.equal(controller.swordContacts(p,[],[enemy("left",65)]).length,1);
});

test("same 30/60/120 Hz input intent yields four forms, stable damage and resources",()=>{
  const reference=[];
  for(const rate of [30,60,120]){
    const {game,events}=encounter();
    first(game,rate);
    for(let i=0;i<3;i++)next(game,rate);
    wait(game,()=>!game.player.slash,rate);
    assert.deepEqual(started(events).map(event=>event.sword_form),["zhaoxi","huilan","qifeng","luoyue"]);
    const hits=swings(events);
    assert.ok(hits.some(v=>v.sword_form==="luoyue"&&v.finisher));
    assert.ok(hits.filter(v=>v.sword_form==="qifeng").every(v=>!v.finisher));
    assert.equal(new Set(hits.map(v=>v.attack_id+" "+v.target_id)).size,hits.length);
    const damage=hits.find(v=>v.sword_form==="luoyue").amount;
    assert.equal(damage,game.slashBaseDamage()*1.55);
    const log={hits:hits.map(v=>[v.sword_form,v.target_id,v.amount]),qi:game.player.qi,momentum:game.player.swordMomentum};
    if(reference.length) assert.deepEqual(log,reference[0]);
    reference.push(log);
    assert.ok(game.enemies.every(v=>!v.labBurn));
  }
});

test("third recovery accepts guard and both first and third discard a queued slash on defence",()=>{
  for(const stage of [1,3]){
    const {game,events}=encounter();
    first(game);
    for(let i=1;i<stage;i++)next(game);
    const p=game.player, form=controller.formFor(p);
    wait(game,()=>p.slashDuration-p.slash>=form.windup+form.active-.025);
    assert.equal(controller.phase(p),"active");
    game.performAction("slash");
    assert.ok(game.intents.slash?.qingfengLink);
    wait(game,()=>controller.phase(p)==="recovery");
    game.keys.add("block");
    game.performAction("block");
    step(game,.25);
    assert.equal(started(events).length,stage);
    assert.equal(game.player.blocking,true);
    assert.equal(game.qingfengChain,null);
  }
});

test("finisher commits to recovery and taking a hit during its windup deals no damage",()=>{
  const {game,events}=encounter();
  first(game);
  for(let i=0;i<3;i++)next(game);
  assert.equal(controller.phase(game.player),"windup");
  assert.equal(controller.permit(game.player,"dash").status,"buffered");
  game.damagePlayer(4,500,"enemy","slash");
  step(game,.48);
  assert.equal(swings(events).filter(event=>event.sword_form==="luoyue").length,0);
  assert.equal(game.qingfengChain,null);
});

test("early press is ignored, a late press may open a new first cut and pause clears the buffer",()=>{
  const {game,events}=encounter();
  first(game);
  game.performAction("slash");
  assert.equal(game.lastActionResult.reason,"qingfeng_window");
  step(game,.39);
  assert.equal(started(events).length,1);
  first(game);
  step(game,.085);
  game.performAction("slash");
  assert.ok(game.intents.slash?.qingfengLink);
  game.clearInput();
  step(game,.32);
  assert.equal(started(events).length,2);
  assert.equal(game.qingfengChain,null);
});

test("front dash chooses the first pose, follows with cut two, and legacy fixture remains three cuts",()=>{
  const {game,events}=encounter();
  game.performAction("dash");
  step(game,.09);
  game.performAction("slash");
  wait(game,()=>game.player.qingfengStrike?.stage===1);
  assert.equal(started(events)[0].outcome,"front_follow");
  next(game);
  assert.equal(game.player.qingfengStrike.stage,2);
  const old=encounter({enabled:false});
  first(old.game);
  for(let i=1;i<=3;i++){
    step(old.game,.33);
    old.game.performAction("slash");
    step(old.game,.02);
  }
  step(old.game,.14);
  assert.deepEqual(started(old.events).map(event=>event.combo),[1,2,3,1]);
  assert.ok(started(old.events).every(event=>event.sword_form===undefined));
});

test("all authored frames are reachable, and a missing clip uses the previous gold frame",()=>{
  const renderer=new art.Renderer();
  renderer.status="ready";
  renderer.manifest=playerManifest;
  renderer.images={"clip:goldSlash3":{}};
  for(let stage=1;stage<=4;stage++){
    const form=controller.qingfeng.forms[stage-1], duration=form.windup+form.active+form.recovery, key="qingfeng"+stage;
    const clip=playerManifest.clips[key];
    assert.equal(clip.frameCount,stage===4?9:6);
    if(stage<4)assert.ok(playerManifest.clips[key+"Return"]);
    for(let index=0;index<clip.frameCount;index++){
      const progress=art.previewTime(key,index,clip);
      const p={hp:100,combatVersion:3,goldAction:true,face:1,combo:stage,slashDuration:duration,
        slash:duration*(1-progress),qingfengStrike:{stage,facing:1}};
      assert.equal(art.clipIndex(actions.createActionState(p),clip),index);
      if(stage===4)assert.equal(renderer.frameFromState(actions.createActionState(p)).imageKey,"clip:goldSlash3");
    }
  }
});
