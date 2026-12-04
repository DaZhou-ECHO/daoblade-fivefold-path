// Run against the real Flask entry on an isolated database.
// node --experimental-websocket tools/probes/formal081.cjs <Chrome port> <Flask port> <fresh|legacy|guard-drill> <evidence dir> [--guard]
const fs = require('node:fs');
const path = require('node:path');
const [chromePort, flaskPort, mode, output, feature] = process.argv.slice(2);

function installProbe() {
  const $ = id => document.getElementById(id);
  const check = (ok, label) => { if (!ok) throw Error(label); };
  const until = async (predicate, label) => {
    for (let i = 0; i < 150; i += 1) {
      const value = await predicate();
      if (value) return value;
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    throw Error(label + ' at ' + location.href + ' (' + document.title + ')');
  };
  const click = async selector => {
    const item = await until(() => {
      const el = document.querySelector(selector);
      return el?.getClientRects().length && !el.disabled && el;
    }, selector);
    item.click();
  };
  const read = async () => {
    const response = await fetch('/api/journey?cultivation=1&save_id=guest');
    check(response.ok, 'guest save read');
    return response.json();
  };
  const label = () => $('cultivation-normal-sword').textContent;
  let practiceGame;
  let game;
  window.formal081 = {
    async entry(mode) {
      await until(() => window.DaoBladeCultivationUI && $('entry-title')?.textContent === '登录剑客账号',
        'guest entry initialized');
      await click('#entry-guest');
      await until(() => [...document.querySelectorAll('.save-card button')].find(
        button => button.textContent === '进入征程' && !button.disabled), 'guest slot').then(button => button.click());
      await until(() => $('entry-screen').hidden, 'guest entered village');
      await click('.village-hud [data-go=journey]');
      await until(() => $('cultivation-primary').options.length, 'cultivation ready');
      if (mode === 'legacy') {
        const current = await read();
        check(current.state.active_trial && current.compiled.normal_sword_profile === 'qingfeng_v1' &&
          current.trial_compiled.action_profile === 'gold_fire_v1' && !current.trial_compiled.normal_sword_profile,
        'old trial must differ from the current saved build');
        check(label() === '本局普攻 · 旧式三连' && $('cultivation-save').disabled, 'old frozen build label');
      } else {
        const change = (item, value) => {
          item.value = value;
          item.dispatchEvent(new Event('change', {bubbles:true}));
        };
        await until(() => !$('cultivation-primary').disabled, 'draft unlocked');
        change($('cultivation-primary'), 'metal');
        change($('cultivation-secondary'), 'fire');
        change(document.querySelector('[data-cultivation-slot="0"]'), 'metal_thrust');
        change(document.querySelector('[data-cultivation-slot="1"]'), 'fire_brand');
        await click('#cultivation-save');
        await until(() => label() === '已保存构筑普攻 · 青锋四式' && !$('cultivation-practice').disabled, 'gold build saved');
        check((await read()).compiled.skills[1]?.id === 'fire_brand', 'gold build has equipped skills');
      }
      $('cultivation-normal-sword').scrollIntoView({block:'center'});
      return label();
    },
    async practice(guard = false) {
      if (guard) {
        const create=window.DaoBladeCreateSwordPractice;
        window.DaoBladeCreateSwordPractice=(...args)=>(practiceGame=create(...args));
      }
      await click('#cultivation-practice');
      await until(() => $('cultivation-practice-dialog').open, 'open current-build practice');
      const text = $('cultivation-practice-detail').textContent;
      check(text.includes('演武普攻 · 青锋四式') &&
        $('cultivation-practice-controls').querySelector('summary')?.textContent === '青锋四式剑谱', 'practice guidance');
      return text;
    },
    async guardDrills() {
      const select=$('cultivation-practice-controls').querySelector('[aria-label="格挡演武对手"]');
      check(select?.options.length===4,'select real guard drills');
      const capture=(g,name)=>{g.draw(); window.__guard082Shots.push({name,png:g.canvas.toDataURL('image/png')});};
      window.__guard082Shots=[];
      const proof={};
      for (const [key,drill] of [['light','light'],['ordinary','light'],['heavy','heavy'],['shot','shot']]) {
        select.value=drill;select.dispatchEvent(new Event('change',{bubbles:true}));
        await practiceGame.characterArt.load();
        proof[key]=verifyGuardPractice082(practiceGame,drill,check,capture,key==='ordinary');
      }
      return proof;
    },
    async launch(mode, guard = false) {
      if ($('cultivation-practice-dialog').open) await click('#cultivation-practice-close');
      await click('#cultivation-fields [data-go=atlas]');
      if (mode === 'legacy') {
        await click('#atlas-resume');
      } else {
        await click('[data-realm=fire]');
        await click('[data-enter-route=ridge]');
      }
      game = await until(() => activeGame?.journey && !activeGame.labPending && activeGame, 'formal trial opened');
      check(game.goldAction && game.qingfeng === (mode === 'fresh'), 'runtime profile matches save');
      const saved = await read();
      check(saved.state.active_trial.id === game.labTrial.id &&
        (saved.trial_compiled.normal_sword_profile === 'qingfeng_v1') === (mode === 'fresh'),
      'formal trial froze the expected profile');
      if (guard) check(game.swordGuard === (mode==='fresh') &&
        (saved.trial_compiled.sword_guard_profile === 'sword_guard_v1') === (mode==='fresh'),
      'formal frozen guard profile');
      await until(() => game.player.onGround, 'formal trial spawn');
      return game.labTrial.id;
    },
    formalGuard() {
      window.__guard082Shots=[];
      return verifyGuardFormal082(game,check,(g,name)=>{g.draw(); window.__guard082Shots.push({name,png:g.canvas.toDataURL('image/png')});});
    },
    async attacks(mode) {
      if (mode === 'fresh') {
        window.__qingfeng079Shots = [];
        return verifyQingfengFormal079(game, 'finisher', check);
      }
      const io = qingfengInput079(game), advance = game.advanceBattleFrame;
      const events = [], unsubscribe = game.events.subscribe(event => events.push(event));
      game.advanceBattleFrame = () => {};
      try {
        for (const stage of [1, 2, 3, 1]) {
          io.until(() => game.player.slashCooldown <= 0, 'legacy link window');
          io.tap('KeyJ');
          io.until(() => game.player.combo === stage && game.player.slash > 0, 'legacy cut ' + stage);
        }
        const attacks = events.filter(event => event.type === 'slash_started');
        check(attacks.map(event => event.combo).join() === '1,2,3,1' &&
          attacks.every(event => !event.sword_form), 'legacy combo must wrap after cut three');
        game.draw();
        return attacks.map(({combo, time}) => ({combo, time}));
      } finally {
        io.release();
        unsubscribe();
        game.advanceBattleFrame = advance;
      }
    },
    async settle() {
      const proof = {};
      await clearCultivationRoute071(game, until, check, proof);
      const save = await read();
      check(!save.state.active_trial && save.state.cultivation_v2.victories === 1, 'saved victory');
      return {...proof, cultivationVictories:save.state.cultivation_v2.victories};
    },
  };
}

async function main() {
  if (!/^\d+$/.test(chromePort) || !/^\d+$/.test(flaskPort) ||
      !['fresh', 'legacy', 'guard-drill'].includes(mode) || !output) throw Error('Chrome port, Flask port, mode and output required');
  const guard=mode==='guard-drill' || feature==='--guard';
  fs.mkdirSync(output, {recursive:true});
  const tabs = await (await fetch('http://127.0.0.1:' + chromePort + '/json')).json();
  const page = tabs.find(tab => tab.type === 'page');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
  let counter = 0;
  const pending = new Map();
  ws.onmessage = event => {
    const result = JSON.parse(event.data);
    pending.get(result.id)?.(result);
  };
  const call = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++counter;
    const timer = setTimeout(() => { pending.delete(id); reject(Error(method + ' timed out')); }, 45000);
    pending.set(id, response => {
      clearTimeout(timer);
      pending.delete(id);
      if (response.error) reject(Error(response.error.message));
      else resolve(response.result);
    });
    ws.send(JSON.stringify({id, method, params}));
  });
  const evaluate = async expression => {
    const {result, exceptionDetails} = await call('Runtime.evaluate', {expression, awaitPromise:true, returnByValue:true});
    if (exceptionDetails) throw Error(exceptionDetails.exception?.description || exceptionDetails.text);
    return result.value;
  };
  const shot = async name => {
    const {data} = await call('Page.captureScreenshot', {format:'png'});
    fs.writeFileSync(path.join(output, mode + '-' + name + '.png'), Buffer.from(data, 'base64'));
  };
  try {
    await call('Page.enable');
    await call('Emulation.setDeviceMetricsOverride', {width:1366, height:900, deviceScaleFactor:1, mobile:false});
    const existing = ['cultivation071-route.js', 'qingfeng079.js', ...(guard ? ['sword-guard082.js'] : [])]
      .map(name => fs.readFileSync(path.join(__dirname, name), 'utf8')).join('\n');
    await call('Page.addScriptToEvaluateOnNewDocument', {source:existing + '\n(' + installProbe + ')()'});
    const navigation = await call('Page.navigate', {url:'http://127.0.0.1:' + flaskPort + '/'});
    if (navigation.errorText) throw Error(navigation.errorText);
    const arg = JSON.stringify(mode==='guard-drill'?'fresh':mode);
    const evidence = {browser:await evaluate('navigator.userAgent'), mode};
    const saveGuardShots = async () => {
      for (const {name,png} of await evaluate('window.__guard082Shots'))
        fs.writeFileSync(path.join(output,'guard-'+name+'.png'),Buffer.from(png.split(',')[1],'base64'));
    };
    evidence.label = await evaluate('formal081.entry(' + arg + ')');
    await shot('build');
    if (mode !== 'legacy') {
      evidence.practice = await evaluate('formal081.practice('+guard+')');
      await shot('practice');
      if (guard) {
        evidence.guardDrills=await evaluate('formal081.guardDrills()');
        await saveGuardShots();
      }
    }
    if (mode==='guard-drill') {
      fs.writeFileSync(path.join(output,mode+'.json'),JSON.stringify(evidence,null,2)+'\n');
      console.log('PASS: Chrome guard drills ordinary, perfect, heavy and projectile');
      return;
    }
    evidence.trial = await evaluate('formal081.launch(' + arg + ','+guard+')');
    evidence.attacks = await evaluate('formal081.attacks(' + arg + ')');
    if (mode === 'fresh') {
      const finisher = await evaluate('__qingfeng079Shots.find(shot => shot.name === "formal-finisher").png');
      fs.writeFileSync(path.join(output, 'fresh-finisher.png'), Buffer.from(finisher.split(',')[1], 'base64'));
      if (guard) {
        evidence.formalGuard=await evaluate('formal081.formalGuard()');
        await saveGuardShots();
      }
      evidence.settlement = await evaluate('formal081.settle()');
      await shot('settlement');
    } else {
      await shot('combo');
    }
    fs.writeFileSync(path.join(output, mode + '.json'), JSON.stringify(evidence, null, 2) + '\n');
    console.log(JSON.stringify(evidence));
  } finally {
    ws.close();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
