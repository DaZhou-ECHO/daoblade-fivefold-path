"use strict";
(function (root) {
  const EPS = 1e-8;
  const profile = "gold_fire_basics_v2";
  const controller = () => root.DaoBladeController;
  const foot = p => p.y + p.h;
  const center = p => p.x + p.w / 2;
  const mode = g => g.lab?.gold_fire_basic_profile === profile;
  const ember = g => mode(g) && g.lab.gold_fire_basic_revision === "ember_motion_v1";
  const timeReached = (g, deadline) => g.elapsed + EPS >= deadline;

  function detail(g, action, outcome, extra = {}) {
    g.emitBattleEvent("skill_detail", {
      action_id: action.skill.id, cast_id: action.id, skill_variant: action.skill.mechanic,
      phase: action.phase, position: [center(g.player), foot(g.player)], outcome, ...extra,
    });
  }

  function recast(g, slot) {
    const token = g.basicRecast;
    return Boolean(mode(g) && token && token.slot === slot && !timeReached(g, token.expiresAt));
  }

  function begin(g, slot) {
    const p = g.player, skill = g.lab.skills[slot], second = recast(g, slot);
    if (!mode(g) || !skill.mechanic || !p.onGround || p.basicAction) return false;
    if (!second && (p.qi < skill.cost || p.skillCooldowns[slot] > 0)) return false;
    const token = second ? g.basicRecast : null;
    if (second) g.basicRecast = null;
    else {
      p.qi -= skill.cost;
      p.skillCooldowns[slot] = skill.cooldown;
      g.basicSequence = (g.basicSequence || 0) + 1;
    }
    const face = token?.face ?? p.face;
    p.basicAction = {
      skill, slot, face, id: token?.id ?? g.basicSequence,
      phase: second ? "retreat" : "windup", start: g.elapsed, travel: 0, foot: foot(p),
    };
    p.face = face;
    p.jumpBuffer = 0;
    g.swordCharge = null;
    p.swordCharging = false;
    detail(g, p.basicAction, second ? "swallow_retreat" : "basic_windup");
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
        p.vy = -s.jump_speed;
        p.onGround = false;
        p.coyote = 0;
        a.launched = g.elapsed;
        phase(g, a, "rise");
      } else {
        phase(g, a, "advance");
        thrust(g, a);
      }
      g.emitBattleEvent("skill_released", {action_id: s.id, cast_id: a.id,
        skill_variant: s.mechanic, phase: a.phase, position: [center(p), foot(p)]});
    }
    if (a.phase === "rise") {
      if (p.vy >= 0) {
        p.vy = Math.max(p.vy, s.dive_speed);
        phase(g, a, "dive");
      } else p.vx = move * s.air_speed;
    }
    if (a.phase === "advance" || a.phase === "retreat") {
      const advance = a.phase === "advance", duration = advance ? s.advance_time : s.retreat_time;
      const distance = advance ? s.advance_distance : s.retreat_distance;
      const remaining = Math.max(0, a.start + duration - g.elapsed + dt);
      const dx = a.face * (advance ? 1 : -1) *
        Math.max(0, Math.min(distance - a.travel, distance / duration * Math.min(dt, remaining)));
      if (!a.hit || !advance) {
        if (!a.blocked && support(g, p.x + dx)) p.vx = dx / dt;
        else a.blocked = true;
      }
    }
    return true;
  }

  function afterPhysics(g, wasGrounded, previousX) {
    const p = g.player, a = p.basicAction;
    if (!a) return;
    if (a.phase === "rise" || a.phase === "dive") {
      a.height = Math.max(a.height || 0, a.foot - foot(p));
      if (a.phase === "dive" && !wasGrounded && p.onGround) a.landed = [center(p), foot(p)];
    } else if (a.phase === "advance" || a.phase === "retreat") {
      a.travel += Math.abs(previousX - p.x);
      if (p.vx === 0 && Math.abs(previousX - p.x) < EPS && !a.hit) a.blocked = true;
      if (a.phase === "advance") thrust(g, a);
      if ((a.phase === "retreat" || ember(g)) && Math.abs(previousX - p.x) > EPS &&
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
    if (a) detail(g, a, "basic_interrupted", {phase: a.phase});
    if (a) g.emitBattleEvent("action_cancelled", {
      action_id: a.skill.id, cast_id: a.id, skill_variant: a.skill.mechanic, phase: a.phase, outcome: reason,
    });
    p.basicAction = null;
    g.basicRecast = g.basicFollow = null;
    if (reason === "end") {
      g.forgedEdge = g.slamWave = null;
      g.basicGhosts = [];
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
    if (g.basicRecast && timeReached(g, g.basicRecast.expiresAt)) g.basicRecast = null;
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
    if (a.phase === "dive" && a.landed) {
      if (a.height + EPS < s.min_height) cancel(g, "low_ceiling");
      else slam(g, a);
    } else if ((a.phase === "rise" || a.phase === "dive") &&
               (timeReached(g, a.launched + s.air_limit) || p.y > g.height + 80)) {
      cancel(g, "no_landing");
    } else if (a.phase === "advance" && age + EPS >= s.advance_time) {
      phase(g, a, "recovery");
    } else if (a.phase === "retreat" && age + EPS >= s.retreat_time) {
      phase(g, a, "brake");
    } else if (a.phase === "brake" && age + EPS >= s.brake) {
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
      }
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
    strike.form = {...form,
      range: Math.max(form.range, controller().qingfeng.forms[strike.stage - 1].range + enhancement.reach_bonus),
      multiplier: Math.max(form.multiplier, controller().qingfeng.forms[strike.stage - 1].multiplier *
        enhancement.damage_scale),
    };
    strike.forgeId = state.id;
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
      if (a.phase === "windup") clip = "slamWindup";
      if (a.phase === "rise") [clip,stage,progress] = ["slamRise","windup",1 + g.player.vy / s.jump_speed];
      if (a.phase === "dive") [clip,stage,progress] = ["slamDive","release",age / .12];
      if (a.phase === "landing_recovery") [clip,stage,progress] = ["slamLand","recovery",age / s.recovery];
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

  function cue(g, labels) {
    if (!mode(g)) return null;
    const edges=g.forgedEdge?.remaining;
    const forge=edges ? "炉火 "+edges+"/"+g.forgedEdge.skill.charges : "";
    const token=g.basicRecast;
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
    const finisher = strike?.stage === 4 && age >= .11 && age < .33;
    const ignition = stocked && g.elapsed - (forge.expiresAt - forge.skill.duration) < .20;
    if (finisher) {
      const strength = Math.max(0, Math.min(1, (age - .11) / .035, (.33 - age) / .08));
      return {kind:"luoyue", strength, time:g.elapsed};
    }
    if (stocked || strike?.forgeId)
      return {kind:ignition ? "ignite" : "forge", strength:ignition ? .88 : .54, time:g.elapsed};
    return null;
  }

  // 在握剑点的局部坐标作画。贴刃轮廓属于核心提示，余烬才受粒子开关控制。
  function paintBlade(ctx, effect, length = 43) {
    if (!effect?.strength) return;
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

  function draw(g, ctx, decoration) {
    if (!mode(g)) return;
    const p = g.player, a = p.basicAction, wave = g.slamWave, state = view(g);
    const grip = g.characterArt?.gripForState?.(root.DaoBladeActions?.createActionState(p,state));
    const handX = center(p) + p.face * (grip?.offset[0] ?? 9);
    const handY = foot(p) + (grip?.offset[1] ?? -38);
    ctx.save();
    if (a?.skill.mechanic === "leap_slam" && ["rise","dive"].includes(a.phase)) {
      const growth = a.phase === "dive" ? 1 : Math.max(0, 1 + p.vy / a.skill.jump_speed);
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
    if (wave && ember(g)) {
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
    if (decoration) for (const ghost of g.basicGhosts ?? []) {
      ctx.globalAlpha=(1-(g.elapsed-ghost.at)/.14)*.25;
      if(ghost.pose && g.characterArt?.drawState(ctx,ghost.pose,"#9baec8",g.lab?.cosmetic||"plain",{ghost:true}))continue;
      ctx.fillStyle="#9baec8";
      ctx.fillRect(Math.round(ghost.x+9),Math.round(ghost.y+12),18,27);
      ctx.fillRect(Math.round(ghost.x+4),Math.round(ghost.y+40),20,12);
    }
    ctx.restore();
  }

  const api = {mode, ember, recast, begin, beforePhysics, afterPhysics, tick, updateEnemy, cancel, follow, latch, view, cue, draw, bladeVfx, paintBlade};
  root.DaoBladeGoldBasics = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(globalThis);
