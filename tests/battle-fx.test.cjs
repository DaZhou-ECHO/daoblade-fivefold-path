const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {Atlases,Player,valid}=require('../static/js/battle-fx.js');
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

test('060 slash effect covers its active phase from first to last frame',()=>{
 const p=new Player(),seen=[];p.sprite=(ctx,key,progress)=>seen.push(progress);
 for(const progress of [.180001,.48,.779999])p.drawAction({}, {action_id:'slash',phase:'active',progress,anchor:{foot:[20,80]},facing:1},'metal');
 assert.ok(seen[0]<.001);assert.ok(Math.abs(seen[1]-.5)<1e-6);assert.ok(seen[2]>.999);
 p.drawAction({}, {action_id:'slash',phase:'windup',progress:.1},'metal');assert.equal(seen.length,3);
});

test('060 neutral basic slash uses a valid neutral atlas instead of a missing null key',()=>{
 const p=new Player(),keys=[];p.sprite=(ctx,key)=>keys.push(key);
 p.drawAction({}, {action_id:'slash',phase:'active',progress:.5,anchor:{foot:[20,80]},facing:1},null);
 assert.equal(keys[0],'sword-slash-metal');
});

test('battles reuse one atlas load while keeping independent playback and draw fallback', async () => {
  const atlases = new Atlases();
  const first = new Player(atlases), second = new Player(atlases);
  const spec = m.effects['hit-spark-water'];
  let manifests = 0, images = 0;
  const fetcher = async () => {
    manifests++;
    return {ok: true, json: async () => ({version: 1, effects: {'hit-spark-water': spec}})};
  };
  class ImageFixture {
    set src(_) {
      images++;
      [this.naturalWidth, this.naturalHeight] = spec.size;
      queueMicrotask(() => this.onload());
    }
  }
  assert.deepEqual(await Promise.all([first.load(fetcher, ImageFixture), second.load(fetcher, ImageFixture)]), [true, true]);
  assert.equal(manifests, 1);
  assert.equal(images, 1);
  assert.equal(first.images['hit-spark-water'], second.images['hit-spark-water']);
  first.push({battle_id:'a', sequence:1, type:'enemy_hit', position:[0,0], element:'water'});
  assert.equal(first.items.length, 1);
  assert.equal(second.items.length, 0);
  assert.equal(second.seen.size, 0);
  const ctx = {save(){}, restore(){}, translate(){}, scale(){}, drawImage(){throw Error('bad draw');}};
  assert.equal(first.sprite(ctx, 'hit-spark-water', 0, 0, 0), false);
  assert.ok(second.images['hit-spark-water']);
});
