"use strict";
// 视觉专用时钟与随机数；不访问玩法随机数，不写实体。
(function(root) {
  function hash(text) { let n=2166136261; for(const c of String(text)) n=Math.imul(n^c.charCodeAt(0),16777619); return n>>>0; }
  function random(seed) { let n=hash(seed); return () => { n=(n+0x6d2b79f5)|0; let t=Math.imul(n^(n>>>15),1|n);t^=t+Math.imul(t^(t>>>7),61|t);return ((t^(t>>>14))>>>0)/4294967296; }; }
  function profile(e) {
    if(e.periodic || e.action_id==="gold_qi")return {stop:0,shake:0};
    if(e.type==="enemy_hit"&&e.outcome==="gold_finisher")return {stop:.05,shake:2};
    if(e.type==='player_parried')return {stop:.06,shake:2};
    if(e.type==='enemy_hit'){
      const legacyHeavy=!e.sword_form && e.combo===3;
      return {stop:e.critical?.05:legacyHeavy?.04:.026,shake:e.critical||legacyHeavy?2:1};
    }
    return {stop:0,shake:e.type==='player_hurt'?2:0};
  }
  function create() {
    let time=0, shakeUntil=0, amplitude=0;
    const seen=new Map(), impacts=new Map();
    return Object.freeze({
      get time(){return time;},
      push(e,direction=0) {
        if(!e||!Number.isInteger(e.sequence)||typeof e.battle_id!=='string')return null;
        if(e.sequence<=(seen.get(e.battle_id)||0))return null;
        seen.set(e.battle_id,e.sequence);if(seen.size>16)seen.delete(seen.keys().next().value);
        const p=profile(e);
        if(e.periodic || e.action_id==="gold_qi")return p;
        if(p.shake){shakeUntil=time+.11;amplitude=Math.min(3,Math.max(amplitude,p.shake));}
        if(['enemy_hit','player_hurt'].includes(e.type)) {
          impacts.set(e.target_id,{at:time,direction:direction===1||direction===-1?direction:(hash(e.id||e.sequence)&1)?1:-1});
          if(impacts.size>64)impacts.delete(impacts.keys().next().value);
        }
        return p;
      },
      update(dt){time+=Number.isFinite(dt)?Math.max(0,dt):0;if(time>=shakeUntil)amplitude=0;for(const [id,v] of impacts)if(time-v.at>=.12)impacts.delete(id);},
      impact(id,boss=false){const v=impacts.get(id),age=v?time-v.at:1;return Object.freeze({flash:age<.08,offset:age<.12?Math.round((boss?1:2)*v.direction*(1-age/.12)):0});},
      shake(){const k=Math.floor(time*120);return Object.freeze([0,1].map(axis=>amplitude?Math.round(((hash(k+':'+axis)%1001)/500-1)*amplitude*Math.max(0,(shakeUntil-time)/.11)):0));},
      clear(){impacts.clear();amplitude=0;shakeUntil=0;}
    });
  }
  const api=Object.freeze({hash,random,profile,create});root.DaoBladePresentation=api;
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(globalThis);
