"""048 isolated real-Chrome integration check. No production saves are used."""
import os
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import threading
import time
from urllib.parse import parse_qs, urlsplit

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
work = ROOT / "work"
work.mkdir(exist_ok=True)
profile = Path(tempfile.mkdtemp(prefix="shanhe048-", dir=work))
os.environ["DAOBLADE_DATABASE"] = str(profile / "test.sqlite3")
from flask import render_template
from werkzeug.serving import make_server, WSGIRequestHandler
from app import create_app
from shared_rules import get_ruleset
from journey import D07_LAYOUTS, MAPS_V2

HEADED = os.environ.get('DAOBLADE_CHROME_HEADED') == '1'
TRACE_PERFORMANCE = os.environ.get('DAOBLADE_COMPOSITOR_TRACE') == '1'
BASELINE_COMMIT = os.environ.get('DAOBLADE_PERF_COMMIT', '7c6f4e8')
if not 7 <= len(BASELINE_COMMIT) <= 40 or any(c not in '0123456789abcdef' for c in BASELINE_COMMIT):
    raise SystemExit('Baseline commit must be a hexadecimal Git object ID.')

app = create_app({"TESTING": True, "DATABASE": os.environ["DAOBLADE_DATABASE"], "SECRET_KEY": os.urandom(32)})
SCRIPT = r"""
window.addEventListener('load',async()=>{
 const pause=ms=>new Promise(r=>setTimeout(r,ms)),check=(ok,label)=>{if(!ok)throw Error(label)},$=s=>document.querySelector(s);
 const until=async(fn,label)=>{for(let i=0;i<180&&!fn();i++)await pause(40);check(fn(),label)};
 const idle=()=>until(()=>DaoBladeJourneyUI.entrySummary()&&!DaoBladeJourneyUI.entrySummary().busy,'journey idle');
 const clickText=(node,text)=>{const b=[...node.querySelectorAll('button')].find(b=>b.textContent===text);check(b,'button '+text);b.click();};
 let phase='login';
 const proof={routes:[],combat:[]};window.__shanheProof=proof;
 window.addEventListener('error',event=>{(proof.errors??=[]).push({message:event.message,stack:event.error?.stack,player:window.DaoBladeSwordUI?.game?{combo:DaoBladeSwordUI.game.player.combo,slash:DaoBladeSwordUI.game.player.slash,cast:DaoBladeSwordUI.game.player.qiCast}:null});});
 try{
  const assetParams=new URLSearchParams(location.search);
  const assetsScreen=assetParams.get('screen');
  const assetsHelper={$,check,until,pause,idle,clickText,proof};
  if(assetsScreen==='weak-network'&&assetParams.get('restored')==='1'){
   phase='065 network reconnect';
   await DaoBladeWeakNetwork065(assetsHelper,assetParams);
   document.title='PASS_048';
   return;
  }
  if(assetsScreen==='asset-recovery'&&assetParams.get('restored')==='1'){
   phase='063 art recovery';
   await DaoBladeAssets063(assetsHelper,'restore');
   document.title='PASS_048';
   return;
  }
  if(new URLSearchParams(location.search).get('screen')==='recovery'&&sessionStorage.getItem('daoblade-recovery059')){
   window.confirm=()=>true;window.prompt=()=> '山河初行';
   const reloading=await DaoBladeRecovery059({$,check,until,pause,idle,clickText,proof},true);
   if(!reloading){check($('#runtime-error').hidden,'recovery no runtime errors');document.title='PASS_048';}return;
  }
  window.confirm=()=>true;window.prompt=()=> '山河初行';
  await until(()=>!$('#entry-auth-form').hidden,'login visible');
  $('#entry-tab-register').click();$('#entry-username').value='browser048';$('#entry-password').value='test-password048';
  $('#entry-auth-form').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));
  await until(()=>$('#save-selection .save-card'),'three empty slots');
  check(!$('#entry-screen').hidden&&$('.shell').inert,'still at selection');
  clickText($('#save-selection .save-card'),'创建征程');
  await until(()=>[...document.querySelectorAll('#save-selection button')].some(b=>b.textContent==='进入征程'),'created slot');
  clickText($('#save-selection .save-card'),'进入征程');
  await until(()=>$('#entry-screen').hidden,'entered selected save');await idle();
  async function configureStarterBuild(){
   if($('#cultivation-editor')){
    phase='confirm sword cultivation';
    for(const [index, id] of ['metal_thrust','fire_brand'].entries()){
     const selector = '[data-cultivation-slot="' + index + '"]';
     await until(()=>$(selector)&&!$(selector).disabled,'basic slot '+index);
     const select = $(selector);
     select.value = id;
     check(select.value === id,'available starter skill '+id);
     select.dispatchEvent(new Event('change', {bubbles:true}));
    }
    await until(()=>!$('#cultivation-save').disabled,'cultivation confirmation ready');
    $('#cultivation-save').click();
    await idle();
    const response = await DaoBladeSaves.fetch('/api/journey?cultivation=1');
    const saved = await response.json();
    check(response.ok&&saved.state.cultivation_v2?.confirmed
     &&saved.compiled.skills.slice(0,2).map(skill=>skill?.id).join(',')==='metal_thrust,fire_brand',
     'starter build saved through sword board');
    proof.cultivation = saved.compiled.skills.slice(0,2).map(skill=>skill.id);
   }
  }
  if(['art-audit','threat-labels','weak-network','world-scope','assets','asset-recovery'].includes(assetsScreen)){
   phase='prepare starter build for '+assetsScreen;
   $('.village-hud [data-go=journey]').click();
   await idle();
   await configureStarterBuild();
   $('#village-window-close').click();
   await idle();
  }
  if(assetsScreen==='art-audit'||assetsScreen==='threat-labels'){
   phase='066 '+assetsScreen;
   if(assetsScreen==='art-audit')await DaoBladeArtAudit066(assetsHelper);
   else await DaoBladeThreatLabels066(assetsHelper);
   check(!proof.errors?.length && $('#runtime-error').hidden,'no runtime errors during art checks');
   document.title='PASS_048';
   return;
  }
  if(assetsScreen==='weak-network'){
   phase='065 weak network';
   await DaoBladeWeakNetwork065(assetsHelper,assetParams);
   if(assetParams.get('net')!=='interrupted')document.title='PASS_048';
   return;
  }
  if(assetsScreen==='world-scope'){
   phase='064 world asset scope';
   await DaoBladeWorldScope064(assetsHelper,assetParams.get('worldFault')==='1');
   document.title='PASS_048';
   return;
  }
  if(assetsScreen==='assets'||assetsScreen==='asset-recovery'){
   phase='063 cold art';
   await DaoBladeAssets063(assetsHelper,assetsScreen==='assets'?'healthy':'fault');
   if(assetsScreen==='assets'){
    check($('#runtime-error').hidden,'cold art no runtime error');
    document.title='PASS_048';
   }
   return;
  }
  phase='story';$('#village-journal').click();
  check($('#shanhe-journal').open,'journal open');
  $('#quest-content [data-action=story_read]').click();await idle();await pause(150);
  check(!$('#quest-content').textContent.includes('开始调查'),'intro read');
  $('#shanhe-journal [data-close]').click();
  phase='mentor';$('[data-village=journey]').click();
  check(!$('#village-dialogue').hidden,'NPC dialog');
  check(!$('#village-choices').textContent.includes('调整八宫'),'master separated');
  clickText($('#village-choices'),'修习师门');await idle();await pause(150);
  check(!document.body.classList.contains('board-screen'),'training window');
  $('#village-window-close').click();
  phase='board';$('.village-hud [data-go=journey]').click();await idle();await pause(200);
  check(document.body.classList.contains('board-screen'),'independent sword board');
  check($('#panel-journey').getBoundingClientRect().width>=innerWidth-2,'board full width');
  await configureStarterBuild();
  $('#village-window-close').click();
  phase='bounty';$('#village-journal').click();$('[data-quest-tab=bounty]').click();
  await until(()=>$('[data-action=bounty_accept]')&&!$('[data-action=bounty_accept]').disabled,'bounty enabled');
  const accept=[...document.querySelectorAll('[data-action=bounty_accept]')].find(b=>JSON.parse(b.dataset.extra).realm==='fire');accept.click();
  await until(()=>$('#quest-content').textContent.includes('已接取'),'bounty accepted');await idle();$('#shanhe-journal [data-close]').click();
  const clearD07=new URLSearchParams(location.search).get('screen')==='d07-clear';
  async function clearHighRoute(game){
   const p=game.player;
   for(let frame=0;frame<60*150&&!game.finished;frame++){
    const target=game.enemies.filter(enemy=>!enemy.dead&&!enemy.optional)
     .sort((a,b)=>Math.abs(a.x-p.x)-Math.abs(b.x-p.x))[0];
    game.keys.delete('left');game.keys.delete('right');
    if(!target){
     game.keys.add('right');
     if(game.canExit()&&Math.abs(p.x-game.level.exit.x)<85)game.performAction('interact');
    }else{
     const dx=target.x-p.x;
     if(Math.abs(dx)>72)game.keys.add(dx>0?'right':'left');
     else if(!p.slash&&!p.qiCast&&!p.dash)p.face=dx<0?-1:1;
     if(Math.abs(dx)<155){
      if(['windup','strike'].includes(target.attackState)&&p.slash<=0){
       if(!game.keys.has('block')){game.keys.add('block');game.performAction('block');}
      }else{
       game.keyUp({code:'KeyK'});
       if(p.skillCooldowns[0]<=0&&p.qi>=game.lab.skills[0].cost)game.performAction('dao');
       else if(p.slashCooldown<=0)game.performAction('slash');
      }
     }
    }
    if(p.onGround&&game.platforms.some(surface=>surface.collision==='solid'&&surface.x>=p.x&&surface.x-p.x<100)){
     game.keys.add('jump');game.performAction('jump');
    }
    game.update(1/60);
    if(game.labPending&&!game.finished)await until(()=>!game.labPending,'D07 checkpoint acknowledgement');
   }
   await until(()=>$('#result-dialog').open,'D07 settlement dialog '+game.realmKey);
   check(game.lastOutcome==='victory'&&!game.labError,
    'D07 finish '+JSON.stringify({realm:game.realmKey,hp:p.hp,x:p.x,title:$('#result-title').textContent}));
   check($('#result-message').textContent.includes('已保存'),'D07 server settlement saved');
   (proof.clearedHighRoutes??=[]).push(game.realmKey);
   $('#return-sanctuary').click();await idle();
  }
  phase='ten maps';
  for(const realm of ['wood','fire','earth','metal','water'])for(const route of ['ridge','hollow']){
   $('.village-hud [data-go=atlas]').click();await idle();
   $(`[data-realm=${realm}]`).click();await pause(60);
   check($('#atlas-region-title').textContent===({wood:'青萝泽',fire:'赤霞山',earth:'镇岳故道',metal:'藏锋岭',water:'落星潭'})[realm],'geographic name '+realm);
   const enterRoute=$(`[data-enter-route=${route}]`);
   check(enterRoute&&!enterRoute.disabled,'route unavailable '+realm+route+' '+$('#atlas-trial-copy').textContent);
   enterRoute.click();
   await until(()=>activeGame?.journey&&$('#panel-game').classList.contains('active'),'formal start '+realm+route);await idle();await pause(100);
   const r=$('#game-canvas').getBoundingClientRect();check(Math.abs(r.left)<2&&Math.abs(r.width-innerWidth)<2&&r.top>=-2&&r.height>Math.min(150,innerHeight*.5)&&r.bottom<=innerHeight+2,'responsive viewport '+realm+route);if(innerWidth>=960)check(Math.abs(r.top)<2&&Math.abs(r.height-innerHeight)<2,'desktop full viewport');
   check(activeGame.width===960&&activeGame.height===540,'fixed physics reference');
   check(activeGame.level.map_id===route,'correct route');
   check(activeGame.level.layout_revision==='d07','new scene revision '+realm+route);
   if(route==='ridge') {
    const data=DaoBladeJourneyLayouts[realm+':ridge'];
    check(activeGame.level.title===data.title&&activeGame.platforms.some(p=>p.id==='route-7'),'intent from D07 '+realm);
   }
   check(typeof activeGame.sceneArt?.decorations==='function','D07 scene renderer');
   check(!proof.errors?.length,'canvas errors: '+JSON.stringify(proof.errors));
   check($('#skill-hud').parentElement===$('.canvas-wrap'),'floating skills');
   proof.routes.push(realm+':'+route);
   if(clearD07&&route==='ridge')await clearHighRoute(activeGame);
   else{await DaoBladeJourneyUI.abandonTrial();$('#quit-run').click();await idle();}
  }
  phase='selection return';await DaoBladeSaves.reselect();
  check(!$('#entry-screen').hidden,'back to slots');clickText($('#save-selection .save-card'),'进入征程');
  await until(()=>$('#entry-screen').hidden,'reenter selected slot');await idle();
  const screen=new URLSearchParams(location.search).get('screen')||'village';
  if(screen==='slots'){
   phase='draft and save switching';$('.village-hud [data-go=journey]').click();await idle();
   DaoBladeJourneyUI.editNode('li.edge',false);
   let pending=DaoBladeSaves.reselect();await until(()=>$('dialog[open]')?.textContent.includes('八宫有未保存草稿'),'switch decision');
   clickText($('dialog[open]'),'取消');await pending;check(DaoBladeJourneyUI.entrySummary().dirty,'cancel keeps draft');
   pending=DaoBladeSaves.reselect();await until(()=>$('dialog[open]')?.textContent.includes('八宫有未保存草稿'),'save decision');
   clickText($('dialog[open]'),'保存并选档');await pending;check(!$('#save-selection').hidden,'saved and selected');
   clickText($('#save-selection .save-card'),'进入征程');await until(()=>$('#entry-screen').hidden,'saved reentry');await idle();
   const saved=await (await DaoBladeSaves.fetch('/api/journey')).json();check(saved.state.nodes['li.edge']===null,'draft persisted to exact slot');
   DaoBladeJourneyUI.editNode('li.edge',true);pending=DaoBladeSaves.reselect();await until(()=>$('dialog[open]')?.textContent.includes('八宫有未保存草稿'),'discard decision');
   clickText($('dialog[open]'),'放弃草稿并选档');await pending;
   clickText($('#save-selection .save-card'),'进入征程');await until(()=>$('#entry-screen').hidden,'discard reentry');await idle();
   const discarded=await (await DaoBladeSaves.fetch('/api/journey')).json();check(discarded.state.nodes['li.edge']===null,'discard did not write');
   await DaoBladeSaves.reselect();proof.draftChoices=['cancel','save','discard'];
  }
  if(screen==='touch'){
   phase='061 browser touch';$('.village-hud [data-go=atlas]').click();await idle();
   $('[data-realm=fire]').click();$('[data-enter-route=ridge]').click();
   await until(()=>activeGame?.journey&&!activeGame.labPending,'touch trial ready');await idle();
   const g=activeGame;
   // 入口附近等待输入，不让敌人干扰按键与取消断言。
   g.player.invuln=30;
   window.__touchGame=g;window.__touch061Events=[];
   for(const type of ['pointerdown','pointerup','pointercancel']){
    window.addEventListener(type,e=>{
     if(e.isTrusted&&e.pointerType==='touch')window.__touch061Events.push({type,action:e.target.dataset?.touch||null});
    });
   }
   document.title='READY_TOUCH_061';
   await until(()=>window.__touch061Result,'Chrome touch sequence');
   check(!__touch061Result.error,__touch061Result.error);
   proof.touch=__touch061Result;
  }
  if(screen==='readability')await DaoBladeReadability060({$,check,until,pause,idle,proof});
  if(screen==='realms')await DaoBladeRealms059({$,check,until,pause,idle,proof});
  if(screen==='fallback')await DaoBladeFallback059({$,check,until,pause,idle,proof});
  if(screen==='audio')await DaoBladeAudio059({$,check,until,pause,idle,proof});
  if(screen==='recovery'){
   phase='059 checkpoint and settlement recovery';
   const reloading=await DaoBladeRecovery059({$,check,until,pause,idle,clickText,proof},false);if(reloading)return;
  }
  if(screen==='combat'){
   phase='input-driven two-route combat';
   for(const route of ['ridge','hollow']){
    $('.village-hud [data-go=atlas]').click();await idle();$('[data-realm=fire]').click();$(`[data-enter-route=${route}]`).click();
    await until(()=>activeGame?.journey,'combat start');await idle();
    const g=activeGame,p=g.player;
    for(let frame=0;frame<60*160&&!g.finished;frame++){
     const target=g.enemies.filter(e=>!e.dead&&!e.optional).sort((a,b)=>Math.abs(a.x-p.x)-Math.abs(b.x-p.x))[0];
     g.keys.delete('left');g.keys.delete('right');
     if(!target){g.keys.add('right');if(g.canExit()&&Math.abs(p.x-g.level.exit.x)<85)g.interactWorld();}
     else{
      const dx=target.x-p.x;
      if(Math.abs(dx)>72)g.keys.add(dx>0?'right':'left');
      else if(!p.slash&&!p.qiCast&&!p.dash)p.face=dx<0?-1:1;
      if(Math.abs(dx)<155){
       if(['windup','strike'].includes(target.attackState)&&p.slash<=0){if(!g.keys.has('block')){g.keys.add('block');g.performAction('block');}}
       else{g.keys.delete('block');p.blocking=false;if(p.skillCooldowns[0]<=0&&p.qi>=g.lab.skills[0].cost)g.performAction('dao');else if(p.slashCooldown<=0)g.performAction('slash');}
      }
     }
     if(p.onGround&&g.platforms.some(s=>s.collision==='solid'&&s.x>=p.x&&s.x-p.x<100)){g.keys.add('jump');g.performAction('jump');}
     g.update(1/60);if(g.labPending)await pause(10);
    }
    check(g.finished&&g.lastOutcome==='victory','input combat victory '+route+' hp '+p.hp+' x '+p.x);
    await until(()=>$('#result-dialog').open,'real server settlement '+route);
    check(!g.labError,'settlement acknowledged');$('#return-sanctuary').click();await idle();
    proof.combat.push({route,hp:Math.round(p.hp),outcome:g.lastOutcome});
   }
   $('#village-journal').click();$('[data-quest-tab=bounty]').click();
   await until(()=>$('[data-action=bounty_claim]')&&!$('[data-action=bounty_claim]').disabled,'completed bounty');
   $('[data-action=bounty_claim]').click();await until(()=>$('[data-action=bounty_accept]'),'claimed reward');await idle();$('#shanhe-journal [data-close]').click();
  }
  if(screen==='death'){
   phase='049 death retry';$('.village-hud [data-go=atlas]').click();await idle();
   $('[data-realm=fire]').click();$('[data-enter-route=ridge]').click();
   await until(()=>activeGame?.journey,'death trial');await idle();
   const g=activeGame,id=g.labTrial.id;
   for(let i=0;i<16000&&!g.finished;i++){
    const target=g.enemies.find(e=>!e.dead&&!e.optional);
    if(target&&Math.abs(target.x-g.player.x)>35)g.keys.add('right');else g.keys.delete('right');
    if(g.player.onGround&&g.platforms.some(s=>s.collision==='solid'&&s.x>=g.player.x&&s.x-g.player.x<100))g.performAction('jump');
    g.update(1/60);if(i%300===0)await pause(1);
   }
   check(g.finished&&g.lastOutcome==='defeat','real enemy defeat');
   await until(()=>$('#result-dialog').open,'defeat settlement');
   $('#retry-result').click();
   await until(()=>activeGame!==g&&activeGame?.journey&&!activeGame.labPending,'retry starts new game');await idle();
   check(activeGame.labTrial.id!==id&&activeGame.combatVersion===3,'new trial after retry');
   check(!activeGame.swordWindow&&!activeGame.swordCharge,'retry clears transient actions');
   proof.death={outcome:g.lastOutcome,retryVersion:activeGame.combatVersion};
   $('#quit-run').click();await idle();
  }
  if(screen==='sword'||screen==='sword-practice'){
   phase='049 sword';$('.village-hud [data-go=journey]').click();await idle();
   check($('#sword-catalog').querySelectorAll('button').length===8,'eight recipes');
   const savedBefore=await (await DaoBladeSaves.fetch('/api/journey')).json();
   $('#sword-equip').click();await pause(50);
   check($('#bagua-capacity').textContent.includes('5/6'),'starter capacity');
   check(DaoBladeJourneyUI.entrySummary().dirty,'recipe is draft');
   $('#journey-save').click();await idle();
   const saved=await (await DaoBladeSaves.fetch('/api/journey')).json();
   check(saved.compiled.combo.id==='li-gen','saved combo');
   $('#sword-try-draft').click();await until(()=>DaoBladeSwordUI.game&&!$('#sword-arena').hidden,'actual practice');
   const canvas=$('#sword-canvas');const key=(code,down)=>canvas.dispatchEvent(new KeyboardEvent(down?'keydown':'keyup',{code,bubbles:true,cancelable:true}));
   key('KeyQ',true);key('KeyQ',false);
   await until(()=>DaoBladeSwordUI.game.swordWindow,'real hit arms combo');
   key('KeyE',true);key('KeyE',false);
   await until(()=>DaoBladeSwordUI.game.swordShield?.kind==='lamp','follow-up creates lamp shield');
   await until(()=>DaoBladeSwordUI.game.swordLastCombo?.event==='shield_hit','enemy consumes shield');
   proof.sword={combo:'li-gen',actualEnemyShieldHit:true,practiceVersion:DaoBladeSwordUI.game.combatVersion};
   key('Escape',true);check($('#sword-arena').hidden,'Escape returns from practice');
   $('#sword-beads').click();check($('.scene-node-editor').classList.contains('sword-drawer-open'),'bead drawer opens');
   $('#sword-beads').dispatchEvent(new KeyboardEvent('keydown',{code:'Escape',key:'Escape',bubbles:true,cancelable:true}));
   if($('.scene-node-editor').classList.contains('sword-drawer-open')){
    check(!$('.bagua-inspector').classList.contains('scene-guide-open'),'Escape closes nested guide');
    $('#sword-beads').dispatchEvent(new KeyboardEvent('keydown',{code:'Escape',key:'Escape',bubbles:true,cancelable:true}));
   }
   check(!$('.scene-node-editor').classList.contains('sword-drawer-open'),'Escape closes drawer first');
   const after=await (await DaoBladeSaves.fetch('/api/journey')).json();
   check(JSON.stringify(saved)===JSON.stringify(after),'practice never writes save');
   for(const id of ['gen-zhen','zhen-kun','kun-xun','xun-qian','qian-kan','kan-dui','dui-li']){
    $(`[data-sword-recipe="${id}"]`).click();$('#sword-try').click();
    await until(()=>!$('#sword-arena').hidden&&DaoBladeSwordUI.game?.lab.combo?.id===id,'borrow recipe '+id);
    check($('#sword-arena-title').textContent.includes('一级借用'),'borrow label');
    await pause(350);check($('#runtime-error').hidden,'borrow runtime '+id);
    $('#sword-arena-close').click();
   }
   $('[data-sword-recipe="li-gen"]').click();
   if(screen==='sword-practice'){$('#sword-try-draft').click();await until(()=>!$('#sword-arena').hidden,'screenshot practice');}
  }
  if(screen==='map'){$('.village-hud [data-go=atlas]').click();await idle();}
  if(screen==='board'){$('.village-hud [data-go=journey]').click();await idle();}
  if(screen==='battle'){$('.village-hud [data-go=atlas]').click();await idle();$('[data-realm=fire]').click();$('[data-enter-route=ridge]').click();await until(()=>activeGame?.journey,'final battle');await idle();}
  if(screen==='wood-fire'){
   phase='070 wood fire';
   await DaoBladeWoodFire070({$,check,until,idle,proof});
  }
  if(screen==='li-q-formal'){
   phase='069 formal Li Q';
   await DaoBladeFormalLiQ069({$,check,until,idle,proof});
  }
  if(screen==='performance'){
   $('.village-hud [data-go=atlas]').click();await idle();$('[data-realm=fire]').click();$('[data-enter-route=ridge]').click();
   await until(()=>activeGame?.journey,'performance battle');await idle();const g=activeGame;
   // 隔离测试局内设置耐久目标，固定六怪压力场景，绝不写入正式存档。
   g.setPause(true);g.player.hp=1000000;g.stats.hpMax=1000000;g.player.invuln=1000;
   g.player.x=700;g.enemies=g.enemies.slice(0,6);
   g.enemies.forEach((e,i)=>{e.x=750+i*60;e.hp=1000000;e.maxHp=1000000;e.engaged=true;});
   let performanceSeed=12345;Math.random=()=>((performanceSeed=(Math.imul(performanceSeed,1664525)+1013904223)>>>0)/4294967296);g.enemies.forEach((e,i)=>e.attackCd=.8+i*.03);
   const previousAttacks=g.player.attackId, previousSimTime=g.elapsed;
   const trace=assetParams.get('compositorTrace')==='1';
   if(trace){
    window.__compositorState=()=>({hidden:document.hidden,focused:document.hasFocus(),paused:g.pause,elapsed:g.elapsed,visibility:document.visibilityState});
    document.title='READY_COMPOSITOR_TRACE';
    await until(()=>window.__compositorTraceReady,'Chrome tracing started');
   }
   g.setPause(false);
   const samples=[];
   let begin, previous, nextAttack, attackRequests=0, hiddenFrames=0, pausedFrames=0, sampleStarted=false;
   await new Promise(resolve=>{
    const tick=now=>{
     if(begin===undefined){begin=now;nextAttack=now;}
     const age=now-begin;
     if(trace&&!sampleStarted&&age>=10000){
      sampleStarted=true;performance.mark('daoblade-compositor-start');
     }
     if(previous!==undefined&&previous-begin>=10000){
      samples.push(now-previous);
      if(document.hidden)hiddenFrames++;
      if(g.pause)pausedFrames++;
     }
     previous=now;
     if(now>=nextAttack){g.performAction('slash');attackRequests++;nextAttack=now+350;}
     if(age<40000)requestAnimationFrame(tick);
     else{if(trace)performance.mark('daoblade-compositor-end');resolve();}
    };
    requestAnimationFrame(tick);
    if(trace)setTimeout(()=>{if(!sampleStarted)proof.compositor_idle=window.__compositorState();},20000);
   });
   g.setPause(true);
   const totalMs=samples.reduce((total,interval)=>total+interval,0);
   samples.sort((a,b)=>a-b);
   const percentile=fraction=>samples[Math.ceil(samples.length*fraction)-1];
   const longFrames=samples.filter(value=>value>50).length;
   proof.performance={warmup_seconds:10,sample_seconds:30,sampled_ms:totalMs,scene:'fire ridge six durable enemies; slash every350ms',
    samples:samples.length,mean_fps:samples.length*1000/totalMs,median_ms:percentile(.50),p95_ms:percentile(.95),
    max_ms:samples.at(-1),long_frames:longFrames,long_frame_ratio:longFrames/samples.length,
    attack_requests:attackRequests,attack_starts:g.player.attackId-previousAttacks,simulated_seconds:g.elapsed-previousSimTime,
    hidden_frames:hiddenFrames,paused_frames:pausedFrames,canvas:[g.canvas.width,g.canvas.height],
    baseline:new URLSearchParams(location.search).has('baseline'),baseline_commit:globalThis.DaoBladeBenchmarkBaseline,
    seed:12345,chrome:navigator.userAgent,mode:globalThis.DaoBladeBenchmarkHeaded?'headed Chrome rAF':'headless Chrome rAF'};
   check(samples.length>100,'performance sample count');
   check(attackRequests>100&&g.player.attackId>previousAttacks,'battle workload ran');
   check(hiddenFrames===0&&pausedFrames===0,'performance measurement stayed visible and unpaused');
  }
  if(screen==='preview'){
   const iframe=document.createElement('iframe');iframe.style.cssText='position:fixed;inset:0;width:100%;height:100%;z-index:9999;background:#101b2a';iframe.src='/static/character-preview.html';document.body.append(iframe);
   await until(()=>iframe.contentDocument?.querySelector('#art-status')?.textContent.includes('PNG 已就绪'),'preview loaded');
   const doc=iframe.contentDocument,params=new URLSearchParams(location.search),action=params.get('pose')||'slash3';
   doc.querySelector('#art-action').value=action;doc.querySelector('#art-action').dispatchEvent(new Event('change'));
   doc.querySelector('#art-facing').value=params.get('face')||'1';doc.querySelector('#art-background').value=params.get('background')||'fire';
   doc.querySelector('#art-anchors').checked=true;doc.querySelector('#art-phase').value=params.get('progress')||'12';doc.querySelector('#art-phase').dispatchEvent(new Event('input'));await pause(150);
   proof.preview={action,face:doc.querySelector('#art-facing').value,background:doc.querySelector('#art-background').value,index:Number(doc.querySelector('#art-status').dataset.frameIndex)};
  }
  if(screen==='acceptance'){
   phase='058 native input';$('.village-hud [data-go=atlas]').click();await idle();$('[data-realm=fire]').click();$('[data-enter-route=ridge]').click();
   await until(()=>activeGame?.journey,'native-input trial');await idle();const g=activeGame;
   await until(()=>g.characterArt.status==='ready','character ready');
   g.player.invuln=30;window.__nativeGame=g;window.__trustedKeys=[];
   window.addEventListener('keydown',e=>{if(e.isTrusted)__trustedKeys.push(e.code);});
   document.title='READY_058';await until(()=>window.__nativeInputDone,'CDP keyboard sequence');
   check(__nativeProof.moved,'trusted move');check(__nativeProof.jumped,'trusted jump');check(__nativeProof.slashed,'trusted slash');
   check(__nativeProof.qi,'trusted sword qi');check(__nativeProof.blocked,'trusted guard');check(__nativeProof.paused&&__nativeProof.frozen&&__nativeProof.resumed,'pause resume');
   check(['KeyD','Space','KeyJ','KeyL','KeyK','Escape'].every(k=>__trustedKeys.includes(k)),'browser trusted keyboard events');
   g.setPause(true);check(g.canvas.width===Math.round(g.renderView.width*g.renderView.pixels),'DPR canvas size');
   const iframe=document.createElement('iframe');iframe.style.cssText='position:fixed;inset:0;width:100%;height:100%;z-index:9999;background:#101b2a';
   iframe.src='/static/character-preview.html';document.body.append(iframe);
   await until(()=>iframe.contentDocument?.querySelector('#art-status')?.textContent.includes('PNG 已就绪'),'preview loaded');
   const doc=iframe.contentDocument,select=doc.querySelector('#art-action'),indices={};
   for(const action of ['slash1','slash2','slash3','counter']){
    select.value=action;select.dispatchEvent(new Event('change'));doc.querySelector('#art-phase').value='0';doc.querySelector('#art-phase').dispatchEvent(new Event('input'));await pause(60);
    const seen=[Number(doc.querySelector('#art-status').dataset.frameIndex)];
    for(let i=0;i<3;i++){doc.querySelector('#art-step').click();await pause(60);seen.push(Number(doc.querySelector('#art-status').dataset.frameIndex));}
    check(JSON.stringify(seen)==='[0,1,2,3]','actual preview frames '+action);indices[action]=seen;
   }
   iframe.remove();
   g.player.hp=1;g.player.invuln=0;g.damagePlayer(100000,g.player.x+100);
   check(g.defeat&&!g.pause,'defeat clears inherited pause');document.title='READY_DEFEAT_058';
   await until(()=>window.__nativeDefeatDone,'native defeat pause sequence');
   check(__nativeDefeatProof.paused&&__nativeDefeatProof.frozen&&__nativeDefeatProof.resumed,'defeat keyboard pause resumes');
   await until(()=>$('#result-dialog').open,'defeat settles after resumed animation');
   proof.acceptance={native:__nativeProof,defeatPause:__nativeDefeatProof,trustedKeys:__trustedKeys,preview:indices,dpr:devicePixelRatio,canvas:[g.canvas.width,g.canvas.height]};
  }
  if(screen==='feedback'){
   $('.village-hud [data-go=atlas]').click();await idle();$('[data-realm=fire]').click();$('[data-enter-route=ridge]').click();
   await until(()=>activeGame?.journey,'feedback battle');await idle();
   const g=activeGame;await until(()=>g.characterArt.status==='ready'&&g.fx.status==='ready','local clip/fx loading');
   const loadedAtlases=Object.keys(g.fx.images);
   check(['metal','wood','water','fire','earth'].every(element=>['sword-slash','hit-spark','parry']
     .every(effect=>loadedAtlases.includes(effect+'-'+element))), 'fifteen themed atlases');
   check(['furnace-ground','furnace-eruption'].every(effect=>loadedAtlases.includes(effect)), '088 furnace atlases');check(g.characterArt.manifest.clips.slash3.frameCount>=4,'real body clips');
   g.setPause(true);const before=JSON.stringify({p:g.player,e:g.enemies}),clock=g.presentation.time;
   for(let i=0;i<10;i++)g.draw();check(JSON.stringify({p:g.player,e:g.enemies})===before,'draw does not mutate entities');check(g.presentation.time===clock,'draw does not advance feedback');
   const evt={battle_id:'feedback-probe',sequence:1,type:'enemy_hit',target_id:g.enemies[0].id,element:'water',position:[400,350],amount:5,combo:3};
   g.handleBattleEvent(evt);g.fx.push(evt);check(g.fx.items.length===1,'event dedupe');check(g.fx.items[0].key==='hit-spark-water','skill own element');
   const flash=g.presentation.impact(evt.target_id);check(flash.flash&&Math.abs(flash.offset)<=2,'visual recoil');
   await pause(150);check(g.presentation.time===clock,'pause freezes feedback');g.updateFeedback(.13);check(!g.presentation.impact(evt.target_id).flash,'flash expires');
   const bad=new DaoBladeFX.Player();check(!await bad.load(async()=>{throw Error('offline');},Image),'offline fallback');
   const sample=[];for(let i=0;i<60;i++){const at=performance.now();g.draw();sample.push(performance.now()-at);}sample.sort((a,b)=>a-b);
   proof.feedback={atlases:loadedAtlases.length,bodyFrames:34,draw_p95_ms:sample[Math.floor(sample.length*.95)],benchmark:'paused draw microbenchmark; not full GPU/frame acceptance',chrome:navigator.userAgent};
   g.setPause(false);await pause(300);g.setPause(true);check(g.presentation.time>clock,'feedback resumes');
  }
  await pause(200);check($('#runtime-error').hidden,'no runtime errors '+$('#runtime-error').textContent);document.title='PASS_048';
 }catch(e){document.title='FAIL_048 '+phase+' '+e.message+' '+($('#quest-error')?.textContent||'')+' '+($('#runtime-error')?.textContent||'');console.error(e);}
});
"""


