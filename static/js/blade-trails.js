"use strict";
(function(root){
  const EPS=1e-8, WINDUP=[.045,.065,.180], RECOVERY=[.125,.145,.230];
  const LIFE=[.16,.18,.20,.26];
  const ctrl=()=>root.DaoBladeController;
  const enabled=g=>root.DaoBladeGoldBasics?.trails(g);
  const center=e=>e.x+e.w/2;
  const walls=g=>g.platforms.filter(s=>s.collision==="floor"||s.collision==="solid");
  const direct=new Set(["slash","sword_riposte","journey_metal_thrust","journey_fire_brand",
    "journey_retreat_slash","journey_sword_ultimate","fire_brand_cashout"]);

  function reset(g) {
    g.trailQi={charges:3, cycle:0, due:null, pose:null};
    g.player.trailQiCharges=3;
    g.bladeSamples=[];
    g.bladeBursts=[];
  }

  function cancel(g, reason) {
    if (!enabled(g) || !g.trailQi) return;
    if (g.trailQi.pose && !g.trailQi.pose.fired || reason==="hurt") {
      g.trailQi.pose=null;
      g.player.qiCast=0;
    }
    if (reason==="end") reset(g);
  }

  function begin(g,pointerId) {
    const state=g.trailQi, p=g.player;
    if (!state?.charges || state.pose) return;
    const stage=3-state.charges;
    const direction=Number(g.keys.has("right"))-Number(g.keys.has("left"));
    p.face=direction || p.face;
    state.pose={stage, pointerId, cycle:state.cycle, face:p.face, starts:g.elapsed,
      fireAt:g.elapsed+WINDUP[stage], ends:g.elapsed+WINDUP[stage]+RECOVERY[stage]};
    p.qiCast=p.castDuration=WINDUP[stage]+RECOVERY[stage];
    p.skillPose=null;
  }

  function snapshot(g) {
    const state=g.trailQi, a=state?.pose;
    return state && {charges:state.charges, left:state.due===null ? 0 : Math.max(0,state.due-g.elapsed),
      stage:a?.stage, reserved:Boolean(a&&!a.fired)};
  }

  function view(g) {
    const a=g.trailQi?.pose;
    if(!a)return null;
    const progress=(g.elapsed-a.starts)/(a.fireAt-a.starts);
    const age=g.elapsed-a.fireAt;
    return {poseClip:["trailQi1","trailQi2","trailQi3"][a.stage],castFacing:a.face,
      castPhase:!a.fired?"windup":age<.045?"release":"recovery",
      castProgress:!a.fired?progress:Math.max(0,(age-.045)/(RECOVERY[a.stage]-.045))};
  }

  function tick(g) {
    if (!enabled(g) || g.finished) return;
    const p=g.player,state=g.trailQi;
    if(state.due!==null && g.elapsed+EPS>=state.due) {
      state.charges=3;
      state.due=null;
      state.cycle++;
    }
    const a=state.pose;
    if(a && !a.fired && g.elapsed+EPS>=a.fireAt){
      a.fired=true;
      if(state.cycle===a.cycle) {
        state.charges--;
        if(a.stage===0)state.due=g.elapsed+6;
      }
      const w=30, h=[14,20,24][a.stage];
      const x=p.x+(a.face>0?p.w:-w), y=p.y+34-h/2;
      g.projectiles.push({type:"goldQi",owner:"player",stage:a.stage,x,y,w,h,
        vx:a.face*832,vy:0,remaining:360,life:1,damage:g.slashBaseDamage()*(a.stage===2?.30:.20)});
      g.emitBattleEvent("skill_detail",{action_id:"gold_qi",outcome:"trail_qi_"+(a.stage+1),amount:state.charges});
    }
    if(a && g.elapsed+EPS>=a.ends)state.pose=null;
    p.trailQiCharges=state.charges;
    g.bladeSamples=g.bladeSamples.filter(s=>g.elapsed-s.at < Math.max(s.life,s.forged ? .24 : 0));
    g.bladeBursts=g.bladeBursts.filter(s=>g.elapsed-s.at<.38);
  }

  function mark(g, enemy, fire) {
    if(enemy.dead)return;
    const m=enemy.trailMark ??= {};
    m.pending=Math.min(3,(m.pendingUntil>g.elapsed+EPS ? m.pending : 0)+1);
    m.pendingUntil=g.elapsed+3;
    if(fire){
      enemy.trailBurnNext=enemy.trailBurnUntil>g.elapsed ? enemy.trailBurnNext : g.elapsed+1;
      enemy.trailBurnUntil=g.elapsed+2;
    }
  }

  function bonus(g, enemy, kind, dot, damage) {
    if(!enabled(g)||dot||damage<=0||!direct.has(kind))return 1;
    const m=enemy.trailMark;
    if(!m)return 1;
    if(m.activeUntil>g.elapsed+EPS)return 1+.10*m.active;
    if(!(m.pendingUntil>g.elapsed+EPS))return 1;
    m.active=m.pending;
    m.activeUntil=g.elapsed+1;
    m.pending=m.pendingUntil=0;
    return 1+.10*m.active;
  }

  function burn(g, enemy) {
    if(!enabled(g) || !enemy.trailBurnUntil) return;
    while (!enemy.dead && enemy.trailBurnNext<=enemy.trailBurnUntil+EPS && enemy.trailBurnNext<=g.elapsed+EPS) {
      enemy.trailBurnNext+=1;
      g.hitEnemy(enemy,4,false,true,"gold_qi_burn","fire");
    }
  }

  function status(g, e) {
    if(!enabled(g)||e.dead)return null;
    const m=e.trailMark, active=m?.activeUntil>g.elapsed+EPS, pending=m?.pendingUntil>g.elapsed+EPS;
    const burning=e.trailBurnUntil>g.elapsed+EPS;
    return {active, pending:pending ? m.pending : 0, stacks:active ? m.active : pending ? m.pending : 0,
      left:active ? m.activeUntil-g.elapsed : pending ? m.pendingUntil-g.elapsed : 0,burning};
  }

  function impact(g, shot, contact) {
    const face=Math.sign(shot.vx);
    const hitX=shot.x+(face>0?shot.w:0), y=shot.y+shot.h/2;
    if(shot.stage!==2){
      if(contact.wall)return;
      root.DaoBladeSword.gainMomentum(g);
      g.hitEnemy(contact.object,shot.damage,false,false,"gold_qi","metal",false,[hitX,y]);
      mark(g,contact.object,false);
      return;
    }
    const x=hitX-(contact.wall ? face*.01 : 0);
    const bands=[-1,1].map(dir=>ctrl().bladeBands(x,dir,y-40,y+40,72,g.platforms));
    const targets=g.enemies.filter(e=>!e.dead && bands.some(side=>ctrl().bladeContact(e,side)))
      .sort((a,b)=>Math.abs(center(a)-x)-Math.abs(center(b)-x) || String(a.id).localeCompare(String(b.id))).slice(0,5);
    if(targets.length)root.DaoBladeSword.gainMomentum(g);
    for(const e of targets){
      g.hitEnemy(e,shot.damage,false,false,"gold_qi","fire",false,[x,y],{phase:"fire"});
      mark(g,e,true);
    }
    g.bladeBursts.push({x,y,bands,at:g.elapsed});
    if(g.bladeBursts.length>4)g.bladeBursts.shift();
    g.emitBattleEvent("skill_detail",{action_id:"gold_qi",outcome:"trail_qi_burst",position:[x,y]});
  }

  function sample(g) {
    if (!enabled(g))return;
    const p=g.player, strike=p.qingfengStrike;
    if(!strike || p.slash<=0 || !["active","recovery"].includes(ctrl().phase(p)))return;
    const state=root.DaoBladeActions.createActionState(p);
    const grip=g.characterArt?.gripForState(state);
    const angle=(grip?.angle ?? (p.combo===2?-1.3:1.3)+state.progress*1.4)-Math.PI/2;
    const face=state.facing, handX=state.anchor.foot[0]+face*(grip?.offset[0] ?? 14);
    const handY=state.anchor.foot[1]+(grip?.offset[1] ?? -36);
    const id=p.attackId;
    const samples=g.bladeSamples;
    const prev=samples.at(-1);
    const x=handX+face*Math.cos(angle)*45, y=handY+Math.sin(angle)*45;
    const bands=ctrl().swordRegions(p,g.platforms);
    if(g.qingfengForging && strike.stage===4 && ctrl().phase(p)==="active" &&
       g.lastLuoyueVfx!==id){
      g.lastLuoyueVfx=id;
      if(!strike.forgeFireShare){
        (g.forgingEffects??=[]).push({bands,at:g.elapsed,kind:"luoyue",handY});
      }
    }
    const cutoff=wallEdge(g,x,y,handX);
    const clear=cutoff===x;
    const joins=clear && Boolean(prev?.clear&&prev.id===id&&prev.face===face&&
      Math.hypot(prev.handX-handX,prev.handY-handY)<36);
    if(prev?.id===id && Math.hypot(prev.x-cutoff,prev.y-y)<.85)return;
    samples.push({id,face,x:cutoff,y,handX,handY,angle,at:g.elapsed,life:LIFE[strike.stage-1],joins,clear,
      reach:bands.reduce((max,band)=>Math.max(max,band.reach),0), stage:strike.stage, folded:Boolean(strike.foldId), fire:Boolean(strike.forgeFireShare),forged:Boolean(strike.forgeId)});
    if(samples.length>32)samples.shift();
  }

  function wallEdge(g,x,y,hand) {
    for(const wall of g.platforms) {
      if(wall.collision!=="solid"||y<wall.y||y>=wall.y+wall.h)continue;
      if(x>hand && hand<=wall.x && x>wall.x)x=wall.x;
      if(x<hand && hand>=wall.x+wall.w && x<wall.x+wall.w)x=wall.x+wall.w;
    }
    return x;
  }

  function stroke(g,ctx,a,b,color,width,alpha) {
    ctx.globalAlpha=alpha;
    ctx.strokeStyle=color;
    ctx.lineWidth=width;
    ctx.beginPath();ctx.moveTo(Math.round(a.x),Math.round(a.y));
    const delta=Math.atan2(Math.sin(b.angle-a.angle),Math.cos(b.angle-a.angle));
    for(const t of [.33,.67,1]){
      const hand=a.handX+(b.handX-a.handX)*t;
      const theta=a.angle+delta*t;
      const y=a.handY+(b.handY-a.handY)*t+Math.sin(theta)*45;
      const x=wallEdge(g,hand+b.face*Math.cos(theta)*45,y,hand);
      ctx.lineTo(Math.round(x),Math.round(y));
    }
    ctx.stroke();
  }

  function pixelTrail(g,ctx,a,b,age) {
    const upgraded=g.qingfengForging;
    const life=upgraded?(b.folded?.16:[.095,.13,.16,.23][b.stage-1]):.08;
    if(age>=life)return;
    const width=upgraded?([2,4,5,9][b.stage-1]*(1-age/life)):2;
    const dx=b.x-a.x, dy=b.y-a.y;
    const steps=Math.max(1,Math.ceil(Math.max(Math.abs(dx),Math.abs(dy))/2));
    const hot=upgraded?Boolean(b.fire)||b.stage===4:b.forged||b.stage===4;
    for(let i=0;i<=steps;i++){
      const t=i/steps, y=Math.round(a.y+dy*t);
      const hand=a.handX+(b.handX-a.handX)*t;
      const x=Math.round(wallEdge(g,hand+b.face*Math.max(0,b.face*(a.x+dx*t-hand)),y,hand));
      if(b.face*(x-hand)<10)continue;
      if(hot){
        ctx.fillStyle=age<.04?"#ff823d":"#b14735";
        ctx.fillRect(x,y-Math.round(width),2,Math.max(2,Math.round(width*2)));
      }
      ctx.fillStyle=age<.04?"#fff2bc":"#ce9a57";
      ctx.fillRect(x,y,upgraded&&b.folded?4:2,2);
      if(upgraded && b.stage===3 && age<.085){
        ctx.fillStyle="#b98249";
        ctx.fillRect(x-b.face*2,y+4,2,1);
      }
    }
  }

  function clipBands(ctx,bands) {
    ctx.beginPath();
    for(const side of bands)for(const band of side)
      ctx.rect(band.origin-(band.face<0?band.reach:0),band.top,band.reach,band.bottom-band.top);
    ctx.clip();
  }

  function draw(g,ctx,decoration=true) {
    if(!enabled(g))return;
    ctx.save();
    for(let i=1;i<g.bladeSamples.length;i++){
      const a=g.bladeSamples[i-1], b=g.bladeSamples[i];
      if(!b.joins || !b.reach)continue;
      const age=g.elapsed-b.at, strength=Math.max(0,1-age/b.life);
      if(g.qingfengFlow){
        pixelTrail(g,ctx,a,b,age);
        if(decoration && g.qingfengForging && b.stage<4 && b.stage>1 &&
           g.bladeSamples[i+1]?.id!==b.id && age<.11){
          ctx.save();
          const left=b.face<0?b.x:b.handX+b.face*12;
          const right=b.face<0?b.handX+b.face*12:b.x;
          ctx.beginPath();ctx.rect(left,b.y-12,Math.max(0,right-left),24);ctx.clip();
          g.fx?.sprite(ctx,"qingfeng-gold",age/.11,b.x,b.y,b.face,.55);
          ctx.restore();
        }
        continue;
      }
      const width=[3,5,4,8][b.stage-1];
      if(b.forged || b.stage===4){
        const fade=Math.max(0,1-age/(b.forged?.24:b.life));
        if(fade){
          stroke(g,ctx,a,b,"#99352c",Math.max(1,(width+10)*fade),fade*.82);
          stroke(g,ctx,a,b,fade>.58?"#ff7038":"#c64a2e",Math.max(1,(width+5)*fade),fade*.94);
          if(fade>.32)stroke(g,ctx,a,b,"#ffac4d",Math.max(1,width*fade),fade*.96);
        }
      }
      if(strength){
        stroke(g,ctx,a,b,"#e9ac56",Math.max(1,width*strength),strength*.84);
        stroke(g,ctx,a,b,"#fff4d1",Math.max(1,2.5*strength),strength);
      }
    }
    for(const burst of g.bladeBursts){
      const age=g.elapsed-burst.at, fade=Math.max(0,1-age/.38);
      ctx.save();
      clipBands(ctx,burst.bands);
      ctx.globalAlpha=fade;
      const reach=Math.min(72,20+age*370);
      for(const direction of [-1,1]){
        ctx.beginPath();
        for(let i=0;i<=8;i++){
          const dx=i*reach/8, dy=Math.sin(i*Math.PI/8)*(16+age*36);
          const x=Math.round(burst.x+direction*dx), y=Math.round(burst.y-dy);
          if(i===0)ctx.moveTo(x,y);else ctx.lineTo(x,y);
        }
        ctx.strokeStyle="#ff9346";ctx.lineWidth=Math.max(1,5*fade);ctx.stroke();
      }
      for(let i=-5;i<=5;i++){
        const x=Math.round(burst.x+i*reach/5), h=Math.round(fade*(18+(Math.abs(i)*17)%22));
        if(h<2)continue;
        const lean=Math.sign(i)*Math.round(4+age*21);
        ctx.fillStyle=i%2?"#eb4e31":"#f57936";
        ctx.beginPath();ctx.moveTo(x-7,burst.y+5);ctx.lineTo(x+lean,burst.y-h);
        ctx.lineTo(x+lean+4,burst.y-h/2);ctx.lineTo(x+7,burst.y+5);ctx.closePath();ctx.fill();
        ctx.fillStyle="#fff2af";
        ctx.fillRect(x-2,burst.y-Math.round(h*.42),4,Math.round(h*.42)+3);
        if(i%2===0){
          ctx.fillStyle="#ffa14e";ctx.fillRect(x+lean,burst.y-h-5,3,3);
        }
      }
      ctx.restore();
    }
    ctx.restore();
  }

  function drawStatus(g,ctx,e) {
    const s=status(g,e);
    if(!s || (!s.stacks && !s.burning))return;
    const x=Math.round(center(e)), y=Math.round(e.y-30);
    ctx.save();
    if(s.stacks){
      ctx.fillStyle="#1b1921";ctx.fillRect(x-18,y-8,26,14);
      ctx.strokeStyle="#ffda7c";ctx.fillStyle="#db8f35";ctx.lineWidth=1;
      ctx.beginPath();ctx.moveTo(x-15,y-5);ctx.lineTo(x-5,y-5);ctx.lineTo(x-6,y+1);
      ctx.lineTo(x-10,y+4);ctx.lineTo(x-14,y+1);ctx.closePath();
      if(s.active)ctx.fill();
      ctx.stroke();ctx.fillStyle="#fff5cd";ctx.font="10px sans-serif";ctx.fillText(String(s.stacks),x-2,y+3);
    }
    if(s.burning){
      ctx.fillStyle="#311323";ctx.fillRect(x+9,y-8,13,14);
      ctx.fillStyle="#ff6342";ctx.fillRect(x+12,y-4,7,8);ctx.fillRect(x+15,y-7,3,5);
      ctx.fillStyle="#ffdc7b";ctx.fillRect(x+14,y,3,4);
    }
    ctx.restore();
  }

  const api={enabled,reset,cancel,begin,tick,view,snapshot,status,bonus,burn,impact,sample,draw,drawStatus,walls,clipBands};
  root.DaoBladeTrails=api;
  if(typeof module!=="undefined"&&module.exports)module.exports=api;
})(globalThis);
