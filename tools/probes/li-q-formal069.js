"use strict";

async function DaoBladeFormalLiQ069({ $, check, until, idle, proof }) {
  $(".village-hud [data-go=atlas]").click();
  await idle();
  $("[data-realm=fire]").click();
  $("[data-enter-route=ridge]").click();
  await until(() => activeGame?.journey, "formal Fire Ridge battle");
  await idle();
  const game = activeGame, player = game.player;
  const skill = game.lab.skills[0];
  check(game.combatVersion === 3 && !game.swordPractice && skill?.id === "li" && !game.lab.combo,
    "formal save uses V3 Li Q independently");
  await game.characterArt?.load();
  game.setPause(false);
  player.face = 1;
  const target = game.enemy("dummy", "试剑木桩", 0, 99999, "dummy");
  target.x = player.x + player.w / 2 + 81 - target.w / 2;
  target.y = player.y + player.h - target.h;
  target.engaged = true;
  game.enemies = [target];
  const events = [];
  game.events.subscribe(event => { if (event.type === "enemy_hit") events.push(event); });
  const initialQi = player.qi;
  const key = (type) => window.dispatchEvent(new KeyboardEvent(type, { code: "KeyQ", key: "q", cancelable: true }));
  key("keydown");
  key("keyup");
  await until(() => events.some(event => event.action_id === "journey_li" && !event.periodic),
    "Q produces real hit through formal battle loop");
  await until(() => events.some(event => event.periodic), "formal Li burn tick");
  const direct = events.filter(event => event.action_id === "journey_li" && !event.periodic);
  check(direct.length === 1 && player.qi < initialQi && player.skillCooldowns[0] > 0,
    "formal cast spent once, activated cooldown and hit once");
  check(game.characterArt.images["clip:li"], "formal battle loaded Li atlas");
  proof.formalLiQ = { version: game.combatVersion, map: game.level.id, skill: skill.id,
    practice: game.swordPractice, direct: direct.length,
    burn: events.filter(event => event.periodic).length, direct_time: direct[0].time,
    art: game.characterArt.manifest.clips.li.frameCount };
}
