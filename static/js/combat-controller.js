"use strict";
// Pure policy/physics helpers. The entity remains the only owner of timers.
(function(root){
  const freeze=v=>{if(v&&typeof v==="object"){Object.values(v).forEach(freeze);Object.freeze(v);}return v;};
  const config=freeze({version:2, jumpSpeed:500, gravity:1250, jumpCut:220,
    groundAccel:11, airAccel:8, friction:.001, jumpBuffer:.14,coyote:.11,
    guardCost:12,heavyCost:20,guardBreak:.45,regenDelay:.3,
    slash:[{duration:.28,cooldown:.32,range:82},{duration:.28,cooldown:.32,range:82},{duration:.36,cooldown:.47,range:104}],
    windup:.18,activeEnd:.78});
  const gold = freeze({ dashDuration:.15, dashSpeed:760, dashSafe:.09, dashCharges:3, dashRecovery:5,
    prebuffer:.09, followWindow:.18, qiRange:360, qiScale:.2, vulnerability:3, vulnerabilityBonus:.2,
    burnDuration:2, finisherScale:1.55 });
  const qingfeng = freeze({
    id:"qingfeng_v1", buffer:.045, linger:.130,
    forms:[
      {id:"zhaoxi", name:"照隙", windup:.045, active:.065, recovery:.110, range:86, bands:[[29,43]], targets:1, multiplier:1, push:48},
      {id:"huilan", name:"回澜", windup:.050, active:.080, recovery:.110, range:68, bands:[[15,54]], targets:2, multiplier:1.12, push:48},
      {id:"qifeng", name:"起锋", windup:.075, active:.095, recovery:.140, range:80, bands:[[15,43],[30,63]], targets:2, multiplier:1.22, push:48},
      {id:"luoyue", name:"淬锋落岳", windup:.150, active:.100, recovery:.185, range:104, bands:[[35,68],[12,50]], targets:2, multiplier:gold.finisherScale, push:105, finisher:true},
    ],
  });
  const qingfengFlow=freeze({
    id:"qingfeng_v2",
    forms:qingfeng.forms.map(form=>({...form,range:Math.round(form.range*12)/10,
      windup:form.finisher?.210:form.windup})),
  });
  const qingfengForging=freeze({id:"qingfeng_v3",forms:qingfengFlow.forms.map(form=>
    form.finisher?{...form,windup:.240}:form)});
  const swordGuard = freeze({id:"sword_guard_v1", perfect:.090, window:.220, miss:.120, light:.110,
    cooldown:1.5, refund:8, stagger:.240, retreatStep:.085, retreat:[12,16],
    riposte:{range:92, bands:[[16,60]], windup:.070, active:.075, recovery:.125, multiplier:gold.finisherScale}});
  const heldGuard=freeze({...swordGuard,id:"sword_guard_v2",riposte:{...swordGuard.riposte,windup:.055}});
  const EPS = 1e-8;
  const isDash = action => action === "dash" || action === "dash_back";
  const heavyBossMoves=new Set(["slash","slam","rock","thrust","pierce","wave","delayed_slash"]);

  function usesGoldAction(compiled, combatVersion) {
    return combatVersion === 3 && Boolean(compiled?.campaign) && compiled.cultivation_version === 1 &&
      compiled.element_pair?.[0] === "metal" && compiled.element_pair[1] === "fire" &&
      compiled.action_profile === "gold_fire_v1";
  }

  function usesQingfeng(compiled, combatVersion) {
    return usesGoldAction(compiled, combatVersion) && [qingfeng.id,qingfengFlow.id,qingfengForging.id].includes(compiled.normal_sword_profile);
  }

  function usesSwordGuard(compiled, combatVersion) {
    return usesGoldAction(compiled, combatVersion) && [swordGuard.id,heldGuard.id].includes(compiled.sword_guard_profile);
  }

  function guardResult(p, incoming) {
    const action=p.guardAction;
    if (action?.kind!=="ready" || incoming?.from!==action.facing || !incoming.instance) return null;
    const age=p.animTime-action.started;
    if (!p.heldSwordGuard && age>=swordGuard.window-EPS) return null;
    return !action.ordinary && age<swordGuard.perfect-EPS ? "perfect" : incoming.heavy ? "heavy" : "light";
  }

  function heavyEnemyAttack(enemy, move) {
    return move==="dash" || (enemy.variant==="crusher" && move==="slash") ||
      (enemy.kind==="boss" && heavyBossMoves.has(move));
  }

  function staggerVelocity(action, end, dt) {
    const age=end-action.started, start=age-dt, step=swordGuard.retreatStep;
    const distance=swordGuard.retreat.reduce((sum, stride, i)=>
      sum+stride*Math.max(0,Math.min(age,step*(i+1))-Math.max(start,step*i))/step,0);
    return -action.facing*distance/dt;
  }

  function guardCanvasGrip(p) {
    const action=p.guardAction, age=p.animTime-action.started;
    const progress=Math.max(0,Math.min(1,age/action.duration));
    const angle=action.kind==="riposte" ? age<swordGuard.riposte.windup ? -.65 : .75+1.3*progress
      : action.kind==="stagger" ? .25-.6*progress : .25+.62*progress;
    return {offset:[14,-35],angle};
  }

  function guardBladeContact(p, impact, pose=guardCanvasGrip(p)) {
    const facing=p.guardAction.facing;
    const base=[Math.round(p.x+p.w/2)+facing*pose.offset[0],Math.round(p.y+p.h)+pose.offset[1]];
    const axis=[facing*Math.sin(pose.angle),-Math.cos(pose.angle)];
    const point=impact || [base[0]+facing*20,base[1]-16];
    const along=Math.max(8,Math.min(51,(point[0]-base[0])*axis[0]+(point[1]-base[1])*axis[1]));
    return [base[0]+along*axis[0],base[1]+along*axis[1]];
  }

  function usesQingfengFlow(compiled, combatVersion) {
    return usesQingfeng(compiled,combatVersion) && [qingfengFlow.id,qingfengForging.id].includes(compiled.normal_sword_profile);
  }

  function formFor(p) {
    return p.qingfengStrike?.form ?? qingfeng.forms[p.qingfengStrike?.stage-1] ?? null;
  }

  function clearQingfengChain(g) {
    g.qingfengChain=null;
    if (g.intents.slash?.qingfengLink) delete g.intents.slash;
  }

  function swordRegions(p, platforms, form=formFor(p), face=p.qingfengStrike?.facing) {
    if (!form) return [];
    const origin=p.x+(face>0 ? p.w : 0), foot=p.y+p.h;
    const elapsed=p.slashDuration-p.slash;
    const second=form.bands.length>1 && elapsed>=form.windup+form.active/2-EPS;
    const [low,high]=form.bands[second?1:0];
    const top=foot-high, bottom=foot-low;
    return bladeBands(origin,face,top,bottom,form.range,platforms);
  }

  function bladeBands(origin, face, top, bottom, range, platforms) {
    const walls=[];
    for (const wall of platforms) {
      if (wall.collision!=="solid" || wall.y>=bottom || wall.y+wall.h<=top) continue;
      const far=face>0 ? wall.x+wall.w-origin : origin-wall.x;
      const near=face>0 ? wall.x-origin : origin-wall.x-wall.w;
      if (far<=EPS || near>range) continue;
      walls.push({reach:Math.max(0,near), top:Math.max(wall.y,top), bottom:Math.min(wall.y+wall.h,bottom)});
    }
    // An obstacle clips only the portion of the blade's height that it occupies.
    const edges=[...new Set([top,bottom,...walls.flatMap(wall=>[wall.top,wall.bottom])])].sort((a,b)=>a-b);
    return edges.slice(1).map((end,i)=>{
      const start=edges[i];
      const blockers=walls.filter(wall=>wall.top<end && wall.bottom>start);
      return {origin, face, top:start, bottom:end, reach:Math.min(range,...blockers.map(wall=>wall.reach)),
        blocked:blockers.length>0};
    });
  }

  function bladeContact(enemy, regions) {
    const {origin,face}=regions[0];
    const far=face>0 ? enemy.x+enemy.w-origin : origin-enemy.x;
    if (far<=0) return null;
    const distance=Math.max(0,face>0 ? enemy.x-origin : origin-enemy.x-enemy.w);
    const region=regions.find(band=>enemy.y<band.bottom && enemy.y+enemy.h>band.top &&
      (band.blocked ? distance<band.reach-EPS : distance<=band.reach+EPS));
    if (!region) return null;
    return {enemy,distance,position:[origin+face*distance,
      (Math.max(enemy.y,region.top)+Math.min(enemy.y+enemy.h,region.bottom))/2]};
  }

  function riposteContact(p, platforms, target, facing) {
    if (!target || target.dead || (target.x+target.w/2-p.x-p.w/2)*facing<=0) return null;
    return bladeContact(target,swordRegions(p,platforms,(p.heldSwordGuard?heldGuard:swordGuard).riposte,facing));
  }

  function swordContacts(p, platforms, enemies) {
    const form=formFor(p), strike=p.qingfengStrike;
    if (!form || strike.hits.size>=form.targets) return [];
    const regions=swordRegions(p,platforms,form);
    const contacts=[];
    for (const enemy of enemies) {
      if (enemy.dead || strike.hits.has(enemy.id)) continue;
      const contact=bladeContact(enemy,regions);
      if (contact) contacts.push(contact);
    }
    return contacts.sort((a,b)=>a.distance-b.distance || (String(a.enemy.id)<String(b.enemy.id)?-1:Number(a.enemy.id!==b.enemy.id)))
      .slice(0,form.targets-strike.hits.size);
  }

  function advanceDashCharges(p, dt) {
    if (p.dashCharges >= gold.dashCharges) return;
    p.dashRefill -= dt;
    while (p.dashRefill <= 1e-8 && p.dashCharges < gold.dashCharges) {
      p.dashCharges++;
      p.dashRefill = p.dashCharges === gold.dashCharges ? 0 : p.dashRefill + gold.dashRecovery;
    }
  }

  function firstContact(shot, travel, walls, enemies) {
    // Earliest contact along a horizontal sweep. Walls win a tie, with stable enemy ordering.
    const direction = Math.sign(travel) || Math.sign(shot.vx);
    const distance = Math.abs(travel);
    let first = null;
    for (const [objects, wall] of [[walls, true], [enemies, false]]) {
      for (const object of objects) {
        if (object.dead || shot.y >= object.y + object.h || shot.y + shot.h <= object.y) continue;
        if (direction > 0 && object.x + object.w <= shot.x || direction < 0 && object.x >= shot.x + shot.w) continue;
        const offset = Math.max(0, direction > 0 ? object.x - shot.x - shot.w : shot.x - object.x - object.w);
        if (offset > distance) continue;
        if (!first || offset < first.offset || (offset === first.offset && !wall && !first.wall &&
            String(object.id) < String(first.object.id))) first = { object, wall, offset };
      }
    }
    return first;
  }

  function applyGoldBurn(enemy, duration) {
    if (!(enemy.labBurn > 0)) {
      enemy.labBurnTick = 1;
      enemy.fireBrandMark = duration;
    } else enemy.fireBrandMark = Math.max(enemy.fireBrandMark || 0, duration);
    enemy.labBurn = Math.max(enemy.labBurn || 0, duration);
  }

  function phase(p){
    if (p.slash<=0) return "none";
    const form=formFor(p);
    if (form) {
      const elapsed=p.slashDuration-p.slash;
      return elapsed<form.windup-EPS ? "windup" : elapsed<form.windup+form.active-EPS ? "active" : "recovery";
    }
    const n=1-p.slash/(p.slashDuration||.28);
    return n<=config.windup?"windup":n<config.activeEnd?"active":"recovery";
  }
  function permit(p,action){
    if(p.hp<=0)return {status:"rejected",reason:"dead"};
    if(action==="dash_back" && p.frontDashOnly)return {status:"rejected",reason:"disabled"};
    if(p.basicAction)return {status:"buffered",reason:"basic_action"};
    if(p.guardAction)return {status:"rejected",reason:"guard_action"};
    if(action==="block" && p.animTime+EPS < p.guardReadyAt)return {status:"rejected",reason:"guard_cooldown"};
    if(action==="dash_back"&&!p.goldAction)return {status:"rejected",reason:"disabled"};
    if(p.goldAction&&isDash(action)&&p.dashCharges<=0)return {status:"rejected",reason:"empty"};
    if(p.goldAction&&action==="slash"&&p.dash>0&&(p.dashKind==="back"||p.dash>gold.prebuffer+1e-8))
      return {status:"rejected",reason:"dash_window"};
    if(p.hurt>0||p.guardBreak>0)return {status:"buffered",reason:"hurt"};
    if(p.swordArrayOpen && !isDash(action))return {status:"buffered",reason:"sword_array"};
    const retreatDefend=(action==="block"||isDash(action)) && p.retreatDefendAt!==undefined &&
      p.qiCast<=p.retreatDefendAt+EPS;
    if(p.dash>0||(p.qiCast>0&&!retreatDefend))return {status:"buffered",reason:"committed"};
    const form=formFor(p);
    const canDefend=(action==="block"||isDash(action)) && (form ? !form.finisher : p.combo!==3);
    if(p.slash>0 && !(canDefend&&phase(p)==="recovery"))
      return {status:"buffered",reason:"slash_"+phase(p)};
    if(action==="slash"&&p.slashCooldown>0)return {status:"buffered",reason:"cooldown"};
    if(isDash(action)&&p.dashCooldown>0)return {status:"buffered",reason:"cooldown"};
    if(action==="qi"&&p.trailQiCharges===0)return {status:"rejected",reason:"resource"};
    if(action==="qi"&&p.trailQiCharges===undefined&&p.qi<(p.swordQiCost??20))return {status:"rejected",reason:"resource"};
    if(action==="qi"&&p.trailQiCharges===undefined&&p.qiCooldown>0)return {status:"buffered",reason:"cooldown"};
    return {status:"accepted",reason:"ready"};
  }
  const skillActions=["dao","dao2","dao3","ultimate"];
  const order=["dash","dash_back","block",...skillActions.slice().reverse(),"qi","slash"];
  const isSkill=action=>skillActions.includes(action);
  function enqueue(g,action,pointerId){
    if(["down","left","right"].includes(action))return;
    const p=g.player;
    if(action==="dash_back" && p.frontDashOnly)return {status:"rejected",reason:"disabled"};
    const frontDash=p.frontDashOnly && action==="dash"
      ? {face:Number(g.keys.has("right"))-Number(g.keys.has("left")) || p.face,pointerId} : null;
    const guard=p.guardAction;
    if(guard){
      if(guard.kind==="stagger" && frontDash){
        if(p.dashCharges<=0)return {status:"rejected",reason:"empty"};
        if(p.hurt>0 || p.hp<=0)return {status:"rejected",reason:"guard_action"};
        guard.frontDash ??= frontDash;
        return {status:"buffered",reason:"stagger"};
      }
      if(guard.kind==="stagger" && action==="dash_back" && g.player.dashCharges>0){
        guard.backstep=true;
        return {status:"buffered",reason:"stagger"};
      }
      return {status:"rejected",reason:"guard_action"};
    }
    if(action==="jump"){g.player.jumpBuffer=config.jumpBuffer;g.player.jumpReleased=!g.keys.has("jump");return;}
    const slot = skillActions.indexOf(action);
    const basic = g.lab?.skills?.[slot]?.mechanic;
    const basics = root.DaoBladeGoldBasics;
    if (basics?.mode(g) && ["swallow_return","thunder_cross"].includes(basic) && g.player.basicAction?.skill.mechanic === basic)
      return {status:"rejected",reason:"recast_not_ready"};
    const state=permit(g.player,action);
    if(g.swordGuard && action==="block" && state.status!=="accepted")return state;
    if(state.reason==="dead" || (state.status==="rejected" && (g.goldAction || action==="dash_back")))return state;
    const key=isSkill(action)?"skill":isDash(action)?"dash":action;
    let remaining=action==="slash"?.2:.18;
    let qingfengLink=null;
    if(action==="slash" && g.qingfeng && g.player.onGround && !g.keys.has("down")) {
      const p=g.player, form=formFor(p), chain=g.qingfengChain;
      if(p.slash>0 && form) {
        const opens=form.windup+form.active-qingfeng.buffer;
        if(form.finisher || !chain || p.slashDuration-p.slash < opens-EPS)
          return {status:"rejected",reason:"qingfeng_window"};
      }
      if (chain && g.elapsed<=chain.until+EPS) {
        qingfengLink=chain;
        remaining=Math.max(remaining,chain.until-g.elapsed+EPS);
      }
    }
    g.intents[key]={action,time:g.elapsed,remaining,ordinary:action==="block"&&state.status!=="accepted",
      ...(qingfengLink && {qingfengLink}), ...(frontDash && {frontDash}), pointerId};
    if(g.combatVersion===3&&action==="dao2"&&g.swordWindow)g.intents[key].remaining=Math.max(.18,g.player.qiCast+.03);
    if(action!=="block"){g.player.guardRecovery=false;g.guardInput=0;if(g.intents.block?.time<g.elapsed-1e-8)delete g.intents.block;}
    return state;
  }
  function consume(g,dt){
    const p=g.player;
    for(const [key,v] of Object.entries(g.intents)){
      v.remaining-=dt;
      if(v.action==="block" && !g.swordGuard){
        if(!g.keys.has("block")){delete g.intents[key];continue;}
      }else if(v.remaining < -1e-8){delete g.intents[key];continue;}
    }
    for(const action of order){
      const key=isSkill(action)?"skill":isDash(action)?"dash":action, request=g.intents[key];
      if(!request||request.action!==action)continue;
      if (request.qingfengLink && (!p.onGround || g.qingfengChain!==request.qingfengLink ||
           g.elapsed>request.qingfengLink.until+1/120+EPS)) {
        delete g.intents[key];
        continue;
      }
      const result=permit(p,action);g.lastActionResult={action,...result};
      if(result.status==="rejected"){delete g.intents[key];continue;}
      if(result.status!=="accepted"){
        if(action==="block"){
          if(g.swordGuard)delete g.intents[key];
          else request.ordinary=true;
        }
        continue;
      }
      if(isSkill(action)){
        const slot=skillActions.indexOf(action), skill=g.lab?.skills?.[slot];
        const second = root.DaoBladeGoldBasics?.recast(g, slot);
        if (skill?.mechanic && root.DaoBladeGoldBasics?.mode(g) && !p.onGround &&
            !root.DaoBladeGoldBasics.canUseAir(g,skill)) {
          delete g.intents[key];g.lastActionResult={action,status:"rejected",reason:"ground_required"};continue;
        }
        const insufficient=!second && (slot===3 ? p.swordMomentum<100 : p.qi<skill?.cost);
        if(!skill||insufficient){delete g.intents[key];g.lastActionResult={action,status:"rejected",reason:"resource_or_disabled"};continue;}
        if(!second && p.skillCooldowns[slot]>0)continue;
      }
      delete g.intents[key];
      if(g.combatVersion===3&&isSkill(action))g.swordIntentAt=request.time;
      if(p.slash>0){p.slash=0;p.queuedSlash=0;g.emitBattleEvent("action_cancelled",{action_id:"slash",phase:"recovery"});}
      if(g.qingfeng && action!=="slash")clearQingfengChain(g);
      if (g.goldAction && action !== "qi") {
        g.goldQiRequest = null;
        g.goldShot = null;
        if (action !== "slash") g.goldFollow = null;
      }
      if(g.combatVersion===3&&(action==="block"||action==="slash"||isDash(action)))root.DaoBladeSword.cancel(g,false,isDash(action)?"dash":"");
      if(action==="block"){
        g.beginBlock(request.ordinary,request.time);
        if(g.swordGuard)g.intents={};
        else {delete g.intents.slash;delete g.intents.skill;}
        return;
      }
      p.blocking=false;p.parryArmed=0;
      // Only one combat action is accepted per simulation tick. Discard lower-priority
      // simultaneous requests, rather than unexpectedly executing them after a dash.
      g.intents={};
      if(action==="slash")g.beginSlash(request.qingfengLink);
      else if(isDash(action))g.dash(action==="dash_back"?"back":"front",request.frontDash?.face);
      else if(action==="qi"){
        if(g.bladeTrails)root.DaoBladeTrails.begin(g,request.pointerId);
        else g.swordQi();
      }
      else g.daoSkill(skillActions.indexOf(action));
      return;
    }
  }
  function releaseJump(p){p.jumpReleased=true;if(p.vy < -config.jumpCut)p.vy=-config.jumpCut;}
  function rects(a,b){return a.x<b.x+b.w&&a.x+a.w>b.x&&a.y<b.y+b.h&&a.y+a.h>b.y;}
  function physics(p,platforms,dt,width){
    const solids=platforms.filter(s=>s.collision==="solid"||s.collision==="floor").sort((a,b)=>p.vx>=0?a.x-b.x:b.x-a.x);
    const oldX=p.x, oldY=p.y;
    p.x=Math.max(0,Math.min(width-p.w,p.x+p.vx*dt));
    for(const s of solids)if(p.y<s.y+s.h&&p.y+p.h>s.y){
      if(p.vx>0&&oldX+p.w<=s.x+.01&&p.x+p.w>=s.x)p.x=s.x-p.w;
      else if(p.vx<0&&oldX>=s.x+s.w-.01&&p.x<=s.x+s.w)p.x=s.x+s.w;
      else continue;
      p.vx=0;
    }
    p.y+=p.vy*dt;p.onGround=false;
    for(const s of platforms){
      if(s.collision==="decor"||s.id===p.dropPlatform)continue;
      if(p.x+p.w<=s.x||p.x>=s.x+s.w)continue;
      if(p.vy>=0&&oldY+p.h<=s.y+.01&&p.y+p.h>=s.y){
        p.y=s.y-p.h;p.vy=0;p.onGround=true;p.jumpCount=0;p.groundPlatform=s.id;
      }else if((s.collision==="solid"||s.collision==="floor")&&p.vy<0&&oldY>=s.y+s.h-.01&&p.y<=s.y+s.h){
        p.y=s.y+s.h;p.vy=0;
      }
    }
    if(p.dropPlatform){const s=platforms.find(s=>s.id===p.dropPlatform);if(!s||p.y>=s.y+s.h)p.dropPlatform=null;}
    if(!p.onGround)p.groundPlatform=null;
  }
  function drop(p,platforms){
    const s=platforms.find(s=>s.id===p.groundPlatform);
    if(!s||s.collision!=="oneway")return false;
    p.dropPlatform=s.id;p.onGround=false;p.coyote=0;p.jumpBuffer=0;p.vy=60;p.y+=2;return true;
  }
  const api=freeze({config,gold,qingfeng,qingfengFlow,qingfengForging,swordGuard,heldGuard,usesGoldAction,usesQingfeng,usesQingfengFlow,usesSwordGuard,guardResult,heavyEnemyAttack,staggerVelocity,guardCanvasGrip,guardBladeContact,riposteContact,formFor,bladeBands,bladeContact,swordRegions,swordContacts,clearQingfengChain,advanceDashCharges,firstContact,applyGoldBurn,skillActions,phase,permit,enqueue,consume,releaseJump,physics,drop,rects});
  root.DaoBladeController=api;
  if(typeof module!=="undefined"&&module.exports)module.exports=api;
})(typeof globalThis!=="undefined"?globalThis:window);