PROBE_FILES = ('recovery059.js', 'audio059.js', 'fallback059.js', 'realms059.js', 'readability060.js', 'asset-load063.js', 'world-scope064.js', 'weak-network065.js', 'art-audit066.js', 'threat-labels066.js', 'li-q-formal069.js', 'wood-fire070.js')
SCRIPT = (
    'globalThis.DaoBladeBenchmarkBaseline=' + json.dumps(BASELINE_COMMIT) + ';\n'
    + 'globalThis.DaoBladeBenchmarkHeaded=' + json.dumps(HEADED) + ';\n'
) + '\n'.join(
    (ROOT / 'tools' / 'probes' / name).read_text(encoding='utf-8')
    for name in PROBE_FILES
) + '\n' + SCRIPT


@app.before_request
def fail_test_images():
    from flask import request, Response
    path = request.path
    # Fault the ordinary first cut for legacy, Gold/Fire, and Qingfeng profiles.
    action_image = path in {
        '/static/sprites/player/combat/' + name + '.png'
        for name in ('slash1', 'goldSlash1', 'qingfeng1', 'qingfeng1Return')
    }
    effect_image = path.startswith('/static/sprites/effects/') and path.endswith('.png')
    referer = parse_qs(urlsplit(request.referrer or '').query)
    if (app.config['TESTING'] and screen == 'world-scope' and referer.get('worldFault') == ['1']
            and path == '/static/sprites/world-v1/fire-hollow-mid.png'):
        return Response('Deliberate test-only route background failure', status=503)
    asset_fault = screen == 'asset-recovery' and referer.get('restored') != ['1']
    if app.config['TESTING'] and (screen == 'fallback' or asset_fault) and (action_image or effect_image):
        return Response('Deliberate test-only missing sprite', status=503)


