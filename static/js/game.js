"use strict";

const RULES = globalThis.DaoBladeRules.createRuntime(globalThis.DaoBladeRuleset);
const { elements: ELEMENTS, trigrams: TRIGRAMS, affixes: AFFIXES, qualities: QUALITY } = RULES.config;

const REALMS = {
  metal: { bg: ["#111b29", "#526273"], enemies: ["铁甲傀儡", "飞刃机关"], boss: "白帝剑卫", title: "剑冢" },
  wood: { bg: ["#071d1a", "#2f7552"], enemies: ["藤甲妖", "毒蕈灵"], boss: "青木药王", title: "林间山径" },
  water: { bg: ["#07182a", "#246d91"], enemies: ["寒潭水鬼", "冰晶鱼妖"], boss: "玄水蛟影", title: "寒潭栈道" },
  fire: { bg: ["#241018", "#9b3028"], enemies: ["熔岩剑卒", "赤焰刀客", "火羽术士"], boss: "离火剑魁", title: "熔岩山口" },
  earth: { bg: ["#201a14", "#765638"], enemies: ["石甲俑", "沙暴灵"], boss: "镇岳山君", title: "山门遗迹" },
};

// 五境空间差异：主路始终贯通（主地面连续），ledges 是可站立高台构成的支路；
// 每境通过不同平台结构形成差异化的探索体验，而非仅坐标不同。
// 每境 altars 恰好 2 个，且祭坛底部紧贴某平台顶部（altar.y + 28 === platform.y）。
// hazards 是地面危险区 [x, w]；checkpoint 是途中稳定锚点；exit 标记出口/首领入口方向。
const REALM_LAYOUTS = {
  // 木境：林间山径，入门平缓、侧上方根桥支路、少量高差。路径清楚、易于辨认。
  wood: {
    ledges: [[470, 408, 220], [730, 356, 170], [1180, 348, 185], [1420, 402, 190], [1780, 352, 165], [2120, 400, 200], [2480, 356, 180]],
    altars: [[790, 356], [1840, 352]],
    hazards: [[1100, 80], [2350, 90]],
    checkpoint: 620,
    exit: 3060,
  },
  // 火境：熔岩山口，有安全观察位的周期危险段，高台为躲避留出空间。
  fire: {
    ledges: [[440, 406, 210], [720, 350, 175], [1010, 410, 200], [1300, 348, 190], [1590, 352, 175], [1900, 406, 205], [2320, 350, 190], [2600, 404, 180]],
    altars: [[780, 350], [1650, 352]],
    hazards: [[1160, 95], [2180, 90]],
    checkpoint: 560,
    exit: 3050,
  },
  // 土境：山门石阶，宽窄空间转换 + 重击躲避区（多层阶）。
  earth: {
    ledges: [[460, 422, 220], [760, 368, 165], [960, 322, 185], [1300, 408, 210], [1620, 360, 170], [2000, 404, 220], [2400, 356, 175]],
    altars: [[830, 368], [1680, 360]],
    hazards: [[1120, 85], [2280, 95]],
    checkpoint: 600,
    exit: 3040,
  },
  // 金境：剑冢廊道，直线威胁与侧向躲避空间。
  metal: {
    ledges: [[430, 414, 200], [690, 356, 175], [960, 402, 220], [1280, 350, 180], [1600, 404, 200], [1900, 352, 180], [2240, 402, 210], [2560, 354, 170]],
    altars: [[750, 356], [1960, 352]],
    hazards: [[1080, 90], [2460, 95]],
    checkpoint: 540,
    exit: 3060,
  },
  // 水境：寒潭栈道，路径折返视觉与延迟机关段。
  water: {
    ledges: [[480, 412, 190], [740, 356, 185], [1000, 404, 195], [1320, 350, 180], [1640, 356, 175], [1960, 404, 200], [2340, 352, 185], [2620, 404, 175]],
    altars: [[800, 356], [1700, 356]],
    hazards: [[1160, 100], [2480, 95]],
    checkpoint: 590,
    exit: 3060,
  },
};

// 每境场景装饰物件：纯视觉层次（远景/中景/前景），不参与碰撞与判定。
// 每种物件是 [x, y, 变体参数] 的静态配置；绘制时按相机做视差滚动。
// 借鉴意象：金境剑冢/矿脉，木境林间/根桥，水境寒潭/栈道，火境熔岩/宫阙，土境山门/石阶。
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

const DEFAULT_STATE = () => RULES.defaultState();

let saveData = DEFAULT_STATE();
let currentUser = null;
let csrfToken = "";
let saveRevision = 0;
let saveBlocked = false;
let saveQueue = Promise.resolve();
let selectedBeadId = null;
let pendingSocket = null;
let keepSocketPreview = false;
let activeGame = null;
let toastTimer = 0;
let pendingRebindListener = null;
const DEFAULT_CONTROLS = Object.freeze({ left: "KeyA", right: "KeyD", jump: "Space", slash: "KeyJ", block: "KeyK", qi: "KeyL", dao: "KeyQ", dao2: "KeyE", dash: "ShiftLeft", pause: "Escape" });
let controls = loadControls();
let feedback = loadFeedback();
let audioContext = null;
const ACTION_LABELS = { left: "左移", right: "右移", jump: "跳跃", slash: "劈砍", block: "格挡", qi: "剑气", dao: "技能一", dao2: "技能二", dash: "闪避", pause: "暂停" };

const $ = selector => document.querySelector(selector);
const $$ = selector => [...document.querySelectorAll(selector)];
const esc = value => String(value).replace(/[&<>'"]/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;" }[char]));
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const randomItem = items => items[Math.floor(Math.random() * items.length)];
const elementColor = key => key ? ELEMENTS[key].color : "#dce8ee";

function loadControls() {
  try {
    const saved = JSON.parse(localStorage.getItem("daoblade-controls") || "null");
    if (saved && Object.keys(DEFAULT_CONTROLS).filter(key => key !== "dao2").every(key => typeof saved[key] === "string" && saved[key])) return { ...DEFAULT_CONTROLS, ...saved };
  } catch (_) { /* 损坏的本地设置使用默认按键。 */ }
  return { ...DEFAULT_CONTROLS };
}

function loadFeedback() {
  try {
    const saved = JSON.parse(localStorage.getItem("daoblade-feedback") || "null");
    if (saved && typeof saved.shake === "boolean" && typeof saved.sound === "boolean") return saved;
  } catch (_) { /* 损坏的本地设置使用默认效果。 */ }
  return { shake: true, sound: false };
}

function playHitSound(parry = false) {
  if (!feedback.sound || !window.AudioContext) return;
  try {
    audioContext ||= new window.AudioContext();
    const oscillator = audioContext.createOscillator();
    const gain = audioContext.createGain();
    oscillator.type = parry ? "triangle" : "square";
    oscillator.frequency.setValueAtTime(parry ? 740 : 180, audioContext.currentTime);
    oscillator.frequency.exponentialRampToValueAtTime(parry ? 420 : 90, audioContext.currentTime + .075);
    gain.gain.setValueAtTime(.025, audioContext.currentTime);
    gain.gain.exponentialRampToValueAtTime(.001, audioContext.currentTime + .08);
    oscillator.connect(gain).connect(audioContext.destination);
    oscillator.start(); oscillator.stop(audioContext.currentTime + .085);
  } catch (_) { /* 浏览器禁止音频时游戏仍正常运行。 */ }
}

function actionForCode(code) {
  if (code === "KeyW" && controls.jump === "Space") return "jump";
  if (code === "ShiftRight" && controls.dash === "ShiftLeft") return "dash";
  return Object.keys(controls).find(action => controls[action] === code) || null;
}

function keyLabel(code) {
  return code.replace(/^Key|^Digit/, "").replace("ShiftLeft", "Shift").replace("Escape", "Esc").replace("Space", "空格").replace("Arrow", "方向");
}

function renderControls() {
  $$('[data-control]').forEach(node => { node.textContent = keyLabel(controls[node.dataset.control]); });
  $("#control-settings").innerHTML = Object.entries(ACTION_LABELS).map(([action, label]) => `<button type="button" class="pixel-button" data-rebind="${action}"><span>${label}</span><kbd>${keyLabel(controls[action])}</kbd></button>`).join("");
  $$('[data-rebind]').forEach(button => button.addEventListener("click", () => {
    if (pendingRebindListener) window.removeEventListener("keydown", pendingRebindListener, true);
    $$('[data-rebind]').forEach(other => other.classList.remove("listening"));
    button.classList.add("listening"); button.querySelector("kbd").textContent = "请按键";
    const listener = event => {
      event.preventDefault(); event.stopPropagation();
      window.removeEventListener("keydown", listener, true);
      pendingRebindListener = null;
      const action = button.dataset.rebind;
      if (event.code !== "Escape" || action === "pause") {
        if (Object.entries(controls).some(([key, value]) => key !== action && value === event.code)) showToast("该按键已被其他动作使用", true);
        else { controls[action] = event.code; localStorage.setItem("daoblade-controls", JSON.stringify(controls)); }
      }
      renderControls();
    };
    pendingRebindListener = listener;
    window.addEventListener("keydown", listener, true);
  }));
}

function showToast(message, danger = false) {
  const toast = $("#toast");
  toast.textContent = message;
  toast.style.borderColor = danger ? "#ef5c45" : "#dfad4c";
  toast.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("show"), 2800);
}

async function loadState() {
  try {
    const response = await fetch("/api/state");
    if (!response.ok) throw new Error("无法读取服务器存档");
    const payload = await response.json();
    saveData = payload.state;
    saveRevision = payload.revision;
    saveBlocked = false;
    localStorage.setItem(backupKey(), JSON.stringify(saveData));
    $("#save-status").textContent = "SQLite 已连接";
  } catch (error) {
    const backup = localStorage.getItem(backupKey());
    try { saveData = backup ? JSON.parse(backup) : DEFAULT_STATE(); }
    catch (_) { saveData = DEFAULT_STATE(); }
    saveBlocked = Boolean(currentUser);
    $("#save-status").textContent = "本地备用存档";
    showToast("服务器存档不可用，已切换到浏览器备用存档", true);
  }
  normalizeState();
  renderAll();
}

function normalizeState() {
  const fresh = DEFAULT_STATE();
  saveData.player = { ...fresh.player, ...(saveData.player || {}) };
  saveData.inventory = Array.isArray(saveData.inventory) ? saveData.inventory : [];
  saveData.cultivation = { ...fresh.cultivation, ...(saveData.cultivation || {}) };
  saveData.loadout = { ...fresh.loadout, ...(saveData.loadout || {}) };
  saveData.progress = { ...fresh.progress, ...(saveData.progress || {}) };
  saveData.progress.clears = { ...fresh.progress.clears, ...(saveData.progress.clears || {}) };
}

async function saveState(message = "进度已保存") {
  localStorage.setItem(backupKey(), JSON.stringify(saveData));
  if (saveBlocked) return showToast("存档尚未同步，请重新登录或刷新后检查", true);
  const accountId = currentUser?.id || null;
  saveQueue = saveQueue.then(async () => {
    if (saveBlocked || accountId !== (currentUser?.id || null)) return;
    try {
      const requestBody = currentUser ? { state: saveData, revision: saveRevision } : saveData;
      const response = await fetch("/api/state", { method: "POST", headers: { "Content-Type": "application/json", "X-CSRF-Token": csrfToken }, body: JSON.stringify(requestBody) });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "保存失败");
      saveRevision = payload.revision;
      $("#save-status").textContent = "进度已保存";
      if (message) showToast(message);
    } catch (error) {
      saveBlocked = Boolean(currentUser);
      $("#save-status").textContent = "存档未同步";
      showToast(`存档未同步：${error.message}。请检查后刷新。`, true);
    }
  });
  return saveQueue;
}

function backupKey() { return currentUser ? `daoblade-backup-user-${currentUser.id}` : "daoblade-backup"; }

async function initializeSession() {
  try {
    const response = await fetch("/api/auth/me");
    if (!response.ok) throw new Error("无法检查登录状态");
    const payload = await response.json();
    currentUser = payload.user;
    csrfToken = payload.csrf_token;
  } catch (_) { currentUser = null; }
  renderAccount();
  await loadState();
}

function renderAccount() {
  $("#account-label").textContent = currentUser ? `剑客 ${currentUser.username}` : "游客试玩";
  $("#account-login").hidden = Boolean(currentUser);
  $("#account-logout").hidden = !currentUser;
  $("#account-import").hidden = !currentUser;
}

