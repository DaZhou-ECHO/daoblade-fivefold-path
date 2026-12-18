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
    const result=await call("Runtime.evaluate",{expression,userGesture:true,awaitPromise:true,returnByValue:true});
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
    await call("Emulation.setDeviceMetricsOverride",{width:Number(process.env.AF_WIDTH)||(mobile?390:1280),height:Number(process.env.AF_HEIGHT)||(mobile?844:720),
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
    if(record)await shot('entrance');
    await read('Math.random=(()=>{let n=106;return ()=>((n=Math.imul(1664525,n)+1013904223>>>0)/4294967296)})();document.querySelector("[data-village=afang]").click();document.querySelector("#village-choices button").click();');
    if(record)await shot('panel');
    if(process.env.AF_FAULT){
      await call('Network.enable');
      await call('Network.setBlockedURLs',{urls:['*/afang-cast/king.png']});
      await read('document.getElementById("afang-enter").click()');
      await wait('!document.getElementById("afang-enter").disabled && !activeGame && document.getElementById("afang-status").textContent.includes("无法进入")');
      await call('Network.setBlockedURLs',{urls:[]});
    }
    if(record)await read('feedback.sound=true');
    const loadStart=Date.now();
    await read('document.getElementById("afang-enter").click()');
    if(url.includes("graybox")){
      await wait("Boolean(activeGame?.afang)");
      if(!await read('activeGame.afang.preview && !activeGame.palace'))throw Error('debug preview');
      await read('activeGame.quit()');process.stdout.write('{"debug":true}');return;
    }
    await wait("Boolean(activeGame?.palace)");
    await read(`window.G=activeGame;G.loop=()=>{};window.P=G.player;window.R=G.palace;
    window.tick=n=>{for(let j=0;j<n;j++)G.advanceBattleFrame(1/60);G.draw()};
    tick(2)`);
    await nativeShot("start");
    const proof={loadMs:Date.now()-loadStart,missingAssetRecovered:!!process.env.AF_FAULT};
    if(mobile){
      const pt=await read(`(()=>{const b=document.querySelector('[data-touch=right]');b.scrollIntoView();const a=b.getBoundingClientRect();return {x:a.x+a.width/2,y:a.y+a.height/2}})()`);
      await call("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[pt]});
      proof.touch=await read('G.keys.has("right")');
      await call("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
      if(!proof.touch||await read('G.keys.has("right")'))throw Error('touch '+JSON.stringify(pt));
    }
    if(url.includes("reduced"))await read('feedback.particles=false');
    await call("HeapProfiler.collectGarbage");
    proof.initialHeap=(await call("Runtime.getHeapUsage")).usedSize;
    proof.pause=await read('G.setPause(true);window.hold=R.time;tick(12);G.setPause(false);R.time===window.hold');
    await read('window.frameCosts=[]');
    if(record){
     await read('AfangScore.preload()');
     proof.sound=await read('({voices:AfangScore.voices.size,state:AfangScore.ready()})');
     await read(`window.track=[];window.clockFrame=0;window.sequence=[];
       const cue=R.score.cue.bind(R.score),voice=R.score.voice.bind(R.score),normal=playBattleSound;
       R.score.cue=k=>{track.push([clockFrame,"score",k]);cue(k)};
       R.score.voice=(k,force)=>{const ok=voice(k,force);if(ok)track.push([clockFrame,"voice",k]);return ok};
       playBattleSound=e=>{track.push([clockFrame,"battle",e]);normal(e)};
       window.filmCanvas=document.createElement("canvas");filmCanvas.width=1280;filmCanvas.height=720;
       window.capture=()=>{
         const c=filmCanvas.getContext('2d');c.imageSmoothingEnabled=false;c.drawImage(G.canvas,0,0,1280,720);
         c.fillStyle='#1c1319dc';c.fillRect(0,0,1280,48);c.fillRect(0,680,1280,40);
         c.font='bold 18px Microsoft YaHei';c.fillStyle='#ffdda4';c.textAlign='left';
         c.fillText('阿房宫  /  '+G.afang.room.label+'    气血 '+Math.ceil(P.hp)+'    剑意 '+Math.round(P.qi),24,31);
         const b=R.boss;
         if(b&&!b.dead){
           c.fillText(b.name,522,31);c.fillStyle='#532c2a';c.fillRect(630,18,360,12);
           c.fillStyle='#e49e59';c.fillRect(630,18,360*b.hp/b.maxHp,12);
         }
         c.fillStyle='#ffdda4';c.fillText('107    '+(clockFrame/60).toFixed(2)+' s',1092,31);
         c.textAlign='center';c.fillText(R.objective(),640,707);
         if(R.time<R.captionEnd){c.strokeStyle='#20161a';c.lineWidth=4;c.strokeText(R.subtitle,640,119);c.fillText(R.subtitle,640,119)}
         sequence.push([clockFrame++,R.time,R.scene,b?.role,b?.move,b?.attackState,b?.hp,P.hp,P.x,R.practiceReady]);
         return new Promise(resolve=>filmCanvas.toBlob(resolve,'image/jpeg',.95));
       };true`);
    }
    const profile=async()=>read(`new Promise(resolve=>{
      let last,frames=[];
      const sample=t=>{
        if(last!==undefined)frames.push(t-last);
        last=t;G.draw();
        if(frames.length<90)requestAnimationFrame(sample);else resolve(frames);
      };requestAnimationFrame(sample)
    })`);
    if(process.env.AF_PROFILE)proof.empty=await profile();
    let count=0;
    for(let i=0;i<155;i++){
      const status=await read(`(()=>{
       window.film=[];
       for(let j=0;j<60&&!G.finished;j++){
        const enemies=G.enemies.filter(e=>!e.dead&&e.role!=='knot').sort((a,b)=>Math.abs(a.x-P.x)-Math.abs(b.x-P.x));
        const e=enemies[0], climb=e?.homeY===344&&P.y>350,dx=climb?830-P.x:e?e.x+e.w/2-P.x-19:500;
        G.keys.delete('left');G.keys.delete('right');
        if(Math.abs(dx)>(climb?14:59)||Math.sign(dx)!==P.face)G.keys.add(dx<0?'left':'right');
        if(e&&e.y+e.h<P.y+P.h-48&&(!climb||Math.abs(dx)<12)&&!(P.y===340&&P.x<873&&e.homeY===344)&&P.onGround&&(!climb||Math.abs(dx)<40))press('Space',true);if(P.vy>0&&G.keys.has('jump'))press('Space',false);
        const dodge=R.fire&&e?.attackState==='windup'&&e.attackTimer<.28&&['H1','H2','H3'].includes(e.move);if(dodge&&P.onGround)press('Space',true);const guard=!dodge&&!climb&&G.enemies.some(v=>!v.dead&&v.attackState==='windup'&&v.attackTimer<.1)||!climb&&R.shots.some(s=>Math.abs(s.x-P.x-19)<40);
        function press(code,down){const evt=new KeyboardEvent(down?'keydown':'keyup',{code});if(down)G.keyDown(evt);else G.keyUp(evt)}
        if(guard&&!G.keys.has('block'))press('KeyK',true);
        if(!guard&&G.keys.has('block'))press('KeyK',false);
        if(!climb&&!(e?.role==='archer'&&P.y>e.y+42)&&!guard&&j%9===0&&e&&!R.scene){
          const code=j===0?['KeyL','KeyQ','KeyR','KeyT','KeyE'][Math.floor(R.time)%5]:'KeyJ';
          G.keyDown(new KeyboardEvent('keydown',{code}));G.keyUp(new KeyboardEvent('keyup',{code}));
        }
        if(R.win&&P.x>2990){press('KeyF',true);press('KeyF',false)}
        G.advanceBattleFrame(1/60);
        if(${record}){
          G.draw();
          film.push(capture());
        }
       }
       const now=performance.now();G.draw();frameCosts.push(performance.now()-now);
       return [P.x,P.y,P.hp,R.wave,R.scene,G.enemies.map(e=>[e.role,e.hp,e.x,e.y]),R.time,G.finished,R.win,R.history.slice(-2)]
      })()`);
      if(record){
        count+=await read(`(async()=>{
          const form=new FormData(),frames=await Promise.all(window.film);
          frames.forEach((v,i)=>form.append('frames',v,String(${count}+i)));
          const res=await fetch('/_afang_audit_jpg',{method:'POST',headers:{'X-Afang-Capture':'local'},body:form});
          if(!res.ok)throw Error('frame transport '+res.status);
          return frames.length;
        })()`);
      }
      proof[i]=status;
      if(status[4]==="lesson"&&status[5].filter(e=>e[0]==="knot").length!==2)throw Error("missing control wheels");
      if(url.includes("test-gate")&&status[3]===2&&!proof.gate){
        proof.gate=await read('!G.afang.passage && G.afang.open && G.afang.bounds().end===600');
        if(!proof.gate)throw Error('missing passage not blocked');
        await call("Network.setBlockedURLs",{urls:[]});
        await wait('!G.afang.pendingGates.size');
        await read('G.afang.prepareGate(600)');
        await wait('G.afang.passage');
      }
      if(process.env.AF_PROFILE&&status[4]==="burn"&&!proof.battle)proof.battle=await profile();
      if(process.env.AF_RETRY&&await read("R.fire&&R.history.includes('H1')&&!(P.invuln>0||P.dash>0||R.scene)")){
        await read('if(!R.fire)throw Error("expected fire");G.damagePlayer(9999,800,"test","fall",{guardable:false})');
        await wait('!!document.querySelector(".afang-result")');
        await read('document.querySelector(".afang-result button").click()');
        await wait('activeGame!==G&&!!activeGame?.palace');
        proof.hallRetry=await read('activeGame.afang.index===3 && activeGame.afang.state==="wood" && !activeGame.palace.fire && !activeGame.palace.boss && !activeGame.projectiles.length && activeGame.player.hp===R.cp.resources.hp');
        if(!proof.hallRetry)throw Error('hall retry');
        await read('activeGame.quit()');process.stdout.write(JSON.stringify(proof));return;
      }
      if([1,7,12,16,23,31,42,53,60,79,81,85,88,93,100].includes(i)||status[4])await nativeShot('t'+i);
      if(status[7])break;
      if(status[4]==='intro'||i===3||i===33||i===80)await shot('screen'+i);
    }
    proof.costMs=await read('frameCosts');
    if(record){
      proof.frames=count;
      for(const what of ['track','sequence'])fs.writeFileSync(path.join(output,what+'.json'),JSON.stringify(await read('window.'+what)));
      // Re-schedule the same Web Audio cues on the fixed simulation clock.
      await read(`(async()=>{
        const ac=new OfflineAudioContext(1,48000*(5+Math.ceil(clockFrame/60)),48000),mix=AfangScore.mix(ac);
        let prev;
        for(const [frame,type,key] of track){
          const t=frame/60;
          if(type==='score')AfangScore.play(ac,mix,key,t);
          if(type==='voice'&&AfangScore.voices.has(key)){
            prev?.stop(t);prev=AfangScore.speak(ac,mix,key,t,AfangScore.voices.get(key));
          }
          if(type==='battle'){
            const proxy={state:'running',currentTime:t,destination:ac.destination,createGain:()=>ac.createGain(),createOscillator:()=>ac.createOscillator()};
            DaoBladeBattleAudio.createPlayer({createContext:()=>proxy,enabled:()=>true}).play(key);
          }
        }
        const data=(await ac.startRendering()).getChannelData(0);
        window.wav=new Uint8Array(data.buffer);
      })()`);
      const len=await read('wav.length'),dest=path.join(output,'mix.f32');
      fs.writeFileSync(dest,'');
      for(let offset=0;offset<len;offset+=49152){
        const block=await read('btoa(String.fromCharCode(...wav.subarray('+offset+','+(offset+49152)+')))');
        fs.appendFileSync(dest,Buffer.from(block,'base64'));
      }
    }
    proof.guard=await read('R.audit');
    proof.end=await read('({win:R.win,finished:G.finished,time:R.time,hits:R.hits,parries:R.parries,down:R.kills})');
    await shot('summary');
    if(proof.end.win&&proof.end.finished){
      await read('document.querySelector(".afang-result .dialog-actions button:last-child").click()');
      await wait('!activeGame && document.getElementById("panel-sanctuary").classList.contains("active")');
      await shot('village');
      proof.back=true;
    }
    if(!proof.back)throw Error('No clear: '+JSON.stringify(proof.end));
    proof.history=await read('R.history');
    proof.record=await read('AfangChallenge.record()');
    if(proof.record.wins!==1||proof.record.best<=0)throw Error('missing score');
    for(const key of ['G1','G2','G3','G4','G5','G6','intro','gift','burn','end']){
      if(proof.history.filter(x=>x===key).length!==1)throw Error(key);
    }
    await enter();
    await read('activeGame.loop=()=>{};activeGame.damagePlayer(9999,800,"test","fall",{guardable:false})');
    await wait('!!document.querySelector(".afang-result")');
    await read('window.lastRun=activeGame;document.querySelector(".afang-result button").click()');
    await wait('activeGame!==lastRun&&!!activeGame?.palace');
    proof.retry=await read('activeGame.player.hp>0&&activeGame.afang.index===0&&!activeGame.afang.encounterLive&&activeGame.afang.state==="wood"');
    await read('activeGame.quit()');
    await call("HeapProfiler.collectGarbage");
    proof.afterHeap=(await call("Runtime.getHeapUsage")).usedSize;
    if(!proof.retry||!proof.pause)throw Error('retry or pause');
    process.stdout.write(JSON.stringify(proof));
  }finally{ws.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1});
