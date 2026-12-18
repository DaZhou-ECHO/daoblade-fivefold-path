"use strict";
(function({Run,moves}){
function stamp(c,a,i,x,y,face=-1,scale=1,alpha=1){
 if(!a)return;
 c.save();c.translate(Math.round(x),Math.round(y));c.scale(-face*scale,scale);
 c.imageSmoothingEnabled=false;c.globalAlpha*=alpha;
 c.drawImage(a.img,(i%a.n)*a.w,0,a.w,a.h,-Math.floor(a.w/2),-a.h,a.w,a.h);c.restore();
}
function flare(c,x,y,r,color){
 const gradient=c.createRadialGradient(x,y,0,x,y,r);gradient.addColorStop(0,color);gradient.addColorStop(1,'transparent');
 c.fillStyle=gradient;c.fillRect(x-r,y-r,r*2,r*2);
}
function line(c,x,y,X,Y,color,w=1){
 c.strokeStyle=color;c.lineWidth=w;c.beginPath();c.moveTo(x,y);c.lineTo(X,Y);c.stroke();
}
function phase(e){
 return e.attackState==='windup'?1-e.attackTimer/moves[e.move][0]:e.attackState==='recover'?1+(1-e.attackTimer/moves[e.move][4]):0;
}
Run.prototype.courtShadow=function(c,b){
 const k=this.scene==='gift'?'gift':b.move==='S2'?'raise':'king';
 const f=this.scene==='gift'?Math.floor((1-this.remaining/this.duration)*5):Math.floor(phase(b)*2);
 c.save();c.beginPath();c.rect(2440,188,320,199);c.clip();
 c.filter='brightness(44%) sepia(48%)';
 stamp(c,this.art[k],f,Math.max(2495,Math.min(2705,b.x+38)),383,b.face,1.1,b.move==='S3'&&b.attackState==='windup'?.35:.95);
 c.restore();
};
Run.prototype.courtKing=function(c,b,x,y,u,drop){
 c.save();
 c.translate(x,y);c.rotate(-b.face*drop*.48);
   const strength=this.exposed>this.time?.94:.68;
   flare(c,0,-50,63,'#ffcd6c85');
   stamp(c,this.art.king,Math.floor(u*2),0,0,b.face,.69,strength);
   line(c,-33,-1,33,-1,'#ffe99d',2);
 c.restore();
};
Run.prototype.actor=function(c,e){
 const x=Math.round(e.x+e.w/2),y=Math.round(e.y+e.h),a=this.art,t=this.time,r=e.role,u=phase(e);
 c.save();c.imageSmoothingEnabled=false;
 c.fillStyle='#140e1980';c.beginPath();c.ellipse(x,e.homeY-1,e.w*.58,5,0,0,7);c.fill();
 if(e.hurt>.09)c.filter=r==='snake'?'brightness(125%)':'brightness(180%)';
 if(r==='knot'){
   this.drawKnot(c,e,x,y);
 }else if(r==='king'){
   this.marionette(c,e,x,y,u);
 }else if(r==='snake'){
   const rise=e.move==='H4'?Math.sin(Math.min(1,u)*Math.PI*.5)*(u<1?53:0):0;
   const ring=e.move==='H5'&&u>0;
   const rush=e.move==='H2'&&u>0;
   const turn=e.face,body=Math.max(2260,Math.min(2940,x-28*turn));
   const tail=e.move==='H1'&&u>0, slam=e.move==='H4'&&u>0;
   const atlas=ring?a.ring:rush?a.rush:tail?a.tail:slam?(u>.38&&u<1?a.lift:a.coil):a.snake;
   const frame=tail?(u<.65?0:u<1?2:u<1.52?1:0):ring||rush?Math.min(5,Math.floor(u*3)):0;
   stamp(c,atlas,frame,tail?x+(frame?70:0)*turn:body,y-rise+Math.round(2*Math.sin(t*3)),tail&&frame?-turn:turn);
   if(u>0&&e.move==='H5'&&this.decorations){
     for(let k=0;k<10;k++){
       const theta=k*.6283+t*2.5;
       flare(c,x+Math.cos(theta)*106,y-100+Math.sin(theta)*106,17,'#ff8923b0');
     }
   }
   if(u>1&&!rush&&!tail&&!slam&&!ring){
     c.globalAlpha=.85;flare(c,body+turn*57,y-164,13,'#ffbe4d');c.globalAlpha=1;
   }
   if(e.move==='H3'&&u>0)this.breath(c,e,body,y+Math.round(2*Math.sin(t*3)),u);
 }else{
   const idle=Math.abs(Math.sin(t*4+e.homeX));
   const frame=u===0?(e.hurt>0?5:0):Math.min(5,Math.floor(u*3)+1);
   if(r==='puppet')for(const dx of [-18,19])line(c,x+dx,100,x+dx,y-47,'#f3c78391');
   stamp(c,a[r],frame,x,y-(r==='puppet'?idle*7:idle*2),e.face,1,r==='puppet'?.86:1);
 }
 c.restore();
 if(e.kind!=='boss'&&r!=='knot'){
   c.fillStyle='#291d22';c.fillRect(e.x,e.y-19,e.w,5);
   c.fillStyle=r==='drum'?'#ffd37d':'#f48362';c.fillRect(e.x+1,e.y-18,(e.w-2)*e.hp/e.maxHp,3);
 }
};
Run.prototype.warn=function(c){
 if(this.glint?.until>this.time)flare(c,this.glint.x,442,46,'#ffd854da');
 c.save();
 const t=this.time;
 for(const e of this.g.enemies){
   if(e.dead||e.attackState!=='windup')continue;
   const u=phase(e);
   if(['archer','maid'].includes(e.move)){
     c.setLineDash([4,4]);line(c,e.x+e.w/2,e.y+28,...e.aim,'#ffe190',2);c.setLineDash([]);
   }else for(const b of e.boxes){
     if(!b.w)continue;
     this.telegraph(c,b,u);
   }
 }
 for(const shot of this.shots){
   line(c,shot.x-shot.vx*.07,shot.y-shot.vy*.07,shot.x,shot.y,'#e68846',4);
   c.fillStyle='#fff5b2';c.fillRect(shot.x-3,shot.y-3,6,6);
 }
 for(const i of this.items){flare(c,i.x,460,26,'#fbc967ae');stamp(c,this.art.gem,0,i.x,471+Math.sin(t*6+i.x)*2)}
 if(this.scene==='gift'){
   for(let i=0;i<5;i++){
     const u=Math.max(0,Math.min(1,(this.duration-this.remaining-.07*i)/1.22));
     const x=this.boss.x+36;
     stamp(c,this.art.gem,0,x+([2330,2480,2620,2780,2900][i]-x)*u,314+154*u-102*Math.sin(u*Math.PI));
   }
 }
 if(this.scene==='lesson')this.guardCue(c);
 c.restore();
};
Run.prototype.impacts=function(c){
 c.save();
 for(const b of this.zones){
   const warm=/^H/.test(b.move);
   c.globalAlpha=this.time<b.start?.27:.88;
   const color=warm?'#ff812c':'#ffd9ac';
   if(['S1','H1','guard','dance'].includes(b.move)){
     c.strokeStyle=color;c.lineWidth=5;c.beginPath();c.moveTo(b.x,458);c.quadraticCurveTo(b.x+b.w*.5,417,b.x+b.w,458);c.stroke();
   }else{
     for(let j=0;j<b.w;j+=7){
       const h=b.h*(.25+.65*Math.abs(Math.sin(j*2.7+this.time*10)));
       c.fillStyle=warm?'#fa4e26af':'#d17052a0';c.fillRect(b.x+j,474-h,6,h);
       c.fillStyle=color;c.fillRect(b.x+j,474-h*.65,3,h*.65);
     }
   }
 }
 c.restore();
};
})(globalThis.AfangChallenge);
(function({Run}){
 Run.prototype.cleanup=function(){this.score?.stop();this.caption?.remove();this.modal?.remove();this.banner?.remove()};
 Run.prototype.hud=function(){
   if(!this.banner){
     const tag=document.createElement('div');tag.className='palace-notice';
     this.g.canvas.parentElement.append(tag);this.banner=tag;
   }
   if(!this.caption){
     this.caption=document.createElement('div');this.caption.className='palace-notice afang-caption';
     this.banner.parentElement.append(this.caption);
   }
   this.caption.hidden=!(this.time<this.captionEnd);
   if(!this.caption.hidden&&this.caption.textContent!==this.subtitle)this.caption.textContent=this.subtitle;
   const text=this.objective();
   this.banner.hidden=this.time>=this.until&&!this.items.length;
   if(text!==this.banner.textContent)this.banner.textContent=text;
 };
 Run.prototype.result=function(win){
   const g=this.g;
   if(g.disposed||this.modal)return;
   g.finished=true;g.clearInput();this.score?.stop();this.score?.cue(win?'win':'loss');if(win)this.speak('win',true);
   const modal=document.createElement('dialog');this.modal=modal;
   modal.className='pixel-dialog afang-result';
   modal.innerHTML='<div class="dialog-body"><p class="eyebrow">赋境 · 阿房宫</p><h2></h2><p class="summary"></p><div class="dialog-actions"></div><p class="msg"></p></div>';
   modal.querySelector('h2').textContent=win?'一炬焦土 · 通关 '+(this.hits<5?'甲':this.hits<12?'乙':'丙'):'剑折宫阙 · '+this.s.room.label;
   modal.querySelector('.msg').textContent=win?'楚人一炬，可怜焦土。':'';
   modal.querySelector('.summary').textContent='用时 '+Math.floor((this.finishTime||this.time)/60)+'分'+Math.floor((this.finishTime||this.time)%60)+'秒 · 击破 '+this.kills+' · 受击 '+this.hits+' · 完美格挡 '+this.parries+' · 拾金 '+this.gold;
   const button=(text,fn)=>{const b=document.createElement('button');b.className='pixel-button';b.textContent=text;b.onclick=fn;modal.querySelector('.dialog-actions').append(b)};
   const retry=async checkpoint=>{
     if(this.loading)return;this.loading=true;
     try{
       const s=await DaoBladeAfang.openExperience();
       if(g.disposed){s.dispose();return}
       if(checkpoint){s.index=this.cp.index;s.ticket=Symbol(s.room.id);s.resume=this.cp}
       startRealm('wood',{afang:s,labCompiled:g.lab,practice:true});
     }catch(err){this.loading=false;modal.querySelector('.msg').textContent='资源载入失败，请重试'}
   };
   if(!win)button('本关重试',()=>retry(true));
   button('从头挑战',()=>retry(false));button('返回青云村',()=>g.quit());
   modal.oncancel=event=>event.preventDefault();document.body.append(modal);modal.showModal();
 };
})(globalThis.AfangChallenge);
