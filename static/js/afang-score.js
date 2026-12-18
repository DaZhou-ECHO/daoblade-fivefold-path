"use strict";
// Small original pentatonic score. The offline audit can replay the same events.
(function(root){
 const parts=[[0,2,4,2,5,4,2,1],[0,3,2,0,4,2,1,0],[0,1,3,2,4,3,1,0]];
 const notes=[146.83,164.81,196,220,246.94,293.66];
 const sfx={snap:[880,108,.18],wood:[320,83,.09],gold:[1174,587,.65],parry:[1318,987,.45],
  gift:[493,740,.9],intro:[147,73,1.4],burn:[80,38,1],fire:[97,51,1.6],tear:[442,75,.48],
  crash:[95,27,1.6],reveal:[49,98,1.6],end:[196,98,1.8],H3:[110,51,.88],H5:[93,45,1.4],
  drum:[132,62,.45],win:[293,587,2],loss:[147,55,2]};
 function mix(ctx){
   const master=ctx.createGain(),bus={};master.gain.value=.72;master.connect(ctx.destination);
   for(const id of ['music','combat','voice','ambient']){
     const g=bus[id]=ctx.createGain();g.connect(master);
   }
   return {master,bus,active:new Set()};
 }
 function play(ctx,m,key,at){
   function tone(hz,end,dur,level,type='sine',group='combat',delay=0){
     const start=at+delay,o=ctx.createOscillator(),v=ctx.createGain();
     o.type=type;o.frequency.setValueAtTime(hz,start);o.frequency.exponentialRampToValueAtTime(end,start+dur);
     v.gain.setValueAtTime(0,start);v.gain.linearRampToValueAtTime(level,start+.009);
     v.gain.exponentialRampToValueAtTime(.0001,start+dur);
     o.connect(v);v.connect(m.bus[group]);m.active.add(o);o.onended=()=>{m.active.delete(o);o.disconnect();v.disconnect()};
     o.start(start);o.stop(start+dur);
   }
   if(key.startsWith('beat')){
     const [,i,j]=key.split('/').map(Number),f=notes[parts[i][j%8]];
     tone(f,f*.999,1.35,.09,'triangle','music');
     tone(f*2,f*2,.65,.036,'sine','music',.018);
     if(j%4===0)tone(73,73,2,.07,'sine','ambient');
     if(i&&j%2===0)tone(100,47,.32,.135,'sine','music');
   }else{
     const [a,b,d]=sfx[key]||sfx.wood;
     tone(a,b,d,.16,'sine');tone(a*2.03,b*1.8,d*.67,.055,'triangle');
     if(['intro','gift','reveal','end'].includes(key)){
       const g=m.bus.music.gain;g.setValueAtTime(.48,at);g.linearRampToValueAtTime(1,at+2);
     }
     if(key==='win'||key==='loss')for(let i=1;i<4;i++)tone(notes[key==='win'?i+2:4-i],notes[2],1.6,.09,'triangle','music',i*.32);
   }
 }
 const lines={
  "intro": "帘下看戏，还是入戏？",
  "strings": "起丝。",
  "S1": "拂袖。",
  "S2": "垂帘。",
  "S3": "换影。",
  "S4": "舞来！",
  "snap": "谁敢断朕的丝？",
  "gift": "满殿金玉，任君取用。",
  "gold": "你也入戏了。",
  "burn": "朕的江山！",
  "reveal": "帷幕已破，朕即真龙！",
  "H3": "焚尽！",
  "H5": "万里归朕！",
  "hurt": "可恨。",
  "end": "是谁，牵着朕？",
  "enter": "宫门未闭，人声何在？",
  "win": "楚人一炬，可怜焦土。"
};
 const voices=new Map();
 let ctx,m,loading;
 async function preload(){
   if(!ctx)return;
   loading??=Promise.all(Object.keys(lines).map(async key=>{
     try{
       const res=await fetch('/static/audio/afang107/'+key+'.mp3');
       if(res.ok)voices.set(key,await ctx.decodeAudioData(await res.arrayBuffer()));
     }catch{/* captions remain available */}
   }));
   return loading;
 }
 function speak(context,mixer,key,start,buffer){
   const o=context.createBufferSource();o.buffer=buffer;
   const g=context.createGain();g.gain.value=.86;
   o.connect(g);g.connect(mixer.bus.voice);
   const v=mixer.bus.music.gain;
   v.cancelScheduledValues(start);v.setValueAtTime(.5,start);v.linearRampToValueAtTime(1,start+buffer.duration+.2);
   mixer.active.add(o);o.onended=()=>{mixer.active.delete(o);o.disconnect();g.disconnect()};o.start(start);
   return o;
 }
 function unlock(){
   if(!feedback.sound||!root.AudioContext)return;
   try{ctx??=new AudioContext();m??=mix(ctx);preload();if(ctx.state==='suspended')ctx.resume().catch(()=>{});}catch{}
 }
 for(const ev of ['pointerdown','keydown','change','click'])document.addEventListener(ev,e=>{
   if(document.body.classList.contains('afang-active')||e.target?.closest?.('#afang-enter,.afang-result'))unlock();
 });
 root.AfangScore={play,mix,lines,speak,preload,voices,ready:()=>ctx?.state,create(){
   let speech,voiceUntil=-1,clock=0;
   const heard=new Set();
   let next=0,i=0,last=-1;
   return {
    stop(){if(m){for(const o of m.active)o.stop();m.bus.music.gain.cancelScheduledValues(ctx.currentTime);m.bus.music.gain.value=1}},
    voice(key,priority=false){
      if(!lines[key]||heard.has(key)||(!priority&&clock<voiceUntil))return false;
      heard.add(key);
      const buffer=voices.get(key);voiceUntil=clock+(buffer?.duration||1.7);
      if(feedback.sound&&ctx?.state==='running'&&buffer){
        if(speech)speech.stop();speech=speak(ctx,m,key,ctx.currentTime,buffer);
      }
      return true;
    },
    cue(key){if(feedback.sound&&ctx?.state==='running'&&m)play(ctx,m,key,ctx.currentTime)},
    step(r){
     clock=r.time;if(r.scene||!feedback.sound)return;
     const part=r.fire?2:r.boss?1:0;
     if(last!==part){next=0;i=0;last=part}
     if(r.time>=next){this.cue('beat/'+part+'/'+i++);next=r.time+60/[75,90,120][part]}
    }
   };
 }};
})(globalThis);
