async function DaoBladeRealms059(h){
 const {$,check,until,pause,idle,proof}=h;proof.realmEncounters=[];window.__realmShots=[];
 for(const realm of ['fire','wood','earth','metal','water']){
  $('.village-hud [data-go=atlas]').click();await idle();$(`[data-realm=${realm}]`).click();$('[data-enter-route=ridge]').click();await until(()=>activeGame?.journey,'realm battle '+realm);await idle();
  const g=activeGame;await g.worldArtReady;await until(()=>g.fx.status==='ready'&&g.characterArt.status==='ready'&&g.worldArtAssets.status==='ready','realm art '+realm);
  const e=g.enemies[0],hp=e.hp;g.player.x=e.x-60;g.player.face=1;g.player.invuln=30;
  g.performAction('slash');for(let i=0;i<100&&e.hp===hp;i++){g.update(1/120);g.updateFeedback(1/120);}
  check(e.hp<hp,'representative real hit '+realm);check(g.fx.items.length>0,'impact atlas '+realm);
  g.setPause(true);g.enemyArt.sync(g.enemies,g.elapsed);g.draw();check($('#runtime-error').hidden,'readable render no error '+realm);
  const event=g.events.recent.findLast(v=>v.type==='enemy_hit'&&v.action_id==='slash');
  const expectedElement=g.qingfeng?'metal':g.stats.primary;
  check(event?.element===expectedElement,'actual attack element '+realm+' expected '+expectedElement);
  proof.realmEncounters.push({realm,damaged:true,impactAtlas:true,eventElement:event.element,enemyFamily:g.enemyArt.states.get(e.id)?.family,qualification:'Protected representative encounter render; not full realm completion.'});
  __realmShots.push({realm,png:g.canvas.toDataURL('image/png')});await DaoBladeJourneyUI.abandonTrial();$('#quit-run').click();await idle();
 }
}
