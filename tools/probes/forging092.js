async function checkForging092({$, check, until, click, read, choose, request, proof}) {
  const state = await read();
  const rotatingSlam=new URLSearchParams(location.search).has("rotating-slam");
  const revision=rotatingSlam?"forge_crossing_slam_v1":"forge_crossing_v1";
  check(state.compiled.gold_fire_basic_revision===revision, "new revision not served");
  check($("cultivation-tree").textContent.includes("惊雷回焰"), "new card missing");
  if(rotatingSlam) check($("cultivation-tree").textContent.includes("旋锋震炉"), "R card missing");
  const renderer=DaoBladeCharacterArt.renderer;
  await renderer.load();
  for(const clip of ["qingfengFlow4Forging","closeGuardRiposte","thunderCrossAdvance","thunderCrossRetreat"])
    check(Boolean(renderer.images["clip:"+clip]), "missing "+clip);

  window.__cultivation085Shots=[];
  const shot=(game,name)=>{
    game.draw();
    __cultivation085Shots.push({name:"092-"+name,png:game.canvas.toDataURL("image/png")});
  };
  const realPractice=window.DaoBladeCreateSwordPractice;
  let practice;
  window.DaoBladeCreateSwordPractice=(...args)=>(practice=realPractice(...args));
  try {
    document.querySelector('[data-cultivation-demo="fire_brand"]').click();
    await until(()=>practice && $("cultivation-practice-dialog").open, "crossing practice");
    const g=practice, records=[];
    g.events.subscribe(event=>records.push(event));
    const advance=g.advanceBattleFrame.bind(g);
    g.advanceBattleFrame=()=>{};
    g.enemies=[];
    const step=(n=1)=>{while(n-->0)advance(1/120);};
    const pick=()=>document.querySelector('[data-practice-slot="1"]').click();
    const wait=(predicate,label)=>{
      for(let n=0;n<220;n++){if(predicate())return;step();}
      check(false,label+" "+JSON.stringify(records.slice(-8)));
    };
    pick();wait(()=>g.player.basicAction?.phase==="advance","first dash");
    step(6);shot(g,"advance");
    wait(()=>DaoBladeGoldBasics.recast(g,1),"miss must permit recast");
    pick();wait(()=>records.some(e=>e.phase==="thunder_fire"),"second cut did not release");
    step(8);shot(g,"fire");
    step(25);shot(g,"ash");
    check(records.filter(e=>e.type==="skill_released"&&e.phase==="thunder_fire").length===1,"duplicate fire");
    proof.crossing=records.filter(e=>e.type==="skill_released" || e.outcome==="thunder_recast_ready");
    await click("cultivation-practice-close");
    check((await read()).revision===state.revision,"practice changed save");
    document.querySelector('[data-cultivation-demo="metal_thrust"]').click();
    await until(()=>practice && practice!==g && $("cultivation-practice-dialog").open, "forge practice");
    const forge=practice, forgeRecords=[];
    forge.events.subscribe(event=>forgeRecords.push(event));
    forge.enemies=[];
    const stepForge=forge.advanceBattleFrame.bind(forge);
    forge.advanceBattleFrame=()=>{};
    const steps=n=>{while(n-->0)stepForge(1/120);};
    document.querySelector('[data-practice-slot="0"]').click();
    steps(35);
    check(forge.forgedEdge?.remaining===4,"forge did not apply");
    shot(forge,"edge");
    for(const wait of [25,29,37]){forge.performAction("slash");steps(wait);}
    forge.performAction("slash");
    steps(25);
    check(forge.player.qingfengStrike?.form?.id==="luoyue","fourth stance unavailable");
    shot(forge,"wheel");
    steps(15);shot(forge,"finisher");
    check(forgeRecords.filter(e=>e.outcome==="forge_spent").map(e=>e.amount).join(",")==="3,2,1,0","forge charges");
    proof.forge=forgeRecords.filter(e=>e.outcome==="forge_spent");
    steps(90);
    const observed=()=>{
      const p=forge.player;
      return JSON.stringify([forge.elapsed,p.x,p.y,p.qi,p.skillCooldowns,p.attackId,p.slash,
        forgeRecords.length,forge.enemies.map(e=>[e.id,e.hp,e.x,e.y])]);
    };
    for(const wait of [25,29,37]){forge.performAction("slash");steps(wait);}
    forge.performAction("slash");steps(39);
    check(forge.player.qingfengStrike?.stage===4 && !forge.player.qingfengStrike.forgeFireShare,"normal fourth missing");
    check(forge.forgingEffects.filter(e=>e.kind==="luoyue").length===1,"unbuffed fire arc missing or duplicated");
    const beforeDraw=observed();
    await forge.fx.load();
    shot(forge,"plain-finisher");forge.draw();
    const ember=forge.fx.images["qingfeng-ember"];
    delete forge.fx.images["qingfeng-ember"];
    shot(forge,"plain-fallback");
    if(ember)forge.fx.images["qingfeng-ember"]=ember;
    check(observed()===beforeDraw,"effect rendering mutated gameplay");
    steps(23);shot(forge,"plain-ash");

    await click("cultivation-practice-close");
    if(!rotatingSlam){
      document.querySelector('[data-cultivation-demo="retreat_slash"]').click();
      await until(()=>practice && practice!==forge && $("cultivation-practice-dialog").open,"swallow practice");
      const swallow=practice, events=[];
      swallow.events.subscribe(event=>events.push(event));
      const simulate=swallow.advanceBattleFrame.bind(swallow);
      swallow.advanceBattleFrame=()=>{};
      const slot=swallow.lab.skills.findIndex(skill=>skill?.mechanic==="swallow_return");
      const button=()=>document.querySelector('[data-practice-slot="'+slot+'"]').click();
      const waitR=(predicate,label)=>{
        for(let i=0;i<215;i++){if(predicate())return;simulate(1/120);}
        check(false,label+" "+JSON.stringify(events.slice(-3)));
      };
      await swallow.fx.load();
      check(Boolean(swallow.fx.images["qingfeng-fire-hit"]),"new atlas missing");
      const target=swallow.enemies[0];
      target.x=swallow.player.x+155;
      target.y=swallow.player.y;
      swallow.enemies=[target];
      button();
      waitR(()=>swallow.swallowTrails?.some(mark=>mark.phase==="advance"),"no thrust trail");
      shot(swallow,"r-thrust");
      waitR(()=>DaoBladeGoldBasics.recast(swallow,slot),"no recast");
      button();
      waitR(()=>swallow.swallowTrails?.some(mark=>mark.phase==="retreat"),"no retreat trail");
      shot(swallow,"r-retreat");
      waitR(()=>Boolean(swallow.swallowSkid),"no live brake");
      for(let i=0;i<5;i++)simulate(1/120);
      shot(swallow,"r-skid");
      proof.swallow=events;
      await click("cultivation-practice-close");
    }
  } finally {
    window.DaoBladeCreateSwordPractice=realPractice;
  }
  if(rotatingSlam){
    // Isolated fixture: unlock the third slot through the real settlement endpoint.
    const {state:start}=await request("start",{realm_id:"fire",map_id:"ridge"});
    const maps=await (await fetch("/static/data/journey-maps-v2.json")).json();
    const map=maps["fire:ridge"];
    await request("settle",{trial_id:start.active_trial.id,win:true,defeated_ids:map.required_ids,exit_id:map.exit.id});
    await DaoBladeJourneyUI.load();
    await choose(2,"retreat_slash");
    await click("cultivation-save");
    await until(async()=>(await read()).compiled.skills[2]?.mechanic==="leap_slam","equipped slam");
  }
  await DaoBladeJourneyUI.startMap("fire","ridge");
  const formal=await until(()=>activeGame?.journey && activeGame,"new formal game");
  const frozen=await read();
  check(frozen.trial_compiled.gold_fire_basic_revision===revision &&
    frozen.trial_compiled.normal_sword_profile==="qingfeng_v3" && formal.heldSwordGuard,"formal frozen profiles");
  const input=(type,code)=>window.dispatchEvent(new KeyboardEvent(type,{code,bubbles:true,cancelable:true}));
  input("keydown","KeyK");
  await until(()=>formal.player.guardAction?.kind==="ready" &&
    formal.player.animTime-formal.player.guardAction.started>.26,"held guard did not persist");
  shot(formal,"held-guard");
  input("keyup","KeyK");
  await until(()=>!formal.player.guardAction,"guard did not release");
  if(rotatingSlam){
    const events=[];
    formal.events.subscribe(event=>events.push(event));
    const target=formal.enemy("dummy","测试木桩",formal.player.x+56,1000);
    formal.enemies=[target];
    input("keydown","KeyR");
    await until(()=>events.some(e=>e.outcome==="slam_land"),"R did not land");
    input("keyup","KeyR");
    await until(()=>events.some(e=>e.outcome==="slam_fire"),"R delayed fire missing");
    const hits=events.filter(e=>e.type==="enemy_hit" && e.skill_variant==="leap_slam");
    check(hits.map(e=>e.phase).join(",")==="slam,fire","R hits must be gold then fire");
    check(events.every(e=>!["swallow_hit","swallow_recast_ready"].includes(e.outcome)),"R still uses thrust");
    check(frozen.trial_compiled.skills[1].mechanic==="thunder_cross" &&
      frozen.trial_compiled.skills[2].mechanic==="leap_slam","wrong skills frozen");
    proof.slam=events.filter(e=>e.skill_variant==="leap_slam");
    shot(formal,"r-slam");
  }
  proof.frozen={revision:frozen.trial_compiled.gold_fire_basic_revision,
    normal:frozen.trial_compiled.normal_sword_profile,guard:frozen.trial_compiled.sword_guard_profile};
}
