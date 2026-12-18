"use strict";
const fs=require("node:fs");
const path=require("node:path");
const [port,url,output,mobileFlag,recordFlag,trialId]=process.argv.slice(2);
const mobile=mobileFlag==="1", record=recordFlag==="1";
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));

async function main(){
  const origin="http://127.0.0.1:"+port;
  const [tab]=await (await fetch(origin+"/json")).json();
  const ws=new WebSocket(tab.webSocketDebuggerUrl);
  await new Promise((ok,fail)=>{ws.onopen=ok;ws.onerror=fail;});
  let id=0;
  const pending=new Map();
  ws.onmessage=({data})=>{
    const reply=JSON.parse(data), target=pending.get(reply.id);
    if(!target)return;
    pending.delete(reply.id);
    if(reply.error)target.reject(Error(JSON.stringify(reply.error)));
    else target.resolve(reply.result);
  };
  const call=(method,params={})=>new Promise((resolve,reject)=>{
    const serial=++id;pending.set(serial,{resolve,reject});
    ws.send(JSON.stringify({id:serial,method,params}));
  });
  const read=async expression=>{
    const result=await call("Runtime.evaluate",{expression,awaitPromise:true,returnByValue:true});
    if(result.exceptionDetails)throw Error(result.result?.description || result.exceptionDetails.text);
    return result.result.value;
  };
  const wait=async expression=>{
    for(let i=0;i<100;i++){
      if(await read(expression))return;
      await pause(50);
    }
    throw Error("Timed out: "+expression+" "+await read('document.getElementById("afang-status")?.textContent'));
  };
  const enter=async()=>{
    await read('document.getElementById("village-menu-toggle").click();document.getElementById("afang-open").click();document.getElementById("afang-enter").click();');
    await wait("Boolean(activeGame?.afang)");
  };
  const nativeShot=async name=>{
    const png=await read('activeGame.canvas.toDataURL("image/png").split(",")[1]');
    fs.writeFileSync(path.join(output,name+".png"),Buffer.from(png,"base64"));
  };
  const shot=async name=>{
    await read('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))');
    const png=await call("Page.captureScreenshot",{format:"png",fromSurface:true});
    fs.writeFileSync(path.join(output,name+".png"),Buffer.from(png.data,"base64"));
  };

  try{
    await call("Emulation.setDeviceMetricsOverride",{width:mobile?390:960,height:mobile?844:670,
      deviceScaleFactor:mobile?2:1,mobile});
    if(mobile)await call("Emulation.setTouchEmulationEnabled",{enabled:true,maxTouchPoints:2});
    if (url.includes("afang-test-gate")) {
      await call("Network.enable");
      await call("Network.setBlockedURLs",{urls:["*/west-passage-front.png"]});
    }
    if(url.includes("afang-test-reduced")) await call("Emulation.setEmulatedMedia",{features:[{name:"prefers-reduced-motion",value:"reduce"}]});
    await call("Page.navigate",{url});
    await wait('document.readyState==="complete"');
    await wait('!document.getElementById("entry-guest").hidden');
    await read('document.getElementById("entry-guest").click()');
    await wait('Boolean(document.querySelector("#save-selection .save-card button"))');
    await read('document.querySelector("#save-selection .save-card button").click()');
    await wait('document.getElementById("entry-screen").hidden && document.getElementById("panel-sanctuary").classList.contains("active")');
    await enter();
    if(await read("typeof activeGame.afang.afterMovement==='function'")){
      const continuous=await require("./afang-m33-probe.cjs")({read,wait,call,enter,nativeShot,shot,mobile,url,pause,trialId});
      process.stdout.write(JSON.stringify(continuous));
      return;
    }

    const proof=await read(`(async()=>{
      const g=activeGame, p=g.player;
      g.loop=()=>{};
      const assert=(ok,msg)=>{if(!ok)throw Error(msg+" x="+p.x+" y="+p.y+" support="+p.groundPlatform);};
      function tick(n=1){for(let i=0;i<n;i++)g.advanceBattleFrame(1/60);}
      function key(code,down){window.dispatchEvent(new KeyboardEvent(down?"keydown":"keyup",{code,cancelable:true}));}
      function touch(action,down){
        const btn=document.querySelector('[data-touch="'+action+'"]');
        btn.dispatchEvent(new PointerEvent(down?"pointerdown":"pointerup",{pointerId:24,button:0,pointerType:"touch",bubbles:true,cancelable:true}));
      }
      const snap=()=>[p.x,p.y,g.cameraX,JSON.stringify(g.platforms)];
      function stand(x, foot=474){p.x=x;p.y=foot-p.h;p.vx=0;p.vy=0;p.onGround=true;p.jumpCount=0;tick(1);}
      function walkTo(x) {
        const code=x>p.x?"KeyD":"KeyA";
        const control=down=>${mobile}?touch(code==="KeyD"?"right":"left",down):key(code,down);
        control(true);
        for(let i=0;i<1300&&Math.abs(p.x-x)>4;i++)tick();
        control(false);
        assert(Math.abs(p.x-x)<=4,"walking path failed");
      }
      function jumpTo(x,foot,move,platform){
        stand(x,foot);key(move,true);key("Space",true);
        tick(3);assert(!p.onGround,"jump did not leave ground");
        for(let i=0;i<70&&!p.onGround;i++)tick();
        key("Space",false);key(move,false);
        assert(p.groundPlatform===platform,"landing failed: "+platform);
        return Math.round(p.x);
      }
      assert(p.x===96&&!g.trial&&!g.labRun&&g.enemies.length===0&&g.combatVersion===3,"isolated spawn");
      if(${mobile}){
        const position=p.x;
        touch("right",true);tick(28);touch("right",false);
        assert(p.x>position+60,"touch movement");
        touch("jump",true);tick(6);touch("jump",false);
        assert(!p.onGround,"touch jump");
        tick(50);
      }
      window.sampleAfang={g,p,tick,stand,touch,key,assert,jumpTo,walkTo,snap};
      return {mobile:${mobile},rooms:!!g.afang.room};
    })()`);
    await pause(420);
    async function sample(name,x,camera){
      proof[name]=await read(`(async()=>{
        const {g,p,stand}=sampleAfang;
        stand(${x});p.face=1;g.cameraX=${camera};g.draw();
        const times=[],intervals=[];let last=0;
        for(let i=0;i<45;i++){
          const frame=await new Promise(requestAnimationFrame);
          if(last)intervals.push(frame-last);last=frame;
          const now=performance.now();g.draw();times.push(performance.now()-now);
        }
        times.sort((a,b)=>a-b);intervals.sort((a,b)=>a-b);
        return {x:p.x,y:p.y,camera:g.renderView.camera,w:g.canvas.width,h:g.canvas.height,drawMs:[times[22],times[42]],rafMs:[intervals[22],intervals[41]]};
      })()`);
      await nativeShot(name);
    }
    if(!proof.rooms){
      await sample("west",640,570);
      await sample("mid",1030,570);
      await sample("east",1410,570);
      await sample("wood",2540,2120);
    await shot("wood-ui");
      await read('activeGame.afang.setState("burnt")');
      await sample("burnt",2540,2120);
    await shot("burnt-ui");
      process.stdout.write(JSON.stringify(proof));return;
    }
    const run=code=>read("(async()=>{const {g,p,tick,stand,touch,key,assert,jumpTo,walkTo,snap}=sampleAfang,a=g.afang;"+code+"})()");
    const press=async (down,repeat=false)=>{
      if(mobile) return run('touch("interact",'+down+')');
      await call("Input.dispatchKeyEvent",{type:down?"keyDown":"keyUp",code:"KeyF",key:"f",windowsVirtualKeyCode:70,autoRepeat:repeat});
    };
    const gate=async index=>{
      await run('tick(80);walkTo(a.room.gateX-19);tick(4);assert(a.index==='+index+'&&!a.open,"gate not locked");');
      if(mobile) {
        const target=await read('(()=>{const b=document.querySelector(\'[data-touch="interact"]\');const r=b.getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2,r.width,r.height];})()');
        if(!target[2])throw Error("hidden touch action");
        await call("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[{x:target[0],y:target[1]}]});
        await call("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
      } else {
        await press(true);await press(true,true);
      }
      await run('assert(a.index==='+index+'&&a.open,"repeat gate");');
      await press(false);await press(true);await press(false);
      if(index<3)await run('assert(a.index==='+ (index+1)+'&&p.x===a.room.spawnX,"wrong room");tick(15);');
    };
    const metrics=async(width,height,deviceScaleFactor)=>{
      await call("Emulation.setDeviceMetricsOverride",{width,height,deviceScaleFactor,mobile});
      await pause(130);
      return run("g.screenShake=.08;g.draw();g.screenShake=0;const v=g.renderView;assert(Math.abs(v.camera-a.camera(g.cameraX,v.w))<=.5,'viewport');return [v.w,v.h,v.camera,v.pixels];");
    };
    async function matrix(label){
      if(url.includes("graybox"))return;
      const sizes=mobile?[[844,390,2],[390,844,2]]:[[1920,800,1],[1280,720,2],[960,670,1]];
      for(const [w,h,dpr] of sizes){
        const name=label+"-"+w+"x"+h;
        proof[name]=await metrics(w,h,dpr);
        await nativeShot(name);
      }
    }
    await matrix("palace");
    proof.borders=await run(`
      const cases=[];
      const check=()=>assert(p.x>=a.room.x&&p.x+p.w<=a.room.end,"outside");
      for(const dir of [-1,1]){
        const move=dir>0?"KeyD":"KeyA";
        for(const c of ["Space","ShiftLeft","KeyE"]){
          tick(400);stand(dir>0?530:35);p.face=dir;
          key(move,true);key(c,true);tick(2);key(c,false);
          const active=c==="KeyE"?p.basicAction?.skill?.mechanic:c==="Space"?!p.onGround:p.dash>0;
          assert(active,"not active "+c);
          for(let n=0;n<70;n++){tick();check();}
          key(move,false);cases.push([dir,c,active,p.x]);
        }
        p.hurt=.15;p.vx=dir*1500;tick(14);check();
        p.x=dir*5000;tick();check();
      }
      p.x=NaN;tick();check();
      assert(!a.completeRoom("stage",a.ticket)&&!a.completeEncounter(a.ticket),"early");
      g.setPause(true);const pos=p.x;tick(10);assert(g.pause&&p.x===pos,"pause");g.setPause(false);
      return cases;
    `);
    await gate(0);
    proof.bridge=await run(`
      const west=jumpTo(620,474,"KeyD","step-west");
      const westDeck=jumpTo(810,410,"KeyD","upper-walk");
      const east=jumpTo(1430,474,"Space","step-east");
      const eastDeck=jumpTo(1450,410,"KeyA","upper-walk");
      stand(1030,344);key("KeyS",true);key("Space",true);tick(2);key("Space",false);key("KeyS",false);tick(60);
      assert(p.groundPlatform==="floor","drop");
      stand(640);walkTo(1410);assert(p.groundPlatform==="floor","underpass");
      return {west,westDeck,east,eastDeck,drop:true,underpass:true};
    `);
    await sample("west",640,570);await sample("mid",1030,570);await sample("east",1410,570);
    await matrix("bridge");
    await gate(1);await matrix("stage");await gate(2);
    proof.enclosure=await run(`
      assert(a.inHall && a.beginEncounter() && !a.completeEncounter(Symbol()),"encounter token");
      const boss={x:2600,w:128,vx:0};
      for(const v of [-180,3200,-4200,180]){
        boss.vx=v;boss.x+=v*5;a.constrain(boss);
        assert(boss.x>=2100&&boss.x+boss.w<=3100&&boss.vx===0,"boss boundary");
      }
      return true;
    `);
    await sample("wood",2540,2120);
    await shot("wood-ui");
    if(!url.includes("graybox")){
      await call("Network.enable");await call("Network.setCacheDisabled",{cacheDisabled:true});
      await call("Network.setBlockedURLs",{urls:["*/static/sprites/afang-v1/hall-curtain-burnt.png"]});
      proof.missing=await run('assert(!await a.setState("burnt")&&a.state==="wood","missing art");return true;');
      await call("Network.setBlockedURLs",{urls:[]});
    }
    proof.toggle=await run(`
      const old=JSON.stringify(snap()),btn=document.getElementById("afang-visual");
      assert(!btn.hidden,"invisible toggle");
      btn.click();
      for(let n=0;n<140&&a.state!=="burnt";n++)await new Promise(r=>setTimeout(r,25));
      assert(a.state==="burnt"&&old===JSON.stringify(snap()),"visual toggle geometry");
      return true;
    `);
    await sample("burnt",2540,2120);
    await shot("burnt-ui");
    await run('key("KeyQ",true);tick();key("KeyQ",false);tick(22);key("KeyJ",true);tick();key("KeyJ",false);tick(3);g.draw();assert(g.forgedEdge && p.slash>0,"Q slash");');
    await nativeShot("attack");
    await run("tick(90);stand(3062);g.cameraX=2140;");
    await matrix("burnt-right");
    await gate(3);
    await wait('!activeGame && document.getElementById("panel-sanctuary").classList.contains("active")');
    await enter();
    proof.reentry=await read('activeGame.afang.state==="wood"&&activeGame.player.x===96');
    if(record){
      await read('activeGame.loop=()=>{}');
      await pause(350);
      proof.video=await read(`(async()=>{
        const g=activeGame,p=g.player,a=g.afang;
        const log=[];
        let count=0,batch=new FormData();
        function key(code,down){
          window.dispatchEvent(new KeyboardEvent(down?"keydown":"keyup",{code,cancelable:true}));
          log.push([count,code,down,p.x,p.y,a.room.id,a.state]);
        }
        async function flush(){
          const reply=await fetch("/_afang_sample_frames",{method:"POST",body:batch});
          if(!reply.ok)throw Error("Recording failed");
          batch=new FormData();
        }
        async function frames(n){
          for(let i=0;i<n;i++){
            g.advanceBattleFrame(1/60);
            g.draw();
            const png=await new Promise(ok=>g.canvas.toBlob(ok,"image/png"));
            batch.append("frames",png,String(count++).padStart(5,"0"));
            if(count%12===0)await flush();
          }
        }
        async function walk(x){
          key("KeyD",true);
          for(let i=0;i<350&&p.x<x;i++)await frames(1);
          key("KeyD",false);
          if(p.x<x)throw Error("Blocked "+p.x+" to "+x);
        }
        async function tap(code,n=1){key(code,true);await frames(n);key(code,false);}
        async function gate(index){
          await walk(a.room.gateX-24);await frames(15);
          await tap("KeyF");await frames(22);await tap("KeyF");await frames(25);
          if(a.index!==index)throw Error("gate "+index+" x="+p.x+" y="+p.y);
        }
        await frames(28);await gate(1);
        const bridge=count;
        key("KeyD",true);await tap("Space",39);
        if(p.groundPlatform!=="step-west")throw Error("west landing "+p.x);
        while(p.x<810)await frames(1);
        await tap("Space",39);
        if(p.groundPlatform!=="upper-walk")throw Error("upper landing "+p.x);
        await frames(61);key("KeyD",false);await frames(25);
        key("KeyS",true);await tap("Space",2);key("KeyS",false);await frames(38);
        if(p.groundPlatform!=="floor")throw Error("drop");
        await tap("KeyJ");await frames(31);await gate(2);
        await gate(3);const wood=count;
        await walk(2540);await frames(40);await tap("KeyQ");await frames(24);
        await tap("KeyJ");await frames(48);
        const burnt=count;
        document.getElementById("afang-visual").click();
        for(let i=0;i<150&&a.state!=="burnt";i++)await new Promise(r=>setTimeout(r,25));
        if(a.state!=="burnt")throw Error("preview");
        await frames(70);
        const slam=count;await tap("KeyR");await frames(90);
        const impacts=g.events.recent.filter(e=>["slam_land","slam_fire"].includes(e.outcome));
        if(impacts.length!==2||impacts[0].cast_id!==impacts[1].cast_id)throw Error("slam sequence");
        await walk(3010);await frames(22);await tap("KeyF");await frames(35);
        if(count%12)await flush();
        return {count,bridge,wood,burnt,slam,impacts,log};
      })()`);
    }
    await read('activeGame.setPause(true);document.getElementById("quit-run").click()');
    await wait('!activeGame');
    await enter();
    await read('activeGame.finish(false)');
    await wait('!activeGame');
    await enter();
    await call("Page.reload",{});
    await wait('document.readyState==="complete" && typeof activeGame!=="undefined" && !activeGame');
    proof.reload=true;
    await wait('!document.getElementById("entry-guest").hidden');
    await read('document.getElementById("entry-guest").click()');
    await wait('Boolean(document.querySelector("#save-selection .save-card button"))');
    await read('document.querySelector("#save-selection .save-card button").click()');
    await wait('document.getElementById("entry-screen").hidden');
    proof.trial=await read('(async()=>{const j=await (await DaoBladeSaves.fetch("/api/journey")).json();return j.state.active_trial?.id})()');
    if(proof.trial!==trialId||!proof.reentry)throw Error("trial or reentry verification failed");
    process.stdout.write(JSON.stringify(proof));
  }finally{ws.close();}
}
main().catch(error=>{console.error(error);process.exitCode=1;});
