// Exercise the same controller and canvas with the archived and current art.
async function checkHeroFlow098(build, check) {
  const baselineURL = url => "/__098_baseline" + url;
  const oldGlobal = Object.create(globalThis);
  const script = await fetch(baselineURL("/static/js/character-art.js"));
  check(script.ok, "098 archived renderer missing");
  Function("globalThis", await script.text())(oldGlobal);
  const previous = new oldGlobal.DaoBladeCharacterArt.Renderer();
  const current = DaoBladeCharacterArt.renderer;
  const manifestResponse = await fetch(baselineURL("/static/sprites/player/manifest.json"));
  check(manifestResponse.ok, "098 archived player manifest missing");
  const m = await manifestResponse.json();
  const backedImages = new Set(Object.values({...m.animations, ...m.clips}).map(spec => spec.src));
  class ArchivedImage extends Image {
    set src(url) { super.src = backedImages.has(url) ? baselineURL(url) : url; }
    get src() { return super.src; }
  }
  const models = await Promise.all([
    previous.load(() => Promise.resolve(new Response(JSON.stringify(m))), ArchivedImage), current.load(),
  ]);
  check(models.every(Boolean), "098 player packs unavailable");

  const scenes = [
    {id:"fire", realm:"fire", face:1, move:true, guard:true, capture:"formal-finisher"},
    {id:"wood", realm:"wood", face:-1, quiet:true, miss:true, capture:"preview-dark"},
    {id:"buff", realm:"fire", face:1, forge:true, capture:"quench-windup"},
    {id:"short", realm:"wood", face:1, stop:2, guard:true, capture:"formal-guard"},
    {id:"late", realm:"fire", face:-1, late:true, turn:true, capture:"form-3"},
    {id:"air", realm:"wood", face:1, onlyMotion:true},
    {id:"dash", realm:"fire", face:1, dash:true, stop:2},
  ];
  const saved = {random:Math.random, particles:feedback.particles, tails:DaoBladeTrails.draw,
    forge:DaoBladeGoldBasics.draw};
  const results={};
  window.__qingfeng079Shots=[];
  try {
    for (const scene of scenes) {
      const before=await run(scene,previous);
      const after=await run(scene,current);
      check(JSON.stringify(before.facts)===JSON.stringify(after.facts),"098 combat parity failed in "+scene.id);
      if(scene.capture) {
        check(before.image && after.image,"098 comparison frame missing in "+scene.id);
        const comparison=document.createElement("canvas");
        comparison.width=964;
        comparison.height=292;
        const ctx=comparison.getContext("2d");
        ctx.imageSmoothingEnabled=false;
        ctx.fillStyle="#19272e";
        ctx.fillRect(0,0,964,292);
        ctx.drawImage(before.image,0,22);
        ctx.drawImage(after.image,484,22);
        ctx.fillStyle="#eddfbd";
        ctx.font="14px sans-serif";
        ctx.fillText("097",10,16);
        ctx.fillText("098",494,16);
        window.__qingfeng079Shots.push({name:scene.capture,png:comparison.toDataURL("image/png")});
      }
      results[scene.id]={...after.facts, poses:after.poses};
    }
  } finally {
    Math.random=saved.random;
    feedback.particles=saved.particles;
    DaoBladeTrails.draw=saved.tails;
    DaoBladeGoldBasics.draw=saved.forge;
  }
  return results;

  async function run(scene,renderer) {
    let seed=398;
    Math.random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
    const compiled={...build,cosmetic:"azure"};
    const canvas=document.createElement("canvas");
    const game=scene.realm==="fire"
      ? DaoBladeCreateSwordPractice(compiled,canvas,"pounce",{qingfengLayout:"near"})
      : new BattleGame("wood",{practice:true,swordPractice:true,labCompiled:compiled,canvas});
    check(game.qingfengForging && game.heldSwordGuard,"098 incorrect frozen actions");
    game.characterArt=renderer;
    await game.worldArtReady;
    await game.fx.load();
    game.hazards=[];
    game.skillDemo=true;
    const p=game.player;
    p.x=scene.realm==="wood"?614:360;
    p.y=game.floorY-p.h;
    p.face=scene.face;
    game.enemies=scene.miss || scene.onlyMotion ? [] : [
      game.enemy("dummy","形影试剑桩",p.x+scene.face*(scene.move?114:88),99999),
    ];
    game.stats.crit=0;
    game.stats.qiRegen=0;
    const states=[], events=[], labels=[], actions=new Set();
    const unsubscribe=game.events.subscribe(event=>{
      const {type,time,attack_id,action_id,phase,sword_form,amount,target_id,outcome,finisher}=event;
      const position=type==="enemy_hit"?event.position:null;
      events.push({type,time,attack_id,action_id,phase,sword_form,amount,target_id,outcome,finisher,position});
    });
    const step=game.advanceBattleFrame.bind(game);
    game.advanceBattleFrame=()=>{};
    const held=new Set();
    const key=(code,down)=>{
      if(down)held.add(code);
      else held.delete(code);
      const event=new KeyboardEvent(down?"keydown":"keyup",{code,cancelable:true});
      if(down)game.keyDown(event);else game.keyUp(event);
    };
    const tap=code=>{key(code,true);key(code,false);};
    const draw=renderer.drawState;
    feedback.particles=!scene.quiet;
    DaoBladeTrails.draw=scene.quiet?()=>{}:saved.tails;
    DaoBladeGoldBasics.draw=scene.quiet?()=>{}:saved.forge;
    if(scene.quiet) renderer.drawState=function(ctx,state,color,cosmetic,options){
      return draw.call(this,ctx,state,color,cosmetic,
        {...options,trails:false,structuredTrail:false,bladeVfx:null});
    };
    let image;
    function picture() {
      game.draw();
      const view=game.renderView;
      const scale=view ? view.scale*view.pixels : 1;
      const width=Math.min(canvas.width,240*scale),height=Math.min(canvas.height,135*scale);
      const x=Math.min(canvas.width-width,Math.max(0,(p.x+p.w/2-(view?.camera??game.cameraX))*scale-width*.49));
      const y=Math.min(canvas.height-height,Math.max(0,(p.y+p.h+(view?.y??0))*scale-height*.85));
      const picture=document.createElement("canvas");
      picture.width=480;
      picture.height=270;
      const ctx=picture.getContext("2d");
      ctx.imageSmoothingEnabled=false;
      ctx.drawImage(canvas,x,y,width,height,0,0,480,270);
      return picture;
    }
    function advance(n=1) {
      for(let i=0;i<n;i++) {
        step(1/120);
        const skill=DaoBladeGoldBasics.view(game) || DaoBladeTrails.view(game);
        const state=DaoBladeActions.createActionState(p,skill);
        actions.add(state.action_id);
        const pose=renderer.frameFromState(state);
        check(Boolean(pose),"098 renderer lost a body frame");
        const label=(pose.imageKey||pose.action)+":"+pose.index;
        if(label!==labels.at(-1))labels.push(label);
        states.push([game.elapsed,p.x,p.y,p.vx,p.vy,p.hp,p.qi,p.slash,p.attackId,p.combo,state.phase,
          state.facing,p.guardAction?.kind??null,p.dashCharges,p.skillCooldowns.slice(),
          game.forgedEdge?.remaining??0,game.enemies.map(e=>[e.id,e.hp,e.x,e.y]),
          p.qingfengStrike && state.phase==="active"?DaoBladeController.swordRegions(p,game.platforms):[]]);
        const normal=state.normal_sword;
        if (!image && (
          scene.guard && scene.stop===2 && state.action_id==="swordGuard" && pose.index===2 ||
          scene.forge && normal?.stage===4 && state.phase==="active" && pose.index===6 ||
          scene.late && normal?.stage===4 && normal.from_ready && pose.index===2 ||
          (!scene.forge && !scene.guard || scene.move) && normal?.stage===4 && state.phase==="active" && pose.index===5
        )) image=picture();
      }
    }
    const until=(predicate, label)=>{
      for(let i=0;i<300;i++){
        if(predicate())return;
        advance();
      }
      throw Error("098 "+scene.id+" "+label+" "+JSON.stringify(events.slice(-4)));
    };
    try {
      advance(12);
      if(scene.onlyMotion) {
        tap("Space");until(()=>!p.onGround&&p.vy<0,"jump");advance(25);
        until(()=>p.onGround,"land");
        game.damagePlayer(8,p.x+80,"environment","098-probe",{guardable:false});
        until(()=>p.hurt>0,"hurt");
        advance(8);
        check(["idle","jump","fall","hurt"].every(action=>actions.has(action)),"098 motion regression incomplete");
      } else {
        if(scene.forge) {
          tap("KeyQ");
          until(()=>game.forgedEdge?.remaining===4,"forge edge activated");
          advance(18);
        }
        if(scene.move) {
          key("KeyD",true);
          until(()=>p.vx>70,"start moving");
          advance(12);
        }
        if(scene.dash) {
          tap("ShiftLeft");
          until(()=>p.dash>0&&p.dash<.08,"front dodge active");
        }
        tap("KeyJ");
        until(()=>p.qingfengStrike?.stage===1,"first cut");
        if(scene.move)key("KeyD",false);
        const last=scene.stop??4;
        for(let i=2;i<=last;i++) {
          const form=DaoBladeController.formFor(p);
          if(scene.late&&i===4) {
            until(()=>!p.slash,"third returns to ready");
            advance(4);
            if(scene.turn)key("KeyD",true);
          } else {
            until(()=>p.slashDuration-p.slash>=form.windup+form.active-.032,"input follow window");
          }
          tap("KeyJ");
          until(()=>p.qingfengStrike?.stage===i,"next cut "+i);
          if(scene.turn&&i===4)key("KeyD",false);
        }
        if(scene.guard) {
          if(scene.stop===2)until(()=>DaoBladeController.phase(p)==="recovery","recovery cancel");
          else until(()=>!p.slash,"fourth recovers");
          key("KeyK",true);
          until(()=>p.guardAction?.kind==="ready","held guard");
          advance(36);
          key("KeyK",false);
        } else until(()=>!p.slash,"return to ready");
        advance(10);
        check(events.filter(e=>e.type==="slash_started").length===last,"098 cut sequence count");
        if(scene.miss)check(!events.some(e=>e.type==="enemy_hit"),"098 unexpected hit");
        if(scene.id==="fire"||scene.forge)check(events.some(e=>e.type==="enemy_hit"&&e.finisher===true&&e.sword_form==="luoyue"),
          "098 expected heavy hit");
        if(scene.forge) check(events.filter(e=>e.outcome==="forge_spent").map(e=>e.amount).join()==="3,2,1,0","098 forge layer count");
        if(scene.late) check(labels.some(v=>v.startsWith("clip:qingfengFlow4ForgingReady:")),"098 ready variant absent");
        if(scene.dash) check(labels.some(v=>v.startsWith("clip:qingfengFlowLunge:")),"098 lunge variant absent");
      }
      return {facts:{states,events},poses:labels,image};
    } finally {
      for(const code of held)key(code,false);
      renderer.drawState=draw;
      unsubscribe();
      game.destroy();
    }
  }
}

