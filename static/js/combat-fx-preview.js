"use strict";
(async()=>{
 const $=id=>document.getElementById(id),p=new DaoBladeFX.Player(),ctx=$('view').getContext('2d');
 if(!await p.load()){$('status').textContent='素材加载失败，游戏仍保留粒子回退';return;}
 let paused=false,t=0,last=performance.now();
 $('pause').onclick=()=>{paused=!paused;};$('progress').oninput=()=>{paused=true;t=+$('progress').value/1000;};
 $('step').onclick=()=>{paused=true;const s=p.manifest.effects[$('effect').value+'-'+$('element').value];t=(Math.floor(t*s.frames.length)+1)%s.frames.length/s.frames.length;};
 function frame(now){if(!paused&&!document.hidden)t=(t+Math.min(.1,(now-last)/1000))%1;last=now;
  ctx.fillStyle=$('bg').value;ctx.fillRect(0,0,960,480);const key=$('effect').value+'-'+$('element').value,s=p.manifest.effects[key];
  for(const [x,scale] of [[230,1],[650,2]]){ctx.save();ctx.translate(x,300);ctx.scale(scale,scale);p.sprite(ctx,key,t,0,0,+$('face').value,.6);ctx.fillStyle='#ff69c9';ctx.fillRect(-1,-5,2,10);ctx.fillRect(-5,-1,10,2);ctx.restore();}
  $('progress').value=String(Math.floor(t*999));$('status').textContent=`${key} 第${Math.min(s.frames.length,1+Math.floor(t*s.frames.length))}/${s.frames.length}帧 · ${paused?'暂停':'播放'}`;requestAnimationFrame(frame);
 }requestAnimationFrame(frame);
})();