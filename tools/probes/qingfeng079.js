// Real browser canvas and normal input/simulation, with deterministic practice targets.
async function checkQingfeng079(compiled, check, until, click) {
  const $=id=>document.getElementById(id);
  await click("cultivation-practice");
  await until(()=>$("cultivation-practice-dialog").open,"qingfeng practice opened");
  const controls=$("cultivation-practice-controls");
  check(controls.querySelector("summary")?.textContent==="青锋四式剑谱","visible sword book");
  check(controls.querySelector("select")?.options.length===4,"all four practice targets");
  await click("cultivation-practice-close");
  await until(()=>!$("cultivation-practice-dialog").open,"practice closes");

  const shots=window.__qingfeng079Shots=[];
  const renderer=DaoBladeCharacterArt.renderer;
  await renderer.load();
  const make=async (layout="near",guide=false)=>{
    const canvas=document.createElement("canvas");
    const game=DaoBladeCreateSwordPractice(compiled,canvas,"pounce",
      {qingfeng:true,qingfengLayout:layout,qingfengGuide:guide});
    await game.fx?.load();
    const events=[];
    game.events.subscribe(event=>events.push(event));
    game.stats.crit=0;game.stats.qiRegen=0;
    return {game,canvas,events,io:qingfengInput079(game)};
  };
  const shot=(item,name)=>{
    if(innerWidth<900)return;
    item.game.draw();
    shots.push({name,png:item.canvas.toDataURL("image/png")});
  };
  const project=events=>events.filter(e=>e.sword_form).map(
    ({type,sword_form,finisher,target_id,amount,position})=>({type,sword_form,finisher,target_id,amount,position}));
  const run=async (decorative,capture)=>{
    const item=await make(), {game,events,io}=item;
    feedback.particles=decorative;
    io.tap("KeyJ");
    io.until(()=>game.player.qingfengStrike?.stage===1,"first strike");
    for(let stage=1;stage<=4;stage++){
      if(stage>1)io.next(stage);
      if(stage===4 && capture){
        io.until(()=>game.player.slashDuration-game.player.slash>=.124,"quench windup");
        shot(item,"quench-windup");
      }
      io.until(()=>DaoBladeController.phase(game.player)==="active","stage active "+stage);
      if(capture)shot(item,"form-"+stage);
    }
    io.until(()=>!game.player.slash,"all four recover");
    const report=project(events);
    check(report.filter(e=>e.type==="slash_started").map(e=>e.sword_form).join()==="zhaoxi,huilan,qifeng,luoyue",
      "four real consecutive cuts");
    check(report.some(e=>e.type==="enemy_hit"&&e.sword_form==="luoyue"&&e.finisher),"real heavy impact");
    check(!game.enemies.some(e=>e.labBurn),"finisher does not apply fire damage over time");
    game.destroy();
    return report;
  };
  const savedParticles=feedback.particles;
  let full;
  try {
    full=await run(true,true);
    check(JSON.stringify(full)===JSON.stringify(await run(false,false)),"decoration does not change resolution");
  } finally {feedback.particles=savedParticles;}

  const wall=await make("wall",true);
  wall.io.tap("KeyJ");
  wall.io.until(()=>DaoBladeController.phase(wall.game.player)==="active","wall active");
  shot(wall,"wall");
  wall.io.advance(.22);
  check(!wall.events.some(e=>e.type==="enemy_hit"),"wall blocks the target");
  wall.game.destroy();

  // The same four cuts without a contact prove that the windup and recovery remain visible.
  const miss=await make("near");
  miss.game.player.face=-1;
  miss.io.tap("KeyJ");
  miss.io.until(()=>miss.game.player.qingfengStrike?.stage===1,"mirror first");
  for(let stage=2;stage<=4;stage++)miss.io.next(stage);
  miss.io.until(()=>DaoBladeController.phase(miss.game.player)==="active","mirror release");
  shot(miss,"mirror-miss");
  miss.io.advance(.29);
  check(!miss.events.some(e=>e.type==="enemy_hit"),"mirrored whiff leaves targets alone");
  miss.game.destroy();

  const front=await make();
  front.io.tap("ShiftLeft");
  front.io.until(()=>front.game.player.dash>0 && front.game.player.dash<.08,"dash prebuffer");
  front.io.tap("KeyJ");
  front.io.until(()=>front.game.player.qingfengStrike?.stage===1,"front dash leads to qingfeng");
  check(front.game.player.slashVariant==="front_follow","front dash pose");
  front.io.next(2);
  front.game.destroy();
  const preview=innerWidth>=900 ? await qingfengPreview079(shots,check,until) : null;
  return {full,wallBlocked:true,mirrorMiss:true,frontThenSecond:true,decorationIndependent:true,preview};
}

