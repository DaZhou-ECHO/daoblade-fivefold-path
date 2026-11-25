async function DaoBladeFallback059(h){
 const {$,check,until,pause,idle,proof}=h;
 $('.village-hud [data-go=atlas]').click();await idle();$('[data-realm=fire]').click();$('[data-enter-route=ridge]').click();await until(()=>activeGame?.journey,'fallback trial');await idle();
 const g=activeGame;await until(()=>g.characterArt.status==='ready'&&g.fx.status==='failed','real failed image loads');
 check(!g.characterArt.images['clip:slash1'],'single action image unavailable');
 g.player.invuln=20;g.player.x=550;g.player.face=1;const enemy=g.enemies[0],hp=enemy.hp;
 document.title='READY_FALLBACK_059';await until(()=>window.__fallback059Done,'fallback keyboard trigger');
 check(enemy.hp<hp,'attack still deals damage');check(g.particles.length>0,'local particle fallback visible');
 const frame=g.characterArt.frame(g.player);check(frame?.rig,'missing action uses program rig');g.draw();check($('#runtime-error').hidden,'fallback drawing no runtime error');
 proof.fallback={blocked:'all effect PNG + slash1 PNG, server503',effectsFailed:true,baseCharacterReady:true,rigFallback:true,actualDamage:true,particles:true};
}
