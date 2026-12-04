// Chrome CDP sends real browser touch events to the formal battle controls.
module.exports = async function cultivationTouch071({call, evaluate, key, pause}) {
  const assert = (ok, message) => { if (!ok) throw Error(message); };
  const read = () => evaluate(`(() => {
    const {game, events} = window.__cultivationTouch071;
    const p = game.player;
    return {x:p.x, qi:p.qi, momentum:p.swordMomentum, paused:game.pause, keys:[...game.keys],
      pointers:[...game.touchPointers.values()].map(pointer => pointer.action),
      cast:game.swordCast?.skill.id ?? null, cooling:p.qiCast, last:game.lastActionResult,
      pending:Object.keys(game.intents), hits:events.hits, touches:events.touches,
      goldAction:game.goldAction, charges:p.dashCharges, dash:p.dash, dashKind:p.dashKind, face:p.face,
      qingfeng:game.qingfeng, stage:p.qingfengStrike?.stage, phase:DaoBladeController.phase(p), attackId:p.attackId,
      arrayReady:game.swordArray?.ready ?? false,
      ultimateLabel:document.querySelector('[data-touch="ultimate"]').textContent,
      skillCue:document.getElementById("battle-skill-cue").textContent};
  })()`);
  async function waitFor(predicate, label) {
    for (let attempt = 0; attempt < 60; attempt += 1) {
      const current = await read();
      if (predicate(current)) return current;
      await pause(20);
    }
    throw Error(label + ': ' + JSON.stringify(await read()));
  }
  const layout = await evaluate(`Array.from(document.querySelectorAll('[data-touch]:not([hidden])'), button => {
    const b = button.getBoundingClientRect(), x = b.left + b.width/2, y = b.top + b.height/2;
    return {action:button.dataset.touch, x, y, width:b.width, height:b.height,
      inViewport:b.left >= -.5 && b.top >= -.5 && b.right <= innerWidth + .5 && b.bottom <= innerHeight + .5,
      reachable:document.elementFromPoint(x,y)?.closest('[data-touch]') === button};
  })`);
  const goldTouch=(await read()).goldAction;
  assert(layout.length === (goldTouch ? 14 : 13) && layout.every(button =>
    button.inViewport && button.reachable && button.width >= 44 && button.height >= 44),
  'formal touch targets missing, obscured or undersized: ' + JSON.stringify(layout));
  const point = (action, id) => {
    const {x, y} = layout.find(button => button.action === action);
    return {x, y, id};
  };
  const send = (type, ...touchPoints) => call('Input.dispatchTouchEvent', {type, touchPoints});
  const right = point('right', 1), third = point('dao3', 2), ultimate = point('ultimate', 3);
  const hitCount = (value, id) => value.hits.filter(hit => hit.action === id).length;
  const clean = value => value.pointers.length === 0 && value.keys.length === 0 && value.pending.length === 0;
  const settled = value => clean(value) && value.cast === null && value.cooling <= 0;

  const start = await read();
  assert(start.momentum === 0 && /0\/100/.test(start.ultimateLabel), 'initial ultimate readout');
  await send('touchStart', right);
  await waitFor(s => s.pointers.includes('right') && s.x > start.x + 4, 'touch movement');
  await send('touchStart', right, third);
  const overlapping = await waitFor(s => s.pointers.length === 2 && s.keys.includes('right')
    && hitCount(s, 'journey_retreat_slash') === 1, 'movement and third slot together');
  assert(overlapping.momentum === 10, 'third slot grants momentum once');
  await send('touchEnd', third);
  const released = await waitFor(s => s.pointers.join() === 'right' && s.keys.join() === 'right', 'third finger releases alone');
  await waitFor(s => s.x > released.x + 4, 'held movement continues after third-slot release');
  await send('touchEnd');
  await waitFor(settled, 'both fingers clear');

  await send('touchStart', ultimate);
  const denied = await waitFor(s => s.last?.action === 'ultimate' && s.last?.status === 'rejected'
    && s.last?.reason === 'resource_or_disabled', 'ultimate requires full momentum');
  await send('touchEnd');
  const low = await waitFor(settled, 'low-meter request leaves no queued action');
  assert(low.momentum === 10 && hitCount(low, 'journey_sword_ultimate') === 0
    && /10\/100/.test(low.ultimateLabel), 'failed ultimate must leave meter and targets unchanged');

  // Fixture only sets a full meter and a stationary target. All cast input and damage are live.
  await evaluate(`(() => {
    const {game, target} = window.__cultivationTouch071;
    const p = game.player;
    target.x = p.x + p.face * 80;
    p.swordMomentum = 100;
  })()`);
  await waitFor(s => /100\/100/.test(s.ultimateLabel), 'full-meter touch readout');
  await send('touchStart', ultimate);
  await waitFor(s => s.momentum === 0 && /剑阵已布|可收剑/.test(s.ultimateLabel)
    && hitCount(s,'journey_sword_ultimate')===0, 'touch deploys without damage');
  await send('touchEnd');
  await waitFor(s => s.arrayReady && /^收/.test(s.ultimateLabel) && /自动/.test(s.skillCue), 'touch recall cue');
  await send('touchStart', ultimate);
  const spent = await waitFor(s => s.momentum === 0 && hitCount(s, 'journey_sword_ultimate') === 1
    && /0\/100/.test(s.ultimateLabel), 'full-meter touch ultimate hits and spends');
  await send('touchEnd');
  await waitFor(settled, 'ultimate release clears its input');

  await send('touchStart', right);
  await waitFor(s => s.pointers.includes('right'), 'fresh movement before cancellation');
  await send('touchCancel');
  await waitFor(clean, 'cancel clears touch input');
  await send('touchStart', right);
  await waitFor(s => s.pointers.includes('right'), 'fresh movement before pause');
  await key('Escape', 'Escape', 27, true);
  await key('Escape', 'Escape', 27, false);
  await waitFor(s => s.paused && clean(s), 'pause discards the held pointer');
  await send('touchEnd');
  await key('Escape', 'Escape', 27, true);
  await key('Escape', 'Escape', 27, false);
  const done = await waitFor(s => !s.paused && clean(s), 'resume without stuck movement');

  for (const action of ['right', 'dao3', 'ultimate']) {
    for (const type of ['pointerdown', 'pointerup']) {
      assert(done.touches.some(event => event.type === type && event.action === action),
        'missing trusted ' + type + ' on ' + action);
    }
  }
  assert(done.touches.some(event => event.type === 'pointercancel' && event.action === 'right'),
    'missing trusted cancellation on movement');
  assert(hitCount(done, 'journey_retreat_slash') === 1 && hitCount(done, 'journey_sword_ultimate') === 1,
    'one direct hit per recorded cast');
  if(goldTouch){
    const back=point('dash_back',4), front=point('dash',5), before=await read();
    await send('touchStart',back);
    await waitFor(s=>s.dashKind==='back'&&s.charges===before.charges-1&&s.face===before.face,'back touch uses shared charge');
    await send('touchEnd');
    await waitFor(s=>clean(s)&&s.dash===0,'back touch ends and clears');
    await send('touchStart',front);
    await waitFor(s=>s.dashKind==='front'&&s.charges===before.charges-2,'front touch uses same stock');
    await send('touchEnd');
    await waitFor(s=>clean(s)&&s.dash===0,'front touch ends and clears');
  }
  const qingfeng=(await read()).qingfeng;
  if(qingfeng){
    const slash=point("slash",6), before=await read();
    for(let stage=1;stage<=4;stage++){
      await send("touchStart",slash);
      await waitFor(s=>s.stage===stage && s.attackId===before.attackId+stage,"touch enters sword stage "+stage);
      if(stage===1)
        await waitFor(s=>s.attackId===before.attackId+1 &&
          (s.stage===undefined || s.stage===1 && s.phase==="recovery"),
          "holding the first touch does not auto-repeat");
      await send("touchEnd");
      if(stage<4)await waitFor(s=>s.stage===stage && s.phase==="recovery" || s.stage===undefined,
        "wait for touch link "+stage);
    }
    await waitFor(s=>clean(s) && s.stage===undefined,"touch finisher fully returns");
  }
  await send('touchStart', right);
  await waitFor(s => s.pointers.includes('right'), 'held movement before returning to village');
  const returned = await evaluate(`(() => {
    const {game} = window.__cultivationTouch071;
    document.querySelector('.scene-battle-stats button').click();
    document.getElementById('quit-run').click();
    return game.disposed && game.keys.size === 0 && game.touchPointers.size === 0
      && activeGame === null && document.getElementById('panel-sanctuary').classList.contains('active');
  })()`);
  assert(returned, 'returning to the village leaves no active input');
  await send('touchEnd');
  await call('Runtime.evaluate', {awaitPromise:true, expression:
    'DaoBladeJourneyUI.resumeTrial().catch(error => { window.__cultivationTouch071ResumeError = error.message; })'});
  const resumed = await evaluate(`(() => {
    const {game} = window.__cultivationTouch071;
    return Boolean(!window.__cultivationTouch071ResumeError && activeGame?.journey
      && activeGame !== game && activeGame.labTrial.id === game.labTrial.id && activeGame.qingfeng === game.qingfeng
      && activeGame.keys.size === 0 && activeGame.touchPointers.size === 0);
  })()`);
  assert(resumed, 'restored trial inherits no previous touch input');
  return {layout, touches:done.touches, hits:done.hits, rejected:denied.last,
    momentum:{before:low.momentum, seeded:100, after:spent.momentum},
    viewport:await evaluate('[innerWidth, innerHeight, devicePixelRatio]'),
    chrome:await evaluate('navigator.userAgent'),
    passed:['movement-plus-third', 'independent-release', 'ultimate-gate-deploy-and-recall', 'touchcancel', 'pause-resume', 'return-and-restore',
      ...(goldTouch ? ['front-and-back-dash-touch'] : []),
      ...(qingfeng ? ['four-sword-stages-touch'] : [])]};
};
