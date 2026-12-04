const test=require('node:test'),assert=require('node:assert/strict');
const P=require('../static/js/battle-presentation.js');
const event=(fields={})=>({battle_id:'a',sequence:1,type:'enemy_hit',target_id:'enemy-1',...fields});
test('visual random is local, repeatable and rendering is pure',()=>{
 const original=Math.random;Math.random=()=>{throw Error('gameplay RNG consumed');};
 try{const a=P.random('a'),b=P.random('a');for(let i=0;i<100;i++)assert.equal(a(),b());
 const p=P.create();p.push(event());const before=p.time;assert.deepEqual(p.shake(),p.shake());assert.equal(p.time,before);
 }finally{Math.random=original;}
});
test('bounded stop tiers, DOT filtering and event deduplication',()=>{
 assert.equal(P.profile(event()).stop,.026);assert.equal(P.profile(event({combo:3})).stop,.04);
 assert.equal(P.profile(event({critical:true})).stop,.05);assert.equal(P.profile(event({type:'player_parried'})).stop,.06);
 assert.equal(P.profile(event({periodic:true})).stop,0);
 const p=P.create();p.push(event());assert.equal(p.push(event()),null);p.update(.081);assert.equal(p.impact('enemy-1').flash,false);p.update(.1);assert.deepEqual(p.shake(),[0,0]);assert.equal(p.impact('enemy-1').offset,0);
});
test('feedback clock is independent at 30/60/120Hz; clear removes residuals',()=>{
 for(const hz of [30,60,120]){const p=P.create();p.push(event());for(let i=0;i<hz;i++)p.update(1/hz);assert.ok(Math.abs(p.time-1)<1e-12);assert.deepEqual(p.shake(),[0,0]);p.clear();assert.equal(p.impact('enemy-1').flash,false);}
});
