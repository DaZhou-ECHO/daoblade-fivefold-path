async function checkCultivation071(older) {
  const $ = id => document.getElementById(id);
  const check = (ok, label) => { if (!ok) throw new Error(label); };
  const until = async (predicate, label) => {
    for (let i = 0; i < 120; i += 1) {
      const result = await predicate();
      if (result) return result;
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    throw new Error(label);
  };
  const click = async (id, label = id) => {
    const el = await until(() => $(id) && !$(id).hidden && !$(id).disabled && $(id), label);
    el.click();
  };
  const read = async () => {
    const result = await fetch('/api/journey?cultivation=1&save_id=guest');
    const data = await result.json();
    check(result.ok, data.error);
    return data;
  };
  const change = (element, value) => {
    element.value = value;
    check(element.value === value, 'missing option ' + value);
    element.dispatchEvent(new Event('change', {bubbles: true}));
  };
  window.__shanheProof = {older, observed: []};
  const proof = window.__shanheProof;
  const nativeFetch = window.fetch.bind(window);
  proof.posts = [];
  window.fetch = async (url, options) => {
    const response = await nativeFetch(url, options);
    if (options?.method === 'POST' && String(url).startsWith('/api/journey')) {
      const body = JSON.parse(options.body);
      const data = await response.clone().json();
      proof.posts.push([body.action || String(url), response.status, data.error || null,
        body.cultivation_v2 && [body.cultivation_v2.primary, body.cultivation_v2.secondary]]);
    }
    return response;
  };
  try {
    await click('entry-guest');
    const enter = await until(() => [...document.querySelectorAll('.save-card button')].find(
      button => button.textContent === '进入征程'), 'guest slot absent');
    enter.click();
    const journey = await until(() => document.querySelector('.village-hud [data-go=journey]'), 'journey entry');
    await until(() => !document.body.classList.contains('entry-open') || !enter.offsetParent, 'slot open');
    if (older) {
      await until(() => $('home-unify')?.getClientRects().length > 0, 'village migration prompt');
      await click('home-unify');
      await until(() => $('cultivation-migration-dialog')?.open, 'migration preview did not open');
      await click('cultivation-migration-confirm');
    }
    const state = await until(async () => {
      const data = await read();
      return data.state.cultivation_v2 && data.state;
    }, 'new cultivation state absent');
    check(!state.active_trial, 'old trial not ended');
    if (older) {
      check(state.beads.some(bead => bead.id === 'li.core' && bead.level === 2 && bead.xp === 9)
        && state.progress.spirit === 32, 'migration changed old assets');
    }
    proof.observed.push(older ? 'legacy migrated, trial closed, assets retained' : 'fresh v2');
    await until(() => $('migration-panel')?.hidden !== false, 'migration prompt still open');
    if (!older) journey.click();
    const primary = await until(() => {
      const picker = $('cultivation-primary');
      return picker && !picker.disabled && picker.getClientRects().length && picker.options.length && picker;
    }, 'primary picker absent or busy');
    change(primary, 'fire');
    change($('cultivation-secondary'), 'metal');
    await click('cultivation-save');
    await until(async () => (await read()).state.cultivation_v2.primary === 'fire', 'pending pair not saved');
    const locked = await read();
    check(locked.compiled.skills.every(skill => skill === null), 'pending pair compiled active skills');
    check($('panel-journey').textContent.includes('待完成'), 'missing pending label');
    proof.observed.push('fire/metal saved with locked tree');
    await until(() => !$('cultivation-primary').disabled, 'pending pair acknowledgement');
    change($('cultivation-primary'), 'metal');
    change($('cultivation-secondary'), 'fire');
    await click('cultivation-save');
    await until(async () => {
      const {state} = await read();
      return state.cultivation_v2.primary === 'metal' && state.cultivation_v2.secondary === 'fire';
    }, 'metal/fire pair not saved');
    proof.observed.push('metal/fire saved via UI');
    const request = async (action, more = {}) => {
      const {revision} = await read();
      const result = await fetch('/api/journey', {method: 'POST',
        headers: {'Content-Type': 'application/json'}, body: JSON.stringify({
          action, revision, save_id: 'guest', owner_id: null, ...more
        })});
      const data = await result.json();
      check(result.ok, data.error);
      return data;
    };
    const choose = async (slot, id) => {
      const button = await until(() => {
        const item = document.querySelector('[data-cultivation-skill="' + id + '"]');
        return item && !item.disabled && item;
      }, 'missing or locked skill ' + id);
      button.click();
      const option = document.querySelector('#cultivation-choose-slots input[value="' + slot + '"]');
      check(option, 'missing slot ' + slot);
      option.checked = true;
      await click('cultivation-skill-confirm');
    };
    await choose(0, 'metal_thrust');
    await choose(1, 'fire_brand');
    await click('cultivation-save');
    await until(async () => (await read()).compiled.skills[0]?.id === 'metal_thrust', 'slot not equipped');
    // Complete deterministic settlement fixtures. The regular level route is not cleared by this probe.
    const maps = await (await fetch('/static/data/journey-maps-v2.json')).json();
    for (let victories = 1; victories <= 3; victories += 1) {
      const {state} = await request('start', {realm_id: 'fire', map_id: 'ridge'});
      const level = maps['fire:ridge'];
      await request('settle', {trial_id: state.active_trial.id, win: true,
        defeated_ids: level.required_ids, exit_id: level.exit.id});
      check((await read()).state.cultivation_v2.victories === victories, 'skill victory milestone ' + victories);
    }
    proof.observed.push('three isolated formal settlement fixtures');
    await DaoBladeJourneyUI.load();
    await choose(2, 'retreat_slash');
    await choose(3, 'sword_ultimate');
    await click('cultivation-save');
    await until(async () => (await read()).compiled.skills[3]?.id === 'sword_ultimate', 'ultimate not equipped');
    await DaoBladeJourneyUI.startMap('fire', 'ridge');
    const game = await until(() => activeGame?.journey && activeGame, 'formal game not launched');
    check(game.level.layout_revision === 'd07' && game.platforms.some(p => p.id === 'altar-step-2'), 'new map revision in 071');
    check(game.lab.skills.map(skill => skill?.id).join(',') === 'metal_thrust,fire_brand,retreat_slash,sword_ultimate',
      'frozen slot identities');
    check($('panel-game')?.classList.contains('active') || !$('game-canvas').hidden, 'battle view unavailable');
    proof.observed.push('formal battle launched with frozen four-slot loadout');
    const [target] = game.enemies;
    for (const enemy of game.enemies) enemy.attackCd = 100;
    target.hp = 500;
    const events = [];
    const unsubscribe = game.events.subscribe(event => events.push(event));
    function centerActors() {
      game.player.x = 200;
      target.x = 260;
      target.y = game.player.y;
      game.player.face = 1;
    }
    function press(code) {
      for (const type of ['keydown', 'keyup']) {
        window.dispatchEvent(new KeyboardEvent(type, {code, bubbles: true, cancelable: true}));
      }
    }
    async function cast(code, id) {
      centerActors();
      press(code);
      await until(() => events.some(event => event.type === 'enemy_hit' && event.action_id === 'journey_' + id),
        'keyboard attack did not land: ' + code + '/' + id);
      await until(() => !game.swordCast && game.player.qiCast <= 0, 'cast recovery ' + code);
    }
    check(game.player.swordMomentum === 0, 'new battle should start with empty sword momentum');
    await cast('KeyQ', 'metal_thrust');
    await cast('KeyE', 'fire_brand');
    await cast('KeyR', 'retreat_slash');
    check(game.player.x < 180 && game.player.swordMomentum === 30, 'retreat or momentum after three casts');
    for (let next = 40; next <= 100; next += 10) {
      await until(() => game.player.slash <= 0 && game.player.slashCooldown <= 0, 'slash recovery');
      centerActors();
      press('KeyJ');
      await until(() => game.player.swordMomentum === next, 'sword momentum ' + next);
    }
    await until(() => game.player.slash <= 0 && game.player.slashCooldown <= 0, 'ultimate entry after normal slash');
    await cast('KeyT', 'sword_ultimate');
    check(game.player.swordMomentum === 0, 'ultimate did not spend momentum');
    unsubscribe();
    proof.observed.push('Q/E/R/J/T dispatched on formal Canvas battle; retreat, earned charge and spending confirmed');
    delete proof.posts;
    document.title = 'PASS_048';
  } catch (error) {
    proof.error = error.message;
    proof.panel = document.querySelector('.panel.active')?.id;
    proof.details = [$('cultivation-error'), $('cultivation-migration-error'), $('journey-error')]
      .map(item => item?.textContent).filter(Boolean);
    document.title = 'FAIL_048';
  }
}