async function submitAccount(action) {
  if (activeGame && !activeGame.finished) return showToast("请先退出当前闯关再切换账号", true);
  await saveQueue;
  const username = $("#account-username").value.trim();
  const password = $("#account-password").value;
  try {
    const response = await fetch(`/api/auth/${action}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ username, password }) });
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.error || "账号操作失败");
    if (activeGame) { activeGame.destroy(); activeGame = null; }
    currentUser = payload.user;
    csrfToken = payload.csrf_token;
    selectedBeadId = null;
    pendingSocket = null;
    $("#account-password").value = "";
    $("#account-dialog").close();
    renderAccount();
    await loadState();
    showPanel("sanctuary");
    showToast(`欢迎，${currentUser.username}`);
  } catch (error) { showToast(error.message, true); }
}

function showPanel(name) {
  if (name !== "game" && activeGame?.defeat) {
    activeGame.destroy(); activeGame = null;
  }
  if (activeGame && name !== "game" && !activeGame.finished) activeGame.setPause(true);
  $$(".panel").forEach(panel => panel.classList.toggle("active", panel.id === `panel-${name}`));
  $$(".nav-button").forEach(button => button.classList.toggle("active", button.dataset.panel === name));
  if (name === "inventory") renderInventory();
  if (name === "cultivation") renderCultivation();
  if (name === "realms") renderRealms();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

// 为现有界面保留调用名；计算只有独立规则适配器一份实现。
function elementTotals(state = saveData) { return RULES.elementTotals(state); }
function primarySecondary(state = saveData) { return RULES.primarySecondary(state); }
function socketedBeads(state = saveData) { return RULES.socketedBeads(state); }
function getAffixTotals(state = saveData) { return RULES.getAffixTotals(state); }
function calculateStats(state = saveData) { return RULES.calculateStats(state); }

function renderHeader() {
  const stats = calculateStats();
  $("#spirit-value").textContent = saveData.player.spirit;
  $("#primary-label").textContent = stats.primary ? ELEMENTS[stats.primary].zh : "未定";
  $("#primary-label").style.color = stats.primary ? elementColor(stats.primary) : "#9aabbd";
  $("#secondary-label").textContent = stats.secondary ? ELEMENTS[stats.secondary].zh : "未定";
  $("#secondary-label").style.color = stats.secondary ? elementColor(stats.secondary) : "#9aabbd";
  $("#inventory-count").textContent = saveData.inventory.length;
  $("#runs-value").textContent = saveData.progress.runs;
  $("#victories-value").textContent = saveData.progress.victories;
  $("#socketed-value").textContent = `${socketedBeads().length} / 24`;
  const cleared = Object.values(saveData.progress.clears).filter(value => value > 0).length;
  $("#realm-clear-value").textContent = `${cleared} / 5`;
}

function renderRealms() {
  $("#realm-grid").innerHTML = Object.entries(ELEMENTS).map(([key, element]) => {
    const realm = REALMS[key];
    const clears = saveData.progress.clears[key];
    return `<article class="realm-card" style="--realm-color:${element.color}">
      <span class="realm-symbol">${element.symbol}</span><h3>${element.realm}</h3><small>通关 ${clears} 次</small>
      <p>${element.desc}</p><ul>${realm.enemies.map(name => `<li>${name}</li>`).join("")}<li>首领：${realm.boss}</li></ul>
      <p>主要掉落：${element.drops}</p><button class="pixel-button" data-start-realm="${key}">进入试炼</button>
    </article>`;
  }).join("");
  $$('[data-start-realm]').forEach(button => button.addEventListener("click", () => startRealm(button.dataset.startRealm)));
}

function qualityForDrop() {
  const roll = Math.random();
  return roll < .65 ? 1 : roll < .9 ? 2 : 3;
}

function nextId() { return `bead-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`; }

function makeBead(elementKey, forcedQuality = null) {
  const quality = forcedQuality || qualityForDrop();
  const shuffled = [...AFFIXES[elementKey]].sort(() => Math.random() - .5).slice(0, quality);
  const nouns = { metal: ["断锋", "鸣铁", "白藏"], wood: ["青芽", "长生", "灵藤"], water: ["玄潮", "寒渊", "流光"], fire: ["赤心", "焚羽", "离焰"], earth: ["镇岳", "厚土", "岩魂"] };
  return {
    id: nextId(), element: elementKey, quality, level: quality, xp: 0,
    name: `${randomItem(nouns[elementKey])}·${QUALITY[quality].zh}珠`,
    affixes: shuffled.map(([key, label, base]) => ({ key, label, value: base + Math.floor(Math.random() * 4) })),
  };
}

function beadStyle(bead) { return `--element-color:${ELEMENTS[bead.element].color};--quality-color:${QUALITY[bead.quality].color}`; }

function renderInventory() {
  const list = $("#bead-list");
  if (!saveData.inventory.length) {
    list.innerHTML = '<div class="empty-message">珠匣尚空。前往五行秘境击败首领，即可获得第一批灵珠。</div>';
    $("#bead-detail").className = "bead-detail empty";
    $("#bead-detail").textContent = "选择一颗灵珠查看词条";
    return;
  }
  list.innerHTML = saveData.inventory.map(bead => `<button class="bead-card ${bead.id === selectedBeadId ? "selected" : ""}" data-bead-id="${esc(bead.id)}" style="${beadStyle(bead)}">
    <span class="bead-icon">${ELEMENTS[bead.element].zh}</span><h3>${esc(bead.name)}</h3><small>${QUALITY[bead.quality].zh} · 等级 ${bead.level} · ${bead.affixes.length} 词条</small>
  </button>`).join("");
  $$('[data-bead-id]').forEach(button => button.addEventListener("click", () => selectBead(button.dataset.beadId)));
  if (selectedBeadId) {
    const bead = saveData.inventory.find(item => item.id === selectedBeadId);
    if (bead) renderBeadDetail(bead); else selectedBeadId = null;
  }
}

function selectBead(id) {
  selectedBeadId = id;
  renderInventory();
  const bead = saveData.inventory.find(item => item.id === id);
  if (bead) renderBeadDetail(bead);
}

function renderBeadDetail(bead) {
  const detail = $("#bead-detail");
  detail.className = "bead-detail";
  detail.style.cssText = beadStyle(bead);
  const nextXp = bead.level * 30;
  detail.innerHTML = `<span class="bead-icon">${ELEMENTS[bead.element].zh}</span><h3>${esc(bead.name)}</h3>
    <p>${QUALITY[bead.quality].zh}灵珠 · 初始等级 ${bead.quality}</p><p>当前修为：${bead.xp} / ${nextXp}</p>
    <ul class="affix-list">${bead.affixes.map(a => `<li>${esc(a.label)} +${a.value}%</li>`).join("")}</ul>
    <p class="warning">镶嵌后无法取下。低阶灵珠可通过闯关升级并补充词条。</p>
    <button class="pixel-button primary wide" id="go-socket">前往八卦图选择道路</button>`;
  $("#go-socket").addEventListener("click", () => showPanel("cultivation"));
}

function renderCultivation() {
  const board = $("#bagua-board");
  board.querySelectorAll(".path-line,.path-label,.cultivation-node").forEach(node => node.remove());
  const selected = saveData.inventory.find(item => item.id === selectedBeadId) || null;
  const boardSize = Math.min(board.clientWidth || 700, 700);
  const radiusSteps = [105, 178, 250];
  Object.entries(TRIGRAMS).forEach(([key, trigram]) => {
    const line = document.createElement("div");
    line.className = "path-line";
    line.style.transform = `rotate(${trigram.angle}deg)`;
    board.appendChild(line);
    const radians = trigram.angle * Math.PI / 180;
    const label = document.createElement("div");
    label.className = "path-label";
    label.style.left = `calc(50% + ${Math.cos(radians) * 285}px)`;
    label.style.top = `calc(50% + ${Math.sin(radians) * 285}px)`;
    label.textContent = `${trigram.zh} · ${trigram.use}`;
    board.appendChild(label);
    const slots = saveData.cultivation[key];
    const nextIndex = slots.findIndex(bead => bead === null);
    radiusSteps.forEach((radius, index) => {
      const bead = slots[index];
      const node = document.createElement("button");
      const ready = selected && index === nextIndex && canSocket(key, index);
      node.className = `cultivation-node ${bead ? "filled" : ""} ${ready ? "available" : ""}`;
      node.style.left = `calc(50% + ${Math.cos(radians) * radius}px)`;
      node.style.top = `calc(50% + ${Math.sin(radians) * radius}px)`;
      node.title = bead ? `${bead.name}：${trigram.effects[index]}` : `${trigram.zh}卦${index + 1}层：${trigram.effects[index]}`;
      node.textContent = bead ? ELEMENTS[bead.element].zh : String(index + 1);
      if (bead) node.style.setProperty("--element-color", ELEMENTS[bead.element].color);
      node.disabled = !bead && !ready;
      node.addEventListener("click", () => bead ? showToast(`${bead.name} · ${trigram.effects[index]}`) : openSocketDialog(key, index));
      board.appendChild(node);
    });
  });
  $("#path-legend").innerHTML = Object.values(TRIGRAMS).map(t => `<span><b>${t.zh}</b> ${t.use}</span>`).join("");
  const totals = elementTotals();
  const max = Math.max(...Object.values(totals), 10);
  $("#element-bars").innerHTML = Object.entries(ELEMENTS).map(([key, element]) => `<div class="element-row" style="--element-color:${element.color}"><b>${element.zh}</b><span class="element-track"><i style="width:${Math.max(5, totals[key] / max * 100)}%"></i></span><em>${totals[key]}</em></div>`).join("");
  $("#selected-bead-summary").innerHTML = selected ? `<b style="color:${QUALITY[selected.quality].color}">${esc(selected.name)}</b><br>${ELEMENTS[selected.element].zh}行 · 等级 ${selected.level}<br><small>点击任意闪烁节点选择道路</small>` : "请先在珠匣选择灵珠";
  $("#current-build").innerHTML = buildSummary(saveData);
  renderLoadout();
}

function canSocket(key, layer) {
  if (layer === 0) return true;
  const previous = saveData.cultivation[key][layer - 1];
  return Boolean(previous && previous.level >= layer + 1);
}

function renderLoadout() {
  const names = { active: "主动技能", passive: "心法" };
  $("#loadout-panel").innerHTML = Object.entries(names).map(([kind, label]) => {
    const requiredLayer = kind === "active" ? 1 : 0;
    const learned = Object.keys(TRIGRAMS).filter(key => saveData.cultivation[key][requiredLayer]);
    return `<div class="loadout-group"><h3>${label}</h3><div>${saveData.loadout[kind].map((selected, slot) =>
      `<label>${kind === "active" ? (slot === 0 ? "Q" : "E") : `心法 ${slot + 1}`}<select data-equip-kind="${kind}" data-equip-slot="${slot}">
      <option value="">空栏位</option>${learned.map(key => `<option value="${key}" ${selected === key ? "selected" : ""}>${TRIGRAMS[key].zh} · ${kind === "active" ? TRIGRAMS[key].skill : TRIGRAMS[key].effects[0]}</option>`).join("")}</select></label>`).join("")}</div></div>`;
  }).join("");
  $$('[data-equip-kind]').forEach(select => select.addEventListener("change", async () => {
    if (activeGame && !activeGame.finished) { renderLoadout(); return showToast("请在关外调整配招", true); }
    const kind = select.dataset.equipKind;
    const slot = Number(select.dataset.equipSlot);
    const choice = select.value || null;
    if (choice && saveData.loadout[kind].includes(choice)) { renderLoadout(); return showToast("同一卦路不能重复装备", true); }
    saveData.loadout[kind][slot] = choice;
    renderCultivation();
    await saveState("出战配置已保存");
  }));
}

function moveDescriptions(stats) {
  const styles = {
    metal: ["第三剑延长剑锋并增强破甲", "反击更适合穿透正面防线", "剑气可额外穿透两名敌人"],
    wood: ["灵种叠层，第三剑消耗灵种恢复生命", "完美格挡小幅回血", "剑气快速种下灵种"],
    water: ["劈砍附加寒滞", "完美格挡令近敌减速", "剑气延长控制时间"],
    fire: ["劈砍点燃，第三剑引爆燃烧", "完美格挡强化下一剑", "剑气延长燃烧"],
    earth: ["第三剑重击并击退", "完美格挡获得护盾", "剑气稳定击退敌人"],
  };
  return styles[stats.primary] || ["标准三段连斩", "完美格挡后按劈砍反击", "标准远程剑气"];
}

function buildSummary(state) {
  const stats = calculateStats(state);
  const moves = moveDescriptions(stats);
  const main = stats.primary ? ELEMENTS[stats.primary].zh : "未定";
  const sub = stats.secondary ? ELEMENTS[stats.secondary].zh : "未定";
  const values = Object.entries(ELEMENTS).map(([key, item]) => `${item.zh}${stats.totals[key]}`).join(" · ");
  return `<div class="build-preview"><p>${values}</p><p>主修 ${main} · 辅修 ${sub} · 攻击 ${stats.attack.toFixed(1)} · 生命 ${stats.hpMax} · 剑意 ${stats.qiMax}</p>
    <p>劈砍：${moves[0]}</p><p>格挡：${moves[1]}</p><p>剑气：${moves[2]}</p>
    <p>出战：${stats.loadout.active.map(key => key ? `${TRIGRAMS[key].zh}·${TRIGRAMS[key].skill}` : "空").join(" / ")}；心法：${stats.loadout.passive.map(key => key ? TRIGRAMS[key].zh : "空").join(" / ")}</p></div>`;
}

function previewSocketState(socket = pendingSocket) {
  const state = JSON.parse(JSON.stringify(saveData));
  if (!socket) return state;
  const index = state.inventory.findIndex(bead => bead.id === socket.beadId);
  if (index < 0 || state.cultivation[socket.trigramKey]?.[socket.layer] !== null) return state;
  state.cultivation[socket.trigramKey][socket.layer] = state.inventory.splice(index, 1)[0];
  return state;
}

function openSocketDialog(trigramKey, layer) {
  const bead = saveData.inventory.find(item => item.id === selectedBeadId);
  if (!bead) return showToast("请先在珠匣选择一颗灵珠", true);
  if (!canSocket(trigramKey, layer)) return showToast("前一层灵珠尚需继续修炼", true);
  pendingSocket = { trigramKey, layer, beadId: bead.id };
  const trigram = TRIGRAMS[trigramKey];
  $("#socket-title").textContent = `${trigram.zh}卦 · ${["入门", "化境", "道法"][layer]}层`;
  $("#socket-preview").innerHTML = `<p><b style="color:${ELEMENTS[bead.element].color}">${esc(bead.name)}</b></p><p>${esc(trigram.effects[layer])}</p>
    <div class="preview-grid"><div><b>当前</b>${buildSummary(saveData)}</div><div><b>镶嵌后</b>${buildSummary(previewSocketState())}</div></div>`;
  $("#socket-dialog").showModal();
}

async function confirmSocket(event) {
  event.preventDefault();
  if (!pendingSocket) return;
  const { trigramKey, layer, beadId } = pendingSocket;
  const index = saveData.inventory.findIndex(item => item.id === beadId);
  if (index < 0 || saveData.cultivation[trigramKey][layer] || !canSocket(trigramKey, layer)) return;
  const [bead] = saveData.inventory.splice(index, 1);
  saveData.cultivation[trigramKey][layer] = bead;
  saveData.player.spirit += bead.level;
  const kind = layer === 0 ? "passive" : layer === 1 ? "active" : null;
  if (kind) {
    const empty = saveData.loadout[kind].indexOf(null);
    if (empty >= 0) saveData.loadout[kind][empty] = trigramKey;
  }
  selectedBeadId = null;
  pendingSocket = null;
  $("#socket-dialog").close();
  renderAll();
  await saveState(`${bead.name} 已永久镶入${TRIGRAMS[trigramKey].zh}卦`);
}

function renderAll() { renderHeader(); renderRealms(); renderInventory(); renderCultivation(); }

function grantBeadExperience(amount) {
  const evolved = [];
  socketedBeads().forEach(bead => {
    bead.xp += amount;
    while (bead.level < RULES.config.limits.bead_level && bead.xp >= bead.level * 30) {
      bead.xp -= bead.level * 30;
      bead.level += 1;
      saveData.player.spirit += 1;
      const targetAffixes = bead.level >= 6 ? 3 : bead.level >= 3 ? 2 : 1;
      if (bead.affixes.length < targetAffixes) {
        const options = AFFIXES[bead.element].filter(([key]) => !bead.affixes.some(item => item.key === key));
        if (options.length) {
          const [key, label, base] = randomItem(options);
          bead.affixes.push({ key, label, value: base + Math.floor(Math.random() * 4) });
        }
      }
      evolved.push(bead.name);
    }
  });
  return evolved;
}

function startRealm(key, options = {}) {
  showPanel("game");
  if (activeGame) activeGame.destroy();
  activeGame = new BattleGame(key, options);
  activeGame.start();
}

class BattleGame {
  constructor(realmKey, options = {}) {
    this.realmKey = realmKey;
    this.practice = Boolean(options.practice);
    this.realm = REALMS[realmKey];
    this.element = ELEMENTS[realmKey];
    this.canvas = $("#game-canvas");
    this.ctx = this.canvas.getContext("2d");
    this.ctx.imageSmoothingEnabled = false;
    this.width = this.canvas.width;
    this.height = this.canvas.height;
    this.worldWidth = 3200;
    this.floorY = 474;
    this.cameraX = 0;
    this.pause = false;
    this.finished = false;
    this.disposed = false;
    this.defeat = null;
    this.lastTime = performance.now();
    this.elapsed = 0;
    this.screenShake = 0;
    this.hitStop = 0;
    this.shockwaveAttackId = -1;
    this.keys = new Set();
    this.projectiles = [];
    this.particles = [];
    this.skillEffects = [];
    this.snapshot = RULES.createCombatSnapshot(options.state || saveData);
    this.stats = this.snapshot.stats;
    this.characterArt = globalThis.DaoBladeCharacterArt?.renderer || null;
    if (this.characterArt) void this.characterArt.load();
    this.player = this.makePlayer();
    const layout = REALM_LAYOUTS[realmKey];
    this.platforms = [{ x: 0, y: this.floorY, w: this.worldWidth, h: 80 }, ...layout.ledges.map(([x, y, w]) => ({ x, y, w, h: 22 }))];
    this.altars = this.practice ? [] : layout.altars.map(([x, y]) => ({ x, y: y - 28, taken: false }));
    this.hazards = this.practice ? [] : layout.hazards.map(([x, w]) => ({ x, w }));
    this.hazardTimer = 0;
    // 空间锚点：途中检查点与出口（首领入口）方向，仅作视觉与导航，不参与碰撞。
    this.checkpoint = layout.checkpoint;
    this.exitX = layout.exit;
    this.exitUnlocked = false;
    this.decor = buildRealmDecor(realmKey);
    this.enemies = this.practice ? [this.enemy("dummy", "试剑木桩", 620, 99999, "dummy")] : this.makeEnemies();
    this.boundKeyDown = event => this.keyDown(event);
    this.boundKeyUp = event => this.keyUp(event);
    this.boundBlur = () => this.setPause(true);
    this.boundVisibility = () => { if (document.hidden) this.setPause(true); };
  }

  makePlayer() {
    return { x: 120, y: this.floorY - 70, w: 38, h: 70, vx: 0, vy: 0, face: 1, onGround: true, hp: this.stats.hpMax, qi: this.stats.qiMax, invuln: 0, slash: 0, slashDuration: .28, slashCooldown: 0, qiCast: 0, qiCooldown: 0, skillCooldowns: [0, 0], attackId: 0, combo: 0, lastSlashAt: -10, blocking: false, blockStarted: -10, parryArmed: 0, parryLock: 0, counterWindow: 0, counterAttack: false, blockFlash: 0, dash: 0, dashCooldown: 0, dashDirection: 1, jumpCount: 0, jumpBuffer: 0, coyote: .1, queuedSlash: 0, hurt: 0, shield: 0, shieldTime: 0, flameBuff: 0, healCooldown: 0, animTime: 0 };
  }

  makeEnemies() {
    if (this.realmKey === "fire") {
      return [
        this.enemy("melee", this.realm.enemies[0], 610, 64, "swordsman"),
        this.enemy("charger", this.realm.enemies[1], 1010, 72, "charger"),
        this.enemy("melee", this.realm.enemies[0], 1460, 70, "swordsman"),
        this.enemy("ranged", this.realm.enemies[2], 1900, 58, "caster"),
        this.enemy("charger", this.realm.enemies[1], 2350, 82, "charger"),
        this.enemy("boss", this.realm.boss, 2860, 280, "boss"),
      ];
    }
    const special = { metal: "guard", wood: "stalker", water: "skirmisher", earth: "crusher" }[this.realmKey];
    const normal = [
      this.enemy("melee", this.realm.enemies[0], 670, 60, special), this.enemy("melee", this.realm.enemies[0], 1070, 58),
      this.enemy("ranged", this.realm.enemies[1], 1500, 52, this.realmKey === "water" ? "binder" : "caster"), this.enemy("melee", this.realm.enemies[0], 1930, 70, special),
      this.enemy("melee", this.realm.enemies[0], 2390, 76), this.enemy("boss", this.realm.boss, 2860, 240, "boss"),
    ];
    return normal;
  }

  enemy(kind, name, x, hp, variant = kind) {
    const boss = kind === "boss";
    const height = boss ? 100 : variant === "caster" ? 64 : 62;
    const width = boss ? 66 : variant === "charger" ? 48 : 42;
    return { kind, variant, name, x, y: this.floorY - height, w: width, h: height, hp, maxHp: hp, vx: 0, face: -1, attackCd: .8 + Math.random(), attackState: "idle", attackTimer: 0, attackType: "", attackHit: false, attackDirection: -1, comboStep: 0, hurt: 0, burn: 0, burnTick: 0, slow: 0, chill: 0, seeds: 0, dead: false, lastHit: -1 };
  }

  start() {
    $("#realm-name").textContent = this.practice ? "练功场 · 临时试招" : `${this.element.zh} · ${this.element.realm}`;
    $("#objective-text").textContent = this.practice ? "木桩会恢复，不结算战利品" : `击败 ${this.realm.enemies.join("、")}与${this.realm.boss}`;
    if (!this.practice) { saveData.progress.runs += 1; void saveState(""); }
    $("#pause-overlay").classList.add("hidden");
    window.addEventListener("keydown", this.boundKeyDown);
    window.addEventListener("keyup", this.boundKeyUp);
    window.addEventListener("blur", this.boundBlur);
    document.addEventListener("visibilitychange", this.boundVisibility);
    this.bindTouch();
    this.updateHud();
    requestAnimationFrame(time => this.loop(time));
  }

  destroy() {
    this.disposed = true;
    this.finished = true;
    if (this.defeat) { this.defeat.resolve(false); this.defeat = null; }
    window.removeEventListener("keydown", this.boundKeyDown);
    window.removeEventListener("keyup", this.boundKeyUp);
    window.removeEventListener("blur", this.boundBlur);
    document.removeEventListener("visibilitychange", this.boundVisibility);
    this.clearInput();
    $("#pause-overlay").classList.add("hidden");
  }

  clearInput() { this.keys.clear(); this.player.blocking = false; this.player.parryArmed = 0; this.player.queuedSlash = 0; this.player.jumpBuffer = 0; }

  quit() { const target = this.practice ? "cultivation" : "realms"; this.destroy(); activeGame = null; showPanel(target); }

  setPause(value) {
    if (this.finished) return;
    this.pause = value;
    this.lastTime = performance.now();
    this.clearInput();
    $("#pause-overlay").classList.toggle("hidden", !value);
  }

  keyDown(event) {
    const action = actionForCode(event.code);
    if (action) event.preventDefault();
    if (event.repeat) return;
    if (action === "pause") return this.setPause(!this.pause);
    if (this.finished || this.pause || !action) return;
    this.keys.add(action);
    this.performAction(action);
  }

  keyUp(event) {
    const action = actionForCode(event.code);
    if (action) this.keys.delete(action);
    if (action === "block") this.player.blocking = false;
  }

  performAction(action) {
    if (this.finished || this.pause) return;
    if (action === "jump") this.jump();
    else if (action === "slash") this.slash();
    else if (action === "block") this.beginBlock();
    else if (action === "qi") this.swordQi();
    else if (action === "dao") this.daoSkill(0);
    else if (action === "dao2") this.daoSkill(1);
    else if (action === "dash") this.dash();
  }

  bindTouch() {
    $$('[data-touch]').forEach(button => {
      button.onpointerdown = event => {
        event.preventDefault();
        const action = button.dataset.touch;
        if (this.finished || this.pause) return;
        if (action === "left" || action === "right") this.keys.add(action);
        this.performAction(action);
      };
      button.onpointerup = button.onpointercancel = () => { this.keys.delete(button.dataset.touch); if (button.dataset.touch === "block") this.player.blocking = false; };
    });
  }

  jump() {
    this.player.jumpBuffer = .14;
    this.tryJump();
  }

  tryJump() {
    const p = this.player;
    const first = p.onGround || p.coyote > 0;
    if (!p.jumpBuffer || p.dash > 0 || p.hurt > 0 || (!first && (this.stats.mastery.xun < 1 || p.jumpCount >= 2))) return;
    p.vy = -500; p.onGround = false; p.coyote = 0; p.jumpCount = first ? 1 : p.jumpCount + 1; p.jumpBuffer = 0;
    this.burst(p.x + 16, p.y + p.h, "#dbe8ed", 7);
  }

  slash() {
    const p = this.player;
    if (p.dash > 0 || p.hurt > 0 || p.qiCast > 0) return;
    if (p.slashCooldown > 0 || p.slash > 0) { p.queuedSlash = .2; return; }
    this.beginSlash();
  }

  beginSlash() {
    const p = this.player;
    p.blocking = false; p.parryArmed = 0;
    p.counterAttack = p.counterWindow > 0;
    p.counterWindow = 0;
    p.combo = this.elapsed - p.lastSlashAt < .68 ? p.combo % 3 + 1 : 1;
    p.lastSlashAt = this.elapsed;
    p.slashDuration = p.combo === 3 ? .36 : .28;
    p.slash = p.slashDuration;
    p.slashCooldown = (p.combo === 3 ? .47 : .32) * this.stats.cooldown;
    p.queuedSlash = 0;
    p.attackId += 1;
    p.vx += p.face * (p.combo === 3 ? 105 : 48);
    this.burst(p.x + p.w / 2 + p.face * 28, p.y + 34, elementColor(this.stats.primary), p.counterAttack ? 14 : 5);
  }

  beginBlock() {
    const p = this.player;
    if (p.dash > 0 || p.hurt > 0 || p.qiCast > 0 || (p.slash > .12)) return;
    if (p.slash > 0 && p.combo === 3) return;
    p.slash = 0; p.queuedSlash = 0; p.blocking = true; p.blockStarted = this.elapsed;
    p.parryArmed = p.parryLock <= 0 ? .22 : 0;
    p.parryLock = .5;
  }

  dash() {
    const p = this.player;
    if (p.dashCooldown > 0 || p.dash > 0 || p.hurt > 0 || p.qiCast > 0 || (p.slash > 0 && (p.combo === 3 || p.slash > .12))) return;
    p.blocking = false; p.parryArmed = 0; p.slash = 0; p.queuedSlash = 0;
    p.dash = .2; p.dashCooldown = .88; p.dashDirection = (this.keys.has("right") ? 1 : 0) - (this.keys.has("left") ? 1 : 0) || p.face;
    p.face = p.dashDirection; p.vy = Math.min(0, p.vy);
    this.burst(p.x + p.w / 2, p.y + p.h / 2, elementColor(this.stats.primary), 9);
  }

  swordQi() {
    const p = this.player;
    if (p.qi < 20 || p.qiCooldown > 0 || p.dash > 0 || p.hurt > 0 || p.blocking || p.slash > 0) return;
    p.qi -= 20; p.qiCooldown = .65 * this.stats.cooldown;
    p.skillPose = null;
    const damage = this.stats.attack * (.72 + this.stats.mastery.qian * .12) * (1 + (this.stats.affixes.qiPower || 0) / 100);
    p.qiCast = .25;
    p.vx -= p.face * 35;
    this.projectiles.push({ type: "swordQi", owner: "player", x: p.x + (p.face > 0 ? p.w : -38), y: p.y + 24, vx: p.face * (this.stats.primary === "earth" ? 430 : 640), vy: 0, w: this.stats.primary === "earth" ? 58 : 48, h: this.stats.primary === "earth" ? 26 : 20, damage, life: 1.8, maxLife: 1.8, pierce: (this.stats.primary === "metal" ? 2 : 0) + (this.stats.secondary === "metal" ? 1 : 0) + (this.stats.mastery.qian >= 1 ? 1 : 0), hitIds: new Set(), color: elementColor(this.stats.primary) });
    this.burst(p.x + p.w / 2 + p.face * 32, p.y + 33, "#dff6ff", 12);
  }

  daoSkill(slot = 0) {
    const dao = this.stats.loadout.active[slot];
    if (!dao || this.stats.depth[dao] < 2) return showToast("先修至第二层，并在洞府装备主动技能", true);
    const p = this.player;
    if (p.skillCooldowns[slot] > 0 || p.qi < 30 || p.dash > 0 || p.hurt > 0 || p.qiCast > 0 || p.slash > 0 || p.blocking) return;
    p.qi -= 30;
    p.skillCooldowns[slot] = 8 * this.stats.cooldown;
    p.qiCast = .22;
    p.skillPose = dao;
    const upgraded = this.stats.depth[dao] === 3;
    const beforeX = p.x;
    const cx = p.x + p.w / 2;
    const cy = p.y + p.h / 2;
    const close = (reach) => this.enemies.filter(enemy => !enemy.dead && Math.abs(enemy.x - cx) < reach && Math.abs(enemy.y + enemy.h / 2 - cy) < 105);
    const strike = (enemy, scale = 1.6) => this.hitEnemy(enemy, this.stats.attack * scale, false, false, "skill");
    if (dao === "qian") {
      this.enemies.filter(enemy => !enemy.dead && (enemy.x - cx) * p.face > -15 && (enemy.x - cx) * p.face < (upgraded ? 550 : 390) && Math.abs(enemy.y - p.y) < 75).forEach(enemy => strike(enemy, upgraded ? 2.4 : 1.9));
      this.skillEffects.push({ x: cx + p.face * 170, y: cy, radius: upgraded ? 350 : 250, kind: "line", color: elementColor(this.stats.primary), life: .38 });
    } else if (dao === "xun") {
      p.x = clamp(p.x + p.face * (upgraded ? 240 : 190), 0, this.worldWidth - p.w);
      p.invuln = Math.max(p.invuln, .35);
      this.enemies.filter(enemy => !enemy.dead && enemy.x >= Math.min(beforeX, p.x) - 25 && enemy.x <= Math.max(beforeX, p.x) + 70 && Math.abs(enemy.y - p.y) < 70).forEach(enemy => strike(enemy, upgraded ? 2.2 : 1.5));
      this.skillEffects.push({ x: (beforeX + p.x) / 2, y: cy, radius: Math.abs(p.x - beforeX) / 2 + 45, kind: "line", color: elementColor(this.stats.primary), life: .34 });
    } else if (dao === "kan") {
      close(upgraded ? 255 : 185).forEach(enemy => { enemy.slow = Math.max(enemy.slow, enemy.kind === "boss" ? 1 : 2.5); if (enemy.kind !== "boss") enemy.x += Math.sign(cx - enemy.x) * (upgraded ? 65 : 35); strike(enemy, .85); });
    } else if (dao === "gen") {
      p.parryArmed = upgraded ? .9 : .6;
      p.parryLock = p.parryArmed;
      p.blocking = true;
      p.skillParry = upgraded;
      p.skillGuard = p.parryArmed;
    } else if (dao === "kun") {
      p.shield = Math.min(35, p.shield + (upgraded ? 26 : 18));
      p.shieldTime = 5;
      p.skillShieldCounter = upgraded;
    } else if (dao === "zhen") {
      close(upgraded ? 260 : 180).forEach(enemy => { strike(enemy, 1.45); enemy.attackCd = Math.max(enemy.attackCd, enemy.kind === "boss" ? .45 : 1); });
    } else if (dao === "li") {
      close(upgraded ? 235 : 170).forEach(enemy => { strike(enemy, upgraded ? 2.4 : 1.8); enemy.burn = Math.max(enemy.burn, upgraded ? 4 : 2.5); });
    } else if (dao === "dui") {
      p.hp = Math.min(this.stats.hpMax, p.hp + this.stats.hpMax * (upgraded ? .27 : .18));
      p.qi = Math.min(this.stats.qiMax, p.qi + (upgraded ? 20 : 12));
      if (upgraded) p.nextSlashBuff = 1;
    }
    if (!this.skillEffects.some(effect => effect.kind === "line" && effect.life === .38)) {
      this.skillEffects.push({ x: cx, y: cy, radius: dao === "kun" || dao === "gen" ? 75 : 160, kind: "ring", color: elementColor(this.stats.primary), life: .48 });
    }
    this.burst(cx, cy, elementColor(this.stats.primary), 24);
    showToast(`${TRIGRAMS[dao].zh}卦 · ${TRIGRAMS[dao].skill}${upgraded ? "·通玄" : ""}`);
  }

  loop(time) {
    if (this.disposed || (this.finished && !this.defeat)) return;
    const dt = Math.max(0, Math.min((time - this.lastTime) / 1000, .034));
    this.lastTime = time;
    if (this.defeat) {
      if (!document.hidden) this.advanceDefeat(dt);
    } else if (!this.pause) {
      this.screenShake = Math.max(0, this.screenShake - dt);
      if (this.hitStop > 0) this.hitStop = Math.max(0, this.hitStop - dt);
      else this.update(dt);
    }
    this.draw();
    // 先画出最终倒地帧，再允许结算对话框出现。
    if (this.defeat && this.defeat.elapsed >= this.defeat.duration) {
      this.defeat.resolve(true); this.defeat = null;
    }
    if (!this.disposed && (!this.finished || this.defeat)) requestAnimationFrame(next => this.loop(next));
  }

  advanceDefeat(dt) {
    if (!this.defeat) return;
    this.defeat.elapsed = Math.min(this.defeat.duration, this.defeat.elapsed + Math.max(0, dt));
    this.player.deathTime = this.defeat.elapsed;
    const fall = Math.min(1, this.defeat.elapsed / .45);
    this.player.deathDrop = this.defeat.initialOffset + this.defeat.drop * fall * fall;
  }

  defeatVisual() {
    this.player.deathTime = 0;
    const foot = this.player.y + this.player.h;
    const ground = this.platforms.filter(platform => platform.y >= foot - 1
      && this.player.x + this.player.w > platform.x && this.player.x < platform.x + platform.w)
      .reduce((nearest, platform) => Math.min(nearest, platform.y), this.floorY);
    const initialOffset = Math.min(0, this.floorY - foot);
    this.player.deathDrop = initialOffset;
    return new Promise(resolve => {
      this.defeat = { elapsed: 0, duration: globalThis.DaoBladeCharacterArt?.DEFEAT_DURATION || 1.05,
        initialOffset, drop: Math.max(0, ground - foot - initialOffset), resolve };
    });
  }

  update(dt) {
    if (this.finished) return;
    const p = this.player;
    this.elapsed += dt;
    p.animTime += dt;
    p.invuln = Math.max(0, p.invuln - dt); p.slash = Math.max(0, p.slash - dt); p.slashCooldown = Math.max(0, p.slashCooldown - dt); p.qiCast = Math.max(0, p.qiCast - dt); p.qiCooldown = Math.max(0, p.qiCooldown - dt); p.skillCooldowns = p.skillCooldowns.map(value => Math.max(0, value - dt)); p.blockFlash = Math.max(0, p.blockFlash - dt);
    p.parryArmed = Math.max(0, p.parryArmed - dt); p.parryLock = Math.max(0, p.parryLock - dt);
    if (p.skillGuard > 0) { p.skillGuard = Math.max(0, p.skillGuard - dt); if (p.skillGuard === 0) { p.skillParry = false; if (!this.keys.has("block")) p.blocking = false; } }
    p.counterWindow = Math.max(0, p.counterWindow - dt); p.queuedSlash = Math.max(0, p.queuedSlash - dt);
    p.jumpBuffer = Math.max(0, p.jumpBuffer - dt); p.dashCooldown = Math.max(0, p.dashCooldown - dt);
    p.dash = Math.max(0, p.dash - dt); p.hurt = Math.max(0, p.hurt - dt);
    p.shieldTime = Math.max(0, p.shieldTime - dt); if (!p.shieldTime) { p.shield = 0; p.skillShieldCounter = false; }
    p.flameBuff = Math.max(0, p.flameBuff - dt); p.healCooldown = Math.max(0, p.healCooldown - dt);
    p.slowTime = Math.max(0, (p.slowTime || 0) - dt);
    if (p.queuedSlash > 0 && p.slashCooldown <= 0 && p.slash <= 0 && p.dash <= 0 && p.hurt <= 0 && p.qiCast <= 0) this.beginSlash();
    p.qi = Math.min(this.stats.qiMax, p.qi + this.stats.qiRegen * dt);
    const move = (this.keys.has("right") ? 1 : 0) - (this.keys.has("left") ? 1 : 0);
    if (move && p.dash <= 0 && p.slash <= 0 && p.hurt <= 0 && !p.blocking) p.face = move;
    if (p.hurt > 0) p.vx *= Math.pow(.02, dt);
    else if (p.dash > 0) p.vx = p.dashDirection * 570;
    else {
      const speed = this.stats.speed * (p.slowTime > 0 ? .7 : 1);
      const target = p.blocking || p.qiCast > 0 ? move * speed * .35 : move * speed;
      p.vx += (target - p.vx) * Math.min(1, dt * 11);
      if (!move) p.vx *= Math.pow(.001, dt);
    }
    p.vy += 1250 * dt;
    p.x = clamp(p.x + p.vx * dt, 0, this.worldWidth - p.w);
    p.y += p.vy * dt;
    const wasGrounded = p.onGround;
    p.onGround = false;
    for (const platform of this.platforms) {
      const oldBottom = p.y + p.h - p.vy * dt;
      if (p.vy >= 0 && p.x + p.w > platform.x && p.x < platform.x + platform.w && p.y + p.h >= platform.y && oldBottom <= platform.y + 8) {
        p.y = platform.y - p.h; p.vy = 0; p.onGround = true; p.jumpCount = 0;
      }
    }
    p.coyote = p.onGround ? .11 : wasGrounded ? .11 : Math.max(0, p.coyote - dt);
    this.tryJump();
    this.hazardTimer = Math.max(0, this.hazardTimer - dt);
    if (p.onGround && this.hazardTimer === 0 && Math.sin(this.elapsed * 3) > .45 && this.hazards.some(h => p.x + p.w > h.x && p.x < h.x + h.w)) {
      this.hazardTimer = 1;
      this.damagePlayer(9, p.x + (p.face > 0 ? 100 : -100));
    }
    if (this.finished) { this.updateHud(); return; }
    this.altars.forEach(altar => {
      if (!altar.taken && this.overlap(p.x, p.y, p.w, p.h, altar.x, altar.y, 28, 28)) {
        altar.taken = true;
        p.hp = Math.min(this.stats.hpMax, p.hp + 12);
        p.qi = Math.min(this.stats.qiMax, p.qi + 18);
        this.burst(altar.x + 14, altar.y + 14, "#dfad4c", 16);
        showToast("发现支路祭坛：恢复气血，通关后额外得珠");
      }
    });
    if (p.y > this.height + 120) this.damagePlayer(30, p.x - 20);
    if (this.finished) { this.updateHud(); return; }
    if (p.y > this.height + 80) { p.x = Math.max(40, p.x - 180); p.y = 280; p.vy = 0; }

    if (p.slash > 0) {
      const progress = 1 - p.slash / p.slashDuration;
      const active = progress > .18 && progress < .78;
      const range = (p.combo === 3 ? (this.stats.primary === "metal" ? 132 : 104) : 82) + (this.stats.secondary === "metal" ? 10 : 0); const left = p.face > 0 ? p.x + p.w - 4 : p.x - range + 4;
      this.enemies.filter(e => active && !e.dead && e.lastHit !== p.attackId && this.overlap(left, p.y + 4, range, 62, e.x, e.y, e.w, e.h)).forEach(e => {
        e.lastHit = p.attackId;
        let damage = this.stats.attack * [1, 1, 1.12, 1.34][p.combo] * (1 + (this.stats.affixes.attack || 0) / 100);
        const crit = Math.random() < this.stats.crit;
        if (crit) damage *= 1.75;
        this.hitEnemy(e, damage * (p.counterAttack ? 1.35 : 1) * (p.nextSlashBuff ? 1.35 : 1), crit, false, "slash");
        p.nextSlashBuff = 0;
        p.qi = Math.min(this.stats.qiMax, p.qi + 3 + (this.stats.secondary === "water" ? 1 : 0));
      });
    }
    this.updateEnemies(dt);
    if (this.finished) { this.updateHud(); return; }
    this.updateProjectiles(dt);
    this.particles.forEach(particle => { particle.x += particle.vx * dt; particle.y += particle.vy * dt; particle.life -= dt; });
    this.particles = this.particles.filter(particle => particle.life > 0);
    this.skillEffects.forEach(effect => { effect.life -= dt; });
    this.skillEffects = this.skillEffects.filter(effect => effect.life > 0);
    this.cameraX += (clamp(p.x - this.width * .42, 0, this.worldWidth - this.width) - this.cameraX) * Math.min(1, dt * 5);
    this.updateHud();
    if (!this.practice && !this.finished && this.enemies.every(enemy => enemy.dead)) this.finish(true);
  }

  updateEnemies(dt) {
    const p = this.player;
    for (const enemy of this.enemies) {
      if (this.finished) break;
      if (enemy.dead) continue;
      if (enemy.kind === "dummy") { enemy.hp = Math.min(enemy.maxHp, enemy.hp + 60 * dt); enemy.hurt = Math.max(0, enemy.hurt - dt); continue; }
      enemy.hurt = Math.max(0, enemy.hurt - dt); enemy.attackCd -= dt; enemy.slow = Math.max(0, enemy.slow - dt);
      if (enemy.slow === 0) enemy.chill = 0;
      if (enemy.burn > 0) { enemy.burn -= dt; enemy.burnTick -= dt; if (enemy.burnTick <= 0) { enemy.burnTick = .55; this.hitEnemy(enemy, 2 + (this.stats.affixes.burn || 0) * .08, false, true); } }
      const dx = p.x - enemy.x; const distance = Math.abs(dx); const direction = Math.sign(dx) || 1; const speed = (enemy.kind === "boss" ? 105 : enemy.variant === "stalker" ? 115 : 82) * (enemy.slow > 0 ? .55 : 1);
      if (enemy.attackState === "idle") enemy.face = direction;
      if (this.realmKey === "fire") {
        this.updateFireEnemy(enemy, dt, distance, direction, speed);
        continue;
      }
      if (enemy.attackState !== "idle") {
        enemy.attackTimer -= dt;
        if (enemy.attackState === "windup" && enemy.attackTimer <= 0) {
          enemy.attackState = "recover";
          enemy.attackTimer = .24;
          enemy.attackCd = enemy.kind === "boss" ? 1.05 : enemy.kind === "ranged" ? 1.8 : 1.2;
          if (enemy.kind === "ranged" || enemy.attackType === "bolt") this.enemyShot(enemy, enemy.attackDirection);
          else {
            const reach = enemy.kind === "boss" ? 100 : enemy.variant === "crusher" ? 80 : 65;
            const attackX = enemy.attackDirection > 0 ? enemy.x + enemy.w - 5 : enemy.x - reach + 5;
            if (this.overlap(attackX, enemy.y + 6, reach, enemy.h - 10, p.x, p.y, p.w, p.h)) this.damagePlayer(enemy.kind === "boss" ? 23 : enemy.variant === "crusher" ? 17 : 12, enemy.x);
          }
        } else if (enemy.attackState === "recover" && enemy.attackTimer <= 0) enemy.attackState = "idle";
      } else if (enemy.kind === "ranged") {
        if (distance < 190) enemy.x -= direction * speed * dt;
        else if (distance > 380 && distance < 660) enemy.x += direction * speed * dt;
        if (distance < 660 && enemy.attackCd <= 0) this.beginEnemyAttack(enemy, "bolt", .55);
      } else {
        if (distance > 65 && distance < 525) enemy.x += direction * speed * dt;
        if (distance < (enemy.kind === "boss" ? 160 : 115) && enemy.attackCd <= 0) {
          const rangedBoss = enemy.kind === "boss" && distance > 110;
          this.beginEnemyAttack(enemy, rangedBoss ? "bolt" : "slash", enemy.variant === "crusher" ? .7 : enemy.kind === "boss" ? .55 : .38);
        }
      }
      enemy.x = clamp(enemy.x, 40, this.worldWidth - 80);
    }
  }

  updateFireEnemy(enemy, dt, distance, direction, speed) {
    if (enemy.attackState !== "idle") {
      enemy.attackTimer -= dt;
      if (enemy.attackState === "windup" && enemy.attackTimer <= 0) {
        enemy.attackState = "strike";
        enemy.attackTimer = enemy.attackType === "dash" ? .34 : .22;
        enemy.attackHit = false;
        if (enemy.attackType === "fireball") this.enemyShot(enemy, enemy.attackDirection, "fireball");
        if (enemy.attackType === "wave") this.enemyShot(enemy, enemy.attackDirection, "wave");
      } else if (enemy.attackState === "strike") {
        if (enemy.attackType === "dash") enemy.x += enemy.attackDirection * (enemy.kind === "boss" ? 470 : 380) * dt;
        const reach = enemy.kind === "boss" ? 106 : enemy.variant === "charger" ? 84 : 66;
        const frontX = enemy.attackDirection > 0 ? enemy.x + enemy.w - 5 : enemy.x - reach + 5;
        if (!enemy.attackHit && ["slash", "dash"].includes(enemy.attackType) && this.overlap(frontX, enemy.y + 7, reach, enemy.h - 12, this.player.x, this.player.y, this.player.w, this.player.h)) {
          enemy.attackHit = true;
          this.damagePlayer(enemy.kind === "boss" ? 24 : enemy.variant === "charger" ? 16 : 12, enemy.x);
        }
        if (enemy.attackTimer <= 0) {
          enemy.attackState = "recover";
          enemy.attackTimer = enemy.kind === "boss" ? .32 : .26;
        }
      } else if (enemy.attackState === "recover" && enemy.attackTimer <= 0) {
        enemy.attackState = "idle";
        enemy.attackCd = enemy.kind === "boss" ? .65 : 1 + Math.random() * .35;
      }
      enemy.x = clamp(enemy.x, 40, this.worldWidth - 80);
      return;
    }

    // 近战敌人会包围玩家，但同一时间只允许一名敌人正式出招。
    // 这样仍有压迫感，也能让蓄力提示和格挡时机保持清晰。
    const attackBusy = this.enemies.some(other => other !== enemy && !other.dead && ["windup", "strike"].includes(other.attackState) && Math.abs(other.x - this.player.x) < 260);
    const nearby = this.enemies.find(other => other !== enemy && !other.dead && Math.abs(other.x - enemy.x) < (enemy.w + other.w) * .55);
    if (nearby) enemy.x += (enemy.x >= nearby.x ? 1 : -1) * speed * .42 * dt;

    if (enemy.kind === "ranged") {
      if (distance < 230) enemy.x -= direction * speed * dt;
      else if (distance > 430 && distance < 720) enemy.x += direction * speed * .65 * dt;
      if (!attackBusy && distance < 720 && enemy.attackCd <= 0) this.beginEnemyAttack(enemy, "fireball", .58);
    } else if (enemy.kind === "boss") {
      if (distance > 115 && distance < 650) enemy.x += direction * speed * dt;
      if (!attackBusy && enemy.attackCd <= 0 && distance < 650) {
        enemy.comboStep += 1;
        if (distance < 135) this.beginEnemyAttack(enemy, enemy.comboStep % 3 === 0 ? "dash" : "slash", .38);
        else this.beginEnemyAttack(enemy, enemy.comboStep % 2 ? "wave" : "dash", .52);
      }
    } else {
      const preferred = enemy.variant === "charger" ? 150 : 62;
      if (distance > preferred && distance < 560) enemy.x += direction * speed * (enemy.variant === "charger" ? 1.18 : 1) * dt;
      if (!attackBusy && enemy.attackCd <= 0 && distance < (enemy.variant === "charger" ? 245 : 76)) {
        this.beginEnemyAttack(enemy, enemy.variant === "charger" ? "dash" : "slash", enemy.variant === "charger" ? .46 : .3);
      }
    }
    enemy.x = clamp(enemy.x, 40, this.worldWidth - 80);
  }

  beginEnemyAttack(enemy, type, windup) {
    enemy.attackType = type;
    enemy.attackState = "windup";
    enemy.attackTimer = windup;
    enemy.attackHit = false;
    enemy.attackDirection = enemy.face;
  }

  enemyShot(enemy, direction, type = "bolt") {
    const wave = type === "wave";
    this.projectiles.push({ type, owner: "enemy", x: enemy.x + enemy.w / 2, y: wave ? this.floorY - 28 : enemy.y + enemy.h * .35, vx: direction * (wave ? 360 : type === "fireball" ? 285 : 260), vy: type === "fireball" ? -45 : 0, gravity: type === "fireball" ? 95 : 0, w: wave ? 46 : 20, h: wave ? 28 : 18, damage: enemy.kind === "boss" ? 18 : 10, life: wave ? 2.2 : 3, maxLife: wave ? 2.2 : 3, color: this.element.color });
  }

  updateProjectiles(dt) {
    for (const shot of this.projectiles) {
      if (this.finished) break;
      shot.vy += (shot.gravity || 0) * dt;
      shot.x += shot.vx * dt; shot.y += shot.vy * dt; shot.life -= dt;
      if (shot.owner === "player") {
        for (const enemy of this.enemies) {
          if (!enemy.dead && !shot.hitIds.has(enemy) && this.overlap(shot.x, shot.y, shot.w, shot.h, enemy.x, enemy.y, enemy.w, enemy.h)) {
            shot.hitIds.add(enemy);
            this.hitEnemy(enemy, shot.damage, false, false, "qi");
            if (this.stats.primary === "fire") {
              this.enemies.filter(other => other !== enemy && !other.dead && Math.abs(other.x - enemy.x) < 72 && Math.abs(other.y - enemy.y) < 65).slice(0, 3).forEach(other => this.hitEnemy(other, shot.damage * .28, false, false, "burst"));
              this.burst(enemy.x, enemy.y, "#ffb15b", 12);
            }
            shot.pierce -= 1; if (shot.pierce < 0) { shot.life = 0; break; }
          }
        }
      } else if (this.overlap(shot.x, shot.y, shot.w, shot.h, this.player.x, this.player.y, this.player.w, this.player.h)) { this.damagePlayer(shot.damage, shot.x); if (this.realmKey === "water") this.player.slowTime = 1.2; shot.life = 0; }
    }
    this.projectiles = this.projectiles.filter(shot => shot.life > 0 && shot.x > -100 && shot.x < this.worldWidth + 100);
  }

  hitEnemy(enemy, damage, crit = false, dot = false, kind = "skill") {
    if (this.finished || enemy.dead) return;
    const p = this.player;
    if (!dot) {
      if (this.stats.primary === "fire") {
        enemy.burn = Math.max(enemy.burn, kind === "qi" ? 3.2 : 2.4);
        if (kind === "slash" && p.combo === 3) {
          damage += Math.min(16, 5 + enemy.burn * 3);
          enemy.burn = 0;
          this.burst(enemy.x + enemy.w / 2, enemy.y + enemy.h / 2, "#ffb15b", 12);
          this.enemies.filter(other => other !== enemy && !other.dead && Math.abs(other.x - enemy.x) < 60 && Math.abs(other.y - enemy.y) < 65).slice(0, 2).forEach(other => this.hitEnemy(other, Math.min(9, damage * .2), false, true, "burst"));
        }
      }
      if (this.stats.primary === "water") {
        enemy.chill = Math.min(3, enemy.chill + (kind === "qi" ? 2 : 1));
        enemy.slow = Math.max(enemy.slow, enemy.kind === "boss" ? .8 : kind === "slash" && p.combo === 3 ? 2.4 : .75 + enemy.chill * .45);
      }
      if (this.stats.primary === "wood") {
        enemy.seeds = Math.min(3, enemy.seeds + (kind === "qi" ? 2 : 1));
        if (kind === "slash" && p.combo === 3 && enemy.seeds >= 2 && p.healCooldown <= 0) {
          p.hp = Math.min(this.stats.hpMax, p.hp + Math.min(10, 4 + enemy.seeds * 2));
          p.healCooldown = 1.4; enemy.seeds = 0;
        }
      }
      if (this.stats.primary === "metal" && ((kind === "slash" && p.combo === 3) || kind === "skill")) damage *= 1.18;
      if (this.stats.primary === "earth") {
        enemy.x = clamp(enemy.x + p.face * (kind === "slash" && p.combo === 3 ? 48 : 18) * this.stats.stagger, 40, this.worldWidth - 80);
        if (kind === "slash" && p.combo === 3) {
          enemy.slow = Math.max(enemy.slow, .55);
          if (this.shockwaveAttackId !== p.attackId) {
            this.shockwaveAttackId = p.attackId;
            this.enemies.filter(other => other !== enemy && !other.dead && Math.abs(other.x - enemy.x) < 90 && Math.abs(other.y - enemy.y) < 65).slice(0, 2).forEach(other => {
              other.x = clamp(other.x + p.face * 30, 40, this.worldWidth - 80);
              other.slow = Math.max(other.slow, .55);
            });
            this.burst(enemy.x, enemy.y + enemy.h - 8, "#cf9849", 14);
          }
        }
      }
      if (kind === "qi" && this.stats.mastery.kan >= 1) enemy.slow = Math.max(enemy.slow, enemy.kind === "boss" ? .8 : 1.3);
      if (this.stats.mastery.zhen >= 2) enemy.attackCd = Math.max(enemy.attackCd, enemy.kind === "boss" ? .08 : .16);
      if (crit && this.stats.mastery.li >= 2 && enemy.burn > 0) { damage += Math.min(12, enemy.burn * 3); enemy.burn = 0; }
      // 副属性只提供一项轻量增益，不重复触发主属性整套机制。
      if (this.stats.secondary === "fire") enemy.burn = Math.max(enemy.burn, .8);
      else if (this.stats.secondary === "water") enemy.slow = Math.max(enemy.slow, .45);
      else if (this.stats.secondary === "wood" && kind === "slash" && p.healCooldown <= 0) { p.hp = Math.min(this.stats.hpMax, p.hp + 2); p.healCooldown = 2; }
      else if (this.stats.secondary === "metal") damage *= 1.05;
      else if (this.stats.secondary === "earth") enemy.x = clamp(enemy.x + p.face * 7, 40, this.worldWidth - 80);
      if ((this.stats.affixes.seed || 0) && Math.random() < .16) damage += this.stats.affixes.seed;
      if (kind === "slash" && p.flameBuff > 0) { enemy.burn = Math.max(enemy.burn, 2.5); p.flameBuff = 0; }
    }
    if (!dot && enemy.variant === "guard") damage *= .82;
    if ((this.stats.affixes.burst || 0) && enemy.hp / enemy.maxHp < .3) damage *= 1 + this.stats.affixes.burst / 100;
    enemy.hp -= damage; enemy.hurt = .16; this.burst(enemy.x + enemy.w / 2, enemy.y + enemy.h / 2, crit ? "#fff0a5" : this.element.color, crit ? 12 : 6);
    if (!dot) { this.hitStop = Math.max(this.hitStop, .026); this.screenShake = Math.max(this.screenShake, .11); playHitSound(); }
    if (enemy.hp <= 0) {
      if (enemy.kind === "dummy") { enemy.hp = enemy.maxHp; return; }
      enemy.dead = true;
      if (this.stats.mastery.dui > 0 || this.stats.affixes.heal) p.hp = Math.min(this.stats.hpMax, p.hp + 3 + this.stats.mastery.dui * 2 + (this.stats.affixes.heal || 0) * .2);
    }
  }

  damagePlayer(amount, sourceX) {
    const p = this.player;
    if (this.finished || p.invuln > 0 || (p.dash > .08 && p.dash <= .2)) return;
    const attackFromFront = Math.sign(sourceX - (p.x + p.w / 2)) === p.face;
    if (p.blocking && attackFromFront) {
      if (p.parryArmed > 0) {
        p.parryArmed = 0; p.invuln = .38; p.blockFlash = .32; p.counterWindow = .7;
        if (p.skillParry) {
          this.enemies.filter(e => !e.dead && Math.abs(e.x - p.x) < 135).slice(0, 3).forEach(e => this.hitEnemy(e, this.stats.attack * .75, false, false, "counter"));
          p.skillParry = false;
        }
        p.qi = Math.min(this.stats.qiMax, p.qi + 8);
        if (this.stats.primary === "metal") this.enemies.filter(e => !e.dead && Math.abs(e.x - p.x) < 100 && Math.sign(e.x - p.x) === p.face).slice(0, 2).forEach(e => this.hitEnemy(e, this.stats.attack * .65, false, false, "counter"));
        if (this.stats.primary === "earth" || this.stats.mastery.gen >= 1) { p.shield = Math.min(18, p.shield + 9); p.shieldTime = 4; }
        if (this.stats.primary === "wood" && p.healCooldown <= 0) { p.hp = Math.min(this.stats.hpMax, p.hp + 5); p.healCooldown = 2; }
        if (this.stats.primary === "fire") p.flameBuff = 3;
        if (this.stats.primary === "water") this.enemies.filter(e => !e.dead && Math.abs(e.x - p.x) < 140).forEach(e => { e.slow = Math.max(e.slow, 1.5); });
        this.screenShake = Math.max(this.screenShake, .16); playHitSound(true);
        this.burst(p.x + p.w / 2, p.y + 30, "#fff0a5", 20); return;
      }
      amount *= 1 - this.stats.block;
    }
    amount = Math.max(1, amount - this.stats.defense);
    if (p.shield > 0) {
      const absorbed = Math.min(p.shield, amount);
      p.shield -= absorbed; amount -= absorbed;
      if (absorbed && p.skillShieldCounter) {
        this.enemies.filter(e => !e.dead && Math.abs(e.x - p.x) < 110).slice(0, 2).forEach(e => this.hitEnemy(e, this.stats.attack * .45, false, false, "counter"));
        p.skillShieldCounter = false;
      }
    }
    if (amount <= 0) return;
    p.hp -= amount; p.invuln = .65; p.vx = sourceX < p.x ? 180 : -180; this.burst(p.x + p.w / 2, p.y + 30, "#ef5c45", 10);
    this.screenShake = Math.max(this.screenShake, .2);
    p.hurt = .2; p.queuedSlash = 0; p.jumpBuffer = 0; p.slash = 0; p.dash = 0; p.qiCast = 0; p.blocking = false; p.skillGuard = 0; p.skillParry = false;
    if (p.hp <= 0) this.finish(false);
  }

  burst(x, y, color, count) { for (let i = 0; i < count; i++) this.particles.push({ x, y, vx: (Math.random() - .5) * 180, vy: (Math.random() - .5) * 160, life: .25 + Math.random() * .35, color }); }
  overlap(ax, ay, aw, ah, bx, by, bw, bh) { return ax < bx + bw && ax + aw > bx && ay < by + bh && ay + ah > by; }

  async finish(win) {
    if (this.finished) return;
    this.finished = true;
    window.removeEventListener("keydown", this.boundKeyDown); window.removeEventListener("keyup", this.boundKeyUp);
    window.removeEventListener("blur", this.boundBlur); document.removeEventListener("visibilitychange", this.boundVisibility);
    this.clearInput(); $("#pause-overlay").classList.add("hidden");
    const visual = win ? Promise.resolve(true) : this.defeatVisual();
    if (this.practice) {
      if (await visual && !this.disposed) { activeGame = null; showPanel("cultivation"); }
      return;
    }
    const rewards = [];
    if (win) {
      saveData.progress.victories += 1; saveData.progress.clears[this.realmKey] += 1; saveData.player.spirit += 12;
      const count = 2 + (Math.random() < .35 ? 1 : 0) + this.altars.filter(altar => altar.taken).length;
      for (let i = 0; i < count && saveData.inventory.length < RULES.config.limits.inventory; i++) {
        const element = Math.random() < .72 ? this.realmKey : randomItem(Object.keys(ELEMENTS));
        const bead = makeBead(element); rewards.push(bead); saveData.inventory.push(bead);
      }
      const evolved = grantBeadExperience(18 + this.stats.mastery.dui * 4);
      $("#result-title").textContent = `${this.element.realm} · 试炼成功`;
      $("#result-message").textContent = evolved.length ? `已镶灵珠获得修为。${evolved.join("、")}完成进化。` : "已镶灵珠获得修为，本命剑进一步成长。";
    } else {
      grantBeadExperience(5);
      $("#result-title").textContent = "道心未折";
      $("#result-message").textContent = "本次未能击败守境者，已镶灵珠仍获得少量修为。调整路线后可以再次挑战。";
    }
    $("#reward-list").innerHTML = rewards.length ? rewards.map(bead => `<div class="reward-item" style="${beadStyle(bead)}"><b>${esc(bead.name)}</b><small>${QUALITY[bead.quality].zh} · ${bead.affixes.length}词条</small></div>`).join("") : '<div class="empty-message">本次没有获得新灵珠</div>';
    // 原有奖励和保存仍只执行一次；延迟的仅是结果窗口。
    renderAll();
    const [, present] = await Promise.all([saveState(""), visual]);
    if (present && !this.disposed) $("#result-dialog").showModal();
  }

  updateHud() {
    $("#hud-hp").textContent = `${Math.ceil(Math.max(0, this.player.hp))} / ${this.stats.hpMax}`;
    $("#hud-qi").textContent = `${Math.floor(this.player.qi)} / ${this.stats.qiMax}`;
    $("#hud-enemies").textContent = this.enemies.filter(enemy => !enemy.dead).length;
    $("#skill-hud").textContent = this.stats.loadout.active.map((key, index) => `${index ? "E" : "Q"} ${key ? TRIGRAMS[key].skill : "未装备"}${this.player.skillCooldowns[index] > 0 ? ` ${this.player.skillCooldowns[index].toFixed(1)}s` : ""}`).join(" · ");
  }

  draw() {
    const ctx = this.ctx; const camera = this.cameraX; const [dark, light] = this.realm.bg;
    const gradient = ctx.createLinearGradient(0, 0, 0, this.height); gradient.addColorStop(0, dark); gradient.addColorStop(1, light); ctx.fillStyle = gradient; ctx.fillRect(0, 0, this.width, this.height);
    this.drawBackground(ctx, camera);
    ctx.save(); ctx.translate(-camera + (feedback.shake && this.screenShake > 0 ? (Math.random() - .5) * 6 : 0), feedback.shake && this.screenShake > 0 ? (Math.random() - .5) * 4 : 0);
    for (const platform of this.platforms) this.drawPlatform(ctx, platform);
    this.drawForegroundDecor(ctx, camera);
    this.hazards.forEach(hazard => {
      ctx.fillStyle = this.element.color; ctx.globalAlpha = Math.sin(this.elapsed * 3) > .45 ? .78 : .3;
      for (let x = hazard.x; x < hazard.x + hazard.w; x += 15) { ctx.fillRect(x, this.floorY - 8, 9, 8); ctx.fillRect(x + 3, this.floorY - 17, 3, 9); }
      ctx.globalAlpha = 1;
    });
    this.altars.filter(altar => !altar.taken).forEach(altar => {
      ctx.fillStyle = "#6b5436"; ctx.fillRect(altar.x + 4, altar.y + 17, 20, 11);
      ctx.fillStyle = "#dfad4c"; ctx.fillRect(altar.x + 10, altar.y + 2, 8, 15);
      ctx.fillStyle = "#fff0b5"; ctx.fillRect(altar.x + 13, altar.y - 3, 2, 8);
    });
    this.enemies.forEach(enemy => { if (!enemy.dead) this.drawEnemy(ctx, enemy); });
    this.projectiles.forEach(shot => this.drawProjectile(ctx, shot));
    this.skillEffects.forEach(effect => {
      ctx.save(); ctx.globalAlpha = clamp(effect.life * 2, 0, 1); ctx.strokeStyle = effect.color; ctx.lineWidth = 5;
      if (effect.kind === "line") ctx.strokeRect(effect.x - effect.radius, effect.y - 12, effect.radius * 2, 24);
      else { ctx.beginPath(); ctx.arc(effect.x, effect.y, effect.radius * (1.35 - effect.life * .5), 0, Math.PI * 2); ctx.stroke(); }
      ctx.restore();
    });
    this.particles.forEach(particle => { ctx.globalAlpha = clamp(particle.life * 2, 0, 1); ctx.fillStyle = particle.color; ctx.fillRect(Math.round(particle.x), Math.round(particle.y), 4, 4); }); ctx.globalAlpha = 1;
    this.drawSceneMarkers(ctx);
    this.drawPlayer(ctx, this.player);
    ctx.restore();
    this.drawMinimap(ctx);
  }

  drawBackground(ctx, camera) {
    // 远景山形剪影：统一的横向层次，供所有秘境共享远近纵深。
    ctx.fillStyle = "rgba(5,10,18,.36)";
    for (let i = -1; i < 8; i++) { const x = i * 310 - (camera * .18 % 310); ctx.beginPath(); ctx.moveTo(x, 420); ctx.lineTo(x + 130, 190 - (i % 2) * 55); ctx.lineTo(x + 285, 420); ctx.fill(); }
    ctx.fillStyle = this.element.color; ctx.globalAlpha = .1;
    for (let i = 0; i < 22; i++) ctx.fillRect((i * 173 - camera * .6) % 1250, 135 + (i * 61 % 250), 18, 3);
    ctx.globalAlpha = 1;
    // 远景装饰物件：每境独特的宫阙/碑/山门等意象，视差最慢。
    if (this.decor) this.drawDecorLayer(ctx, this.decor.far, camera, .18);
  }

  // 分层绘制场景装饰：根据相机偏移做视差，物件只作视觉，不改变碰撞与判定。
  drawDecorLayer(ctx, items, camera, parallax) {
    ctx.save();
    ctx.globalAlpha = .34;
    for (const [x, y, kind] of items) {
      const sx = x - (camera * parallax % 3200);
      const world = this.worldWidth;
      // 环绕复制保证任意相机位置都有物件可见。
      for (let ox = sx; ox < this.width + 40; ox += world) {
        if (ox + 160 < -40) continue;
        this.drawDecorItem(ctx, kind, ox, y);
      }
    }
    ctx.restore();
  }

  drawDecorItem(ctx, kind, x, y) {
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

  // 中景/前景装饰：更具体的国风意象，视差更快，仍不参与碰撞。
  drawForegroundDecor(ctx, camera) {
    if (!this.decor) return;
    ctx.save();
    // 中景（在平台后、敌人前）
    ctx.globalAlpha = .4;
    for (const [x, y, kind] of this.decor.mid) {
      const sx = x - (camera * .5 % this.worldWidth);
      for (let ox = sx; ox < this.width + 40; ox += this.worldWidth) {
        this.drawMidItem(ctx, kind, ox, y);
      }
    }
    ctx.restore();
  }

  drawMidItem(ctx, kind, x, y) {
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

  // 前景物件与出口、检查点、危险区警示，均在平台与敌人之后绘制以保持可读。
  drawSceneMarkers(ctx) {
    // 前景物件（最快的视差，位于敌人后、玩家前的视觉层）
    if (this.decor) {
      ctx.save();
      ctx.globalAlpha = .5;
      for (const [x, y, kind] of this.decor.fore) {
        const sx = x - (this.cameraX * .78 % this.worldWidth);
        for (let ox = sx; ox < this.width + 40; ox += this.worldWidth) {
          if (kind === "fern") { ctx.fillStyle = "#2f7552"; ctx.fillRect(ox, y, 18, 8); ctx.fillRect(ox + 5, y - 8, 3, 10); ctx.fillRect(ox + 12, y - 6, 3, 8); }
          else if (kind === "ember-rock") { ctx.fillStyle = "#5f2428"; ctx.fillRect(ox, y, 20, 10); ctx.fillStyle = "#ef5c45"; ctx.fillRect(ox + 5, y - 4, 6, 4); }
          else if (kind === "stone-step") { ctx.fillStyle = "#765638"; ctx.fillRect(ox, y, 24, 8); ctx.fillRect(ox + 2, y + 8, 20, 6); }
          else if (kind === "sword-shard") { ctx.fillStyle = "#91a8b8"; ctx.fillRect(ox + 8, y - 16, 4, 18); ctx.fillStyle = "#dfad4c"; ctx.fillRect(ox + 7, y - 4, 6, 6); }
          else if (kind === "wave-ripple") { ctx.fillStyle = "#8bcce0"; ctx.fillRect(ox, y, 22, 3); ctx.fillRect(ox + 6, y - 4, 14, 2); }
        }
      }
      ctx.restore();
    }
    // 检查点锚点：旗标提示途中已到达的位置。
    if (!this.practice && Number.isFinite(this.checkpoint)) {
      const sx = this.checkpoint - this.cameraX;
      if (sx > -40 && sx < this.width + 40) {
        ctx.fillStyle = "#6b5436"; ctx.fillRect(sx - 2, this.floorY - 44, 4, 44);
        ctx.fillStyle = "#dfad4c"; ctx.fillRect(sx + 2, this.floorY - 44, 14, 8);
      }
    }
    // 出口标记：首领入口方向，随着清怪进度由暗转亮。
    if (!this.practice && Number.isFinite(this.exitX)) {
      const sx = this.exitX - this.cameraX;
      if (sx > -60 && sx < this.width + 60) {
        const remaining = this.enemies.filter(e => !e.dead).length;
        const lit = remaining <= 1;
        ctx.globalAlpha = lit ? .9 + Math.sin(this.elapsed * 4) * .1 : .4;
        ctx.fillStyle = lit ? "#dfad4c" : "#6b5436";
        ctx.fillRect(sx - 4, this.floorY - 70, 8, 70);
        ctx.fillStyle = "#f1eadb"; ctx.fillRect(sx - 1, this.floorY - 72, 3, 5);
        ctx.globalAlpha = 1;
      }
    }
    // 危险区上方警示：脉冲色带，让危险段在地面与安全区之间可区分。
    this.hazards.forEach(hazard => {
      const sx = hazard.x - this.cameraX;
      if (sx + hazard.w < -20 || sx > this.width + 20) return;
      const active = Math.sin(this.elapsed * 3) > .45;
      ctx.fillStyle = this.element.color;
      ctx.globalAlpha = active ? .4 : .14;
      for (let x = Math.max(sx, -10); x < Math.min(sx + hazard.w, this.width + 10); x += 20) {
        ctx.fillRect(x, this.floorY - 34, 12, 4);
      }
      ctx.globalAlpha = 1;
    });
  }

  drawPlatform(ctx, platform) {
    ctx.fillStyle = this.realmKey === "wood" ? "#183c2d" : this.realmKey === "water" ? "#183e55" : this.realmKey === "fire" ? "#3b1c1a" : this.realmKey === "earth" ? "#4a3926" : "#323d4b";
    ctx.fillRect(platform.x, platform.y, platform.w, platform.h); ctx.fillStyle = this.element.color; ctx.globalAlpha = .35; ctx.fillRect(platform.x, platform.y, platform.w, 6); ctx.globalAlpha = 1;
    for (let x = platform.x + 12; x < platform.x + platform.w; x += 32) { ctx.fillStyle = "rgba(0,0,0,.22)"; ctx.fillRect(x, platform.y + 18, 14, 6); }
  }

  drawPlayer(ctx, p) {
    if (this.characterArt?.draw(ctx, p, elementColor(this.stats.primary))) {
      const x = Math.round(p.x), y = Math.round(p.y);
      if (p.shield > 0) {
        ctx.strokeStyle = "#dfad4c"; ctx.lineWidth = 3;
        ctx.strokeRect(x - 5, y - 5, p.w + 10, p.h + 10);
      }
      return;
    }
    if (p.hp <= 0 && Number.isFinite(p.deathTime)) {
      // 缺图/模块失败时也展示完整倒地；只变换绘制副本，不移动实体。
      const progress = clamp(p.deathTime / 1.05, 0, 1);
      const eased = progress * progress * (3 - 2 * progress);
      const angle = Math.PI / 2 * eased;
      ctx.save();
      try {
        ctx.translate(Math.round(p.x + p.w / 2), Math.round(p.y + p.h));
        ctx.scale(p.face < 0 ? -1 : 1, 1);
        ctx.translate(8 * progress, (p.deathDrop || 0) - 20 * Math.abs(Math.sin(angle)));
        ctx.rotate(angle);
        this.drawPlayerCanvas(ctx, { ...p, x: -p.w / 2, y: -p.h, face: 1, vx: 0 });
      } finally { ctx.restore(); }
    } else this.drawPlayerCanvas(ctx, p);
  }

  drawPlayerCanvas(ctx, p) {
    const hitFlicker = p.hp > 0 && p.invuln > 0 && Math.floor(p.invuln * 20) % 2;
    const x = Math.round(p.x), y = Math.round(p.y);
    const running = p.onGround && Math.abs(p.vx) > 35;
    const bob = running ? Math.round(Math.sin(p.animTime * 15) * 2) : 0;
    const step = running ? Math.sin(p.animTime * 15) * 4 : 0;
    ctx.fillStyle = "rgba(0,0,0,.35)";
    ctx.fillRect(x - 5, y + p.h - 3, p.w + 14, 6);
    ctx.save();
    if (hitFlicker) ctx.globalAlpha = .38;
    if (p.face < 0) { ctx.translate(x + p.w, y + bob); ctx.scale(-1, 1); } else ctx.translate(x, y + bob);

    // 发带与束发让剪影更接近国风剑客。
    ctx.fillStyle = "#101722"; ctx.fillRect(11, 0, 19, 7); ctx.fillRect(16, -6, 9, 7); ctx.fillRect(7, 5, 25, 8);
    ctx.fillStyle = "#b73e35"; ctx.fillRect(5 - Math.round(Math.abs(p.vx) / 90), 7, 13, 3); ctx.fillRect(1 - Math.round(Math.abs(p.vx) / 65), 11, 17, 3);
    ctx.fillStyle = "#e7c6a5"; ctx.fillRect(12, 12, 17, 16); ctx.fillStyle = "#202a38"; ctx.fillRect(10, 25, 23, 28);
    ctx.fillStyle = "#34465a"; ctx.fillRect(6, 30, 8, 25); ctx.fillRect(29, 29, 8, 25);
    ctx.fillStyle = "#af3f35"; ctx.fillRect(7, 48, 30, 6); ctx.fillStyle = "#dfad4c"; ctx.fillRect(20, 48, 5, 6);
    ctx.fillStyle = "#172230"; ctx.fillRect(9, 54, 26, 8); ctx.fillRect(8 + step, 61, 10, 9); ctx.fillRect(25 - step, 61, 10, 9);
    ctx.fillStyle = "#d4c4a6"; ctx.fillRect(12, 26, 15, 3); ctx.fillRect(20, 29, 3, 10); ctx.fillRect(25, 31, 5, 3);
    ctx.fillStyle = "#b73e35"; ctx.fillRect(11, 50, 25, 3); ctx.fillRect(29, 53, 5, 13);
    ctx.fillStyle = "#dfad4c"; ctx.fillRect(15, 43, 8, 3);
    if (this.stats.primary) { ctx.fillStyle = elementColor(this.stats.primary); ctx.fillRect(16, 42, 5, 5); }
    ctx.fillStyle = elementColor(this.stats.primary); ctx.fillRect(9, 27, 3, 21); ctx.fillRect(32, 29, 3, 17);
    ctx.fillStyle = "#0a0f16"; ctx.fillRect(25, 17, 3, 3);

    if (p.blocking) {
      ctx.save(); ctx.translate(30, 34); ctx.rotate(-.78); ctx.fillStyle = "#dce8ee"; ctx.fillRect(-3, -28, 6, 59); ctx.fillStyle = "#dfad4c"; ctx.fillRect(-8, 17, 16, 5); ctx.restore();
      ctx.strokeStyle = p.blockFlash > 0 ? "#fff0a5" : "rgba(126,196,229,.72)"; ctx.lineWidth = p.blockFlash > 0 ? 6 : 3;
      ctx.beginPath(); ctx.moveTo(50, 11); ctx.lineTo(61, 23); ctx.lineTo(61, 46); ctx.lineTo(50, 58); ctx.lineTo(39, 46); ctx.lineTo(39, 23); ctx.closePath(); ctx.stroke();
      ctx.fillStyle = "rgba(78,178,224,.12)"; ctx.fill();
    } else if (p.slash > 0) {
      const progress = 1 - p.slash / p.slashDuration;
      const start = p.combo === 2 ? 1.65 : p.combo === 3 ? -.15 : -1.25;
      const sweep = p.combo === 2 ? -2.45 : p.combo === 3 ? 3.5 : 2.35;
      const angle = start + sweep * progress;
      ctx.save(); ctx.translate(31, 34); ctx.rotate(angle); ctx.fillStyle = "#dfad4c"; ctx.fillRect(-7, -4, 14, 7); ctx.fillStyle = "#eef5f5"; ctx.fillRect(4, -2, p.combo === 3 ? 63 : 52, 5); ctx.fillStyle = "#91a8b8"; ctx.fillRect(15, 3, 40, 2); ctx.restore();
      ctx.strokeStyle = elementColor(this.stats.primary); ctx.globalAlpha = .25 + Math.sin(progress * Math.PI) * .7; ctx.lineWidth = p.combo === 3 ? 11 : 7; ctx.beginPath();
      if (p.combo === 2) ctx.arc(30, 34, 58, 1.8, -.85, true); else ctx.arc(30, 34, p.combo === 3 ? 70 : 58, -1.35, 1.1); ctx.stroke(); ctx.globalAlpha = 1;
      if (p.combo === 3 && this.stats.primary === "metal") { ctx.fillStyle = "rgba(231,228,214,.58)"; ctx.fillRect(72, 27, 65, 7); }
      if (p.combo === 3 && this.stats.primary === "earth") { ctx.fillStyle = "rgba(207,152,73,.54)"; ctx.fillRect(44, 57, 90, 10); }
    } else if (p.qiCast > 0) {
      ctx.fillStyle = "#dfad4c"; ctx.fillRect(27, 30, 11, 6); ctx.fillStyle = "#eaf7ff"; ctx.fillRect(35, 31, 48, 4);
      ctx.strokeStyle = elementColor(this.stats.primary); ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(42, 34, 20 + p.qiCast * 35, 0, Math.PI * 2); ctx.stroke();
      if (p.skillPose) {
        ctx.fillStyle = elementColor(this.stats.primary);
        ctx.fillRect(43, 3, 25, 3); ctx.fillRect(46, 11, 21, 3); ctx.fillRect(48, 19, 17, 3);
        ctx.fillStyle = "#fff4d3"; ctx.fillRect(55, 4, 4, 17);
      }
    } else {
      ctx.save(); ctx.translate(28, 30); ctx.rotate(-.58); ctx.fillStyle = "#dfad4c"; ctx.fillRect(-5, -3, 13, 6); ctx.fillStyle = "#dce8ee"; ctx.fillRect(7, -2, 43, 4); ctx.restore();
    }
    ctx.restore();
    if (p.dash > 0) { ctx.fillStyle = elementColor(this.stats.primary); ctx.globalAlpha = .25; ctx.fillRect(x - p.face * 26, y + 10, p.w, p.h - 18); ctx.globalAlpha = 1; }
    if (p.shield > 0) { ctx.strokeStyle = "#dfad4c"; ctx.lineWidth = 3; ctx.strokeRect(x - 5, y - 5, p.w + 10, p.h + 10); }
  }

  drawEnemy(ctx, enemy) {
    if (enemy.kind === "dummy") {
      const x = Math.round(enemy.x), y = Math.round(enemy.y);
      ctx.fillStyle = "#6b4e35"; ctx.fillRect(x + 15, y + 10, 12, enemy.h - 10);
      ctx.fillStyle = "#bd9060"; ctx.fillRect(x + 5, y + 8, enemy.w - 10, 35);
      ctx.fillStyle = "#e6c390"; ctx.fillRect(x + 10, y + 13, enemy.w - 20, 7);
      ctx.fillStyle = "#ffdb9a"; ctx.fillRect(x + 19, y + 21, 5, 5); return;
    }
    if (this.realmKey === "fire") return this.drawFireEnemy(ctx, enemy);
    const x = Math.round(enemy.x), y = Math.round(enemy.y); ctx.save(); if (enemy.hurt > 0) ctx.globalAlpha = .55;
    if (enemy.attackState === "windup") { ctx.strokeStyle = "#ffe29b"; ctx.lineWidth = 3; ctx.strokeRect(x - 8, y - 7, enemy.w + 16, enemy.h + 14); }
    const body = { metal: "#344051", wood: "#244536", water: "#234e66", earth: "#55402e" }[this.realmKey];
    ctx.fillStyle = body; ctx.fillRect(x + 5, y + 18, enemy.w - 10, enemy.h - 20);
    ctx.fillStyle = this.element.color; ctx.fillRect(x + 3, y + 8, enemy.w - 6, 12);
    ctx.fillStyle = "#111925"; ctx.fillRect(x + 9, y + 15, enemy.w - 18, 6);
    ctx.fillStyle = "#f4e1bb"; ctx.fillRect(x + enemy.w / 2 + enemy.face * 5, y + 24, 5, 5);
    ctx.fillStyle = "#101a22"; ctx.fillRect(x + 7, y + enemy.h - 14, 10, 14); ctx.fillRect(x + enemy.w - 17, y + enemy.h - 14, 10, 14);
    if (enemy.variant === "guard" || enemy.variant === "crusher") { ctx.fillStyle = this.element.color; ctx.fillRect(x - 7, y + 25, 12, 30); ctx.fillRect(x + enemy.w - 5, y + 25, 12, 30); }
    if (enemy.variant === "stalker") { ctx.fillStyle = "#6ed193"; ctx.fillRect(x - 13, y + 29, 17, 5); ctx.fillRect(x + enemy.w, y + 37, 17, 5); }
    if (enemy.variant === "skirmisher") { ctx.fillStyle = "#8ccfe8"; ctx.fillRect(x - 11, y + 41, 13, 5); ctx.fillRect(x + enemy.w - 2, y + 41, 13, 5); }
    if (enemy.kind === "ranged") { ctx.fillStyle = this.element.color; ctx.fillRect(x + enemy.w - 2, y + 29, 16, 5); ctx.fillRect(x + enemy.w + 8, y + 23, 8, 17); }
    if (enemy.kind === "boss") { ctx.fillStyle = "#dfad4c"; ctx.fillRect(x - 9, y + 12, 8, 48); ctx.fillRect(x + enemy.w + 1, y + 12, 8, 48); ctx.fillRect(x + 12, y - 8, enemy.w - 24, 13); }
    ctx.fillStyle = "#08101a"; ctx.fillRect(x, y - 12, enemy.w, 6); ctx.fillStyle = this.element.color; ctx.fillRect(x, y - 12, enemy.w * clamp(enemy.hp / enemy.maxHp, 0, 1), 6); ctx.restore();
  }

  drawFireEnemy(ctx, enemy) {
    const x = Math.round(enemy.x), y = Math.round(enemy.y);
    const striking = enemy.attackState === "strike";
    ctx.save();
    if (enemy.face < 0) { ctx.translate(x + enemy.w, y); ctx.scale(-1, 1); } else ctx.translate(x, y);
    if (enemy.hurt > 0) ctx.globalAlpha = .55;
    if (enemy.attackState === "windup") {
      ctx.fillStyle = "rgba(239,92,69,.18)"; ctx.fillRect(-12, -10, enemy.w + 24, enemy.h + 18);
      ctx.strokeStyle = "#ffb15b"; ctx.lineWidth = 3; ctx.strokeRect(-8, -6, enemy.w + 16, enemy.h + 10);
    }

    if (enemy.variant === "caster") {
      ctx.fillStyle = "#24151d"; ctx.fillRect(8, 23, 28, 35); ctx.fillStyle = "#6d2430"; ctx.fillRect(4, 32, 36, 10);
      ctx.fillStyle = "#f0b36b"; ctx.fillRect(12, 9, 20, 17); ctx.fillStyle = "#4b1823"; ctx.fillRect(8, 5, 28, 8);
      ctx.fillStyle = "#ff6b45"; ctx.fillRect(17, 14, 4, 4); ctx.fillRect(26, 14, 4, 4);
      const orbX = striking ? 55 : 45; ctx.fillStyle = "#ffcf67"; ctx.fillRect(orbX, 25, 10, 10); ctx.fillStyle = "#ef5c45"; ctx.fillRect(orbX + 2, 21, 6, 18);
      ctx.fillStyle = "rgba(239,92,69,.6)"; ctx.fillRect(10, 58, 24, 4);
    } else {
      const boss = enemy.variant === "boss";
      const body = boss ? 52 : enemy.variant === "charger" ? 38 : 34;
      ctx.fillStyle = boss ? "#160f16" : "#21151a"; ctx.fillRect(6, 21, body, enemy.h - 25);
      ctx.fillStyle = boss ? "#b4332d" : enemy.variant === "charger" ? "#8e2e28" : "#5f2428"; ctx.fillRect(3, 27, body + 6, 17); ctx.fillRect(8, 49, body - 4, 9);
      ctx.fillStyle = "#d58a52"; ctx.fillRect(12, 7, body - 12, 17); ctx.fillStyle = "#24131a"; ctx.fillRect(7, 2, body - 2, 9);
      ctx.fillStyle = "#ef5c45"; ctx.fillRect(10, 0, 7, 8); ctx.fillRect(body - 1, 0, 7, 8); ctx.fillStyle = "#ffd16b"; ctx.fillRect(body - 2, 13, 4, 4);
      ctx.fillStyle = "#151018"; ctx.fillRect(8, enemy.h - 13, 12, 13); ctx.fillRect(body - 8, enemy.h - 13, 12, 13);
      ctx.save(); ctx.translate(body, boss ? 45 : 37); ctx.rotate(striking ? .12 : enemy.attackState === "windup" ? -1.05 : -.45);
      ctx.fillStyle = "#e8ddd0"; ctx.fillRect(0, -3, boss ? 74 : 52, boss ? 8 : 6); ctx.fillStyle = "#ff6b45"; ctx.fillRect(boss ? 48 : 34, -2, boss ? 24 : 17, boss ? 5 : 3); ctx.fillStyle = "#d19b47"; ctx.fillRect(-7, -6, 12, 12); ctx.restore();
      if (enemy.variant === "charger") { ctx.fillStyle = "#d44b35"; ctx.fillRect(-6, 31, 13, 6); ctx.fillRect(-12, 37, 19, 5); }
      if (boss) { ctx.fillStyle = "#dfad4c"; ctx.fillRect(-5, 26, 8, 48); ctx.fillRect(body + 6, 26, 8, 48); ctx.fillStyle = "#8f2f2b"; ctx.fillRect(13, 58, 36, 25); }
    }
    ctx.restore();
    ctx.fillStyle = "#08101a"; ctx.fillRect(x, y - 13, enemy.w, 6); ctx.fillStyle = enemy.variant === "boss" ? "#dfad4c" : "#ef5c45"; ctx.fillRect(x, y - 13, enemy.w * clamp(enemy.hp / enemy.maxHp, 0, 1), 6);
  }

  drawProjectile(ctx, shot) {
    const x = Math.round(shot.x), y = Math.round(shot.y); const facing = shot.vx >= 0 ? 1 : -1;
    ctx.save(); ctx.translate(x, y); if (facing < 0) ctx.scale(-1, 1);
    if (shot.type === "swordQi") {
      ctx.globalAlpha = .24; ctx.fillStyle = shot.color; ctx.fillRect(-30, 4, 62, 12); ctx.globalAlpha = 1;
      ctx.fillStyle = "#f4fbff"; ctx.fillRect(2, 7, 43, 5); ctx.fillStyle = shot.color; ctx.fillRect(-10, 4, 47, 3); ctx.fillRect(-20, 15, 50, 3);
      ctx.fillStyle = "rgba(255,255,255,.75)"; ctx.fillRect(-42, 9, 28, 2);
    } else if (shot.type === "fireball") {
      ctx.fillStyle = "rgba(239,92,69,.35)"; ctx.fillRect(-18, 0, 34, 18); ctx.fillStyle = "#ef5c45"; ctx.fillRect(-7, 3, 23, 13); ctx.fillStyle = "#ffcf67"; ctx.fillRect(5, 6, 11, 7); ctx.fillStyle = "#7b2725"; ctx.fillRect(-20, 6, 10, 6);
    } else if (shot.type === "wave") {
      ctx.fillStyle = "#8f2523"; ctx.fillRect(-4, 12, 47, 13); ctx.fillStyle = "#ef5c45"; ctx.fillRect(4, 5, 34, 13); ctx.fillStyle = "#ffb15b"; ctx.fillRect(15, 0, 20, 12);
    } else {
      ctx.fillStyle = shot.color; ctx.fillRect(0, 0, shot.w, shot.h); ctx.fillStyle = "#fff"; ctx.fillRect(shot.w - 5, 3, 5, 5);
    }
    ctx.restore();
  }

  drawMinimap(ctx) {
    const x = 720, y = 18, w = 210; ctx.fillStyle = "rgba(4,9,16,.72)"; ctx.fillRect(x - 8, y - 8, w + 16, 30); ctx.fillStyle = "#405269"; ctx.fillRect(x, y + 5, w, 4);
    ctx.fillStyle = "#f1eadb"; ctx.fillRect(x + this.player.x / this.worldWidth * w - 3, y, 6, 14);
    this.enemies.filter(e => !e.dead).forEach(e => { ctx.fillStyle = e.kind === "boss" ? "#dfad4c" : this.element.color; ctx.fillRect(x + e.x / this.worldWidth * w - 2, y + 3, e.kind === "boss" ? 7 : 4, e.kind === "boss" ? 8 : 5); });
  }
}

function bindUi() {
  $("#account-login").addEventListener("click", () => $("#account-dialog").showModal());
  $("#close-account").addEventListener("click", () => $("#account-dialog").close());
  $("#submit-login").addEventListener("click", () => submitAccount("login"));
  $("#submit-register").addEventListener("click", () => submitAccount("register"));
  $("#account-logout").addEventListener("click", async () => {
    if (activeGame && !activeGame.finished) activeGame.quit();
    await saveQueue;
    try {
      const response = await fetch("/api/auth/logout", { method: "POST", headers: { "X-CSRF-Token": csrfToken } });
      if (!response.ok) throw new Error("退出失败，请重试");
      currentUser = null; csrfToken = ""; saveRevision = 0; saveBlocked = false;
      selectedBeadId = null; pendingSocket = null;
      await initializeSession();
      showPanel("sanctuary");
    } catch (error) { showToast(error.message, true); }
  });
  $("#account-import").addEventListener("click", async () => {
    if (!currentUser || !window.confirm("仅当账号没有存档时可以导入游客存档。确定导入吗？")) return;
    try {
      const response = await fetch("/api/auth/import-guest", { method: "POST", headers: { "X-CSRF-Token": csrfToken } });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "导入失败");
      await loadState();
      showToast("游客存档已导入当前账号");
    } catch (error) { showToast(error.message, true); }
  });
  $$(".nav-button").forEach(button => button.addEventListener("click", () => showPanel(button.dataset.panel)));
  $$('[data-go]').forEach(button => button.addEventListener("click", () => showPanel(button.dataset.go)));
  $("#confirm-socket").addEventListener("click", confirmSocket);
  $("#socket-dialog").addEventListener("close", () => { if (!keepSocketPreview) pendingSocket = null; keepSocketPreview = false; });
  $("#preview-practice").addEventListener("click", () => { keepSocketPreview = true; startRealm("fire", { practice: true, state: previewSocketState() }); });
  $("#practice-run").addEventListener("click", () => startRealm("fire", { practice: true, state: previewSocketState() }));
  $("#pause-run").addEventListener("click", () => activeGame?.setPause(!activeGame.pause));
  $("#resume-run").addEventListener("click", () => activeGame?.setPause(false));
  $("#retry-run").addEventListener("click", () => { if (activeGame) startRealm(activeGame.realmKey, { practice: activeGame.practice, state: activeGame.practice ? previewSocketState() : saveData }); });
  $("#quit-run").addEventListener("click", () => activeGame?.quit());
  $("#leave-run").addEventListener("click", () => activeGame?.quit());
  $("#settings-run").addEventListener("click", () => { renderControls(); $("#settings-dialog").showModal(); });
  $("#shake-toggle").checked = feedback.shake;
  $("#sound-toggle").checked = feedback.sound;
  for (const [id, key] of [["shake-toggle", "shake"], ["sound-toggle", "sound"]]) {
    $(`#${id}`).addEventListener("change", event => { feedback[key] = event.target.checked; localStorage.setItem("daoblade-feedback", JSON.stringify(feedback)); });
  }
  $("#settings-dialog").addEventListener("close", () => { if (pendingRebindListener) window.removeEventListener("keydown", pendingRebindListener, true); pendingRebindListener = null; });
  $("#close-settings").addEventListener("click", () => $("#settings-dialog").close());
  $("#reset-controls").addEventListener("click", () => { controls = { ...DEFAULT_CONTROLS }; localStorage.setItem("daoblade-controls", JSON.stringify(controls)); renderControls(); });
  $("#return-sanctuary").addEventListener("click", event => {
    event.preventDefault(); $("#result-dialog").close();
    activeGame?.destroy(); activeGame = null; showPanel("sanctuary");
  });
  $("#retry-result").addEventListener("click", event => {
    event.preventDefault(); $("#result-dialog").close();
    if (activeGame) startRealm(activeGame.realmKey);
  });
  renderControls();
}

bindUi();
initializeSession();
