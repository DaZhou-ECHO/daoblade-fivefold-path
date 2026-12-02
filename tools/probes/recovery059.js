// 开发验收专用：真实测试库、地图碰撞与存档接口；不在正式页面加载。
async function DaoBladeRecovery059(h, resumed) {
  const {$,check,until,pause,idle,clickText,proof}=h, key='daoblade-recovery059';
  const get=async()=>await (await DaoBladeSaves.fetch('/api/journey')).json();
  let saved=resumed?JSON.parse(sessionStorage.getItem(key)):null;
  if(saved){Object.assign(proof,saved.proof);await until(()=>$('#save-selection .save-card'),'reload slots');clickText($('#save-selection .save-card'),'进入征程');await until(()=>$('#entry-screen').hidden,'reload entered');await idle();}
  if(saved?.stage==='victory') {
    const loaded=await get();check(loaded.state.active_trial===null,'reload has no active trial');check(loaded.state.progress.clears.fire===saved.clears,'reload keeps one clear');check(loaded.state.spirit===saved.spirit,'reload no repeated reward');
    await DaoBladeEntry.logout();await until(()=>!$('#entry-auth-form').hidden,'logged out');
    const stale=$('#save-selection .save-card');
    $('#entry-username').value='browser048';$('#entry-password').value='test-password048';$('#entry-auth-form').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));
    await until(()=>!$('#save-selection').hidden&&$('#entry-auth-form').hidden&&$('#save-selection .save-card')&&$('#save-selection .save-card')!==stale,'relogin fresh slots');clickText($('#save-selection .save-card'),'进入征程');await until(()=>$('#entry-screen').hidden,'relogin entered');await idle();
    const again=await get();check(again.state.progress.clears.fire===saved.clears&&again.state.spirit===saved.spirit,'relogin reward exactly once');
    proof.recovery.reloadedVictory=true;proof.recovery.loggedInAgain=true;sessionStorage.removeItem(key);return false;
  }
  if(!saved){$('.village-hud [data-go=atlas]').click();await idle();$('[data-realm=fire]').click();$('[data-enter-route=ridge]').click();await until(()=>activeGame?.journey,'recovery start');await idle();}
  else {await DaoBladeJourneyUI.resumeTrial();await until(()=>activeGame?.journey,'reload resumes checkpoint');await idle();}
  let g, advance, steps;
  function drive(game) {
    g = game;
    advance = game.advanceBattleFrame.bind(game);
    // The normal render loop still draws and advances defeat. The probe alone steps combat.
    game.advanceBattleFrame = () => {};
    steps = 0;
  }
  drive(activeGame);
  async function tick() {
    if(g.labPending)await until(()=>!g.labPending,'save completes');
    check(!g.labError,'save not blocked');
    advance(1 / 60);
    if (++steps % 120 === 0) await pause(1);
  }
  function platform(id) {
    const surface = g.platforms.find(item => item.id === id);
    check(surface, 'missing route platform ' + id);
    return surface;
  }
  const middle = surface => surface.x + surface.w / 2;
  function checkpointAnchor() {
    const anchor = g.level.anchors[g.checkpoint.anchor_id];
    check(anchor, 'missing checkpoint anchor ' + g.checkpoint.anchor_id);
    return anchor;
  }
  async function reachAltar(index) {
    const altar = g.level.altars[index];
    const anchor = g.level.anchors[altar.anchor_id];
    const step = platform('altar-step-' + (index + 1));
    const ledge = g.platforms.find(surface =>
      surface !== step && surface.x <= anchor.x && anchor.x < surface.x + surface.w
        && surface.y === anchor.y);
    check(ledge, 'missing altar ledge ' + altar.id);
    await move(middle(step), platform('floor').y);
    await jump(middle(step), step.y);
    await jump(anchor.x, ledge.y);
  }
  const rest=async()=>{g.clearInput();for(let i=0;i<60&&(g.player.slash>0||g.player.qiCast>0||g.player.dash>0);i++)await tick();};
  async function move(x,foot){for(let i=0;i<1800;i++){
    const p=g.player,dx=x-p.x;g.keys.delete('left');g.keys.delete('right');if(Math.abs(dx)>6)g.keys.add(dx>0?'right':'left');
    if(p.onGround&&Math.abs(dx)<9&&Math.abs(p.y+p.h-foot)<3){g.keys.delete('left');g.keys.delete('right');return;}
    if(p.onGround&&g.platforms.some(s=>s.collision==='solid'&&s.x>=p.x&&s.x-p.x<70&&p.y+p.h>s.y+4)){g.keys.add('jump');g.performAction('jump');}
    await tick();check(!g.finished,'route not finished early');
  }throw Error('route goal unreachable '+x+','+foot+' actual '+g.player.x+','+(g.player.y+g.player.h));}
  async function jump(x,foot){g.keys.add('jump');g.performAction('jump');await move(x,foot);g.keys.delete('jump');}
  async function fight(ids,exit=false){
    for(let frame=0;frame<18000&&!g.finished;frame++){
      const p=g.player,target=g.enemies.filter(e=>!e.dead&&ids.includes(e.id)).sort((a,b)=>Math.abs(a.x-p.x)-Math.abs(b.x-p.x))[0];
      g.keys.delete('left');g.keys.delete('right');
      if(!target){if(!exit)return;g.keys.add('right');if(g.canExit()&&Math.abs(p.x-g.level.exit.x)<85)g.interactWorld();}
      else {const dx=target.x-p.x;if(Math.abs(dx)>72)g.keys.add(dx>0?'right':'left');else if(!p.slash&&!p.qiCast&&!p.dash)p.face=dx<0?-1:1;
        if(Math.abs(dx)<155){if(['windup','strike'].includes(target.attackState)&&p.slash<=0){if(!g.keys.has('block')){g.keys.add('block');g.performAction('block');}}
          else {g.keys.delete('block');p.blocking=false;if(p.skillCooldowns[0]<=0&&p.qi>=g.lab.skills[0].cost)g.performAction('dao');else if(p.slashCooldown<=0)g.performAction('slash');}}
      }
      if(p.onGround&&g.platforms.some(s=>s.collision==='solid'&&s.x>=p.x&&s.x-p.x<100)){g.keys.add('jump');g.performAction('jump');}
      await tick();
    }
    check(exit&&g.lastOutcome==='victory','fight completes');
  }
  function reload(stage,extra={}){g.clearInput();sessionStorage.setItem(key,JSON.stringify({stage,proof,...extra}));location.reload();return true;}
  if(!saved){
    proof.recovery={qualification:'Scripted engine inputs with protective invulnerability for route/save checks; not human playthrough or balance acceptance.'};
    g.player.invuln=99999;await fight(g.checkpoint.cleared_ids);await rest();
    await reachAltar(0);
    await until(()=>!g.labPending&&g.altars[0].taken,'first altar saved');
    const shortcut = g.level.shortcuts.find(item => item.id === 'return-path');
    check(shortcut, 'missing return shortcut');
    await move(shortcut.x, g.player.y + g.player.h);
    await rest();g.interactWorld();
    await until(()=>!g.labPending&&g.openedShortcuts.has(shortcut.id),'shortcut saved');
    const anchor = checkpointAnchor();
    await move(anchor.x, anchor.y);
    await until(()=>!g.labPending&&g.labTrial.checkpoint===g.checkpoint.id,'checkpoint saved');
    const state=await get();proof.recovery.firstAltar=true;proof.recovery.shortcut=true;proof.recovery.checkpoint=true;
    return reload('checkpoint',{trial:g.labTrial.id,build:JSON.stringify(g.labTrial.build),spirit:state.state.spirit,clears:state.state.progress.clears.fire});
  }
  check(g.labTrial.id===saved.trial,'same frozen trial after reload');check(JSON.stringify(g.labTrial.build)===saved.build,'same frozen build');
  check(Math.abs(g.player.x-checkpointAnchor().x)<1&&g.altars[0].taken&&g.openedShortcuts.has('return-path'),'checkpoint/altar/shortcut restored');
  check(g.checkpoint.cleared_ids.every(id=>g.enemies.find(e=>e.id===id).dead),'front enemies stay cleared');proof.recovery.reloadedCheckpoint=true;
  g.player.invuln=99999;await reachAltar(1);
  await until(()=>!g.labPending&&g.altars.every(a=>a.taken),'second altar saved');await rest();
  g.player.hp=1;g.player.invuln=0;g.damagePlayer(100000,g.player.x+100);
  await until(()=>$('#result-dialog').open,'defeat settled');check(!$('#continue-checkpoint').hidden,'continue offered');
  const failed=await get();check(failed.state.spirit===saved.spirit,'failure no reward');$('#continue-checkpoint').click();await until(()=>activeGame!==g&&activeGame?.journey&&!activeGame.labPending,'checkpoint continue');drive(activeGame);await idle();
  check(g.labTrial.id===saved.trial&&g.altars.every(a=>a.taken)&&g.openedShortcuts.has('return-path'),'continue preserves both claims and shortcut');
  proof.recovery.secondAltar=true;proof.recovery.continuedAfterDefeat=true;
  // 续关后的常规输入战斗不提供保护，独立于上面的几何/持久化保护夹具。
  await fight(g.level.required_ids,true);await until(()=>$('#result-dialog').open,'victory receipt');check(!g.labError,'victory saved');
  check(g.enemies.some(e=>e.optional&&!e.dead),'optional enemy not required');check($('#result-message').textContent.includes('支路8'),'two branch rewards');
  const victory=await get();check(victory.state.active_trial===null&&victory.state.progress.clears.fire===saved.clears+1,'one clear saved');
  await DaoBladeJourneyUI.trialAction('settle',{trial_id:saved.trial,win:true,defeated_ids:g.defeatedIds(),exit_id:g.level.exit.id});
  const repeated=await get();check(repeated.state.spirit===victory.state.spirit&&repeated.state.progress.clears.fire===victory.state.progress.clears.fire,'duplicate settlement no reward');
  proof.recovery.victory=true;proof.recovery.branchSpirit=8;proof.recovery.optionalEnemyAlive=true;proof.recovery.settlementIdempotent=true;
  $('#return-sanctuary').click();await idle();return reload('victory',{spirit:victory.state.spirit,clears:victory.state.progress.clears.fire});
}
