"use strict";

(async function () {
  const renderer = DaoBladeCharacterArt.renderer;
  const status = document.querySelector("#art-status");
  if (!await renderer.load()) {
    status.textContent = "角色素材加载失败。游戏仍可使用程序绘制回退，请检查本地素材。";
    return;
  }
  const canvas = document.querySelector("#art-canvas");
  const ctx = canvas.getContext("2d");
  const action = document.querySelector("#art-action");
  const facing = document.querySelector("#art-facing");
  const background = document.querySelector("#art-background");
  const anchors = document.querySelector("#art-anchors");
  const trails = document.querySelector("#art-trails");
  const phaseControl = document.querySelector("#art-phase");
  const colors = { paper: "#ded4b8", metal: "#182335", wood: "#102c24", water: "#10283f", fire: "#3c1e24", earth: "#382e25" };
  const liWindupEnd = .12 / .34, liReleaseEnd = (.12 + .055) / .34;
  const liFrameTimes = [0, liWindupEnd * .5 + .001, liWindupEnd + .001, liReleaseEnd + .001];
  const liPhaseLabels = { windup: "蓄势", release: "释放", recovery: "收势" };
  let paused = false, elapsed = 0, displayedFrame = null, previous = performance.now();

  function liPreviewState(phase) {
    if (phase < liWindupEnd) return { liPhase: "windup", liProgress: phase / liWindupEnd };
    if (phase < liReleaseEnd) return {
      liPhase: "release", liProgress: (phase - liWindupEnd) / (liReleaseEnd - liWindupEnd),
    };
    return { liPhase: "recovery", liProgress: (phase - liReleaseEnd) / (1 - liReleaseEnd) };
  }

  function drawLiRange(direction) {
    // 正式离火构筑的水平中心距离，超出此方向或高度带的目标由实战判定。
    const end = 170 * direction, y = -103;
    const rulerColor = background.value === "paper" ? "#674122" : "#ffce69";
    ctx.strokeStyle = rulerColor;
    ctx.setLineDash([4, 3]);
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(end, y); ctx.stroke();
    ctx.setLineDash([]);
    ctx.beginPath(); ctx.moveTo(end, y - 4); ctx.lineTo(end, y + 4); ctx.stroke();
    ctx.fillStyle = rulerColor;
    ctx.font = "11px monospace";
    ctx.fillText("离火水平判定 170 px", direction > 0 ? 12 : -145, y - 7);
  }
  document.querySelector("#art-pause").addEventListener("click", event => {
    paused = !paused;
    event.target.textContent = paused ? "播放动画" : "暂停动画";
  });
  document.querySelector("#art-step").addEventListener("click", () => {
    paused = true;
    document.querySelector("#art-pause").textContent = "播放动画";
    const clip = renderer.manifest.clips?.[action.value];
    if (clip) {
      const next = (displayedFrame?.index ?? 0) + 1;
      const index = action.value === "death" ? Math.min(next, clip.frameCount - 1) : next % clip.frameCount;
      elapsed = action.value === "li"
        ? liFrameTimes[index] : DaoBladeCharacterArt.previewTime(action.value, index, clip);
    } else {
      const fps = renderer.manifest.animations[action.value]?.fps || 30;
      elapsed = (Math.floor(elapsed * fps + 1e-6) + 1) / fps + 1e-6;
    }
    phaseControl.value = String(Math.round(Math.min(1, elapsed) * 100));
  });
  action.addEventListener("change", () => {
    elapsed = 0; displayedFrame = null; phaseControl.value = "0";
    phaseControl.disabled = ["idle", "run"].includes(action.value);
  });
  phaseControl.addEventListener("input", () => {
    paused = true; elapsed = Number(phaseControl.value) / 100;
    document.querySelector("#art-pause").textContent = "播放动画";
  });

  function tick(now) {
    if (!paused && !document.hidden) elapsed += Math.min((now - previous) / 1000, .1);
    previous = now;
    ctx.fillStyle = colors[background.value];
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = background.value === "paper" ? "#40394a" : "#d8c69c";
    ctx.font = "14px monospace";
    ctx.fillText("1x / 64 x 96", 125, 55);
    ctx.fillText("3x / NEAREST", 550, 35);
    const phase = paused && !["idle", "run"].includes(action.value) ? Math.min(1, elapsed) : elapsed % 1;
    if (!paused) phaseControl.value = String(Math.round(phase * 100));
    const liState = action.value === "li" ? liPreviewState(phase) : null;
    const qingfeng=/^qingfeng([1-4]|Lunge)/.exec(action.value);
    const stage=qingfeng && (qingfeng[1]==="Lunge" ? 1 : Number(qingfeng[1]));
    for (const [x, floor, scale] of [[liState ? 205 : 170, 300, 1], [620, 400, 3]]) {
      ctx.fillStyle = "#867450";
      ctx.fillRect(x - 110, floor, 220, 2);
      const remaining = Math.max(.001, 1 - phase);
      const player = { goldAction: action.value.startsWith("gold"), combatVersion: 3, x: -19, y: -70, w: 38, h: 70, face: Number(facing.value), hp: 100,
        onGround: true, vx: action.value === "run" ? 200 : 0, animTime: elapsed };
      if (/^(slash|goldSlash)/.test(action.value) || action.value === "counter" || action.value === "goldLunge") Object.assign(player, {
        slash: remaining * .28, slashDuration: .28, combo: ["counter","goldLunge"].includes(action.value) ? 1 : Number(action.value.at(-1)), counterAttack: action.value === "counter",
        slashVariant:action.value==="goldLunge" ? "front_follow" : null,
      });
      if (stage) {
        const form=DaoBladeController.qingfeng.forms[stage-1], duration=form.windup+form.active+form.recovery;
        Object.assign(player,{goldAction:true,combo:stage,slash:remaining*duration,slashDuration:duration,
          qingfengStrike:{stage,facing:player.face,linkPose:!action.value.endsWith("Return")},
          slashVariant:qingfeng[1]==="Lunge"?"front_follow":null});
      }
      if (["block", "parry"].includes(action.value)) Object.assign(player, { blocking: true, blockFlash: action.value === "parry" ? .2 : 0 });
      if (["jump", "fall"].includes(action.value)) Object.assign(player, {
        onGround: false, vy: action.value === "jump" ? -500 * (1 - phase) : 500 * phase,
      });
      if (action.value === "dash") player.dash = remaining * .2;
      if (action.value.startsWith("goldDash")) Object.assign(player,{dash:remaining*.15,
        dashDuration:.15,dashKind:action.value==="goldDashBack"?"back":"front"});
      if (action.value === "qi" || action.value === "goldRecoilQi") {
        player.qiCast = remaining * .25;
        if(action.value==="goldRecoilQi")player.qiVariant="back_follow";
      }
      if (liState) Object.assign(player, {
        combatVersion: 3, qiCast: remaining * .34, castDuration: .34, swordPose: "li", skillPose: "li",
      });
      if (action.value === "hurt") player.hurt = remaining * .2;
      if (action.value === "death") Object.assign(player, {
        hp: 0, deathTime: phase * DaoBladeCharacterArt.DEFEAT_DURATION,
      });
      ctx.save();
      ctx.translate(x, floor);
      ctx.scale(scale, scale);
      const state = DaoBladeActions.createActionState(player, liState ?? undefined);
      renderer.drawState(ctx,state,"#b6dbe6","plain",{trails:trails.checked});
      displayedFrame = renderer.frameFromState(state);
      if (anchors.checked) {
        ctx.strokeStyle="#83e4c2";ctx.strokeRect(-19,-70,38,70);
        if (liState && scale === 1) drawLiRange(player.face);
        if (stage && state.phase==="active") {
          ctx.strokeStyle="#efb956";
          for (const band of DaoBladeController.swordRegions(player,[])) {
            ctx.strokeRect(band.face>0?band.origin:band.origin-band.reach,band.top,band.reach,band.bottom-band.top);
          }
        }
        const frame = displayedFrame;
        ctx.fillStyle = "#7cffe0"; ctx.fillRect(-1, -1, 3, 3);
        ctx.fillStyle = "#ffce69";
        const dx = frame.hand[0] - 32, dy = frame.hand[1] - 66;
        const lean = frame.lean || 0;
        const hx = dx * Math.cos(lean) - dy * Math.sin(lean);
        const hy = -24 + dx * Math.sin(lean) + dy * Math.cos(lean);
        const angle = frame.rootAngle || 0;
        ctx.fillRect(player.face * ((frame.rootX || 0) + hx * Math.cos(angle) - hy * Math.sin(angle)) - 1,
          (frame.rootY || 0) + hx * Math.sin(angle) + hy * Math.cos(angle) - 1, 3, 3);
      }
      ctx.restore();
    }
    const animation = renderer.manifest.clips?.[action.value]||renderer.manifest.animations[action.value];
    const position = animation ? `第 ${(displayedFrame?.index ?? 0) + 1}/${animation.frameCount} 帧` : `动作进度 ${Math.floor(phase * 100)}%`;
    const phaseLabel = liState ? " · "+liPhaseLabels[liState.liPhase] : "";
    status.dataset.frameIndex = String(displayedFrame?.index ?? 0);
    status.dataset.skillPhase = liState?.liPhase ?? "";
    status.textContent = `本地 PNG 已就绪 · ${action.selectedOptions[0].textContent} · ${position}${phaseLabel} · 独立本命剑 · ${paused ? "已暂停" : "播放中"}`;
    requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);
})();
