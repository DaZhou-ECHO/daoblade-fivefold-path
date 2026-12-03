// Drive only input and the normal simulation clock. The game owns all damage and settlement.
async function clearCultivationRoute071(game, until, check, progress) {
  const player = game.player;
  const held = new Set();
  const hits = {};
  const retreat = { count: 0, farthest: 0 };
  let retreatStart = null;
  const refinedRetreat = game.lab.skills.some(skill => skill?.id === 'retreat_slash' && skill.retreat_first);
  let previousMomentum = 0;
  let ultimateSpent = false;
  const arrayEvents = [];
  const basicHits = [];
  const unsubscribe = game.events.subscribe(event => {
    if (event.type === 'enemy_hit') {
      hits[event.action_id] = (hits[event.action_id] || 0) + 1;
      if (event.action_id?.startsWith("journey_")) {
        const target = game.enemies.find(enemy=>enemy.id===event.target_id);
        if (!basicHits.some(hit=>hit.action===event.action_id && hit.kind===target?.kind))
          basicHits.push({action:event.action_id,kind:target?.kind});
      }
      if (!refinedRetreat && event.action_id === 'journey_retreat_slash') retreatStart = player.x;
    }
    if(event.type==="skill_detail" && event.action_id==="sword_ultimate") arrayEvents.push(event.outcome);
    if (event.type === 'skill_detail' && event.action_id === 'retreat_slash') {
      retreat.count += 1;
      retreat.farthest = Math.max(retreat.farthest, event.amount);
    }
  });
  const hold = (code, down) => {
    if (held.has(code) === down) return;
    window.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { code, cancelable: true }));
    if (down) held.add(code);
    else held.delete(code);
  };
  const tap = code => { hold(code, true); hold(code, false); };
  const begin = player.x;
  // The animation loop still renders, while this test owns simulation stepping.
  const advance = game.advanceBattleFrame;
  game.advanceBattleFrame = () => {};
  try {
    for (let step = 0; step < 60 * 150 && !game.finished; step += 1) {
      const target = game.enemies.filter(enemy => !enemy.dead && !enemy.optional)
        .sort((a, b) => Math.abs(a.x - player.x) - Math.abs(b.x - player.x))[0];
      const distance = target ? target.x + target.w / 2 - player.x - player.w / 2 : Infinity;
      const close = Math.abs(distance) < 75;
      // Guard in close range and use ranged attacks on the approach.
      const threatening = close && ['windup','strike'].includes(target?.attackState);
      const defending = threatening
        && !player.slash && !player.qiCast && player.qi >= 20;
      for (const [code, direction] of [['KeyA', -1], ['KeyD', 1]]) {
        hold(code, !defending && Math.sign(distance) === direction
          && (!close || (player.face !== direction && Math.abs(distance) > 8)));
      }
      hold('KeyK', defending && (!game.swordGuard || target.attackTimer <= .075));
      const approachingWall = game.platforms.some(surface => surface.collision === 'solid'
        && surface.x >= player.x && surface.x - player.x < 100);
      hold('Space', Boolean(held.has('KeyD') && approachingWall && player.vy <= 0));
      if(game.swordArray?.ready && target) {
        const array=game.swordArray;
        const x=(target.x+target.w/2-array.x)*array.face, y=target.y+target.h/2;
        if(x>0 && array.bands.some(band=>y>=band.top&&y<=band.bottom&&x<band.reach)) tap('KeyT');
      }else if (target && !threatening && player.face === Math.sign(distance) && !player.slash && !player.qiCast) {
        const skill = [[3, 'KeyT'], [2, 'KeyR'], [1, 'KeyE'], [0, 'KeyQ']].find(([slot]) => {
          const item = game.lab.skills[slot];
          return item && Math.abs(distance) < item.range - 8 && player.skillCooldowns[slot] <= 0
            && (slot === 3 ? player.swordMomentum === 100 : player.qi >= item.cost);
        });
        if (skill) tap(skill[1]);
        else if (close && player.slashCooldown <= 0) tap('KeyJ');
      } else if (!target && game.canExit() && Math.abs(player.x - game.level.exit.x) < 85) {
        tap('KeyF');
      }
      advance.call(game, 1 / 60);
      if (retreatStart !== null) {
        retreat.count += 1;
        retreat.farthest = Math.max(retreat.farthest, Math.abs(retreatStart - player.x));
        retreatStart = null;
      }
      if (previousMomentum === 100 && player.swordMomentum === 0 &&
          (hits.journey_sword_ultimate || game.swordArray)) ultimateSpent = true;
      previousMomentum = player.swordMomentum;
      if (game.labPending && !game.finished) {
        // The normal checkpoint path clears held input. Release and press again after the write.
        for (const code of held) hold(code, false);
        await until(() => !game.labPending, 'checkpoint acknowledgement');
      }
      if (game.labError) throw Error('trial synchronization failed');
      if (step % 120 === 0) await new Promise(resolve => setTimeout(resolve, 0));
    }
  } finally {
    game.advanceBattleFrame = advance;
    for (const code of held) hold(code, false);
    unsubscribe();
  }
  Object.assign(progress, { begin, end: Math.round(player.x), elapsed: Number(game.elapsed.toFixed(1)),
    hp: Math.ceil(player.hp), hits, retreat, ultimateSpent, defeated: game.defeatedIds(),
    outcome:game.lastOutcome, arrayEvents,basicHits });
  if (!game.finished) {
    progress.remaining = game.enemies.filter(enemy => !enemy.dead && !enemy.optional)
      .map(enemy => ({ id: enemy.id, x: Math.round(enemy.x), hp: enemy.hp }));
    progress.checkpoint = game.labTrial.checkpoint;
  }
  check(game.finished, 'route timed out');
  await until(() => document.getElementById('result-dialog').open, 'settlement dialog');
  check(game.lastOutcome === 'victory' && !game.labError
    && document.getElementById('result-message').textContent.includes('已保存'), 'server victory missing: '+
      JSON.stringify({run:progress.run,hp:progress.hp,outcome:progress.outcome,hits,defeated:progress.defeated,
        message:document.getElementById('result-message').textContent}));
}
