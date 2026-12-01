const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const gameContext=require('./helpers/load-game.cjs');
const recipes=require('../static/data/sword-combos.json');
const fixtures=require('./helpers/journey-builds.json');
const disabledBaseline=require('./fixtures/wood-fire-disabled-baseline.json');
function compiledFor(recipe=recipes[0]){
  const skills=[recipe.main,recipe.sub].map(id=>structuredClone(fixtures.find(c=>c.skills[0].id===id).skills[0]));
  return {...structuredClone(fixtures[0]),combo:recipe,skills,minds:[],mind_levels:{},training:{sword:0,step:0,guard:0}};
}
function make(recipe=recipes[0]){
  const api=gameContext();
  const compiled=compiledFor(recipe);
  const g=new api.BattleGame('fire',{swordPractice:true,practice:true,labCompiled:compiled});
  g.level={...g.level,version:1,shortcuts:[]};g.floorY=480;g.worldWidth=960;
  g.platforms=[{id:'floor',x:0,y:480,w:960,h:100,collision:'floor'}];
  g.player.x=350;g.player.y=410;g.player.qi=100;g.stats.qiRegen=0;g.stats.qiMax=100;
  g.enemies=[g.enemy('melee','target',430,10000,'melee')];g.enemies[0].attackCd=100;g.altars=[];g.hazards=[];
  return g;
}
function step(g,seconds,fps=60){for(let i=0;i<Math.ceil(seconds*fps);i++)g.update(Math.min(1/fps,seconds-i/fps));}
function press(g,a){g.performAction(a);step(g,.02);}
const plain=value=>JSON.parse(JSON.stringify(value));
function baselinePractice(explicit=false){
  const api=gameContext([],null,1),compiled=compiledFor(),before=structuredClone(compiled);
  const g=api.createSwordPractice(compiled,null,'pounce',explicit?{woodFirePrototype:false}:undefined);
  assert.deepEqual(compiled,before,'creating practice must not mutate the selected build');
  g.level={...g.level,version:1,shortcuts:[]};g.floorY=480;g.worldWidth=960;
  g.platforms=[{id:'floor',x:0,y:480,w:960,h:100,collision:'floor'}];
  g.player.x=350;g.player.y=410;g.player.qi=100;g.stats.qiRegen=0;g.stats.qiMax=100;
  g.enemies=[g.enemy('melee','target',430,10000,'melee')];g.enemies[0].attackCd=100;g.altars=[];g.hazards=[];
  const events=[];g.events.subscribe(e=>events.push(`${e.type}:${e.action_id}:${e.phase}:${e.element||'none'}`));
  return {g,events};
}
function result(g,events){return plain({enemy_hp:g.enemies[0].hp,player_qi:g.player.qi,cooldowns:g.player.skillCooldowns.map(v=>+v.toFixed(3)),burn:+g.enemies[0].burn.toFixed(3),events});}

test('070 experiment is opt-in, sword-practice-only and fixes Q/E to zhen/li',()=>{
  const api=gameContext(),compiled=compiledFor(),before=structuredClone(compiled);
  const off=api.createSwordPractice(compiled,null,'pounce');
  assert.equal(off.woodFirePrototype,false);assert.deepEqual(plain(off.lab.skills.map(s=>s.id)),['li','gen']);
  const on=api.createSwordPractice(compiled,null,'pounce',{woodFirePrototype:true});
  assert.equal(on.woodFirePrototype,true);assert.equal(on.lab.prototype_fixture,'wood-fire-prototype-v1');
  assert.deepEqual(plain(on.lab.skills.map(s=>s.id)),['zhen','li']);assert.deepEqual(compiled,before);
  assert.throws(()=>new api.BattleGame('fire',{practice:true,labCompiled:compiled,woodFirePrototype:true}),/只能在隔离演武/);
});

