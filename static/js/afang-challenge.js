"use strict";
(function(root){
const base='/static/sprites/afang-cast/';
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x)),mid=e=>e.x+e.w/2;
const formations=[
 [180,['guard',316]],[400,['guard',465],['guard',548]],
 [780,['guard',882],['archer',1030,344]],[1050,['archer',815,410],['archer',1388,410]],
 [1660,['puppet',1830,426],['dance',1910]],[1920,['drum',2010]]];
const units={
 guard:['秦宫戍卫',115,43,74],archer:['复道弩侍',85,38,69],puppet:['牵丝影伶',90,40,74],
 dance:['广袖舞姬',120,44,78],drum:['司乐傀将',330,64,103],king:['幕影君王',1840,76,94],
 knot:['牵线枢',42,24,43],maid:['宫女影偶',30,34,69]
};
// wind-up, reach, height, damage, recovery
const moves={
 guard:[.61,98,62,10,.85],archer:[.83,500,14,9,1.1],puppet:[.92,90,116,10,1],
 dance:[.54,147,34,12,.78],drum:[.72,137,68,14,1.15],maid:[.75,460,17,7,1],
 S1:[.63,240,39,14,.85],S2:[.92,114,235,15,1.1],S3:[.55,0,0,0,.52],S4:[.6,0,0,0,.86],
 H1:[.67,310,38,16,.96],H2:[.79,322,67,17,1.2],H3:[.97,279,76,14,1.2],
 H4:[1.08,206,145,20,1.38],H5:[1.5,0,189,22,1.7]
};
const names={S1:'袖影横扫',S2:'垂帘牵制',S3:'影位移形',S4:'宫女袖影',H1:'蛇尾盘扫',H2:'蛇躯突进',H3:'火息焦土',H4:'盘身坠击',H5:'真龙僭越'};
const storeKey=()=>'afang106:'+JSON.stringify(root.DaoBladeSaves?.afangIdentity?.());
function record(){try{const v=JSON.parse(localStorage.getItem(storeKey()));return Number.isSafeInteger(v?.wins)&&v.wins>0&&Number.isFinite(v.best)&&v.best>0?v:{}}catch{return {}}}
// Remove neutral matte only within two texels of an exposed silhouette.
// Original atlases, alpha, attack frames and interior speculars stay intact.
function inkEdge(img){
 const cv=document.createElement('canvas');
 const w=cv.width=img.naturalWidth,h=cv.height=img.naturalHeight;
 const c=cv.getContext('2d');c.drawImage(img,0,0);
 const pixels=c.getImageData(0,0,w,h),p=pixels.data;
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
   const i=4*(x+y*w);
   if(!p[i+3]||Math.min(p[i],p[i+1],p[i+2])<139)continue;
   let outer=false;
   for(let dy=-2;dy<=2&&!outer;dy++)for(let dx=-2;dx<=2;dx++){
     if(x+dx<0||x+dx>=w||y+dy<0||y+dy>=h||!p[i+4*(dx+dy*w)+3]){outer=true;break}
   }
   if(outer){p[i]=130;p[i+1]=76;p[i+2]=53}
 }
 c.putImageData(pixels,0,0);return cv;
}
async function load(s){
 const response=await fetch(base+'cast.json');
 if(!response.ok)throw Error('cast');
 const art=await response.json();
 art.court={w:548,h:474,n:1};art.theatre={w:582,h:474,n:1};
 await Promise.all(Object.entries(art).map(async([k,v])=>{
   const img=new Image();img.src=base+k+'.png';await img.decode();
   if(img.naturalWidth!==v.w*v.n||img.naturalHeight!==v.h)throw Error(k);
   v.img=['snake','tail','coil','lift','rush','ring'].includes(k)?inkEdge(img):img;
 }));
 s.cast=art;
 await s.prepare('burnt');
}
let soundSequence=0;
class Run{
 constructor(g){
   this.g=g;this.s=g.afang;this.art=this.s.cast;this.index=this.s.index;
   this.wave=2*this.index;this.hits=0;this.parries=0;this.kills=0;this.gold=0;
   this.time=0;this.items=[];this.zones=[];this.shots=[];this.history=[];this.next=0;
   this.s.drawPuppets=c=>this.shadow(c);
   this.s.burningCurtain=c=>this.burningCurtain(c);
   this.lesson=Boolean(this.s.resume?.lesson);
   this.audit={incoming:0,blocks:0,perfect:0};
   this.score=globalThis.AfangScore?.create();
   this.s.burnProgress=()=>this.scene==='burn'?6-this.remaining:0;
   const cp=this.s.resume;
   if(cp){
     const p=g.player;p.x=this.s.room.spawnX;p.y=474-p.h;
     Object.assign(p,cp.resources);Object.assign(this,cp.stats);
     g.cameraX=clamp(p.x-420,0,2240);
   }
   this.checkpoint();
 }
 checkpoint(){
   const {hp,qi,swordMomentum}=this.g.player;
   this.cp={index:this.index,resources:{hp,qi,swordMomentum},stats:{kills:this.kills,hits:this.hits,parries:this.parries,time:this.time,gold:this.gold}};
 }
 say(text,d=2){this.line=text;this.until=this.time+d}
 spawn(id,x,floor=474){
   const [name,hp,w,h]=units[id],e=this.g.enemy(id==='king'?'boss':'mob',name,x,hp,'af-'+id);
   const room=this.s.room;
   Object.assign(e,{role:id,w,h,y:floor-h,homeY:floor,homeX:x,engaged:true,
     leash:{min:room.x,max:room.end-w},cycle:0,attackCd:.52+this.g.enemies.length*.31});
   this.g.enemies.push(e);return e;
 }
 // Disjoint regions share the same target and the Qingfeng strike's hit set.
 contacts(controller,p){
   const b=this.boss;
   if(!b||b.dead)return [];
   const boxes=[[-4,0,80,64],[-17,64,116,36],[-36,100,212,43]];
   const hits=boxes.flatMap(([offset,y,w,h])=>{
     const x=b.x+(b.face<0?offset:b.w-offset-w);
     return controller.swordContacts(p,this.g.platforms,[{...b,x,y:b.y+y,w,h}]);
   });
   const first=hits.sort((l,r)=>l.distance-r.distance)[0];
   return first?[{...first,enemy:b}]:[];
 }
 hit(e,damage){
   if(e===this.boss){
     if(this.scene||this.time<this.grace)return 0;
     if(this.exposed>this.time)damage*=1.4;
     this.recoil=this.time+.23;if(this.fire&&e.hp<e.maxHp*.28)this.speak('hurt');
     if(this.fire&&!this.ultimate)damage=Math.min(damage,Math.max(0,e.hp-e.maxHp*.16));
     if(!this.fire)damage=Math.min(damage,Math.max(0,e.hp-e.maxHp*.4));
   }
   if(e.role==='guard'&&e.attackState==='idle'&&Math.sign(mid(this.g.player)-mid(e))===e.face)damage*=.68;
   return damage;
 }
 death(e){
   if(e.role==='knot'){
     this.score?.cue('snap');this.speak('snap');this.exposed=this.time+2.4;this.say('牵丝已断 · 幕影破绽',2.4);
     if(this.boss){this.boss.attackState='idle';this.boss.attackCd=2.4}
   }else if(e.role!=='maid')this.kills++;
   if(e===this.boss)this.cut('end',2.1,'宫阙成灰，唯余一梦。');
 }
 cut(scene,d,line){
   this.scene=scene;this.remaining=d;this.duration=d;this.say(line,d);
   this.history.push(scene);this.score?.cue(scene);this.speak(scene,true);this.secondBeat=0;
   this.cueIndex=0;this.zones=[];this.shots=[];this.g.projectiles=[];
   for(const e of this.g.enemies){e.attackState='idle';e.attackCd=.7;if(scene!=='intro'&&scene!=='lesson'&&e!==this.boss)e.dead=true}
   if(scene==='burn'||scene==='end')this.items=[];
   if(scene==='burn'){this.exposed=0;this.recoil=0;}
   if(scene==='end')this.finishTime=this.time;
   this.sound(scene==='burn'?'afang_fire':'afang_gong');
 }
 music(){
   if(this.score){this.score.step(this);return}
   if(this.time<(this.nextBeat||0))return;
   const part=this.fire?4:this.index;
   const i=this.beat=(this.beat||0)+1;
   this.nextBeat=this.time+[1.1,1.25,.76,.92,.52][part];
   const song=['01213120','24310214','43234124','02321243','01032014'][part];
   if(!this.scene)this.sound(part===4&&i%2?'afang_gong':'afang_note'+song[i%8]);
 }
 sound(type){
   playBattleSound({type,action_id:'afang',battle_id:'afang-stage',sequence:++soundSequence});
 }
 speak(key,force=false){
   if(this.score?.voice(key,force)){
     this.subtitle=globalThis.AfangScore.lines[key];
     this.captionEnd=this.time+Math.max(1.2,globalThis.AfangScore.voices.get(key)?.duration||1.9);
   }
 }
 interact(){
   if(this.scene==='lesson'&&!this.g.pause&&this.remaining>0){this.audit.skipped=true;this.remaining=0;return true}
   const p=this.g.player,gem=this.items.find(i=>Math.abs(i.x-mid(p))<34);
   if(!gem||this.scene||this.g.pause||this.g.finished)return false;
   this.items.splice(this.items.indexOf(gem),1);this.gold++;this.score?.cue('gold');this.speak('gold');this.glint={x:gem.x,until:this.time+.34};
   p.hp=Math.max(1,p.hp-Math.ceil(this.g.stats.hpMax*.08));this.say('金玉噬心 · 气血 −8%');return true;
 }
 step(dt){
   const g=this.g,s=this.s,p=g.player;
   this.time+=dt;
   if(!this.index&&this.time>.15&&!this.arrived){this.arrived=true;this.speak('enter')}
   if(this.secondBeat&&this.time>=this.secondBeat){
     this.secondBeat=0;this.sound('afang_gong');
   }
   if(!this.win)this.music();
   if(s.index!==this.index){
     this.index=s.index;
     if(this.index===1)this.say('复道凌波 · 宫门深处不见人烟');
     if(this.index===2)this.say('鼓声一起，满殿牵丝');
     this.wave=2*this.index;this.active=false;this.zones=[];this.shots=[];
     g.enemies=[];this.checkpoint();this.sound('afang_gate');
   }
   if(this.index<3){
     if(this.active&&g.enemies.every(e=>e.dead)){
       p.hp=Math.min(g.stats.hpMax,p.hp+10);this.active=false;this.wave++;this.next=this.time+.75;
       this.shots=[];this.zones=[];g.enemies=[];
       if(this.wave===2*(this.index+1)){
         s.completeRoom(s.room.id,s.ticket);this.say('守军已破 · 前门开启');p.hp=Math.min(g.stats.hpMax,p.hp+38);
       }
     }
     const row=formations[this.wave];
     if(!s.open&&!this.active&&row&&mid(p)>=row[0]&&this.time>=this.next){
       this.active=true;this.history.push('G'+(this.wave+1));
       for(const [id,x,y] of row.slice(1)){
         const e=this.spawn(id,x,y);
         if(id==='archer')e.leash={min:x-12,max:x+12};
         if(id==='drum')this.say('司乐傀将 · 留意第二记鼓点');
       }
     }
   }else if(!this.boss&&!s.open&&mid(p)>=2470&&p.onGround&&s.canStartEncounter(p)){
     const e=this.spawn('king',2562);
     if(!s.startEncounter(s.beginEncounter(),p,e)){g.enemies=[];return}
     this.boss=e;e.leash={min:2420,max:2704};
     this.spawn('knot',2428);this.spawn('knot',2748);
     if(!this.lesson){
       this.lesson=true;this.cp.lesson=true;
       this.cut('lesson',12,'');
     }else this.opening();
   }
   const b=this.boss;
   if(this.scene){
     this.remaining-=dt;
     if(this.scene==='lesson'&&this.remaining>0)this.practiceGuard(b,p,dt);
     if(this.scene==='burn'){
       const cues=[[.55,'snap'],[.76,'snap'],[.96,'snap'],[1.15,'fire'],[2.35,'tear'],[3.52,'crash'],[4,'reveal']];
       while(this.cueIndex<cues.length&&6-this.remaining>=cues[this.cueIndex][0]){this.score?.cue(cues[this.cueIndex][1]);this.cueIndex++}
       if(this.remaining<=2&&s.state==='wood'){
         s.state='burnt';this.speak('reveal',true);b.name='焚宫人蛇';this.sound('afang_gong');
       }
     }
     if(this.remaining<=0){
       const old=this.scene;this.scene=null;
       if(old==='lesson'){this.opening();return}
       if(old==='intro')this.speak('strings');
       if(old==='gift')this.items=[2330,2480,2620,2780,2900].map(x=>({x,until:this.time+8}));
       if(old==='burn'){
         p.hp=Math.min(g.stats.hpMax,p.hp+Math.ceil(g.stats.hpMax*.32));this.fire=true;b.name='焚宫人蛇';b.role='snake';b.cycle=0;
         b.w=148;b.h=143;b.y=474-b.h;b.x=clamp(b.x-36,2184,2868);b.leash={min:2184,max:2868};
         this.grace=this.time+.55;this.say('焚宫人蛇 · 留意高处火息');
       }
       if(old==='end'){s.completeEncounter(s.beginEncounter());this.win=true;this.save();this.say('焦土余烬 · 前往右侧离境门',5)}
     }
     return;
   }
   if(b&&!b.dead&&!this.fire){
     if(!this.bribed&&b.hp<=b.maxHp*.75){this.bribed=true;this.cut('gift',1.55,'金玉落地 · 拾取消耗气血');return}
     if(b.hp<=b.maxHp*.4+.001&&(!this.items.length||this.items[0].until-this.time<6.5)){
       this.cut('burn',6,'楚人一炬，可怜焦土。');return
     }
   }
   this.items=this.items.filter(i=>i.until>this.time);
   this.shots=this.shots.filter(t=>{
     t.x+=t.vx*dt;t.y+=t.vy*dt;
     if(Math.abs(t.x-mid(p))<p.w/2+6&&t.y>=p.y-4&&t.y<p.y+p.h+4){this.strike(t);return false}
     return t.x>=s.room.x&&t.x<s.room.end&&t.y<480&&t.until>this.time;
   });
   this.zones=this.zones.filter(z=>{
     if(!z.spent&&z.start<=this.time&&p.x+p.w>z.x&&p.x<z.x+z.w&&p.y+p.h>z.y&&p.y<z.y+z.h){
       z.spent=true;this.strike(z);
     }
     return z.end>this.time;
   });
 }
 opening(){
   this.cut('intro',1.85,'幕影君王 · 击破两侧牵丝轮');
 }
 practiceGuard(b,p,dt){
   const t=12-this.remaining;
   const hit=t<6?4:9;
   const from=Math.sign(mid(b)-mid(p))||1;
   const d=hit-t;
   this.practiceWind=d>0&&d<1.35?1-d/1.35:0;
   this.practiceFace=from;
   this.practiceReady=d>0&&d<=CONTROLLER.swordGuard.perfect;
   const label=keyLabel(controls.block),skip=keyLabel(controls.interact);
   if(d<=0&&this.lastPractice!==hit){
     this.lastPractice=hit;
     const incoming={from,instance:{},heavy:false,impact:[mid(p),p.y+32]};
     const grade=CONTROLLER.guardResult(p,incoming);
     this.audit.attempts=(this.audit.attempts||0)+1;
     this.demoFlash=t;
     this.practiceHit=grade==='perfect';this.audit.last=grade||'miss';
     if(this.practiceHit){
       this.audit.learned=true;p.blockFlash=.32;this.sound('player_parried');this.g.hitStop=Math.max(this.g.hitStop||0,.05);this.score?.cue('parry');
     }else this.score?.cue('wood');
   }
   const msg=d<=0?(this.practiceHit?'完美格挡 · 已掌握':'演练无伤 · 在横扫抵达时按下'):
     (d<.33?'收势将至 · '+label+' 格挡':'面向木偶 · 见金光按 '+label+' 格挡');
   this.say(msg+'  /  '+skip+' 跳过',.1);
 }
 strike(z){
   this.audit.incoming++;
   const p=this.g.player,from=Math.sign(z.source-mid(p))||-p.face;
   this.g.damagePlayer(z.damage*(/^[SH]/.test(z.move) ? .76 : 1),z.source,z.id,z.move,{guardable:true,guardCost:7,incoming:{from,instance:z,heavy:['drum','H4','H5'].includes(z.move),impact:[mid(p),p.y+34]}});
 }
 ai(e,dt){
   if(this.scene||e.role==='knot'||e.dead)return;
   const p=this.g.player,d=mid(p)-mid(e),dir=Math.sign(d)||1,dist=Math.abs(d);
   const boss=e===this.boss;
   if(e.attackState==='recover'){
     e.attackTimer-=dt;
     if(e.attackTimer<=0)e.attackState='idle';
     return;
   }
   if(e.attackState==='windup'){
     if((e.attackTimer-=dt)<=0)this.cast(e);
     return;
   }
   e.face=dir;
   let m=e.role;
   if(boss)m=this.fire?(!this.ultimate&&e.hp<=e.maxHp*.2?'H5':['H1','H2','H3','H4'][e.cycle%4]):['S1','S2','S3','S4'][e.cycle%4];
   const chase=['guard','dance','drum','H1','H2','H3'].includes(m);
   if(chase&&dist>moves[m][1]*.8){
     e.x+=dir*(e.role==='dance'?119:85)*dt*(e.slow>0?.55:1);return
   }
   if(e.attackCd>0||(!boss&&e.hurt>.06))return;
   if(m==='S1'&&dist>232){m='S2';e.cycle++}
   if(m==='H2'&&((dir<0&&e.x-e.leash.min<75)||(dir>0&&e.leash.max-e.x<75))){
     m='H3';e.cycle++;
   }
   if(m==='H5')this.grace=this.time+1.5;
   e.cycle++;e.move=m;e.attackState='windup';e.attackTimer=moves[m][0];
   const [,w,h,damage]=moves[m],start=mid(e),range=this.s.bounds();
   let x=start+(dir>0?0:-w),y=474-h;
   if(['S2','H4','puppet'].includes(m))x=clamp(mid(p)-w/2,range.x,range.end-w);
   const box={x,y,w,h,id:e.id,move:m,source:start,damage};
   e.boxes=m==='H5'?[{...box,x:2144,w:325},{...box,x:2640,w:416}]:[box];
   e.aim=[mid(p),p.y+39];
   if(names[m])this.say(names[m],moves[m][0]);
   if(boss)this.speak(m,m==='H5');
   if(boss||m==='drum')this.score?.cue(m);
   if(m==='drum'||m==='H5')this.sound('afang_gong');
 }
 cast(e){
   const m=e.move,box=e.boxes[0],t=this.time;
   if(m==='H5')this.ultimate=true;this.history.push(m);
   e.attackState='recover';e.attackTimer=moves[m][4];e.attackCd=e.attackTimer+.38;
   if(m==='drum')this.secondBeat=t+.52;
   if(m==='S2'||m==='H4')this.sound('afang_gong');
   if(m==='S3'){e.x=e.x<2520?2670:2430;return}
   if(m==='S4'){
     this.g.enemies=this.g.enemies.filter(v=>!v.dead);
     if(!this.g.enemies.some(v=>v.role==='maid'))this.spawn('maid',e.x<2550?2760:2360);
     return;
   }
   if(m==='archer'||m==='maid'){
     const x=mid(e),y=e.y+28,dx=e.aim[0]-x,dy=e.aim[1]-y,k=340/(Math.hypot(dx,dy)||1);
     this.shots.push({...box,x,y,vx:dx*k,vy:dy*k,until:t+2});
     if(m==='maid'&&e.cycle>=2)e.dead=true;
     return;
   }
   if(m==='H2')e.rush=e.face*260;
   if(m==='H4')e.x=clamp(box.x+box.w/2-e.w/2,e.leash.min,e.leash.max);
   if(m==='dance')e.x+=e.face*36;
   for(const b of e.boxes)this.zones.push({...b,start:t,end:t+.24});
   if(m==='drum')this.zones.push({...box,start:t+.52,end:t+.77});
   if(m==='H3')this.zones.push({...box,y:455,h:19,damage:6,start:t+.42,end:t+1.9});
 }
 save(){
   const a=record();
   try{localStorage.setItem(storeKey(),JSON.stringify({wins:(a.wins||0)+1,best:Math.min(a.best||Infinity,this.finishTime||this.time)}))}catch{}
 }
 objective(){
   if(this.items.some(i=>Math.abs(i.x-mid(this.g.player))<34))return '交互拾取金玉 · 损失气血';
   return this.time<this.until?this.line:this.s.open?'前门已开':this.index===3?(this.fire?'击败焚宫人蛇':this.boss?'击打幕前影身 · 断牵丝':'接近中央亮幕'):'击破守军 · '+(this.wave%2+1)+'/2';
 }
}
root.AfangChallenge={Run,load,record,moves,formations};
})(globalThis);