function qingfengInput079(game) {
  const held=new Set();
  const down=code=>{
    if(held.has(code))return;
    game.keyDown(new KeyboardEvent("keydown",{code,cancelable:true}));
    held.add(code);
  };
  const up=code=>{
    if(!held.delete(code))return;
    game.keyUp(new KeyboardEvent("keyup",{code,cancelable:true}));
  };
  const tap=code=>{down(code);up(code);};
  // The normal requestAnimationFrame is bypassed only while the probe owns the clock.
  const clock=game.advanceBattleFrame.bind(game);
  const advance=seconds=>{
    for(let t=0;t<seconds-1e-8;t+=1/120)clock(Math.min(1/120,seconds-t));
  };
  const until=(predicate,label,limit=480)=>{
    for(let i=0;i<limit;i++){
      if(predicate())return;
      advance(1/120);
    }
    throw Error("青锋实测: "+label);
  };
  const next=stage=>{
    const p=game.player, form=DaoBladeController.formFor(p);
    until(()=>p.slashDuration-p.slash>=form.windup+form.active-.032-1e-8,"link window "+stage);
    tap("KeyJ");
    until(()=>p.qingfengStrike?.stage===stage,"next cut "+stage);
  };
  return {down,up,tap,advance,until,next,release:()=>{for(const code of held)up(code);}};
}


// No position, damage, or enemy-state writes. Use the first real defender on the fire route.
async function verifyQingfengFormal079(game, mode, check) {
  const io=qingfengInput079(game), advance=game.advanceBattleFrame;
  const events=[], unsubscribe=game.events.subscribe(event=>events.push(event)), p=game.player;
  game.advanceBattleFrame=()=>{};
  const snapshot=name=>{
    if(innerWidth<900)return;
    game.draw();
    window.__qingfeng079Shots.push({name:"formal-"+name,png:game.canvas.toDataURL("image/png")});
  };
  const target=game.enemies.find(enemy=>!enemy.optional);
  try {
    io.down("KeyD");
    io.until(()=>target.x-p.x<73,"approach real enemy",650);
    io.up("KeyD");
    io.down("KeyK");
    io.until(()=>target.attackState==="recover" && p.hurt===0 && p.counterWindow<=0,
      "wait for the enemy recovery "+mode,520);
    io.up("KeyK");
    const opening={enemy:target.id,phase:target.attackState,time:game.elapsed};
    events.length=0;
    io.tap("KeyJ");
    io.until(()=>p.qingfengStrike?.stage===1,"formal first "+mode);
    io.next(2);
    if(mode!=="guard")io.next(3);
    if(mode==="guard"){
      io.until(()=>DaoBladeController.phase(p)==="recovery","second recovery");
      io.down("KeyK");
      io.until(()=>p.blocking,"guard from second recovery");
      if (game.swordGuard) {
        check(events.some(event=>event.type==="action_cancelled" && event.phase==="recovery"),"second cut recovery cancelled into guard");
        io.until(()=>!p.guardAction,"single press finishes even with K held");
        io.up("KeyK");
        if (!events.some(event=>["player_blocked","player_parried"].includes(event.type))) {
          io.until(()=>target.attackState==="windup" && target.attackTimer<=.055 && !p.hurt && !p.invuln &&
            !(p.guardReadyAt>p.animTime),"re-arm guard near actual impact",720);
          io.tap("KeyK");
        }
      }
      io.until(()=>events.some(event=>["player_blocked","player_parried"].includes(event.type)),
        "real enemy attack defended",360);
      snapshot(mode);
      io.up("KeyK");
    }else if(mode==="dodge"){
      io.until(()=>DaoBladeController.phase(p)==="recovery","third recovery");
      io.tap("KeyC");
      io.until(()=>p.dash>0 && p.dashKind==="back","back dodge out of the third cut");
      io.advance(.04);
      snapshot(mode);
    }else{
      io.next(4);
      io.until(()=>events.some(event=>event.type==="enemy_hit" && event.sword_form==="luoyue"),
        "finisher connects with real enemy");
      snapshot(mode);
      io.until(()=>!p.slash,"finisher completed recovery");
    }
    const forms=events.filter(e=>e.type==="slash_started").map(e=>e.sword_form);
    check(forms.join()===({
      guard:"zhaoxi,huilan",dodge:"zhaoxi,huilan,qifeng",finisher:"zhaoxi,huilan,qifeng,luoyue",
    })[mode],"formal sequence "+mode);
    return {mode,opening,forms,events:events.filter(e=>e.sword_form||[
      "action_cancelled","player_blocked","player_parried","skill_detail"].includes(e.type)).map(
        ({type,action_id,sword_form,outcome,target_id,amount,time})=>({type,action_id,sword_form,outcome,target_id,amount,time}))};
  } finally {
    io.release();unsubscribe();game.advanceBattleFrame=advance;
  }
}


