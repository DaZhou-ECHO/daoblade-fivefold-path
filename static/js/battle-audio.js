"use strict";

(function (root) {
  const profiles = {
    afang_gate:{wave:"triangle",from:240,to:110,gain:.03,duration:.32,priority:2},
    afang_fire:{wave:"sawtooth",from:116,to:40,gain:.018,duration:.85,priority:2},
    afang_gong:{wave:"sine",from:120,to:56,gain:.065,duration:.65,priority:2},
    slash_started: { wave: "triangle", from: 340, to: 150, gain: .012, duration: .055, priority: 0 },
    enemy_hit: { wave: "square", from: 180, to: 90, gain: .025, duration: .085, priority: 1 },
    player_blocked: { wave: "triangle", from: 260, to: 130, gain: .018, duration: .075, priority: 2 },
    player_parried: { wave: "triangle", from: 740, to: 420, gain: .025, duration: .085, priority: 3 },
    player_hurt: { wave: "sawtooth", from: 115, to: 60, gain: .018, duration: .09, priority: 2 },
    wood_fire_mark: { wave: "triangle", from: 450, to: 250, gain: .010, duration: .08, priority: 0, singleLayer: true },
    wood_fire_ignite: { wave: "sawtooth", from: 625, to: 180, gain: .011, duration: .10, priority: 0, singleLayer: true },
  };
  [196,220,261.63,293.66,329.63].forEach((hz,i)=>{
    profiles["afang_note"+i]={wave:"triangle",from:hz,to:hz*.998,gain:.009,duration:.68,priority:0,singleLayer:true};
  });
  const goldFire = {
    metal_thrust: {wave:"triangle",from:940,to:410,gain:.021,duration:.07,priority:1,singleLayer:true},
    fire_brand: {wave:"sawtooth",from:320,to:96,gain:.014,duration:.085,priority:1,singleLayer:true},
    retreat_slash: {wave:"triangle",from:475,to:165,gain:.019,duration:.095,priority:1,singleLayer:true},
    retreat_step: {wave:"triangle",from:115,to:58,gain:.012,duration:.07,priority:1,singleLayer:true},
    retreat_wall: {wave:"triangle",from:218,to:76,gain:.014,duration:.07,priority:1,singleLayer:true},
    sword_ultimate: {wave:"triangle",from:980,to:249,gain:.026,duration:.13,priority:2},
    array_windup: {wave:"sine",from:122,to:585,gain:.028,duration:.23,priority:2,singleLayer:true},
    array_deployed: {wave:"triangle",from:185,to:79,gain:.016,duration:.08,priority:1,singleLayer:true},
    array_ready: {wave:"sine",from:830,to:630,gain:.016,duration:.08,priority:1,singleLayer:true},
    array_hit: {wave:"triangle",from:880,to:70,gain:.036,duration:.18,priority:3},
    array_missed: {wave:"sine",from:234,to:117,gain:.016,duration:.11,priority:1,singleLayer:true},
    fire_brand_cashout: {wave:"triangle",from:720,to:245,gain:.018,duration:.11,priority:2,singleLayer:true},
    tip_hit: {wave:"sine",from:1135,to:749,gain:.022,duration:.09,priority:2,singleLayer:true},
  };

  function createPlayer({ createContext, enabled = () => true }) {
    let context = null, disposed = false;
    const active = new Set(), lastTimes = new Map(), sequences = new Map();
    function release(voice, stop = false) {
      if (voice.closed) return;
      voice.closed = true; active.delete(voice);
      for(const layer of voice.layers||[]) {
        try { layer.oscillator?.stop(); } catch (_) { /* 已结束。 */ }
        try { layer.oscillator?.disconnect();layer.gain?.disconnect(); } catch (_) { /* 可选声音。 */ }
      }
      if (stop) { try { voice.oscillator?.stop(); } catch (_) { /* 已结束或未启动。 */ } }
      try { voice.oscillator?.disconnect(); voice.gain?.disconnect(); } catch (_) { /* 可选反馈清理不阻断游戏。 */ }
    }
    function stop() {
      for (const voice of [...active]) release(voice, true);
      lastTimes.clear();
    }
    return Object.freeze({
      get status() { return Object.freeze({ active_voices: active.size, active_sources: [...active].reduce((n,v)=>n+1+v.layers.length,0), remembered_battles: sequences.size, disposed }); },
      play(event) {
        let soundKey=event?.type;
        let profile = Object.hasOwn(profiles, event?.type) ? profiles[event.type] : null;
        if(event?.type==="skill_released" && event.outcome==="gold_fire_v1") soundKey=event.action_id;
        if(event?.type==="skill_detail" && (event.outcome?.startsWith("array_") ||
          ["fire_brand_cashout","retreat_step","retreat_wall"].includes(event.outcome) ||
          event.outcome==="tip_hit" && event.phase==="gold_fire_v1")) soundKey=event.outcome;
        if(Object.hasOwn(goldFire,soundKey)) profile=goldFire[soundKey];
        if(event?.type==="skill_detail") {
          if(event.outcome==="slam_land") profile={...goldFire.array_deployed,from:190,to:48,gain:.043,duration:.15,priority:2};
          if(event.outcome==="slam_fire") profile={...goldFire.fire_brand,from:360,to:128,gain:.024,duration:.12,priority:2};
          if(event.outcome==="forge_applied") profile=goldFire.array_ready;
          if(event.outcome==="swallow_retreat") profile=goldFire.retreat_step;
        }
        if(event?.type==="enemy_hit" && event.skill_variant==="leap_slam") profile=null;
        if(event?.type==="enemy_hit"&&event.outcome==="gold_finisher")
          profile={...profile,from:205,to:65,gain:.034,duration:.105,priority:2};
        if(event?.type==="enemy_hit"&&event.action_id==="gold_qi")
          profile={...profile,gain:.009,duration:.04,singleLayer:true};
        if(event?.type==="enemy_hit" && event.outcome==="sword_array_impact") profile=null;
        if (disposed || !profile || event.periodic || typeof event.battle_id !== "string" || !Number.isInteger(event.sequence)) return false;
        // 同步事件按局内序号前进，静音期间也消费序号，恢复后不补播旧反馈。
        if (event.sequence <= (sequences.get(event.battle_id) || 0)) return false;
        sequences.set(event.battle_id, event.sequence);
        if (sequences.size > 16) sequences.delete(sequences.keys().next().value);
        let voice = null;
        try {
          if (!enabled()) return false;
          context ||= createContext();
          if (!context || context.state === "closed") return false;
          if (context.state !== "running") {
            if (context.resume) Promise.resolve(context.resume()).catch(() => {});
            return false; // 不在暂停的音频时钟上排程，避免稍后恢复时补播旧声音。
          }
          const now = context.currentTime;
          if (now - (lastTimes.get(soundKey) ?? -Infinity) < .06) return false;
          if (active.size >= 4) {
            const lower = [...active].find(item => item.priority < profile.priority);
            if (!lower) return false;
            release(lower, true);
          }
          voice = { oscillator: null, gain: null, layers: [], closed: false, priority: profile.priority };
          voice.oscillator = context.createOscillator();
          voice.gain = context.createGain();
          const oscillator = voice.oscillator, gain = voice.gain;
          oscillator.type = profile.wave;
          oscillator.frequency.setValueAtTime(profile.from, now);
          oscillator.frequency.exponentialRampToValueAtTime(profile.to, now + profile.duration - .01);
          gain.gain.setValueAtTime(profile.gain*.55, now);
          gain.gain.exponentialRampToValueAtTime(.001, now + profile.duration - .005);
          oscillator.connect(gain); gain.connect(context.destination);
          oscillator.onended = () => release(voice);
          // 一个事件最多三层，资源上限仍按四个声组管理。
          // 无外部采样时使用原有合成音作为可离线运行的回退。
          if(event.type!=='slash_started' && !profile.singleLayer)for(const [ratio,wave,level] of [[.5,'sine',.25],[2.1,'triangle',.2]]) {
            // 先登记部分构建状态，后续节点创建失败也能释放已分配资源。
            const layer={oscillator:null,gain:null};voice.layers.push(layer);
            const o=layer.oscillator=context.createOscillator();
            const g=layer.gain=context.createGain();o.type=wave;
            const material=event.element==='earth'?.8:event.element==='metal'?1.15:1;
            o.frequency.setValueAtTime(profile.from*ratio*material,now);
            o.frequency.exponentialRampToValueAtTime(Math.max(20,profile.to*ratio),now+profile.duration-.01);
            g.gain.setValueAtTime(profile.gain*level,now);g.gain.exponentialRampToValueAtTime(.0001,now+profile.duration-.005);
            o.connect(g);g.connect(context.destination);o.start(now);o.stop(now+profile.duration);
          }
          active.add(voice);
          oscillator.start(now); oscillator.stop(now + profile.duration);
          lastTimes.set(soundKey, now);
          return true;
        } catch (_) {
          if (voice) release(voice, true);
          return false;
        }
      },
      stop,
      dispose() {
        stop(); disposed = true;
        try { if (context?.close) Promise.resolve(context.close()).catch(() => {}); } catch (_) { /* 不影响战斗。 */ }
      },
    });
  }
  const api = Object.freeze({ createPlayer });
  root.DaoBladeBattleAudio = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : window);