test('070 disabled experiment freezes Q, E and ordinary third slash at 5ccf86a',()=>{
  const first=baselinePractice(),explicit=baselinePractice(true);
  const skills=g=>plain({skills:g.lab.skills.map(s=>s.id),skill_damage:g.lab.skills.map(s=>s.damage),skill_cost:g.lab.skills.map(s=>s.cost),skill_cooldown:g.lab.skills.map(s=>s.cooldown),skill_range:g.lab.skills.map(s=>s.range)});
  assert.deepEqual(skills(first.g),disabledBaseline.build);assert.deepEqual(skills(explicit.g),disabledBaseline.build);
  press(first.g,'dao');step(first.g,.38);assert.deepEqual(result(first.g,first.events),disabledBaseline.q);
  press(explicit.g,'dao');step(explicit.g,.38);assert.deepEqual(result(explicit.g,explicit.events),disabledBaseline.q);
  const e=baselinePractice(true);press(e.g,'dao2');step(e.g,.38);assert.deepEqual(result(e.g,e.events),disabledBaseline.e);
  const slash=baselinePractice(true);for(let i=0;i<3;i++){press(slash.g,'slash');step(slash.g,.33);}
  assert.deepEqual(plain({enemy_hp:slash.g.enemies[0].hp,player_qi:slash.g.player.qi,combo:slash.g.player.combo,events:slash.events}),disabledBaseline.third_slash);
});

function woodFirePractice(target='pounce', enabled=true){
  const api=gameContext();
  const compiled=compiledFor({main:'zhen',sub:'li'});
  compiled.combo=null;
  const g=api.createSwordPractice(compiled,null,target,{woodFirePrototype:enabled});
  // Keep authentic casts, damage, and frame updates while fixing target positions.
  g.updateFireEnemy=()=>{};
  g.draw=()=>{};
  return g;
}

function castWoodQ(g){
  press(g,'dao');
  step(g,.15);
}

function castFireE(g){
  press(g,'dao2');
  step(g,.15);
}

test('070 zhen Q marks each surviving direct target for four simulation seconds',()=>{
  const g=woodFirePractice('surround');
  const [front,rear]=g.enemies;
  const second=g.enemy('boss','second',495,100,'boss');
  const lethal=g.enemy('melee','lethal',440,1,'melee');
  g.enemies.push(second,lethal);
  const hits=[];
  g.events.subscribe(e=>{if(e.type==='enemy_hit'&&e.action_id==='journey_zhen')hits.push(e);});

  castWoodQ(g);
  assert.deepEqual([...g.woodMarks.keys()],[front.id,second.id]);
  assert.equal(rear.hp,rear.maxHp);
  assert.equal(lethal.dead,true);
  assert.equal(hits.length,3);
  for(const target of [front,second]){
    const hit=hits.find(e=>e.target_id===target.id);
    assert.equal(hit.periodic,false);
    assert.equal(g.woodMarks.get(target.id),hit.time+4);
  }
});

test('070 repeat Q refreshes only struck targets and the mark expires at four seconds',()=>{
  const g=woodFirePractice('surround');
  const [first,second]=g.enemies;
  second.x=500;
  castWoodQ(g);
  const initialExpiry=g.woodMarks.get(first.id);
  assert.equal(g.woodMarks.get(second.id),initialExpiry);
  step(g,1.6);
  second.x=760;
  castWoodQ(g);
  const refreshed=g.woodMarks.get(first.id);
  assert.ok(refreshed>initialExpiry);
  assert.equal(g.woodMarks.size,2);
  assert.equal(g.woodMarks.get(second.id),initialExpiry);

  step(g,initialExpiry-g.elapsed);
  assert.equal(g.woodMarks.has(second.id),false);
  assert.equal(g.woodMarks.get(first.id),refreshed);
  step(g,refreshed-g.elapsed-.01);
  assert.equal(g.woodMarks.get(first.id),refreshed);
  step(g,.01);
  assert.equal(g.woodMarks.size,0);
});

