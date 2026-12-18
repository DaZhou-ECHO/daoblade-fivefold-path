"use strict";

// 角色美术只读取动作状态，绝不修改玩家位置、碰撞箱或战斗数值。
(function (root) {
  const actions = root.DaoBladeActions || (typeof module !== "undefined" && module.exports ? require("./action-state.js") : null);
  const localAsset = value => typeof value === "string"
    && /^\/static\/sprites\/[A-Za-z0-9_./-]+\.png$/.test(value)
    && !value.includes("..");
  const point = (value, width, height) => Array.isArray(value) && value.length === 2
    && value.every(Number.isInteger) && value[0] >= 0 && value[0] < width
    && value[1] >= 0 && value[1] < height;

  function validManifest(data) {
    if (!data || data.schemaVersion !== 1 || !Array.isArray(data.frameSize)
        || data.frameSize[0] !== 64 || data.frameSize[1] !== 96
        || !point(data.foot, 64, 96) || !data.animations || !data.weapon) return false;
    if (!Array.isArray(data.weapon.size) || data.weapon.size.length !== 2
        || !data.weapon.size.every(size => Number.isInteger(size) && size > 0 && size <= 128)
        || !point(data.weapon.grip, ...data.weapon.size) || !localAsset(data.weapon.src)) return false;
    if(data.clips && (typeof data.clips!=="object" || Object.values(data.clips).some(clip =>
      !clip || !localAsset(clip.src) || !Number.isInteger(clip.frameCount) || clip.frameCount<2 || clip.frameCount>32 || !Number.isFinite(clip.fps) || clip.fps<=0 || clip.fps>30
      || !Array.isArray(clip.frames) || clip.frames.length!==clip.frameCount
      || (clip.phaseFrames && (!Array.isArray(clip.phaseFrames) || clip.phaseFrames.length !== 3
        || clip.phaseFrames.some(count => !Number.isInteger(count) || count < 1)
        || clip.phaseFrames.reduce((a,b)=>a+b,0) !== clip.frameCount))
      || clip.frames.some(f=>!point(f.hand,64,96)||!Number.isFinite(f.weaponAngle)
        || (f.assistHand && !point(f.assistHand,64,96))))))return false;
    return ["idle", "run"].every(key => {
      const action = data.animations[key];
      return action && localAsset(action.src) && Number.isInteger(action.frameCount)
        && action.frameCount > 1 && action.frameCount <= 32
        && Number.isFinite(action.fps) && action.fps > 0 && action.fps <= 30
        && Array.isArray(action.frames) && action.frames.length === action.frameCount
        && action.frames.every(frame => frame && point(frame.hand, 64, 96)
          && Number.isFinite(frame.weaponAngle));
    });
  }

  const selectAction = player => actions?.selectAction(player) || null;

  // 只消费已有计时器。腰部以上与腿部分层，脚底不随上身摆动。
  // 动作起落均回到基础握点/剑角；不向战斗对象写入渲染状态。
  const clamp01 = value => Math.max(0, Math.min(1, value));
  // 以现有竖直速度驱动腿部，跨越最高点时连续恢复；不添加物理计时器。
  function airborneLegs(state) {
    if (state.motion.on_ground || !state.feedback.alive) return null;
    const rise = clamp01(-state.motion.vy / 500);
    const fall = clamp01(state.motion.vy / 500);
    return [
      { x: 26, sourceX: 0, thigh: -.75 * rise + .08 * fall, knee: 1.25 * rise + .06 * fall },
      { x: 39, sourceX: 32, thigh: .45 * rise - .12 * fall, knee: .8 * rise + .12 * fall },
    ];
  }

  function drawLegs(ctx, image, legs, footX, footY) {
    for (const leg of legs) {
      ctx.save();
      try {
        ctx.translate(leg.x - footX, 66 - footY);
        ctx.rotate(leg.thigh);
        ctx.drawImage(image, leg.sourceX, 66, 32, 11, leg.sourceX - leg.x, 0, 32, 11);
        ctx.translate(0, 11);
        ctx.rotate(leg.knee);
        ctx.drawImage(image, leg.sourceX, 77, 32, 19, leg.sourceX - leg.x, 0, 32, 19);
      } finally { ctx.restore(); }
    }
  }
  const DEFEAT_DURATION = actions?.DEFEAT_DURATION || 1.05;
  function keyframe(progress, keys) {
    for (let i = 1; i < keys.length; i += 1) {
      if (progress <= keys[i][0]) {
        const a = keys[i - 1], b = keys[i];
        const t = clamp01((progress - a[0]) / (b[0] - a[0]));
        return a[1] + (b[1] - a[1]) * t * t * (3 - 2 * t);
      }
    }
    return keys.at(-1)[1];
  }

  // 固定脚底，利用身体重心和同一握剑点的角度表现不同发力方式。
  const castPoses = {
    sword_ultimate: {lean:[-.12,.19], blade:[0,Math.PI / 2]},
  };
  function thrustPose(phase, progress, resting) {
    const t = clamp01(progress);
    if (phase === "windup") return {lean:-.43 * t, weaponAngle:resting + .38 * t};
    if (phase === "release") return {lean:.49, weaponAngle:Math.PI / 2};
    return {lean:keyframe(t, [[0,.49],[.45,-.13],[1,0]]),
      weaponAngle:keyframe(t, [[0,Math.PI / 2],[.45,.86],[1,resting]])};
  }

  function retreatPose(phase, progress, resting) {
    const t = clamp01(progress);
    if (phase === "windup") return {lean:keyframe(t, [[0,0],[.3,-.24],[1,-.38]]),
      weaponAngle:keyframe(t, [[0,resting],[.55,-.8],[1,-.95]])};
    if (phase === "release") return {lean:.26, weaponAngle:2.32};
    return {lean:keyframe(t, [[0,.26],[.36,.12],[1,0]]),
      weaponAngle:keyframe(t, [[0,2.32],[.4,2.82],[1,resting]])};
  }

  function thrustGrip(pose, hand = [48,53], foot = [32,90]) {
    const dx = hand[0] - foot[0], dy = hand[1] - 66;
    return [dx * Math.cos(pose.lean) - dy * Math.sin(pose.lean),
      66 - foot[1] + dx * Math.sin(pose.lean) + dy * Math.cos(pose.lean)];
  }

  function cultivationPose(state, base) {
    if (state.skill_id === "metal_thrust" && state.skill_phase) {
      return {...base, action:"qi", imageKey:"idle", index:0, rig:true,
        ...thrustPose(state.skill_phase, state.skill_progress, base.weaponAngle)};
    }
    if (state.skill_id === "retreat_slash" && state.skill_phase) {
      return {...base, action:"qi", imageKey:"idle", index:0, rig:true,
        ...retreatPose(state.skill_phase, state.skill_progress, base.weaponAngle)};
    }
    const pose = castPoses[state.skill_id];
    if (!pose || !state.skill_phase) return null;
    const pair = (name, resting) => {
      const [gather, strike] = pose[name];
      const points = state.skill_phase === "windup" ? [resting, gather]
        : state.skill_phase === "release" ? [strike, strike] : [strike, resting];
      return keyframe(state.skill_progress, [[0, points[0]], [1, points[1]]]);
    };
    return { ...base, action:"qi", imageKey:"idle", index:0, rig:true,
      lean:pair("lean", 0), weaponAngle:pair("blade", base.weaponAngle) };
  }

  function combatPose(state, action, base) {
    const skill = cultivationPose(state, base);
    if (skill) return skill;
    let lean = 0, angle = base.weaponAngle;
    if (action === "slash") {
      const progress = state.progress;
      const reverse = state.combo === 2;
      const heavy = state.combo === 3;
      angle = keyframe(progress, [[0, angle], [.16, reverse ? 2.8 : -.65],
        [.3, reverse ? 3.2 : .1], [.7, reverse ? .05 : heavy ? 4.25 : 2.8],
        [1, angle]]);
      lean = keyframe(progress, [[0, 0], [.16, -.1], [.64, heavy ? .2 : .12], [1, 0]]);
    } else if (action === "block") {
      angle = .1; lean = -.07;
    } else if (action === "qi") {
      const pulse = Math.sin(Math.PI * (1 - state.progress));
      angle += (Math.PI / 2 - angle) * pulse; lean = .1 * pulse;
    } else if (action === "dash") {
      const pulse = Math.sin(Math.PI * (1 - state.progress));
      lean = .28 * pulse; angle += .45 * pulse;
    } else if (action === "hurt") {
      lean = -.19 * Math.sin(Math.PI * (1 - state.progress));
      angle -= .3 * Math.sin(Math.PI * (1 - state.progress));
    } else if (action === "jump" || action === "fall") {
      lean = action === "jump" ? -.08 : .08;
      angle += action === "jump" ? -.2 : .2;
    } else if (action === "death") {
      const progress = state.progress;
      const rootAngle = keyframe(progress, [[0, 0], [.18, -.12], [.42, .52],
        [.78, Math.PI / 2], [.9, 1.48], [1, Math.PI / 2]]);
      return { ...base, action, imageKey: "idle", index: 0, lean: 0, rig: true,
        weaponAngle: keyframe(progress, [[0, angle], [.35, .8], [.78, .08], [1, 0]]),
        rootAngle, rootX: 8 * progress,
        rootY: state.feedback.death_drop - 20 * Math.abs(Math.sin(rootAngle)) };
    }
    const pose=state.sword_pose;
    if(pose){
      const t=state.progress,pulse=Math.sin(Math.PI*t);
      const angles={li:1.7,gen:.15,zhen:2.2,kun:3.5,xun:-.5,qian:1.55,kan:.8,dui:2.7,
        "li-gen":.15,"gen-zhen":1.55,"zhen-kun":3.5,"kun-xun":1.5,"xun-qian":-1.4,"qian-kan":1.3,"kan-dui":-.8,"dui-li":2.7};
      if(pose==="lift"){angle=keyframe(t,[[0,3.4],[.2,3.7],[.5,.1],[1,base.weaponAngle]]);lean=-.12*pulse;}
      else if(pose==="dive"){angle=3.15;lean=.12;}
      else if(pose==="charge"){angle=-.65;lean=-.12;}
      else {angle=keyframe(t,[[0,base.weaponAngle],[.32,angles[pose]??1.5],[.7,angles[pose]??1.5],[1,base.weaponAngle]]);lean=(pose.includes("gen")?-.08:.16)*pulse;}
    }
    return { ...base, action, imageKey: "idle", index: 0, lean, weaponAngle: angle, rig: true };
  }

  function drawEffects(ctx, state, frame, color) {
    const hx = frame.hand[0] - 32, hy = frame.hand[1] - 90;
    ctx.strokeStyle = color;
    if (frame.action === "slash") {
      const progress = state.progress;
      if (progress > .18 && progress < .9) {
        const direction = state.combo === 2 ? -1 : 1;
        const end = frame.weaponAngle - Math.PI / 2;
        ctx.globalAlpha *= Math.sin(progress * Math.PI) * .7;
        ctx.lineWidth = state.combo === 3 ? 8 : 5;
        ctx.beginPath(); ctx.arc(hx, hy, 49, end - direction * .8, end, direction < 0); ctx.stroke();
      }
    } else if (frame.action === "block") {
      ctx.strokeStyle = state.feedback.block_flash ? "#fff0a5" : color;
      ctx.lineWidth = state.feedback.block_flash ? 5 : 2;
      ctx.beginPath(); ctx.arc(hx, hy, 32, -1.3, 1.3); ctx.stroke();
    } else if (frame.action === "qi" && !state.skill_phase) {
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(hx + 16, hy, 16 + (1 - state.progress) * .25 * 25, 0, Math.PI * 2); ctx.stroke();
      if (state.skill_id) {
        ctx.fillStyle = color;
        for (let i = 0; i < 3; i += 1) ctx.fillRect(hx + 12 + i * 3, hy - 27 + i * 7, 18 - i * 3, 2);
      }
    }
  }

  const qingfengPaths={
    zhaoxi:[[0,-2],[34,-4],[59,0],[29,3],[1,2]],
    huilan:[[-8,5],[10,-9],[41,-10],[58,-2],[36,4],[8,6]],
    qifeng:[[-3,15],[9,12],[35,-5],[46,-22],[30,-12],[16,-2]],
    luoyue:[[-8,-29],[10,-23],[44,-6],[67,9],[43,9],[13,-7]],
  };

  function drawQingfengTrail(ctx,state,frame,footX,footY,regions) {
    const sword=state.normal_sword, [ ,start,end]=sword.boundaries;
    const t=(state.progress-start)/(end-start);
    if (state.phase!=="active") {
      const warm=sword.finisher && (state.phase==="windup" && state.progress>=start*.78 ||
        state.phase==="recovery" && state.progress<end+.12);
      if (!warm) return;
      ctx.save();
      ctx.translate(frame.hand[0]-footX,frame.hand[1]-footY);
      ctx.rotate(frame.weaponAngle);
      ctx.fillStyle="#d87942";ctx.fillRect(1,-36,2,12);ctx.fillRect(-3,-42,2,3);
      ctx.fillStyle="#ffe4a3";ctx.fillRect(0,-39,1,21);
      ctx.restore();
      return;
    }

    if (regions && !regions.some(band=>band.reach>0)) return;
    ctx.save();
    const x=frame.hand[0]-footX,y=frame.hand[1]-footY;
    if(regions?.length) {
      const [worldX,worldY]=state.anchor.foot;
      ctx.beginPath();
      for(const band of regions){
        const origin=state.facing*(band.origin-worldX), from=Math.min(origin-3,x-10);
        ctx.rect(from,band.top-worldY,origin+band.reach-from,band.bottom-band.top);
      }
      ctx.clip();
    }
    ctx.translate(x,y);
    ctx.globalAlpha*=.85-.27*t;
    ctx.fillStyle="#dcb879";
    const points=qingfengPaths[sword.id];
    if (sword.id==="qifeng" && t<.5)ctx.translate(2,10);
    if (sword.id==="luoyue" && t>=.5)ctx.translate(0,9);
    ctx.beginPath();
    points.forEach(([x1,y1],i)=>i?ctx.lineTo(x1,y1):ctx.moveTo(x1,y1));
    ctx.closePath();ctx.fill();
    ctx.strokeStyle="#fff5d8";ctx.lineWidth=sword.finisher?3:2;
    ctx.beginPath();ctx.moveTo(...points[1]);ctx.lineTo(...points[2]);ctx.lineTo(...points[3]);ctx.stroke();
    ctx.restore();
  }

  const COSMETICS = Object.freeze({
    plain: { color: "#b6dbe6" }, azure: { color: "#6ee6bd" },
    sunset: { color: "#ff9b75" }, frost: { color: "#91d9ff" },
  });
  function drawCosmeticSword(ctx, id) {
    const color = COSMETICS[id]?.color;
    if (!color || id === "plain") return false;
    ctx.save();
    try {
      ctx.translate(-10, -53);
      const azure = id === "azure";
      ctx.shadowColor = color;
      ctx.shadowBlur = azure ? 0 : 10;
      ctx.fillStyle = "#27343d"; ctx.fillRect(8, 48, 4, 15);
      if (azure) {
        ctx.fillStyle = "#517671";
        ctx.fillRect(8, 42, 4, 7);
        ctx.fillStyle = "#a0bfab";
        ctx.fillRect(9, 42, 2, 5);
      }
      ctx.fillStyle = "#d6af72"; ctx.fillRect(3, 47, 14, 4);
      ctx.fillStyle = azure ? "#529e8f" : color;
      if (azure) ctx.shadowBlur = 3;
      ctx.beginPath();
      if (azure) {ctx.moveTo(10, 1);ctx.lineTo(15, 13);ctx.lineTo(12, 43);ctx.lineTo(8, 43);ctx.lineTo(5, 13);}
      else if (id === "sunset") {ctx.moveTo(10, 0);ctx.lineTo(17, 14);ctx.lineTo(15, 39);ctx.lineTo(13, 45);ctx.lineTo(7, 45);ctx.lineTo(5, 39);ctx.lineTo(3, 14);}
      else {ctx.moveTo(10, 2);ctx.lineTo(15, 18);ctx.lineTo(16, 28);ctx.lineTo(12, 44);ctx.lineTo(8, 44);ctx.lineTo(4, 28);ctx.lineTo(5, 18);}
      ctx.closePath();ctx.fill();
      ctx.shadowBlur = 0;
      ctx.fillStyle = azure ? "#c4eadf" : "#f9fff1";
      ctx.fillRect(9, 8, 2, 33);
      if (id === "sunset") {ctx.fillStyle="#ffde95";ctx.fillRect(5,18,2,8);ctx.fillRect(13,26,2,7);}
      if (id === "frost") {ctx.fillStyle="#e5f9ff";ctx.fillRect(3,25,3,3);ctx.fillRect(14,21,3,3);}
    } finally {ctx.restore();}
    return true;
  }

  // 显示帧只读取真实动作阶段，前摇两姿态共享同一个前摇时段。
  function phaseBoundaries(state) {
    if (state?.normal_sword) return state.normal_sword.boundaries;
    if (state?.action_id==="guardRiposte") {
      const {windup,active,recovery}=(state.held_guard?root.DaoBladeController.heldGuard:root.DaoBladeController.swordGuard).riposte;
      const duration=windup+active+recovery;
      return [0,windup/duration,(windup+active)/duration,1];
    }
    const config = root.DaoBladeController?.config;
    return [0, config?.windup ?? .18, config?.activeEnd ?? .78, 1];
  }

  function phaseFrameStarts(clip, phase) {
    const starts = clip.phaseStarts?.[phase];
    if (Array.isArray(starts) && starts.length === clip.phaseFrames[phase] && starts[0] === 0
        && starts.every((value, i) => Number.isFinite(value) && value < 1 && (!i || value > starts[i - 1])))
      return starts;
    return null;
  }

  function clipIndex(state, clip) {
    if (clip.phaseFrames) {
      const phase = ["windup", "active", "recovery"].indexOf(state.phase);
      if (phase >= 0) {
        const boundaries = phaseBoundaries(state);
        const fraction = (state.progress - boundaries[phase]) / (boundaries[phase+1] - boundaries[phase]);
        const count = clip.phaseFrames[phase];
        const start = clip.phaseFrames.slice(0,phase).reduce((a,b)=>a+b,0);
        const starts = phaseFrameStarts(clip, phase);
        const sampled = starts ? starts.findLastIndex(value => fraction + 1e-9 >= value) : Math.floor(fraction * count);
        return start + Math.min(count - 1, Math.max(0, sampled));
      }
    }
    if (state.action_id === "block") return Math.floor(state.animation_time * clip.fps) % clip.frameCount;
    if (state.action_id === "slash" && clip.frameCount >= 4) {
      const windup = root.DaoBladeController?.config.windup ?? .18;
      if (state.phase === "windup") return state.progress < windup / 2 ? 0 : 1;
      if (state.phase === "active") return 2;
      if (state.phase === "recovery") return clip.frameCount - 1;
    }
    return Math.min(clip.frameCount - 1, Math.max(0, Math.floor(state.progress * clip.frameCount)));
  }

  function previewSwordForm(action) {
    if (/^qingfengFlow4Forging(?:Ready)?$/.test(action))
      return root.DaoBladeController?.qingfengForging.forms[3];
    const match = /^qingfeng(Flow)?([1-4]|Lunge)/.exec(action);
    if (!match) return null;
    const controller = root.DaoBladeController;
    const preset = match[1] ? controller?.qingfengFlow : controller?.qingfeng;
    return preset?.forms[match[2] === "Lunge" ? 0 : Number(match[2]) - 1];
  }

  // 预览从同一视觉采样表反查帧区间的中点。
  function previewTime(action, index, clip) {
    if (clip.phaseFrames) {
      const form=previewSwordForm(action);
      const duration=form && form.windup+form.active+form.recovery;
      const boundaries=form?[0,form.windup/duration,(form.windup+form.active)/duration,1]:phaseBoundaries();
      let offset = 0;
      for (const [phase, count] of clip.phaseFrames.entries()) {
        if (index < offset + count) {
          const starts = phaseFrameStarts(clip, phase);
          const local = index - offset;
          const middle = starts ? (starts[local] + (starts[local + 1] ?? 1)) / 2 : (local + .5) / count;
          return boundaries[phase] + (boundaries[phase + 1] - boundaries[phase]) * middle;
        }
        offset += count;
      }
    }
    if (action === "block" || action === "parry") return (index + .01) / clip.fps;
    if ((action.startsWith("slash") || action === "counter") && clip.frameCount >= 4) {
      const cfg = root.DaoBladeController?.config;
      return [0, (cfg?.windup ?? .18) / 2 + 1e-6,
        (cfg?.windup ?? .18) + 1e-6, (cfg?.activeEnd ?? .78) + 1e-6][Math.min(3, index)];
    }
    return (index + .01) / clip.frameCount;
  }

  class Renderer {
    constructor() {
      this.status = "unloaded";
      this.manifest = null;
      this.images = {};
      this.pending = null;
      this.error = "";
    }

    load(fetcher = root.fetch?.bind(root), ImageType = root.Image) {
      if (this.pending) return this.pending;
      if (!fetcher || !ImageType) return Promise.resolve(false);
      this.status = "loading";
      this.pending = this.loadAssets(fetcher, ImageType).catch(() => {
        this.status = "failed";
        this.error = "角色素材未就绪，使用程序绘制回退";
        this.images = {};
        return false;
      });
      return this.pending;
    }

    async loadAssets(fetcher, ImageType) {
      const response = await fetcher("/static/sprites/player/manifest.json");
      if (!response.ok) throw new Error("manifest unavailable");
      const manifest = await response.json();
      if (!validManifest(manifest)) throw new Error("invalid manifest");
      const specs = [
        ...["idle", "run"].map(key => [key, manifest.animations[key].src,
          manifest.animations[key].frameCount * 64, 96]),
        ["weapon", manifest.weapon.src, ...manifest.weapon.size],
      ];
      const images = await Promise.all(specs.map(([key, src, width, height]) =>
        new Promise((resolve, reject) => {
          const image = new ImageType();
          image.onload = () => image.naturalWidth === width && image.naturalHeight === height
            ? resolve([key, image]) : reject(new Error("invalid image dimensions"));
          image.onerror = () => reject(new Error("image unavailable"));
          image.src = src;
        })));
      this.manifest = manifest;
      this.images = Object.fromEntries(images);
      // 可选动作图独立加载：单张失败只回退该动作，不丢失待机/跑步。
      await Promise.all(Object.entries(manifest.clips||{}).map(([key,clip]) => new Promise(resolve=>{
        const image=new ImageType();
        image.onload=()=>{if(image.naturalWidth===clip.frameCount*64&&image.naturalHeight===96)this.images['clip:'+key]=image;resolve();};
        image.onerror=()=>resolve();image.src=clip.src;
      })));
      this.status = "ready";
      return true;
    }

    frame(player) {
      return this.frameFromState(actions?.createActionState(player));
    }

    guardGrip(player) {
      return this.gripForState(actions?.createActionState(player));
    }

    gripForState(state) {
      const frame=this.frameFromState(state);
      if (!frame) return undefined;
      const foot=this.manifest.foot;
      if (frame.rig) return {offset:thrustGrip(frame,frame.hand,foot),angle:frame.weaponAngle+frame.lean};
      return {offset:[frame.hand[0]-foot[0],frame.hand[1]-foot[1]],angle:frame.weaponAngle};
    }

    frameFromState(state) {
      if (this.status !== "ready" || state?.version !== 1) return null;
      const action = state.action_id;
      const li = action === "qi" && state.skill_phase && state.sword_pose === "li";
      const fallback = {swordGuard:"block",guardRiposte:"counter",guardStagger:"hurt"}[action];
      const legacy = li ? "li" : action === "slash" ? (state.counter ? "counter" : "slash" + state.combo)
        : action === "block" && state.feedback.block_flash ? "parry" : action;
      let styled = null;
      if (state.gold_action && !state.counter && !state.sword_pose) {
        if (action === "slash") styled = state.action_variant === "front_follow" ? "goldLunge" : "goldSlash" + state.combo;
        if (action === "dash") styled = state.action_variant === "back" ? "goldDashBack" : "goldDashFront";
        if (action === "qi" && state.action_variant === "back_follow") styled = "goldRecoilQi";
      }
      const sword=state.normal_sword;
      let key=styled && this.images['clip:' + styled] ? styled : legacy;
      if (fallback) {
        const guardClip={miss:"guardMiss",light:"guardLight"}[state.guard_pose] || action;
        key=[state.held_guard && action==="guardRiposte" ? "closeGuardRiposte" : guardClip,guardClip,fallback].find(name=>this.images["clip:"+name]);
      }
      if (sword) {
        const base=state.action_variant==="swallow_follow"?"swallowFollow":
          state.action_variant==="front_follow"?"qingfengLunge":"qingfeng"+sword.stage;
        const returning=sword.returning && state.phase==="recovery";
        const flowBase=sword.forging && sword.stage===4?"qingfengFlow4Forging":state.action_variant==="front_follow"?"qingfengFlowLunge":"qingfengFlow"+sword.stage;
        const flowClip=returning ? flowBase+"Return" :
          sword.from_ready && state.phase==="windup" ? flowBase+"Ready" : flowBase;
        key=[...(sword.flow?[flowClip,flowBase,...(sword.forging && sword.stage===4?["qingfengFlow4"]:[])]:[]),returning?base+"Return":base,base,
          sword.stage===4?"goldSlash3":key,legacy].find(name=>this.images["clip:"+name]);
      }
      const skillFallback={thunderCrossAdvance:"swallowThrust087",thunderCrossRetreat:"swallowRetreat087",
        slamAirWindup:"slamRise"};
      const skillKey=state.skill_clip && [state.skill_clip,skillFallback[state.skill_clip]].find(name=>this.images["clip:"+name]);
      const skillClip=skillKey && this.manifest.clips?.[skillKey];
      if (skillClip) {
        const phase=state.skill_phase==="windup"?0:state.skill_phase==="release"?1:2;
        const counts=skillClip.phaseFrames;
        const count=counts?.[phase] ?? skillClip.frameCount;
        const start=counts?.slice(0,phase).reduce((a,b)=>a+b,0) ?? 0;
        const index=start+Math.min(count-1,Math.floor(state.skill_frame_progress*count));
        return {action,index,...skillClip.frames[index],imageKey:"clip:"+skillKey,
          rig:false,rootX:0,rootY:0,rootAngle:0};
      }
      const clip=this.manifest.clips?.[key];
      // 只有带离火阶段的独立施放能选离火帧，其他八宫与派生沿用原姿态。
      if (clip && this.images['clip:' + key] && (!state.sword_pose || (li && clip.frameCount === 4))) {
        const index = li
          ? (state.skill_phase === "windup" ? Number(state.skill_progress >= .45)
            : state.skill_phase === "release" ? 2 : 3)
          : clipIndex(state, clip);
        if(sword?.from_ready && !key.startsWith("qingfengFlow") && state.phase==="windup" && index===0 && this.images["clip:qingfeng1"])
          return {action,index:0,...this.manifest.clips.qingfeng1.frames[0],imageKey:"clip:qingfeng1",
            rig:false,rootX:0,rootY:0,rootAngle:0};
        return {action,index,...clip.frames[index],imageKey:'clip:'+key,rig:false,rootX:0,rootY:state.feedback.death_drop,rootAngle:0};
      }
      if (!["idle", "run"].includes(action)) {
        const pose=combatPose(state,action==="guardRiposte" ? "slash" : fallback || action,this.manifest.animations.idle.frames[0]);
        return { ...pose, legs: airborneLegs(state) };
      }
      const animation = this.manifest.animations[action];
      const time = state.animation_time;
      const index = Math.floor(time * animation.fps) % animation.frameCount;
      return { action, index, ...animation.frames[index] };
    }

    draw(ctx, player, color = "#b6dbe6", cosmetic = "plain", options = {}) {
      return this.drawState(ctx, actions?.createActionState(player), color, cosmetic, options);
    }

    drawState(ctx, state, color = "#b6dbe6", cosmetic = "plain", options = {}) {
      const frame = this.frameFromState(state);
      if (!frame || typeof ctx.drawImage !== "function") return false;
      const [footX, footY] = this.manifest.foot;
      // 固定脚底中心翻转；不叠加旧程序绘制的整身 bob。
      ctx.save();
      try {
        ctx.imageSmoothingEnabled = false;
        if (state.feedback.flicker && !options.ghost) ctx.globalAlpha = .38;
        ctx.translate(Math.round(state.anchor.foot[0]), Math.round(state.anchor.foot[1]));
        ctx.scale(state.facing, 1);
        ctx.fillStyle = "rgba(0,0,0,.3)";
        if(!options.ghost)ctx.fillRect(-19, state.feedback.death_drop - 2, 38, 4);
        if (frame.action === "death") {
          ctx.translate(frame.rootX, frame.rootY);
          ctx.rotate(frame.rootAngle);
        }
        const image = this.images[frame.imageKey || frame.action];
        const qingfengTrail = !options.ghost && state.normal_sword &&
          (options.trails !== false || options.structuredTrail);
        // Flow attacks keep the decorative arc behind the opaque body and hands.
        if (qingfengTrail && state.normal_sword.flow && !options.structuredTrail)
          drawQingfengTrail(ctx,state,frame,footX,footY,options.swordRegions);
        if (frame.rig) {
          if (frame.legs) drawLegs(ctx, image, frame.legs, footX, footY);
          else ctx.drawImage(image, 0, 66, 64, 30, -footX, 66 - footY, 64, 30);
        } else {
          ctx.drawImage(image, frame.index * 64, 0, 64, 96, -footX, -footY, 64, 96);
        }
        ctx.save();
        try {
          if (frame.rig) {
            ctx.translate(0, 66 - footY); ctx.rotate(frame.lean); ctx.translate(0, footY - 66);
            ctx.drawImage(image, 0, 0, 64, 66, -footX, -footY, 64, 66);
          }
          ctx.save();
          try {
            ctx.translate(frame.hand[0] - footX, frame.hand[1] - footY);
            ctx.rotate(frame.weaponAngle);
            const weapon = this.manifest.weapon;
            if (!drawCosmeticSword(ctx, cosmetic)) ctx.drawImage(this.images.weapon, -weapon.grip[0], -weapon.grip[1]);
            // World trails are already below the actor. Keep the local flame
            // off the guard and fingers while retaining its full tip reach.
            if (options.bladeVfx && state.normal_sword) {
              const reach = weapon.size[1] * 2;
              ctx.beginPath();
              ctx.rect(-reach, -reach, reach * 2, reach - 8);
              ctx.clip();
            }
            root.DaoBladeGoldBasics?.paintBlade(ctx, options.bladeVfx, weapon.grip[1]);
          } finally { ctx.restore(); }
          // 主手决定剑的转轴。双手蓄势时，柄尾也盖回其对应的指节。
          for (const [x, y] of frame.assistHand ? [frame.hand, frame.assistHand] : [frame.hand]) {
            const hx = x - 2, hy = y - 2;
            ctx.drawImage(image, frame.index * 64 + hx, hy, 4, 4,
              hx - footX, hy - footY, 4, 4);
          }
          if(!options.ghost) {
            if(state.normal_sword){
              if(qingfengTrail && !state.normal_sword.flow)
                drawQingfengTrail(ctx,state,frame,footX,footY,options.swordRegions);
            }else if(state.gold_action && frame.action==="slash" && !state.sword_pose && !state.counter){
              if(state.phase==="active" && options.trails!==false){
                const [ ,start,end]=phaseBoundaries();
                const progress=(state.progress-start)/(end-start);
                const hx=frame.hand[0]-footX,hy=frame.hand[1]-footY;
                ctx.save();
                ctx.translate(hx,hy);ctx.rotate(frame.weaponAngle-Math.PI/2);
                const drawn=options.fx?.sprite(ctx,"sword-slash-metal",progress,18,0,1,state.combo===3?.70:.48);
                if(!drawn) {
                  ctx.fillStyle="#cda965";ctx.beginPath();ctx.moveTo(8,6);ctx.lineTo(43,-5);
                  ctx.lineTo(state.combo===3?74:57,-3);ctx.lineTo(39,3);ctx.closePath();ctx.fill();
                  ctx.fillStyle="#fff5d8";ctx.fillRect(18,0,state.combo===3?45:32,2);
                }
                ctx.restore();
              }
            }else if (frame.action !== "slash" || options.trails !== false) {
              drawEffects(ctx,state,frame,state.gold_action&&state.action_variant==="back_follow"?"#fff0bb":COSMETICS[cosmetic]?.color||color);
            }
          }
        } finally { ctx.restore(); }
      } catch (_) {
        this.status = "failed";
        this.error = "角色图片绘制失败，使用程序绘制回退";
        return false;
      } finally {
        ctx.restore();
      }
      return true;
    }
  }

  const api = { Renderer, validManifest, selectAction, clipIndex, previewTime, previewSwordForm, thrustPose, retreatPose, thrustGrip,
    COSMETICS, DEFEAT_DURATION, renderer: new Renderer() };
  root.DaoBladeCharacterArt = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : window);
