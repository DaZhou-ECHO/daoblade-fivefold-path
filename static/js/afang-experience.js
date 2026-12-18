"use strict";
(function(root) {
  const ID = "afang-palace-v1";
  const BASE = "/static/sprites/afang-v1/";
  const MAP_URL = "/static/data/afang-experience.json";
  const arena={x:2144,end:3056};
  const integers = (...values) => values.every(Number.isInteger);

  function validateLayout(level) {
    const {world, sections, platforms, anchors, bridge, exit} = level;
    if (level.id !== ID || world.width !== 3200 || world.floor_y !== 474 ||
        !sections?.length || !platforms?.length || !anchors?.spawn || !exit) throw new Error("阿房宫地图配置无效");
    let boundary = 0;
    for (const section of sections) {
      if (!integers(section.x, section.end) || section.x !== boundary || section.end <= section.x) throw new Error("区域边界无效");
      boundary = section.end;
    }
    if (boundary !== world.width || !sections.some(section => section.id === "hall") ||
        !sections.some(section => section.id === "bridge" && section.x === bridge?.x && section.end === bridge?.end)) {
      throw new Error("阿房宫区域配置不完整");
    }
    for (const [i,id] of ["palace","bridge","stage","hall"].entries()) {
      const r=sections[i];
      if (r?.id!==id || !integers(r.spawnX,r.gateX) || r.spawnX<r.x || r.spawnX+38>=r.gateX ||
          r.gateX>=r.end || !r.gate) throw new Error("房间门与落脚点无效");
    }
    const floor = platforms.filter(rect => rect.collision === "floor");
    if (floor.length !== 1 || floor[0].x !== 0 || floor[0].y !== world.floor_y || floor[0].w !== world.width ||
        new Set(platforms.map(rect => rect.id)).size !== platforms.length) throw new Error("主路碰撞配置无效");
    for (const {x,y,w,h,collision} of platforms) {
      if (!integers(x,y,w,h) || x < 0 || y < 0 || w <= 0 || h <= 0 || x+w > world.width ||
          !["floor","oneway","solid"].includes(collision)) throw new Error("平台碰撞无效");
    }
    for (const point of [anchors.spawn,exit]) {
      if (!integers(point.x,point.y) || point.x < 0 || point.x >= world.width-38 || point.y !== world.floor_y) {
        throw new Error("进入或返回锚点无效");
      }
    }
    return level;
  }

  function validateArt(art) {
    const lists = [art.backgrounds,art.scenery,art.wood,art.burnt,art.transitions??[]];
    if (!art.images || !art.ground || lists.some(list => !Array.isArray(list))) throw new Error("阿房宫素材清单无效");
    for (const spec of Object.values(art.images)) {
      if (!/^[a-z0-9-]+\.png$/.test(spec.file) || !integers(spec.width,spec.height) || spec.width < 1 || spec.height < 1 ||
          spec.width > 2560 || spec.height > 720) throw new Error("阿房宫素材尺寸无效");
    }
    const wood = new Map(art.wood.map(item => [item.id,item]));
    if (wood.size !== art.wood.length || art.burnt.length !== wood.size ||
        new Set(art.burnt.map(item => item.id)).size !== wood.size) throw new Error("木焦模块缺少配对");
    for (const item of lists.flat()) {
      if (!art.images[item.image] || !integers(item.x,item.y)) throw new Error("场景模块无效");
    }
    for (const item of art.burnt) {
      const other = wood.get(item.id);
      if (!other || item.x !== other.x || item.y !== other.y ||
          art.images[item.image].width !== art.images[other.image].width ||
          art.images[item.image].height !== art.images[other.image].height) throw new Error("木焦模块锚点未对齐");
    }
    for (const item of art.transitions??[]) {
      if (![600,1500,2100].includes(item.boundary) || !["front","back"].includes(item.plane) ||
          item.x!==item.boundary-150) throw new Error("过门素材锚点无效");
    }
    const groundKeys = ["stone","bridge","bridge-head","bridge-tail","step","hall","burnt"];
    if (groundKeys.some(key => !art.images[art.ground[key]]) ||
        art.images[art.ground.hall].width !== art.images[art.ground.burnt].width ||
        art.images[art.ground.hall].height !== art.images[art.ground.burnt].height) throw new Error("地面图集不完整");
    for (const effect of Object.values(art.effects ?? {})) {
      const image = art.images[effect.image];
      if (!image || !Array.isArray(effect.pivot) || effect.pivot.length !== 2 || !integers(...effect.pivot) ||
          !Number.isFinite(effect.step) || effect.step <= 0 || !effect.frames?.length ||
          effect.frames.some(([x,y,w,h]) => !integers(x,y,w,h) || x < 0 || y < 0 || w < 1 || h < 1 ||
            x+w > image.width || y+h > image.height)) throw new Error("环境动画清单无效");
    }
    return art;
  }

  async function json(url) {
    const response = await fetch(url, {signal: AbortSignal.timeout(6500)});
    if (!response.ok) throw new Error("资源读取失败");
    return response.json();
  }

  class Experience {
    constructor(level, art = null, preview = false) {
      this.level = validateLayout(level);
      this.art = art ? validateArt(art) : null;
      this.images = new Map();
      this.state = "wood";
      this.disposed = false;
      this.hall = level.sections[3];
      this.preview = preview;
      this.index = 0;
      this.completed = new Set();
      this.ticket = Symbol(this.room.id);
      this.gateReady=new Set([600,1500,2100].filter(x=>!this.gateKeys(x).length));
      this.pendingGates=new Set();
      this.cameraBlend=0;
      this.encounter=null;
    }

    get room() { return this.level.sections[this.index]; }
    get inHall() { return this.room === this.hall; }
    get open() { return this.completed.has(this.room.id); }

    get passage() {
      return !this.inHall && this.open && this.gateReady.has(this.room.end);
    }

    beginEncounter() {
      return this.inHall && !this.disposed && !this.open ? this.ticket : null;
    }

    get encounterLive() { return Boolean(this.encounter); }

    canStartEncounter(p) {
      return this.beginEncounter()!==null && !this.encounterLive &&
        p.x>=arena.x && p.x+p.w<=arena.end;
    }

    startEncounter(ticket, player, opponent, view) {
      if (!ticket || ticket !== this.beginEncounter() || !this.canStartEncounter(player) ||
          !opponent || !Number.isFinite(opponent.x) || !(opponent.w>0) ||
          opponent.x<arena.x || opponent.x+opponent.w>arena.end) return false;
      if (view && ![player,opponent].every(actor=>actor.x>=view.camera+12 &&
          actor.x+actor.w<=view.camera+view.w-12)) return false;
      this.encounter = {ticket, opponent};
      if (root.matchMedia?.("(prefers-reduced-motion: reduce)").matches) this.cameraBlend=1;
      return true;
    }

    completeEncounter(ticket) {
      if (!this.encounter || ticket !== this.encounter.ticket || this.disposed) return false;
      this.encounter = null;
      if (root.matchMedia?.("(prefers-reduced-motion: reduce)").matches) this.cameraBlend=0;
      this.completed.add(this.hall.id);
      return true;
    }

    completeRoom(id, ticket) {
      if (this.disposed || this.open || this.inHall || id!==this.room.id || ticket!==this.ticket) return false;
      this.completed.add(id);
      void this.prepareGate(this.room.end);
      return true;
    }

    gateKeys(x) {
      return this.art?.transitions?.filter(item=>item.boundary===x).map(item=>item.image) ?? [];
    }

    async prepareGate(x) {
      if (this.gateReady.has(x) || this.pendingGates.has(x) || this.disposed) return;
      this.pendingGates.add(x);
      try {
        await Promise.all(this.gateKeys(x).map(key=>this.image(key)));
        if (!this.disposed) this.gateReady.add(x);
      } catch (_) {
        // The previous scene and its wall stay usable. The gate interaction retries.
      } finally {
        this.pendingGates.delete(x);
      }
    }

    bounds() {
      if (this.encounterLive) return arena;
      return {x:this.room.x,end:this.passage?this.level.sections[this.index+1].end:this.room.end};
    }

    platforms(g) {
      const {x,end}=this.bounds();
      const right=this.passage && g && g.player.x+g.player.w<=this.room.end && this.pendingGroundEffect(g)?this.room.end:end;
      if (this.walls?.left===x && this.walls?.right===right) return this.walls.platforms;
      const wall=(id,x)=>({id,x,y:-2048,h:4096,w:48,collision:"solid",roomWall:true});
      const platforms=this.level.platforms.concat(wall("gate-left",x-48),wall("gate-right",right));
      this.walls={left:x,right,platforms};
      return platforms;
    }

    constrain(entity, beforeStep=false) {
      const {x,end}=beforeStep && this.passage && entity.x>=this.room.end ? this.room : this.bounds();
      const right=end-entity.w;
      if (!Number.isFinite(entity.x)) { entity.x=this.room.spawnX; entity.vx=0; }
      entity.x=Math.min(right,Math.max(x,entity.x));
      if (!Number.isFinite(entity.vx) || entity.x<=x && entity.vx<0 || entity.x>=right && entity.vx>0) entity.vx=0;
    }

    pendingGroundEffect(g) {
      return Boolean(g.swordArray || g.swordCast?.array || g.slamWave && !g.slamWave.fired);
    }

    afterMovement(g, previousX) {
      const p=g.player, boundary=this.room.end;
      this.constrain(p);
      if (!this.passage || previousX>=boundary || p.x<boundary) return;
      this.index++;
      this.ticket=Symbol(this.room.id);
      g.platforms=this.platforms(g);
      g.intents={};
      root.DaoBladeController?.clearQingfengChain(g);
      if (p.qingfengStrike) p.qingfengStrike.linkPose=false;
      g.goldFollow=g.goldQiRequest=g.skillInput=null;
      p.queuedSlash=p.jumpBuffer=0;
      for (const key of ["projectiles","particles","swordEffects","dashGhosts","basicGhosts","bladeSamples",
        "bladeBursts","crossingStreaks","swallowTrails","forgingEffects"]) g[key]=[];
      g.swallowSkid=null;
      if (g.slamWave?.fired) g.slamWave=null;
      g.fx?.clear();
      this.cue(g,"gate","crossed");
    }

    cue(g, action, outcome) {
      this.lastCue={action,outcome,at:g.elapsed};
    }

    updateCamera(g,dt) {
      const w=g.renderView?.w ?? g.width;
      const target=g.player.x+g.player.w/2-w*.44+g.player.face*34;
      const reduced=root.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
      const blend=this.cameraBlend+(this.encounterLive?dt:-dt)/.45;
      this.cameraBlend=reduced?Number(this.encounterLive):Math.min(1,Math.max(0,blend));
      const next=Math.max(0,Math.min(this.level.world.width-w,target));
      g.cameraX+=(next-g.cameraX)*Math.min(1,dt*6);
      if (this.encounter?.opponent.preview) {
        const p=this.encounter.opponent;
        p.x+=p.vx*dt;
        if (p.x<=2244 || p.x+p.w>=2970) p.vx=-p.vx;
        this.constrain(p);
      }
    }

    camera(target,width,player) {
      const locked=this.level.anchors.hall.x-width/2;
      const s=this.cameraBlend**2*(3-2*this.cameraBlend);
      let left=Math.min(Math.max(0,this.level.world.width-width),Math.max(0,target+(locked-target)*s));
      if (!player) return left;
      const actors=this.encounterLive ? [player,this.encounter.opponent] : [player];
      const padding=14;
      const min=Math.max(0,...actors.map(p=>p.x+p.w+padding-width));
      const max=Math.min(Math.max(0,this.level.world.width-width),...actors.map(p=>p.x-padding));
      left=Math.max(min,Math.min(max,left));
      return Math.min(Math.max(0,this.level.world.width-width),left);
    }

    atGate(p) {
      return p.onGround && Math.abs(p.y+p.h-this.level.world.floor_y)<.5 &&
        Math.abs(p.x+p.w/2-this.room.gateX)<=52;
    }

    interact(g) {
      const p=g.player;
      if (this.disposed || g.pause || g.finished || !this.atGate(p) || p.basicAction ||
          p.guardAction || p.guardBreak>0 || p.slash>0 || p.hurt>0 || p.dash>0 || p.qiCast>0 ||
          g.swordStrike || g.trailQi?.pose || this.pendingGroundEffect(g)) return;
      if (this.inHall) {
        if (this.open) {if(g.palace)g.palace.result(true);else g.quit();}
      } else if (this.open) {
        void this.prepareGate(this.room.end);
      } else if (this.preview) {
        this.completeRoom(this.room.id,this.ticket);
      }
    }

    togglePreviewEncounter(g) {
      if (!this.preview || !this.inHall || g.pause || g.finished) return false;
      if (this.encounterLive) {
        if (!this.completeEncounter(this.encounter.ticket)) return false;
        this.cue(g,"encounter","released");
      } else {
        const view=g.renderView;
        const w=58;
        const preferred=g.player.x<2600?2760:2320;
        const min=Math.max(arena.x,(view?.camera??arena.x)+14);
        const max=Math.min(arena.end-w,(view?view.camera+view.w:arena.end)-w-14);
        const x=Math.min(max,Math.max(min,preferred));
        const opponent={x,y:394,w,h:80,vx:g.player.x<x?-170:170,preview:true};
        if (!this.startEncounter(this.beginEncounter(),g.player,opponent,view)) return false;
        this.cue(g,"encounter","locked");
      }
      g.platforms=this.platforms(g);
      return true;
    }

    async image(key) {
      if (this.images.has(key)) return this.images.get(key);
      const {file,width,height} = this.art.images[key];
      const image = new Image();
      const ready = new Promise((resolve,reject) => {
        const timer = setTimeout(() => reject(new Error("素材加载超时")), 6500);
        image.onload = () => {
          clearTimeout(timer);
          if (image.naturalWidth === width && image.naturalHeight === height) resolve(image);
          else reject(new Error("素材尺寸与清单不符"));
        };
        image.onerror = () => { clearTimeout(timer); reject(new Error("素材读取失败")); };
        image.src = BASE + file;
      });
      this.images.set(key, ready);
      try {
        const loaded = await ready;
        this.images.set(key, loaded);
        return loaded;
      } catch (error) {
        this.images.delete(key);
        throw error;
      }
    }

    async prepare(state) {
      if (!this.art) return;
      const keys = this.art[state].map(item => item.image);
      keys.push(this.art.ground[state === "wood" ? "hall" : "burnt"]);
      if (state === "wood") keys.push(...this.art.backgrounds.map(item => item.image),
        ...this.art.scenery.map(item => item.image), ...["stone","bridge","bridge-head","bridge-tail","step"].map(key => this.art.ground[key]));
      await Promise.all([...new Set(keys)].map(key => this.image(key)));
      if (state === "wood") {
        await Promise.allSettled(Object.values(this.art.effects ?? {}).map(effect => this.image(effect.image)));
      }
    }

    async setState(state) {
      if (this.disposed || !this.inHall || !["wood","burnt"].includes(state)) return false;
      try {
        await this.prepare(state);
        if (this.disposed) return false;
        this.state = state;
        return true;
      } catch (_) {
        return false;
      }
    }

    drawImage(ctx, key, x, y, left, right) {
      const image = this.images.get(key);
      if (image?.naturalWidth && x + image.naturalWidth > left && x < right) {
        ctx.drawImage(image, Math.round(x), Math.round(y));
      }
    }

    background(ctx,camera,view) {
      const sky=ctx.createLinearGradient(0,-view.y,0,540);
      sky.addColorStop(0,"#151319");
      sky.addColorStop(.64,"#352626");
      sky.addColorStop(1,"#201a1c");
      ctx.fillStyle=sky;
      ctx.fillRect(0,-view.y,view.w,view.h);
      // Only the bridge and its opening onto the palace share the outdoor sky.
      const start=548-camera, end=1518-camera;
      if (start>=view.w || end<=0) return;
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(start+91,-view.y);
      ctx.lineTo(end-32,-view.y);
      ctx.lineTo(end-32,7);ctx.lineTo(end,286);
      ctx.lineTo(end,view.h-view.y);
      ctx.lineTo(start,view.h-view.y);ctx.lineTo(start,241);
      ctx.lineTo(start+91,9);ctx.closePath();
      ctx.clip();
      const outside=ctx.createLinearGradient(0,-view.y,0,552);
      outside.addColorStop(0,"#719b98");
      outside.addColorStop(.51,"#b7c8b2");
      outside.addColorStop(1,"#356860");
      ctx.fillStyle=outside;
      ctx.fillRect(0,-view.y,view.w,view.h);
      for (const item of this.art?.backgrounds??[]) {
        const w=this.art.images[item.image].width;
        this.drawImage(ctx,item.image,(960-w)/2+(570-camera)*item.parallax,item.y,0,view.w);
      }
      ctx.restore();
    }

    effect(ctx, name, x, y, elapsed, alpha, left, right) {
      if (x < left-128 || x > right+128) return;
      const effect = this.art.effects?.[name];
      const image = this.images.get(effect?.image);
      if (!image?.naturalWidth) return;
      const offset = Math.floor(elapsed / effect.step) % effect.frames.length;
      const [sx,sy,w,h] = effect.frames[offset];
      ctx.save();
      ctx.globalAlpha *= alpha;
      ctx.drawImage(image,sx,sy,w,h,x-effect.pivot[0],y-effect.pivot[1],w,h);
      ctx.restore();
    }

    architecture(ctx, camera, width, elapsed, decorations) {
      const right = camera+width;
      const start=Math.max(0,camera);
      for (const [left,end] of [[0,548],[1518,2100]]) {
        if (right<=left || start>=end) continue;
        if(this.cast){
          ctx.drawImage(left===0?this.cast.court.img:this.cast.theatre.img,left,0);
          for(const x of left===0?[106,380]:[1625,1960]){
            this.effect(ctx,"lantern-flame",x,382,decorations?elapsed:0,.88,camera,right);
          }
          continue;
        }
        ctx.save();
        ctx.beginPath();
        ctx.rect(left,0,end-left,474);
        ctx.clip();
        ctx.fillStyle="#372728";ctx.fillRect(left,175,end-left,299);
        const ceiling=ctx.createLinearGradient(0,0,0,222);
        ceiling.addColorStop(0,"#171219");ceiling.addColorStop(1,"#392a2a");
        ctx.fillStyle=ceiling;ctx.fillRect(left,0,end-left,223);
        for(let x=left-24;x<end;x+=42){
          ctx.fillStyle="#2e2024";ctx.fillRect(x,0,11,181);
          ctx.fillStyle="#78583b";ctx.fillRect(x+11,87,2,99);
        }
        for (const y of [86,154,216]) {
          ctx.fillStyle="#261a20";ctx.fillRect(left,y,end-left,23);
          ctx.fillStyle="#78553c";ctx.fillRect(left,y+21,end-left,2);
        }
        ctx.fillStyle="#734d35";ctx.fillRect(left,222,end-left,5);
        for (let x=left;x<end;x+=96) {
          ctx.fillStyle="#47322b";ctx.fillRect(x+16,237,67,199);
          ctx.fillStyle="#2b2324";ctx.fillRect(x+20,241,59,161);
          ctx.fillStyle="#261d20";ctx.fillRect(x,207,14,267);
          ctx.fillStyle="#866044";ctx.fillRect(x+1,229,3,233);
        }
        ctx.restore();
      }
      if(this.art && right>600 && camera<1500) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(600,0,900,552);
        ctx.clip();
        for(const item of this.art.scenery) this.drawImage(ctx,item.image,item.x,item.y,camera,right);
        if(decorations) {
          ctx.beginPath();ctx.rect(600,507,900,33);ctx.clip();
          for(let i=0;i<60;i++){
            const shift=Math.floor(elapsed*(3+i%5));
            ctx.fillStyle=i%4?"#b2ebcc60":"#23555499";
            ctx.fillRect(600+(i*137+shift)%900,507+(i*13)%32,5+i%8*3,1);
          }
        }
        ctx.restore();
      }
      for (const item of this.art?.transitions??[]) {
        if(item.plane==="back") this.drawImage(ctx,item.image,item.x,item.y,camera,right);
      }
      if(this.art && right>1430 && camera<2150) {
        for(const x of [1470,1584,1995]) this.effect(ctx,"lantern-flame",x,376,decorations?elapsed:0,.92,camera,right);
      }
      if (right<=this.hall.x || camera>=this.level.world.width) return;
      ctx.save();
      ctx.beginPath();
      ctx.rect(this.hall.x,0,this.level.world.width-this.hall.x,552);
      ctx.clip();
      if (!this.art) {
        ctx.fillStyle=this.state==="burnt" ? "#423333" : "#6c583e";
        ctx.fillRect(this.hall.x,126,this.level.world.width-this.hall.x,348);
        ctx.fillStyle="#d5b47e";
        ctx.fillRect(2460,188,300,190);
        ctx.restore();
        return;
      }
      const elapsedBurn=this.burnProgress?.()||0;
      for (const item of this.art[this.state]) {
        if(item.id==="floor-shade" || item.id==="smoke")continue;
        if(item.id==="curtain"){
          this.drawPuppets?.(ctx,this.level.anchors);
          if(this.burningCurtain?.(ctx))continue;
        }
        // Reveal corresponding burnt modules in place, high beams first.
        if(elapsedBurn>1.5&&this.state==='wood'){
          const ruin=this.art.burnt.find(part=>part.id===item.id);
          const f=Math.min(1,Math.max(0,(elapsedBurn-1.5-Math.min(1.2,item.y/360))/1.25));
          if(ruin&&f){
            ctx.save();ctx.globalAlpha*=1-f;
            this.drawImage(ctx,item.image,item.x,item.y,camera,right);
            ctx.restore();ctx.save();ctx.globalAlpha*=f;
            this.drawImage(ctx,ruin.image,ruin.x,ruin.y,camera,right);
            ctx.restore();continue;
          }
        }
        this.drawImage(ctx,item.image,item.x,item.y,camera,right);
      }
      this.drawImage(ctx,"hall-wall-"+this.state+"-4",3100,0,camera,right);
      const gate=this.level.exit.x;
      ctx.fillStyle=this.state==="wood"?"#231719":"#211b1d";
      ctx.fillRect(gate-27,312,54,162);
      ctx.fillStyle=this.state==="wood"?"#705033":"#5d4134";
      ctx.fillRect(gate-33,306,66,10);
      for(const x of [gate-30,gate+22]) {
        ctx.fillRect(x,312,8,162);
        ctx.fillStyle=this.open?"#c89a51":"#7d533e";
        ctx.fillRect(x+1,325,2,139);
        ctx.fillStyle=this.state==="wood"?"#705033":"#5d4134";
      }
      if (this.state==="burnt"){
        if(decorations){
          ctx.save();
          ctx.globalAlpha=.38+.14*Math.sin(elapsed*.7);
          this.drawImage(ctx,"hall-smoke-burnt",2270+Math.round(42*Math.sin(elapsed*.22)),0,camera,right);
          ctx.restore();
        }
        for(const x of [2204,2302,2692,2872,2968]){
          this.effect(ctx,"lantern-flame",x,437-x%44,decorations?elapsed+x:0,.9,camera,right);
        }
      }
      if (this.state === "wood") {
        for (const x of [2338,2836]) this.effect(ctx,"lantern-flame",x,383,decorations ? elapsed : 0,.88,camera,right);
      }
      if (decorations && this.state==="burnt" && this.hall.x < right && this.hall.end > camera) {
        this.effect(ctx,"airborne-ash",2780,428,elapsed,.26,camera,right);
        this.effect(ctx,"airborne-ash",2420,173,elapsed,.5,camera,right);
        for (let i=0; i<12; i++) {
          const x=2170+i*78+Math.round(Math.sin(elapsed*.9+i)*10);
          const y=455-Math.round((elapsed*(10+i%7)+i*29)%175);
          ctx.fillStyle=i%3===0?"#eb9a50":"#b7a696";
          ctx.globalAlpha=.26+(i%3)*.08;
          ctx.fillRect(x,y,2,1+i%2);
        }
        ctx.globalAlpha=1;
      }
      ctx.restore();
    }

    foreground(ctx,camera,width) {
      const right=camera+width;
      for (const item of this.art?.transitions??[]) {
        if(item.plane!=="front") continue;
        ctx.save();
        if (item.boundary===2100 && this.encounterLive) ctx.globalAlpha=.24;
        this.drawImage(ctx,item.image,item.x,item.y,camera,right);
        ctx.restore();
      }
      for (const [i,room] of this.level.sections.slice(0,3).entries()) {
        if(room.end<camera-45 || room.end>right+45 || (i===this.index && this.passage)) continue;
        const x=room.end;
        ctx.fillStyle="#2b1b1e";ctx.fillRect(x-12,302,24,172);
        ctx.fillStyle="#583728";ctx.fillRect(x-9,308,17,166);
        for(let y=319;y<470;y+=22) {
          ctx.fillStyle="#a47543";ctx.fillRect(x-7,y,14,3);
          ctx.fillStyle="#d4ac68";ctx.fillRect(x-1,y+1,3,4);
        }
      }
    }

    drawOpponent(ctx) {
      const p=this.encounter?.opponent;
      if (!p?.preview) return;
      ctx.save();
      const x=Math.round(p.x+p.w/2);
      ctx.fillStyle="#201d22";
      ctx.fillRect(x-18,402,36,68);
      ctx.fillStyle="#74372e";
      ctx.fillRect(x-14,410,28,42);
      ctx.fillStyle="#c39d59";
      ctx.fillRect(x-19,405,38,6);
      ctx.fillRect(x-17,454,34,5);
      ctx.fillStyle="#3a2e28";ctx.fillRect(x-23,465,46,9);
      ctx.textAlign="center";ctx.font="13px sans-serif";
      ctx.fillStyle="#ffd496";ctx.fillText("模拟对手",x,389);
      ctx.restore();
    }

    platform(ctx, rect, left, width) {
      if(rect.roomWall)return;
      const end = left+width;
      const tile = (x1,x2,key,extent,fallback) => {
        const x = Math.max(x1,left);
        const right = Math.min(x2,end);
        if (right <= x) return;
        const image = this.images.get(this.art?.ground[key]);
        if (!image?.naturalWidth) {
          ctx.fillStyle=fallback;
          ctx.fillRect(x,rect.y,right-x,extent);
          ctx.fillStyle="#c9ab74";
          ctx.fillRect(x,rect.y,right-x,3);
          return;
        }
        ctx.save();
        ctx.beginPath();
        ctx.rect(x,rect.y,right-x,extent);
        ctx.clip();
        const stride=image.naturalWidth;
        for (let px=x1 + Math.floor((x-x1)/stride)*stride; px<right; px+=stride) {
          ctx.drawImage(image,px,rect.y);
        }
        ctx.restore();
      };
      if (rect.collision==="floor") {
        const {x,end:bridgeEnd} = this.level.bridge;
        tile(0,x,"stone",80,"#574b3d");
        tile(x,x+96,"bridge-head",22,"#6b4c38");
        tile(x+96,bridgeEnd-96,"bridge",22,"#6b4c38");
        tile(bridgeEnd-96,bridgeEnd,"bridge-tail",22,"#6b4c38");
        tile(bridgeEnd,1650,"hall",80,"#574032");
        tile(1650,1950,"stone",80,"#574b3d");
        tile(1950,this.hall.x,"hall",80,"#4f372f");
        tile(this.hall.x,this.level.world.width,this.state==="burnt"?"burnt":"hall",80,"#51463f");
        if(this.art) {
          const shade=this.art[this.state].find(i=>i.id==="floor-shade");
          if (shade) this.drawImage(ctx,shade.image,shade.x,shade.y,left,end);
        }
      } else {
        tile(rect.x,rect.x+rect.w,"step",rect.h,"#63513e");
      }
    }

    exitHint(ctx,key,p) {
      const x=this.room.gateX,y=this.level.world.floor_y;
      const near=this.atGate(p);
      ctx.save();
      ctx.fillStyle=this.open?"#b7edc8":"#ffc770";
      ctx.beginPath();ctx.moveTo(x,y-93);ctx.lineTo(x+6,y-101);ctx.lineTo(x-6,y-101);ctx.fill();
      if (near) {
        const text=(this.passage?"":key+" · ")+(this.open?(this.inHall?"返回新手村":this.passage?"继续前行":"重试门外素材"):
          this.preview?(this.inHall?"完成模拟遭遇后离境":this.pendingGates.has(this.room.end)?"正在准备门外场景":"完成体验目标"):"尚未开放");
        ctx.textAlign="center";ctx.font="bold 14px sans-serif";
        ctx.fillStyle="#201817ed";ctx.fillRect(x-134,y-134,174,27);
        ctx.fillStyle="#ffe3a7";ctx.fillText(text,x-47,y-115);
      }
      ctx.restore();
    }

    dispose() { this.disposed = true; }
  }

  async function openExperience() {
    const level = await json(MAP_URL);
    if (new URLSearchParams(root.location.search).has("afang-graybox")) return new Experience(level,null,true);
    const session = new Experience(level, await json(BASE+"art.json"), true);
    session.preview=new URLSearchParams(root.location.search).has("afang-debug");
    await session.prepare("wood");
    if(!session.preview)await root.AfangChallenge.load(session);
    for (const x of [600,1500,2100]) void session.prepareGate(x);
    return session;
  }

  function bindDialog() {
    const get = id => document.getElementById(id);
    const opener = get("afang-open"), dialog = get("afang-dialog"), enter = get("afang-enter");
    const status = get("afang-status"), cover = get("afang-cover");
    let pending = false;
    let generation = 0;
    dialog.addEventListener("close", () => {
      generation++;
      pending=false;
      enter.disabled=false;
      if (document.getElementById("panel-sanctuary")?.classList.contains("active")) get("village-menu-toggle").focus();
    });
    cover.addEventListener("load", () => { cover.hidden=false; });
    cover.addEventListener("error", () => { cover.hidden=true; });
    opener.addEventListener("click", () => {
      get("village-menu").hidden = true;
      get("village-menu-toggle").setAttribute("aria-expanded","false");
      status.textContent="";
      const rec=root.AfangChallenge.record();
      get("afang-best").textContent=rec.wins?"已通关 "+rec.wins+" 次 · 最快 "+rec.best.toFixed(1)+" 秒":"尚未通关 · 秦宫戍卫 / 影伶 / 司乐傀将";
      get("afang-kit").selectedIndex=0;
      get("afang-kit").options[1].disabled=!root.DaoBladeJourneyUI?.afangBuild?.();
      dialog.showModal();
      if (!new URLSearchParams(root.location.search).has("afang-graybox") && !cover.hasAttribute("src")) cover.src=BASE+"cover.png";
    });
    get("afang-back").addEventListener("click", () => dialog.close());
    enter.addEventListener("click", async () => {
      if (pending) return;
      const attempt = ++generation;
      pending=true;
      enter.disabled=true;
      status.textContent="正在载入阿房宫…";
      try {
        const session=await openExperience();
        if (generation!==attempt || !dialog.open) { session.dispose(); return; }
        if (!root.DaoBladeStartAfang(session,get("afang-kit").selectedIndex?root.DaoBladeJourneyUI.afangBuild():root.DaoBladeAfangBuild)) {
          session.dispose();
          throw new Error("请先返回新手村");
        }
        dialog.close();
      } catch (_) {
        if (attempt!==generation) return;
        status.textContent="无法进入阿房宫。请重试。";
      } finally {
        if (attempt===generation) { pending=false; enter.disabled=false; }
      }
    });
  }

  const api = {openExperience,Experience,validateLayout,validateArt,bindDialog,inHall(session){return session.inHall;}};
  root.DaoBladeAfang=api;
  if(typeof module!=="undefined")module.exports=api;
  if(typeof document!=="undefined")bindDialog();
})(globalThis);