test('070 no mark from a miss, interrupted Q, E, periodic damage or experiment-off Q',()=>{
  const miss=woodFirePractice();
  miss.enemies[0].x=790;
  castWoodQ(miss);
  assert.equal(miss.woodMarks.size,0);

  const interrupted=woodFirePractice();
  press(interrupted,'dao');
  assert.ok(interrupted.swordCast);
  interrupted.damagePlayer(1,interrupted.enemies[0].x);
  step(interrupted,.3);
  assert.equal(interrupted.woodMarks.size,0);
  assert.equal(interrupted.enemies[0].hp,interrupted.enemies[0].maxHp);

  const fire=woodFirePractice();
  const [target]=fire.enemies;
  press(fire,'dao2');
  step(fire,.2);
  assert.ok(target.hp<target.maxHp&&target.labBurn>0);
  const afterDirect=target.hp;
  step(fire,1);
  assert.ok(target.hp<afterDirect);
  assert.equal(fire.woodMarks.size,0);

  const off=woodFirePractice('pounce',false);
  castWoodQ(off);
  assert.ok(off.enemies[0].hp<off.enemies[0].maxHp);
  assert.equal(off.woodMarks,null);
});

test('070 experimental frame driver freezes wood marks during pause and hit stop',()=>{
  const g=woodFirePractice();
  const [target]=g.enemies;
  g.performAction('dao');
  g.advanceBattleFrame(.05);
  g.advanceBattleFrame(.05);
  assert.ok(g.swordCast);
  let impactTime;
  g.events.subscribe(e=>{if(e.type==='enemy_hit'&&e.action_id==='journey_zhen')impactTime=e.time;});
  g.advanceBattleFrame(.035);
  assert.ok(impactTime>0);
  assert.equal(g.elapsed,impactTime,'hit stop starts within the same frame as impact');
  const expiresAt=g.woodMarks.get(target.id);
  const before=g.elapsed;
  const stop=g.hitStop;
  assert.ok(stop>.01,'real Q hit starts hit stop');

  g.setPause(true);
  for(let i=0;i<100;i++)g.advanceBattleFrame(.05);
  assert.equal(g.elapsed,before);
  assert.equal(g.hitStop,stop);
  assert.equal(g.woodMarks.get(target.id),expiresAt);

  g.setPause(false);
  g.advanceBattleFrame(.01);
  assert.equal(g.elapsed,before);
  assert.equal(g.woodMarks.get(target.id),expiresAt);
  g.advanceBattleFrame(stop);
  assert.ok(Math.abs(g.elapsed-before-.01)<1e-9);
  assert.equal(g.woodMarks.get(target.id),expiresAt);
});

test('070 enemy and player death, practice reset and close clear wood marks',()=>{
  const g=woodFirePractice('surround');
  const [first,second]=g.enemies;
  second.x=500;
  castWoodQ(g);
  assert.equal(g.woodMarks.size,2);
  first.labBurn=1;
  first.labBurnTick=0;
  first.hp=1;
  step(g,.01);
  assert.equal(first.dead,true);
  assert.equal(g.woodMarks.has(first.id),false);
  assert.equal(g.woodMarks.has(second.id),true);
  g.player.hp=1;
  g.damagePlayer(100,second.x);
  assert.equal(g.finished,true);
  assert.equal(g.woodMarks.size,0);

  for(const outcome of ['practice_reset','practice_closed']){
    const current=woodFirePractice();
    castWoodQ(current);
    assert.equal(current.woodMarks.size,1);
    current.disposed=true;
    current.endBattleEvents(outcome);
    assert.equal(current.events.closed,true);
    assert.equal(current.woodMarks.size,0);
    assert.equal(woodFirePractice().woodMarks.size,0);
  }
});

