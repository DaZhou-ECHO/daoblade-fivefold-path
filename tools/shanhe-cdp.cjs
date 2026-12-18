// Drive isolated Chrome with exact viewport metrics; no external dependencies.
const fs=require('node:fs');
const [port,url,width,height,shot,dpr="1"]=process.argv.slice(2);
async function connect(debuggerUrl){
 const ws=new WebSocket(debuggerUrl);await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j;});
 let serial=0;
 const pending=new Map(), listeners=[];
 ws.onmessage=e=>{
  const message=JSON.parse(e.data);
  if(message.id&&pending.has(message.id)){
   const [resolve,reject]=pending.get(message.id);
   pending.delete(message.id);
   message.error ? reject(Error(message.error.message)) : resolve(message.result);
  }else if(message.method){
   for(const listener of listeners)listener(message);
  }
 };
 const call=(method,params={})=>new Promise((r,j)=>{
  const id=++serial;
  const timer=setTimeout(()=>{pending.delete(id);j(Error(method+' timed out'));},10000);
  pending.set(id,[value=>{clearTimeout(timer);r(value);},error=>{clearTimeout(timer);j(error);}]);
  ws.send(JSON.stringify({id,method,params}));
 });
 return {call, subscribe: listener=>listeners.push(listener), close: ()=>ws.close()};
}
(async()=>{
 const tabs=await (await fetch(`http://127.0.0.1:${port}/json`)).json();
 const tab=tabs.find(t=>t.type==='page');
 const page=await connect(tab.webSocketDebuggerUrl);
 const {call}=page;
 const pageURL = new URL(url);
 const screen = pageURL.searchParams.get('screen');
 const weak = screen === 'weak-network'
  ? await require('./probes/weak-network065.cjs').configure({call, pageURL, subscribe: page.subscribe})
  : null;
 const traceMode = screen === 'performance' && pageURL.searchParams.get('compositorTrace') === '1';
 let compositor;
 const touchMode = ['touch', 'cultivation-touch'].includes(screen) || pageURL.searchParams.get('basics') === 'touch';
 if (['assets', 'asset-recovery', 'world-scope'].includes(screen)) {
  await call('Network.enable');
  await call('Network.setCacheDisabled',{cacheDisabled:true});
 }
 await call('Emulation.setDeviceMetricsOverride',{width:+width,height:+height,deviceScaleFactor:+dpr,mobile:touchMode});
 if (touchMode) await call('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:2});
 await call('Page.navigate',{url});
 const pause=ms=>new Promise(r=>setTimeout(r,ms));
 const evaluate=async expression=>{const r=await call('Runtime.evaluate',{expression,returnByValue:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.text);return r.result.value;};
 const key=(code,value,vk,down)=>call('Input.dispatchKeyEvent',{type:down?'keyDown':'keyUp',code,key:value,windowsVirtualKeyCode:vk,nativeVirtualKeyCode:vk});
 let nativeSent=false,defeatSent=false,audioSent=false,fallbackSent=false,touchSent=false;
 async function nativeSequence(){
  await evaluate('window.__nativeProof={};window.__nativeStartX=__nativeGame.player.x;');
  await key('KeyD','d',68,true);await pause(230);await key('KeyD','d',68,false);
  await evaluate('__nativeProof.moved=__nativeGame.player.x>__nativeStartX+5');
  await key('Space',' ',32,true);await pause(65);await key('Space',' ',32,false);
  await evaluate('__nativeProof.jumped=!__nativeGame.player.onGround');
  await key('KeyJ','j',74,true);await pause(40);await key('KeyJ','j',74,false);
  await evaluate('__nativeProof.slashed=__nativeGame.player.slash>0');await pause(400);
  await evaluate('window.__nativeQi=__nativeGame.bladeTrails?__nativeGame.trailQi.charges:__nativeGame.player.qi');
  await key('KeyL','l',76,true);await pause(100);await key('KeyL','l',76,false);await pause(40);
  await evaluate('__nativeProof.qi=(__nativeGame.bladeTrails?__nativeGame.trailQi.charges:__nativeGame.player.qi)<__nativeQi');await pause(400);
  await key('KeyK','k',75,true);await pause(70);await evaluate('__nativeProof.blocked=__nativeGame.player.blocking');await key('KeyK','k',75,false);
  await key('Escape','Escape',27,true);await key('Escape','Escape',27,false);
  await evaluate('__nativeProof.paused=__nativeGame.pause;window.__nativeTime=__nativeGame.elapsed');await pause(120);
  await evaluate('__nativeProof.frozen=__nativeGame.elapsed===__nativeTime');
  await key('Escape','Escape',27,true);await key('Escape','Escape',27,false);await pause(60);
  await evaluate('__nativeProof.resumed=!__nativeGame.pause&&__nativeGame.elapsed>__nativeTime;window.__nativeInputDone=true');
 }
 let weakInputSent=false, weakReconnected=false;
 let title='';for(let i=0;i<1000;i++){
  await pause(100);try{title=await evaluate('document.title');}catch(error){if(/context.*destroyed|Cannot find context|Cannot find default execution context/i.test(error.message))continue;throw error;}
  if(traceMode&&title==='READY_COMPOSITOR_TRACE'&&!compositor){
   const version=await (await fetch(`http://127.0.0.1:${port}/json/version`)).json();
   const browser=await connect(version.webSocketDebuggerUrl);
   try{
    const {gpu}=await browser.call('SystemInfo.getInfo');
    compositor={chrome:version.Browser,devices:gpu.devices,featureStatus:gpu.featureStatus};
   }finally{browser.close();}
   await call('Page.bringToFront');
   await call('Emulation.setFocusEmulationEnabled',{enabled:true});
   await evaluate('window.__compositorTraceReady=true');
  }
  if(weak&&title==='READY_WEAK_INPUT_065'&&!weakInputSent){
   weakInputSent=true;
   await key('KeyD','d',68,true);await pause(120);
   await key('Space',' ',32,true);await pause(80);
   await key('Space',' ',32,false);await key('KeyD','d',68,false);
   await evaluate('window.__weak065Profile='+JSON.stringify(weak.profile));
  }
  if(weak&&title==='READY_WEAK_RECONNECT_065'&&!weakReconnected){
   weakReconnected=true;
   const before=await call('Page.captureScreenshot',{format:'png'});
   fs.writeFileSync(shot.replace(/\.png$/, '-interrupted.png'),Buffer.from(before.data,'base64'));
   const connection=await weak.reconnect();
   await evaluate('window.__weak065Connection='+JSON.stringify(connection));
  }
  if(title==='READY_TOUCH_061'&&!touchSent){
   touchSent=true;
   const probe=require('./probes/touch061.cjs');
   const result=await probe({call,evaluate,key,pause}).catch(error=>({error:error.message}));
   await evaluate('window.__touch061Result='+JSON.stringify(result));
  }
  if(title==='READY_TOUCH_085'&&!touchSent){
   touchSent=true;
   const result=await require('./probes/cultivation085-touch.cjs')({call,evaluate,pause}).catch(error=>({error:error.message}));
   await evaluate('window.__cultivation085TouchResult='+JSON.stringify(result));
  }
  if(title==='READY_TOUCH_071'&&!touchSent){
   touchSent=true;
   const probe=require('./probes/cultivation071-touch.cjs');
   const result=await probe({call,evaluate,key,pause}).catch(error=>({error:error.message}));
   await evaluate('window.__cultivationTouch071Result='+JSON.stringify(result));
  }
  if(title==='READY_058'&&!nativeSent){nativeSent=true;await nativeSequence();}
  if(title==='READY_DEFEAT_058'&&!defeatSent){
   defeatSent=true;await key('Escape','Escape',27,true);await key('Escape','Escape',27,false);
   await evaluate('window.__nativeDefeatProof={paused:__nativeGame.pause};window.__nativeDeathTime=__nativeGame.player.deathTime');await pause(150);
   await evaluate('__nativeDefeatProof.frozen=__nativeGame.player.deathTime===__nativeDeathTime');
   await key('Escape','Escape',27,true);await key('Escape','Escape',27,false);await pause(60);
   await evaluate('__nativeDefeatProof.resumed=!__nativeGame.pause&&__nativeGame.player.deathTime>__nativeDeathTime;window.__nativeDefeatDone=true');
  }
  if(title==='READY_AUDIO_059'&&!audioSent){
   audioSent=true;await key('KeyJ','j',74,true);await pause(50);await key('KeyJ','j',74,false);await pause(180);
   await evaluate('window.__audio059Done=true');
  }
  if(title==='READY_FALLBACK_059'&&!fallbackSent){
   fallbackSent=true;await key('KeyJ','j',74,true);await pause(50);await key('KeyJ','j',74,false);await pause(100);
   await evaluate('window.__fallback059Done=true');
  }
  if(/^(PASS|FAIL)_048/.test(title))break;
 }
 const metrics=(await call('Runtime.evaluate',{expression:'JSON.stringify({width:innerWidth,height:innerHeight,dpr:devicePixelRatio,proof:window.__shanheProof})',returnByValue:true})).result.value;
 const realmShots=await evaluate('window.__realmShots||[]');for(const s of realmShots){if(['fire','wood','earth','metal','water'].includes(s.realm)&&s.png.startsWith('data:image/png;base64,'))fs.writeFileSync(require('node:path').join(require('node:path').dirname(shot),'059-realm-'+s.realm+'.png'),Buffer.from(s.png.split(',')[1],'base64'));}
 const readabilityShots=await evaluate('window.__readabilityShots||[]');for(const s of readabilityShots){if(['stress','disabled'].includes(s.name)&&s.png.startsWith('data:image/png;base64,'))fs.writeFileSync(require('node:path').join(require('node:path').dirname(shot),'060-'+s.name+'.png'),Buffer.from(s.png.split(',')[1],'base64'));}
 const artShots=await evaluate('window.__audit066Shots||[]');
 for(const item of artShots){
  if(['character','effects','monsters','threat-active'].includes(item.name)&&item.png.startsWith('data:image/png;base64,'))
   fs.writeFileSync(require('node:path').join(require('node:path').dirname(shot),'066-'+item.name+'.png'),Buffer.from(item.png.split(',')[1],'base64'));
 }
 const woodFireShots=await evaluate('window.__woodFire070Shots||[]');
 for(const item of woodFireShots){
  if(['fire-wood-mark','fire-burning','wood-wood-mark','wood-burning'].includes(item.name)&&item.png.startsWith('data:image/png;base64,'))
   fs.writeFileSync(require('node:path').join(require('node:path').dirname(shot),'070-'+item.name+'.png'),Buffer.from(item.png.split(',')[1],'base64'));
 }
 const skillShots=await evaluate('window.__cultivation075Shots||[]');
 for(const item of skillShots){
  if(['metal_thrust','fire_brand','retreat_slash','sword_ultimate','thrust-long-left','array-ready'].includes(item.name)&&item.png.startsWith('data:image/png;base64,'))
   fs.writeFileSync(require('node:path').join(require('node:path').dirname(shot),(item.name==='thrust-long-left'?'076-':'075-')+item.name+'.png'),Buffer.from(item.png.split(',')[1],'base64'));
 }
 const goldShots=await evaluate('window.__goldActionShots||[]');
 for(const item of goldShots) {
  if(['back-dash','vulnerability','front-dash','lunge','finisher','fire-status'].includes(item.name)
    && item.png.startsWith('data:image/png;base64,'))
   fs.writeFileSync(require('node:path').join(require('node:path').dirname(shot),'078-'+item.name+'.png'),Buffer.from(item.png.split(',')[1],'base64'));
 }
 const qingfengShots=await evaluate('window.__qingfeng079Shots||[]');
 for(const item of qingfengShots) {
  if(/^(quench-windup|form-[1-4]|wall|mirror-miss|preview-(light|dark)|formal-(guard|dodge|finisher))$/.test(item.name)
    && item.png.startsWith('data:image/png;base64,'))
   fs.writeFileSync(require('node:path').join(require('node:path').dirname(shot),'079-'+item.name+'.png'),Buffer.from(item.png.split(',')[1],'base64'));
 }
 const basicsShots=await evaluate('window.__cultivation085Shots||[]');
 for(const item of basicsShots) if(/^(wave-([1-3]|burst)|forge-([1-4]|ignite|idle|left)|slam-(rise|dive|impact|fire)|swallow-(thrust|retreat|follow))(-zoom)?$/.test(item.name)
   && item.png.startsWith('data:image/png;base64,'))
  fs.writeFileSync(require('node:path').join(require('node:path').dirname(shot),'085-'+item.name+'.png'),Buffer.from(item.png.split(',')[1],'base64'));
 for(const item of basicsShots) if(/^092-(advance|fire|ash|edge|wheel|finisher|held-guard|plain-finisher|plain-fallback|plain-ash|r-thrust|r-retreat|r-skid|r-slam)$/.test(item.name)
   && item.png.startsWith('data:image/png;base64,'))
  fs.writeFileSync(require('node:path').join(require('node:path').dirname(shot),item.name+'.png'),Buffer.from(item.png.split(',')[1],'base64'));
 if(pageURL.searchParams.has('flow')){
  const clips=await evaluate('Object.entries(window.__qingfeng089Frames||{}).map(([key,frames])=>[key,frames.length])');
  const dirname=require('node:path').dirname(shot);
  for(const [key,count] of clips){
   if(!/^(right|left|stop-[23]|lit|front|bright|formal)$/.test(key)||count>59)continue;
   for(let i=0;i<count;i++){
    const png=await evaluate('window.__qingfeng089Frames['+JSON.stringify(key)+']['+i+']');
    fs.writeFileSync(require('node:path').join(dirname,'089-'+key+'-'+String(i).padStart(3,'0')+'.png'),
      Buffer.from(png.split(',')[1],'base64'));
   }
  }
 }
 const img=await call('Page.captureScreenshot',{format:'png'});fs.writeFileSync(shot,Buffer.from(img.data,'base64'));page.close();console.log(JSON.stringify({title,metrics,compositor}));process.exit(title==='PASS_048'?0:1);
})().catch(e=>{console.error(e);process.exit(1);});
