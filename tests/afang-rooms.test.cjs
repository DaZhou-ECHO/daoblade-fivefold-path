"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const {Experience,validateArt}=require("../static/js/afang-experience.js");
const data=require("../static/data/afang-experience.json");
const art=require("../static/sprites/afang-v1/art.json");

function fixture(preview){
  const a=new Experience(data,null,preview);
  const p={w:38,h:70,x:531,y:404,onGround:true,qi:43,hp:88,vx:0,skillCooldowns:[1,3,4],swordMomentum:70};
  const g={player:p,width:960,elapsed:0,cameraX:0,keys:new Set(["right"]),forgedEdge:{remaining:3},
    projectiles:[1],basicGhosts:[1],quit(){this.exited=true;}};
  return {a,p,g};
}

test("A closed door keeps its wall, including when completion arrives before art",()=>{
  const {a,p,g}=fixture(true);
  a.gateReady.delete(600);
  a.pendingGates.add(600);
  p.x=478;a.interact(g);assert(!a.open);
  p.x=479;p.y=340;a.interact(g);assert(!a.open);
  p.y=404;g.slamWave={due:1};a.interact(g);assert(!a.open);
  g.slamWave.fired=.1;a.interact(g);
  assert(a.open);assert(!a.passage);
  assert.equal(a.platforms(g).at(-1).x,600);
  a.pendingGates.delete(600);a.gateReady.add(600);
  assert(a.passage);
  assert.equal(a.platforms(g).at(-1).x,1500);
});

test("A walk crossing closes behind the full box and leaves motion and resources intact",()=>{
  const {a,p,g}=fixture(false);
  a.interact(g);assert(!a.open);
  const stale=a.ticket;
  for(const r of data.sections.slice(0,3)){
    assert(!a.completeRoom(r.id,Symbol()));
    assert(a.completeRoom(r.id,a.ticket));
    assert(!a.completeRoom(r.id,a.ticket));
    p.x=r.end-1;p.vx=201;
    a.afterMovement(g,p.x-1);assert.equal(a.room,r);
    p.x=r.end+1;
    a.afterMovement(g,r.end-1);assert.notEqual(a.room,r);
    assert.deepEqual([p.x,p.vx,p.qi,p.hp,p.swordMomentum,g.forgedEdge.remaining],[r.end+1,201,43,88,70,3]);
    assert(g.keys.has("right"));
    assert(!a.completeRoom(a.room.id,stale));
    p.x=r.end-50;p.vx=-100;a.constrain(p);
    assert.equal(p.x,r.end);assert.equal(p.vx,0);
  }
  assert(a.inHall);
  assert.deepEqual(p.skillCooldowns,[1,3,4]);
  assert.deepEqual([g.projectiles,g.basicGhosts],[[],[]]);
});

test("The hall ticket is inert until the start event and only the live event can complete the hall",()=>{
  const {a,g,p}=fixture(false);
  a.index=3;a.ticket=Symbol("hall");
  p.x=2540;
  const t=a.beginEncounter(), other={x:2770,w:90};
  assert(t && !a.encounterLive);
  assert(!a.completeEncounter(t));
  assert(!a.startEncounter(Symbol(),p,other));
  assert(!a.startEncounter(t,p,{x:3090,w:90}));
  assert(!a.startEncounter(t,p,other,{camera:1600,w:960}));
  assert(a.startEncounter(t,p,other));
  assert(!a.startEncounter(t,p,other));
  g.cameraX=2004;
  for(let i=0;i<12;i++)a.updateCamera(g,1/60);
  assert(a.cameraBlend>.4 && a.cameraBlend<.5);
  for(let i=0;i<30;i++)a.updateCamera(g,1/60);
  p.x=2144;other.x=2966;
  for(const width of [960,1200,1688]){
    const camera=a.camera(2000,width,p);
    assert.equal(camera,Math.min(3200-width,2600-width/2));
    assert(p.x>=camera+14 && other.x+other.w<=camera+width-14);
  }
  p.x=3062;p.vx=500;a.constrain(p);
  assert.equal(p.x,3056-p.w);assert.equal(p.vx,0);
  assert(a.completeEncounter(t));assert(!a.completeEncounter(t));
  for(let i=0;i<30;i++)a.updateCamera(g,1/60);
  assert(!a.encounterLive && a.cameraBlend===0 && a.open);
  p.x=3040-19+10;a.interact(g);assert(g.exited);
  a.dispose();assert(!a.completeEncounter(t));
});

test("Hall states preserve ordering, anchors and bounds",()=>{
  const {wood,burnt}=validateArt(art);
  assert.deepEqual(wood.map(i=>i.id),burnt.map(i=>i.id));
  const changed=structuredClone(art);
  changed.burnt[3].x++;
  assert.throws(()=>validateArt(changed));
  assert.equal(wood.find(i=>i.id==="curtain").x,data.anchors.curtainLeft.x);
});