test('070 Li E consumes only its surviving marked direct targets',()=>{
  const g=woodFirePractice('surround');
  const [marked,unmarked]=g.enemies;
  const lethal=g.enemy('melee','lethal',440,100,'melee');
  g.enemies.push(lethal);
  castWoodQ(g);
  step(g,.22);
  marked.x=790;
  unmarked.x=500;
  lethal.hp=1;
  const hits=[];
  g.events.subscribe(e=>{if(e.type==='enemy_hit'&&e.action_id==='journey_li')hits.push(e);});

  castFireE(g);
  assert.deepEqual(hits.map(hit=>hit.target_id),[lethal.id,unmarked.id]);
  assert.ok(unmarked.labBurn>0);
  assert.equal(lethal.dead,true);
  assert.deepEqual([...g.woodMarks.keys()],[marked.id]);
  assert.equal(g.burningBranches.size,0);

  step(g,1.5);
  marked.x=470;
  castFireE(g);
  const hit=hits.find(event=>event.target_id===marked.id);
  assert.ok(hit&&!hit.periodic);
  assert.equal(g.burningBranches.size,1);
  assert.equal(g.burningBranches.get(marked.id),hit.time+2);
  assert.equal(g.woodMarks.size,0);
});

test('070 Q leaves no second mark on burning targets and repeated E cannot extend the branch',()=>{
  const g=woodFirePractice();
  const [target]=g.enemies;
  castWoodQ(g);
  step(g,.22);
  castFireE(g);
  const expiresAt=g.burningBranches.get(target.id);
  assert.ok(expiresAt>g.elapsed);

  step(g,1.15);
  castWoodQ(g);
  assert.equal(g.woodMarks.has(target.id),false);
  assert.equal(g.burningBranches.get(target.id),expiresAt);
  step(g,.21);
  const hpBefore=target.hp;
  castFireE(g);
  assert.ok(target.hp<hpBefore);
  assert.ok(g.elapsed<expiresAt);
  assert.equal(g.woodMarks.has(target.id),false);
  assert.equal(g.burningBranches.get(target.id),expiresAt);

  step(g,expiresAt-g.elapsed-.001);
  assert.equal(g.burningBranches.get(target.id),expiresAt);
  g.update(expiresAt-g.elapsed);
  assert.equal(g.burningBranches.size,0);
  assert.ok(target.labBurn>0);
});

test('070 interrupted E preserves the wood mark without direct damage or a burning branch',()=>{
  const g=woodFirePractice();
  const [target]=g.enemies;
  castWoodQ(g);
  step(g,.22);
  const expiry=g.woodMarks.get(target.id), hp=target.hp;
  press(g,'dao2');
  assert.equal(g.swordCast.slot,1);
  g.damagePlayer(1,target.x);
  step(g,.3);
  assert.equal(g.swordCast,null);
  assert.equal(g.woodMarks.get(target.id),expiry);
  assert.equal(g.burningBranches.size,0);
  assert.equal(target.hp,hp);
  assert.equal(target.labBurn,undefined);
});

test('070 Li E checks mark expiry at impact across the exact simulation boundary',()=>{
  function releaseE(g){
    g.performAction('dao2');
    g.update(1/120);
    assert.equal(g.swordCast.slot,1);
    while(g.swordCast.remaining>1/120)g.update(1/120);
    g.update(g.swordCast.remaining);
    assert.equal(g.swordCast,null);
  }
  const timing=woodFirePractice();
  releaseE(timing);
  const windup=timing.elapsed;
  for(const offset of [-.001,0,.001]){
    const g=woodFirePractice();
    const [target]=g.enemies;
    castWoodQ(g);
    const expiry=g.woodMarks.get(target.id);
    step(g,expiry-windup+offset-g.elapsed);
    assert.equal(g.woodMarks.has(target.id),true,'mark exists when E starts');
    const hits=[];
    g.events.subscribe(e=>{if(e.type==='enemy_hit'&&e.action_id==='journey_li')hits.push(e);});
    releaseE(g);
    assert.equal(hits.length,1);
    assert.ok(Math.abs(hits[0].time-expiry-offset)<1e-9);
    assert.equal(g.woodMarks.has(target.id),false);
    assert.equal(g.burningBranches.get(target.id),offset<0?hits[0].time+2:undefined);
  }
});

