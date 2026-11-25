// Record real browser input and resource completion without changing combat state.
async function DaoBladeWeakNetwork065({$, check, until, pause, idle, clickText, proof}, params) {
  const mode = params.get('net') || 'local';
  const key = 'daoblade-weak-network065';
  const root = '/static/sprites/';
  const missing = root + 'world-v1/fire-hollow-mid.png';
  const generic = root + 'world-v1/fire-mid.png';

  async function collectArt(g, start) {
    const world = g.worldArtReady.then(ok => ({ok, ms: performance.now() - start}));
    const [worldResult] = await Promise.all([world, g.characterArt.pending, g.fx.pending]);
    const settled = performance.now() - start;
    // Resource Timing can post an entry shortly after the image load callback.
    await pause(100);
    const entries = performance.getEntriesByType('resource').filter(entry => entry.startTime >= start);
    const art = entries.filter(entry => new URL(entry.name).pathname.startsWith(root));
    const worldArt = art.filter(entry => new URL(entry.name).pathname.startsWith(root + 'world-v1/'));
    const bytes = entries => entries.reduce((sum, entry) => sum + entry.transferSize, 0);
    check(worldResult.ok && g.characterArt.status === 'ready' && g.fx.status === 'ready', 'art loaders return usable assets');
    return {world_ready_ms: worldResult.ms, art_ready_ms: settled,
      world_images: g.worldArtAssets.images.size, failed: [...g.worldArtAssets.failed],
      world_requests: worldArt.length, world_bytes: bytes(worldArt), sprite_bytes: bytes(art),
      total_bytes: bytes(entries)};
  }

  function observeInput(g, start, input) {
    const x = g.player.x;
    const trusted = new Set();
    function onKey(event) {
      if (event.isTrusted) trusted.add(event.code);
    }
    window.addEventListener('keydown', onKey);
    const done = (async () => {
      try {
        await until(() => {
          if (!input.move && trusted.has('KeyD') && g.player.x > x + 5)
            input.move = {ms: performance.now() - start, world_pending: g.worldArtAssets.status === 'loading'};
          if (!input.jump && trusted.has('Space') && g.player.jumpCount > 0 && g.player.vy < 0)
            input.jump = {ms: performance.now() - start, world_pending: g.worldArtAssets.status === 'loading'};
          return input.move && input.jump && window.__weak065Profile;
        }, 'trusted movement and jump respond');
      } finally {
        window.removeEventListener('keydown', onKey);
      }
    })();
    document.title = 'READY_WEAK_INPUT_065';
    return done;
  }

  function drawnBackground(g) {
    const ctx = document.createElement('canvas').getContext('2d');
    const draw = ctx.drawImage.bind(ctx), drawn = new Set();
    ctx.drawImage = (image, ...args) => {
      drawn.add(new URL(image.src).pathname);
      return draw(image, ...args);
    };
    check(g.sceneArt.background(ctx, g.realmKey, 0, 960, 540, 0, g.level.id, g.worldWidth), 'world background draws');
    return [...drawn];
  }

  if (params.get('restored') === '1') {
    const saved = JSON.parse(sessionStorage.getItem(key));
    check(saved?.evidence?.connection?.interruptedRequests === 1, 'one interrupted request before reconnect');
    await until(() => $('#save-selection .save-card'), 'restored account slots');
    clickText($('#save-selection .save-card'), '进入征程');
    await until(() => $('#entry-screen').hidden, 'restored selected save');
    await idle();
    const start = performance.now();
    await DaoBladeJourneyUI.resumeTrial();
    await until(() => activeGame?.journey, 'trial resumes after reconnect');
    const g = activeGame, result = await collectArt(g, start);
    check(g.labTrial.id === saved.trial && g.level.map_id === 'hollow', 'same trial and route restored');
    check(result.failed.length === 0 && result.world_images === 10 && drawnBackground(g).includes(missing),
      'reconnect draws original route background');
    check($('#runtime-error').hidden && !proof.errors?.length, 'no runtime errors on reconnect');
    proof.weakNetwork = {...saved.evidence, restored: {...result, sameTrial: true, route: g.level.map_id}};
    sessionStorage.removeItem(key);
    return;
  }

  $('.village-hud [data-go=atlas]').click();
  await idle();
  $('[data-realm=fire]').click();
  const route = mode === 'interrupted' ? 'hollow' : 'ridge';
  const start = performance.now();
  $('[data-enter-route=' + route + ']').click();
  await until(() => activeGame?.journey, 'trial starts while sprites load');
  const g = activeGame, started = performance.now() - start, input = {};
  proof.weakNetwork = {mode, route, active_ms: started, input};
  const [art] = await Promise.all([collectArt(g, start), observeInput(g, start, input)]);
  Object.assign(proof.weakNetwork, {profile: window.__weak065Profile, art});
  check(art.world_requests > 0 && art.world_bytes > 0, 'cold battle sprites were transferred');
  check($('#runtime-error').hidden && !proof.errors?.length, 'no runtime errors during load');
  if (mode !== 'local')
    check(input.move.world_pending && input.jump.world_pending, 'native movement and jump work before world art settles');
  if (mode !== 'interrupted') {
    check(art.failed.length === 0 && art.world_images === 8, 'cold fire ridge decoded all eight world PNG');
    return;
  }

  const drawn = drawnBackground(g);
  check(art.failed.length === 1 && art.failed[0] === missing && art.world_images === 9, 'only the interrupted PNG falls back');
  check(drawn.includes(generic) && !drawn.includes(missing), 'fallback draws the generic fire background');
  // Revisit the failed scope and draw again while the fault remains enabled.
  await g.worldArtAssets.loadRealm(g.realmKey, g.level.id);
  g.draw();
  await pause(250);
  proof.weakNetwork.fallback = {drawn, cacheRevisited: true};
  document.title = 'READY_WEAK_RECONNECT_065';
  await until(() => window.__weak065Connection, 'browser restores the network');
  const connection = window.__weak065Connection;
  check(connection.interruptedRequests === 1 && connection.throttleRemoved, 'failed background requested exactly once');
  proof.weakNetwork.connection = connection;
  sessionStorage.setItem(key, JSON.stringify({trial: g.labTrial.id, evidence: proof.weakNetwork}));
  const next = new URL(location.href);
  next.searchParams.set('restored', '1');
  location.replace(next);
}
