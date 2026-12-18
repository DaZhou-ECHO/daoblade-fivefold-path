const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
require('../static/js/afang-challenge.js');
const {Run,formations,moves}=global.AfangChallenge;
function setup(){
 const g={player:{x:96,w:38,h:70,y:404,hp:100,qi:40},stats:{hpMax:100},enemies:[],afang:{index:0,room:{x:0,end:600},bounds:()=>({x:2144,end:3056})}};
 const r=new Run(g);r.sound=()=>{};return r;
}
test('Six ordered fights before hall',()=>{
 assert.deepEqual(formations.map(a=>a[0]),[180,400,780,1050,1660,1920]);
 assert.deepEqual(formations.map(a=>a.length-1),[1,2,2,2,2,1]);
});
test('Threshold overflow and serial cutovers',()=>{
 const r=setup(),b=r.boss={hp:100,maxHp:100,role:'king',x:2540};
 r.g.enemies=[b];r.index=r.s.index=3;r.s.state='wood';r.s.open=false;
 b.hp-=r.hit(b,999);assert.equal(b.hp,40);r.step(.01);assert.equal(r.scene,'gift');
 assert.equal(r.hit(b,10),0);
 for(let j=0;j<1140;j++)r.step(1/120);
 assert.deepEqual(r.history,['gift','burn']);assert.equal(r.s.state,'burnt');assert.equal(b.role,'snake');
 assert.equal(r.items.length,0);assert.ok(r.time<r.grace);assert.equal(r.hit(b,999),0);
 for(let j=0;j<66;j++)r.step(1/120);
 assert.ok(r.time>=r.grace);assert.equal(r.hit(b,999),24);
 r.exposed=r.time+1;assert.equal(r.hit(b,999),24);
});
test('No auto-loot, explicit cost, no repeated collection',()=>{
 const r=setup();r.items=[{x:117,until:5}];r.step(.1);assert.equal(r.g.player.hp,100);
 assert.equal(r.interact(),true);assert.equal(r.g.player.hp,92);assert.equal(r.interact(),false)
});
test('Three overlapping attack contacts share exactly one target',()=>{
 const r=setup(),b=r.boss={x:2470,y:331,w:148,face:1};
 const hits=r.contacts({swordContacts:(p,w,[e])=>[{enemy:e,distance:e.y}]},r.g.player);
 assert.equal(hits.length,1);assert.equal(hits[0].enemy,b)
});
test('H5 leaves a traversable safe interval, other moves signal wind-up',()=>{
 const r=setup();r.fire=true;const b=r.boss={hp:18,maxHp:100,x:2450,w:148,attackCd:0,cycle:0};
 r.ai(b,.01);assert.equal(b.move,'H5');assert.ok(b.boxes[1].x-b.boxes[0].x-b.boxes[0].w>=100);
 for(const [key,data] of Object.entries(moves))assert.ok(data[0]>0&&data[4]>0,key);
});
test('Afang frame metadata agrees with PNG headers',()=>{
 const dir=path.join(__dirname,'../static/sprites/afang-cast');
 for(const [key,a] of Object.entries(require(path.join(dir,'cast.json')))){
 const bytes=fs.readFileSync(path.join(dir,key+'.png'));assert.equal(bytes.readUInt32BE(16),a.w*a.n);assert.equal(bytes.readUInt32BE(20),a.h);
 }
});
test('Long range selection skips a repeated curtain and avoids a rush into the wall',()=>{
 const r=setup(),b=r.boss={hp:90,maxHp:100,x:2450,w:76,attackCd:0,cycle:0,leash:{min:2420,max:2704}};
 r.ai(b,.01);assert.equal(b.move,'S2');
 b.attackState='idle';r.ai(b,.01);assert.equal(b.move,'S3');
 r.fire=true;b.attackState='idle';b.cycle=1;r.g.player.x=2380;
 r.ai(b,.01);assert.equal(b.move,'H3');
});
for(const fps of [15,30,60,120])test('Ordered threshold events at '+fps+' Hz',()=>{
 const r=setup(),b=r.boss={hp:40,maxHp:100,x:2500,role:'king'};
 r.index=r.s.index=3;r.g.enemies=[b];r.s.state='wood';
 for(let i=0;i<fps*11;i++)r.step(1/fps);
 assert.deepEqual(r.history,['gift','burn']);assert.equal(r.hit(b,1000),24);
});
