async function DaoBladeObserveSlashFallback059(g, {check, until}) {
  const renderer = g.characterArt;
  const frameFromState = renderer.frameFromState;
  let sawFallback = false;
  renderer.frameFromState = function (state) {
    const frame = frameFromState.call(this, state);
    if (state?.action_id === 'slash' && state.combo === 1 && frame?.rig) sawFallback = true;
    return frame;
  };
  try {
    document.title = 'READY_FALLBACK_059';
    await until(() => window.__fallback059Done, 'native key completed during missing art');
    check(sawFallback, 'first slash rendered with program rig');
  } finally {
    renderer.frameFromState = frameFromState;
  }
}

async function DaoBladeFallback059(h){
 const {$,check,until,pause,idle,proof}=h;
 $('.village-hud [data-go=atlas]').click();await idle();$('[data-realm=fire]').click();$('[data-enter-route=ridge]').click();await until(()=>activeGame?.journey,'fallback trial');await idle();
 const g=activeGame;await until(()=>g.characterArt.status==='ready'&&g.fx.status==='failed','real failed image loads');
 const firstClip=g.qingfeng?'qingfeng1':g.goldAction?'goldSlash1':'slash1';
 check(!g.characterArt.images['clip:'+firstClip],'active first-cut image unavailable');
 g.player.invuln=20;g.player.x=550;g.player.face=1;const enemy=g.enemies[0],hp=enemy.hp;
 await DaoBladeObserveSlashFallback059(g,h);
 check(enemy.hp<hp,'attack still deals damage');check(g.particles.length>0,'local particle fallback visible');
 check($('#runtime-error').hidden,'fallback drawing no runtime error');
 proof.fallback={blocked:'all effect PNG + first-cut variants, server503',firstClip,effectsFailed:true,baseCharacterReady:true,rigFallback:true,actualDamage:true,particles:true};
}
