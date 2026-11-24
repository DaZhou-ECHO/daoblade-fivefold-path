const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {Player,valid}=require('../static/js/battle-fx.js');
const m=JSON.parse(fs.readFileSync('static/sprites/effects/manifest.json'));
test('strict local atlas manifest, reject bounds and traversal',()=>{
 assert.ok(valid(m));let b=structuredClone(m);b.effects['parry-fire'].src='/static/../secret.png';assert.equal(valid(b),false);
 b=structuredClone(m);b.effects['parry-fire'].frames[0].w=99999;assert.equal(valid(b),false);
});
test('actual event element, bounded queue, duplicate/DOT filtering and read-only rendering',()=>{
 const p=new Player();p.status='ready';p.manifest=m;p.images['hit-spark-water']={};
 const e={battle_id:'a',sequence:1,type:'enemy_hit',position:[12,20],element:'water'};p.push(e);p.push(e);assert.equal(p.items.length,1);assert.equal(p.items[0].key,'hit-spark-water');
 for(let i=2;i<100;i++)p.push({...e,sequence:i});assert.equal(p.items.length,48);
 const before=JSON.stringify(p.items),ctx={save(){},restore(){},translate(){},scale(){},drawImage(){}};p.draw(ctx);p.draw(ctx);assert.equal(JSON.stringify(p.items),before);
 p.push({...e,sequence:101,periodic:true});assert.equal(p.items.length,48);p.update(.4);assert.equal(p.items.length,0);
});
test('failed loads cached once, draw failure preserves other effects',async()=>{
 const p=new Player();let calls=0;const fetcher=async()=>{calls++;throw Error('offline');};assert.equal(await p.load(fetcher,class {}),false);await p.load(fetcher,class {});assert.equal(calls,1);
 p.manifest=m;p.images['hit-spark-water']={};assert.equal(p.sprite({save(){},restore(){},translate(){},scale(){},drawImage(){throw Error('bad');}},'hit-spark-water',0,0,0),false);
 assert.equal(p.images['hit-spark-water'],undefined);
});
