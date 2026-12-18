// Capture game-drawn frames in Chrome. The probe only drives input and the existing clock.
function flowRecorder089(name) {
  const frames=(window.__qingfeng089Frames ??= {})[name]=[];
  const canvas=document.createElement("canvas");
  canvas.width=480;
  canvas.height=292;
  const ctx=canvas.getContext("2d");
  ctx.imageSmoothingEnabled=false;
  return game=>{
    if(frames.length>=59)return;
    game.draw();
    const view=game.renderView, p=game.player;
    const scale=view ? view.scale*view.pixels : 1;
    const width=Math.min(game.canvas.width,320*scale), height=Math.min(game.canvas.height,195*scale);
    const x=Math.min(game.canvas.width-width,Math.max(0,(p.x+p.w/2-(view?.camera??game.cameraX))*scale-width/2));
    const y=Math.min(game.canvas.height-height,Math.max(0,(p.y+p.h+(view?.y??0))*scale-height*.77));
    ctx.drawImage(game.canvas,x,y,width,height,0,0,480,292);
    const strike=p.qingfengStrike;
    ctx.fillStyle="#101a23";ctx.fillRect(8,8,118,22);
    ctx.fillStyle="#faf2d5";ctx.font="12px monospace";
    ctx.fillText(strike ? ["照隙","回澜","起锋","淬锋落岳"][strike.stage-1] : "回架",16,23);
    frames.push(canvas.toDataURL("image/png"));
  };
}

async function checkQingfengFlow089(compiled,check) {
  const proof={};
  const savedParticles=feedback.particles, savedArt=DaoBladeCharacterArt.renderer.drawState,
    savedTrails=DaoBladeTrails.draw, savedRandom=Math.random;
  feedback.particles=false;
  DaoBladeTrails.draw=()=>{};
  DaoBladeCharacterArt.renderer.drawState=function(ctx,state,color,cosmetic,options){
    return savedArt.call(this,ctx,state,color,cosmetic,
      {...options,trails:false,structuredTrail:false,bladeVfx:null});
  };
  try{
    for(const [label,facing,stop] of [["right",1,4],["left",-1,4],["stop-2",1,2],["stop-3",1,3],["lit",1,4],["front",1,4],["bright",1,4]]){
      let seed=89;
      Math.random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
      const lit=["lit","front","bright"].includes(label);
      feedback.particles=lit ? true : false;
      if(lit){
        DaoBladeTrails.draw=savedTrails;
        DaoBladeCharacterArt.renderer.drawState=savedArt;
      }
      const game=DaoBladeCreateSwordPractice(compiled,document.createElement("canvas"),"pounce",
        {qingfengLayout:"near"});
      check(game.qingfengFlow,"capture must exercise the current Qingfeng profile");
      if(label==="bright"){game.sceneArt=null;game.realm={...game.realm,bg:["#a38170","#dbbda0"]};}
      if(!lit)game.enemies=[];
      else {
        game.enemies=game.enemies.slice(0,1);
        for(const enemy of game.enemies)enemy.x=game.player.x+125;
      }
      game.player.face=facing;
      const io=qingfengInput079(game), record=flowRecorder089(label), events=[];
      const release=game.events.subscribe(e=>events.push(e));
      try {
        let queued=0, frame=0, frontFollow=false;
        if(label==="front"){
          io.tap("ShiftLeft");
          for(let i=0;i<24 && !(game.player.dash>0 && game.player.dash<.08);i++){
            io.advance(1/120);
            if(i%4===0)record(game);
          }
        }
        const timeline=[];
        io.tap("KeyJ");
        for(let i=0;i<360;i++){
          const {player:p}=game, strike=p.qingfengStrike;
          if(strike?.stage===1 && p.slashVariant==="front_follow")frontFollow=true;
          if(strike && strike.stage<stop && strike.stage!==queued){
            const form=DaoBladeController.formFor(p);
            if(p.slashDuration-p.slash>=form.windup+form.active-.036){
              io.tap("KeyJ");
              queued=strike.stage;
            }
          }
          io.advance(1/120);
          if(i%4===0){
            const state=DaoBladeActions.createActionState(p);
            if(state.normal_sword?.flow){
              const frame=game.characterArt.frameFromState(state);
              check(frame?.imageKey?.startsWith("clip:qingfengFlow"),"capture must draw the current sprite");
            }
            record(game);
            timeline.push([game.elapsed,p.x,p.y,p.attackId]);
          }
          if(game.player.attackId>=stop && !game.player.slash && ++frame>17)break;
        }
        const cuts=events.filter(e=>e.type==="slash_started").map(e=>e.sword_form);
        check(cuts.join()===["zhaoxi","huilan","qifeng","luoyue"].slice(0,stop).join(),"089 motion sequence "+label);
        check(!game.player.slash,"089 returned to stance "+label);
        if(label==="front")check(frontFollow,"front dash moved before attack");
        proof[label]={cuts,facing,frames:window.__qingfeng089Frames[label].length,timeline,
          combat:events.filter(e=>["slash_started","enemy_hit"].includes(e.type))
            .map(({type,time,attack_id,sword_form,amount,position})=>({type,time,attack_id,sword_form,amount,position}))};
      }finally{
        release();io.release();game.destroy();
      }
    }
  }finally{
    Math.random=savedRandom;
    feedback.particles=savedParticles;
    DaoBladeCharacterArt.renderer.drawState=savedArt;
    DaoBladeTrails.draw=savedTrails;
  }
  return proof;
}
