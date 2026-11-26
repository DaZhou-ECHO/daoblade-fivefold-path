"use strict";

(function (root) {
  const scenarios = Object.freeze({
    right: { face: 1, distance: 81 },
    left: { face: -1, distance: 81 },
    edge: { face: 1, distance: "edge" },
    whiff: { face: 1, distance: "past-edge" },
    behind: { face: 1, distance: -81 },
    interrupt: { face: 1, distance: 81, interrupt: true },
    pause: { face: 1, distance: 81, pause: true },
    turn: { face: 1, distance: -81, turn: true },
  });
  const round = value => Math.round(value * 1000000) / 1000000;

  function prepare(game, scenario) {
    const spec = scenarios[scenario];
    if (!spec) throw Error("Unknown Li Q scenario: " + scenario);
    const skill = game.lab.skills[0];
    if (game.combatVersion !== 3 || skill.id !== "li" || game.lab.combo || game.lab.skills[1]) {
      throw Error("Fixture requires V3, Li in Q, and empty E/no combo");
    }
    const player = game.player;
    game.level = { ...game.level, version: 1, shortcuts: [], required_ids: [] };
    game.floorY = 470;
    game.worldWidth = 960;
    game.platforms = [{ id: "ground", x: 0, y: game.floorY, w: 960, h: 100, collision: "floor" }];
    game.altars = [];
    game.hazards = [];
    game.stats.qiMax = 100;
    game.stats.qiRegen = 0;
    Object.assign(player, { x: 461, y: game.floorY - player.h, face: spec.face, qi: 100 });
    const enemy = game.enemy("dummy", "试剑木桩", 0, 99999, "dummy");
    const distance = spec.distance === "edge" ? skill.range :
      spec.distance === "past-edge" ? skill.range + 1 : spec.distance;
    enemy.x = player.x + player.w / 2 + spec.face * distance - enemy.w / 2;
    game.enemies = [enemy];
    return enemy;
  }

  function run(game, scenario, { fps = 60, capture, actionState, advanceFeedback = false } = {}) {
    const spec = scenarios[scenario];
    const player = game.player;
    const enemy = prepare(game, scenario);
    const skill = game.lab.skills[0];
    const frames = [], inputs = [], events = [], releases = [];
    let tick = 0, previousRelease;
    game.events?.subscribe(event => {
      if (event.type === "enemy_hit" || event.type === "player_hurt" || event.action_id === "journey_li" || event.element === "fire") {
        events.push({
          tick, time: round(event.time), type: event.type, action: event.action_id,
          phase: event.phase, source: event.source_id, target: event.target_id,
          amount: round(event.amount), periodic: event.periodic,
        });
      }
    });
    function press() {
      const event = { code: "KeyQ", key: "q", preventDefault() {} };
      game.keyDown(event);
      game.keyUp(event);
      inputs.push({ tick, code: "KeyQ", outcome: game.lastActionResult?.status || null });
    }
    function record() {
      const effect = game.swordEffects?.find(item => item.kind === "flash" || item.kind === "li_release");
      if (effect && effect !== previousRelease) {
        releases.push({ tick, time: round(game.elapsed), face: player.face, effect: effect.kind });
        previousRelease = effect;
      }
      const frame = {
        tick, time: round(game.elapsed), casting: round(player.qiCast), pending: game.swordCast ? round(game.swordCast.remaining) : null,
        pose: player.swordPose || null, qi: round(player.qi), cooldown: round(player.skillCooldowns[0]),
        player_hp: round(player.hp), enemy_hp: round(enemy.hp), burn: round(enemy.labBurn || 0), facing: player.face,
        foot: [player.x + player.w / 2, player.y + player.h],
        target: [enemy.x + enemy.w / 2, enemy.y + enemy.h / 2],
        effect: effect?.kind || null,
      };
      if (actionState) {
        const state = actionState(player, game);
        frame.action = state?.action_id;
        frame.visual_phase = state?.skill_phase ?? state?.phase ?? null;
      }
      frames.push(frame);
      if (capture && tick <= Math.ceil(.5 * fps)) capture(tick, frame);
    }

    record();
    press();
    const injectionTick = Math.max(2, Math.round(.05 * fps));
    for (tick = 1; tick <= Math.ceil(3.6 * fps); tick++) {
      if (tick === injectionTick) {
        if (spec.interrupt) {
          game.damagePlayer(5, enemy.x, enemy.id, "fixture", { guardable: false });
          inputs.push({ tick, code: "interrupt" });
        }
        if (spec.turn) {
          player.face *= -1;
          inputs.push({ tick, code: "turn", face: player.face });
        }
        if (spec.pause) {
          game.setPause(true);
          inputs.push({ tick, code: "pause" });
        }
      }
      if (spec.pause && tick === injectionTick + 2) {
        game.setPause(false);
        inputs.push({ tick, code: "resume" });
      }
      if (spec.pause && tick === Math.ceil((skill.cooldown + .12) * fps)) press();
      if (!game.pause) {
        if (advanceFeedback) game.updateFeedback(1 / fps);
        game.update(1 / fps);
      }
      record();
    }

    return {
      scenario, fps, skill, inputs, releases,
      events, frames,
    };
  }

  const api = Object.freeze({ scenarios, run });
  root.DaoBladeLiQReplay = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(globalThis);
