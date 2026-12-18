"use strict";
(function(root){
  function valid(data){
    if(data?.version!==1||!data.effects||Object.keys(data.effects).length>64)return false;
    return Object.values(data.effects).every(s=>s&&/^\/static\/sprites\/effects\/[a-z0-9-]+\.png$/.test(s.src)
      &&Array.isArray(s.size)&&s.size.length===2&&s.size.every(n=>Number.isInteger(n)&&n>0&&n<=4096)
      &&Array.isArray(s.pivot)&&s.pivot.length===2&&s.pivot.every(Number.isFinite)
      &&s.fps>0&&s.fps<=60&&Array.isArray(s.frames)&&s.frames.length>0&&s.frames.length<=120
      &&s.frames.every(f=>['x','y','w','h'].every(k=>Number.isInteger(f[k]))&&f.x>=0&&f.y>=0&&f.w>0&&f.h>0&&f.x+f.w<=s.size[0]&&f.y+f.h<=s.size[1]));
  }
  class Atlases {
    load(fetcher, ImageType) {
      if (!this.pending) this.pending = this.loadOnce(fetcher, ImageType);
      return this.pending;
    }

    async loadOnce(fetcher, ImageType) {
      const response = await fetcher('/static/sprites/effects/manifest.json');
      if (!response.ok) throw Error('manifest');
      const manifest = await response.json();
      if (!valid(manifest)) throw Error('invalid manifest');
      const images = {};
      await Promise.all(Object.entries(manifest.effects).map(([key, spec]) => new Promise(resolve => {
        const image = new ImageType();
        image.onload = () => {
          if (image.naturalWidth === spec.size[0] && image.naturalHeight === spec.size[1]) images[key] = image;
          resolve();
        };
        image.onerror = () => resolve();
        image.src = spec.src;
      })));
      return {manifest, images};
    }
  }

  class Player {
    constructor(atlases = new Atlases(), clearSkillFx = false) {
      this.atlases = atlases;
      this.clearSkillFx = clearSkillFx;
      this.status = 'unloaded';
      this.images = {};
      this.items = [];
      this.seen = new Map();
      this.time = 0;
      this.manifest = null;
      this.pending = null;
    }

    load(fetcher = root.fetch?.bind(root), ImageType = root.Image) {
      if (this.pending) return this.pending;
      if (!fetcher || !ImageType) return Promise.resolve(false);
      this.status = 'loading';
      this.pending = this.atlases.load(fetcher, ImageType).then(({manifest, images}) => {
        this.manifest = manifest;
        // 共享已解码的图片。某场 drawImage 失败时，只移除本场的引用。
        this.images = {...images};
        this.status = Object.keys(this.images).length ? 'ready' : 'failed';
        return this.status === 'ready';
      }).catch(() => {
        this.status = 'failed';
        return false;
      });
      return this.pending;
    }
    push(e, ember = false, crisp = false, forging = false){
      if(!e||typeof e.battle_id!=='string'||!Number.isInteger(e.sequence))return;
      if(e.sequence<=(this.seen.get(e.battle_id)||0))return;this.seen.set(e.battle_id,e.sequence);
      if(this.seen.size>16)this.seen.delete(this.seen.keys().next().value);
      const quench=e.type==="enemy_hit" && (forging ? Boolean(e.element_mix?.fire) : e.sword_form==="luoyue" && e.finisher);
      const skillContact = this.clearSkillFx && e.type === "enemy_hit" &&
        (e.skill_variant === "leap_slam" && e.phase === "slam" ? "slam" :
          e.skill_variant === "thunder_cross" && e.phase === "thunder_advance" ? "thunder" : null);
      if((this.status!=="ready"&&!quench&&!crisp&&!skillContact)||e.periodic||!["enemy_hit","player_parried"].includes(e.type))return;
      const element = e.outcome === 'wood_fire_finish' || e.skill_variant==="leap_slam" && e.phase==="fire" ? 'fire'
        : e.outcome==="gold_metal"||e.outcome==="gold_finisher" ? "metal"
        : ['metal','wood','water','fire','earth'].includes(e.element) ? e.element : 'metal';
      const luoyue=forging && e.type==="enemy_hit" && e.sword_form==="luoyue" && e.finisher===true;
      const fireHit=forging && e.type==="enemy_hit" &&
        (e.sword_form==="luoyue" || e.phase==="thunder_fire" || Boolean(e.element_mix?.fire));
      const key=(e.type==='player_parried'?'parry':'hit-spark')+'-'+(ember && quench ? "fire" : element);
      if(!this.images[key]&&!quench&&!crisp&&!skillContact)return;
      const duration = skillContact ? .10 : e.type==="player_parried"?.32:crisp?.14:.22;
      this.items.push({key,at:this.time,x:e.position[0],y:e.position[1],duration,quench,crisp,fireHit,luoyue,skillContact});
      if(this.items.length>48)this.items.shift();
    }
    update(dt){this.time+=Number.isFinite(dt)?Math.max(0,dt):0;this.items=this.items.filter(v=>this.time-v.at<v.duration);}
    clear(){this.items=[];}
    sprite(ctx,key,progress,x,y,face=1,scale=.6){
      const s=this.manifest?.effects[key],image=this.images[key];if(!s||!image)return false;
      const i=Math.min(s.frames.length-1,Math.max(0,Math.floor(progress*s.frames.length))),f=s.frames[i];
      ctx.save();try{ctx.imageSmoothingEnabled=false;ctx.translate(Math.round(x),Math.round(y));ctx.scale(face<0?-1:1,1);
        ctx.drawImage(image,f.x,f.y,f.w,f.h,Math.round(-s.pivot[0]*scale),Math.round(-s.pivot[1]*scale),Math.round(f.w*scale),Math.round(f.h*scale));return true;
      }catch(_){delete this.images[key];return false;}finally{ctx.restore();}
    }
    drawLuoyueBackground(ctx){
      for(const v of this.items){
        if(v.luoyue) this.sprite(ctx,"qingfeng-fire-hit",(this.time-v.at)/v.duration,v.x,v.y,1,.72);
      }
    }
    drawSkillContacts(ctx) {
      for (const item of this.items) {
        if (!item.skillContact) continue;
        const x = Math.round(item.x), y = Math.round(item.y);
        const progress = (this.time - item.at) / item.duration;
        const reach = Math.round(4 + 4 * progress);
        ctx.save();
        ctx.globalAlpha *= 1 - progress;
        ctx.fillStyle = item.skillContact === "slam" ? "#ffc577" : "#fff0bf";
        ctx.fillRect(x - 4, y - 1, 9, 2);
        ctx.fillRect(x, y - 3, 2, 7);
        ctx.fillRect(x - reach, y + 3, 2, 1);
        ctx.fillRect(x + reach, y - 4, 2, 1);
        ctx.restore();
      }
    }
    draw(ctx){for(const v of this.items){
      if(v.skillContact)continue;
      const t=(this.time-v.at)/v.duration;
      if(v.fireHit && !v.luoyue && this.sprite(ctx,"qingfeng-fire-hit",t,v.x,v.y,1,.72))continue;
      if(v.crisp || v.luoyue){
        const x=Math.round(v.x), y=Math.round(v.y), step=Math.floor(t*4);
        ctx.save();
        ctx.fillStyle=v.quench?"#ffad54":"#eac069";
        if(step<2){ctx.fillRect(x-3,y,7,2);ctx.fillRect(x,y-3,2,7);}
        for(const [dx,dy] of [[-1,-1],[1,-1],[0,1]]) {
          const offset=4+step*3;
          ctx.fillRect(x+dx*offset,y+dy*offset,step<2?3:2,2);
        }
        ctx.restore();
        continue;
      }
      this.sprite(ctx,v.key,t,v.x,v.y);
      if(typeof ctx.beginPath!=='function')continue;
      const element=v.key.split('-').at(-1),colors={metal:'#eef5ff',wood:'#7bdca2',water:'#93dcff',fire:'#ffb767',earth:'#d4b787'};
      ctx.save();try{ctx.translate(Math.round(v.x),Math.round(v.y));ctx.globalAlpha=Math.max(0,1-t);ctx.fillStyle=colors[element];ctx.strokeStyle=colors[element];ctx.lineWidth=2;
        if(v.quench){
          ctx.fillStyle="#fff1b9";ctx.fillRect(-3,-2,7,4);ctx.fillRect(-1,-6,3,12);
          for(let i=0;i<7;i++){
            const angle=i*2.4, radius=6+26*t;
            const x=Math.round(Math.cos(angle)*radius), y=Math.round(Math.sin(angle)*radius-7*t);
            ctx.fillStyle=i%2?"#f89a54":"#ffcf81";ctx.fillRect(x,y,3+i%3,2);
          }
        }
        for(let i=0;i<4;i++){
          const a=i*Math.PI/2+.4,r=8+22*t,x=Math.round(Math.cos(a)*r),y=Math.round(Math.sin(a)*r);
          if(element==='wood'){ctx.fillRect(x,y,5,2);ctx.fillRect(x+1,y-1,2,5);}
          else if(element==='water'){if(ctx.arc){ctx.beginPath();ctx.arc(0,0,r,a,a+.6);ctx.stroke();}}
          else if(element==='fire'){ctx.fillRect(x,Math.round(y-14*t),2,6);ctx.fillRect(x+2,Math.round(y-14*t)+2,2,2);}
          else if(element==='earth'){ctx.fillRect(x,Math.round(y+10*t*t),4,3);ctx.fillRect(x+4,Math.round(y+10*t*t)+2,2,2);}
          else {ctx.fillRect(x,y,7,1);ctx.fillRect(x+3,y-3,1,7);}
        }
      }finally{ctx.restore();}
    }}
    drawAction(ctx,state,element){
      if(state?.action_id!=='slash'||state.phase!=='active'||state.sword_pose)return;
      const start=root.DaoBladeController?.config.windup??.18,end=root.DaoBladeController?.config.activeEnd??.78;
      const progress=Math.max(0,Math.min(1,(state.progress-start)/Math.max(.001,end-start)));
      const material=['metal','wood','water','fire','earth'].includes(element)?element:'metal';
      this.sprite(ctx,'sword-slash-'+material,progress,state.anchor.foot[0]+state.facing*20,state.anchor.foot[1]-32,state.facing,.6);
    }
  }
  const api={Player,valid,Atlases,sharedAtlases:new Atlases()};root.DaoBladeFX=api;if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(globalThis);
