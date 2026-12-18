// Run from cultivation071's real guest/sword-tree entry against an isolated database.
async function checkCultivation085({$,check,until,click,read,choose,request,journey,proof}) {
  const query=new URLSearchParams(location.search);
  const touch=query.get("basics")==="touch", ember=query.has("ember");
  const state=await read();
  const trails=query.has("trails"), flow=query.has("flow");
  const revision=trails?"blade_trails_v1":ember?"ember_motion_v1":undefined;
  check(state.compiled.gold_fire_basic_revision===revision,"combat revision mismatch");
  check(state.compiled.gold_fire_basic_profile==="gold_fire_basics_v2","085 compile missing");
  for (const name of ["炉火缠锋","旋锋震炉","惊鸿折锋"])
    check($("cultivation-tree").textContent.includes(name),"missing card "+name);

  if(touch) {
    // Supply only the unlock and a stationary opponent; controls deliver native touch.
    const {state:start}=await request("start",{realm_id:"fire",map_id:"ridge"});
    const maps=await (await fetch("/static/data/journey-maps-v2.json")).json();
    await request("settle",{trial_id:start.active_trial.id,win:true,
      defeated_ids:maps["fire:ridge"].required_ids,exit_id:maps["fire:ridge"].exit.id});
    await DaoBladeJourneyUI.load();
    await choose(0,"retreat_slash");
    await choose(2,"metal_thrust");
    await click("cultivation-save");
    await until(async()=>(await read()).compiled.skills[0]?.mechanic==="swallow_return","touch swapped slot");
    await DaoBladeJourneyUI.startMap("fire","ridge");
    const game=await until(()=>activeGame?.journey && activeGame,"touch formal game");
    if(ember) {
      check(game.frontDashOnly,"new trial must disable rear dodge");
      check(document.querySelector('[data-touch="dash_back"]').hidden,"rear dodge must be hidden");
    }
    const target=game.enemies[0];
    game.updateFireEnemy=()=>{};
    target.x=game.player.x+85;
    target.y=game.player.y;
    target.hp=target.maxHp=1000;
    const events=[];
    game.events.subscribe(e=>events.push(e));
    window.__cultivation085Touch={game,events};
    document.title="READY_TOUCH_085";
    proof.touch=await until(()=>window.__cultivation085TouchResult,"085 native touch");
    check(!proof.touch.error,proof.touch.error);
    return;
  }

  if(flow)check(state.compiled.normal_sword_profile==="qingfeng_v2","089 sword profile");
  const renderer=DaoBladeCharacterArt.renderer;
  await renderer.load();
  if(flow)proof.qingfengFlow=await checkQingfengFlow089(state.compiled,check);
  const original=window.DaoBladeCreateSwordPractice;
  let practice;
  window.DaoBladeCreateSwordPractice=(...args)=>(practice=original(...args));
  window.__cultivation085Shots=[];
  proof.demos={};
  const shot=(g,name)=>{
    g.draw();
    const zoom=document.createElement("canvas");
    zoom.width=g.canvas.width*2;zoom.height=g.canvas.height*2;
    const ctx=zoom.getContext("2d");
    ctx.imageSmoothingEnabled=false;
    ctx.drawImage(g.canvas,0,0,zoom.width,zoom.height);
    __cultivation085Shots.push({name,png:g.canvas.toDataURL("image/png")});
    __cultivation085Shots.push({name:name+"-zoom",png:zoom.toDataURL("image/png")});
  };
  try {
    for(const [index,id] of ["metal_thrust","fire_brand","retreat_slash"].entries()) {
      const card=document.querySelector('[data-cultivation-demo="'+id+'"]');
      card.click();
      await until(()=>practice && $("cultivation-practice-dialog").open && practice.player.onGround,id+" practice");
      const g=practice, events=[];
      g.events.subscribe(e=>events.push(e));
      const advance=g.advanceBattleFrame.bind(g);
      g.advanceBattleFrame=()=>{};
      const step=(count=1)=>{while(count--) advance(1/120);};
      const wait=(predicate,label)=>{
        for(let n=0;n<240;n++){if(predicate())return;step();}
        check(predicate(),label+" "+JSON.stringify(events.slice(-8)));
      };
      const pick=()=>document.querySelector('[data-practice-slot="'+index+'"]').click();
      pick();
      wait(()=>g.player.basicAction,id+" started");
      if(index===0){
        wait(()=>g.forgedEdge,"forge applied");
        if(ember){
          check(DaoBladeGoldBasics.bladeVfx(g)?.kind==="ignite","forge ignition");
          shot(g,"forge-ignite");
        }
        wait(()=>!g.player.basicAction,"forge recovery");
        if(ember){
          step(26);
          check(DaoBladeGoldBasics.bladeVfx(g)?.kind==="forge","persistent blade");
          const originalParticles=feedback.particles;
          try {feedback.particles=false;shot(g,"forge-idle");}
          finally {feedback.particles=originalParticles;}
        }
        for(let stage=1;stage<=4;stage++){
          wait(()=>!g.player.slash,"slash recovery");
          g.performAction("slash");
          wait(()=>g.player.qingfengStrike?.forgeId,"forge "+stage);
          check(g.player.qingfengStrike.stage===stage,"forge qingfeng "+stage);
          if(ember && stage===4) check(DaoBladeGoldBasics.bladeVfx(g)?.kind==="luoyue","finisher blade");
          if(trails)step(stage===4?8:5);
          shot(g,"forge-"+stage);
        }
        check(events.filter(e=>e.outcome==="forge_spent").length===4,"forge four iterations");
      }else if(index===1){
        for(const [phase,name] of [["rise","rise"],["dive","dive"],["landing_recovery","impact"]]){
          wait(()=>g.player.basicAction?.phase===phase,"slam "+phase);
          if(phase==="rise")step(19);
          if(phase==="dive")step(9);
          shot(g,"slam-"+name);
        }
        wait(()=>g.slamWave?.fired,"delayed fire burst");
        if(trails)step(6);
        shot(g,"slam-fire");
        check(events.some(e=>e.type==="enemy_hit" && e.phase==="slam") &&
          events.some(e=>e.type==="enemy_hit" && e.phase==="fire"),"two separate Chrome hits");
      }else{
        wait(()=>g.player.basicAction?.phase==="advance","thrust");
        step(3);shot(g,"swallow-thrust");
        wait(()=>g.basicRecast,"same slot ready");
        if(trails){
          check(g.player.skillCooldowns[index]===0,"cooldown must wait for retreat");
          check(document.querySelector('[data-practice-slot="'+index+'"]').classList.contains("skill-recast-ring"),
            "preview recast ring");
        }
        pick();wait(()=>g.player.basicAction?.phase==="retreat","recast from preview");
        step(6);shot(g,"swallow-retreat");
        wait(()=>g.basicFollow,"ground brake");
        g.performAction("slash");
        wait(()=>g.player.slashVariant==="swallow_follow" && DaoBladeController.phase(g.player)==="active","follow active");
        shot(g,"swallow-follow");
        check(events.some(e=>e.type==="enemy_hit" && e.skill_variant==="swallow_follow"),"retreat blade did not connect");
      }
      if(trails && index===0){
        wait(()=>!g.player.slash,"finisher settles");
        for(const [offset,enemy] of g.enemies.entries()) {
          enemy.x=g.player.x+g.player.w+100+offset*18;
          enemy.y=g.player.y;
        }
        for(let stage=0;stage<3;stage++){
          g.performAction("qi");
          wait(()=>g.projectiles.some(shot=>shot.stage===stage),"sword qi "+stage);
          shot(g,"wave-"+(stage+1));
          wait(()=>!g.trailQi.pose,"sword qi recovery");
          if(stage===2)shot(g,"wave-burst");
        }
        check(g.trailQi.charges===0,"three qi cells consumed");
        check(events.some(e=>e.outcome==="trail_qi_burst"),"third sword qi burst");
        g.player.face=-1;
        g.performAction("slash");
        wait(()=>g.bladeSamples.some(sample=>sample.id===g.player.attackId && sample.face===-1),"mirrored slice");
        step(6);shot(g,"forge-left");
      }
      const beforeDraw={events:events.length, hp:g.enemies.map(e=>e.hp), x:g.player.x, y:g.player.y,
        time:g.elapsed, qi:g.player.qi, charges:g.forgedEdge?.remaining};
      const artStatus=renderer.status;
      const particleStatus=feedback.particles;
      try {
        renderer.status="failed";
        feedback.particles=false;
        g.draw();g.draw();
      } finally {
        renderer.status=artStatus;
        feedback.particles=particleStatus;
      }
      check(events.length===beforeDraw.events && g.elapsed===beforeDraw.time &&
        g.player.x===beforeDraw.x && g.player.y===beforeDraw.y && g.player.qi===beforeDraw.qi &&
        g.forgedEdge?.remaining===beforeDraw.charges &&
        g.enemies.every((enemy,i)=>enemy.hp===beforeDraw.hp[i]),"draw fallback mutated combat");
      proof.paintFallback=(proof.paintFallback||0)+1;
      proof.demos[id]=events.filter(e=>e.skill_variant).map(e=>[e.type,e.phase,e.outcome,e.amount,e.cast_id]);
      await click("cultivation-practice-close");
      const after=await read();
      check(state.revision===after.revision,id+" preview rewrote save");
      practice=null;
    }
  }finally{
    window.DaoBladeCreateSwordPractice=original;
  }

  const localRandom=Math.random;
  const manualAdvance=BattleGame.prototype.advanceBattleFrame;
  // Own the simulation before the formal entry creates its first animation frame.
  BattleGame.prototype.advanceBattleFrame=function(dt){
    if(!this.journey)manualAdvance.call(this,dt);
  };
  try {
    proof.routes=[];
    let seed=20261202;
    Math.random=()=>{ seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296; };
    for(let run=1;run<=4;run++){
      const map=run===2?"hollow":"ridge";
      document.querySelector(".village-hud [data-go=atlas]").click();
      (await until(()=>document.querySelector("[data-realm=fire]"),"fire map")).click();
      (await until(()=>document.querySelector('[data-enter-route="'+map+'"]:not([disabled])'),"route "+map)).click();
      const game=await until(()=>activeGame?.journey && !activeGame.labPending && activeGame,"formal "+map);
      check(game.lab.gold_fire_basic_profile==="gold_fire_basics_v2" && game.labTrial.map_id===map,"frozen "+map);
      const progress={run,map,trial:game.labTrial.id};
      proof.routes.push(progress);
      check(game.elapsed===0,"formal battle advanced before scripted input");
      if(flow)check(game.lab.normal_sword_profile==="qingfeng_v2","089 frozen formal");
      const recorder=flow && run===1 ? flowRecorder089("formal") : null;
      await clearCultivationRoute071(game,until,check,progress,manualAdvance,recorder);
      await click("return-sanctuary");
      journey.click();
      await until(()=>$("cultivation-primary").getClientRects().length && !$("cultivation-primary").disabled,"board return");
      const data=await read();
      check(!data.state.active_trial && data.state.cultivation_v2.victories===Math.min(run,3),"actual wins");
      if(run===1) await choose(2,"retreat_slash");
      if(run===2){
        check(data.compiled.skills[1].fire_damage===15,"E growth");
        document.querySelector('[data-cultivation-enhancement="long"]').click();
      }
      if(run===3) await choose(3,"sword_ultimate");
      if(run<4) {
        await click("cultivation-save");
        await until(async()=>{
          const {compiled}=await read();
          return run===1? compiled.skills[2]?.mechanic==="swallow_return" :
            run===2? compiled.skills[0].reach_bonus===24 : compiled.skills[3]?.id==="sword_ultimate";
        },"saved milestone");
      }
    }
    check(proof.routes.at(-1).ultimateSpent && proof.routes.at(-1).hits.journey_sword_ultimate>0,
      "earned legacy ultimate did not hit");
    check($("runtime-error").hidden,"runtime error");
  } finally {
    BattleGame.prototype.advanceBattleFrame=manualAdvance;
    Math.random=localRandom;
  }
}
