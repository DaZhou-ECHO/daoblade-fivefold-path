async function DaoBladeWoodFire070({$, check, until, idle, proof}) {
  $('.village-hud [data-go=journey]').click();
  await idle();
  $('#sword-try-draft').click();
  await until(() => DaoBladeSwordUI.game && !$('#sword-arena').hidden, 'open sword practice');
  const canvas = $('#sword-canvas');
  const toggle = $('#sword-wood-fire-experiment');
  const realmSelect = $('#sword-wood-fire-realm');
  const scenes = $('#sword-wood-fire-scene');
  const press = code => {
    for (const type of ['keydown','keyup']) {
      canvas.dispatchEvent(new KeyboardEvent(type, {code,bubbles:true,cancelable:true}));
    }
  };
  const shots = [];
  function capture(game, name) {
    game.draw();
    shots.push({name,png:canvas.toDataURL('image/png')});
  }
  check(scenes.hidden && !DaoBladeSwordUI.game.woodFirePrototype, 'default off and scene hidden');
  toggle.click();
  proof.woodFire = [];
  for (const realm of ['fire','wood']) {
    realmSelect.value = realm;
    realmSelect.dispatchEvent(new Event('change'));
    const game = DaoBladeSwordUI.game;
    check(game.realmKey===realm && game.woodFirePrototype && game.combatVersion===3, 'isolated realm '+realm);
    check(game.lab.skills.map(skill=>skill.id).join(',')==='zhen,li', 'fixed loadout');
    await game.worldArtReady;
    const [enemy] = game.enemies;
    // Freeze enemy attacks, with player on the normal practice floor.
    enemy.attackCd = 100;
    game.player.face = 1;
    game.player.x = enemy.x - 68;
    const events = [];
    const unsubscribe = game.events.subscribe(event=>events.push(event));
    press('KeyQ');
    await until(() => game.woodMarks.has(enemy.id), 'Q marks '+realm);
    capture(game, realm+'-wood-mark');
    await until(() => game.player.qiCast<=0, 'Q recovery');
    press('KeyE');
    await until(() => game.burningBranches.has(enemy.id), 'E ignites '+realm);
    check(!game.woodMarks.has(enemy.id), 'mark consumed');
    capture(game, realm+'-burning');
    await until(() => game.player.qiCast<=0, 'E recovery');
    for (let combo=1; combo<=3; combo+=1) {
      game.player.x = enemy.x - 58;
      game.player.face = 1;
      press('KeyJ');
      await until(() => events.some(e=>e.type==='enemy_hit'&&e.action_id==='slash'&&e.combo===combo), 'J hit '+combo);
      if(combo<3) await until(() => game.player.slashCooldown<=0 && game.player.slash<=0, 'J recovery '+combo);
    }
    const finishes = events.filter(e=>e.outcome==='wood_fire_finish');
    check(finishes.length===1 && finishes[0].type==='enemy_hit' && finishes[0].combo===3, 'one direct finisher');
    check(game.burningBranches.size===0, 'finisher cleared burning');
    proof.woodFire.push({realm,marks:events.filter(e=>e.type==='wood_fire_mark').length,
      ignitions:events.filter(e=>e.type==='wood_fire_ignite').length,finish:finishes.length});
    unsubscribe();
  }
  $('#sword-arena-close').click();
  $('#sword-try-draft').click();
  await until(() => DaoBladeSwordUI.game && !canvas.closest('#sword-arena').hidden, 'reopen practice');
  check(!DaoBladeSwordUI.game.woodFirePrototype && scenes.hidden, 'reopen defaults off');
  check(realmSelect.value==='fire', 'reopen restores default realm');
  window.__woodFire070Shots = shots;
}