@app.get('/_048-smoke')
def smoke():
    html = render_template('index.html', ruleset=get_ruleset(), journey_maps=MAPS_V2, journey_layouts=D07_LAYOUTS)
    from flask import request
    if request.args.get('baseline') == '1':
        names = ('game.js', 'character-art.js', 'action-state.js', 'battle-audio.js',
                 'combat-feedback.js', 'enemy-art.js')
        legacy = BASELINE_COMMIT.startswith('7c6f4e8')
        if not legacy:
            names += ('battle-fx.js',)
        for name in names:
            html = html.replace('/static/js/'+name, '/_053_baseline/'+name)
        if legacy:
            import re
            html = re.sub(r'<script src="/static/js/(battle-presentation|battle-fx)\.js"></script>', '', html)
    return html.replace('</body>', '<script>'+SCRIPT+'</script></body>')


@app.get('/_053_baseline/<name>')
def baseline_script(name):
    from flask import abort, Response
    if name not in ('game.js', 'character-art.js', 'action-state.js', 'battle-audio.js', 'combat-feedback.js', 'enemy-art.js', 'battle-fx.js'):
        abort(404)
    code = subprocess.check_output(['git', 'show', BASELINE_COMMIT+':static/js/'+name], cwd=ROOT)
    return Response(code, mimetype='application/javascript')


