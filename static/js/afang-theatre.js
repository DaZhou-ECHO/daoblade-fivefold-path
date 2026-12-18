"use strict";
// Stage coordinates in logical pixels. Drawing never advances the encounter.
(function({Run,moves}){
const clamp=n=>Math.min(1,Math.max(0,n)), ink='#25131b', gold='#f9c674', lacquer='#932d20';
function path(c,points,color,w=0){
 c.beginPath();for(const [x,y] of points)c.lineTo(Math.round(x),Math.round(y));
 if(w){c.strokeStyle=color;c.lineWidth=w;c.stroke()}else{c.fillStyle=color;c.fill()}
}
function disc(c,x,y,r,color){
 c.fillStyle=color;c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fill();
}
function glow(c,x,y,r,color){
 const g=c.createRadialGradient(x,y,0,x,y,r);g.addColorStop(0,color);g.addColorStop(1,'transparent');
 c.fillStyle=g;c.fillRect(x-r,y-r,r*2,r*2);
}
function joint(c,x,y,r=5){
 disc(c,x,y,r+1,ink);disc(c,x,y,r,'#b07234');disc(c,x,y,r-2,'#532526');disc(c,x-1,y-1,1.6,'#ffdf91');
}
function stave(c,a,b,w){
 path(c,[a,b],ink,w+3);path(c,[a,b],'#8b4325',w);path(c,[a,b],'#d38844',w*.46);
}
function pose(r,e){
 const u=e.attackState==='windup'?1-e.attackTimer/moves[e.move][0]:e.attackState==='recover'?1+(1-e.attackTimer/moves[e.move][4]):0;
 const t=r.scene==='burn'?6-r.remaining:0, broken=r.exposed>r.time;
 const hit=clamp(((r.recoil||0)-r.time)/.23);
 const drop=t?clamp(t*2):broken?.43:0;
 const side=e.face,x=e.x+38,center=Math.max(2495,Math.min(2705,x));
 const hands=[-1,1].map(d=>[center+d*13,314-(e.move==='S2'?35:0)+3*Math.sin(r.time*3+d)]);
 // Shoulder and wrist anchors in the four original 133 x 153 king frames.
 const frame=Math.floor(u*2)%4;
 const angle=-side*drop*.48;
 const wrists=[[[42,73],[82,65]],[[33,46],[80,64]],[[20,56],[82,64]],[[40,74],[88,72]]][frame].map(([a,b])=>{
   const dx=-side*(a-66)*.69,dy=(b-153)*.69;
   return [x-side*hit*4+dx*Math.cos(angle)-dy*Math.sin(angle),e.y+e.h+dx*Math.sin(angle)+dy*Math.cos(angle)];
 });
 return {t,drop,hit,hands,wrists,side};
}
Run.prototype.shadow=function(c){
 const b=this.boss;if(!b||this.fire||b.dead||this.s.state==='burnt')return;
 const {t}=pose(this,b);
 c.save();c.beginPath();c.rect(2440,188,320,199);c.clip();
 glow(c,2600,299,163,'#ffcb78ca');
 c.globalAlpha=1-clamp((t-2)/1.2);
 this.courtShadow(c,b);
 if(t>=2&&t<3.5){
   c.globalAlpha=clamp(t-2)*clamp((3.5-t)/.85);
   c.filter='brightness(22%)';c.drawImage(this.art.snake.img,2470,205,260,192);
 }
 c.restore();
};
Run.prototype.drawKnot=function(c,e,x,y){
 path(c,[[x,188],[x,y-18]],'#bf8d4c',2);
 for(const d of [-1,1]){
   path(c,[[x-8,y-16],[x+8,y-16+d*7]],'#deaa5a',3);
   path(c,[[x+d*9,y-32],[x+d*9,y-6]],ink,6);
   path(c,[[x+d*9,y-32],[x+d*9,y-6]],gold,2);
 }
 joint(c,x,y-20,8);
};
Run.prototype.marionette=function(c,b,x,y,u){
 const {hands,wrists,hit,t,drop,side}=pose(this,b);
 if(t>0){
   c.save();
   const f=clamp((t-3.05)/1.1),bx=Math.max(2184,Math.min(2868,b.x-36))+74-28*side;
   const X=2600+(bx-2600)*f,Y=386+88*f;
   if(t>2.65){
     glow(c,X,Y-105,147,'#fe912d99');
     c.save();c.globalAlpha=clamp((t-2.65)/1.22);c.translate(Math.round(X),Math.round(Y));c.scale(-side,1);
     c.drawImage(this.art.snake.img,-135,-200);c.restore();
   }
   if(this.decorations){
     if(t>3.42&&t<4.5){
       const fall=(t-3.42)/1.08;
       for(const d of [-1,1]){
         c.save();c.globalAlpha=1-fall; c.translate(2600+d*(142+fall*56),144+305*fall*fall);
         c.rotate(d*(.1+fall*1.2));stave(c,[-67,0],[58,0],12);c.restore();
       }
     }
     for(let i=0;i<42;i++){
       const u=(t*.7+i*.139)%1;
       c.fillStyle=i%2?'#ffd681':'#f85a24';c.fillRect(X+Math.sin(i*78)*205+u*16,466-u*256,2,4);
     }
     if(t>3.6&&t<5.4)for(let i=0;i<44;i++){
       const q=(t-3.6)/1.8,a=i*Math.PI/22,v=X+Math.sin(a)*q*317,h=451+Math.cos(a)*q*18;
       c.globalAlpha=1-q;glow(c,v,h-9,35,'#fe6024');
       path(c,[[v-6,h],[v+5,h-24-Math.sin(t*31+i)*18],[v+6,h]],gold);
     }
   }
   c.restore();
   if(t>=3.5)return;
 }
 c.save();
 c.globalAlpha=1-clamp((t-1.9)/1.6);
 const torso=x-side*hit*4,neck=y-75;
 const slack=this.exposed>this.time?22:0;
 for(let j=0;j<4;j++){
   const i=j%2,d=i?1:-1,[a,h]=hands[i], [wx,wy]=j<2?wrists[i]:[torso+d*12,neck+4];
   const cut=clamp((t-.48-j*.15)*4),v=Math.sin(this.time*74+j)*hit*6;
   if(cut===1)continue;
   const pts=[[a+(j<2?-4:4),h],[(a+wx)*.5+v+d*slack,h+(wy-h)*.5*(1-cut)],[wx+(a-wx)*cut,wy+(h-wy)*cut]];
   path(c,pts,'#60341dbb',2);path(c,pts,'#ffdf97',1);
 }
 this.courtKing(c,b,x-side*hit*4,y,u,drop);
 if(this.decorations&&hit)for(let i=0;i<10;i++){
   c.fillStyle=i%2?gold:'#b25527';c.fillRect(x+Math.cos(i*9)*42*(1-hit),neck+13+Math.sin(i*9)*34*(1-hit),3,2);
 }
 c.restore();
};

// Build one irregular fabric edge per time slice, without reading the framebuffer.
Run.prototype.burningCurtain=function(c){
 if(this.scene!=='burn')return false;
 const t=6-this.remaining;
 if(t<1||t>=4)return false;
 const a=this.s.images.get('hall-curtain-wood');
 if(!a?.naturalWidth)return false;
 const k=Math.floor((t-1)*24);
 if(k!==this.maskFrame){
   this.maskFrame=k;
   const m=this.fabric??=document.createElement('canvas');
   m.width=320;m.height=199;
   const h=m.getContext('2d');h.drawImage(a,0,0);
   const holes=[[0,0,k*2],[320,0,k*2],[320,199,k*2],[0,199,k*2],[160,93,Math.max(0,k-22)*4.6]];
   for(const [x,y,r] of holes){
     if(!r)continue;
     const pts=[];
     for(let i=0;i<=72;i++){
       const ang=i*Math.PI/36,rad=r*(1+.12*Math.sin(ang*9)+.06*Math.cos(ang*17));
       pts.push([x+rad*Math.cos(ang),y+rad*Math.sin(ang)]);
     }
     path(h,pts,'#5f2217',10);path(h,pts,'#ff7a22',6);path(h,pts,'#ffeb86',2);
     h.globalCompositeOperation='destination-out';path(h,pts,'black');h.globalCompositeOperation='source-over';
     for(let j=0;j<72;j+=3){
       const [u,v]=pts[j];
       path(h,[[u-4,v],[u+3,v-12-7*Math.sin(k+j)],[u+5,v]],'#ff8c26d9');
     }
   }
 }
 c.drawImage(this.fabric,2440,188);
 if(t<2)for(const [x,y] of pose(this,this.boss).wrists){
   const p=t-1,from=x<2600?2440:2760;
   const tip=[from+(x-from)*p,188+(y-188)*p];
   path(c,[[from,188],tip],'#ffac39',2);glow(c,...tip,15,'#fff190');
 }
 return true;
};
Run.prototype.breath=function(c,e,x,y,u){
 const dir=e.face,fx=x+dir*57,fy=y-181;
 glow(c,fx,fy,10+16*Math.min(u,1),'#ffe78d');
 if(u<1||u>1.55)return;
 const b=e.boxes[0];
 const tx=dir>0?b.x+b.w:b.x,ty=b.y+30;
 for(let i=0;i<21;i++){
   const f=i/20,X=fx+(tx-fx)*f,Y=fy+(ty-fy)*f+Math.sin(i+this.time*22)*5*f;
   glow(c,X,Y,8+28*f,i%2?'#ff6c1de6':'#ffce57');
 }
};
Run.prototype.telegraph=function(c,b,u){
 const x=b.x,X=x+b.w,y=b.y+b.h-3,m=(x+X)/2;
 c.fillStyle='#bd222637';c.fillRect(x,b.y,b.w,b.h);
 path(c,[[x,y],[X,y]],'#350f1c',7);
 path(c,[[x,y],[X,y]],'#ff5443',3);
 for(const d of [-1,1]){
   const edge=d<0?x:X;
   path(c,[[edge,y-13],[edge,y],[edge-d*u*b.w/2,y]],'#ffdf9d',2);
 }
 if(b.move==='H4'||b.move==='S2'){
   for(let i=-1;i<=1;i++){
     const a=m+i*b.w*.3,h=b.y+u*(b.h-17);
     path(c,[[a-6,h],[a,h+7],[a+6,h]],'#fff2ce',2);
   }
 }else if(b.move==='H2'){
   const d=b.source===x?1:-1;
   for(let a=x+20;a<X-15;a+=34)path(c,[[a,y-30],[a+10*d,y-21],[a,y-12]],gold,3);
 }else if(b.move==='H1'){
   c.strokeStyle=gold;c.lineWidth=2;c.beginPath();c.moveTo(x,y);c.quadraticCurveTo(m,y-56*u,X,y);c.stroke();
 }else if(b.move==='H5'){
   for(let a=x+10;a<X;a+=22)path(c,[[a,y-9],[a+6,y-26-u*44]],'#f75b40',2);
 }
};
Run.prototype.guardCue=function(c){
 const p=this.g.player,x=p.x+p.w/2,y=p.y+30,d=this.practiceFace||1,u=this.practiceWind;
 if(this.demoFlash&&12-this.remaining-this.demoFlash<.24){
   path(c,[[this.boss.x+38,417],[x+23*d,y-10],[x+5*d,y]],gold,4);
 }
 if(u){
   path(c,[[x+8*d,y],[x+d*(8+76*(1-u)),y]],u>.78?'#ffffaa':'#e7893a',4);
   if(this.practiceReady)glow(c,x+d*16,y,35,'#ffed8c');
 }
 if(this.practiceHit&&12-this.remaining-this.demoFlash<.32)glow(c,x+d*19,y,42,'#fff8ae');
};
})(globalThis.AfangChallenge);
