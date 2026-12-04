"use strict";
// 美术资源独立缓存；失败只记一次，绝不影响战斗或再次逐帧请求。
(function(root) {
  const realms = ["fire", "wood", "earth", "metal", "water"];
  const kinds = ["guard", "special", "ranged", "boss"];
  // Large enemy sheets share the connection with the other first-battle assets.
  const imageTimeoutMs = 15000;
  const required = ["idle", "walk", "windup", "strike", "recover", "hurt", "death",
    "dash_windup","dash_strike","dash_recover","cast_windup","cast_strike","cast_recover",
    "heavy_windup","heavy_strike","heavy_recover"];
  const local = p => typeof p === "string" && /^\/static\/sprites\/world-v1\/[a-z0-9-]+\.png$/.test(p);
  const integer = (n, lo, hi) => Number.isInteger(n) && n >= lo && n <= hi;
  function validManifest(m) {
    if (!m || m.schemaVersion !== 1 || !m.families || !m.realms
        || Object.keys(m.families).length !== 20 || Object.keys(m.realms).length !== 5) return false;
    if (m.maps && (Object.keys(m.maps).length !== 10 || !realms.every(r =>
      ["ridge","hollow"].every(route => {
        const scene=m.maps[r+":"+route];
        return scene && local(scene.far) && local(scene.mid);
      })))) return false;
    return realms.every(r => {
      const scene = m.realms[r];
      if (!scene || !["far","mid","tiles","props"].every(k => local(scene[k]))
          || !/^#[0-9a-f]{6}$/i.test(scene.accent)) return false;
      return kinds.every(k => {
        const f = m.families[r+"-"+k];
        if (!f || typeof f.name !== "string" || !local(f.src)
            || !Array.isArray(f.frameSize) || f.frameSize.length !== 2
            || f.frameSize[0] !== (k==="boss"?128:k==="special"?96:64)
            || f.frameSize[1] !== (k==="boss"?144:96)
            || !integer(f.bodyHeight, 10, f.frameSize[1])
            || !Array.isArray(f.foot) || f.foot.length !== 2
            || !f.foot.every((n,i) => integer(n,0,f.frameSize[i]-1))
            || !f.animations) return false;
        return Object.keys(f.animations).length===required.length
          && new Set(Object.values(f.animations).map(a=>a?.row)).size===required.length
          && required.every(a => f.animations[a]) && Object.values(f.animations).every(a =>
          a && integer(a.row,0,31) && integer(a.count,1,4)
          && Number.isFinite(a.fps) && a.fps > 0 && a.fps <= 30);
      });
    });
  }
  function routeScene(manifest, realm, mapId) {
    const id = String(mapId);
    const match = id.match(/^journey-v1:[a-z]+:(ridge|hollow)(?::v2)?$/);
    const route = match?.[1] || (id === "ridge" || id === "hollow" ? id : null);
    return route ? manifest?.maps?.[realm + ":" + route] || null : null;
  }

  function imageSpecs(manifest, realm, mapId) {
    const specs = new Map();
    function addBackground(scene) {
      specs.set(scene.far, [768, 144]);
      specs.set(scene.mid, [768, 96]);
    }
    for (const key of realm ? [realm] : realms) {
      for (const kind of kinds) {
        const family = manifest.families[key + "-" + kind];
        const rows = Math.max(...Object.values(family.animations).map(animation => animation.row)) + 1;
        specs.set(family.src, [family.frameSize[0] * 4, family.frameSize[1] * rows]);
      }
      const scene = manifest.realms[key];
      addBackground(scene);
      specs.set(scene.tiles, [128, 32]);
      specs.set(scene.props, [256, 96]);
    }
    const scenes = realm ? [routeScene(manifest, realm, mapId)] : Object.values(manifest.maps || {});
    for (const scene of scenes) if (scene) addBackground(scene);
    return specs;
  }

  class Assets {
    constructor() {
      this.status = "idle";
      this.images = new Map();
      this.failed = new Set();
      this.requests = new Map();
      this.manifestRequest = null;
      this.allRequest = null;
    }

    // Standalone gallery and benchmark explicitly need all realms.
    load(fetcher = root.fetch?.bind(root), ImageType = root.Image) {
      if (!this.allRequest) this.allRequest = this.loadScope(null, null, fetcher, ImageType);
      return this.allRequest;
    }

    loadRealm(realm, mapId, fetcher = root.fetch?.bind(root), ImageType = root.Image) {
      if (!realms.includes(realm)) return Promise.resolve(false);
      return this.loadScope(realm, mapId, fetcher, ImageType);
    }

    async loadScope(realm, mapId, fetcher, ImageType) {
      if (!this.manifestRequest) this.manifestRequest = this.loadManifest(fetcher, ImageType);
      if (!await this.manifestRequest) return false;
      const specs = imageSpecs(this.manifest, realm, mapId);
      await Promise.all([...specs].map(([src, size]) => this.loadImage(src, size, ImageType)));
      this.status = "ready";
      return true;
    }

    async loadManifest(fetcher, ImageType) {
      this.status = "loading";
      try {
        if (!fetcher || !ImageType) throw new Error("No image loader");
        const response = await fetcher("/static/sprites/world-v1/manifest.json");
        if (!response.ok) throw new Error("Manifest unavailable");
        const manifest = await response.json();
        if (!validManifest(manifest)) throw new Error("Invalid art manifest");
        this.manifest = manifest;
        return true;
      } catch (_) {
        this.status = "failed";
        return false;
      }
    }

    loadImage(src, size, ImageType) {
      if (this.requests.has(src)) return this.requests.get(src);
      const request = new Promise(resolve => {
        let image, timer, settled = false;
        const finish = okay => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          if (okay && image.naturalWidth === size[0] && image.naturalHeight === size[1]) this.images.set(src, image);
          else this.failed.add(src);
          resolve();
        };
        try {
          image = new ImageType();
          timer = setTimeout(() => finish(false), imageTimeoutMs);
          image.onload = () => finish(true);
          image.onerror = () => finish(false);
          image.src = src;
        } catch (_) { finish(false); }
      });
      this.requests.set(src, request);
      return request;
    }

    get(src) { return this.failed.has(src) ? null : this.images.get(src) || null; }
    reject(src) { this.failed.add(src); this.images.delete(src); }
  }
  const api = { Assets, validManifest, routeScene, shared: new Assets() };
  root.DaoBladeWorldAssets = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(globalThis);
