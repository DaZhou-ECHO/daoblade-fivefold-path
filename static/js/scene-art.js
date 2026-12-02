"use strict";
(function(root) {
  const assetAPI=root.DaoBladeWorldAssets||(typeof module!=="undefined"?require("./world-art-assets.js"):null);

  // 五境装饰取自 b283433，缓存布局，绘制时只读。
  function buildRealmDecor(realmKey) {
    const far = [];   // 远景：山形、宫阙剪影、天光，视差最慢
    const mid = [];   // 中景：树、柱、碑、灯，视差中等
    const fore = [];  // 前景：草丛、岩块、藤蔓、水纹，视差最快（不遮挡敌人与判定）
    const world = 3200;
    if (realmKey === "wood") {
      for (let x = 0; x < world; x += 240) { far.push([x + (x % 480), 150 + ((x / 240) % 3) * 24, "tree-far"]); }
      for (let x = 0; x < world; x += 320) { mid.push([x + 40, 235, "root-pillar"]); }
      for (let x = 160; x < world; x += 280) { fore.push([x, 460, "fern"]); }
    } else if (realmKey === "fire") {
      for (let x = 0; x < world; x += 360) { far.push([x + 80, 130, "palace"]); }
      for (let x = 0; x < world; x += 300) { mid.push([x + 120, 250, "lava-vent"]); }
      for (let x = 140; x < world; x += 260) { fore.push([x, 462, "ember-rock"]); }
    } else if (realmKey === "earth") {
      for (let x = 0; x < world; x += 320) { far.push([x + 60, 160, "mountain-gate"]); }
      for (let x = 0; x < world; x += 300) { mid.push([x + 150, 255, "stone-lantern"]); }
      for (let x = 120; x < world; x += 240) { fore.push([x, 464, "stone-step"]); }
    } else if (realmKey === "metal") {
      for (let x = 0; x < world; x += 340) { far.push([x + 90, 155, "blade-stele"]); }
      for (let x = 0; x < world; x += 280) { mid.push([x + 60, 240, "ore-vein"]); }
      for (let x = 110; x < world; x += 250) { fore.push([x, 466, "sword-shard"]); }
    } else {
      for (let x = 0; x < world; x += 300) { far.push([x + 70, 165, "pavilion"]); }
      for (let x = 0; x < world; x += 310) { mid.push([x + 130, 250, "water-reed"]); }
      for (let x = 130; x < world; x += 270) { fore.push([x, 468, "wave-ripple"]); }
    }
    return { far, mid, fore };
  }
  const decorations = Object.fromEntries(["wood","fire","earth","metal","water"].map(realm => [realm, buildRealmDecor(realm)]));
  class Renderer {
    constructor(assets=assetAPI?.shared || null) { this.assets=assets; }
    theme(realm) { return this.assets?.status==="ready" ? this.assets.manifest.realms[realm] : null; }
    routeScene(realm,mapId) {
      if(this.assets?.status!=="ready")return null;
      const id=String(mapId),match=id.match(/^journey-v1:[a-z]+:(ridge|hollow)(?::v2)?$/);
      const route=match?.[1]||(["ridge","hollow"].includes(id)?id:null);
      return route?this.assets.manifest.maps?.[realm+":"+route]||null:null;
    }
    background(ctx,realm,camera,width,height,elapsed=0,mapId="",worldWidth=3200) {
      const fallback=this.theme(realm),mapped=this.routeScene(realm,mapId);
      const selected=mapped&&this.assets.get(mapped.far)&&this.assets.get(mapped.mid)?mapped:fallback;
      if(!selected)return false;
      if(this.drawBackground(ctx,selected,realm,camera,width,height,elapsed,Boolean(mapped&&selected===mapped),worldWidth))return true;
      return selected!==fallback&&fallback
        ?this.drawBackground(ctx,fallback,realm,camera,width,height,elapsed,false,worldWidth):false;
    }
    drawBackground(ctx,t,realm,camera,width,height,elapsed,journey,worldWidth) {
      const image=this.assets.get(t.far),mid=this.assets.get(t.mid);
      if(!image||!mid)return false;
      ctx.save();
      try {
        ctx.imageSmoothingEnabled=false;
        if(journey){
          // 全图横向展开：入口先见远处目标，接近首领时建筑在视野中放大。
          ctx.globalAlpha=.62;ctx.drawImage(image,Math.round(-camera*.78),140,worldWidth,288);
          ctx.globalAlpha=.27;ctx.drawImage(mid,Math.round(-camera),298,worldWidth,192);
        }else{
          // 旧局保持原五境重复视差，以兼容既有地图视觉。
          for(let i=-1;i<3;i++) {
            const x=Math.round(i*1536-((camera*.12)%1536));
            ctx.globalAlpha=.62;ctx.drawImage(image,x,140,1536,288);
          }
          for(let i=-1;i<3;i++) {
            const x=Math.round(i*1536-((camera*.28)%1536));
            ctx.globalAlpha=.27;ctx.drawImage(mid,x,298,1536,192);
          }
        }
        ctx.globalAlpha=.42;ctx.fillStyle="#101622";ctx.fillRect(0,400,width,height-400);
        // 有界、确定性的环境点缀：不消耗游戏随机数，不使用墙钟。
        ctx.globalAlpha=.35;ctx.fillStyle=t.accent||this.theme(realm)?.accent||"#c7c7c7";
        for(let i=0;i<14;i++) {
          const x=Math.round(((i*137-camera*.35+elapsed*(realm==="water"?-9:6))%(width+30)+width+30)%(width+30));
          const y=Math.round(180+(i*41)%220+Math.sin(elapsed*.7+i)*8);
          ctx.fillRect(x,y,realm==="wood"?3:2,realm==="water"?2:3);
        }
      } catch(_) {this.assets.reject(t.far);return false;} finally {ctx.restore();}
      return true;
    }

    decorations(ctx, realm, layer, camera, width, floorY, route, worldSpace=false) {
      const items = decorations[realm]?.[layer];
      if (!items) return;
      const speed = {far:.18, mid:.5, fore:.78}[layer];
      const alpha = {far:.26, mid:.32, fore:.42}[layer];
      const draw = {far:this.drawFarObject, mid:this.drawMidObject, fore:this.drawForegroundObject}[layer];
      ctx.save();
      try {
        ctx.globalAlpha = route === "hollow" ? alpha * .75 : alpha;
        for (const [x, y, kind] of items) {
          const screenX = Math.round(x - camera * speed - (route === "hollow" ? 70 : 0));
          if (screenX < -170 || screenX > width + 40) continue;
          draw.call(this, ctx, kind, screenX + (worldSpace ? camera : 0), y + (layer === "fore" ? floorY - 474 : 0));
        }
      } finally { ctx.restore(); }
    }

    drawFarObject(ctx, kind, x, y) {
    // 远景物件统一以暗色剪影呈现，强调层次而非细节。
    if (kind === "tree-far") {
      ctx.fillStyle = "#183c2d"; ctx.fillRect(x + 14, y, 9, 150); ctx.fillStyle = "#52be7b"; ctx.fillRect(x, y - 24, 38, 26); ctx.fillRect(x + 6, y - 44, 26, 22);
    } else if (kind === "palace") {
      ctx.fillStyle = "#7e302b"; ctx.fillRect(x, y + 20, 90, 40); ctx.fillRect(x + 8, y + 60, 74, 60); ctx.fillStyle = "#ef5c45"; ctx.fillRect(x + 34, y + 4, 22, 18); ctx.fillRect(x + 8, y + 8, 10, 12); ctx.fillRect(x + 72, y + 8, 10, 12);
    } else if (kind === "mountain-gate") {
      ctx.fillStyle = "#a48a67"; ctx.fillRect(x + 20, y + 30, 50, 90); ctx.fillRect(x + 10, y + 12, 10, 108); ctx.fillRect(x + 70, y + 12, 10, 108); ctx.fillStyle = "#cf9849"; ctx.fillRect(x + 14, y + 4, 62, 16);
    } else if (kind === "blade-stele") {
      ctx.fillStyle = "#8d9aa8"; ctx.fillRect(x + 22, y + 10, 6, 110); ctx.fillRect(x + 12, y, 26, 14); ctx.fillStyle = "#e7e4d6"; ctx.fillRect(x + 24, y + 2, 2, 18);
    } else if (kind === "pavilion") {
      ctx.fillStyle = "#4083a0"; ctx.fillRect(x + 8, y + 24, 64, 40); ctx.fillRect(x + 2, y + 64, 76, 44); ctx.fillStyle = "#8bcce0"; ctx.fillRect(x + 30, y + 4, 20, 22);
    }
    }

    drawMidObject(ctx, kind, x, y) {
    if (kind === "root-pillar") {
      ctx.fillStyle = "#214a38"; ctx.fillRect(x, y, 20, 185); ctx.fillStyle = "#52be7b"; ctx.fillRect(x - 6, y, 32, 10); ctx.fillRect(x + 2, y - 8, 16, 10);
    } else if (kind === "lava-vent") {
      ctx.fillStyle = "#7e302b"; ctx.fillRect(x, y, 26, 40); ctx.fillStyle = "#ef5c45"; ctx.fillRect(x + 6, y + 6, 14, 20); ctx.fillRect(x + 3, y - 6, 20, 8);
    } else if (kind === "stone-lantern") {
      ctx.fillStyle = "#a48a67"; ctx.fillRect(x + 6, y + 22, 12, 40); ctx.fillRect(x + 2, y + 16, 20, 8); ctx.fillRect(x + 4, y, 16, 18); ctx.fillStyle = "#cf9849"; ctx.fillRect(x + 7, y + 4, 10, 6);
    } else if (kind === "ore-vein") {
      ctx.fillStyle = "#526273"; ctx.fillRect(x, y, 18, 60); ctx.fillStyle = "#e7e4d6"; ctx.fillRect(x + 6, y + 10, 4, 30); ctx.fillRect(x + 10, y + 24, 4, 22);
    } else if (kind === "water-reed") {
      ctx.fillStyle = "#246d91"; ctx.fillRect(x + 8, y + 12, 5, 48); ctx.fillRect(x + 2, y + 20, 5, 40); ctx.fillStyle = "#8bcce0"; ctx.fillRect(x + 5, y, 11, 16);
    }
    }

    drawForegroundObject(ctx, kind, x, y) {
      if (kind === "fern") { ctx.fillStyle = "#2f7552"; ctx.fillRect(x, y, 18, 8); ctx.fillRect(x + 5, y - 8, 3, 10); ctx.fillRect(x + 12, y - 6, 3, 8); }
      else if (kind === "ember-rock") { ctx.fillStyle = "#5f2428"; ctx.fillRect(x, y, 20, 10); ctx.fillStyle = "#ef5c45"; ctx.fillRect(x + 5, y - 4, 6, 4); }
      else if (kind === "stone-step") { ctx.fillStyle = "#765638"; ctx.fillRect(x, y, 24, 8); ctx.fillRect(x + 2, y + 8, 20, 6); }
      else if (kind === "sword-shard") { ctx.fillStyle = "#91a8b8"; ctx.fillRect(x + 8, y - 16, 4, 18); ctx.fillStyle = "#dfad4c"; ctx.fillRect(x + 7, y - 4, 6, 6); }
      else if (kind === "wave-ripple") { ctx.fillStyle = "#8bcce0"; ctx.fillRect(x, y, 22, 3); ctx.fillRect(x + 6, y - 4, 14, 2); }
    }

    checkpointFlag(ctx, x, y, active) {
      ctx.fillStyle = "#664e38";
      ctx.fillRect(x - 2, y - 46, 4, 46);
      ctx.fillStyle = active ? "#dfad4c" : "#92947d";
      ctx.fillRect(x + 2, y - 46, 15, 9);
    }

    warningBand(ctx, hazard, floorY, phase, elapsed) {
      ctx.save();
      try {
        const style = {safe:["#79ad93",.22], warning:["#ffd27a",.65], active:["#ff8e68",.88]}[phase];
        ctx.fillStyle = style[0];
        ctx.globalAlpha = style[1] * (phase === "safe" ? 1 : .85 + Math.sin(elapsed*8)*.15);
        for (let x = hazard.x; x < hazard.x + hazard.w; x += 20) {
          ctx.fillRect(x, floorY - 34, Math.min(12, hazard.x + hazard.w - x), 4);
        }
      } finally { ctx.restore(); }
    }
    platform(ctx,realm,p,camera=0,width=960) {
      const t=this.theme(realm), image=t&&this.assets.get(t.tiles);
      if(!image)return false;
      ctx.save();
      try {
        ctx.imageSmoothingEnabled=false;
        const start=Math.max(0,Math.floor((camera-p.x)/32)*32);
        const end=Math.min(p.w,camera+width-p.x+32);
        // 只绘制可见列；碰撞尺寸完全取原数据。
        ctx.beginPath();ctx.rect(p.x,p.y,p.w,p.h);ctx.clip();
        const one=p.collision==="oneway" || (!p.collision&&p.h<40);
        for(let x=start;x<end;x+=32) {
          ctx.drawImage(image,one?32:0,0,32,32,Math.round(p.x+x),Math.round(p.y),32,32);
          if(!one)for(let y=32;y<p.h;y+=32)
            ctx.drawImage(image,64,0,32,32,Math.round(p.x+x),Math.round(p.y+y),32,32);
        }
      } catch(_) {this.assets.reject(t.tiles);return false;} finally {ctx.restore();}
      return true;
    }
    prop(ctx,realm,kind,x,foot,active=false) {
      const t=this.theme(realm), image=t&&this.assets.get(t.props);
      const index={swordstone:0,altar:1,shortcut:2,exit:3}[kind];
      if(!image||index===undefined)return false;
      ctx.save();
      try {
        ctx.imageSmoothingEnabled=false;
        if(active)ctx.filter="brightness(1.25)";
        ctx.drawImage(image,index*64,0,64,96,Math.round(x)-32,Math.round(foot)-90,64,96);
      }catch(_){this.assets.reject(t.props);return false;}finally{ctx.restore();}
      return true;
    }
  }
  root.DaoBladeSceneArt={Renderer};
  if(typeof module!=="undefined"&&module.exports)module.exports={Renderer};
})(globalThis);
