"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const load=require("./helpers/load-game.cjs");
const fixture=require("./helpers/journey-builds.json")[0];
const controller=require("../static/js/combat-controller.js");
const actions=require("../static/js/action-state.js");
const art=require("../static/js/character-art.js");
const playerManifest=require("../static/sprites/player/manifest.json");

function encounter({enabled=true,layout="near",flow=false}={}) {
  const {createSwordPractice}=load();
  const game=createSwordPractice({...structuredClone(fixture),cultivation_version:1,
    element_pair:["metal","fire"],action_profile:"gold_fire_v1",
    ...(enabled && {normal_sword_profile:flow?"qingfeng_v2":"qingfeng_v1"}),skills:[null,null,null,null]},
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
  for(const [stage,flow] of [[1,false],[3,false],[1,true],[2,true],[3,true]]){
    const {game,events}=encounter({flow});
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
  for(const flow of [false,true]){
    const {game,events}=encounter({flow});
    game.performAction("dash");
    step(game,.09);
    game.performAction("slash");
    wait(game,()=>game.player.qingfengStrike?.stage===1);
    assert.equal(started(events)[0].outcome,"front_follow");
    assert.equal(game.player.qingfengStrike.flow,flow);
    next(game);
    assert.equal(game.player.qingfengStrike.stage,2);
  }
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

test("089 extends only horizontal reach at each exact edge, mirrors and clips solid walls",()=>{
  const p={x:100,y:310,w:38,h:70};
  const old=controller.qingfeng.forms;
  controller.qingfengFlow.forms.forEach((form,i)=>{
    const {range}=form;
    assert.equal(range,[103.2,81.6,96,124.8][i]);
    assert.equal(form.windup,i===3?.21:old[i].windup);
    for(const field of ["bands","targets","multiplier","push","active","recovery"])
      assert.deepEqual(form[field],old[i][field],field);
    for(const face of [-1,1]){
      const origin=face<0?p.x:p.x+p.w;
      const target=(distance,y=340)=>({id:"target",x:origin+face*distance-(face<0?12:0),w:12,h:8,y});
      p.slashDuration=form.windup+form.active+form.recovery;
      p.slash=p.slashDuration-form.windup-.003;
      p.qingfengStrike={stage:i+1,form,facing:face,hits:new Set()};
      assert.equal(controller.swordContacts(p,[],[target(range)]).length,1);
      assert.equal(controller.swordContacts(p,[],[target(range+.001)]).length,0);
      assert.equal(controller.swordContacts(p,[],[target(range,260)]).length,0);
      const wall={x:origin+face*20-(face<0?4:0),y:307,w:4,h:72,collision:"solid"};
      assert.equal(controller.swordContacts(p,[wall],[target(range)]).length,0);
      p.qingfengStrike.hits.add("target");
      assert.equal(controller.swordContacts(p,[],[target(range)]).length,0);
    }
  });
});

test("089 new forms stay deterministic and support both clean and reversed transitions",()=>{
  let expected;
  for(const rate of [30,60,120]){
    const {game,events}=encounter({flow:true});
    first(game,rate);
    next(game,rate);
    next(game,rate);
    game.keys.add("left");
    next(game,rate);
    game.keys.clear();
    assert.equal(game.player.qingfengStrike.facing,-1);
    assert.equal(actions.createActionState(game.player).normal_sword.from_ready,true);
    wait(game,()=>!game.player.slash,rate);
    const result=swings(events).map(e=>[e.sword_form,e.target_id,e.amount]);
    if(expected)assert.deepEqual(result,expected);
    expected=result;
  }
});

test("089 new frames share each direct link and can use separate ready and return poses",()=>{
  const renderer=new art.Renderer();
  renderer.manifest=playerManifest; renderer.status="ready";
  for(const key of Object.keys(playerManifest.clips))renderer.images["clip:"+key]={};
  for(let stage=1;stage<=4;stage++){
    const name="qingfengFlow"+stage, clip=playerManifest.clips[name];
    assert.equal(clip.frameCount,[8,9,10,12][stage-1]);
    if(stage>1)
      assert.deepEqual(clip.frames[0],playerManifest.clips["qingfengFlow"+(stage-1)].frames.at(-1));
    const form=controller.qingfengFlow.forms[stage-1], duration=form.windup+form.active+form.recovery;
    const p={hp:90,slash:duration,slashDuration:duration,combo:stage,goldAction:true,
      facing:1,combatVersion:3,qingfengStrike:{stage,form,flow:true,facing:1,linkPose:true}};
    const state=actions.createActionState(p);
    assert.equal(renderer.frameFromState(state).imageKey,"clip:"+name);
    if(stage>1){
      p.qingfengStrike.resumedFromReady=true;
      assert.equal(renderer.frameFromState(actions.createActionState(p)).imageKey,"clip:"+name+"Ready");
    }
    if(stage<4){
      p.slash=form.recovery-.001;
      p.qingfengStrike.linkPose=false;
      assert.equal(renderer.frameFromState(actions.createActionState(p)).imageKey,"clip:"+name+"Return");
    }
    delete renderer.images["clip:"+name];
    delete renderer.images["clip:"+name+"Ready"];
    delete renderer.images["clip:"+name+"Return"];
    assert.match(renderer.frameFromState(actions.createActionState(p)).imageKey,/^clip:qingfeng[1-4]/);
  }
});

test("100 authored Luoyue timing shares live and preview sampling with a legacy fallback",()=>{
  const renderer = new art.Renderer();
  renderer.manifest = playerManifest;
  renderer.status = "ready";
  const form = controller.qingfengForging.forms[3];
  const duration = form.windup + form.active + form.recovery;
  for(const name of ["qingfengFlow4Forging","qingfengFlow4ForgingReady"])
    renderer.images["clip:"+name] = {};
  for(const resumedFromReady of [false,true]){
    const name = "qingfengFlow4Forging" + (resumedFromReady ? "Ready" : "");
    const clip = playerManifest.clips[name];
    const player = {
      hp:100, slashDuration:duration, combo:4, goldAction:true, combatVersion:3,
      qingfengStrike:{stage:4, form, flow:true, forging:true, facing:1, resumedFromReady},
    };
    assert.equal(art.previewSwordForm(name), form);
    for(let frame=0; frame<clip.frameCount; frame++){
      player.slash=duration*(1-art.previewTime(name,frame,clip));
      assert.equal(renderer.frameFromState(actions.createActionState(player)).index,frame);
    }
    player.slash = duration - form.windup;
    const state=actions.createActionState(player);
    assert.equal(state.phase,"active");
    const firstContact = renderer.frameFromState(state);
    assert.equal(firstContact.index,4);
    assert.ok(firstContact.hand[0]>50 && firstContact.weaponAngle>1);
    assert.equal(firstContact.assistHand,undefined);
    const legacy={...clip,phaseStarts:[[],[0,.60,.55,.9],[]]};
    player.slash=duration-form.windup-form.active*.26;
    assert.equal(art.clipIndex(actions.createActionState(player),legacy),5);
    assert.equal(art.clipIndex(actions.createActionState(player),clip),4);
  }
});

test("100 Luoyue moves only its own large contact effect behind the player",()=>{
  const Fx=require("../static/js/battle-fx.js");
  const effects=new Fx.Player();
  effects.status="ready";
  effects.images={"hit-spark-metal":{}};
  const drawCalls=[];
  effects.sprite=(_ctx,key,_phase,x,y)=>{drawCalls.push([key,x,y]);return true;};
  const make=(sequence,fields)=>({battle_id:"stage-effects",sequence,type:"enemy_hit",element:"metal",
                                  position:[50*sequence,40],...fields});
  effects.push(make(1,{sword_form:"luoyue",finisher:true}),true,true,true);
  effects.push(make(2,{sword_form:"huilan"}),true,true,true);
  effects.push(make(3,{phase:"thunder_fire"}),true,false,true);
  let shorts=0;
  const ctx={save(){},restore(){},fillRect(){shorts++;}};
  effects.drawLuoyueBackground(ctx);
  assert.deepEqual(drawCalls,[["qingfeng-fire-hit",50,40]]);
  drawCalls.length=0;
  effects.draw(ctx);
  assert.deepEqual(drawCalls,[["qingfeng-fire-hit",150,40]]);
  assert.ok(shorts>0);
});