test('070 burning branch preserves Li E damage and all burn ticks with the same build',t=>{
  function replay(enabled){
    const g=woodFirePractice('pounce',enabled);
    const [target]=g.enemies;
    const events=[];
    g.events.subscribe(e=>{
      if(e.type==='enemy_hit')events.push({
        action:e.action_id, time:+e.time.toFixed(6), target:e.target_id, element:e.element,
        damage:e.amount, periodic:e.periodic,
      });
    });
    castWoodQ(g);
    step(g,.22);
    castFireE(g);
    const branch=g.burningBranches?.has(target.id)??false;
    const afterE={hp:target.hp,burn:target.labBurn,qi:g.player.qi,cooldown:g.player.skillCooldowns[1]};
    step(g,3.2);
    return {branch, trace:{events,afterE,finishedBurn:target.labBurn,hp:target.hp}};
  }
  const off=replay(false), on=replay(true);
  assert.equal(off.branch,false);
  assert.equal(on.branch,true);
  assert.deepEqual(on.trace,off.trace);
  assert.equal(on.trace.events.filter(e=>e.action==='journey_li'&&!e.periodic).length,1);
  assert.equal(on.trace.events.filter(e=>e.action==='lab_burn'&&e.periodic).length,3);
  assert.equal(on.trace.finishedBurn,0);
  t.diagnostic(JSON.stringify({experimentOff:off,experimentOn:on}));
});

test('070 burning branch uses the existing pause, hit stop and battle cleanup paths',()=>{
  function ignited(){
    const g=woodFirePractice();
    castWoodQ(g);
    step(g,.22);
    castFireE(g);
    assert.equal(g.burningBranches.size,1);
    return g;
  }
  const g=ignited();
  const [target]=g.enemies;
  const expiresAt=g.burningBranches.get(target.id), elapsed=g.elapsed;
  assert.ok(g.hitStop>.01);
  g.setPause(true);
  for(let i=0;i<60;i++)g.advanceBattleFrame(.05);
  assert.equal(g.elapsed,elapsed);
  g.setPause(false);
  g.advanceBattleFrame(.01);
  assert.equal(g.elapsed,elapsed);
  assert.equal(g.burningBranches.get(target.id),expiresAt);
  g.hitEnemy(target,target.hp+1,false,true,'lab_burn','fire');
  assert.equal(target.dead,true);
  assert.equal(g.burningBranches.size,0);

  const defeated=ignited();
  defeated.player.hp=1;
  defeated.damagePlayer(100,defeated.enemies[0].x);
  assert.equal(defeated.finished,true);
  assert.equal(defeated.burningBranches.size,0);
  for(const outcome of ['practice_reset','practice_closed']){
    const ended=ignited();
    ended.endBattleEvents(outcome);
    assert.equal(ended.burningBranches.size,0);
  }
});

