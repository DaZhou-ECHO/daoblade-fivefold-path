// Confirm real Chrome touch targeting and pointer lifecycles on the battle controls.
module.exports = async function touch061({call, evaluate, key, pause}) {
  const assert = (value, message) => { if (!value) throw Error(message); };
  const state = () => evaluate(`(() => {
    const g = __touchGame, p = g.player;
    return { x: p.x, airborne: !p.onGround, guard: p.blocking, charge: !!g.swordCharge,
      canCharge: !p.blocking && DaoBladeController.permit(p, 'qi').status === 'accepted',
      keys: [...g.keys], pointers: g.touchPointers.size, qi: p.qi,
      qiCooldown: p.qiCooldown, skillCooldown: p.skillCooldowns[0], paused: g.pause,
      swordGuardAction: p.guardAction?.kind ?? null, actionRejection: g.lastActionResult?.reason };
  })()`);
  async function waitFor(predicate, message) {
    for (let i = 0; i < 45; i++) {
      const current = await state();
      if (predicate(current)) return current;
      await pause(20);
    }
    throw Error(message + ': ' + JSON.stringify(await state()));
  }
  const layout = await evaluate(`Array.from(document.querySelectorAll('[data-touch]:not([hidden])'), button => {
    const rect = button.getBoundingClientRect();
    const x = rect.left + rect.width / 2, y = rect.top + rect.height / 2;
    return { action: button.dataset.touch, x, y, width: rect.width, height: rect.height,
      visible: rect.left >= -0.5 && rect.top >= -0.5
        && rect.right <= innerWidth + 0.5 && rect.bottom <= innerHeight + 0.5,
      target: document.elementFromPoint(x,y)?.closest('[data-touch]') === button };
  })`);
  const {cultivation, goldAction, frontDashOnly, swordGuard} = await evaluate(
    '(({cultivation, goldAction, frontDashOnly, swordGuard}) =>       ({cultivation, goldAction, frontDashOnly, swordGuard}))(__touchGame)');
  const expectedControls = ['left', 'right', 'down', 'jump', 'interact', 'dash',
    'slash', 'block', 'qi', 'dao', 'dao2'];
  if (cultivation) expectedControls.push('dao3', 'ultimate');
  if (goldAction && !frontDashOnly) expectedControls.push('dash_back');
  const actualControls = new Set(layout.map(button => button.action));
  assert(layout.length === expectedControls.length &&
    expectedControls.every(action => actualControls.has(action)),
    'visible controls must match the battle rules: ' + [...actualControls].join(', '));
  for (const button of layout) {
    assert(button.visible && button.target && button.width >= 44 && button.height >= 44,
      'unreachable or undersized control: ' + JSON.stringify(button));
  }
  const hud = await evaluate(`(() => {
    const [heading, enemy, route, stats] = ['.game-heading', '#enemy-readout', '#route-readout', '.scene-battle-stats']
      .map(selector => document.querySelector(selector).getBoundingClientRect());
    const visible = [heading, enemy, route].filter(rect => rect.height > 0);
    const noticesStacked = visible.every((rect, i) => i === 0 || visible[i - 1].bottom <= rect.top + 0.5);
    const noticesClearOfStats = visible.every(rect => rect.right <= stats.left + 0.5);
    return {noticesStacked, noticesClearOfStats, noticeWidthShared: Math.abs(heading.width - route.width) < 0.5,
      keyboardSkillBarHidden: getComputedStyle(document.querySelector('#skill-hud')).display === 'none'};
  })()`);
  assert(hud.noticeWidthShared, 'battle title and route use different widths');
  assert(hud.noticesStacked, 'battle notices overlap');
  assert(hud.noticesClearOfStats, 'battle notices overlap health and qi');
  assert(hud.keyboardSkillBarHidden, 'desktop skill cards cover the touch battle');
  const point = (action, id) => {
    const {x, y} = layout.find(button => button.action === action);
    return {x, y, id};
  };
  const send = (type, ...touchPoints) => call('Input.dispatchTouchEvent', {type, touchPoints});
  const right = point('right', 1), jump = point('jump', 2), block = point('block', 3);
  const dao = point('dao', 4), qi = point('qi', 5);
  const clean = value => value.pointers === 0 && value.keys.length === 0;

  const start = await state();
  await send('touchStart', right);
  await waitFor(value => value.x > start.x + 5, 'touch moves player');
  await send('touchStart', right, jump);
  await waitFor(value => value.airborne && value.pointers === 2 && value.keys.includes('right'), 'move and jump overlap');
  await send('touchEnd', jump);
  await waitFor(value => value.keys.includes('right') && !value.keys.includes('jump'), 'jump releases independently');
  await send('touchEnd');
  await waitFor(value => clean(value) && !value.airborne, 'both fingers release and player lands');

  await send('touchStart', block);
  await waitFor(value => value.guard, 'touch starts guard');
  await send('touchStart', block, dao);
  if (swordGuard) {
    await waitFor(value => value.pointers === 2 && value.skillCooldown === 0 &&
      value.actionRejection === 'guard_action', 'the guard pose rejects an early cast');
    await send('touchEnd');
    await waitFor(value => clean(value) && !value.swordGuardAction, 'guard pose finishes');
    await send('touchStart', dao);
    await waitFor(value => value.pointers === 1 && value.skillCooldown > 0, 'fresh cast after guard recovery');
  } else {
    await waitFor(value => value.pointers === 2 && value.skillCooldown > 0 && !value.guard, 'skill starts from held guard');
  }
  await send('touchEnd');
  await waitFor(clean, 'skill and guard release');

  await waitFor(value => value.canCharge, 'guard and cast clear before charging');
  await send('touchStart', qi);
  const beforeCancel = await waitFor(value => value.charge, 'touch starts sword charge');
  await send('touchCancel');
  const cancelled = await waitFor(value => clean(value) && !value.charge, 'touchcancel clears held charge');
  assert(cancelled.qi >= beforeCancel.qi - 0.01 && cancelled.qiCooldown === 0, 'cancel must not cast or consume qi');

  await send('touchStart', qi);
  await waitFor(value => value.charge, 'fresh charge starts');
  await send('touchEnd');
  await waitFor(value => clean(value) && !value.charge && value.qiCooldown > 0, 'normal release fires');

  await send('touchStart', right);
  await waitFor(value => value.keys.includes('right'), 'touch still works after cancel');
  await key('Escape','Escape',27,true); await key('Escape','Escape',27,false);
  await waitFor(value => value.paused && clean(value), 'pause clears active touch');
  await send('touchEnd');
  await key('Escape','Escape',27,true); await key('Escape','Escape',27,false);
  await waitFor(value => !value.paused && clean(value), 'resume has no stale held key');
  const events = await evaluate('window.__touch061Events');
  assert(events.some(event => event.type === 'pointercancel' && event.action === 'qi'), 'trusted pointercancel observed');
  assert(['right','jump','block','dao','qi'].every(action =>
    events.some(event => event.type === 'pointerdown' && event.action === action)), 'trusted touch on all tested buttons');
  return {layout, hud, events, viewport: await evaluate('[innerWidth, innerHeight]'),
    chrome: await evaluate('navigator.userAgent'),
    passed: ['move-jump', 'independent-release', swordGuard ? 'guard-recover-cast' : 'guard-skill', 'cancel-no-cast', 'release-cast', 'pause-resume']};
};
