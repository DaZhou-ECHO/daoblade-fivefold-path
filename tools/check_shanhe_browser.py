"""048 isolated real-Chrome integration check. No production saves are used."""
import os
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import threading
import time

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
from journey import MAPS_V2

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
  $('#village-window-close').click();
  phase='bounty';$('#village-journal').click();$('[data-quest-tab=bounty]').click();
  await until(()=>$('[data-action=bounty_accept]')&&!$('[data-action=bounty_accept]').disabled,'bounty enabled');
  const accept=[...document.querySelectorAll('[data-action=bounty_accept]')].find(b=>JSON.parse(b.dataset.extra).realm==='fire');accept.click();
  await until(()=>$('#quest-content').textContent.includes('已接取'),'bounty accepted');await idle();$('#shanhe-journal [data-close]').click();
  phase='ten maps';
  for(const realm of ['wood','fire','earth','metal','water'])for(const route of ['ridge','hollow']){
   $('.village-hud [data-go=atlas]').click();await idle();
   $(`[data-realm=${realm}]`).click();await pause(60);
   check($('#atlas-region-title').textContent===({wood:'青萝泽',fire:'赤霞山',earth:'镇岳故道',metal:'藏锋岭',water:'落星潭'})[realm],'geographic name '+realm);
   $(`[data-enter-route=${route}]`).click();
   await until(()=>activeGame?.journey&&$('#panel-game').classList.contains('active'),'formal start '+realm+route);await idle();await pause(100);
   const r=$('#game-canvas').getBoundingClientRect();check(Math.abs(r.left)<2&&Math.abs(r.width-innerWidth)<2&&r.top>=-2&&r.height>Math.min(150,innerHeight*.5)&&r.bottom<=innerHeight+2,'responsive viewport '+realm+route);if(innerWidth>=960)check(Math.abs(r.top)<2&&Math.abs(r.height-innerHeight)<2,'desktop full viewport');
   check(activeGame.width===960&&activeGame.height===540,'fixed physics reference');
   check(activeGame.level.map_id===route,'correct route');
   check($('#skill-hud').parentElement===$('.canvas-wrap'),'floating skills');
   proof.routes.push(realm+':'+route);
   await DaoBladeJourneyUI.abandonTrial();$('#quit-run').click();await idle();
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
  if(screen==='performance'){
   $('.village-hud [data-go=atlas]').click();await idle();$('[data-realm=fire]').click();$('[data-enter-route=ridge]').click();
   await until(()=>activeGame?.journey,'performance battle');await idle();const g=activeGame;
   // 隔离测试局内设置耐久目标，固定六怪压力场景，绝不写入正式存档。
   g.setPause(true);g.player.hp=1000000;g.stats.hpMax=1000000;g.player.invuln=1000;
   g.player.x=700;g.enemies=g.enemies.slice(0,6);
   g.enemies.forEach((e,i)=>{e.x=750+i*60;e.hp=1000000;e.maxHp=1000000;e.engaged=true;});
   g.setPause(false);const samples=[];let previous=performance.now(),begin=previous,nextAttack=previous;
   await new Promise(resolve=>{
    const tick=now=>{const age=now-begin;if(age>=10000)samples.push(now-previous);previous=now;
     if(now>=nextAttack){g.performAction('slash');nextAttack=now+350;}
     if(age<40000)requestAnimationFrame(tick);else resolve();};requestAnimationFrame(tick);
   });
   g.setPause(true);samples.sort((a,b)=>a-b);check(samples.length>100,'performance sample count');
   proof.performance={warmup_seconds:10,sample_seconds:30,scene:'fire ridge six durable enemies; slash every350ms',
    samples:samples.length,p95_ms:samples[Math.floor(samples.length*.95)],long_frame_ratio:samples.filter(v=>v>50).length/samples.length,
    baseline:new URLSearchParams(location.search).has('baseline'),chrome:navigator.userAgent,mode:'headless Chrome rAF, not physical-device acceptance'};
  }
  if(screen==='feedback'){
   $('.village-hud [data-go=atlas]').click();await idle();$('[data-realm=fire]').click();$('[data-enter-route=ridge]').click();
   await until(()=>activeGame?.journey,'feedback battle');await idle();
   const g=activeGame;await until(()=>g.characterArt.status==='ready'&&g.fx.status==='ready','local clip/fx loading');
   check(Object.keys(g.fx.images).length===15,'fifteen themed atlases');check(g.characterArt.manifest.clips.slash3.frameCount>=4,'real body clips');
   g.setPause(true);const before=JSON.stringify({p:g.player,e:g.enemies}),clock=g.presentation.time;
   for(let i=0;i<10;i++)g.draw();check(JSON.stringify({p:g.player,e:g.enemies})===before,'draw does not mutate entities');check(g.presentation.time===clock,'draw does not advance feedback');
   const evt={battle_id:'feedback-probe',sequence:1,type:'enemy_hit',target_id:g.enemies[0].id,element:'water',position:[400,350],amount:5,combo:3};
   g.handleBattleEvent(evt);g.fx.push(evt);check(g.fx.items.length===1,'event dedupe');check(g.fx.items[0].key==='hit-spark-water','skill own element');
   const flash=g.presentation.impact(evt.target_id);check(flash.flash&&Math.abs(flash.offset)<=2,'visual recoil');
   await pause(150);check(g.presentation.time===clock,'pause freezes feedback');g.updateFeedback(.13);check(!g.presentation.impact(evt.target_id).flash,'flash expires');
   const bad=new DaoBladeFX.Player();check(!await bad.load(async()=>{throw Error('offline');},Image),'offline fallback');
   const sample=[];for(let i=0;i<60;i++){const at=performance.now();g.draw();sample.push(performance.now()-at);}sample.sort((a,b)=>a-b);
   proof.feedback={atlases:15,bodyFrames:34,draw_p95_ms:sample[Math.floor(sample.length*.95)],benchmark:'paused draw microbenchmark; not full GPU/frame acceptance',chrome:navigator.userAgent};
   g.setPause(false);await pause(300);g.setPause(true);check(g.presentation.time>clock,'feedback resumes');
  }
  await pause(200);check($('#runtime-error').hidden,'no runtime errors '+$('#runtime-error').textContent);document.title='PASS_048';
 }catch(e){document.title='FAIL_048 '+phase+' '+e.message+' '+($('#quest-error')?.textContent||'')+' '+($('#runtime-error')?.textContent||'');console.error(e);}
});
"""


@app.get('/_048-smoke')
def smoke():
    html = render_template('index.html', ruleset=get_ruleset(), journey_maps=MAPS_V2)
    from flask import request
    if request.args.get('baseline') == '1':
        for name in ('game.js', 'character-art.js', 'action-state.js', 'battle-audio.js', 'combat-feedback.js', 'enemy-art.js'):
            html = html.replace('/static/js/'+name, '/_053_baseline/'+name)
        import re
        html = re.sub(r'<script src="/static/js/(battle-presentation|battle-fx)\.js"></script>', '', html)
    return html.replace('</body>', '<script>'+SCRIPT+'</script></body>')


@app.get('/_053_baseline/<name>')
def baseline_script(name):
    from flask import abort, Response
    if name not in ('game.js', 'character-art.js', 'action-state.js', 'battle-audio.js', 'combat-feedback.js', 'enemy-art.js'):
        abort(404)
    code = subprocess.check_output(['git', 'show', '7c6f4e8:static/js/'+name], cwd=ROOT)
    return Response(code, mimetype='application/javascript')


class Quiet(WSGIRequestHandler):
    def log_request(self, *args, **kwargs):
        pass


server = make_server('127.0.0.1', 0, app, request_handler=Quiet)
threading.Thread(target=server.serve_forever, daemon=True).start()
width, height = (sys.argv[1:3] or ['1920', '1080'])
screen = sys.argv[3] if len(sys.argv) > 3 else 'village'
shot = work/f'shanhe048-{width}x{height}-{screen}.png'
chrome = r'C:\Program Files\Google\Chrome\Application\chrome.exe'
try:
    process = subprocess.Popen([chrome, '--headless=new', '--no-first-run',
        '--remote-debugging-port=0', f'--user-data-dir={profile}', 'about:blank'], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        portfile = profile/'DevToolsActivePort'
        for _ in range(100):
            if portfile.exists():
                break
            time.sleep(.1)
        port = portfile.read_text().splitlines()[0]
        node = os.environ.get('SCENE_CDP_NODE', 'node')
        result = subprocess.run([node, '--experimental-websocket', str(ROOT/'tools/shanhe-cdp.cjs'), port,
            f'http://127.0.0.1:{server.server_port}/_048-smoke?screen={screen}'+('&baseline=1' if os.environ.get('DAOBLADE_PERF_BASELINE')=='1' else ''), width, height, str(shot)], capture_output=True, timeout=120)
        print(result.stdout.decode('utf-8', errors='replace'))
        if result.stderr:
            print(result.stderr.decode('utf-8', errors='replace'))
        raise SystemExit(result.returncode)
    finally:
        process.terminate()
        process.wait(timeout=10)
finally:
    server.shutdown()
