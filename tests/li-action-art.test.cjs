const test = require("node:test");
const assert = require("node:assert/strict");
const actions = require("../static/js/action-state.js");
const { Renderer } = require("../static/js/character-art.js");
const sword = require("../static/js/sword-combat.js");
const manifest = require("../static/sprites/player/manifest.json");

const player = Object.freeze({
  combatVersion: 3, x: 100, y: 300, w: 38, h: 70, onGround: true,
  hp: 60, face: 1, qiCast: .25, castDuration: .34, swordPose: "li", skillPose: "li",
});

test("离火动作视图从现有计时投影三个阶段，释放朝向来自结算", () => {
  const g = Object.freeze({
    player, lab: Object.freeze({ combo: null }),
    swordCast: Object.freeze({ slot: 0, skill: Object.freeze({ id: "li" }), remaining: .06 }),
  });
  const windup = actions.createActionState(player, sword.liAction(g));
  assert.ok(Object.isFrozen(windup));
  assert.equal(windup.skill_phase, "windup");
  assert.equal(windup.skill_progress, .5);
  assert.equal(windup.facing, 1);
  assert.deepEqual(windup.anchor.foot, [119, 370]);

  const released = elapsed => ({
    ...g, swordCast: null,
    swordEffects: Object.freeze([Object.freeze({ kind: "li_release", face: -1, elapsed })]),
  });
  const release = actions.createActionState(player, sword.liAction(released(.01)));
  assert.equal(release.skill_phase, "release");
  assert.equal(release.facing, -1);
  const recovering = { ...released(.09), player: { ...player, qiCast: .13 } };
  const recovery = actions.createActionState(recovering.player, sword.liAction(recovering));
  assert.equal(recovery.skill_phase, "recovery");
  assert.equal(recovery.facing, 1);
  assert.deepEqual(recovery.anchor.foot, windup.anchor.foot);
  assert.equal(actions.createActionState({ ...player, hurt: .2 }, sword.liAction(g)).skill_phase, undefined);
  assert.equal(sword.liAction({ ...g, lab: { combo: { id: "li-gen" } } }), null);
  assert.equal(sword.liAction({ ...g, swordCast: { ...g.swordCast, slot: 1 } }), null);
  assert.equal(actions.createActionState({ ...player, combatVersion: 2 }, sword.liAction(g)).skill_phase, undefined);
});

test("四帧姿态跟随权威阶段，离火 PNG 缺失时回退同一角色", () => {
  const renderer = new Renderer();
  renderer.status = "ready";
  renderer.manifest = manifest;
  renderer.images = { "clip:li": {}, idle: {} };
  const states = [
    ["windup", .2, 0], ["windup", .5, 1], ["release", .1, 2], ["recovery", .5, 3],
  ];
  for (const [liPhase, liProgress, index] of states) {
    const view = actions.createActionState(player, { liPhase, liProgress });
    const frame = renderer.frameFromState(view);
    assert.equal(frame.imageKey, "clip:li");
    assert.equal(frame.index, index);
    assert.deepEqual(frame.hand, manifest.clips.li.frames[index].hand);
    assert.equal(frame.rig, false);
  }
  const view = actions.createActionState(player, { liPhase: "release", liProgress: 0 });
  delete renderer.images["clip:li"];
  assert.equal(renderer.frameFromState(view).imageKey, "idle");
  assert.equal(renderer.frameFromState(view).rig, true);
  renderer.images["clip:li"] = {};
  assert.equal(renderer.frameFromState(actions.createActionState(player)).imageKey, "idle");
});
