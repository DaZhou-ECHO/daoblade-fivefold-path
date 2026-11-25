const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {Renderer,validManifest}=require('../static/js/character-art.js');
const {createActionState}=require('../static/js/action-state.js');
const manifest=JSON.parse(fs.readFileSync('static/sprites/player/manifest.json'));
test('combat clips have independent body poses and validated grip points',()=>{
 assert.ok(validManifest(manifest));for(const key of ['slash1','slash2','slash3']){
 const c=manifest.clips[key];assert.ok(c.frameCount>=4);assert.equal(new Set(c.frames.map(f=>JSON.stringify(f.hand))).size,4);}
 const bad=structuredClone(manifest);bad.clips.slash1.src='/static/../secret.png';assert.equal(validManifest(bad),false);
});
test('actual action phase chooses attack frame; missing clip and sword poses retain fallback',()=>{
 const r=new Renderer();r.status='ready';r.manifest=manifest;r.images['clip:slash1']={};
 const p={hp:100,x:0,y:0,w:38,h:70,face:1,onGround:true,slash:.14,slashDuration:.28,combo:1};
 const s=createActionState(p),before=JSON.stringify(p),f=r.frameFromState(s);assert.equal(f.imageKey,'clip:slash1');assert.equal(f.rig,false);assert.equal(JSON.stringify(p),before);
 delete r.images['clip:slash1'];assert.equal(r.frameFromState(s).rig,true);
 r.images['clip:slash1']={};assert.equal(r.frameFromState(createActionState({...p,swordPose:'lift'})).rig,true);
});

test('058 both windup frames are reachable before active and recovery in all three cuts',()=>{
 const r=new Renderer();r.status='ready';r.manifest=manifest;
 for(const combo of [1,2,3]){
  r.images['clip:slash'+combo]={};const actual=[];
  for(const [progress,phase] of [[0,'windup'],[.12,'windup'],[.4,'active'],[.9,'recovery']]){
   const state={...createActionState({hp:10,onGround:true,slash:.2,slashDuration:.28,combo}),progress,phase};
   actual.push(r.frameFromState(state).index);
  }
  assert.deepEqual(actual,[0,1,2,3]);
 }
});

test('058 preview stepping maps to actual clip frames rather than guessing fps',()=>{
 const {clipIndex,previewTime}=require('../static/js/character-art.js');
 for(const action of ['slash1','slash2','slash3','qi','hurt','death','block','parry']){
  const c=manifest.clips[action];
  for(let index=0;index<c.frameCount;index++){
   const t=previewTime(action,index,c),slash=action.startsWith('slash'),block=['block','parry'].includes(action);
   const state={action_id:slash?'slash':block?'block':action,progress:t,animation_time:t,phase:t<=.18?'windup':t<.78?'active':'recovery'};
   assert.equal(clipIndex(state,c),index,action+' frame '+index);
  }
 }
});

test('058 fallen sword rests horizontally instead of pointing upward through the body',()=>{
 const last=manifest.clips.death.frames.at(-1);
 assert.ok(Math.abs(Math.cos(last.weaponAngle))<.05);
});
