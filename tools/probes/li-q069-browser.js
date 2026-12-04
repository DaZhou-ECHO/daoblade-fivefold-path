"use strict";

(async () => {
  function requireProof(condition, message) {
    if (!condition) throw Error(message);
  }

  // Record the actual Canvas transform used for the sword PNG, not a second estimate.
  function watchGrip(game) {
    const ctx = game.ctx;
    const drawImage = ctx.drawImage;
    return draw => {
      let actualGrip = null;
      ctx.drawImage = function (image, ...args) {
        if (image === game.characterArt?.images.weapon) {
          const grip = game.characterArt.manifest.weapon.grip;
          actualGrip = this.getTransform().transformPoint(new DOMPoint(args[0] + grip[0], args[1] + grip[1]));
        }
        return drawImage.call(this, image, ...args);
      };
      try {
        draw();
      } finally {
        ctx.drawImage = drawImage;
      }
      return actualGrip && [actualGrip.x, actualGrip.y];
    };
  }

  function releasedPixels(game, effect) {
    const ctx = game.ctx;
    const { width, height } = game.canvas;
    const shown = ctx.getImageData(0, 0, width, height).data;
    const effects = game.swordEffects;
    game.swordEffects = effects.filter(item => item !== effect);
    let removed;
    try {
      game.draw();
      removed = ctx.getImageData(0, 0, width, height).data;
    } finally {
      game.swordEffects = effects;
      game.draw();
    }
    const counts = { forward: 0, backward: 0 };
    for (let index = 0; index < shown.length; index += 4) {
      if (shown[index] === removed[index] && shown[index + 1] === removed[index + 1] && shown[index + 2] === removed[index + 2]) continue;
      const x = index / 4 % width;
      counts[(x - effect.x) * effect.face >= -1 ? "forward" : "backward"]++;
    }
    return counts;
  }

  const failures = [];
  window.addEventListener("error", event => failures.push(event.message));
  const params = new URLSearchParams(location.search);
  const enabled = params.get("effects") === "on";
  const fallback = params.get("fault") === "1";
  const candidate = params.get("candidate") === "1";
  const cases = fallback ? ["right"] : ["right", "left", "whiff", "interrupt"];
  const canvas = document.querySelector("canvas");
  const build = globalThis.LiQFixture;
  const output = [];
  Object.assign(feedback, { shake: false, sound: false, combatText: false, particles: enabled });

  for (const scenario of cases) {
    let seed = 69301;
    Math.random = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    const game = DaoBladeCreateSwordPractice(structuredClone(build), canvas);
    await Promise.all([game.worldArtReady, game.characterArt?.load(), game.fx?.load()]);
    if (scenario === "left") game.drawBackground = ctx => {
      ctx.fillStyle = "#c0a786";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    };
    const pictures = [];
    let pixelProof = null;
    const captureGrip = watchGrip(game);
    const art = game.characterArt;
    const actionState = (player, battle) => DaoBladeActions.createActionState(player, DaoBladeSword.liAction?.(battle));
    const trace = DaoBladeLiQReplay.run(game, scenario, {
      actionState, advanceFeedback: enabled,
      capture(tick, frame) {
        const state = actionState(game.player, game);
        const pose = art?.frameFromState(state);
        const life = game.enemies[0].hp, time = game.elapsed, qi = game.player.qi;
        const grip = captureGrip(() => game.draw());
        frame.sprite = pose?.imageKey || null;
        frame.sprite_frame = pose?.index ?? null;
        frame.grip = grip;
        frame.hit_atlas = game.fx.items.filter(item => item.key === "hit-spark-fire").length;
        if (pose && grip && state.action_id !== "death") {
          const [footX, footY] = art.manifest.foot;
          let handX = pose.hand[0] - footX, handY = pose.hand[1] - footY;
          if (pose.rig) {
            const pivotY = 66 - footY;
            const sin = Math.sin(pose.lean), cos = Math.cos(pose.lean);
            [handX, handY] = [handX * cos - (handY - pivotY) * sin, pivotY + handX * sin + (handY - pivotY) * cos];
          }
          const wantX = Math.round(frame.foot[0]) + state.facing * handX;
          const wantY = Math.round(frame.foot[1]) + handY;
          requireProof(Math.abs(wantX - grip[0]) <= 1 && Math.abs(wantY - grip[1]) <= 1, "Sword grip drift " + scenario + "@" + tick);
        }
        requireProof(game.enemies[0].hp === life && game.elapsed === time && game.player.qi === qi, "Rendering mutated the battle");
        if (frame.effect && !pixelProof) {
          const release = game.swordEffects.find(item => item.kind === frame.effect);
          pixelProof = releasedPixels(game, release);
          if (frame.effect === "li_release") {
            requireProof(pixelProof.forward > 0 && pixelProof.forward > pixelProof.backward, "Release should appear in front");
          }
        }
        pictures.push({ tick, png: canvas.toDataURL("image/png") });
      },
    });
    const hitCount = trace.events.filter(event => event.type === "enemy_hit" && !event.periodic).length;
    const expectedHits = scenario === "right" || scenario === "left" ? 1 : 0;
    const expectedReleases = scenario === "interrupt" ? 0 : 1;
    requireProof(hitCount === expectedHits && trace.releases.length === expectedReleases, "Unexpected " + scenario + " outcome");
    const seenAtlas = Math.max(...trace.frames.filter(frame => frame.hit_atlas !== undefined).map(frame => frame.hit_atlas));
    requireProof(seenAtlas === (enabled ? expectedHits : 0), "Hit atlas should follow direct hit events only");
    if (candidate) {
      const relevant = trace.frames.slice(1, 31);
      requireProof(art?.status === "ready" && art?.manifest?.clips?.li?.frameCount === 4, "Li manifest missing");
      requireProof(Boolean(art.images["clip:li"]) !== fallback, "Li fallback loader status");
      requireProof(relevant.some(frame => frame.visual_phase === "windup"), "Windup not visible");
      if (expectedReleases) {
        const released = relevant.find(frame => frame.visual_phase === "release");
        requireProof(released?.tick === trace.releases[0].tick && pixelProof, "Release missed first frame");
        if (!fallback) {
          requireProof(released.sprite === "clip:li" && released.sprite_frame === 2, "Release keyframe not visible");
          requireProof(relevant.some(frame => frame.visual_phase === "recovery" && frame.sprite_frame === 3), "Recovery keyframe not visible");
        } else requireProof(released.sprite !== "clip:li" && released.grip, "Fallback drew no sword");
      } else {
        requireProof(relevant.every(frame => !["release", "recovery"].includes(frame.visual_phase)),
          "Interrupted cast should not show release or recovery");
      }
    }
    const response = await fetch("/_artifacts", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ scenario, trace, pictures }),
    });
    if (!response.ok) throw Error("Could not preserve Chrome frames: " + response.status);
    output.push({ scenario, frames: pictures.length, releases: trace.releases, hits: hitCount,
      hit_atlas: seenAtlas, release_pixels: pixelProof, character_status: art?.status,
      frames_manifest: art?.manifest?.clips?.li?.frameCount || null, li_image: Boolean(art?.images["clip:li"]) });
    game.destroy();
  }
  if (failures.length) throw Error(failures.join(" / "));
  document.getElementById("result").textContent = JSON.stringify({ status: "PASS", chrome: navigator.userAgent, output });
})().catch(error => {
  document.getElementById("result").textContent = JSON.stringify({ status: "FAIL", error: error.stack });
});
