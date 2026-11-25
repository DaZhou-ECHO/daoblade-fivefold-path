async function DaoBladeThreatLabels066({$, check, until, idle, proof}) {
  $('.village-hud [data-go=atlas]').click();
  await idle();
  $('[data-realm=fire]').click();
  $('[data-enter-route=hollow]').click();
  await until(() => activeGame?.journey, 'fire hollow starts');
  await idle();
  const g = activeGame;
  await g.worldArtReady;
  g.setPause(true);
  for (const id of ['particles-toggle', 'shake-toggle', 'sound-toggle', 'combat-text-toggle']) {
    $('#' + id).checked = false;
    $('#' + id).dispatchEvent(new Event('change'));
  }

  const [hazard] = g.hazards;
  // Choose one real route hazard and place the paused camera so its text is visible.
  g.hazards = [hazard];
  g.cameraX = Math.max(0, hazard.x - 320);
  const zone = {x: hazard.x + 340, y: g.floorY, w: 130, warning: .6, life: 1.2};
  g.enemyZones = [zone];
  const ctx = g.ctx, fill = ctx.fillText.bind(ctx), stroke = ctx.strokeText.bind(ctx);
  const outline = ctx.strokeRect.bind(ctx), threats = g.drawThreats.bind(g);
  let topLayer = false;
  const trace = [];
  ctx.fillText = (text, ...args) => {
    if (text.startsWith(hazard.label) || text.startsWith('缠根阵')) trace.push({text, topLayer});
    return fill(text, ...args);
  };
  ctx.strokeText = (text, ...args) => {
    if (text.startsWith(hazard.label) || text.startsWith('缠根阵')) trace.push({stroke: text, topLayer});
    return stroke(text, ...args);
  };
  ctx.strokeRect = (x,y,w,h) => {
    if (x === hazard.x && w === hazard.w) trace.push({outline: true, topLayer});
    return outline(x,y,w,h);
  };
  g.drawThreats = context => {
    topLayer = true;
    try { return threats(context); } finally { topLayer = false; }
  };
  proof.threatLabels = {};
  window.__audit066Shots = [];
  try {
    for (const [phase, at, label] of [
      ['safe', hazard.safe / 2, '安全'],
      ['warning', hazard.safe + hazard.warning / 2, '预警'],
      ['active', hazard.safe + hazard.warning + hazard.active / 2, '生效'],
    ]) {
      g.elapsed = at - hazard.offset;
      zone.warning = phase === 'active' ? 0 : .6;
      const before = JSON.stringify({player: g.player, elapsed: g.elapsed, zone});
      trace.length = 0;
      g.draw();
      const ground = trace.filter(entry => entry.text?.startsWith(hazard.label));
      const roots = trace.filter(entry => entry.text?.startsWith('缠根阵'));
      proof.threatLabels[phase] = {ground, roots, outline: trace.some(entry => entry.outline && entry.topLayer),
        strokes: trace.filter(entry => entry.stroke)};
      if (phase === 'active') __audit066Shots.push({name:'threat-active',png:g.canvas.toDataURL('image/png')});
      check(JSON.stringify({player: g.player, elapsed: g.elapsed, zone}) === before, 'rendering does not advance state');
    }
    for (const [phase, label] of [['warning', '预警'], ['active', '生效'], ['safe', '安全']]) {
      const {ground, roots, outline, strokes} = proof.threatLabels[phase];
      check(ground.length === 1, phase + ' ground uses one fill label, saw ' + ground.length);
      check(ground[0].topLayer && ground[0].text.includes(label) && /\d+\.\ds$/.test(ground[0].text),
        phase + ' ground countdown stays on top');
      check(outline === (phase !== 'safe'), phase + ' outline follows real phase');
      check(roots.length === 1 && roots[0].topLayer, phase + ' root uses one top label');
      check(phase === 'active' ? roots[0].text === '缠根阵 · 生效' : roots[0].text.includes('0.6s · 跳起/移开'),
        phase + ' root keeps warning time and escape cue');
      check(strokes.some(entry => entry.topLayer && entry.stroke === ground[0].text),
        phase + ' has a contrast stroke');
    }
    zone.life = 0;
    trace.length = 0;
    g.draw();
    check(!trace.some(entry => entry.text?.startsWith('缠根阵')), 'expired root cue is absent');
    check($('#runtime-error').hidden, 'no runtime errors');
  } finally {
    ctx.fillText = fill;
    ctx.strokeText = stroke;
    ctx.strokeRect = outline;
    g.drawThreats = threats;
  }
}
