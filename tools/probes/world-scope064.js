// Capture actual world art requests for each route and exercise renderer fallback.
async function DaoBladeWorldScope064({$, check, until, pause, idle, proof}, fault) {
  const folder = '/static/sprites/world-v1/';
  const failedPath = folder + 'fire-hollow-mid.png';
  proof.worldScope = {fault, entries: []};
  const seen = new Set();

  async function enter(realm, route) {
    $('.village-hud [data-go=atlas]').click();
    await idle();
    $('[data-realm=' + realm + ']').click();
    performance.clearResourceTimings();
    const start = performance.now();
    $('[data-enter-route=' + route + ']').click();
    await until(() => activeGame?.journey, 'trial starts ' + realm + ' ' + route);
    const g = activeGame;
    const active = performance.now() - start;
    await g.worldArtReady;
    await until(() => g.worldArtAssets.status === 'ready', 'world art settles');
    const settled = performance.now() - start;
    const ctx = document.createElement('canvas').getContext('2d');
    const realDrawImage = ctx.drawImage.bind(ctx);
    const drawn = [];
    ctx.drawImage = (image, ...args) => {
      drawn.push(new URL(image.src).pathname);
      return realDrawImage(image, ...args);
    };
    check(g.sceneArt.background(ctx, realm, 0, 960, 540, 0, g.level.id, g.level.world.width), 'background drawn');
    // Timing entry delivery may lag the image load callback on headed Chrome.
    await pause(100);
    const requests = performance.getEntriesByType('resource').map(entry => ({
      path: new URL(entry.name).pathname, bytes: entry.transferSize, status: entry.responseStatus,
    })).filter(entry => entry.path.startsWith(folder));
    const newAssets = [...g.worldArtAssets.images.keys(), ...g.worldArtAssets.failed].filter(src => !seen.has(src));
    newAssets.forEach(src => seen.add(src));
    const measurement = {realm, route, active_ms: active, settled_ms: settled,
      decoded_in_page: g.worldArtAssets.images.size, newAssets, requests, drawn,
      transferred: requests.reduce((sum, item) => sum + item.bytes, 0)};
    proof.worldScope.entries.push(measurement);
    check($('#runtime-error').hidden, 'battle remains usable');
    await DaoBladeJourneyUI.abandonTrial();
    $('#quit-run').click();
    await idle();
    return measurement;
  }

  const ridge = await enter('fire', 'ridge');
  check(ridge.newAssets.length === 8 && ridge.newAssets.every(src => src.startsWith(folder + 'fire-') && !src.includes('hollow')),
    'fire ridge should load eight battle PNG, got ' + ridge.newAssets.length);
  check(ridge.requests.some(request => request.path === folder + 'manifest.json'), 'cold world manifest fetched');
  const hollow = await enter('fire', 'hollow');
  check(hollow.newAssets.length === 2 && hollow.newAssets.every(src => src.startsWith(folder + 'fire-hollow-')),
    'hollow adds only its own background pair');
  if (fault) {
    check(hollow.requests.some(request => request.path === failedPath && request.status === 503),
      'route PNG actually returns HTTP 503');
    check(hollow.drawn[0] === folder + 'fire-far.png', 'route fault draws the realm background');
  } else {
    check(hollow.drawn.includes(failedPath), 'healthy hollow draws its own background');
  }
  const wood = await enter('wood', 'ridge');
  check(wood.newAssets.length === 8 && wood.newAssets.every(src => src.startsWith(folder + 'wood-')), 'new realm only adds its own PNG');
  check(!wood.requests.some(request => request.path.endsWith('/manifest.json')), 'new realm reuses manifest');
  const revisited = await enter('fire', 'hollow');
  check(revisited.newAssets.length === 0 && revisited.requests.length === 0,
    'same-page revisit must not request ready or failed PNG again');
  check(revisited.drawn[0] === hollow.drawn[0], 'revisit preserves correct fallback or route picture');

  if (!fault) {
    const preview = document.createElement('iframe');
    preview.src = '/static/world-art-preview.html';
    document.body.append(preview);
    await until(() => preview.contentDocument?.querySelector('#art-status')?.textContent.includes('50/50'),
      'standalone preview loads all world art');
    check(preview.contentDocument.querySelectorAll('#map-grid canvas').length === 10,
      'standalone preview renders ten route cards');
    proof.worldScope.preview = {decoded: 50, routeCards: 10};
    preview.remove();
  }
}
