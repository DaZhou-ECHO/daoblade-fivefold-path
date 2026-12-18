"use strict";
/* 047: presentation adapters read the existing journey and battle state. */
(function(root){
  const $=id=>document.getElementById(id),esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  let homeData=null,returnFocus=null;
  const go=name=>document.querySelector(`[data-panel="${name}"]`)?.click();
  function button(label,fn){const b=document.createElement('button');b.type='button';b.textContent=label;b.onclick=fn;return b;}
  const stage=document.querySelector('.village-stage');
  const card=button('角色读取中',()=>go('bag'));card.id='scene-character';card.className='scene-character';stage.append(card);
  const villageSkills=document.createElement('div');villageSkills.id='scene-village-skills';villageSkills.className='scene-skills';stage.append(villageSkills);
  const hud=document.querySelector('.village-hud');
  hud.querySelector('[data-go=journey]').lastElementChild.textContent='八宫';
  hud.append(button('设置',()=>openSettings()));
  const settings=$('settings-dialog');
  const settingsBody=settings.querySelector('.dialog-body');
  const oldControls=[...settingsBody.children];
  const controlsPage=document.createElement('section');controlsPage.id='scene-control-page';oldControls.forEach(n=>controlsPage.append(n));
  const title=document.createElement('h2');title.textContent='行旅设置';settingsBody.append(title);
  const tabs=document.createElement('nav');tabs.className='scene-settings-tabs';settingsBody.append(tabs);
  const pages={};
  function page(id,label,element){pages[id]=element;settingsBody.append(element);tabs.append(button(label,()=>selectSettings(id)));}
  page('controls','操作与显示',controlsPage);
  const size=document.createElement('label');size.innerHTML='界面大小 <select id="scene-hud-size"><option value="standard">标准</option><option value="large">大号</option></select>';controlsPage.prepend(size);
  const account=document.createElement('section');account.id='scene-account-page';
  account.append(document.querySelector('.account-actions'));
  const accountNotice=document.createElement('p');accountNotice.textContent='账号与游客档各自独立。挑战期间先返回村落，再切换身份或导入。';account.append(accountNotice);page('account','账号与存档',account);
  const info=document.createElement('section');info.id='scene-about-page';info.innerHTML='<h3>本命剑：八荒五行</h3><p>一剑入八荒，五行照归途。</p>';page('about','关于',info);
  const help=document.createElement('section');help.innerHTML='<h3>剑诀与操作</h3><p>移动、格挡、闪避与技能按键可在“操作与显示”中查看和修改。</p>';
  help.append(button('阅读剑诀',()=>{settings.close();if(document.querySelector('#panel-game.active')){const d=$('scene-build-dialog');d.querySelector('h2').textContent='剑诀说明';d.querySelector('div').innerHTML=$('panel-manual').innerHTML;d.showModal();}else go('manual');}));page('help','剑诀说明',help);
  settingsBody.append(button('返回',()=>settings.close()));
  function selectSettings(id){Object.entries(pages).forEach(([key,p])=>p.hidden=key!==id);[...tabs.children].forEach((b,i)=>b.setAttribute('aria-pressed',String(Object.keys(pages)[i]===id)));}
  function openSettings(){returnFocus=document.activeElement;$('settings-run').click();selectSettings('controls');const battle=!!document.querySelector('#panel-game.active');account.querySelectorAll('button').forEach(b=>b.disabled=battle);}
  settings.addEventListener('close',()=>returnFocus?.isConnected&&returnFocus.focus());
  const sizeSelect=$('scene-hud-size');try{sizeSelect.value=localStorage.getItem('daoblade-hud-size')||'standard';}catch(_){}
  function applySize(){document.body.classList.toggle('large-hud',sizeSelect.value==='large');}
  applySize();sizeSelect.onchange=()=>{applySize();try{localStorage.setItem('daoblade-hud-size',sizeSelect.value);}catch(_){}};
  $('settings-run').addEventListener('click',()=>{selectSettings('controls');account.querySelectorAll('button').forEach(b=>b.disabled=!!document.querySelector('#panel-game.active'));});
  // The board retains its existing draft controller, in a dedicated full-screen shell.
  const pane=$('bagua-board-pane'),chart=pane.querySelector('.bagua-chart-wrap'),inspector=pane.querySelector('.bagua-inspector');
  const editor=document.createElement('section');editor.className='scene-node-editor';editor.setAttribute('aria-label','灵珠装配');
  editor.append($('bagua-palace-title'),$('bagua-palace-copy'),$('bagua-nodes'),$('bagua-node-detail'));
  pane.querySelector('.bagua-workspace').insertBefore(editor,inspector);
  chart.append(pane.querySelector('.bagua-talismans'));
  const guideToggle=button('说明与招式演示',()=>{inspector.classList.toggle('scene-guide-open');$('skill-guide').scrollIntoView({block:'start'});});guideToggle.className='scene-guide-toggle';editor.prepend(guideToggle);
  const closeGuide=button('返回装配',()=>inspector.classList.remove('scene-guide-open'));closeGuide.className='scene-mobile-open';inspector.prepend(closeGuide);
  const mobileOpen=button('装配与说明',()=>document.body.classList.add('board-detail-open'));mobileOpen.className='scene-mobile-open';chart.append(mobileOpen);
  const mobileClose=button('收起详情',()=>document.body.classList.remove('board-detail-open'));mobileClose.className='scene-mobile-open';editor.prepend(mobileClose);
  const record=$('bagua-saved').parentElement,fold=document.createElement('details'),summary=document.createElement('summary');summary.textContent='已保存效果与改动对照';record.before(fold);fold.append(summary,record);
  const actions=$('bagua-actions'),more=document.createElement('details'),moreTitle=document.createElement('summary');moreTitle.textContent='更多操作';more.append(moreTitle,$('journey-clear'),$('journey-reload'));actions.append(more);
  const build=document.createElement('dialog');build.id='scene-build-dialog';build.className='pixel-dialog';build.innerHTML='<h2>本局构筑</h2><div></div>';build.append(button('返回暂停',()=>build.close()));document.body.append(build);
  $('pause-overlay').querySelector('div').append(button('当前构筑',()=>{build.querySelector('h2').textContent='本局冻结构筑';build.querySelector('div').innerHTML=$('skill-hud').innerHTML;build.showModal();}));
  const abandon=button('放弃挑战',async()=>{
    if(document.body.classList.contains('afang-active'))return;
    if(!confirm('放弃本次挑战并返回村落？未结算奖励不会发放。'))return;
    try{await root.DaoBladeJourneyUI.abandonTrial();$('quit-run').click();}catch(e){alert(e.message);}
  });
  abandon.id='afang-abandon';
  $('pause-overlay').querySelector('div').append(abandon);
  $('quit-run').textContent='返回村落';$('settings-run').textContent='设置';
  const battleHud=document.createElement('aside');battleHud.className='scene-battle-stats';battleHud.innerHTML='<span>生命 <b id="scene-hp"></b><meter id="scene-hp-meter" min="0"></meter></span><span>剑意 <b id="scene-qi"></b><meter id="scene-qi-meter" min="0"></meter></span><small id="scene-shield"></small><small id="scene-wave-cells" hidden></small>';battleHud.append(button('暂停／设置',()=>$('pause-run').click()));
  const canvas=document.querySelector('.canvas-wrap');canvas.append(battleHud);canvas.append($('skill-hud'));
  const visualButton=button("预览焚宫",null);
  visualButton.id="afang-visual";
  visualButton.className="pixel-button small";
  visualButton.hidden=true;
  const afangTools=document.createElement("div");
  afangTools.id="afang-tools";
  afangTools.append(visualButton);
  canvas.append(afangTools);
  const encounterButton=button("开始模拟遭遇",null);
  encounterButton.id="afang-encounter";
  encounterButton.className="pixel-button small";
  encounterButton.hidden=true;
  afangTools.prepend(encounterButton);
  const bossHud=document.createElement('aside');bossHud.className='scene-boss';bossHud.hidden=true;bossHud.innerHTML='<strong></strong><meter min="0"></meter><small class="scene-boss-status" hidden></small>';canvas.append(bossHud);
  $('pause-overlay').querySelector('div').append(button('战况与目标',()=>{build.querySelector('h2').textContent='战况与路线';build.querySelector('div').textContent=[$('objective-text').textContent,$('enemy-readout').textContent,$('route-readout').textContent].join('。\n');build.showModal();}));
  const touchSkills=["dao","dao2","dao3","ultimate"];
  const palaceName=(compiled,config)=>config?.palaces.find(p=>p.id===compiled.palace)?.name||compiled.palace||"无";
  const elementName={metal:"金",wood:"木",water:"水",fire:"火",earth:"土"};

  function home(data){
    homeData=data;
    if(!data){card.textContent="角色读取中";villageSkills.textContent="";return;}
    const s=data.state,c=data.compiled;
    card.innerHTML=`<span>本命剑修</span><strong>${esc(data.config.ranks[s.rank].name)}</strong><small>修为 ${s.progress.spirit} · 查看角色</small>`;
    villageSkills.innerHTML="";
    c.skills.forEach((skill,i)=>villageSkills.append(button(`${root.DaoBladeKeyLabel(i)} · ${skill?.name||"未配置"}`,()=>{
      go("journey");
      if(c.cultivation_version===1){
        const slot=document.querySelector(`[data-cultivation-slot="${i}"]`);
        slot?.scrollIntoView({block:"nearest"});slot?.focus();
      }else document.querySelector(`[data-bagua-slot="active:${i}"]`)?.click();
    })));
    const minds=document.createElement("small");
    minds.textContent=c.cultivation_version===1
      ? `${elementName[c.element_pair?.[0]]||"未定"}主${elementName[c.element_pair?.[1]]||"未定"}副 · ${palaceName(c,data.config)}宫`
      : "心法 "+(c.minds.map(id=>data.config.palaces.find(p=>p.id===id)?.name||id).join("／")||"未配置");
    villageSkills.append(minds);
  }
  function setRecast(node,view) {
    if(!node)return;
    node.classList.toggle("skill-recast-ring",Boolean(view));
    if(view)node.style.setProperty("--recast-angle",360*view.left/view.duration+"deg");
    else node.style.removeProperty("--recast-angle");
  }

  function waveLabel(state) {
    return "剑气 "+"◆".repeat(state.charges)+"◇".repeat(3-state.charges)
      +(state.left>0?" · "+state.left.toFixed(1)+"秒":"");
  }

  function battle(game){
    const p=game.player,skills=game.lab?.skills;
    touchSkills.slice(2).forEach(action=>{
      const touch=document.querySelector(`[data-touch="${action}"]`);
      if(touch)touch.hidden=!game.cultivation;
    });
    if(game.afang?.preview){
      const session=game.afang;
      encounterButton.hidden=!session.inHall || !session.preview || session.open;
      encounterButton.disabled=!session.encounterLive && !session.canStartEncounter(p);
      encounterButton.textContent=session.encounterLive?"结束模拟遭遇":"开始模拟遭遇";
      encounterButton.onclick=()=>{
        if(session.togglePreviewEncounter(game))game.updateHud();
      };
      visualButton.hidden=!root.DaoBladeAfang?.inHall(game.afang,p.x+p.w/2);
      const action=game.afang.state==="wood"?"预览焚宫":"恢复木宫";
      if(visualButton.textContent!==action&&!visualButton.disabled)visualButton.textContent=action;
      if(!visualButton.onclick)visualButton.onclick=async()=>{
        if(game.pause || !game.afang.inHall)return;
        visualButton.disabled=true;
        const state=game.afang.state==="wood"?"burnt":"wood";
        const accepted=await game.afang.setState(state);
        if(game.disposed)return;
        visualButton.disabled=false;
        if(!accepted)showToast("焚宫素材读取失败，已保留当前场景",true);
        game.updateHud();
      };
    }else{
      visualButton.hidden=true;
      visualButton.onclick=null;
      encounterButton.hidden=true;
      encounterButton.onclick=null;
    }
    if(!game.journey)return;
    for(const [key,value,max] of [["hp",p.hp,game.stats.hpMax],["qi",p.qi,game.stats.qiMax]]){
      $("scene-"+key).textContent=Math.ceil(Math.max(0,value))+" / "+max;
      const meter=$("scene-"+key+"-meter");meter.max=max;meter.value=Math.max(0,value);
    }
    $("scene-shield").textContent=p.shield>0?"护盾 "+Math.ceil(p.shield):p.guardBreak>0?"破防中":"";
    const qi=root.DaoBladeTrails?.snapshot(game);
    const qiHud=$("scene-wave-cells"), qiTouch=document.querySelector('[data-touch="qi"]');
    qiHud.hidden=!qi;
    if(qi)qiHud.textContent=waveLabel(qi);
    qiTouch.textContent=qi?"气 "+qi.charges+"/3":"气";
    qiTouch.setAttribute("aria-label",qi?waveLabel(qi):"剑气");
    const boss=game.enemies.find(e=>e.kind==="boss"&&!e.dead&&Math.abs(e.x-p.x)<760);
    bossHud.hidden=!boss;
    if(boss){bossHud.querySelector("strong").textContent=boss.name;const meter=bossHud.querySelector("meter");meter.max=boss.maxHp;meter.value=Math.max(0,boss.hp);}
    const condition=boss&&root.DaoBladeTrails?.status(game,boss), bossStatus=bossHud.querySelector(".scene-boss-status");
    const gap=game.palace?.exposed-game.palace?.time;
    bossStatus.hidden=!(condition?.stacks || condition?.burning || gap>0);
    if(!bossStatus.hidden)bossStatus.textContent=[
      gap>0?"断丝破绽 · "+gap.toFixed(1)+"秒":"",
      condition?.stacks&&game.palace?"易损 "+condition.stacks+" 层 · 剩 "+condition.left.toFixed(1)+"秒":condition?.stacks?(condition.active?"◆":"◇")+" 易损 ×"+condition.stacks+" · "+condition.left.toFixed(1)+"秒":"",
      condition?.burning?"▲ 灼烧":""
    ].filter(Boolean).join("　");
    queueMicrotask(()=>{
      if(!document.querySelector("#panel-game.active"))return;
      const locked=game.cultivation && (game.lab.element_pair?.[0]!=="metal"||game.lab.element_pair?.[1]!=="fire");
      const arrayStatus=game.swordArray ? (game.swordArray.ready ? "可收剑" : "剑阵已布") :
        game.swordCast?.array ? "聚剑中" : "";
      const slots=skills.map((skill,i)=>{
        const cooldown=p.skillCooldowns[i]||0,ultimate=i===3,recast=root.DaoBladeGoldBasics?.recast(game,i);
        const recastView=root.DaoBladeGoldBasics?.recastView(game,i);
        const name=skill?.name||(ultimate?"终极":"基础招式");
        const status=!skill?(locked?"待完成":"未装备")
          : ultimate?(arrayStatus || `剑势 ${p.swordMomentum}/100`)
            : recastView?"可后撤 "+recastView.left.toFixed(1)+"s":recast?"可后撤":game.bladeTrails && p.basicAction?.slot===i && ["swallow_return","thunder_cross"].includes(skill.mechanic)?"施展中":cooldown>0?`${cooldown.toFixed(1)}s · ${skill.cost}剑意`:`${skill.cost}剑意`;
        const ready=skill&&(ultimate?(game.swordArray ? game.swordArray.ready : !arrayStatus&&p.swordMomentum>=100):recast||cooldown===0&&p.qi>=skill.cost);
        const progress=skill?(ultimate?(arrayStatus ? 0 : 100-p.swordMomentum):Math.min(100,cooldown/skill.cooldown*100)):0;
        return {status,name,ready,progress,recastView,key:root.DaoBladeKeyLabel(i)};
      });
      const hud=$("skill-hud");
      if(hud.children.length!==slots.length+1 || !hud.firstElementChild?.classList.contains("scene-skill"))
        hud.innerHTML=slots.map(()=>'<span class="scene-skill"><b></b><strong></strong><small></small></span>').join("")+"<small></small>";
      slots.forEach((slot,i)=>{
        const node=hud.children[i];
        node.classList.toggle("ready",Boolean(slot.ready));
        node.classList.toggle("unready",!slot.ready);
        node.style.setProperty("--cool",slot.progress+"%");
        setRecast(node,slot.recastView);
        [slot.key,slot.name,slot.status].forEach((value,j)=>{
          if(node.children[j].textContent!==value)node.children[j].textContent=value;
        });
      });
      const discipline=game.cultivation?"修行 "+palaceName(game.lab,homeData?.config)+"宫":
        "心法 "+(game.lab.minds.map(id=>homeData?.config.palaces.find(p=>p.id===id)?.name||id).join("／")||"无");
      if(hud.lastElementChild.textContent!==discipline)hud.lastElementChild.textContent=discipline;
      skills.forEach((skill,i)=>{
        const touch=document.querySelector(`[data-touch="${touchSkills[i]}"]`);
        setRecast(touch,slots[i].recastView);
        if(i===3 && touch) {
          const recall=game.skillCue?.(true)?.button;
          touch.setAttribute("aria-label",recall?"收剑":"终极技能");
          if(recall){touch.textContent="收 · 可收剑";return;}
        }
        if(touch && root.DaoBladeGoldBasics?.recast(game,i)) {
          const timing=slots[i].recastView;
          const label=timing?"可后撤 "+timing.left.toFixed(1)+"s":"可后撤";
          touch.setAttribute("aria-label",label);touch.textContent="撤 · "+label;return;
        }
        if(touch && i<3)touch.setAttribute("aria-label",skill?.name||"基础招式");
        if(touch)touch.textContent=(skill?.name||(locked?"待完成":"未装备"))
          +(i===3&&skill?` ${arrayStatus || p.swordMomentum+"/100"}`:p.skillCooldowns[i]>0?" "+p.skillCooldowns[i].toFixed(1)+"s":game.cultivation&&skill?" "+skill.cost+"气":"");
      });
    });
  }
  root.DaoBladeScene={home,battle, practiceCombat(game){
    const panel=document.getElementById("cultivation-practice-dialog");
    panel?.querySelectorAll("[data-practice-slot]").forEach(node=>{
      const view=root.DaoBladeGoldBasics?.recastView(game,Number(node.dataset.practiceSlot));
      setRecast(node,view);
      node.title=view?"可后撤 "+view.left.toFixed(1)+"s":"";
    });
  },palaceSelected(){document.body.classList.add("board-detail-open");},boardMode(value){document.body.classList.toggle("board-screen",value&&!!$("panel-journey").classList.contains("active"));if(value){$("village-window-title").textContent="本命剑培养";$("village-window-close").textContent="返回村落 · Esc";}},controlsChanged(){home(homeData);root.DaoBladeBagua?.openTab(document.body.classList.contains("board-screen")?"board":"training");}};
  document.addEventListener('keydown',event=>{if(event.code!=='Escape'||document.querySelector('dialog[open]')||document.body.classList.contains('village-window-open')||!$('panel-sanctuary').classList.contains('active'))return;event.preventDefault();openSettings();});
  document.addEventListener('keydown',event=>{if(event.code!=='Escape'||document.querySelector('dialog[open]')||!document.body.classList.contains('board-screen')||innerWidth>700)return;if(inspector.classList.contains('scene-guide-open'))inspector.classList.remove('scene-guide-open');else if(document.body.classList.contains('board-detail-open')&&!document.querySelector('.bagua-confirm')&&!document.querySelector('#bagua-slot-chooser'))document.body.classList.remove('board-detail-open');else return;event.preventDefault();event.stopImmediatePropagation();},true);
})(globalThis);