class Quiet(WSGIRequestHandler):
    def log_request(self, *args, **kwargs):
        pass


server = make_server('127.0.0.1', 0, app, request_handler=Quiet)
threading.Thread(target=server.serve_forever, daemon=True).start()
width, height = (sys.argv[1:3] or ['1920', '1080'])
screen = sys.argv[3] if len(sys.argv) > 3 else 'village'
shot = work/f'shanhe048-{width}x{height}-{screen}.png'
if TRACE_PERFORMANCE:
    if not HEADED or screen != 'performance':
        raise SystemExit('Compositor tracing requires the headed performance scene.')
    variant = 'baseline' if os.environ.get('DAOBLADE_PERF_BASELINE') == '1' else 'candidate'
    shot = profile / f'compositor-{variant}.png'
    trace_file = profile / f'compositor-{variant}-trace.json'
    print(f'Compositor evidence directory: {profile}', flush=True)
chrome = r'C:\Program Files\Google\Chrome\Application\chrome.exe'
try:
    if HEADED:
        chrome_mode = ['--disable-backgrounding-occluded-windows',
                       '--disable-renderer-backgrounding', '--disable-background-timer-throttling']
        if TRACE_PERFORMANCE:
            chrome_mode.extend([
                '--disable-features=CalculateNativeWinOcclusion',
                '--trace-startup=benchmark,blink.user_timing',
                '--trace-startup-format=json',
                '--trace-startup-duration=60',
                f'--trace-startup-file={trace_file}',
            ])
    else:
        chrome_mode = ['--headless=new']
    process = subprocess.Popen([chrome, *chrome_mode, '--no-first-run',
        '--remote-debugging-port=0', f'--user-data-dir={profile}', 'about:blank'], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        portfile = profile/'DevToolsActivePort'
        for _ in range(100):
            if process.poll() is not None:
                raise SystemExit(f'Chrome exited before DevTools was ready: {process.returncode}')
            try:
                lines = portfile.read_text(encoding='utf-8').splitlines()
            except (FileNotFoundError, PermissionError):
                # Windows may expose the path before Chrome releases the write handle.
                lines = []
            if lines and lines[0].isdigit():
                port = lines[0]
                break
            time.sleep(.1)
        else:
            raise SystemExit('Chrome did not provide a readable DevTools port within 10 seconds.')
        node = os.environ.get('SCENE_CDP_NODE', 'node')
        result = subprocess.run([node, '--experimental-websocket', str(ROOT/'tools/shanhe-cdp.cjs'), port,
            f'http://127.0.0.1:{server.server_port}/_048-smoke?screen={screen}'+('&baseline=1' if os.environ.get('DAOBLADE_PERF_BASELINE')=='1' else '')+('&compositorTrace=1' if TRACE_PERFORMANCE else '')+os.environ.get('DAOBLADE_PREVIEW_QUERY',''), width, height, str(shot), os.environ.get('DAOBLADE_DPR','1')], capture_output=True, timeout=120)
        # Chrome metrics include localized labels, including on Windows CI.
        sys.stdout.reconfigure(encoding='utf-8')
        print(result.stdout.decode('utf-8', errors='replace'))
        if result.stderr:
            print(result.stderr.decode('utf-8', errors='replace'))
        if TRACE_PERFORMANCE:
            deadline = time.monotonic() + 75
            while time.monotonic() < deadline:
                if trace_file.is_file() and trace_file.stat().st_size > 1024:
                    with trace_file.open('rb') as exported_trace:
                        exported_trace.seek(-1024, os.SEEK_END)
                        if exported_trace.read().rstrip().endswith(b'}'):
                            break
                if process.poll() is not None:
                    raise SystemExit('Chrome closed before the compositor trace was exported.')
                time.sleep(.5)
            else:
                raise SystemExit('Chrome did not export a complete compositor trace.')
        raise SystemExit(result.returncode)
    finally:
        process.terminate()
        process.wait(timeout=10)
finally:
    server.shutdown()
