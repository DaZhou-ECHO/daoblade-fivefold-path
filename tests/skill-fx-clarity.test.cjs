"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const basics = require("../static/js/gold-fire-basics.js");
const {Player} = require("../static/js/battle-fx.js");
globalThis.DaoBladeController = require("../static/js/combat-controller.js");
globalThis.DaoBladeTrails = require("../static/js/blade-trails.js");
globalThis.DaoBladeActions = {
  createActionState(player, view) {
    return {facing: view.castFacing, anchor: {foot: [player.x + player.w/2, player.y + player.h]}};
  },
};

function tracer() {
  const calls = [], stack = [];
  const ctx = {globalAlpha:1, fillStyle:"", strokeStyle:"", lineWidth:1};
  for (const key of ["translate","scale","rotate","fillRect","beginPath","moveTo","lineTo","closePath","fill","rect","clip","stroke"]) {
    ctx[key] = (...args) => calls.push([key, ...args, ctx.fillStyle, ctx.globalAlpha]);
  }
  ctx.save = () => stack.push([ctx.globalAlpha, ctx.fillStyle, ctx.strokeStyle, ctx.lineWidth]);
  ctx.restore = () => { [ctx.globalAlpha, ctx.fillStyle, ctx.strokeStyle, ctx.lineWidth] = stack.pop(); };
  return {ctx,calls};
}

function fixture(mechanic, phase, facing = 1, revision = "forge_crossing_slam_v1") {
  const sprites = [];
  const game = {
    lab:{gold_fire_basic_profile:"gold_fire_basics_v2", gold_fire_basic_revision:revision},
    elapsed: .05,
    platforms: [],
    player:{x:181,y:410,w:38,h:70,vy:-220,face:1,onGround:false,
      basicAction:{phase,face:facing,start:0, motionElapsed:.05,
        skill:{mechanic,jump_speed:440,advance_time:.10,recovery:.26}}},
    characterArt: {gripForState:()=>({offset:[20,-50],angle:Math.PI/2})},
    fx:{sprite:(_ctx,...args)=>{sprites.push(args);return true;}},
  };
  return {game,sprites};
}

test("102 draw uses one tapered blade-tip wedge and keeps legacy and missing-grip paths",()=>{
  const {game}=fixture("leap_slam","rise",-1);
  let result=tracer();
  basics.draw(game,result.ctx,true);
  assert.ok(result.calls.some(([name,x,y])=>name==="translate"&&x===180&&y===430));
  assert.ok(result.calls.some(([name,x])=>name==="scale"&&x===-1));
  assert.deepEqual(result.calls.filter(([name])=>name==="moveTo"||name==="lineTo").map(row=>row.slice(0,3)),
    [["moveTo",49,-2],["lineTo",61,0],["lineTo",49,2]]);
  game.player.basicAction.phase="dive";
  const drawAt = t => {
    const frame=tracer();
    game.elapsed=t;
    basics.draw(game,frame.ctx,true);
    return frame.calls.find(([name,color])=>name==="fill"&&color==="#f5c66e");
  };
  assert.equal(drawAt(0)[2],.40);
  assert.ok(Math.abs(drawAt(.10)[2]-.15)<1e-12);
  game.characterArt=null;
  assert.equal(drawAt(.05),undefined);
  game.lab.gold_fire_basic_revision="blade_trails_v1";
  result=tracer();
  basics.draw(game,result.ctx,true);
  assert.deepEqual(result.calls.filter(([name])=>name==="fillRect").map(row=>row[5]),["#b4ccd9","#fcffff"]);
});

test("102 thrust flash follows the mirrored tip and clips from the actor side of a wall",()=>{
  for (const facing of [1,-1]) {
    const {game,sprites}=fixture("thunder_cross","advance",facing);
    game.platforms=[{collision:"solid",x:facing===1 ? 240 : 152,y:396,w:8,h:65}];
    const {ctx,calls}=tracer();
    basics.draw(game,ctx,true);
    assert.equal(sprites.length,1);
    const [key,,x,y,face]=sprites[0];
    assert.equal(key,"qingfeng-point");
    assert.equal(face,facing);
    assert.ok(Math.abs(x-(200+facing*(20+52*2/3)))<1e-9);
    assert.equal(y,430);
    const clips=calls.filter(([name])=>name==="rect");
    assert.deepEqual(clips[0].slice(1,5),[facing===1?200:160,422,40,16]);
    assert.ok(Math.abs(clips[1][3]-(52/3+12))<1e-9);
    basics.draw(game,ctx,false);
    assert.equal(sprites.length,1);
  }
});

test("102 only R landing and E advance render compact contacts behind the actor",()=>{
  const fx=new Player(undefined,true);
  fx.status="ready";
  fx.images={"hit-spark-metal":{},"hit-spark-fire":{}};
  const sprites=[];
  fx.sprite=(_ctx,key,t,x,y)=>{sprites.push({key,x,y});return true;};
  const make=(sequence,skill_variant,phase,element="metal")=>({battle_id:"battle",sequence,
    type:"enemy_hit",position:[20*sequence,50],skill_variant,phase,element});
  const trace=tracer();
  fx.push(make(1,"leap_slam","slam"));
  fx.push(make(2,"thunder_cross","thunder_advance"));
  fx.push(make(3,"leap_slam","fire","fire"));
  fx.push(make(4,"thunder_cross","thunder_fire","fire"));
  fx.push(make(5,"leap_slam","slam"));
  fx.drawSkillContacts(trace.ctx);
  assert.deepEqual(trace.calls.filter(([name,x,y,w])=>name==="fillRect"&&w===9).map(row=>[row[1],row[5]]),
    [[16,"#ffc577"],[36,"#fff0bf"],[96,"#ffc577"]]);
  assert.equal(trace.ctx.globalAlpha,1);
  fx.draw({...trace.ctx,arc(){}});
  assert.deepEqual(sprites,[{key:"hit-spark-fire",x:60,y:50},{key:"hit-spark-fire",x:80,y:50}]);
  fx.update(.10);
  assert.ok(fx.items.every(item=>!item.skillContact));
  const legacy=new Player();
  legacy.status="ready";
  legacy.images=fx.images;
  legacy.push(make(1,"leap_slam","slam"));
  legacy.push(make(2,"thunder_cross","thunder_advance"));
  assert.ok(legacy.items.every(item=>item.key==="hit-spark-metal"&&!item.skillContact));
  const missing=new Player(undefined,true);
  missing.push(make(1,"leap_slam","slam"));
  missing.push(make(2,"thunder_cross","thunder_advance"));
  assert.equal(missing.items.length,2);
});