async function qingfengPreview079(shots,check,until) {
  const frame=document.createElement("iframe");
  frame.title="青锋四式逐帧验收";
  frame.src="/static/character-preview.html";
  frame.style.cssText="position:fixed;left:0;top:0;width:940px;height:640px;z-index:100;";
  document.body.append(frame);
  await until(()=>frame.contentDocument?.querySelector("#art-status")?.textContent.includes("本地 PNG 已就绪"),
    "qingfeng art preview ready");
  try {
    const doc=frame.contentDocument, win=frame.contentWindow, get=id=>doc.getElementById(id);
    const set=(id,value,event="change")=>{
      get(id).value=value;
      get(id).dispatchEvent(new win.Event(event,{bubbles:true}));
    };
    const source=get("art-canvas");
    const result=[];
    for(const [background,facing,expected] of [["paper",1,[222,212,184]],["metal",-1,[24,35,53]]]){
      set("art-background",background);
      set("art-facing",String(facing));
      get("art-trails").checked=false;
      const sheet=document.createElement("canvas");
      sheet.width=source.width;sheet.height=source.height;
      const out=sheet.getContext("2d");
      for(let index=0;index<4;index++){
        set("art-action","qingfeng"+(index+1));
        set("art-phase",["32","45","43","55"][index],"input");
        const wanted=[2,3,3,5][index], name=get("art-action").selectedOptions[0].textContent;
        await until(()=>get("art-status").dataset.frameIndex===String(wanted) &&
          get("art-status").textContent.includes(name),"art active frame "+index);
        const actual=Array.from(source.getContext("2d").getImageData(1,1,1,1).data).slice(0,3);
        check(actual.join()===expected.join(),"preview background and silhouette target");
        const x=(index%2)*sheet.width/2, y=Math.floor(index/2)*sheet.height/2;
        out.drawImage(source,x,y,sheet.width/2,sheet.height/2);
        out.font="15px sans-serif";
        out.fillStyle=background==="paper"?"#40394a":"#e4d5b2";
        out.fillText(["照隙","回澜","起锋","淬锋落岳"][index],x+24,y+49);
      }
      shots.push({name:background==="paper"?"preview-light":"preview-dark",png:sheet.toDataURL("image/png")});
      result.push({background,facing,steps:4,trails:false});
    }
    return result;
  } finally {frame.remove();}
}
