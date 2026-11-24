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