for(const recipe of recipes)test(recipe.id+' executes conditional follow-up once',()=>{
  const g=make(recipe),e=g.enemies[0];
  press(g,'dao');step(g,.35);
  if(recipe.main==='gen')g.damagePlayer(3,e.x,e.id,'slash',{guardable:true});
  assert.ok(g.swordWindow,'real hit/shield opens window');
  const qi=g.player.qi;
  press(g,'dao2');step(g,.9);
  assert.equal(g.swordWindow,null);
  assert.equal(g.player.qi,qi-g.lab.skills[1].cost+(recipe.id==='kan-dui'?8:0));
  assert.ok(e.hp<10000||recipe.main==='gen');
  if(recipe.id==='li-gen'){
    const before=e.hp;g.player.invuln=0;g.damagePlayer(3,e.x,e.id,'slash',{guardable:true});
    assert.ok(e.hp<before);const after=e.hp;
    g.player.invuln=0;g.damagePlayer(3,e.x,e.id,'slash',{guardable:true});assert.equal(e.hp,after);
  }
});
test('miss, backward movement, cooldown and pause do not fabricate combo',()=>{
  const g=make();g.enemies[0].x=800;press(g,'dao');step(g,.4);assert.equal(g.swordWindow,null);
  const qi=g.player.qi;press(g,'dao');assert.equal(g.player.qi,qi);
  g.setPause(true);assert.equal(g.swordWindow,null);assert.equal(g.swordCast,null);
});
test('shield environment damage never opens follow-up',()=>{
  const g=make(recipes[1]);press(g,'dao');step(g,.4);
  g.damagePlayer(3,0,'environment','hazard',{guardable:false});assert.equal(g.swordWindow,null);
});
test('lift and dive each hit a target at most once',()=>{
  const g=make(),e=g.enemies[0];e.x=395;
  g.keys.add('down');press(g,'slash');step(g,.4);
  assert.ok(e.hp<10000);assert.equal(g.player.combo,1);
  const after=e.hp;step(g,.2);assert.equal(e.hp,after);
  g.player.y=250;g.player.onGround=false;g.player.slashCooldown=0;
  press(g,'slash');step(g,.8);assert.equal(g.swordStrike,null);
  assert.ok(g.player.onGround);
});
test('tap/charged release deduct once; blur cancels held charge',()=>{
  const g=make();press(g,'qi');step(g,.5);
  assert.ok(g.swordCharge);const before=g.player.qi;
  g.keyUp({code:'KeyL'});step(g,.02);
  assert.equal(g.player.qi,before-28);assert.equal(g.projectiles.filter(p=>p.owner==='player').length,1);
  step(g,.7);press(g,'qi');g.clearInput();g.keyUp({code:'KeyL'});step(g,.03);assert.equal(g.player.qi,before-28);
});
test('window duration uses simulation time at 30, 60 and 120 fps',()=>{
  for(const fps of [30,60,120]){
    const g=make();press(g,'dao');step(g,.3,fps);assert.ok(g.swordWindow);
    step(g,1.1,fps);assert.equal(g.swordWindow,null);
  }
});
test('new E at hit time buffers through recovery, early E stays ordinary',()=>{
  const g=make();press(g,'dao');step(g,.12);
  assert.ok(g.swordWindow);press(g,'dao2');step(g,.4);
  assert.equal(g.swordShield.kind,'lamp');
  const early=make();press(early,'dao');press(early,'dao2');step(early,.6);
  assert.notEqual(early.swordShield?.kind,'lamp');
});
test('cancelled dive never becomes a second normal slash after resume',()=>{
  const g=make();g.player.y=230;g.player.onGround=false;g.keys.add('down');press(g,'slash');
  assert.equal(g.swordStrike.kind,'dive');g.setPause(true);
  assert.equal(g.player.slash,0);assert.equal(g.swordStrike,null);
});
test('wall blocks crossing and cliff-safe retreat preserves support',()=>{
  const g=make(recipes[4]);g.platforms.push({x:405,y:300,w:40,h:180,collision:'solid'});
  press(g,'dao');step(g,.4);assert.ok(g.player.x+g.player.w<=405);assert.equal(g.swordWindow,null);
  const retreat=make(recipes[3]);retreat.player.x=20;retreat.enemies[0].x=85;
  press(retreat,'dao');step(retreat,.36);press(retreat,'dao2');step(retreat,.4);
  assert.ok(retreat.player.x>=0);assert.ok(retreat.player.onGround);
});
test('resource failure and paused direct cast cannot spend or arm',()=>{
  const g=make();g.player.qi=0;press(g,'dao');step(g,.3);
  assert.equal(g.swordCast,null);assert.equal(g.swordWindow,null);
  g.player.qi=100;g.setPause(true);g.journeySkill(0);
  assert.equal(g.player.qi,100);assert.equal(g.swordCast,null);
});
test('nonpositive first-frame delta cannot create a phantom attack',()=>{
  const g=make();g.update(-.005);g.update(0);
  assert.equal(g.player.slash,0);assert.equal(g.player.qiCast,0);assert.equal(g.player.combo,0);
  step(g,.02);assert.equal(g.player.slash,0);
});
test('cancelled pointer releases held charge without firing',()=>{
  const g=make();g.keys.add('qi');press(g,'qi');step(g,.5);
  g.touchPointers.set(1,{action:'qi',button:{hasPointerCapture:()=>false}});
  g.endTouchPointer(1,true);step(g,.03);
  assert.equal(g.swordCharge,null);assert.equal(g.projectiles.length,0);assert.equal(g.player.qi,100);
});
test('tide settles once and boss slow retains resistance',()=>{
  const g=make(recipes[5]);const e=g.enemies[0];e.kind='boss';
  press(g,'dao');step(g,.35);const before=e.hp;press(g,'dao2');step(g,.65);
  assert.ok(e.hp<before);assert.ok(e.slow<=.8&&e.slow>0);
  const after=e.hp;step(g,.15);assert.equal(e.hp,after);
});
test('lift survives version-two terrain resolution and boss stays grounded',()=>{
  const g=make(),e=g.enemies[0];e.x=395;e.leash={min:380,max:600};e.homeY=480;e.homeX=430;
  g.level={...g.level,version:2,sections:[],required_ids:[],exit:{x:950,y:480}};
  g.keys.add('down');press(g,'slash');step(g,.12);
  assert.ok(e.swordLift);assert.ok(e.y<480-e.h);
  step(g,.75);assert.equal(e.y,480-e.h);assert.equal(e.swordLift,undefined);
  const boss=make();boss.enemies[0].kind='boss';boss.enemies[0].x=395;boss.keys.add('down');press(boss,'slash');step(boss,.2);
  assert.equal(boss.enemies[0].swordLift,undefined);
});

