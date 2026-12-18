"use strict";
// Version-three actions. Timers belong to BattleGame; rendering only reads them.
(function(root){
  const basics = root.DaoBladeGoldBasics || (typeof module !== "undefined" ? require("./gold-fire-basics.js") : null);
  const center=e=>e.x+e.w/2;
  const CAST_WINDUP = .12;
  const RETREAT_STEP_START = .025;
  const RANGE_EPSILON = .000001;
  const LI_RELEASE_POSE = .055;
  const WOOD_MARK_DURATION = 4;
  const BURNING_BRANCH_DURATION = 2;
  const usesV1 = g => g.lab?.gold_fire_skill_profile === "gold_fire_skills_v1";
  const soloLi = (g, cast) => cast?.slot === 0 && cast.skill.id === "li" && !g.lab.combo;

  const woodFireEnabled = g => Boolean(g.woodMarks && g.lab.skills[0]?.id === "zhen" && g.lab.skills[1]?.id === "li");
  const liPoseCast = (g, cast) => cast?.skill.id === "fire_brand" || soloLi(g, cast)
    || (cast?.slot === 1 && cast.skill.id === "li" && woodFireEnabled(g));

  // 从现有施法与释放记录投影动作阶段，绘制不持有计时器。
  function liAction(g) {
    const p = g.player;
    if (p.swordPose !== "li" || p.qiCast <= 0) return null;
    const cast=g.swordCast;
    if (liPoseCast(g,cast)) {
      return {liPhase:"windup",liProgress:1-cast.remaining/(cast.startup ?? CAST_WINDUP),
        ...(cast.v1 && {liFacing:cast.face})};
    }
    const released = g.swordEffects?.find(effect => effect.kind === "li_release");
    if (!released) return null;
    const active = released.active ?? LI_RELEASE_POSE;
    if (released.elapsed < active) {
      return {liPhase:"release", liProgress:released.elapsed / active, liFacing:released.face};
    }
    return {liPhase:"recovery", liProgress:1 - p.qiCast / (released.recovery ?? (p.castDuration - CAST_WINDUP - LI_RELEASE_POSE)),
      ...(released.v1 && {liFacing:released.face})};
  }
  function cultivationAction(g) {
    const p = g.player;
    const id = p.swordPose;
    if (g.swordArray && p.onGround && Math.abs(p.vx)<=35) {
      const {started,skill,face}=g.swordArray;
      return {poseClip:"goldArrayHold",poseProgress:(g.elapsed-started-skill.startup)/
        (skill.recall_open-skill.startup),poseFacing:face};
    }
    if (g.lab?.cultivation_version !== 1 || p.qiCast <= 0 || !id || id === "li") return null;
    const cast = g.swordCast;
    if (cast?.skill.id === id) {
      const progress=1-cast.remaining/(cast.startup ?? CAST_WINDUP);
      const view={castPhase:"windup",castProgress:progress,
        castFacing:cast.v1 || id==="retreat_slash" ? cast.face : p.face};
      if(cast.v1 && id==="metal_thrust") view.poseClip="goldSkillThrust";
      if(cast.v1 && id==="retreat_slash") {
        view.poseClip=cast.retreatBlocked?"goldRetreatBrace":"goldSkillRetreat";
        view.poseProgress=cast.retreatMoved/cast.skill.retreat_distance;
      }
      if(cast.array) view.poseClip="goldArrayGather";
      return view;
    }
    const released = g.swordEffects?.findLast(effect => effect.skillId === id);
    if (!released) return null;
    const view=released.elapsed<released.active
      ? {castPhase:"release",castProgress:released.elapsed/released.active,castFacing:released.face}
      : {castPhase:"recovery",castProgress:1-p.qiCast/(released.recovery ?? (p.castDuration-CAST_WINDUP-LI_RELEASE_POSE)),
        castFacing:released.face};
    if (released.v1) view.poseClip={
      metal_thrust:"goldSkillThrust",retreat_slash:"goldSkillRetreat",sword_ultimate:"goldArrayRecall",
    }[id];
    return view;
  }
  function clear(g){
    g.swordWindow=null;g.swordCast=null;g.swordShield=null;g.swordCharge=null;
    g.swordEffects=[];g.swordStrike=null;g.swordArray=null;g.skillNotice=null;
    if(g.player){g.player.swordPose=null;g.player.swordCharging=false;delete g.player.swordArrayOpen;}
  }
  function cancel(g, preserveArray=false, cause=""){
    if(preserveArray && (g.swordArray || g.swordCast?.array)){
      if(g.swordArray) g.swordArray.requested=false;
      return;
    }
    if(g.swordArray || g.swordCast?.array){
      const array=g.swordArray;
      if(array) arrayDetail(g,"array_cancelled",array);
      if(cause) notice(g, cause==="hurt"
        ? (array ? "受击撤阵 · 剑势已消耗" : "聚剑受击 · 保留剑势")
        : "闪避撤阵 · 剑势已消耗");
      g.swordArray=null;
      delete g.player.swordArrayOpen;
      g.player.qiCast=0;
    }
    if(g.swordStrike)g.player.slash=0;
    g.swordWindow=null;g.swordCharge=null;g.swordCast=null;g.swordStrike=null;g.swordRelease=false;
    g.player.swordCharging=false;g.player.swordPose=null;
    if(g.player.retreatDefendAt!==undefined){
      delete g.player.retreatDefendAt;
      g.player.qiCast=0;
    }
  }
  function arm(g,target,before){
    if(!g.lab.combo)return;
    g.swordWindow={remaining:1,opened:g.elapsed,target:target?{x:center(target),y:target.y+target.h/2,id:target.id}:null,before,face:g.player.face};
  }
  function hit(g,e,damage,element,seen,control){
    if(e.dead||seen.has(e.id))return false;
    seen.add(e.id);g.hitEnemy(e,damage,false,false,"sword_combo",element);
    if(!e.dead&&control==="slow")e.slow=Math.max(e.slow,e.kind==="boss"?.8:2);
    if(!e.dead&&control==="interrupt"&&e.kind!=="boss"){
      e.attackState="idle";e.attackTimer=0;e.attackCd=Math.max(e.attackCd,.6);
    }
    return true;
  }
  function area(g,x,y,w,h,damage,element,seen=new Set(),control){
    let count=0;
    for(const e of g.enemies)if(g.overlap(x,y,w,h,e.x,e.y,e.w,e.h)&&hit(g,e,damage,element,seen,control))count++;
    return count;
  }
  function effect(g,spec){
    (g.swordEffects??=[]).push({...spec,elapsed:0,hit:new Set(),done:false});
  }
  function shift(g,distance,safe,horizontalOnly=false){
    const p=g.player,step=Math.sign(distance)*6;
    let left=Math.abs(distance);
    while(left>0){
      const move=Math.sign(step)*Math.min(6,left),next=p.x+move;
      if(safe&&p.onGround&&!g.platforms.some(s=>s.y>=p.y+p.h-8&&s.y<=p.y+p.h+12&&next+p.w/2>=s.x&&next+p.w/2<=s.x+s.w))break;
      const old=p.x,vx=p.vx,vy=p.vy,onGround=p.onGround;
      p.vx=move/.008;
      if(horizontalOnly)p.vy=0;
      root.DaoBladeController.physics(p,g.platforms,.008,g.worldWidth);p.vx=vx;
      if(horizontalOnly&&!onGround)p.vy=vy;
      left-=Math.abs(move);if(Math.abs(p.x-old)<.1)break;
    }
  }
  function stepRetreat(g, cast) {
    if (cast.retreatBlocked) return;
    const p = g.player;
    const progress = Math.min(1, Math.max(0, 1 - cast.remaining / (cast.startup - RETREAT_STEP_START)));
    const due = progress * (cast.skill.retreat_distance ?? 72) - cast.retreatMoved;
    if (due <= RANGE_EPSILON) return;
    const x = p.x;
    const grounded = p.onGround;
    shift(g, -cast.face * due, true, true);
    const moved = Math.max(0, (x - p.x) * cast.face);
    cast.retreatMoved += moved;
    cast.retreatBlocked = moved < due - RANGE_EPSILON;
    if(cast.v1 && !cast.retreatStepSound && moved>RANGE_EPSILON){
      cast.retreatStepSound=true;
      g.emitBattleEvent("skill_detail",{action_id:cast.skill.id,outcome:"retreat_step",phase:"windup"});
    }
    if(cast.v1 && cast.retreatBlocked)
      g.emitBattleEvent("skill_detail",{action_id:cast.skill.id,outcome:"retreat_wall",phase:"windup"});
    if (grounded && Math.floor(cast.retreatMoved / 14) > Math.floor((cast.retreatMoved - moved) / 14)) {
      effect(g, {kind:"retreat_dust", x:x + p.w / 2, y:p.y + p.h, face:cast.face, duration:.22});
    }
  }

  function castBands(g, x, y, face, skill) {
    return root.DaoBladeController.bladeBands(x, face, y-skill.vertical_reach,
      y+skill.vertical_reach, skill.range, g.platforms);
  }

  function reaches(bands, y, distance) {
    const heightBands = bands.filter(band => y >= band.top-RANGE_EPSILON && y <= band.bottom+RANGE_EPSILON);
    return heightBands.length > 0 && heightBands.every(band => band.blocked
      ? distance < band.reach-RANGE_EPSILON : distance <= band.reach+RANGE_EPSILON);
  }

  function centerReach(bands, y) {
    return Math.min(...bands.filter(band => band.top <= y && band.bottom >= y).map(band => band.reach));
  }

  function castTargets(g, x, y, face, skill, bands) {
    const verticalReach = skill.vertical_reach ?? 105;
    const tolerance = skill.vertical_reach ? RANGE_EPSILON : 0;
    return g.enemies.filter(enemy => {
      const distance = (center(enemy)-x)*face;
      return !enemy.dead && distance >= -tolerance && distance <= skill.range+tolerance
        && Math.abs(enemy.y+enemy.h/2-y) <= verticalReach+tolerance
        && (!bands || reaches(bands,enemy.y+enemy.h/2,distance));
    }).sort((a,b) => Math.abs(center(a)-x)-Math.abs(center(b)-x)
      || String(a.id).localeCompare(String(b.id),"en")).slice(0,skill.max_targets);
  }

  function notice(g, text) {
    g.skillNotice={text,until:g.elapsed+.8};
  }

  // 正式试炼和演武共享当前模拟时刻，不用浏览器计时判断收剑。
  function cues(g, labels) {
    if (!usesV1(g) || g.finished) return null;
    const {player:p,swordArray:array,swordCast:cast}=g;
    if (array) {
      const age=g.elapsed-array.started;
      const remaining=Math.max(0,array.skill.recall_auto-age);
      const ready=array.ready;
      return {text:ready ? labels.recall+" 收剑 · "+remaining.toFixed(2)+"s 后自动"
        : "阵线已定 · "+Math.max(0,array.skill.recall_open-age).toFixed(2)+"s 后可收",
        button:ready?"收":null, progress:remaining/(array.skill.recall_auto-array.startup)};
    }
    if (cast?.array) return {text:"聚剑 · 布阵时消耗100剑势",button:null};
    if (p.retreatDefendAt!==undefined && p.qiCast>0 && p.qiCast<=p.retreatDefendAt+RANGE_EPSILON) {
      return {text:labels.defend+" 可转防",button:null};
    }
    const basicCue = basics?.cue(g, labels);
    if (basicCue) return basicCue;
    if (g.skillNotice?.until>g.elapsed) return {text:g.skillNotice.text,button:null};
    return null;
  }

  function arrayDetail(g, outcome, array) {
    g.emitBattleEvent("skill_detail",{action_id:"sword_ultimate",outcome,
      position:array ? [array.x,array.y] : [center(g.player),g.player.y+g.player.h/2]});
  }

  function requestRecall(g) {
    const array=g.swordArray;
    if(!array) return Boolean(g.swordCast?.array);
    if(g.elapsed-array.started >= array.skill.recall_buffer-RANGE_EPSILON) array.requested=true;
    return true;
  }

  function deployArray(g, cast) {
    const p=g.player, x=center(p), y=p.y+p.h/2;
    g.swordCast=null;
    p.swordMomentum=0;
    p.qiCast=0;
    p.swordPose=null;
    p.swordArrayOpen=true;
    g.swordArray={...cast,x,y,bands:castBands(g,x,y,cast.face,cast.skill),requested:false,ready:false};
    arrayDetail(g,"array_deployed",g.swordArray);
  }

  function recallArray(g, array) {
    const {skill,x,y,face,bands}=array, p=g.player;
    g.swordArray=null;
    delete p.swordArrayOpen;
    p.qiCast=p.castDuration=array.active+array.recovery;
    p.swordPose=p.skillPose=skill.id;
    g.emitBattleEvent("skill_released",{action_id:skill.id,phase:"release",element:skill.element,position:[x,y],outcome:"gold_fire_v1"});
    let paid=false, count=0;
    for(const enemy of castTargets(g,x,y,face,skill,bands)){
      if(g.finished) break;
      const impact=[center(enemy),enemy.y+enemy.h/2];
      g.hitEnemy(enemy,skill.damage,false,false,"journey_"+skill.id,skill.element,false,impact);
      if(!paid) paid=cashFireBrand(g,enemy,2,skill.id);
      count++;
    }
    arrayDetail(g,count ? "array_hit" : "array_missed",array);
    notice(g,count ? "收剑 · 命中 "+count+" 个目标" : (g.palace?"剑归鞘":"收剑 · 阵内无目标"));
    effect(g,{kind:"array_recall",skillId:skill.id,x,y,face:p.face,array,
      v1:true,active:array.active,recovery:array.recovery,duration:array.active+array.recovery});
  }

  function fireBrandPayout(g, enemy, maxTicks) {
    if (enemy.dead || !(enemy.labBurn > 0) || !(enemy.fireBrandUntil > g.elapsed)) return 0;
    const future = Math.min(enemy.labBurn, enemy.fireBrandUntil-g.elapsed);
    const next = enemy.labBurnTick;
    if (next <= RANGE_EPSILON || next > future+RANGE_EPSILON) return 0;
    return Math.min(maxTicks,1+Math.floor(future-next+RANGE_EPSILON));
  }

  function cashFireBrand(g, enemy, maxTicks, source) {
    const count = fireBrandPayout(g, enemy, maxTicks);
    if (!count) return false;
    enemy.labBurnTick += count;
    delete enemy.fireBrandUntil;
    delete enemy.fireBrandDuration;
    const position = [center(enemy),enemy.y+enemy.h/2];
    g.hitEnemy(enemy,g.lab.skill.burn_damage*count,false,true,"fire_brand_cashout","fire",false,position);
    g.emitBattleEvent("skill_detail",{action_id:source,outcome:"fire_brand_cashout",target_id:enemy.id,
      phase:"impact",amount:count,position});
    effect(g,{kind:"brand_sparks",x:position[0],y:position[1],color:"#ffab55",duration:.19});
    return true;
  }

  function skillGrip(g, poseClip, face) {
    const view=root.DaoBladeActions?.createActionState(g.player,{
      castPhase:"release",castProgress:0,castFacing:face,poseClip,
    });
    return g.characterArt?.gripForState?.(view)?.offset;
  }

  function cultivationCast(g, cast) {
    const p = g.player;
    const { skill } = cast;
    const isUltimate = skill.id === "sword_ultimate";
    const x = center(p), y = p.y + p.h / 2;
    const face = cast.v1 || skill.id === "retreat_slash" ? cast.face : p.face;
    const bands = cast.v1 ? castBands(g, x, y, face, skill) : null;
    if (isUltimate) p.swordMomentum = 0;
    g.emitBattleEvent("skill_released", {action_id:skill.id, phase:"release", element:skill.element, position:[x,y],
      outcome:cast.v1 ? "gold_fire_v1" : null});
    if (skill.retreat_first) g.emitBattleEvent("skill_detail", {action_id:skill.id,
      outcome:cast.retreatBlocked ? "retreat_blocked" : "retreat", amount:cast.retreatMoved, position:[x,y]});
    const distanceTo = enemy => (center(enemy) - x) * face;
    const tolerance = skill.vertical_reach ? RANGE_EPSILON : 0;
    const targets = castTargets(g,x,y,face,skill,bands);
    let hitTarget = false, tipImpact = null;
    for (const enemy of targets) {
      if (g.finished) break;
      const tip = skill.tip_bonus && !tipImpact && distanceTo(enemy) >=
        (cast.v1 ? skill.tip_distance : skill.range * skill.tip_start) - tolerance;
      g.hitEnemy(enemy, skill.damage + (tip ? skill.tip_bonus : 0), false, false, "journey_" + skill.id, skill.element);
      hitTarget = true;
      if (tip) {
        tipImpact = [center(enemy), enemy.y + enemy.h / 2];
        g.emitBattleEvent("skill_detail", {action_id:skill.id, outcome:"tip_hit", target_id:enemy.id,
          amount:skill.tip_bonus, position:tipImpact, phase:cast.v1 ? "gold_fire_v1" : null});
        if (cast.v1) cashFireBrand(g,enemy,1,skill.id);
      }
      if (skill.id === "fire_brand" && !enemy.dead) {
        if (g.goldAction) root.DaoBladeController.applyGoldBurn(enemy,skill.burn_duration);
        else {
          enemy.labBurn = skill.burn_duration;
          enemy.labBurnTick = 1;
        }
        if (skill.max_targets === 1) {
          if(!g.goldAction) enemy.fireBrandMark = skill.burn_duration;
          if(cast.v1){
            enemy.fireBrandDuration=skill.burn_duration;
            enemy.fireBrandUntil=g.elapsed+skill.burn_duration;
          }
          g.emitBattleEvent("skill_detail", {action_id:skill.id, outcome:"ignited", target_id:enemy.id,
            amount:skill.burn_duration, position:[center(enemy),enemy.y]});
        }
      }
    }
    if (!isUltimate && hitTarget) gainMomentum(g);
    if (cast.v1 && skill.retreat_first && hitTarget && cast.retreatMoved+RANGE_EPSILON>=skill.defend_min_retreat) {
      p.retreatDefendAt=p.castDuration-skill.defend_after;
    }
    if (cast.v1 && skill.retreat_first && p.retreatDefendAt===undefined) {
      notice(g, "实退 "+Math.round(cast.retreatMoved)+" · "+(hitTarget?"距离不足，完整收势":"未命中，完整收势"));
    }
    if (skill.id === "retreat_slash" && !skill.retreat_first) shift(g, -face * (skill.retreat_distance ?? 72), true, true);
    let kind = skill.id === "fire_brand" ? "li_release" : "cultivation_blades";
    let origin;
    if (skill.id === "metal_thrust") {
      kind = "thrust_trace";
      const art = root.DaoBladeCharacterArt;
      const manifest = g.characterArt?.manifest;
      const grip = (cast.v1 && skillGrip(g,"goldSkillThrust",face)) || art?.thrustGrip(art.thrustPose("release", 0, 1.15),
        manifest?.animations.idle.frames[0].hand, manifest?.foot) || [20,-28];
      origin = [Math.round(x) + grip[0] * face, Math.round(p.y + p.h) + grip[1]];
    }
    if (skill.retreat_first) {
      const art = root.DaoBladeCharacterArt;
      const manifest = g.characterArt?.manifest;
      const grip = (cast.v1 && skillGrip(g,"goldSkillRetreat",face)) || art?.thrustGrip(art.retreatPose("release", 0, 0),
        manifest?.animations.idle.frames[0].hand, manifest?.foot) || [16,-37];
      kind = "retreat_crescent";
      origin = [Math.round(x) + grip[0] * face, Math.round(p.y + p.h) + grip[1]];
    }
    effect(g, {kind, skillId:skill.id, x, y, face, range:bands ? centerReach(bands,y) : skill.range, origin, tipImpact,
      ...(bands && {bands,retreatMoved:cast.retreatMoved}),
      active:cast.active, recovery:cast.recovery, v1:cast.v1, tipDistance:cast.v1 ? skill.tip_distance : null,
      tipStart:skill.tip_start, gold:g.goldAction, branded:skill.id === "fire_brand" && skill.max_targets === 1,
      color:elementColor(skill.element), duration:isUltimate ? .44 : .25});
  }

  function gainMomentum(g) {
    if (g.lab?.cultivation_version !== 1 || g.finished || g.lab.element_pair?.[0] !== "metal" || g.lab.element_pair?.[1] !== "fire") return;
    g.player.swordMomentum = Math.min(100, g.player.swordMomentum + 10);
  }

  function base(g,cast){
    const {skill,slot}=cast,p=g.player,before=p.x;
    if(skill.id==="xun"){shift(g,p.face*180,false);p.invuln=Math.max(p.invuln,.2);}
    const targets=g.enemies.filter(e=>{
      if(e.dead||Math.abs(e.y+e.h/2-p.y-p.h/2)>105)return false;
      const dx=center(e)-center(p);
      if(skill.id==="xun")return e.x+e.w>=Math.min(before,p.x)&&e.x<=Math.max(before,p.x)+p.w;
      return skill.id==="kun"?Math.abs(dx)<skill.range:dx*p.face>=0&&dx*p.face<=skill.range;
    }).sort((a,b)=>Math.abs(center(a)-center(p))-Math.abs(center(b)-center(p)));
    if(skill.id==="gen"){
      p.shield=Math.max(p.shield,12);p.shieldTime=3;
      g.swordShield={kind:"base",remaining:3,main:slot===0};
    }
    const woodFire = woodFireEnabled(g);
    for(const e of targets){
      g.hitEnemy(e,cast.damage,false,false,"journey_"+skill.id,skill.element);
      if(e.dead)continue;
      if (woodFire && slot === 0 && skill.id === "zhen" && e.hp > 0 && !g.burningBranches.has(e.id)) {
        g.woodMarks.set(e.id, g.elapsed + WOOD_MARK_DURATION);
        g.emitBattleEvent("wood_fire_mark", {target_id:e.id, action_id:"journey_zhen", element:"wood", phase:"mark",
          position:[center(e), e.y + e.h / 2]});
      }
      if(skill.id==="li"){
        e.labBurn=3;e.labBurnTick=1;
        if (woodFire && slot === 1 && e.hp > 0 && g.woodMarks.delete(e.id)) {
          g.burningBranches.set(e.id, g.elapsed + BURNING_BRANCH_DURATION);
          g.emitBattleEvent("wood_fire_ignite", {target_id:e.id, action_id:"journey_li", element:"fire", phase:"ignite",
            position:[center(e), e.y + e.h / 2]});
        }
      }
      if(skill.id==="kan")e.slow=Math.max(e.slow,e.kind==="boss"?.8:2);
      if(skill.id==="zhen"&&e.kind!=="boss"){e.attackCd=Math.max(e.attackCd,.6);e.attackState="idle";e.attackTimer=0;}
      if(skill.id==="kun")e.x=Math.max(30,Math.min(g.worldWidth-80,e.x+Math.sign(center(e)-center(p))*(e.kind==="boss"?15:70)));
    }
    if(skill.id==="dui"&&targets.length)p.qi=Math.min(g.stats.qiMax,p.qi+8);
    if(slot===0&&skill.id!=="gen"&&targets.length){
      const crossed=targets.find(e=>(center(e)-(before+p.w/2))*(center(e)-center(p))<0);
      if(skill.id!=="xun"||crossed)arm(g,crossed||targets[0],before);
    }
    const kind = liPoseCast(g, cast) ? "li_release" : "flash";
    effect(g,{kind,x:center(p),y:p.y+p.h/2,range:skill.id==="kun"?170:skill.range,face:p.face,color:elementColor(skill.element),duration:.24});
  }
  function elementColor(id){return {fire:"#fa9365",wood:"#8ec9a0",earth:"#dec083",metal:"#e6e2ba",water:"#88d4e3"}[id]||"#e8da9f";}
  function combine(g,cast){
    const p=g.player,c=cast.context,d=cast.damage,kind=g.lab.combo.id,x=center(p),y=p.y+p.h/2;
    const common={damage:d,element:cast.skill.element,color:elementColor(cast.skill.element)};
    if(kind==="li-gen"){
      p.shield=Math.max(p.shield,12);p.shieldTime=3;
      g.swordShield={kind:"lamp",remaining:3,damage:d,element:"fire"};
    }else if(kind==="gen-zhen"){
      p.face=c.face;area(g,p.face>0?x:x-130,p.y-5,130,p.h+10,d,cast.skill.element,new Set(),"interrupt");
    }else if(kind==="zhen-kun")effect(g,{...common,kind:"wave",x,y:g.floorY-35,face:p.face,duration:.65});
    else if(kind==="kun-xun"){
      shift(g,-p.face*140,true);effect(g,{...common,kind:"scar",x,y,face:p.face,duration:.4});
    }else if(kind==="xun-qian"){
      p.face=-c.face;const a=c.before+p.w/2;
      area(g,Math.min(a,x)-20,p.y-10,Math.abs(a-x)+40,p.h+20,d,cast.skill.element);
      effect(g,{...common,kind:"line",x,y,to:a,duration:.25});
    }else if(kind==="qian-kan")effect(g,{...common,kind:"tide",x:c.target.x,y:c.target.y,duration:.75});
    else if(kind==="kan-dui")effect(g,{...common,kind:"return",x:c.target.x,y:c.target.y,to:x,toY:y,duration:.35});
    else if(kind==="dui-li"){
      const first=g.enemies.find(e=>e.id===c.target.id&&!e.dead);
      const other=g.enemies.filter(e=>!e.dead&&e!==first&&(center(e)-c.target.x)*c.face>0&&Math.abs(center(e)-c.target.x)<=240&&Math.abs(e.y+e.h/2-c.target.y)<105).sort((a,b)=>Math.abs(center(a)-c.target.x)-Math.abs(center(b)-c.target.x))[0];
      for(const [e,amount] of [[first,d*(other ? .6 : 1)],[other,d*.4]])if(e){hit(g,e,amount,cast.skill.element,new Set());if(!e.dead){e.labBurn=3;e.labBurnTick=1;}effect(g,{...common,kind:"lamp",x:center(e),y:e.y+e.h/2,duration:.35});}
    }
  }
  function cast(g,slot){
    const p=g.player,skill=g.lab.skills[slot];
    if(g.pause||g.finished||g.disposed||g.labPending||g.labError||!skill||g.skillInputBlocked(slot)||p.blocking)return false;
    if (basics?.mode(g) && skill.mechanic) return basics.begin(g,slot);
    if (skill.id === "sword_ultimate" && p.swordMomentum<100) {
      if (usesV1(g)) notice(g,"剑势未满 · "+p.swordMomentum+"/100");
      return false;
    }
    if (skill.id!=="sword_ultimate" && p.qi<skill.cost) return false;
    const pressed=g.swordIntentAt??g.elapsed;g.swordIntentAt=null;
    const context=slot===1&&g.lab.combo&&g.swordWindow?.remaining>0&&pressed>=g.swordWindow.opened?g.swordWindow:null;
    if(slot===1)g.swordWindow=null;
    p.qi-=skill.cost;p.skillCooldowns[slot]=skill.cooldown*(g.lab.minds.includes("kan")?(.95-.05*g.journeyMindLevel("kan")):1);
    const v1 = usesV1(g) && skill.startup !== undefined;
    const startup = v1 ? skill.startup : CAST_WINDUP, active = v1 ? skill.active : LI_RELEASE_POSE;
    const recovery = v1 ? skill.recovery : .34 - startup - active;
    p.qiCast=startup+active+recovery;p.castDuration=p.qiCast;p.skillPose=skill.id;p.swordPose=context?g.lab.combo.id:skill.id==="fire_brand"?"li":skill.id;
    g.swordCharge=null;p.swordCharging=false;
    const array=v1 && skill.id==="sword_ultimate";
    g.swordCast={skill,slot,context,face:p.face,remaining:startup,startup,active,recovery,v1,array,started:g.elapsed,
      damage:skill.damage+(g.lab.minds.includes("li")?1+g.journeyMindLevel("li"):0)};
    if(array){
      p.jumpBuffer=0;
      arrayDetail(g,"array_windup");
    }
    if (skill.retreat_first) g.swordCast.retreatMoved = 0;
    return true;
  }
  function shieldHit(g,amount,sourceX,sourceId){
    const s=g.swordShield;
    if(!s||amount<=0||sourceId==="environment")return;
    g.swordShield=null;
    if(s.kind==="lamp"){
      g.swordLastCombo={id:"li-gen",event:"shield_hit",at:g.elapsed};
      area(g,center(g.player)-110,g.player.y-10,220,g.player.h+20,s.damage,s.element);
      effect(g,{kind:"flash",x:center(g.player),y:g.player.y+35,range:110,color:"#ed9b64",duration:.3});
    }else if(s.main){arm(g,null,g.player.x);g.swordWindow.face=sourceX>=center(g.player)?1:-1;}
  }
  function beginStrike(g){
    const p=g.player;
    p.swordPose=null;g.swordCharge=null;p.swordCharging=false;
    if(!g.keys.has("down")||p.counterAttack)return;
    const kind=p.onGround?"lift":"dive";
    p.combo=1;p.lastSlashAt=-10;p.slashDuration=kind==="lift"?.4:.7;p.slash=p.slashDuration;p.slashCooldown=.48;
    p.swordPose=kind;g.swordStrike={kind,elapsed:0,hit:new Set(),landed:false};
    if(kind==="dive")p.vy=Math.max(p.vy,560);
  }
  function charge(g, follow=null){
    const p=g.player;
    if(root.DaoBladeController.permit(p,"qi").status!=="accepted"||p.blocking)return;
    g.swordNotice="";g.swordWindow=null;g.swordCharge={elapsed:0,follow};p.swordCharging=true;p.swordPose="charge";
  }
  function release(g){
    const charge=g.swordCharge;if(!charge)return;
    g.swordCharge=null;g.player.swordCharging=false;g.player.swordPose=null;
    const full=charge.elapsed>=.45-(g.goldAction?1e-8:0);
    if(g.pause||g.finished||g.disposed||g.player.hurt>0)return;
    if(g.player.qi<(g.player.swordQiCost??20)+(full?8:0)){g.swordNotice="剑意不足";return;}
    if(g.goldAction) g.goldShot={charged:full,follow:charge.follow};
    else g.swordRelease=full;
    root.DaoBladeController.enqueue(g,"qi");
  }
  function tick(g,dt){
    const p=g.player;
    if(p.hurt>0||p.guardBreak>0||p.hp<=0){cancel(g,false,"hurt");g.swordShield=null;g.swordEffects=[];return;}
    if(g.swordCharge){g.swordCharge.elapsed+=dt;p.swordCharging=true;}
    if(g.swordWindow){g.swordWindow.remaining-=dt;if(g.swordWindow.remaining<=0)g.swordWindow=null;}
    if(g.swordShield){g.swordShield.remaining-=dt;if(g.swordShield.remaining<=0||p.shield<=0)g.swordShield=null;}
    if(g.swordCast?.array){
      const cast=g.swordCast;
      cast.remaining=cast.startup-(g.elapsed-cast.started);
      if(cast.remaining<=RANGE_EPSILON) deployArray(g,cast);
    }else if(g.swordCast){
      if(g.swordCast.v1) g.swordCast.remaining=g.swordCast.startup-(g.elapsed-g.swordCast.started);
      else g.swordCast.remaining-=dt;
      if (g.swordCast.skill.retreat_first) stepRetreat(g, g.swordCast);
      if(g.swordCast.remaining<=(g.swordCast.v1 ? RANGE_EPSILON : 0)){const c=g.swordCast;g.swordCast=null;if(g.lab.cultivation_version===1)cultivationCast(g,c);else if(c.context)combine(g,c);else base(g,c);}
    }
    if(g.swordArray){
      const array=g.swordArray, age=g.elapsed-array.started;
      if(!array.ready && age>=array.skill.recall_open-RANGE_EPSILON){
        array.ready=true;
        arrayDetail(g,"array_ready",array);
      }
      if(age>=array.skill.recall_auto-RANGE_EPSILON || (array.ready && array.requested)) recallArray(g,array);
    }
    const s=g.swordStrike;
    if(s){
      const damage=g.stats.attack*(1+(g.lab.training?.sword||0)*.03);
      s.elapsed+=dt;
      if(s.kind==="lift"&&s.elapsed>=.08&&s.elapsed<=.23){
        const x=p.face>0?center(p):center(p)-75;
        for(const e of g.enemies)if(g.overlap(x,p.y-70,75,130,e.x,e.y,e.w,e.h)&&hit(g,e,damage*1.12,null,s.hit)){
          if(!e.dead&&e.kind!=="boss"&&!["crusher","charger"].includes(e.variant)&&!e.swordLift){e.swordLift={floor:e.y,vy:-300};e.hurt=Math.max(e.hurt,.25);}
        }
      }
      if(s.kind==="dive"){
        p.vy=Math.max(560,p.vy);
        area(g,p.x-12,p.y, p.w+24,p.h+12,damage*1.2,null,s.hit);
        if(p.onGround&&!s.landed){s.landed=true;p.slash=.22;p.slashDuration=.22;p.slashCooldown=.26;area(g,p.x-65,p.y+p.h-35,p.w+130,45,damage*1.2,null,s.hit);}
        if(!s.landed)p.slash=Math.max(.05,p.slash);
      }
      if(p.slash<=0)g.swordStrike=null;
    }
    for(const e of g.enemies)if(e.swordLift){const l=e.swordLift;l.vy+=1000*dt;e.y+=l.vy*dt;if(e.y>=l.floor){e.y=l.floor;delete e.swordLift;}}
    for(const e of g.swordEffects||[]){
      e.elapsed+=dt;const t=e.elapsed/e.duration;
      if(e.kind==="wave"){
        const travel=t<.5?t*2*180:180-(t-.5)*2*360;
        area(g,e.x+travel*e.face-50,e.y-40,100,80,e.damage,e.element,e.hit);
      }else if(e.kind==="scar")area(g,e.x-65,e.y-55,130,110,e.damage,e.element,e.hit);
      else if(e.kind==="tide"&&t>=.6&&!e.done){area(g,e.x-50,e.y-70,100,140,e.damage,e.element,e.hit,"slow");e.done=true;}
      else if(e.kind==="return"){
        const x=e.x+(e.to-e.x)*Math.min(1,t),y=e.y+(e.toY-e.y)*Math.min(1,t);
        if(area(g,x-35,y-35,70,70,e.damage,e.element,e.hit)&&!e.refunded){p.qi=Math.min(g.stats.qiMax,p.qi+8);e.refunded=true;}
      }
    }
    g.swordEffects=(g.swordEffects||[]).filter(e=>e.elapsed<e.duration);
    if(p.qiCast<=0){
      delete p.retreatDefendAt;
      if(p.slash<=0&&!g.swordCharge)p.swordPose=null;
    }
  }
  function clipSkillBands(ctx, effect) {
    if (!effect.bands) return;
    ctx.beginPath();
    for (const band of effect.bands) {
      const end=effect.x+effect.face*band.reach;
      ctx.rect(Math.min(effect.x,end),band.top,band.reach,band.bottom-band.top);
    }
    ctx.clip();
  }

  function drawThrustBands(ctx,effect,t) {
    if(!effect.bands) return;
    ctx.save();
    ctx.globalAlpha*=Math.max(0,1-t)*.82;
    for(const band of effect.bands){
      const end=effect.x+effect.face*band.reach;
      const x=Math.min(effect.x,end), mid=(band.top+band.bottom)/2;
      const height=band.bottom-band.top;
      if(band.reach<=0)continue;
      ctx.fillStyle="#bcab7d";
      ctx.fillRect(x,band.top,band.reach,1);
      ctx.fillRect(x,band.bottom-1,band.reach,1);
      if(band.blocked) ctx.fillRect(Math.min(end,end-effect.face),band.top,1,height);
      const tip=effect.tipDistance;
      if(tip>=0 && band.reach>tip){
        ctx.fillStyle="#fff6cc";
        const start=effect.x+effect.face*tip;
        ctx.fillRect(Math.min(start,end),mid-1,band.reach-tip,2);
        ctx.fillRect(start-1,mid-4,2,8);
      }
    }
    ctx.restore();
  }

  function drawLiRelease(ctx, effect) {
    // 刃光短于攻击半径，贴近挥剑剪影；命中仍在目标处由现有事件反馈。
    const opacity = 1 - effect.elapsed / .15;
    if (opacity <= 0) return;
    const reach=effect.bands ? Math.max(...effect.bands.map(band=>band.reach)) : effect.range;
    const tip = Math.round(effect.branded ? reach : Math.min(reach, 103));
    ctx.save();
    try {
      clipSkillBands(ctx,effect);
      ctx.translate(Math.round(effect.x), Math.round(effect.y));
      ctx.scale(effect.face, 1);
      ctx.globalAlpha *= opacity;
      ctx.strokeStyle = effect.gold ? "#493d31" : "#421b22";
      ctx.lineWidth = 3;
      ctx.fillStyle = effect.gold ? "#d5ae69" : "#f37d4c";
      ctx.beginPath();
      ctx.moveTo(24, 6);
      ctx.lineTo(43, -8);
      ctx.lineTo(tip, -4);
      ctx.lineTo(tip - 14, 4);
      ctx.lineTo(46, 11);
      ctx.closePath();
      ctx.stroke();
      ctx.fill();
      ctx.fillStyle = "#fff0bb";
      ctx.fillRect(44, -3, Math.max(0, tip - 62), 3);
      ctx.fillRect(34, 0, 12, 3);
    } finally { ctx.restore(); }
  }
  function drawWoodFireStates(g, ctx) {
    if (!g.woodMarks?.size && !g.burningBranches?.size) return;
    for (const enemy of g.enemies) {
      if (enemy.dead) continue;
      const branch = g.burningBranches.get(enemy.id);
      const expiresAt = branch ?? g.woodMarks.get(enemy.id);
      if (!(expiresAt > g.elapsed)) continue;
      const x = Math.round(center(enemy)), y = Math.round(enemy.y + enemy.h + 3);
      const width = Math.ceil(20 * (expiresAt - g.elapsed) / (branch ? BURNING_BRANCH_DURATION : WOOD_MARK_DURATION));
      ctx.save();
      try {
        // 小标记贴在目标脚边，敌人前摇和地形提示仍会在之后绘制。
        ctx.fillStyle = "#141c23";
        ctx.fillRect(x - 12, y - 9, 24, 14);
        ctx.fillStyle = "#a7e09b";
        ctx.fillRect(x - 1, y - 7, 2, 8);
        ctx.fillRect(x - 6, y - 5, 6, 2);
        ctx.fillRect(x + 1, y - 3, 5, 2);
        if (branch) {
          ctx.fillStyle = "#ffc278";
          ctx.fillRect(x - 6, y - 8, 2, 4);
          ctx.fillRect(x + 4, y - 7, 2, 5);
        }
        ctx.fillStyle = branch ? "#ffc278" : "#a7e09b";
        ctx.fillRect(x - 10, y + 2, width, 2);
      } finally { ctx.restore(); }
    }
  }

  function pixelBlade(ctx, x, y, length, angle, fire = false) {
    ctx.save();
    ctx.translate(Math.round(x), Math.round(y));
    ctx.rotate(angle);
    ctx.fillStyle = fire ? "#b85536" : "#ac8552";
    ctx.fillRect(-7, -2, 10, 4);
    ctx.fillRect(3, -6, 3, 12);
    ctx.fillStyle = fire ? "#ff9d58" : "#e8c782";
    ctx.fillRect(6, -4, length - 9, 8);
    ctx.fillRect(length - 3, -2, 3, 4);
    ctx.fillStyle = "#fff3cf";
    ctx.fillRect(8, -2, length - 11, 2);
    ctx.restore();
  }

  function drawCultivationBlades(ctx, effect) {
    const t = effect.elapsed / effect.duration;
    ctx.save();
    ctx.translate(Math.round(effect.x), Math.round(effect.y));
    ctx.scale(effect.face, 1);
    ctx.globalAlpha *= 1 - t;
    if (effect.skillId === "retreat_slash") {
      // 斩光留在结算起点，角色本体随实际后撤移动。
      ctx.rotate(-1.15 + Math.min(1, t * 2) * 2.1);
      for (let i = 0; i < 6; i++) {
        ctx.fillStyle = i % 2 ? "#cfa260" : "#ffe2a4";
        ctx.fillRect(28 + i * 7, -31 + i * 5, 14, 5);
      }
    } else if (effect.skillId === "sword_ultimate") {
      for (let row = -2; row <= 2; row++) {
        const spread = Math.abs(row);
        const travel = Math.min(1, t * 2.1);
        const x = 18 + (effect.range - 56 - spread * 28) * travel;
        const y = row * (20 - travel * 13);
        ctx.fillStyle = row ? "#b8583a" : "#f2b364";
        ctx.fillRect(Math.round(x - 28), Math.round(y + 3), 25, 3);
        pixelBlade(ctx, x, y, row ? 28 : 42, -row * .13 * (1 - travel), row !== 0);
      }
    }
    ctx.restore();
  }

  function drawThrustTrace(ctx, effect) {
    const t = effect.elapsed / effect.duration;
    const [x, y] = effect.origin;
    const bandsReach=effect.bands ? Math.max(...effect.bands.map(band=>band.reach)) : effect.range;
    const reach = Math.max(0, (effect.x - x) * effect.face + bandsReach);
    drawThrustBands(ctx,effect,t);
    const travel = Math.min(1, t / .55);
    const tip = reach * (1 - (1 - travel) ** 2);
    ctx.save();
    clipSkillBands(ctx,effect);
    ctx.translate(Math.round(x), Math.round(y));
    ctx.scale(effect.face, 1);
    ctx.globalAlpha *= (1 - t) ** 1.4;
    // 前缘是一段递进的刃口。余轨固定在实际释放的握点，不跟角色移动。
    ctx.fillStyle = "#9a673e";
    ctx.fillRect(0, 2, Math.round(tip), 3);
    for (let i = 0; i < 3; i++) {
      const start = Math.max(0, Math.round(tip - 88 - i * 26));
      ctx.fillStyle = i === 0 ? "#fff2b2" : "#d8aa59";
      ctx.fillRect(start, i * 4 - 4, Math.min(78, Math.round(tip) - start), i === 0 ? 3 : 2);
    }
    ctx.fillStyle = "#ffe8a0";
    ctx.fillRect(Math.max(0, Math.round(tip) - 25), -6, Math.min(22, Math.round(tip)), 11);
    ctx.fillStyle = "#fffdf0";
    ctx.fillRect(Math.max(0, Math.round(tip) - 28), -2, Math.min(28, Math.round(tip)), 4);
    if (!effect.bands && effect.tipDistance !== null && effect.tipDistance !== undefined) {
      const start = (effect.x-x)*effect.face + effect.tipDistance;
      ctx.fillStyle = "#f2f5ff";
      ctx.fillRect(Math.round(start), -9, Math.max(0, Math.round(tip-start)), 2);
    }
    if (effect.tipStart) {
      const tipZone = reach - effect.range * (1 - effect.tipStart);
      if (tip >= tipZone) {
        ctx.fillStyle = "#f0c170";
        ctx.fillRect(Math.round(tipZone), 6, Math.round(tip - tipZone), 2);
        ctx.beginPath();ctx.moveTo(tipZone, 5);ctx.lineTo(tip, -10);ctx.lineTo(tip, 7);ctx.fill();
      }
    }
    ctx.restore();
    if (effect.tipImpact) {
      const [hitX, hitY] = effect.tipImpact;
      ctx.save();
      ctx.globalAlpha *= (1 - t) ** 2;
      ctx.translate(Math.round(hitX), Math.round(hitY));
      ctx.scale(effect.face, 1);
      ctx.fillStyle = "#fff0b3";
      ctx.fillRect(-8, -2, 25, 4);
      ctx.beginPath();ctx.moveTo(-8, 0);ctx.lineTo(0, -11);ctx.lineTo(9, 0);ctx.lineTo(0, 11);ctx.closePath();ctx.fill();
      ctx.fillStyle = "#985b33";
      ctx.fillRect(-2, -2, 4, 4);
      ctx.restore();
    }
  }

  function drawRetreat(ctx, effect) {
    const t = effect.elapsed / effect.duration;
    ctx.save();
    ctx.globalAlpha *= (1 - t) ** 1.6;
    clipSkillBands(ctx,effect);
    ctx.scale(effect.face, 1);
    if (effect.kind === "retreat_dust") {
      ctx.fillStyle = "#a49583";
      for (let i = 0; i < 3; i++) {
        ctx.fillRect(effect.face * effect.x + Math.round((i + 1) * t * 12), effect.y - 3 - i * 2, 6 - i, 2);
      }
    } else {
      const [x, y] = effect.origin;
      ctx.translate(effect.face * Math.round(x), Math.round(y));
      const limit=effect.bands ? Math.max(...effect.bands.map(band=>band.reach)) : effect.range;
      const reach = Math.max(0,limit-(x-effect.x)*effect.face);
      ctx.fillStyle = "#c79156";
      ctx.beginPath();ctx.moveTo(7,-27);ctx.lineTo(reach * .46,-19);ctx.lineTo(reach,8);
      ctx.lineTo(reach * .68,28);ctx.lineTo(reach * .32,30);ctx.lineTo(reach * .56,12);
      ctx.lineTo(reach * .37,-4);ctx.closePath();ctx.fill();
      ctx.fillStyle = "#fff2b6";
      ctx.beginPath();ctx.moveTo(10,-23);ctx.lineTo(reach * .48,-16);ctx.lineTo(reach,8);
      ctx.lineTo(reach * .69,23);ctx.lineTo(reach * .86,8);ctx.lineTo(reach * .45,-8);ctx.closePath();ctx.fill();
    }
    ctx.restore();
  }

  function drawCultivationWindup(g, ctx) {
    const cast = g.swordCast;
    if (g.lab?.cultivation_version !== 1 || cast?.skill.id !== "sword_ultimate") return;
    const progress = 1 - cast.remaining / cast.startup;
    const p = g.player;
    ctx.save();
    ctx.translate(Math.round(center(p)), Math.round(p.y + 28));
    ctx.scale(cast.array ? cast.face : p.face, 1);
    ctx.globalAlpha *= .45 + progress * .5;
    const rows=cast.array ? 2 : 1;
    for (let row = -rows; row <= rows; row++) {
      pixelBlade(ctx, -22 + progress * 15, row * (24 - progress * 8), 25, -.52 - row * .32, row !== 0);
    }
    ctx.restore();
  }

  function drawArray(g, ctx, array, recalled=0) {
    const {x,y,face,bands,ready}=array;
    const centerEnd=x+face*centerReach(bands,y);
    ctx.save();
    ctx.strokeStyle=ready?"#fff1b0":"#bd9357";
    ctx.fillStyle=ready?"#fff1b0":"#d2ac69";
    ctx.globalAlpha*=recalled ? 1-recalled : .8;
    ctx.lineWidth=1.5;
    if(!recalled){
      // 预警边界、收剑倒计时和结算共用同一份世界坐标与时钟。
      const remaining=Math.max(0,array.skill.recall_auto-(g.elapsed-array.started));
      const progress=remaining/(array.skill.recall_auto-array.startup);
      ctx.fillRect(x-13,y+11,26*Math.min(1,progress),2);
      for(const band of bands){
        const end=x+face*band.reach;
        ctx.strokeRect(Math.min(x,end),band.top,band.reach,band.bottom-band.top);
      }
      ctx.fillRect(Math.min(x,centerEnd),y-1,Math.abs(centerEnd-x),2);
      const view=g.renderView;
      if(view && (centerEnd>view.camera+view.w-10 || centerEnd<view.camera+10)){
        const edge=face>0 ? view.camera+view.w-10 : view.camera+10;
        for(let row=-2;row<=2;row++) ctx.fillRect(edge-Math.abs(row)*2*face,y+row*2,3,2);
      }
    }
    for(let index=0;index<5;index++){
      const height=y+(index-2)*20;
      const distance=centerReach(bands,height);
      if(distance<18)continue;
      const retract=recalled ? 1-Math.min(1,recalled*3) : 1;
      const spot=Math.max(0,distance-30)*(.46+index*.12)*retract;
      ctx.save();
      ctx.translate(x,height);
      ctx.scale(face,1);
      pixelBlade(ctx,spot,0,28,recalled ? Math.PI : 0,false);
      ctx.restore();
    }
    ctx.restore();
  }

  function draw(g,ctx,decorations=true){
    drawCultivationWindup(g, ctx);
    if(g.swordArray) drawArray(g,ctx,g.swordArray);
    if (g.lab?.cultivation_version === 1) {
      for (const enemy of g.enemies) {
        if (enemy.dead || !(enemy.labBurn > 0)) continue;
        ctx.save();
        ctx.translate(Math.round(center(enemy)), Math.round(enemy.y - 8));
        if (usesV1(g) && enemy.fireBrandUntil>g.elapsed) {
          ctx.fillStyle="#512825";
          ctx.beginPath();ctx.moveTo(0,-27);ctx.lineTo(11,-17);ctx.lineTo(0,-7);ctx.lineTo(-11,-17);ctx.fill();
          ctx.strokeStyle="#ffca87";ctx.lineWidth=2;ctx.closePath();ctx.stroke();
          ctx.fillStyle="#ffb16c";ctx.fillRect(-2,-22,4,9);ctx.fillRect(-5,-19,10,3);
          const fraction=(enemy.fireBrandUntil-g.elapsed)/enemy.fireBrandDuration;
          ctx.fillRect(-8,-4,Math.ceil(16*fraction),2);
        } else if (!usesV1(g) && enemy.fireBrandMark) {
          ctx.fillStyle = "#512825";
          ctx.fillRect(-9, -22, 18, 18);
          ctx.fillStyle = "#f68b54";
          ctx.fillRect(-4, -15, 8, 7);
          const tongue=g.goldAction ? Math.floor(g.elapsed*11)%3 : 0;
          ctx.fillRect(-1, -19-tongue, 3, 7+tongue);
          if(g.goldAction){
            ctx.fillStyle="#f6ab57";ctx.fillRect(-5,-17+(tongue%2),3,7);
            ctx.fillRect(3,-16,3,6);
          }
          ctx.fillStyle = "#ffdda1";
          ctx.fillRect(-1, -12, 3, 4);
          const fraction=enemy.labBurn/enemy.fireBrandMark;
          ctx.fillRect(-8, -5, Math.ceil(16*fraction), 2);
        }
        for (let i = -1; i <= 1; i++) {
          const rise = (g.elapsed * 36 + (i + 1) * 6) % 17;
          ctx.fillStyle = i ? "#ed7c4e" : "#ffce83";
          ctx.fillRect(i * 8, -Math.floor(rise), i ? 3 : 4, i ? 4 : 6);
        }
        ctx.restore();
      }
    }
    drawWoodFireStates(g,ctx);
    if(g.swordCharge){
      const p=g.player,progress=Math.min(1,g.swordCharge.elapsed/.45);
      ctx.save();ctx.fillStyle="#19393e";ctx.fillRect(p.x-12,p.y-19,64,7);ctx.fillStyle=progress>=1?"#ffe6a0":"#8dc9c9";ctx.fillRect(p.x-12,p.y-19,64*progress,7);
      ctx.font="12px sans-serif";ctx.fillText(progress>=1?"满蓄 · 松开出剑":"蓄剑",p.x-24,p.y-27);ctx.restore();
    }
    for(const e of g.swordEffects||[]){
      if(e.kind==="array_recall"){
        drawArray(g,ctx,e.array,Math.max(.001,e.elapsed/e.duration));
        continue;
      }
      if(e.kind==="brand_sparks"){
        if(!decorations)continue;
        const t=e.elapsed/e.duration;
        ctx.save();
        ctx.globalAlpha*=1-t;
        ctx.fillStyle=e.color;
        for(let i=-2;i<=2;i++) ctx.fillRect(e.x+i*(3+t*10),e.y-t*(8+Math.abs(i)*6),3,3);
        ctx.restore();
        continue;
      }
      if (e.kind === "retreat_dust" || e.kind === "retreat_crescent") {
        if(e.kind==="retreat_dust" && !decorations)continue;
        drawRetreat(ctx, e);
        continue;
      }
      if (e.kind === "thrust_trace") {
        drawThrustTrace(ctx, e);
        continue;
      }
      if (e.kind === "cultivation_blades") {
        drawCultivationBlades(ctx, e);
        continue;
      }
      if (e.kind === "li_release") {
        drawLiRelease(ctx, e);
        continue;
      }
      const t=e.elapsed/e.duration;ctx.save();ctx.strokeStyle=e.color;ctx.lineWidth=3;ctx.globalAlpha=Math.max(.2,1-t*.7);ctx.setLineDash(e.kind==="tide"&&t<.6?[6,5]:[]);
      ctx.beginPath();
      if(e.kind==="line"||e.kind==="return"){ctx.moveTo(e.x,e.y);ctx.lineTo(e.to,e.toY??e.y);}
      else if(e.kind==="wave"){const travel=t<.5?t*360:180-(t-.5)*720;ctx.ellipse(e.x+travel*e.face,e.y,48,22,0,0,Math.PI*2);}
      else if(e.kind==="scar"){ctx.moveTo(e.x-60,e.y);ctx.lineTo(e.x+60,e.y);}
      else if(e.kind==="tide")ctx.rect(e.x-50*(1-t),e.y-65,100*(1-t),130);
      else ctx.ellipse(e.x,e.y,Math.max(10,(e.range||45)*Math.sin(Math.PI*t)),35,0,0,Math.PI*2);
      ctx.stroke();ctx.restore();
    }
    if(g.swordWindow){const p=g.player;ctx.save();ctx.strokeStyle="#e8d99c";ctx.lineWidth=3;ctx.beginPath();ctx.arc(center(p),p.y-18,14,-Math.PI/2,-Math.PI/2+Math.PI*2*g.swordWindow.remaining);ctx.stroke();ctx.fillStyle="#f4e5b5";ctx.font="12px sans-serif";ctx.fillText((root.DaoBladeKeyLabel?.(1)||"E")+" · "+g.lab.combo.name,p.x-45,p.y-40);ctx.restore();}
  }
  const api={basics,clear,cancel,cast,cues,gainMomentum,tick,draw,shieldHit,beginStrike,charge,release,liAction,cultivationAction,usesV1,requestRecall};
  root.DaoBladeSword=api;if(typeof module!=="undefined"&&module.exports)module.exports=api;
})(globalThis);
