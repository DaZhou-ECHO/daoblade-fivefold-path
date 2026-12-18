"use strict";
(function (root) {
  const EPS = 1e-8;
  const profile = "gold_fire_basics_v2";
  const controller = () => root.DaoBladeController;
  const foot = p => p.y + p.h;
  const center = p => p.x + p.w / 2;
  const mode = g => g.lab?.gold_fire_basic_profile === profile;
  const forging = g => mode(g) && ["forge_crossing_v1", "forge_crossing_slam_v1"].includes(g.lab.gold_fire_basic_revision);
  const clearSkillFx = g => mode(g) && g.lab.gold_fire_basic_revision === "forge_crossing_slam_v1";
  const jianTip = 52; // Base jian: grip y=53, first opaque tip pixel y=1.
  const trails = g => forging(g) || mode(g) && g.lab.gold_fire_basic_revision === "blade_trails_v1";
  const ember = g => trails(g) || mode(g) && g.lab.gold_fire_basic_revision === "ember_motion_v1";
  const canUseAir = (g, skill) => trails(g) && ["leap_slam","thunder_cross"].includes(skill?.mechanic);

  function finishSwallow(g, action) {
    if (!trails(g) || action?.skill.mechanic !== "swallow_return") return;
    g.player.skillCooldowns[action.slot] = action.skill.cooldown;
  }
  const timeReached = (g, deadline) => g.elapsed + EPS >= deadline;

  function detail(g, action, outcome, extra = {}) {
    g.emitBattleEvent("skill_detail", {
      action_id: action.skill.id, cast_id: action.id, skill_variant: action.skill.mechanic,
      phase: action.phase, position: [center(g.player), foot(g.player)], outcome, ...extra,
    });
  }

  const tokenFor = (g, slot) => g.thunderRecasts?.get(slot) ??
    (g.basicRecast?.slot === slot ? g.basicRecast : null);

  function recast(g, slot) {
    const token = tokenFor(g, slot);
    return Boolean(mode(g) && token && token.slot === slot && !timeReached(g, token.expiresAt));
  }

  function begin(g, slot) {
    const p = g.player, skill = g.lab.skills[slot], second = recast(g, slot);
    if (!mode(g) || !skill?.mechanic || (!p.onGround && !canUseAir(g,skill)) || p.basicAction) return false;
    if (!second && (p.qi < skill.cost || p.skillCooldowns[slot] > 0 ||
        (trails(g) && tokenFor(g, slot)))) return false;
    const token = second ? tokenFor(g, slot) : null;
    if (second) {
      if (token.skill.mechanic === "thunder_cross") g.thunderRecasts.delete(slot);
      else g.basicRecast = null;
    }
    else {
      p.qi -= skill.cost;
      if (!trails(g) || skill.mechanic !== "swallow_return") p.skillCooldowns[slot] = skill.cooldown;
      g.basicSequence = (g.basicSequence || 0) + 1;
    }
    const face = token?.face ?? p.face;
    p.basicAction = {
      skill, slot, face, id: token?.id ?? g.basicSequence,
      phase: second ? "retreat" : "windup", start: g.elapsed, travel: 0, foot: foot(p),
      airCast: !p.onGround && canUseAir(g,skill),
    };
    if (skill.mechanic === "thunder_cross") {
      const a=p.basicAction;
      a.earnedMomentum=token?.earnedMomentum;
      a.hits=new Set();
    }
    p.face = face;
    p.jumpBuffer = 0;
    g.swordCharge = null;
    p.swordCharging = false;
    detail(g, p.basicAction, second ? (skill.mechanic==="thunder_cross"?"thunder_retreat":"swallow_retreat") : "basic_windup");
    return true;
  }

  function phase(g, action, name) {
    action.phase = name;
    action.start = g.elapsed;
    action.travel = 0;
  }

  function support(g, x) {
    const p = g.player;
    return g.platforms.some(s => s.collision !== "decor" && (!p.dropPlatform || s.id !== p.dropPlatform) &&
      Math.abs(s.y - foot(p)) < 1 && x + p.w / 2 >= s.x && x + p.w / 2 <= s.x + s.w);
  }

  function supportedAdvance(g, dx, p=g.player) {
    const origin=center(p), direction=Math.sign(dx);
    const covers=g.platforms.filter(s=>s.collision!=="decor" && p.dropPlatform!==s.id &&
      Math.abs(s.y-foot(p))<1).map(s=>[s.x,s.x+s.w]).sort((a,b)=>a[0]-b[0]);
    const merged=[];
    for(const span of covers){
      const last=merged.at(-1);
      if(last && span[0]<=last[1]+EPS)last[1]=Math.max(last[1],span[1]);
      else merged.push(span);
    }
    const ground=merged.find(s=>s[0]<=origin+EPS && origin<=s[1]+EPS);
    return ground ? direction*Math.min(Math.abs(dx),Math.max(0,direction*(ground[direction>0?1:0]-origin))) : 0;
  }

  function contacts(g, bands, cap) {
    const found = [];
    for (const enemy of g.enemies) {
      if (enemy.dead) continue;
      const hit = bands.map(side => controller().bladeContact(enemy, side)).filter(Boolean)
        .sort((a, b) => a.distance - b.distance)[0];
      if (hit) found.push(hit);
    }
    return found.sort((a, b) => a.distance - b.distance ||
      (String(a.enemy.id) < String(b.enemy.id) ? -1 : Number(a.enemy.id !== b.enemy.id))).slice(0, cap);
  }

  function resolveHit(g, action, contact, damage, element, stage) {
    if (!action.earnedMomentum) {
      action.earnedMomentum = true;
      root.DaoBladeSword.gainMomentum(g);
    }
    g.hitEnemy(contact.enemy, damage, false, false, "journey_" + action.skill.id, element,
      false, contact.position, {cast_id: action.id, skill_variant: action.skill.mechanic, phase: stage});
  }

  function thrust(g, action) {
    if (action.hit) return;
    const p = g.player, s = action.skill, y = foot(p);
    const bands = controller().bladeBands(p.x + (action.face > 0 ? p.w : 0), action.face,
      y - s.high, y - s.low, s.range, g.platforms);
    action.blade = bands;
    const contact = contacts(g, [bands], 1)[0];
    if (!contact) return;
    action.hit = true;
    resolveHit(g, action, contact, s.damage, "metal", "thrust");
    detail(g, action, "swallow_hit", {target_id: contact.enemy.id, position: contact.position});
  }

  function thunderVelocity(g,p,face,dx,dt) {
    const signed=face*dx;
    p.vx=(p.onGround?supportedAdvance(g,signed,p):signed)/dt;
  }

  function retreatLength(g,a) {
    // The projection shares exactly the static terrain step, without mutating battle state.
    const copy={...g.player};
    const duration=a.skill.retreat_time, speed=a.skill.retreat_distance/duration;
    for(let t=0;t<duration-EPS;){
      const dt=Math.min(1/120,duration-t);
      thunderVelocity(g,copy,-a.face,speed*dt,dt);
      copy.vy+=controller().config.gravity*dt;
      controller().physics(copy,g.platforms,dt,g.worldWidth);
      t+=dt;
    }
    return Math.abs(copy.x-g.player.x);
  }

  function thunderMotion(g,a,dt) {
    const advance=a.phase==="advance";
    const duration=advance?a.skill.advance_time:a.skill.retreat_time;
    const distance=advance?a.skill.advance_distance:a.skill.retreat_distance;
    if (!advance && a.retreatLength===undefined) a.retreatLength=retreatLength(g,a);
    const remaining=Math.max(0,duration-(a.motionElapsed||0));
    const step=Math.min(remaining,dt);
    thunderVelocity(g,g.player,advance?a.face:-a.face,distance/duration*step,dt);
    a.motionElapsed=(a.motionElapsed||0)+step;
  }

  function thunderAfterPhysics(g,a,previousX) {
    const p=g.player,s=a.skill,now=center(p),prior=previousX+p.w/2,y=foot(p);
    const moved=Math.abs(now-prior), advance=a.phase==="advance";
    const priorTravel=a.travel;
    a.travel+=moved;
    if (advance) {
      const origin=prior+a.face*p.w/2;
      const bands=controller().bladeBands(origin,a.face,y-s.high,y-s.low,s.range+moved,g.platforms);
      const targets=contacts(g,[bands],g.enemies.length).filter(c=>!a.hits.has(c.enemy.id));
      for (const contact of targets.slice(0,s.max_targets-a.hits.size)) {
        a.hits.add(contact.enemy.id);
        resolveHit(g,a,contact,s.damage,"metal","thunder_advance");
      }
      if(moved>EPS) {
        (g.crossingStreaks??=[]).push({from:prior,to:now,y:y-37,at:g.elapsed});
        if(g.crossingStreaks.length>24)g.crossingStreaks.shift();
      }
    } else if (!a.released && a.travel+EPS>=a.retreatLength/2) {
      a.released=true;
      const distance=a.retreatLength*s.fire_range_scale;
      const x=moved>EPS?prior+(now-prior)*Math.max(0,Math.min(1,(a.retreatLength/2-priorTravel)/moved)):now;
      const bands=controller().bladeBands(x,a.face,y-68,y-12,distance,g.platforms);
      (g.forgingEffects??=[]).push({bands,at:g.elapsed,kind:"cross"});
      g.emitBattleEvent("skill_released",{action_id:s.id,cast_id:a.id,skill_variant:s.mechanic,
        phase:"thunder_fire",element:"fire",position:[x,y-40]});
      if(distance>EPS)for(const contact of contacts(g,[bands],s.max_targets))
        resolveHit(g,a,contact,s.fire_damage,"fire","thunder_fire");
    }
  }

  // The game calls this before its one movement/terrain step.
  function beforePhysics(g, move, dt) {
    const p = g.player, a = p.basicAction;
    if (!a) return false;
    const s = a.skill;
    p.face = a.face;
    p.vx = 0;
    if (a.phase === "windup" && timeReached(g, a.start + s.startup)) {
      if (s.mechanic === "forge_edge") {
        g.forgedEdge = {id: a.id, skill: s, remaining: s.charges, expiresAt: g.elapsed + s.duration};
        phase(g, a, "recovery");
        detail(g, a, "forge_applied", {amount: s.charges});
      } else if (s.mechanic === "leap_slam") {
        a.launched = g.elapsed;
        if (a.airCast) {
          phase(g,a,"dive");
          if (p.onGround && a.windupSupport && Math.abs(a.windupSupport[1]-foot(p)) < EPS)
            a.landed = [center(p),foot(p)];
          else p.vy = Math.max(p.vy,s.dive_speed);
        } else {
          p.vy = -s.jump_speed;
          p.onGround = false;
          p.coyote = 0;
          phase(g, a, "rise");
        }
      } else {
        phase(g, a, "advance");
        if(s.mechanic !== "thunder_cross") thrust(g, a);
      }
      g.emitBattleEvent("skill_released", {action_id: s.id, cast_id: a.id,
        skill_variant: s.mechanic, phase: a.phase,
        ...(s.mechanic==="thunder_cross" && {element:"metal"}), position: [center(p), foot(p)]});
    }
    if (a.phase === "rise") {
      if (p.vy >= 0) {
        p.vy = Math.max(p.vy, s.dive_speed);
        phase(g, a, "dive");
      } else p.vx = move * s.air_speed;
    }
    if (a.phase === "advance" || a.phase === "retreat") {
      if(s.mechanic==="thunder_cross"){thunderMotion(g,a,dt);return true;}
      const advance = a.phase === "advance", duration = advance ? s.advance_time : s.retreat_time;
      const distance = advance ? s.advance_distance : s.retreat_distance;
      const remaining = Math.max(0, a.start + duration - g.elapsed + dt);
      const dx = a.face * (advance ? 1 : -1) *
        Math.max(0, Math.min(distance - a.travel, distance / duration * Math.min(dt, remaining)));
      if (!a.hit || !advance) {
        if (!a.blocked && advance && trails(g)) {
          const legal=supportedAdvance(g,dx), x=p.x+(a.face>0?p.w:0), y=foot(p);
          const sweep=controller().bladeBands(x,a.face,y-s.high,y-s.low,
            s.range+Math.abs(legal),g.platforms);
          const ahead=contacts(g,[sweep],1)[0];
          const reach=ahead ? Math.min(Math.abs(legal),Math.max(0,ahead.distance-s.range)) : Math.abs(legal);
          p.vx=a.face*reach/dt;
        } else if (!a.blocked && support(g, p.x + dx)) p.vx = dx / dt;
        else a.blocked = true;
      }
    }
    return true;
  }

  function afterPhysics(g, wasGrounded, previousX) {
    const p = g.player, a = p.basicAction;
    if (!a) return;
    if(a.skill.mechanic==="thunder_cross" && ["advance","retreat"].includes(a.phase)) {
      thunderAfterPhysics(g,a,previousX);return;
    }
    if (a.airCast && a.phase === "windup" && !wasGrounded && p.onGround)
      a.windupSupport = [center(p),foot(p)];
    if(forging(g) && a.skill.mechanic==="swallow_return" &&
       ["advance","retreat"].includes(a.phase) && Math.abs(previousX-p.x)>EPS){
      (g.swallowTrails??=[]).push({id:a.id,phase:a.phase, from:previousX+p.w/2,
        to:center(p),y:foot(p),at:g.elapsed});
      if(g.swallowTrails.length>24)g.swallowTrails.shift();
    }
    if (a.phase === "rise" || a.phase === "dive") {
      a.height = Math.max(a.height || 0, a.foot - foot(p));
      if (a.phase === "dive" && !wasGrounded && p.onGround) a.landed = [center(p), foot(p)];
    } else if (a.phase === "advance" || a.phase === "retreat") {
      a.travel += Math.abs(previousX - p.x);
      if (p.vx === 0 && Math.abs(previousX - p.x) < EPS && !a.hit) a.blocked = true;
      if (a.phase === "advance") thrust(g, a);
      if (!(forging(g) && a.skill.mechanic==="swallow_return") &&
          (a.phase === "retreat" || ember(g)) && Math.abs(previousX - p.x) > EPS &&
          (!a.ghostAt || g.elapsed >= a.ghostAt + .028)) {
        a.ghostAt = g.elapsed;
        const pose = root.DaoBladeActions?.createActionState(p,view(g));
        (g.basicGhosts ??= []).push({x:previousX, y:p.y, at:g.elapsed,
          pose:pose && {...pose, anchor:{foot:[previousX + p.w/2, foot(p)]}}});
        if(g.basicGhosts.length>5)g.basicGhosts.shift();
      }
    }
  }

  function slam(g, a) {
    const [x, y] = a.landed, s = a.skill;
    const bands = (range, top) => [-1, 1].map(face =>
      controller().bladeBands(x, face, y + top, y + s.hit_bottom, range, g.platforms));
    const waves = {action: a, x, y, at: g.elapsed, metal: bands(s.range, s.hit_top),
      fire: bands(s.fire_range, s.fire_top), due: g.elapsed + s.fire_delay};
    g.slamWave = waves;
    phase(g, a, "landing_recovery");
    detail(g, a, "slam_land", {position: [x, y]});
    for (const contact of contacts(g, waves.metal, s.max_targets)) {
      const enemy = contact.enemy;
      resolveHit(g, a, contact, s.damage, "metal", "slam");
      if (enemy.dead || enemy.kind === "dummy") continue;
      if (enemy.kind === "boss") {
        if (["idle", "recover"].includes(enemy.attackState))
          enemy.slamStaggerUntil = g.elapsed + s.boss_stagger;
      } else if (!enemy.swordLift && !enemy.slamLift) {
        enemy.slamLift = {vy: -s.lift_speed};
        enemy.attackState = "idle";
        enemy.attackTimer = 0;
        enemy.attackCd = Math.max(.24, enemy.attackCd || 0);
      }
    }
  }

  function updateEnemy(g, e, dt) {
    if (!e.slamLift) return e.slamStaggerUntil > g.elapsed;
    const airborne = {x: e.x, y: e.y, w: e.w, h: e.h, vx: 0,
      vy: e.slamLift.vy + controller().config.gravity * dt};
    controller().physics(airborne, g.platforms, dt, g.worldWidth);
    e.y = airborne.y;
    e.slamLift.vy = airborne.vy;
    if (airborne.onGround || e.y > g.height + 80) {
      if (!airborne.onGround) e.y = (e.homeY ?? g.floorY) - e.h;
      e.vy = 0;
      delete e.slamLift;
    }
    return true;
  }

  function cancel(g, reason) {
    const p = g.player, a = p.basicAction;
    if (reason !== "end") {
      finishSwallow(g,a);
      finishSwallow(g,g.basicRecast);
    }
    if (a) detail(g, a, "basic_interrupted", {phase: a.phase});
    if (a) g.emitBattleEvent("action_cancelled", {
      action_id: a.skill.id, cast_id: a.id, skill_variant: a.skill.mechanic, phase: a.phase, outcome: reason,
    });
    p.basicAction = null;
    g.basicRecast = g.basicFollow = null;
    g.thunderRecasts?.clear();
    if (reason === "end") {
      root.DaoBladeTrails?.cancel(g,"end");
      g.forgedEdge = g.slamWave = null;
      g.basicGhosts = [];
      g.crossingStreaks = [];
      g.swallowTrails = [];
      g.swallowSkid = null;
      g.forgingEffects = [];
      for (const enemy of g.enemies ?? []) {
        delete enemy.slamLift;
        delete enemy.slamStaggerUntil;
      }
    }
  }

  function tick(g) {
    if (!mode(g)) return;
    const p = g.player, a = p.basicAction, wave = g.slamWave;
    if (g.finished || p.hp <= 0) return;
    if (g.forgedEdge && timeReached(g, g.forgedEdge.expiresAt)) g.forgedEdge = null;
    if (g.basicRecast && timeReached(g, g.basicRecast.expiresAt)) {
      finishSwallow(g,g.basicRecast);
      g.basicRecast = null;
    }
    for(const [slot,token] of g.thunderRecasts??[]) if(timeReached(g,token.expiresAt))g.thunderRecasts.delete(slot);
    if(g.swallowTrails)g.swallowTrails=g.swallowTrails.filter(v=>g.elapsed-v.at<.16);
    if(g.crossingStreaks)g.crossingStreaks=g.crossingStreaks.filter(v=>g.elapsed-v.at<.11);
    if(g.forgingEffects)g.forgingEffects=g.forgingEffects.filter(v=>g.elapsed-v.at<.34);
    if (g.basicFollow && timeReached(g, g.basicFollow.expiresAt)) g.basicFollow = null;
    if (g.basicGhosts) g.basicGhosts = g.basicGhosts.filter(ghost => g.elapsed - ghost.at < .14);
    if (wave && !wave.fired && timeReached(g, wave.due)) {
      wave.fired = g.elapsed;
      const {action, x, y, fire} = wave, s = action.skill;
      detail(g, {...action, phase: "fire"}, "slam_fire", {position: [x, y]});
      for (const contact of contacts(g, fire, s.max_targets))
        resolveHit(g, action, contact, s.fire_damage, "fire", "fire");
    }
    if (wave?.fired && timeReached(g, wave.fired + .28)) g.slamWave = null;
    if (!a) return;
    const s = a.skill, age = g.elapsed - a.start;
    if(s.mechanic==="thunder_cross"){
      if(a.phase==="advance" && a.motionElapsed+EPS>=s.advance_time)phase(g,a,"recovery");
      else if(a.phase==="retreat" && a.motionElapsed+EPS>=s.retreat_time)phase(g,a,"cross_brake");
      else if(a.phase==="recovery" && age+EPS>=s.recovery){
        p.basicAction=null;
        (g.thunderRecasts??=new Map()).set(a.slot,{...a,expiresAt:g.elapsed+s.recast_window});
        detail(g,a,"thunder_recast_ready");
      }else if(a.phase==="cross_brake" && age+EPS>=s.brake)p.basicAction=null;
      return;
    }
    if (a.phase === "dive" && a.landed) {
      if (!a.airCast && a.height + EPS < s.min_height) cancel(g, "low_ceiling");
      else slam(g, a);
    } else if ((a.phase === "rise" || a.phase === "dive") &&
               (timeReached(g, a.launched + s.air_limit) || p.y > g.height + 80)) {
      cancel(g, "no_landing");
    } else if (a.phase === "advance" && age + EPS >= s.advance_time) {
      phase(g, a, "recovery");
    } else if (a.phase === "retreat" && age + EPS >= s.retreat_time) {
      if(forging(g) && s.mechanic==="swallow_return" && p.onGround)
        g.swallowSkid={x:center(p),y:foot(p),face:-a.face,at:g.elapsed};
      phase(g, a, "brake");
    } else if (a.phase === "brake" && age + EPS >= s.brake) {
      finishSwallow(g,a);
      p.basicAction = null;
      if (p.onGround) {
        g.basicFollow = {...a, expiresAt: g.elapsed + s.follow_window};
        detail(g, a, "swallow_follow_ready");
      }
    } else if ((a.phase === "landing_recovery" || a.phase === "recovery") && age + EPS >= s.recovery) {
      p.basicAction = null;
      if (s.mechanic === "swallow_return" && a.hit) {
        g.basicRecast = {...a, expiresAt: g.elapsed + s.recast_window};
        detail(g, a, "swallow_recast_ready");
      } else finishSwallow(g,a);
    }
  }

  function follow(g) {
    const token = g.basicFollow;
    if (!token || timeReached(g, token.expiresAt)) return null;
    g.basicFollow = null;
    const s = token.skill;
    return {id: token.id, skill: s, form: {
      ...controller().qingfeng.forms[0], windup: s.follow_windup, active: s.follow_active,
      recovery: s.follow_recovery, bands: [[s.follow_low, s.follow_high]],
      range: controller().qingfeng.forms[0].range + s.follow_reach,
      multiplier: s.follow_scale,
    }};
  }

  function latch(g) {
    const p = g.player, strike = p.qingfengStrike, state = g.forgedEdge;
    if (!strike || strike.basicLatched) return;
    strike.basicLatched = true;
    if (!p.onGround || !state?.remaining || timeReached(g, state.expiresAt)) return;
    const form = controller().formFor(p), enhancement = state.skill;
    const base=(strike.flow ? controller().qingfengFlow : controller().qingfeng).forms[strike.stage - 1];
    strike.form = {...form,
      range: Math.max(form.range, base.range + enhancement.reach_bonus),
      multiplier: Math.max(form.multiplier, controller().qingfeng.forms[strike.stage - 1].multiplier *
        enhancement.damage_scale),
    };
    strike.forgeId = state.id;
    if (forging(g)) {
      strike.forgeOrder=enhancement.charges-state.remaining+1;
      if(state.remaining===1) {
        strike.forgeFireShare=enhancement.final_fire_share;
        strike.form.range+=enhancement.final_reach;
        strike.form.bands=form.bands.map(([low,high])=>[Math.min(12,low),Math.max(64,high)]);
        strike.form.targets=enhancement.final_targets;
        const bands=controller().swordRegions(p,g.platforms);
        (g.forgingEffects??=[]).push({bands,at:g.elapsed,kind:strike.stage===4?"luoyue_forged":"forge"});
      }
    }
    state.remaining--;
    g.emitBattleEvent("skill_detail", {action_id: enhancement.id, cast_id: state.id, attack_id: p.attackId,
      phase: "active", skill_variant: "forge_edge", outcome: "forge_spent", amount: state.remaining});
    if (!state.remaining) g.forgedEdge = null;
  }

  function view(g) {
    const a = g.player.basicAction;
    if (!a) return null;
    const s = a.skill, age = g.elapsed - a.start;
    let [clip, stage, progress] = ["forgeEdge", "windup", age / s.startup];
    if (s.mechanic === "forge_edge" && a.phase === "recovery")
      [stage, progress] = ["recovery", age / s.recovery];
    if (s.mechanic === "leap_slam") {
      if (a.phase === "windup") clip = g.player.onGround ? "slamWindup" : "slamAirWindup";
      if (a.phase === "rise") [clip,stage,progress] = ["slamRise","windup",1 + g.player.vy / s.jump_speed];
      if (a.phase === "dive") [clip,stage,progress] = ["slamDive","release",age / .10];
      if (a.phase === "landing_recovery") [clip,stage,progress] = ["slamLand","recovery",age / s.recovery];
    }
    if(s.mechanic==="thunder_cross"){
      const back=a.phase==="retreat"||a.phase==="cross_brake";
      clip=back?"thunderCrossRetreat":"thunderCrossAdvance";
      if(a.phase==="advance"||a.phase==="retreat")
        [stage,progress]=["release",(a.motionElapsed||0)/(back?s.retreat_time:s.advance_time)];
      if(a.phase==="recovery"||a.phase==="cross_brake")
        [stage,progress]=["recovery",age/(back?s.brake:s.recovery)];
    }
    if (s.mechanic === "swallow_return") {
      clip = a.phase === "retreat" || a.phase === "brake" ? "swallowRetreat" : "swallowThrust";
      if (ember(g)) clip += "087";
      if (a.phase === "advance") [stage,progress] = ["release",age / s.advance_time];
      if (a.phase === "retreat") [stage,progress] = ["release",age / s.retreat_time];
      if (a.phase === "brake") [stage,progress] = ["recovery",age / s.brake];
      if (a.phase === "recovery") [stage,progress] = ["recovery",age / s.recovery];
    }
    return {poseClip:clip, castPhase:stage, castProgress:progress, castFacing:a.face};
  }

  function recastView(g,slot) {
    const token=tokenFor(g,slot);
    if(!trails(g) || !recast(g,slot))return null;
    return {left:Math.max(0,token.expiresAt-g.elapsed),duration:token.skill.recast_window};
  }

  function cue(g, labels) {
    if (!mode(g)) return null;
    const edges=g.forgedEdge?.remaining;
    const forge=edges ? "炉火 "+edges+"/"+g.forgedEdge.skill.charges : "";
    const token=g.basicRecast ?? g.thunderRecasts?.values().next().value;
    const returning=token && recast(g, token.slot);
    const text=returning ? (labels.slot?.(token.slot) || String(token.slot+1))+" 可后撤" :
      g.basicFollow ? (labels.slash || "普攻")+" 可拔锋" : forge;
    return text ? {text:text!==forge && forge ? text+" · "+forge : text, button:null,
      ...(returning && {recastSlot:token.slot})} : null;
  }

  function bladeVfx(g) {
    const p = g.player;
    if (!ember(g) || p.hp <= 0) return null;
    const forge = g.forgedEdge;
    const strike = p.slash > 0 ? p.qingfengStrike : null;
    const stocked = forge?.remaining > 0 && g.elapsed < forge.expiresAt;
    const age = p.slashDuration - p.slash;
    const form = strike && trails(g) && controller()?.formFor(p);
    const igniteAt = trails(g) && form ? form.windup - .04 : .11;
    const fadeAt = trails(g) && form ? form.windup + form.active + .08 : .33;
    const finisher = strike?.stage === 4 && age >= igniteAt && age < fadeAt;
    const ignition = stocked && g.elapsed - (forge.expiresAt - forge.skill.duration) < .20;
    if (forging(g)) {
      const order=strike?.forgeOrder ?? (stocked ? forge.skill.charges-forge.remaining+1 : 0);
      if(order || finisher)return {kind:"flowing_edge",strength:1,step:order,wheel:finisher,fire:Boolean(strike?.forgeFireShare)||finisher,
        heat:finisher?Math.min(1,(age-igniteAt)/.06):1,
        ignition:stocked?Math.min(1,(g.elapsed-(forge.expiresAt-forge.skill.duration))/.15):1,time:g.elapsed};
      return null;
    }
    if (finisher) {
      const strength = Math.max(0, Math.min(1, (age - igniteAt) / .035, (fadeAt - age) / .08));
      return {kind:"luoyue", strength, time:g.elapsed};
    }
    if (stocked || strike?.forgeId) {
      const growth=ignition && trails(g)
        ? Math.min(1,.27 + (g.elapsed - (forge.expiresAt - forge.skill.duration)) / .14)
        : 1;
      return {kind:ignition ? "ignite" : "forge", strength:ignition ? .88 : .54, time:g.elapsed,growth};
    }
    return null;
  }

  // 在握剑点的局部坐标作画。贴刃轮廓属于核心提示，余烬才受粒子开关控制。
  function paintBlade(ctx, effect, length = 43) {
    if (!effect?.strength) return;
    if(effect.kind==="flowing_edge"){
      const extension=Math.round(length*.30);
      const wave=Math.floor(effect.time*32);
      ctx.save();
      if(effect.wheel){
        // 给剑身本体留出三像素刃心，尖端延伸部分仍可完整着火。
        ctx.beginPath();
        ctx.rect(-64,-128,63,128);
        ctx.rect(2,-128,62,128);
        ctx.rect(-1,-128,3,128-length);
        ctx.clip();
        ctx.fillStyle="#ab7a42";
        ctx.fillRect(-2,-length-extension,4,7);
        ctx.fillRect(-4,-length-extension+7,8,length-13);
        ctx.fillStyle="#ffe8a2";
        ctx.fillRect(-1,-length-extension+4,2,length-8);
        for(let y=12;y<length+extension;y+=4){
          const flare=Math.round((3+(wave+y)%7)*effect.heat);
          if(flare<1)continue;
          ctx.fillStyle="#9f2d24";ctx.fillRect(-flare,-y,flare*2,3);
          ctx.fillStyle="#f7672b";ctx.fillRect(-Math.floor(flare/2),-y,flare,2);
          ctx.fillStyle="#fff0b8";ctx.fillRect(-1,-y,2,2);
        }
      }
      if(effect.step){
        ctx.fillStyle=["","#b8d1db","#f7d584","#ffc45d","#ffb854"][effect.step];
        for(let y=0;y<(length+extension)*effect.ignition;y+=3){
          const sway=((wave+y)%5)-2;
          if(effect.fire && y>length*.40){
            const curl=(wave+Math.floor(y/3)*7)%12;
            ctx.fillStyle="#bd341e";
            ctx.fillRect(-4+Math.floor(curl/4),-y,8+curl%3,2);
            ctx.fillStyle="#ff983d";
            ctx.fillRect(-2+Math.floor(curl/4),-y,5,2);
            ctx.fillStyle="#ffe9ae";
          }
          ctx.fillRect(sway,-y,1+(y<length?1:0),2);
        }
      }
      ctx.restore();
      return;
    }
    length=Math.round(length*(effect.growth ?? 1));
    const width = Math.round(3 + 8 * effect.strength);
    const frame = Math.floor(effect.time * 28);
    ctx.save();
    try {
      ctx.globalAlpha *= Math.min(.96, .50 + effect.strength);
      for (let y = 8; y < length; y += 3) {
        const tongue = (y + frame) % 13;
        const edge = Math.round(width * (.40 + tongue / 20));
        const bias = tongue < 6 ? -1 : 1;
        ctx.fillStyle = effect.kind === "luoyue" ? "#fc422c" : "#ed5b26";
        ctx.fillRect(-edge + bias, -y, edge * 2, 3);
        ctx.fillStyle = "#ff9d33";
        ctx.fillRect(-Math.ceil(edge * .65), -y, Math.ceil(edge * 1.3), 3);
      }
      ctx.fillStyle = "#fff7db";
      ctx.fillRect(-1, -length + 1, 2, length - 9);
    } finally { ctx.restore(); }
  }

  function drawBand(ctx, bands, y, color, height, progress) {
    ctx.fillStyle = color;
    for (const side of bands) for (const band of side) {
      const size = Math.floor(band.reach * progress);
      const top = Math.max(band.top, y - height), bottom = Math.min(band.bottom, y);
      if (size > 0 && top < bottom)
        ctx.fillRect(Math.round(band.origin - (band.face < 0 ? size : 0)),
          Math.round(top), size, Math.max(1, Math.round(bottom - top)));
    }
  }

  function drawEmberSlam(ctx, wave, time) {
    const age = time - wave.at;
    const progress = Math.min(1, .24 + age * 7);
    ctx.globalAlpha = Math.max(0, 1 - age / .185);
    drawBand(ctx, wave.metal, wave.y, "#c49d57", 9, progress);
    drawBand(ctx, wave.metal, wave.y - 2, "#fff4d4", 3, progress);
    if (wave.fired === undefined) {
      ctx.globalAlpha = .45 + .5 * Math.min(1, age / (wave.due - wave.at));
      drawBand(ctx, wave.fire, wave.y, "#f68553", 3, 1);
      return;
    }
    const flash = Math.max(0, 1 - (time - wave.fired) / .28);
    ctx.globalAlpha = flash;
    drawBand(ctx, wave.fire, wave.y, "#fd7841", 7, 1);
    ctx.save();
    ctx.beginPath();
    for (const side of wave.fire) for (const band of side)
      ctx.rect(band.origin - (band.face < 0 ? band.reach : 0), band.top, band.reach, band.bottom - band.top);
    ctx.clip();
    for (let index = -6; index <= 6; index++) {
      const x = Math.round(wave.x + index * (13 + 4 * (1 - flash)));
      const height = Math.round(flash * (17 + (Math.abs(index) * 13) % 34));
      if (height < 3) continue;
      ctx.fillStyle = "#e65335";
      ctx.fillRect(x - 5, wave.y - height + 4, 11, height - 2);
      ctx.fillStyle = "#ff9e52";
      ctx.fillRect(x - 2, wave.y - height, 6, height);
      ctx.fillStyle = "#fff2c6";
      ctx.fillRect(x, wave.y - Math.ceil(height / 2), 2, Math.ceil(height / 2));
    }
    ctx.restore();
  }

  function drawTrailSlam(g,ctx,wave,decoration) {
    const age=g.elapsed-wave.at, fired=wave.fired!==undefined;
    const bands=fired ? wave.fire : wave.metal;
    const time=fired ? g.elapsed-wave.fired : age;
    ctx.save();
    root.DaoBladeTrails.clipBands(ctx,bands);
    if(decoration && time<(fired?.28:.18)) {
      const key = fired ? "furnace-eruption" : clearSkillFx(g) ? "furnace-ground-warm" : "furnace-ground";
      g.fx?.sprite(ctx,key,Math.min(.99,time/(fired?.28:.18)),wave.x,wave.y,1,fired?.95:.79);
    }
    const reach=Math.round(Math.min(98,28+age*410));
    ctx.globalAlpha=fired?Math.max(0,1-time/.28):.91;
    for(const side of [-1,1]){
      ctx.beginPath();ctx.moveTo(wave.x,wave.y-1);
      for(let i=1;i<=8;i++)ctx.lineTo(Math.round(wave.x+side*reach*i/8),wave.y-2-(i*17)%11);
      ctx.strokeStyle=fired?"#fc7141":"#ffce6b";ctx.lineWidth=3;ctx.stroke();
      if(fired)for(let i=0;i<5;i++){
        const x=wave.x+side*(i+1)*17;
        const h=Math.round((14+(i*11)%29)*Math.max(0,1-time/.28));
        ctx.fillStyle="#f45234";ctx.fillRect(x-6,wave.y-h,13,h);
        ctx.fillStyle="#ffa446";ctx.fillRect(x-3,wave.y-h*.85,7,h*.85);
        ctx.fillStyle="#fff1af";ctx.fillRect(x,wave.y-h*.46,2,h*.46);
      }
    }
    ctx.restore();
    if(!fired){
      ctx.globalAlpha=.75;
      drawBand(ctx,wave.fire,wave.y,"#f59155",2,1);
    }
  }

  function draw(g, ctx, decoration) {
    if (!mode(g)) return;
    const p = g.player, a = p.basicAction, wave = g.slamWave, state = view(g);
    if(forging(g)){
      ctx.save();
      for(const mark of g.crossingStreaks??[]){
        const age=g.elapsed-mark.at;
        const x=Math.min(mark.from,mark.to),width=Math.abs(mark.from-mark.to);
        ctx.fillStyle=age<.045?"#ffe498":"#976239";
        ctx.fillRect(Math.round(x),Math.round(mark.y),Math.ceil(width),age<.045?3:1);
        if(age<.075){
          ctx.fillStyle="#c98738";ctx.fillRect(Math.round(x),Math.round(mark.y+6),Math.ceil(width),1);
          ctx.fillStyle="#fff3c3";ctx.fillRect(Math.round(x),Math.round(mark.y-5),Math.ceil(width*.7),1);
        }
      }
      for(const mark of g.swallowTrails??[]){
        const span=Math.abs(mark.to-mark.from), x=Math.round(Math.min(mark.to,mark.from));
        const retreat=mark.phase==="retreat";
        ctx.fillStyle=retreat?"#9eb2b5":"#fff3c7";
        ctx.fillRect(x,Math.round(mark.y-(retreat?11:37)),Math.ceil(span),retreat?1:3);
      }
      const skid=g.swallowSkid;
      if(decoration && skid && g.elapsed-skid.at<.18)
        g.fx?.sprite(ctx,"qingfeng-skid",(g.elapsed-skid.at)/.18,skid.x,skid.y,skid.face,.75);
      for(const burst of g.forgingEffects??[]){
        const age=g.elapsed-burst.at;
        for(const band of burst.bands){
          if(band.reach<=EPS)continue;
          const x=band.origin+(band.face<0?-band.reach:0);
          ctx.save();
          ctx.beginPath();ctx.rect(x,band.top,band.reach,band.bottom-band.top);ctx.clip();
          const width=Math.min(band.reach,12+Math.floor(age*1200));
          const center=(band.top+band.bottom)/2;
          const heavy=burst.kind?.startsWith("luoyue");
          if(decoration && age<.24){
            const key=heavy?"qingfeng-ember":burst.kind==="forge"?"qingfeng-gold-fire":"qingfeng-ember";
            g.fx?.sprite(ctx,key,age/.24,band.origin+band.face*Math.min(33,band.reach*.32),
              center-2,band.face,heavy?1.25:1);
          }
          if(age<.22){
            // 硬边火舌按斩击方向展开，尾部比刃尖更早熄灭。
            for(let offset=0;offset<width;offset+=3){
              const u=offset/Math.max(1,band.reach);
              const fade=Math.max(0,1-age/.22);
              const flicker=(Math.floor(age*48)+Math.floor(offset/3)*5)%7;
              const py=Math.round(center+(heavy?22*(u*u-.46):-14*u*u)+Math.floor(flicker/3));
              const envelope=heavy?3+17*Math.sin(Math.PI*u):3+10*u;
              const space=Math.min(py-band.top,band.bottom-py);
              const flame=Math.round(Math.min(space-1,envelope+flicker)*fade);
              if(flame<1)continue;
              const px=Math.round(band.origin+band.face*offset)-(band.face<0?3:0);
              ctx.fillStyle="#9e281f";ctx.fillRect(px,py-flame,3,flame*2);
              ctx.fillStyle="#f2602d";ctx.fillRect(px,py-Math.floor(flame*.7),3,Math.ceil(flame*1.2));
              if(age<.15){
                ctx.fillStyle="#ffdda0";ctx.fillRect(px,py-1,3,Math.min(3,flame));
              }
            }
          }
          for(let i=0;i<9;i++){
            const along=band.reach*(i+1)/10;
            if(along>width)continue;
            const px=Math.round(band.origin+band.face*along);
            const py=Math.round(center-((i*17)%19)-age*25);
            if(age<.22){
              ctx.fillStyle=i%3?"#ec5428":"#ffaf4e";
              ctx.fillRect(px,py,Math.max(1,5-Math.floor(age*18)),2+i%3);
            }else if(decoration){
              ctx.fillStyle="#24202a";
              ctx.fillRect(px+band.face*Math.floor(age*14),py-Math.floor(age*22),age<.29?2:1,1);
            }
          }
          ctx.restore();
        }
      }
      ctx.restore();
    }
    const actionState = root.DaoBladeActions?.createActionState(p,state);
    const grip = g.characterArt?.gripForState?.(actionState);
    const handX = center(p) + p.face * (grip?.offset[0] ?? 9);
    const handY = foot(p) + (grip?.offset[1] ?? -38);
    ctx.save();
    if (a?.skill.mechanic === "leap_slam" && ["rise","dive"].includes(a.phase)) {
      const growth = a.phase === "dive" ? 1 : Math.max(0, 1 + p.vy / a.skill.jump_speed);
      if (clearSkillFx(g)) {
        if (grip && actionState && growth > 0) {
          const [x, y] = actionState.anchor.foot;
          const facing = actionState.facing;
          const progress = Math.max(0, Math.min(1, state.castProgress));
          ctx.save();
          ctx.translate(Math.round(x) + facing * grip.offset[0], Math.round(y) + grip.offset[1]);
          ctx.scale(facing, 1);
          ctx.rotate(grip.angle - Math.PI/2);
          ctx.globalAlpha *= a.phase === "dive" ? .40 - .25 * progress : .15 + .25 * progress;
          ctx.fillStyle = "#f5c66e";
          ctx.beginPath();
          ctx.moveTo(jianTip - 3, -2);
          ctx.lineTo(jianTip + Math.round(18 * (a.phase === "dive" ? 1 : progress)), 0);
          ctx.lineTo(jianTip - 3, 2);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }
      } else {
        const length = Math.round(36 * (1 + .8 * growth));
        ctx.save();
        ctx.translate(Math.round(handX), Math.round(handY));
        ctx.scale(p.face,1);
        ctx.rotate(grip ? grip.angle - Math.PI/2 : (a.phase === "dive" ? .9 : -.8));
        ctx.globalAlpha *= .70;
        ctx.fillStyle = "#b4ccd9";
        ctx.fillRect(4,-4,length-4,8);
        ctx.fillStyle = "#fcffff";
        ctx.fillRect(6,-1,length-9,2);
        ctx.restore();
      }
    }
    if (wave && trails(g)) {
      drawTrailSlam(g,ctx,wave,decoration);
    } else if (wave && ember(g)) {
      drawEmberSlam(ctx, wave, g.elapsed);
    } else if (wave) {
      const age = g.elapsed - wave.at, fired = wave.fired;
      ctx.globalAlpha = Math.max(.14, 1 - age * 4.8);
      drawBand(ctx,wave.metal,wave.y,"#f8e7bc",4,Math.min(1,.25+age*8));
      ctx.globalAlpha = fired ? Math.max(0,1-(g.elapsed-fired)*3.55) : .72;
      drawBand(ctx,wave.fire,wave.y,fired?"#f4743c":"#d98953",
        fired ? 12 + Math.round(12 * Math.max(0,1-(g.elapsed-fired)*6)) : 2,1);
      if (fired) {
        const age = g.elapsed-fired, energy = Math.max(0,1-age/.28);
        ctx.save();
        ctx.beginPath();
        for(const side of wave.fire) for(const band of side)
          ctx.rect(band.origin-(band.face<0?band.reach:0),band.top,band.reach,band.bottom-band.top);
        ctx.clip();
        for(let i=-5;i<=5;i++){
          const x=Math.round(wave.x+i*(13+age*38));
          const height=Math.round(energy*(22+(Math.abs(i)*11)%29));
          if(height<2)continue;
          ctx.fillStyle="#e76e38";ctx.fillRect(x-5,wave.y-height,10,height);
          ctx.fillStyle="#ffaf56";ctx.fillRect(x-3,wave.y-height+6,6,Math.max(2,height-6));
          ctx.fillStyle="#fff0ab";ctx.fillRect(x-1,wave.y-height*.33,3,height*.33);
        }
        ctx.restore();
        drawBand(ctx,wave.fire,wave.y,"#ffce76",3,1);
      }
    }
    const strike=p.qingfengStrike;
    if (!ember(g) && strike?.forgeId && p.slash>0) {
      const stage=controller().phase(p);
      ctx.globalAlpha=stage==="active"?.72:.35;
      ctx.save();
      if (stage==="active") {
        ctx.beginPath();
        for(const band of controller().swordRegions(p,g.platforms)){
          const origin=p.face>0 ? Math.min(band.origin,handX) : Math.max(band.origin,handX);
          const end=band.origin+band.face*band.reach;
          ctx.rect(Math.min(origin,end),band.top,Math.abs(end-origin),band.bottom-band.top);
        }
        ctx.clip();
      }
      ctx.translate(Math.round(handX),Math.round(handY));
      ctx.scale(strike.facing,1);
      ctx.rotate((grip?.angle ?? 1.6)-Math.PI/2);
      ctx.fillStyle=strike.stage===4 ? "#ff8e45" : "#e3ad6a";
      ctx.fillRect(16,-3,22,2);
      ctx.fillRect(36,-4,6,3);
      if(stage==="active"){
        ctx.fillStyle="#fff0bb";ctx.fillRect(26,-2,14,1);
        ctx.fillStyle="#f77d44";ctx.fillRect(37,2,7,2);
      }
      ctx.restore();
    }
    if (g.forgedEdge?.remaining) {
      ctx.globalAlpha=.85;
      ctx.fillStyle="#ffad55";
      for (let i=0;i<g.forgedEdge.remaining;i++)
        ctx.fillRect(Math.round(handX - 6 + i*4),Math.round(handY+6),2,2);
    }
    if(forging(g) && decoration && a?.phase==="advance"){
      const progress = Math.min(.99,(g.elapsed-a.start)/a.skill.advance_time);
      if (clearSkillFx(g) && a.skill.mechanic === "thunder_cross") {
        if (grip && actionState) {
          const [x, y] = actionState.anchor.foot;
          const facing = actionState.facing;
          const hx = Math.round(x) + facing * grip.offset[0];
          const hy = Math.round(y) + grip.offset[1];
          const forward = Math.sin(grip.angle) * jianTip;
          const rise = -Math.cos(grip.angle) * jianTip;
          const start = hx + facing * forward * 2/3;
          const end = hx + facing * (forward + 12);
          const top = Math.min(hy + rise * 2/3, hy + rise) - 8;
          const bottom = Math.max(hy + rise * 2/3, hy + rise) + 8;
          // Trace walls from the actor so a tip already beyond a wall cannot leak light.
          const row = controller().bladeBands(x,facing,top,bottom,Math.max(0,(end-x)*facing),g.platforms);
          ctx.save();
          root.DaoBladeTrails.clipBands(ctx,[row]);
          ctx.beginPath();
          ctx.rect(Math.min(start,end),top,Math.abs(end-start),bottom-top);
          ctx.clip();
          g.fx?.sprite(ctx,"qingfeng-point",progress,start,hy+rise*2/3,facing,.85);
          ctx.restore();
        }
      } else {
        const row=a.skill.mechanic==="swallow_return"?a.blade:controller().bladeBands(center(p),a.face,handY-12,handY+12,46,g.platforms);
        if(row?.length){
          ctx.save();
          root.DaoBladeTrails.clipBands(ctx,[row]);
          g.fx?.sprite(ctx,"qingfeng-point",progress,
            a.skill.mechanic==="swallow_return"?p.x+(a.face>0?p.w:0):center(p),handY,a.face,.85);
          ctx.restore();
        }
      }
    }
    if (a?.phase === "advance" && a.blade) {
      ctx.globalAlpha=.74;
      drawBand(ctx,[a.blade],handY+3,"#f5edd0",3,.94);
    }
    if (ember(g) && a?.phase === "retreat" && decoration) {
      const age = g.elapsed - a.start;
      const tone = Math.max(0, 1 - age / .105);
      const base = center(p) + a.face * a.travel;
      ctx.globalAlpha = tone * .83;
      ctx.fillStyle = "#e5ccb1";
      for (let index = 0; index < 4; index++)
        ctx.fillRect(Math.round(base + a.face * (9 + index * (4 + age * 35))),
          Math.round(foot(p) - 2 - index - age * index * 27), 3, 2);
    }
    if (decoration && !(forging(g) && a?.skill.mechanic==="swallow_return")) for (const ghost of g.basicGhosts ?? []) {
      ctx.globalAlpha=(1-(g.elapsed-ghost.at)/.14)*.25;
      if(ghost.pose && g.characterArt?.drawState(ctx,ghost.pose,"#9baec8",g.lab?.cosmetic||"plain",{ghost:true}))continue;
      ctx.fillStyle="#9baec8";
      ctx.fillRect(Math.round(ghost.x+9),Math.round(ghost.y+12),18,27);
      ctx.fillRect(Math.round(ghost.x+4),Math.round(ghost.y+40),20,12);
    }
    ctx.restore();
  }

  const api = {mode, ember, trails, forging, clearSkillFx, canUseAir, recast, begin, beforePhysics, afterPhysics, tick, updateEnemy, cancel, follow, latch, view, cue, recastView, draw, bladeVfx, paintBlade};
  root.DaoBladeGoldBasics = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(globalThis);