function prepareThird(g) {
  g.player.combo = 2;
  g.player.lastSlashAt = g.elapsed;
}

test('070 complete Q/E/J chain pays one finisher, with original burn and Qi', t => {
  function run(enabled, kind, hp = 10000, slots = 2) {
    const g = woodFirePractice('pounce', enabled);
    g.stats = {...g.stats, crit:0, qiRegen:0};
    if (slots === 0) g.lab.skills[0] = null;
    if (slots < 2) g.lab.skills[1] = null;
    const startingQi = g.player.qi;
    const special = kind === 'elite' ? 'guard' : kind;
    const target = g.enemy(kind === 'boss' ? 'boss' : 'melee', kind, 435, hp, special);
    g.enemies = [target];
    const events = [];
    let defeatedAt = null;
    g.events.subscribe(event => {
      events.push(event);
      if (event.type === 'enemy_hit' && target.hp <= 0 && defeatedAt === null) defeatedAt = event.time;
    });
    castWoodQ(g);
    step(g, .22);
    castFireE(g);
    step(g, .23);
    for (let hit = 0; hit < 3; hit += 1) {
      press(g, 'slash');
      step(g, .32);
    }
    step(g, 3);
    return {
      marks: events.filter(e => e.type === 'wood_fire_mark').length,
      ignitions: events.filter(e => e.type === 'wood_fire_ignite').length,
      hits: events.filter(e => e.type === 'enemy_hit'),
      netQi: g.player.qi - startingQi, hp: target.hp, defeatedAt, branches: g.burningBranches?.size ?? 0,
    };
  }
  for (const [kind, bonus] of [['melee', 6], ['elite', 6*.82], ['boss', 3]]) {
    const off = run(false, kind), on = run(true, kind);
    const finish = on.hits.filter(e => e.outcome === 'wood_fire_finish');
    assert.equal(finish.length, 1, kind);
    assert.equal(finish[0].combo, 3);
    assert.equal(on.marks, 1);
    assert.equal(on.ignitions, 1);
    assert.equal(on.branches, 0);
    assert.equal(on.hits.length, off.hits.length);
    assert.equal(on.netQi, off.netQi);
    assert.ok(Math.abs(off.hp-on.hp-bonus)<1e-8);
    assert.deepEqual(on.hits.filter(e=>e.periodic).map(e=>e.amount),off.hits.filter(e=>e.periodic).map(e=>e.amount));
    const third = off.hits.findIndex(e => e.action_id==='slash' && e.combo===3);
    const damageAtThird = off.hits.slice(0, third+1).reduce((total, e)=>total+e.amount, 0);
    const threshold = damageAtThird + bonus / 2;
    const limitedOff = run(false, kind, threshold), limitedOn = run(true, kind, threshold);
    assert.equal(limitedOn.defeatedAt, finish[0].time);
    assert.ok(limitedOff.defeatedAt === null || limitedOff.defeatedAt > limitedOn.defeatedAt);
    const controls = [run(false,kind,10000,0),run(false,kind,10000,1),off,on];
    assert.ok(controls[0].hp>controls[1].hp && controls[1].hp>off.hp && off.hp>on.hp);
    t.diagnostic(JSON.stringify({kind, damage:controls.map(c=>+(10000-c.hp).toFixed(2)),
      netQi:controls.map(c=>c.netQi), hitCount:on.hits.length, extra:+(off.hp-on.hp).toFixed(2),
      threshold:+threshold.toFixed(2), limitedOff:limitedOff.defeatedAt, limitedOn:limitedOn.defeatedAt}));
  }
});

