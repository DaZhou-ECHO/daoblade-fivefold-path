// Test-only cold load, in-page reuse, and actual broken-image recovery.
async function DaoBladeAssets063(h, mode) {
  const {$, check, until, pause, idle, clickText, proof} = h;
  const savedKey = 'daoblade-assets063';
  const local = /^\/static\/sprites\/(effects|player|weapons|world-v1)\//;
  const effect = /^\/static\/sprites\/effects\//;
  const groups = ['effects', 'player', 'world-v1'];
  const art = g => [g.fx, g.characterArt, g.worldArtAssets];

  function resources() {
    return performance.getEntriesByType('resource').map(entry => ({
      path: new URL(entry.name).pathname,
      duration: entry.duration,
      bytes: entry.transferSize,
      bodyBytes: entry.encodedBodySize,
      status: entry.responseStatus,
    })).filter(entry => local.test(entry.path));
  }

  function stats(g, time, activeMs) {
    const entries = resources();
    return {
      active_ms: activeMs,
      settled_ms: performance.now() - time,
      decoded: {effects: Object.keys(g.fx.images).length, player: Object.keys(g.characterArt.images).length,
        world: g.worldArtAssets.images.size},
      resources: Object.fromEntries(groups.map(group => {
        const items = entries.filter(entry => entry.path.startsWith('/static/sprites/' + group + '/')
          || (group === 'player' && entry.path.startsWith('/static/sprites/weapons/')));
        return [group, {requests: items.length, transferred: items.reduce((sum, entry) => sum + entry.bytes, 0),
          encoded_body: items.reduce((sum, entry) => sum + entry.bodyBytes, 0),
          last_response_ms: items.length ? Math.max(...items.map(entry => entry.duration)) : null}];
      })),
    };
  }

  async function observe(start) {
    await until(() => activeGame?.journey, 'trial starts without waiting for art');
    const g = activeGame, activeMs = performance.now() - start;
    await g.worldArtReady;
    await until(() => art(g).every(loader => ['ready','failed'].includes(loader?.status)), 'art loaders settle');
    return {g, measurement: stats(g, start, activeMs)};
  }

  async function startFire(resetTimings = false) {
    $('.village-hud [data-go=atlas]').click();
    await idle();
    $('[data-realm=fire]').click();
    if (resetTimings) performance.clearResourceTimings();
    const start = performance.now();
    $('[data-enter-route=ridge]').click();
    return observe(start);
  }

  function checkReady(g, measurement) {
    check(art(g).every(loader => loader.status === 'ready'), 'all three healthy loaders ready');
    check(measurement.decoded.effects === Object.keys(g.fx.manifest.effects).length, 'all effect atlases decoded');
    check(measurement.decoded.player === 3 + Object.keys(g.characterArt.manifest.clips).length, 'all player sprites decoded');
    check(g.worldArtAssets.failed.size === 0 && measurement.decoded.world > 0, 'all world requests decoded');
  }

  if (mode === 'restore') {
    const saved = JSON.parse(sessionStorage.getItem(savedKey));
    check(saved, 'saved test evidence survives navigation');
    await until(() => $('#save-selection .save-card'), 'reload saved slots');
    clickText($('#save-selection .save-card'), '进入征程');
    await until(() => $('#entry-screen').hidden, 'reload selected save');
    await idle();
    performance.clearResourceTimings();
    const start = performance.now();
    await DaoBladeJourneyUI.resumeTrial();
    const {g, measurement} = await observe(start);
    check(g.labTrial.id === saved.trialId, 'reload resumes same trial');
    checkReady(g, measurement);
    check(resources().some(entry => effect.test(entry.path) && entry.status === 200), 'restored atlas HTTP 200');
    check($('#runtime-error').hidden, 'no runtime error after recovery');
    proof.assetRecovery = {...saved.evidence, freshPage: true, sameTrial: true, restored: measurement};
    sessionStorage.removeItem(savedKey);
    return;
  }

  const {g, measurement} = await startFire();
  if (mode === 'fault') {
    const bad = resources().filter(entry => entry.status === 503);
    check(bad.some(entry => effect.test(entry.path)), 'effects actually returned HTTP 503');
    check(bad.some(entry => entry.path.endsWith('/slash1.png')), 'slash1 actually returned HTTP 503');
    check(g.fx.status === 'failed' && g.characterArt.status === 'ready', 'missing atlases and optional clip use isolated fallback');
    check(!g.characterArt.images['clip:slash1'], 'failed clip unavailable');
    const enemy = g.enemies[0], hp = enemy.hp;
    g.player.invuln = 20;
    g.player.x = 550;
    g.player.face = 1;
    document.title = 'READY_FALLBACK_059';
    await until(() => window.__fallback059Done, 'native attack during missing art');
    check(enemy.hp < hp && g.particles.length > 0, 'fallback attack damages enemy with visible particles');
    check(g.characterArt.frame(g.player)?.rig, 'missing attack clip uses program rig');
    const failedRequests = resources().filter(entry => entry.status === 503).length;
    await pause(400);
    check(resources().filter(entry => entry.status === 503).length === failedRequests, 'render frames do not re-request failed images');
    sessionStorage.setItem(savedKey, JSON.stringify({trialId:g.labTrial.id,
      evidence:{failedRequests, fallbackDamage: true, noFrameRetries: true, failedLoad: measurement}}));
    const next = new URL(location.href);
    next.searchParams.set('restored','1');
    location.replace(next);
    return;
  }

  checkReady(g, measurement);
  for (const group of groups) {
    if (group === 'world-v1') {
      // Village and atlas also use world backgrounds before battle. Count all traffic,
      // but check the battle's selected paths separately from those UI previews.
      const paths = new Set(resources().map(entry => entry.path));
      check(paths.has('/static/sprites/world-v1/manifest.json')
        && [...g.worldArtAssets.images.keys()].every(src => paths.has(src)), 'cold world requests cover selected art');
    } else {
      check(measurement.resources[group].requests === measurement.decoded[group] + 1,
        'cold requests include each atlas and its manifest: ' + group);
    }
    check(measurement.resources[group].transferred > 0, 'cold group transferred bytes: ' + group);
  }
  await DaoBladeJourneyUI.abandonTrial();
  $('#quit-run').click();
  await idle();
  const warm = await startFire(true);
  checkReady(warm.g, warm.measurement);
  check(warm.g.fx !== g.fx && warm.g.fx.items !== g.fx.items && warm.g.fx.seen !== g.fx.seen, 'effect timelines are independent');
  proof.assetLoad = {cold: measurement, secondEntry: warm.measurement, freshChromeProfile: true, cacheDisabled: true};
  check(warm.measurement.resources.effects.requests === 0,
    'second battle should not request effects again: ' + warm.measurement.resources.effects.requests);
  check(warm.measurement.resources.player.requests === 0 && warm.measurement.resources['world-v1'].requests === 0,
    'player and world also reuse their assets');
}
