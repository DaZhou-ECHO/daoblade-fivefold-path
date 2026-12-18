const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const dir=path.resolve(__dirname,'../static/js');
require(path.join(dir,'afang-challenge.js'));
global.CONTROLLER=require(path.join(dir,'combat-controller.js'));
global.keyLabel=x=>x;global.controls={block:'K',interact:'F'};
function setup(){
 const g={afang:{index:3,room:{x:2100,end:3100},state:'wood'},player:{hp:60,x:2490,y:404,w:38,h:70,animTime:0},stats:{hpMax:100},projectiles:[{}],enemies:[]};
 const r=new AfangChallenge.Run(g);
 r.sound=()=>{};r.boss={role:'king',name:'幕影君王',x:2562,w:76,h:94,hp:736,maxHp:1840};
 g.enemies=[r.boss,{role:'maid'}];r.bribed=true;return r;
}
for(const fps of [15,30,60,120])test('six seconds of protected theatre at '+fps,()=>{
 const r=setup();
 r.shots=[{}];r.zones=[{}];r.step(1/fps);assert.equal(r.scene,'burn');
 assert.equal(r.g.projectiles.length+r.shots.length+r.zones.length,0);
 assert.ok(r.g.enemies[1].dead);
 for(let j=0;j<6*fps;j++){
   assert.equal(r.hit(r.boss,999),0);
   r.step(1/fps);
   if(j===3*fps)assert.equal(r.s.state,'wood');
   if(j===4*fps){assert.equal(r.s.state,'burnt');assert.equal(r.boss.name,'焚宫人蛇')}
 }
 if(r.scene)r.step(1/fps);
 assert.equal(r.g.player.hp,92);assert.equal(r.boss.role,'snake');
 assert.equal(r.hit(r.boss,500),0);
 for(let j=0;j<fps*.6;j++)r.step(1/fps);
 assert.equal(r.hit(r.boss,999),736-1840*.16);
 assert.deepEqual(r.history,['burn']);
});
test('lesson skip and scene guard',()=>{
 const r=setup();const knot={role:'knot'};r.g.enemies.push(knot);r.cut('lesson',12,'');r.g.pause=true;
 assert.equal(r.interact(),false);r.g.pause=false;
 assert.ok(r.interact());r.step(.016);assert.equal(r.scene,'intro');assert.ok(!knot.dead);
 assert.equal(r.interact(),false);assert.equal(r.g.player.hp,60);
});
test('real guard controller, late and correct guard in practice do not alter score',()=>{
 const r=setup(),p=r.g.player;r.cut('lesson',12,'');
 for(let i=0;i<720;i++){
   if(i===537)p.guardAction={kind:'ready',started:p.animTime,facing:1};
   p.animTime+=1/60;r.step(1/60);
 }
 assert.equal(r.audit.attempts,2);assert.ok(r.audit.learned);
 assert.equal(r.parries,0);assert.equal(p.hp,60);assert.equal(r.boss.hp,736);
});
test('107 score and caption sources match',()=>{
 const context={document:{addEventListener(){}}};
 vm.runInNewContext(fs.readFileSync(path.join(dir,'afang-score.js'),'utf8'),context);
 const keys=Object.keys(context.AfangScore.lines);assert.equal(keys.length,17);
 for(const key of keys)assert.ok(fs.statSync(path.join(dir,'../audio/afang107',key+'.mp3')).size>1000);
});
