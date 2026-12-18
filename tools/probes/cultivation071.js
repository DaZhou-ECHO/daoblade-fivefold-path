async function checkCultivation071(older) {
  const touch = new URLSearchParams(location.search).get('screen') === 'cultivation-touch';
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
  function verifyTreeLayout() {
    const tree = $('cultivation-tree');
    const cards = [...tree.children];
    const bounds = tree.getBoundingClientRect();
    const columns = innerWidth <= 760 ? 1 : 2;
    const rows = cards.map(card => card.getBoundingClientRect());
    check(cards.length === 4 && getComputedStyle(tree).display === 'grid'
      && rows.every(rect => rect.width >= bounds.width / columns - 12
        && rect.height > 40 && rect.left >= bounds.left - 1 && rect.right <= bounds.right + 1
        && rect.top >= bounds.top - 1 && rect.bottom <= bounds.bottom + 1),
    'skill cards overflow or collapse at ' + innerWidth + 'px');
    for (let index = 1; index < rows.length; index += 1) {
      const rect = rows[index], previous = rows[index - 1];
      check(index % columns === 0 ? rect.top >= previous.bottom - 1 : rect.left >= previous.right - 1,
        'skill cards overlap at ' + innerWidth + 'px');
    }
    check(cards.every(card => card.scrollWidth <= card.clientWidth + 2), 'skill content overflow');
  }
  const change = (element, value) => {
    element.value = value;
    check(element.value === value, 'missing option ' + value);
    element.dispatchEvent(new Event('change', {bubbles: true}));
  };
  window.__shanheProof = {older, observed: []};
  const proof = window.__shanheProof;
  const nativeFetch = window.fetch.bind(window);
  const nativeRandom = Math.random;
  proof.posts = [];
  window.fetch = async (url, options) => {
    const response = await nativeFetch(url, options);
    if (options?.method === 'POST' && String(url).startsWith('/api/journey')) {
      const body = JSON.parse(options.body);
      const data = await response.clone().json();
      proof.posts.push([body.action || String(url), response.status, data.error || null,
        body.cultivation_v2 && [body.cultivation_v2.primary, body.cultivation_v2.secondary], data.receipt]);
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
      await until(() => {
        const status = $('home-sync')?.textContent;
        if (status?.includes('请先同步构筑')) throw new Error(status);
        return $('cultivation-migration-dialog')?.open;
      }, 'migration preview did not open');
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
    verifyTreeLayout();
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
    if (new URLSearchParams(location.search).has("basics")) {
      const checkBasics=new URLSearchParams(location.search).has("forging") ? checkForging092 : checkCultivation085;
      await checkBasics({$, check, until, click, read, choose, request, journey, proof});
      delete proof.posts;
      document.title = 'PASS_048';
      return;
    }
    if (!older && !touch) {
      const beforeDemo = await read();
      // A deterministic short replay on the real browser canvas. The movement and
      // hit values below come from the same runtime that runs formal trials.
      check(beforeDemo.compiled.action_profile==="gold_fire_v1", "gold action profile is available");
      await DaoBladeCharacterArt.renderer.load();
      const goldCanvas=document.createElement("canvas");
      const gold=DaoBladeCreateSwordPractice(beforeDemo.compiled,goldCanvas,"pounce",{qingfeng:false});
      const events=[];
      gold.events.subscribe(event=>events.push(event));
      gold.stats.crit=0;
      const p=gold.player;
      const advance=seconds=>{
        for(let t=0;t<seconds-1e-8;t+=1/120)gold.advanceBattleFrame(Math.min(1/120,seconds-t));
      };
      window.__goldActionShots=[];
      const shot=name=>{
        gold.draw();
        if(innerWidth>=900)window.__goldActionShots.push({name,png:goldCanvas.toDataURL("image/png")});
      };
      const play=code=>gold.keyDown(new KeyboardEvent("keydown",{code}));
      const release=code=>gold.keyUp(new KeyboardEvent("keyup",{code}));
      play("KeyC");advance(.1);shot("back-dash");release("KeyC");
      play("KeyL");release("KeyL");advance(.30);
      check(events.some(event=>event.action_id==="gold_qi"&&event.outcome==="back_follow"),"back dash to tap");
      check(events.filter(event=>event.type==="enemy_hit"&&event.action_id==="gold_qi").length===1,"one wave target");
      check(gold.enemies[0].goldVulnerableUntil>gold.elapsed,"visible gold marker");
      shot("vulnerability");
      play("ShiftLeft");release("ShiftLeft");advance(.09);shot("front-dash");
      play("KeyJ");release("KeyJ");advance(.14);shot("lunge");
      advance(.34);
      check(events.some(event=>event.action_id==="slash"&&event.outcome==="front_follow"),"front dash to first cut");
      check(events.some(event=>event.outcome==="vulnerability_used"),"first sword consumes mark");
      play("KeyJ");release("KeyJ");advance(.40);
      play("KeyJ");release("KeyJ");advance(.19);shot("finisher");
      check(events.some(event=>event.type==="slash_started"&&event.combo===3),"third cut reaches recovery");
      advance(.75);
      play("KeyL");advance(.47);release("KeyL");advance(.22);
      check(events.some(event=>event.action_id==="gold_qi"&&event.outcome==="ignited"),"full charge adds a fire sprite");
      shot("fire-status");
      proof.goldAction=events.filter(event=>event.type==="skill_detail"||event.type==="slash_started").map(
        ({action_id,outcome,amount,combo,time})=>({action_id,outcome,amount,combo,time}));
      gold.destroy();
      proof.qingfeng=await checkQingfeng079(beforeDemo.compiled,check,until,click);
      const first = document.querySelector('[data-cultivation-skill="metal_thrust"]');
      first.click();
      const dialog = $('cultivation-skill-dialog');
      check(dialog.open, 'slot selection opened');
      const secondSlot = dialog.querySelector('input[value="1"]');
      secondSlot.click();
      check($('cultivation-slot-change').textContent.includes('互换'), 'slot exchange preview');
      await click('cultivation-skill-confirm');
      check(document.querySelector('[data-cultivation-slot="1"]').value === 'metal_thrust'
        && document.querySelector('[data-cultivation-slot="0"]').value === 'fire_brand', 'slots exchanged in draft');
      await click('cultivation-discard');
      check(document.querySelector('[data-cultivation-slot="0"]').value === 'metal_thrust', 'discard restores saved slots');

      const demonstrations = [
        ['metal_thrust', 0, 2],
        ['fire_brand', 1, 1],
        ['retreat_slash', 2, 1],
        ['sword_ultimate', 3, 4],
      ];
      const phaseProof = {}, bodyProof = {};
      const desktop = innerWidth >= 900;
      const practiceCanvas = $('cultivation-practice-canvas');
      const paintPlayer = DaoBladeCharacterArt.renderer.drawState;
      window.__cultivation075Shots = [];
      DaoBladeCharacterArt.renderer.drawState = function(ctx, state, ...args) {
        const drawn = paintPlayer.call(this, ctx, state, ...args);
        if (drawn && ctx.canvas === practiceCanvas && state.skill_id && state.skill_phase) {
          phaseProof[state.skill_id]?.add(state.skill_phase);
          const frame=this.frameFromState(state);
          if(frame?.imageKey) bodyProof[state.skill_id]?.add(frame.imageKey);
        }
        return drawn;
      };
      await DaoBladeCharacterArt.renderer.load();
      const makePractice = window.DaoBladeCreateSwordPractice;
      window.DaoBladeCreateSwordPractice = (...args) => {
        const game = makePractice(...args);
        const skillId = args[3]?.demoSkill;
        if (desktop && skillId && !window.__cultivation075Shots.some(item => item.name === skillId)) {
          const draw = game.draw.bind(game);
          game.draw = () => {
            draw();
            if(skillId==="sword_ultimate" && game.swordArray?.ready &&
              !window.__cultivation075Shots.some(item=>item.name==="array-ready")){
              window.__cultivation075Shots.push({name:"array-ready",png:practiceCanvas.toDataURL("image/png")});
            }
            const effect = game.swordEffects?.find(item => item.skillId === skillId);
            if (effect?.elapsed >= .1) {
              window.__cultivation075Shots.push({name:skillId, png:practiceCanvas.toDataURL('image/png')});
              game.draw = draw;
            }
          };
        }
        return game;
      };
      for (const [id, slot, targets] of demonstrations) {
        phaseProof[id] = new Set();
        bodyProof[id] = new Set();
        const card = document.querySelector('[data-cultivation-demo="' + id + '"]');
        check(!card.disabled, 'missing demo ' + id);
        card.click();
        await until(() => $('cultivation-practice-dialog').open, 'open demo ' + id);
        const cast = document.querySelector('[data-practice-slot="' + slot + '"]');
        check(cast, 'demo button ' + id);
        if (slot >= 2) check($('cultivation-practice-title').textContent.includes('未习得'), 'locked demo labels ' + id);
        cast.click();
        await until(() => $('cultivation-practice-result').textContent.includes('直击 ' + targets + ' 个目标'),
          'normal hit result ' + id + ': ' + $('cultivation-practice-result').textContent);
        if (desktop) await until(() => window.__cultivation075Shots.some(item => item.name === id), 'capture release ' + id);
        if (id === 'fire_brand') {
          await until(() => $('cultivation-practice-result').textContent.includes('灼烧累计'), 'real burn tick');
          check($('cultivation-practice-result').textContent.includes('挂火 3 秒'), 'single target fire mark');
        }
        if (id === 'sword_ultimate') {
          await until(() => $('cultivation-practice-status').textContent.includes('剑势 0/100'), 'spent demo momentum');
          await click('cultivation-practice-reset');
          const turn = [...$('cultivation-practice-controls').children].find(node => node.textContent === '转身');
          turn.click();
          cast.click();
          await until(() => $('cultivation-practice-result').textContent.includes('或等自动收剑'), 'manual recall prompt');
          cast.click();
          await until(() => $('cultivation-practice-result').textContent.includes('直击 0 个目标'), 'turn and miss');
        }
        await until(() => ['windup', 'release', 'recovery'].every(phase => phaseProof[id].has(phase)),
          'character drew three cast stages ' + id);
        if (id === 'retreat_slash') {
          check($('cultivation-practice-result').textContent.includes('实际后撤 72'), 'open retreat readout');
          document.querySelector('[data-retreat-terrain]').click();
          cast.click();
          await until(() => $('cultivation-practice-result').textContent.includes('实际后撤 20（地形截停）'), 'real wall stop');
        }
        await click('cultivation-practice-close');
      }
      DaoBladeCharacterArt.renderer.drawState = paintPlayer;
      window.DaoBladeCreateSwordPractice = makePractice;
      if (desktop) check(window.__cultivation075Shots.length === 5, 'missing live effect frames');
      for(const [id, expected] of Object.entries({
        metal_thrust:["goldSkillThrust"],fire_brand:["li"],retreat_slash:["goldSkillRetreat","goldRetreatBrace"],
        sword_ultimate:["goldArrayGather","goldArrayRecall"],
      })) check(expected.every(name=>bodyProof[id].has("clip:"+name)), "actual skill atlas used: "+id);
      proof.skillBodyAtlases=Object.fromEntries(Object.entries(bodyProof).map(([id, keys])=>[id,[...keys]]));
      proof.castPhases = Object.fromEntries(Object.entries(phaseProof).map(([id, phases]) => [id, [...phases]]));
      const afterDemo = await read();
      check(afterDemo.revision === beforeDemo.revision
        && JSON.stringify(afterDemo.state) === JSON.stringify(beforeDemo.state), 'demo and discarded swap leave save unchanged');
      proof.observed.push('draft slot exchange and four live skill previews, including burn and reversed ultimate miss');

      proof.thrust = [];
      async function verifyThrust(enhancement) {
        let game, landed;
        const buildBefore = await read();
        window.DaoBladeCreateSwordPractice = (...args) => {
          game = makePractice(...args);
          landed = [];
          game.events.subscribe(event => {
            if (event.type === 'enemy_hit' && event.action_id === 'journey_metal_thrust') landed.push(event.target_id);
          });
          if (desktop && enhancement === 'long' && args[3]?.thrustGroup === 'far' && args[3].thrustFacing === -1) {
            const draw = game.draw.bind(game);
            game.draw = () => {
              draw();
              const effect = game.swordEffects.find(item => item.kind === 'thrust_trace');
              if (!effect || effect.elapsed < .13 || window.__cultivation075Shots.some(item => item.name === 'thrust-long-left')) return;
              const evidence = document.createElement('canvas');
              evidence.width = practiceCanvas.width;
              evidence.height = practiceCanvas.height + 48;
              const ctx = evidence.getContext('2d');
              ctx.drawImage(practiceCanvas, 0, 0);
              ctx.fillStyle = '#14202b';
              ctx.fillRect(0, practiceCanvas.height, evidence.width, 48);
              ctx.fillStyle = '#ffe5a6';
              ctx.font = '18px sans-serif';
              ctx.fillText('贯锋剑 · 长锋向左｜164、315 命中 · 354 超距 · 后方 86 未命中', 14, evidence.height - 17);
              window.__cultivation075Shots.push({name:'thrust-long-left', png:evidence.toDataURL('image/png')});
            };
          }
          return game;
        };
        const renderer = DaoBladeCharacterArt.renderer;
        const artStatus = renderer.status;
        try {
          document.querySelector('[data-cultivation-demo="metal_thrust"]').click();
          await until(() => $('cultivation-practice-dialog').open, 'open enhanced thrust');
          const cast = $('cultivation-practice-controls').querySelector('[data-practice-slot]');
          const far = $('cultivation-practice-controls').querySelector('[data-thrust-group=far]');
          const turn = [...$('cultivation-practice-controls').children].find(node => node.textContent === '转身');
          const cost = enhancement === 'long' ? 12 : 10;
          const range = enhancement === 'long' ? 330 : 300;
          async function strike(group, facing, indices) {
            const qi = game.player.qi;
            cast.click();
            await until(() => game.swordEffects.some(effect => effect.kind === 'thrust_trace'), 'live thrust trace');
            const effect = game.swordEffects.find(item => item.kind === 'thrust_trace');
            check(effect.face === facing && effect.range === range
              && (effect.origin[0] - effect.x) * facing > 0, 'release direction, range and hand origin');
            check(game.player.qi === qi - cost, 'exact isolated thrust expenditure');
            check(JSON.stringify(landed) === JSON.stringify(indices.map(i => game.enemies[i].id)), 'thrust target order and exclusions');
            check($('cultivation-practice-result').textContent.includes('直击 ' + indices.length + ' 个目标')
              && $('cultivation-practice-result').textContent.includes('消耗 ' + cost), 'player-facing thrust result');
            const tipHit = group === 'near' || enhancement === 'long' && group === 'far';
            check(Boolean(effect.tipImpact) === tipHit
              && $('cultivation-practice-result').textContent.includes('剑尖 +4') === tipHit, 'tip mirrors and matches damage flag');
            await until(() => !game.swordEffects.includes(effect) && !game.player.qiCast, 'trace and recovery expire');
            proof.thrust.push({enhancement, group, facing, cost, range, targets:indices,
              sprite:renderer.status === 'ready'});
          }
          await strike('near', 1, [0,1]);
          far.click();
          check(far.getAttribute('aria-pressed') === 'true', 'far group selected');
          const farTargets = enhancement === 'long' ? [0,1] : [0];
          await strike('far', 1, farTargets);
          turn.click();
          far.click();
          if (enhancement === 'light') renderer.status = 'failed';
          await strike('far', -1, farTargets);
          if (desktop && enhancement === 'long') {
            check(window.__cultivation075Shots.some(item => item.name === 'thrust-long-left'), 'annotated left thrust captured');
          }
          far.click();
          game.player.x -= 370;
          await strike('miss', -1, []);
          await click('cultivation-practice-close');
          const buildAfter = await read();
          check(buildBefore.revision === buildAfter.revision &&
            JSON.stringify(buildBefore.state) === JSON.stringify(buildAfter.state), 'thrust groups leave saved build alone');
        } finally {
          renderer.status = artStatus;
          window.DaoBladeCreateSwordPractice = makePractice;
        }
      }

      // Make the browser's production enemy and combat rolls reproducible in the isolated check.
      let seed = 20261202;
      proof.seed = seed;
      Math.random = () => {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        return seed / 4294967296;
      };
      proof.routes = [];
      const skillButton = id => document.querySelector('[data-cultivation-skill="' + id + '"]');
      async function verifyMilestone(victories) {
        const data = await read();
        const {compiled, state} = data;
        const matchesRoutes=["ridge","hollow"].every(map=>
          state.progress.route_clears["fire:"+map]===proof.routes.filter(route=>route.map===map).length);
        check(state.cultivation_v2.victories === Math.min(3, victories)
          && matchesRoutes && !state.active_trial, 'persisted route and cultivation victories ' + victories);
        const retreatAvailable = victories >= 1, ultimateAvailable = victories >= 3;
        check(compiled.skill_unlocks.retreat_slash === retreatAvailable
          && compiled.skill_unlocks.sword_ultimate === ultimateAvailable, 'compiled milestone ' + victories);
        await until(() => skillButton('retreat_slash')?.disabled === !retreatAvailable
          && skillButton('sword_ultimate')?.disabled === !ultimateAvailable
          && $('cultivation-enhancements').hidden === (victories < 2), 'rendered milestone ' + victories);
        return data;
      }
      const openBoard = async () => {
        journey.click();
        await until(() => $('cultivation-editor').getClientRects().length && !$('cultivation-primary').disabled,
          'sword board was not ready');
      };

      await verifyMilestone(0);
      const mixedRoutes=new URLSearchParams(location.search).get("routes")==="mixed";
      for (let run = 1; run <= 4; run += 1) {
        const map=mixedRoutes && run===2 ? "hollow" : "ridge";
        document.querySelector('.village-hud [data-go=atlas]').click();
        const region = await until(() => document.querySelector('[data-realm=fire]'), 'fire region');
        region.click();
        const route = await until(() => {
          const item = document.querySelector('[data-enter-route='+map+']');
          return item && !item.disabled && item;
        }, 'fire route entry '+map);
        route.click();
        const game = await until(() => activeGame?.journey && !activeGame.labPending && activeGame, 'formal game not launched');
        const expected = ['metal_thrust', 'fire_brand', run >= 2 ? 'retreat_slash' : null,
          run >= 4 ? 'sword_ultimate' : null];
        check(game.level.layout_revision === 'd07' && expected.every((id, i) => (game.lab.skills[i]?.id ?? null) === id),
          'frozen D07 build ' + run);
        check(game.labTrial.map_id===map,"frozen route "+map);
        const progress = { run, map, trial: game.labTrial.id, expected };
        check(game.qingfeng && game.lab.normal_sword_profile==="qingfeng_v1","formal qingfeng profile frozen");
        if(run<=3 && map==="ridge")progress.qingfeng=await verifyQingfengFormal079(game,["guard","dodge","finisher"][run-1],check);
        proof.routes.push(progress);
        await clearCultivationRoute071(game, until, check, progress);
        const settlement = proof.posts.filter(([action, status, , , receipt]) => action === 'settle'
          && status === 200 && receipt?.trial_id === progress.trial);
        check(settlement.length === 1 && settlement[0][4].outcome === 'victory'
          && settlement[0][4].cultivation_victories === Math.min(run, 3), 'actual settlement ' + run);
        progress.receipt = settlement[0][4].cultivation_victories;
        if (run === 4) check(progress.ultimateSpent && progress.hits.journey_sword_ultimate > 0,
          'ultimate did not land and consume earned momentum in the real route');
        await click('return-sanctuary');
        await openBoard();
        const {compiled} = await verifyMilestone(run);
        if (run === 1) {
          check(compiled.skills[1].burn_duration === 3, 'burn upgraded too early');
          await choose(2, 'retreat_slash');
        }
        if (run === 2) {
          check(compiled.skills[1].burn_duration === 4, 'second win did not upgrade burn');
          const panel = $('cultivation-enhancements');
          const current = $('cultivation-enhancement-current');
          const long = panel.querySelector('[data-cultivation-enhancement=long]');
          const light = panel.querySelector('[data-cultivation-enhancement=light]');
          const before = await read();
          check(current.textContent.includes('当前已保存 · 未强化 · 射程 300 · 消耗 12 剑意 · Q 槽'),
            'saved baseline in enhancement panel');
          check(long.textContent.includes('射程 330 · 消耗 12 剑意 · Q 槽') &&
            light.textContent.includes('射程 300 · 消耗 10 剑意 · Q 槽'), 'candidate values and affected slot');
          long.click();
          check(current.textContent.startsWith('当前草稿 · 长锋') &&
            long.getAttribute('aria-pressed') === 'true', 'immediate long draft');
          const draft = await read();
          check(draft.revision === before.revision && draft.state.cultivation_v2.enhancement === null,
            'selection leaves persisted build alone');
          await click('cultivation-save');
          await until(() => current.textContent.startsWith('当前已保存 · 长锋'), 'saved long state');
          const savedLong = await read();
          check(savedLong.compiled.skills[0].range === 330 && savedLong.compiled.skills[0].cost === 12,
            'saved long compiled values');
          await verifyThrust('long');
          light.click();
          check(current.textContent.startsWith('当前草稿 · 轻锋') && current.textContent.includes('已保存 · 长锋'),
            'compare light draft with saved long');
          await verifyThrust('light');
          await click('cultivation-discard');
          check(current.textContent.startsWith('当前已保存 · 长锋') &&
            light.getAttribute('aria-pressed') === 'false' && (await read()).revision === savedLong.revision,
            'discard restores saved enhancement without writing');
          const slot = panel.closest('.cultivation-block');
          const fits = node => node.scrollWidth <= node.clientWidth + 2;
          check([panel, current, long, light, slot].every(fits), 'enhancement content overflow at ' + innerWidth);
          await choose(1, 'metal_thrust');
          check(long.textContent.includes('E 槽') && current.textContent.includes('草稿 · 长锋') &&
            current.textContent.endsWith('Q 槽'), 'show moved draft slot alongside saved slot');
          await click('cultivation-discard');
          light.click();
          proof.observed.push('enhancement: compare range/cost and Q slot; select without write; save long; discard and restore; fit ' + innerWidth + 'px');
        }
        if (run === 3) await choose(3, 'sword_ultimate');
        if (run < 4) {
          await click('cultivation-save');
          await until(async () => {
            const {compiled} = await read();
            return run === 1 ? compiled.skills[2]?.id === 'retreat_slash' :
              run === 2 ? compiled.skills[0].cost === 10 && compiled.skills[0].range === 300 :
                compiled.skills[3]?.id === 'sword_ultimate';
          }, 'milestone loadout persisted ' + run);
          if (run === 2) await until(() => $('cultivation-enhancement-current').textContent.startsWith('当前已保存 · 轻锋'),
            'saved light state');
        }
      }
      check(proof.routes.some(result => result.retreat.farthest >= 30), 'meaningful retreat never observed');
      proof.observed.push('four actual D07 route victories with one server settlement per trial');
      proof.observed.push('retreat, enhancement and ultimate unlocked in sequence; ultimate spent earned momentum in combat');
      const initial = (await read()).compiled;
      const skills = JSON.stringify(initial.skills);
      const socket = async (id, verb) => {
        const bead = document.querySelector('[data-cultivation-bead="' + id + '"]');
        check(bead && !bead.disabled && bead.textContent === verb, verb + ' ' + id);
        bead.click();
      };
      const flameText = () => Array.from($('cultivation-sets').children)
        .find(item => item.textContent.includes('焰纹'))?.textContent || '';
      const saveAndRead = async predicate => {
        await click('cultivation-save');
        const saved = await until(async () => {
          const data = await read();
          return predicate(data.compiled) && data.compiled;
        }, 'cultivation change not persisted');
        await until(() => !$('cultivation-primary').disabled, 'cultivation save acknowledgement');
        check(JSON.stringify(saved.skills) === skills, 'equipment or palace changed the skill tree');
        return saved;
      };
      $('cultivation-inventory').closest('details').open = true;
      await socket('li.trace', '镶嵌');
      await until(() => /焰纹 2\/3.*未生效/.test(flameText()), 'two-piece preview should stay inactive');
      await socket('li.mind', '镶嵌');
      await until(() => /焰纹 3\/3.*已生效/.test(flameText()), 'three-piece preview should activate');
      const three = await saveAndRead(build => build.set_progress.find(set => set.id === 'flame').active);
      const mindBonus = three.bead_catalog['li.mind'].stats.max_qi;
      await socket('li.mind', '取下');
      await until(() => /焰纹 2\/3.*未生效/.test(flameText()), 'remove one bead should deactivate set');
      const two = await saveAndRead(build => !build.set_progress.find(set => set.id === 'flame').active);
      check(three.bead_stats.max_qi - two.bead_stats.max_qi === 8 + mindBonus, 'wrong three-piece bonus');
      $('cultivation-palace-section').open = true;
      const heaven = document.querySelector('[data-cultivation-palace=qian]');
      check(heaven && !heaven.disabled, 'heaven palace unavailable');
      heaven.click();
      const palace = await saveAndRead(build => build.palace === 'qian');
      check(palace.palace_stats.slash_damage === 2 && !('defense' in palace.palace_stats)
        && JSON.stringify(palace.bead_stats) === JSON.stringify(two.bead_stats), 'palace did not replace only its passive');
      const goldSlots = palace.skills.map(skill => skill.id);
      change($('cultivation-secondary'), 'wood');
      await click('cultivation-save');
      await until(async () => {
        const {compiled} = await read();
        return compiled.element_pair.join('/') === 'metal/wood' && compiled.skills.every(skill => skill === null);
      }, 'pending pair stayed active or failed to save');
      await until(() => !$('cultivation-secondary').disabled, 'pending pair acknowledgement');
      change($('cultivation-secondary'), 'fire');
      await saveAndRead(build => build.element_pair.join('/') === 'metal/fire');
      proof.saved = { goldSlots, palace: palace.palace, flameCount: 2, extraSetQi: 8 };
      proof.observed.push('real drops activated and then removed the three-piece bonus; one palace passive; gold preset restored');
      verifyTreeLayout();
      $('cultivation-tree-label').scrollIntoView({block: 'start'});
      proof.observed.push('four non-overlapping skill cards in both locked and active trees at ' + innerWidth + 'px');
      check($('runtime-error').hidden, 'runtime error during progression');
      delete proof.posts;
      document.title = 'PASS_048';
      return;
    }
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
    check(game.lab.gold_fire_skill_profile==="gold_fire_skills_v1", 'new trial freezes the V1 skill profile');
    check($('panel-game')?.classList.contains('active') || !$('game-canvas').hidden, 'battle view unavailable');
    proof.observed.push('formal battle launched with frozen four-slot loadout');
    const [target] = game.enemies;
    if (touch) {
      game.updateFireEnemy = () => {}; // Keep the test target stationary and non-attacking.
      target.x = game.player.x + 68;
      target.hp = target.maxHp = 1000;
      const events = {hits: [], touches: []};
      window.__cultivationTouch071 = {game, target, events};
      const unsubscribe = game.events.subscribe(event => {
        if (event.type === 'enemy_hit') events.hits.push({action:event.action_id, target:event.target_id});
      });
      function recordTouch(event) {
        if (event.isTrusted && event.pointerType === 'touch') {
          events.touches.push({type:event.type, action:event.target.closest('[data-touch]')?.dataset.touch ?? null,
            id:event.pointerId});
        }
      }
      const types = ['pointerdown', 'pointerup', 'pointercancel'];
      types.forEach(type => window.addEventListener(type, recordTouch));
      try {
        document.title = 'READY_TOUCH_071';
        proof.touch = await until(() => window.__cultivationTouch071Result, 'CDP touch sequence');
        check(!proof.touch.error, proof.touch.error);
        check($('runtime-error').hidden, 'runtime error during touch sequence');
      } finally {
        types.forEach(type => window.removeEventListener(type, recordTouch));
        unsubscribe();
      }
      delete proof.posts;
      document.title = 'PASS_048';
      return;
    }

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
  } finally {
    Math.random = nativeRandom;
  }
}