test('070 third slash picks nearest, breaks tied centers by ID, and ignores later contacts', () => {
  function check(tied) {
    const g = woodFirePractice();
    g.stats = {...g.stats, crit:0};
    const high = g.enemy('melee', 'high', 455, 1000, 'melee');
    const low = g.enemy('melee', 'low', tied ? 455 : 470, 1000, 'melee');
    high.id = 'enemy-z'; low.id = 'enemy-a';
    const later = g.enemy('melee', 'late', 800, 1000, 'melee');
    g.enemies = [high, low, later];
    const events = [];
    g.events.subscribe(e => { if (e.type==='enemy_hit' && e.action_id==='slash') events.push(e); });
    for (const e of g.enemies) g.burningBranches.set(e.id, 2);
    prepareThird(g);
    press(g, 'slash');
    step(g, .11);
    later.x = 442;
    step(g, .10);
    const selected = tied ? low : high;
    assert.deepEqual(events.map(e=>e.target_id), [high.id, low.id, later.id]);
    assert.deepEqual(events.filter(e=>e.outcome==='wood_fire_finish').map(e=>e.target_id), [selected.id]);
    assert.equal(g.burningBranches.size, 2);
  }
  check(false);
  check(true);
});

test('070 a lethal critical finisher adds its fixed amount after crit and before guard reduction', () => {
  const g = woodFirePractice();
  g.stats = {...g.stats, crit:1};
  const target = g.enemy('melee','guard',440,1,'guard');
  g.enemies = [target];
  g.burningBranches.set(target.id, 2);
  const events = [];
  g.events.subscribe(e=>{if(e.type==='enemy_hit')events.push(e);});
  prepareThird(g);
  press(g,'slash');
  step(g,.16);
  assert.equal(events.length,1);
  assert.equal(events[0].outcome,'wood_fire_finish');
  assert.equal(events[0].critical,true);
  assert.ok(Math.abs(events[0].amount - (g.stats.attack*1.34*1.75+6)*.82)<1e-8);
  assert.equal(target.dead,true);
  assert.equal(g.burningBranches.size,0);
});

test('070 third slash expiry, misses, counters and derived slashes cannot cash out', () => {
  for (const type of ['expired','miss','counter','lift']) {
    const g = woodFirePractice();
    const [target] = g.enemies;
    target.x = type==='miss' ? 800 : 433;
    g.burningBranches.set(target.id, type==='expired' ? .04 : 2);
    const hits = [];
    g.events.subscribe(e=>{if(e.type==='enemy_hit')hits.push(e);});
    prepareThird(g);
    if (type==='counter') g.player.counterWindow=.5;
    if (type==='lift') g.keys.add('down');
    press(g,'slash');
    step(g,.32);
    assert.equal(hits.some(e=>e.outcome==='wood_fire_finish'),false,type);
    assert.equal(g.burningBranches.has(target.id),type!=='expired',type);
  }
});
