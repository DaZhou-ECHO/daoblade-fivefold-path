// The clock is stepped through the same browser battle loop while the probe owns the canvas.
function verifyGuardPractice082(game, drill, check, capture, ordinary = false) {
  const io=qingfengInput079(game), advance=game.advanceBattleFrame;
  const events=[], unsubscribe=game.events.subscribe(event=>events.push(event));
  const p=game.player, enemy=game.enemies[0];
  const originalQi=p.qi;
  game.advanceBattleFrame=()=>{};
  const tap=code=>{
    for (const type of ["keydown","keyup"]) game.canvas.dispatchEvent(new KeyboardEvent(type,{code,bubbles:true,cancelable:true}));
  };
  try {
    check(game.swordGuard && game.characterArt.status==="ready","guard practice assets and profile");
    if (drill==="shot") io.until(()=>game.projectiles.some(shot=>shot.x<p.x+p.w+15),"projectile approaching");
    else io.until(()=>enemy.attackState==="windup" && enemy.attackTimer<=(ordinary?.15:drill==="heavy"?.10:.05),"doll windup");
    const name=ordinary?"ordinary":drill;
    tap("KeyK");
    io.until(()=>p.guardAction?.kind==="ready","single guard keypress");
    capture(game,"ready-"+name);
    const defense=()=>events.find(event=>["player_parried","player_blocked","player_hurt"].includes(event.type));
    io.until(defense,"practice defense");
    const defended=defense();
    check(defended.source_id===enemy.id && defended.position[0]>p.x+p.w/2,"blade contact in front of the player");
    capture(game,"impact-"+name);
    if (ordinary) {
      check(defended.outcome==="light" && defended.guard_cost===12 && p.guardAction.kind==="light","ordinary light block");
    } else if (drill==="heavy") {
      check(defended.outcome==="heavy" && defended.guard_cost===20 && p.guardAction.kind==="stagger","heavy block");
      const x=p.x, charges=p.dashCharges;
      tap("KeyC");
      io.until(()=>p.animTime-p.guardAction?.started>.10,"second recovery step");
      capture(game,"stagger");
      io.until(()=>events.some(e=>e.action_id==="dash_back" && e.outcome==="started"),"buffered dash starts");
      check(p.dashCharges===charges-1 && x-p.x>=28-1e-6 && x-p.x<34,"stagger travel and dash charge");
    } else {
      check(defended.type==="player_parried" && p.qi>=originalQi && !p.invuln,"perfect guard has no granted invulnerability");
      if (drill==="light") {
        io.until(()=>events.some(e=>e.action_id==="sword_riposte" && e.type==="enemy_hit"),"riposte hits original doll");
        check(events.filter(e=>e.type==="enemy_hit" && e.target_id===enemy.id).length===1,"one counter hit");
        capture(game,"riposte");
      } else {
        check(!events.some(e=>e.action_id==="sword_riposte"),"far projectile only parried");
      }
    }
    return events.filter(e=>["player_blocked","player_parried","player_hurt","enemy_hit","skill_detail"].includes(e.type));
  } finally {
    io.release();unsubscribe();game.advanceBattleFrame=advance;
  }
}

function verifyGuardFormal082(game, check, capture) {
  const io=qingfengInput079(game), advance=game.advanceBattleFrame;
  const events=[], unsubscribe=game.events.subscribe(event=>events.push(event));
  const p=game.player, enemy=game.enemies.find(e=>!e.dead && !e.optional);
  game.advanceBattleFrame=()=>{};
  try {
    check(game.swordGuard && enemy,"formal guard profile and living opponent");
    io.until(()=>!p.hurt && !p.slash && !p.invuln,"recover from previous exchange");
    const key=enemy.x>p.x?"KeyD":"KeyA";
    io.down(key);
    io.until(()=>Math.abs(enemy.x-p.x)<75,"approach formal defender",1200);
    io.up(key);
    io.until(()=>enemy.attackState==="windup" && enemy.attackTimer<=.05 && !p.hurt && !p.invuln,"time actual formal melee attack",1000);
    io.tap("KeyK");
    io.until(()=>events.some(e=>e.type==="player_parried"),"formal perfect guard");
    const defense=events.find(e=>e.type==="player_parried");
    check(defense.source_id===enemy.id,"parried the intended formal attacker");
    capture(game,"formal-parry");
    io.until(()=>events.some(e=>e.type==="enemy_hit" && e.action_id==="sword_riposte"),"formal riposte hit");
    const hit=events.find(e=>e.type==="enemy_hit" && e.action_id==="sword_riposte");
    check(hit.target_id===enemy.id && !hit.critical,"formal original target and non-critical hit");
    capture(game,"formal-riposte");
    return [defense,hit];
  } finally {
    io.release();unsubscribe();game.advanceBattleFrame=advance;
  }
}
