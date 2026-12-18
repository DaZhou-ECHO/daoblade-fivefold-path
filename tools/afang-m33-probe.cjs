"use strict";
module.exports=async function checkContinuous({read,wait,call,enter,nativeShot,shot,mobile,url,pause,trialId}){
  const assert=require("node:assert/strict");
  const state={gates:[],shots:[],views:[]};
  await read(`window.m33=(()=>{
    const g=activeGame,p=g.player,a=g.afang;
    g.loop=()=>{};
    const check=(ok,msg)=>{if(!ok)throw Error(msg+": "+JSON.stringify([a.index,p.x,p.y,p.vx,g.cameraX]));};
    function tick(n=1,dt=1/60){for(let i=0;i<n;i++){g.advanceBattleFrame(dt);g.draw();}}
    function key(code,down,repeat=false){window.dispatchEvent(new KeyboardEvent(down?"keydown":"keyup",{code,repeat,cancelable:true}));}
    const ids=new Map();
    function touch(action,down){
      if(!ids.has(action))ids.set(action,100+ids.size);
      document.querySelector('[data-touch="'+action+'"]').dispatchEvent(new PointerEvent(down?"pointerdown":"pointerup",
        {pointerId:ids.get(action),button:0,pointerType:"touch",bubbles:true,cancelable:true}));
    }
    const dir=(v,down)=>${mobile}?touch(v>0?"right":"left",down):key(v>0?"KeyD":"KeyA",down);
    const jump=down=>${mobile}?touch("jump",down):key("Space",down);
    function stop(){dir(1,false);dir(-1,false);tick(20);}
    function walk(x){
      const sign=x>p.x?1:-1;
      dir(sign,true);
      for(let i=0;i<650&&sign*(x-p.x)>0;i++)tick();
      check(Math.abs(x-p.x)<4,"walk "+x);
    }
    function move(x){walk(x);stop();}
    function measure(){
      const {camera,w}=g.renderView;
      const pier=1002-camera;
      return {playerX:p.x,screenX:p.x+p.w/2-camera,cameraX:camera,pierX:pier>=0&&pier<=w?pier:null,
        w,foot:p.y+p.h,room:a.room.id,elapsed:g.elapsed,vx:p.vx};
    }
    g.draw();
    return {g,p,a,tick,check,key,touch,dir,jump,stop,walk,move,measure};
  })();true`);
  const run=code=>read(`(async()=>{const {g,p,a,tick,check,key,touch,dir,jump,stop,walk,move,measure}=m33;${code}})()`);
  async function capture(id){
    const metrics=await run("g.draw();return measure();");
    await nativeShot(id);
    state.shots.push({id,...metrics});
  }
  async function press(){
    if(mobile) {
      const [x,y,w]=await read(`(()=>{const r=document.querySelector('[data-touch="interact"]').getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2,r.width]})()`);
      assert(w>0);
      await call("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[{x,y}]});
      await call("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
    } else {
      await call("Input.dispatchKeyEvent",{type:"keyDown",code:"KeyF",key:"f",windowsVirtualKeyCode:70});
      await call("Input.dispatchKeyEvent",{type:"keyDown",code:"KeyF",key:"f",windowsVirtualKeyCode:70,autoRepeat:true});
      await call("Input.dispatchKeyEvent",{type:"keyUp",code:"KeyF",key:"f",windowsVirtualKeyCode:70});
    }
  }
  state.spawn=await run('check(p.x===96&&!g.trial&&!g.labRun,"isolated spawn");return measure();');
  for(const boundary of [600,1500,2100]){
    if(boundary===1500){
      state.bridge=await run(`
        function stand(x,foot){Object.assign(p,{x,y:foot-p.h,vx:0,vy:0,onGround:true,jumpCount:0});tick();}
        function land(x,foot,sign,platform){
          stand(x,foot);
          if(sign)dir(sign,true);
          jump(true);tick(3);check(!p.onGround,"jump start");
          for(let i=0;i<65&&!p.onGround;i++)tick();
          jump(false);if(sign)dir(sign,false);
          check(p.groundPlatform===platform,"platform "+platform);
        }
        land(622,474,1,"step-west");land(811,410,1,"upper-walk");
        stand(1040,344);
        key("KeyS",true);jump(true);tick(2);jump(false);key("KeyS",false);tick(55);
        check(p.groundPlatform==="floor","underpass upper deck");
        land(1430,474,0,"step-east");land(1450,410,-1,"upper-walk");
        stand(640,474);
        return true;
      `);
    }
    if(boundary===1500){
      await run("move(665);");await capture("r2-west");
      await run("move(1015);");await capture("r2-mid");
      await run("move(1385);");await capture("r2-east");
    }
    const item=await run(`
      dir(1,true);tick(250);
      const wall=${boundary}-p.w;
      check(p.x===wall&&!a.open,"closed wall");
      jump(true);tick(15);jump(false);check(p.x<=wall,"jump wall");
      key("ShiftLeft",true);tick(2);key("ShiftLeft",false);tick(30,.10);check(p.x<=wall,"dash wall");
      stop();
      if(p.groundPlatform==="step-east"){
        key("KeyS",true);jump(true);tick(2);jump(false);key("KeyS",false);tick(45);
      }
      check(p.onGround && a.atGate(p),"gate reach");
      return {boundary:${boundary},blockedX:p.x,index:a.index};
    `);
    await capture("gate-"+boundary+"-before");
    await run("dir(1,true);");
    await press();
    if(boundary===600 && url.includes("afang-test-gate")){
      await wait("!activeGame.afang.pendingGates.has(600)");
      state.missingGate=await run('check(a.open&&!a.passage,"missing gate opened");dir(1,true);tick(30);stop();check(p.x===562,"missing blocked");return true;');
      await call("Network.setBlockedURLs",{urls:[]});
      await press();
    }
    await wait("activeGame.afang.passage");
    await run(`check(p.x===${boundary}-p.w && a.index===${item.index},"interaction moved player");dir(1,true);
      for(let i=0;i<80&&p.x+p.w/2<${boundary};i++)tick();`);
    await capture("gate-"+boundary+"-middle");
    item.crossed=await run(`
      let oldX=p.x,jumpMax=0;
      for(let i=0;i<100&&p.x<${boundary}+35;i++){
        tick();
        jumpMax=Math.max(jumpMax,p.x-oldX);oldX=p.x;
        check(p.onGround && p.y+p.h===474 && g.keys.has("right"),"lost floor or input");
      }
      check(a.index===${item.index+1}&&p.x>=${boundary}+35&&jumpMax<4,"discontinuous crossing");
      return {x:p.x,dx:jumpMax,vx:p.vx};
    `);
    await capture("gate-"+boundary+"-after");
    item.back=await run(`stop();dir(-1,true);tick(75);dir(-1,false);
      check(p.x===${boundary}&&a.index===${item.index+1},"back door");return p.x;`);
    state.gates.push(item);
  }
  await run('move(2470);check(a.beginEncounter()&&!a.encounterLive,"reading ticket locked camera");key("KeyJ",true);tick();key("KeyJ",false);tick(45);');
  await capture("hall-explore");
  await run('move(2610);check(!a.encounterLive&&a.cameraBlend===0,"explore");');
  await capture("hall-explore-right");
  assert.notEqual(state.shots.at(-1).cameraX,state.shots.at(-2).cameraX);
  const wood=await run('check(a.state==="wood"&&!a.encounterLive,"wood");return measure();');
  if(!url.includes("graybox")){
    await call("Network.enable");
    await call("Network.setCacheDisabled",{cacheDisabled:true});
    await call("Network.setBlockedURLs",{urls:["*/hall-curtain-burnt.png"]});
    state.missingBurnt=await run('check(!await a.setState("burnt")&&a.state==="wood","missing burnt");return true;');
    await call("Network.setBlockedURLs",{urls:[]});
  }
  const clickTool=async id=>{
    const [x,y,hit]=await read(`(()=>{const button=document.getElementById(${JSON.stringify(id)});
      const rect=button.getBoundingClientRect();
      const x=rect.x+rect.width/2,y=rect.y+rect.height/2;
      return [x,y,document.elementFromPoint(x,y)===button];})()`);
    assert(hit,id+" covered");
    if(mobile){
      await call("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[{x,y}]});
      await call("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
    } else {
      await call("Input.dispatchMouseEvent",{type:"mousePressed",x,y,button:"left",clickCount:1});
      await call("Input.dispatchMouseEvent",{type:"mouseReleased",x,y,button:"left",clickCount:1});
    }
  };
  const switchHall=async value=>{
    await clickTool("afang-visual");
    await wait('activeGame.afang.state==='+JSON.stringify(value));
  };
  await switchHall("burnt");
  await capture("hall-burnt-explore");
  const burnt=state.shots.at(-1);
  assert.deepEqual([wood.playerX,wood.cameraX],[burnt.playerX,burnt.cameraX]);
  await switchHall("wood");
  function visible() {
    return `const camera=g.renderView.camera,width=g.renderView.w;
      for(const actor of [p,a.encounter.opponent]) {
        check(actor.x-camera>=12&&camera+width-actor.x-actor.w>=12,"camera excludes box");
        check(actor.y+g.renderView.y>=0 && actor.y+actor.h+g.renderView.y<=g.renderView.h,"vertical box");
      }`;
  }
  state.tickets=await run(`
    window.ticket=a.beginEncounter();
    const probe={x:2410,w:58,h:80,y:394};
    check(!a.startEncounter(Symbol(),p,probe)&&!a.completeEncounter(ticket),"invalid or premature callback");
    return true;
  `);
  const reduced=url.includes("afang-test-reduced");
  await clickTool("afang-encounter");
  if(reduced) {
    state.reduced=await run('check(a.encounterLive&&a.cameraBlend===1,"reduced start");tick();return true;');
  } else await run('check(a.encounterLive&&a.cameraBlend===0,"start jumped");const before=g.renderView.camera;tick(13);check(a.cameraBlend>.43&&a.cameraBlend<.53 && g.renderView.camera!==before,"not easing");');
  await capture("encounter-easing");
  state.pause=await run(`
    g.setPause(true);const before=JSON.stringify([a.cameraBlend,g.cameraX,a.encounter.opponent.x,p.x]);
    tick(60);
    check(g.pause&&JSON.stringify([a.cameraBlend,g.cameraX,a.encounter.opponent.x,p.x])===before,"pause advanced");
    g.setPause(false);tick(25);
    check(a.cameraBlend===1,"no lock");
    check(!a.startEncounter(ticket,p,{x:2800,w:58}),"duplicate start");
    return true;
  `);
  await capture("encounter-lock");
  await run(`
    const locked=g.renderView.camera;
    for(const sign of [-1,1]) {
      const actor=a.encounter.opponent;
      Object.assign(actor,{x:sign>0?2120:3060,vx:-sign*8000});
      p.hurt=.24;p.vx=sign*4500;
      dir(sign,true);
      for(let i=0;i<155;i++){tick();${visible()}}
      dir(sign,false);
      check(g.renderView.camera===locked,"lock moved");
      check(p.x=== (sign>0?3056-p.w:2144),"arena wall");
    }
  `);
  await capture("encounter-edges");
  await shot("encounter-ui");
  const sizes=mobile?[[844,390,2],[390,844,2]]:[[1920,800,1],[1280,725,2],[960,670,1]];
  for(const [width,height,dpr] of sizes) {
    await call("Emulation.setDeviceMetricsOverride",{width,height,deviceScaleFactor:dpr,mobile});
    await pause(130);
    const id="locked-"+width+"x"+height;
    const sample=await run(`tick(1);g.screenShake=.10;g.draw();${visible()}
      const data={...measure(),dpr:g.renderView.pixels};g.screenShake=0;return data;`);
    await nativeShot(id);
    state.views.push({id,...sample});
  }
  await switchHall("burnt");
  await capture("encounter-burnt");
  await clickTool("afang-encounter");
  state.release=await run(`
    check(!a.encounterLive && a.open && a.cameraBlend===${reduced?0:1} && !a.completeEncounter(ticket),"end event");
    tick(13);check(${reduced?"a.cameraBlend===0":"a.cameraBlend>.47&&a.cameraBlend<.57"},"release blend");
    tick(25);check(a.cameraBlend===0,"did not resume");
    return true;
  `);
  await run('dir(1,true);tick(90);dir(1,false);check(p.x+p.w===3100,"right wall");');
  await capture("burnt-right-wall");
  state.exit=await run('move(3040);check(Math.abs(p.x+p.w/2-3050)<3 && a.atGate(p),"3050 exit vicinity");return measure();');
  await press();
  await wait('!activeGame && document.getElementById("panel-sanctuary").classList.contains("active")');
  await enter();
  state.reentry=await read('activeGame.afang.index===0&&activeGame.afang.state==="wood"&&!activeGame.afang.completeEncounter(ticket)');
  state.fastPass=await read(`(async()=>{
    const g=activeGame,a=g.afang,p=g.player;
    g.loop=()=>{};
    const evidence=[];
    for(const [boundary,code] of [[600,"ShiftLeft"],[1500,"KeyE"]]){
      const tick=(n,dt=1/60)=>{for(let i=0;i<n;i++)g.advanceBattleFrame(dt);};
      await a.prepareGate(boundary);
      for(let i=0;!a.gateReady.has(boundary)&&i<100;i++)await new Promise(r=>setTimeout(r,25));
      Object.assign(p,{x:boundary-49,y:404,vx:0,vy:0,onGround:true,face:1});
      tick(1);
      if(!a.atGate(p))throw Error("fast gate setup");
      g.interactWorld();
      await a.prepareGate(boundary);
      if(!a.passage)throw Error("fast gate closed");
      window.dispatchEvent(new KeyboardEvent("keydown",{code,cancelable:true}));
      tick(1);
      const action=code==="KeyE"?p.basicAction?.skill.mechanic:p.dash>0;
      window.dispatchEvent(new KeyboardEvent("keyup",{code,cancelable:true}));
      tick(5,.1);
      if(!action || a.room.x!==boundary || p.x<=boundary)throw Error("fast gate crossing "+code+" x="+p.x);
      evidence.push({boundary,action,x:p.x});
    }
    return evidence;
  })()`);
  await read('activeGame.setPause(true);document.getElementById("quit-run").click();true');
  await wait('!activeGame');
  await enter();
  await read('activeGame.finish(false);true');
  await wait('!activeGame');
  await enter();
  await call("Page.reload",{});
  await wait('document.readyState==="complete" && typeof activeGame!=="undefined" && !activeGame');
  await wait('!document.getElementById("entry-guest").hidden');
  await read('document.getElementById("entry-guest").click();true');
  await wait('Boolean(document.querySelector("#save-selection .save-card button"))');
  await read('document.querySelector("#save-selection .save-card button").click();true');
  await wait('document.getElementById("entry-screen").hidden');
  state.trial=await read('(async()=>{const j=await (await DaoBladeSaves.fetch("/api/journey")).json();return j.state.active_trial?.id})()');
  assert.equal(state.trial,trialId);
  assert(state.reentry);
  return state;
};
