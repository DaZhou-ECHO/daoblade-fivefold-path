async function DaoBladeReadability060(h){
 const {$,check,until,pause,idle,proof}=h;
 $('.village-hud [data-go=atlas]').click();await idle();$('[data-realm=fire]').click();$('[data-enter-route=ridge]').click();await until(()=>activeGame?.journey,'readability battle');await idle();
 const g=activeGame;await g.worldArtReady;await until(()=>g.characterArt.status==='ready'&&g.fx.status==='ready'&&g.worldArtAssets.status==='ready','readability art');
 g.player.invuln=999;g.player.x=g.enemies[0].x-55;g.enemies[0].attackCd=0;g.enemies[0].engaged=true;
 for(let i=0;i<180&&g.enemies[0].attackState!=='windup';i++)g.update(1/120);
 const e=g.enemies[0];check(e.attackState==='windup','actual AI windup');g.setPause(true);g.enemyArt.sync(g.enemies,g.elapsed);
 const bounds={x:Math.round(e.x+e.w/2)-7,y:Math.round(e.y)-35,w:14,h:20},trace=[];
 for(let i=1;i<=48;i++)g.fx.push({battle_id:'stress060',sequence:i,type:'player_parried',element:'metal',position:[e.x+e.w/2,e.y+12]});g.fx.update(.07);check(g.fx.items.length===48,'effect cap stress');
 const originalFx=g.fx.draw.bind(g.fx),originalWarning=g.enemyArt.warning.bind(g.enemyArt);
 g.fx.draw=ctx=>{trace.push('fx');originalFx(ctx);ctx.fillStyle='#ffffff';ctx.fillRect(bounds.x,bounds.y,bounds.w,bounds.h);};
 g.enemyArt.warning=(ctx,state)=>{trace.push('warning');return originalWarning(ctx,state);};
 const before=JSON.stringify({player:g.player,enemies:g.enemies,shots:g.projectiles,time:g.elapsed});g.draw();
 check(JSON.stringify({player:g.player,enemies:g.enemies,shots:g.projectiles,time:g.elapsed})===before,'draw remains read only');
 check(trace.lastIndexOf('warning')>trace.lastIndexOf('fx'),'warnings after decoration');
 const view=g.renderView,scale=view.scale*view.pixels,pixel=g.ctx.getImageData(Math.round((bounds.x+3-view.camera)*scale),Math.round((bounds.y+3+view.y)*scale),1,1).data;
 check(Math.abs(pixel[0]-9)<3&&Math.abs(pixel[1]-20)<3&&Math.abs(pixel[2]-38)<3,'warning backplate survives opaque decoration');
 g.fx.draw=originalFx;g.enemyArt.warning=originalWarning;g.draw();window.__readabilityShots=[{name:'stress',png:g.canvas.toDataURL('image/png')}];
 $('#particles-toggle').checked=false;$('#particles-toggle').dispatchEvent(new Event('change'));
 $('#shake-toggle').checked=false;$('#shake-toggle').dispatchEvent(new Event('change'));$('#sound-toggle').checked=false;$('#sound-toggle').dispatchEvent(new Event('change'));
 $('#combat-text-toggle').checked=false;$('#combat-text-toggle').dispatchEvent(new Event('change'));
 check(g.fx.items.length===0&&g.particles.length===0,'decoration queues cleared');
 const p=g.player;Object.assign(p,{slash:.14,slashDuration:.28,combo:1,swordPose:null,hp:100,invuln:0});
 let arcs=0;const arc=g.ctx.arc.bind(g.ctx);g.ctx.arc=(...args)=>{arcs++;return arc(...args);};g.drawPlayer(g.ctx,p);check(arcs===0,'PNG Canvas trail disabled');
 const art=g.characterArt;g.characterArt=null;g.drawPlayer(g.ctx,p);check(arcs===0,'fallback Canvas trail disabled');g.characterArt=art;g.ctx.arc=arc;p.slash=0;
 g.draw();__readabilityShots.push({name:'disabled',png:g.canvas.toDataURL('image/png')});
 const timer=e.attackTimer,snapshot=JSON.stringify({player:g.player,enemies:g.enemies,time:g.elapsed});g.draw();g.draw();check(e.attackTimer===timer&&JSON.stringify({player:g.player,enemies:g.enemies,time:g.elapsed})===snapshot,'paused rendering does not advance attack');
 const phases={};g.setPause(false);g.player.invuln=999;
 for(const family of ['guard','special','ranged','boss']){
  const target=g.enemies.find(enemy=>DaoBladeEnemyArt.family(enemy)===family);check(target,'family exists '+family);
  Object.assign(g.player,{x:target.x-(family==='ranged'?180:65),y:g.floorY-g.player.h,vx:0,vy:0,onGround:true});g.cameraX=Math.max(0,g.player.x-300);
  target.attackState='idle';target.attackCd=0;target.engaged=true;const seen=new Set();
  for(let i=0;i<1200;i++){
   g.update(1/120);g.updateFeedback(1/120);g.enemyArt.sync(g.enemies,g.elapsed);
   const state=g.enemyArt.states.get(target.id);if(state.phase==='windup')seen.add('windup');if(state.action.endsWith('strike'))seen.add('strike');if(state.action.endsWith('recover'))seen.add('recover');
   if(seen.size===3)break;
  }
  check(seen.has('windup')&&seen.has('strike')&&seen.has('recover'),'actual phases '+family);phases[family]=[...seen];
 }
 g.setPause(true);proof.readability={stressEffects:48,opaqueOverlayBackplate:[...pixel],warningAboveFx:true,decorationDisabled:true,pngAndFallbackTrailsOff:true,pausedReadOnly:true,phases,qualification:'Protected scripted AI phase and synthetic worst-case overlay checks; not subjective readability or difficulty approval.'};
}
