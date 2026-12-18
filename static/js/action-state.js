"use strict";

// 将现有战斗实体适配为一次绘制所需的只读视图；不拥有输入、伤害或时钟。
(function (root) {
  const DEFEAT_DURATION = 1.05;
  const clamp01 = value => Math.max(0, Math.min(1, value));
  const number = (value, fallback = 0) => Number.isFinite(value) ? value : fallback;
  function selectAction(player) {
    if (player.hp <= 0) return "death";
    if (player.guardAction?.kind==="stagger") return "guardStagger";
    if (player.hurt > 0 || player.guardBreak > 0) return "hurt";
    if (player.guardAction) return player.guardAction.kind==="riposte" ? "guardRiposte" : "swordGuard";
    if (player.dash > 0) return "dash";
    if (player.slash > 0) return "slash";
    if (player.blocking) return "block";
    if (player.basicAction) return "qi";
    if (player.qiCast > 0 || player.swordCharging) return "qi";
    if (!player.onGround) return player.vy < 0 ? "jump" : "fall";
    return Math.abs(player.vx) > 35 ? "run" : "idle";
  }
  function createActionState(player, skillView) {
    const action = selectAction(player);
    let progress = 0, phase = "visual";
    const guard=["guardStagger","guardRiposte","swordGuard"].includes(action) ? player.guardAction : null;
    if (guard) {
      const age=player.animTime-guard.started;
      progress=clamp01(age/guard.duration);
      if (action==="guardRiposte") {
        const {windup,active}=(player.heldSwordGuard?root.DaoBladeController.heldGuard:root.DaoBladeController.swordGuard).riposte;
        phase=age<windup-1e-8 ? "windup" : age<windup+active-1e-8 ? "active" : "recovery";
      } else phase=guard.kind==="ready" ? "hold" : "recovery";
    } else if (action === "slash") {
      progress = clamp01(1 - number(player.slash) / (number(player.slashDuration) || .28));
      phase = player.combatVersion>=2&&root.DaoBladeController?root.DaoBladeController.phase(player):progress <= .18 ? "windup" : progress < .78 ? "active" : "recovery";
    } else if (action === "death") {
      progress = clamp01(number(player.deathTime) / DEFEAT_DURATION);
      phase = progress >= 1 ? "complete" : "visual";
    } else if (["qi", "dash", "hurt"].includes(action)) {
      const remaining = { qi: player.qiCast, dash: player.dash, hurt: player.hurt }[action];
      progress = clamp01(1 - number(remaining) / (action === "qi" ? number(player.castDuration,.25)
        : action === "dash" ? number(player.dashDuration,.2) : player.guardBreak>0?.45:.2));
    } else if (action === "jump" || action === "fall") {
      progress = clamp01(action === "jump" ? 1 + number(player.vy) / 500 : number(player.vy) / 500);
      phase = "airborne";
    } else phase = action === "block" ? "hold" : "loop";
    if(player.guardBreak>0)phase="guard_break";
    const liPhase = action === "qi" && player.combatVersion === 3 && player.swordPose === "li"
      && ["windup", "release", "recovery"].includes(skillView?.liPhase) ? skillView.liPhase : null;
    const castPhase = action === "qi" && ["windup", "release", "recovery"].includes(skillView?.castPhase)
      ? skillView.castPhase : null;
    const strike=action==="slash" ? player.qingfengStrike : null;
    const form=strike ? root.DaoBladeController?.formFor(player) : null;
    const poseClip = (castPhase || action==="idle") && skillView?.poseClip;
    const facing = poseClip && skillView.poseFacing ? skillView.poseFacing : guard ? guard.facing : form ? strike.facing : castPhase ? skillView.castFacing ?? player.face
      : liPhase ? skillView.liFacing ?? player.face : player.face;
    return Object.freeze({
      version: 1, held_guard:Boolean(player.heldSwordGuard), action_id: action, phase, progress,
      ...(guard && {guard_pose:guard.kind}),
      ...(form && {normal_sword:Object.freeze({
        stage:strike.stage, id:form.id, finisher:Boolean(form.finisher),
        ...(strike.flow && {flow:true}),
        ...(strike.forging && {forging:true}),
        ...(strike.forgeOrder && {forge_order:strike.forgeOrder}),
        from_ready:Boolean(strike.resumedFromReady), returning:strike.linkPose===false,
        boundaries:Object.freeze([0,form.windup/player.slashDuration,
          (form.windup+form.active)/player.slashDuration,1]),
      })}),
      ...(player.goldAction && { gold_action:true,
        action_variant:action === "dash" ? player.dashKind
          : action === "slash" ? player.slashVariant : action === "qi" ? player.qiVariant : null }),
      ...(liPhase && {skill_phase:liPhase, skill_progress:clamp01(number(skillView.liProgress))}),
      ...(castPhase && {skill_phase:castPhase, skill_progress:clamp01(number(skillView.castProgress))}),
      ...(poseClip && {skill_clip:poseClip,
        skill_frame_progress:clamp01(number(skillView.poseProgress,number(skillView.castProgress)))}),
      facing: facing < 0 ? -1 : 1,
      anchor: Object.freeze({ foot: Object.freeze([
        number(player.x) + number(player.w, 38) / 2,
        number(player.y) + number(player.h, 70),
      ]) }),
      motion: Object.freeze({ vx: number(player.vx), vy: number(player.vy), on_ground: Boolean(player.onGround) }),
      animation_time: Math.max(0, number(player.animTime)),
      sword_pose: player.swordPose || null, charging: Boolean(player.swordCharging),
      counter: Boolean(player.counterAttack), combo: number(player.combo), skill_id: typeof player.skillPose === "string" ? player.skillPose : null,
      feedback: Object.freeze({ alive: player.hp > 0,
        flicker: player.hp > 0 && player.invuln > 0 && Boolean(Math.floor(player.invuln * 20) % 2),
        block_flash: player.blockFlash > 0, death_drop: number(player.deathDrop) }),
    });
  }
  const api = Object.freeze({ DEFEAT_DURATION, selectAction, createActionState });
  root.DaoBladeActions = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : window);
