module.exports = async function basicTouch({call,evaluate,pause}) {
  const read=()=>evaluate(`(()=>{
    const {game:g,events}=window.__cultivation085Touch;
    return {x:g.player.x, phase:g.player.basicAction?.phase, slashing:g.player.slash>0,
      ember:g.frontDashOnly, charges:g.player.dashCharges, dashKind:g.player.dashKind,
      hits:events.filter(e=>e.type==="enemy_hit").map(e=>e.phase),
      follow:Boolean(g.basicFollow), slash:g.player.slashVariant,
      slot:g.skillCue(true)?.recastSlot, keys:[...g.keys], pointers:g.touchPointers.size};
  })()`);
  async function wait(predicate) {
    for(let i=0;i<55;i++){
      const s=await read();
      if(predicate(s))return s;
      await pause(20);
    }
    throw Error(JSON.stringify(await read()));
  }
  async function tap(action){
    const point=await evaluate(`(()=>{
      const el=document.querySelector('[data-touch="${action}"]');
      const b=el.getBoundingClientRect(), x=b.left+b.width/2,y=b.top+b.height/2;
      if(b.width<44 || b.height<44 || document.elementFromPoint(x,y)?.closest('[data-touch]')!==el)
        throw Error("unreachable touch control");
      return {x,y,id:1};
    })()`);
    await call("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[point]});
    await pause(35);
    await call("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
  }
  await tap("dao");
  const recast=await wait(s=>s.slot===0 && s.hits.includes("thrust"));
  await tap("dao");
  const retreat=await wait(s=>s.follow && s.x < recast.x-60);
  await tap("slash");
  const follow=await wait(s=>s.slash==="swallow_follow" && !s.pointers && !s.keys.length);
  let front;
  if(follow.ember){
    const ready=await wait(s=>!s.slashing);
    await tap("dash");
    front=await wait(s=>s.dashKind==="front" && s.charges===ready.charges-1);
  }
  return {recast,retreat,follow,front};
};
