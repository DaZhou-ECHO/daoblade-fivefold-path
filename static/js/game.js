"use strict";

const RULES = globalThis.DaoBladeRules.createRuntime(globalThis.DaoBladeRuleset);
const { elements: ELEMENTS, trigrams: TRIGRAMS, affixes: AFFIXES, qualities: QUALITY } = RULES.config;

const LEVELS = globalThis.DaoBladeLevels;
const REALMS = LEVELS.realms;
const TRIALS = globalThis.DaoBladeTrialState;
const CONTROLLER = globalThis.DaoBladeController;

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
let villageReturnFocus = null;
let entryMode = "loading";
let entryBusy = false;
const DEFAULT_CONTROLS = Object.freeze({ left: "KeyA", right: "KeyD", down: "KeyS", interact: "KeyF", jump: "Space", slash: "KeyJ", block: "KeyK", qi: "KeyL", dao: "KeyQ", dao2: "KeyE", dao3: "KeyR", ultimate: "KeyT", dash: "ShiftLeft", dash_back: "KeyC", pause: "Escape" });
let controls = loadControls();
let feedback = loadFeedback();
let battleAudio = null;
const ACTION_LABELS = { left: "左移", right: "右移", down: "下落", interact: "交互/离境", jump: "跳跃", slash: "劈砍", block: "格挡", qi: "剑气", dao: "技能一", dao2: "技能二", dao3: "技能三", ultimate: "终极技能", dash: "前闪／旧版闪避", dash_back: "后闪", pause: "暂停" };

const $ = selector => document.querySelector(selector);
const $$ = selector => [...document.querySelectorAll(selector)];
const esc = value => String(value).replace(/[&<>'"]/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;" }[char]));
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const randomItem = items => items[Math.floor(Math.random() * items.length)];
const elementColor = key => key ? ELEMENTS[key].color : "#dce8ee";

function loadControls() {
  try {
    const saved = JSON.parse(localStorage.getItem("daoblade-controls") || "null");
    const optional = ["dao2","down","interact","dao3","ultimate","dash_back"];
    if (saved && Object.keys(DEFAULT_CONTROLS).filter(key => !optional.includes(key)).every(key => typeof saved[key] === "string" && saved[key])) {
      const merged = { ...DEFAULT_CONTROLS, ...saved };
      for (const action of ["dao3","ultimate","dash_back"]) {
        if (!Object.hasOwn(saved, action) && Object.entries(merged).some(([other, code]) => other !== action && code === merged[action])) {
          merged[action] = null;
        }
      }
      return merged;
    }
  } catch (_) { /* 损坏的本地设置使用默认按键。 */ }
  return { ...DEFAULT_CONTROLS };
}

function loadFeedback() {
  try {
    const saved = JSON.parse(localStorage.getItem("daoblade-feedback") || "null");
    if (saved && typeof saved.shake === "boolean" && typeof saved.sound === "boolean") return { ...saved, combatText: saved.combatText !== false, particles: saved.particles !== false };
  } catch (_) { /* 损坏的本地设置使用默认效果。 */ }
  return { shake: true, sound: false, combatText: true, particles: true };
}

function playBattleSound(event) {
  if (!globalThis.DaoBladeBattleAudio) return;
  battleAudio ||= globalThis.DaoBladeBattleAudio.createPlayer({
    createContext: () => window.AudioContext ? new window.AudioContext() : null,
    enabled: () => feedback.sound,
  });
  battleAudio.play(event);
}

function actionForCode(code) {
  if (code === "KeyW" && controls.jump === "Space") return "jump";
  if (code === "ShiftRight" && controls.dash === "ShiftLeft" && controls.dash_back !== code) return "dash";
  return Object.keys(controls).find(action => controls[action] === code) || null;
}

function keyLabel(code) {
  return (code ?? "待绑定").replace(/^Key|^Digit/, "").replace("ShiftLeft", "Shift").replace("Escape", "Esc").replace("Space", "空格").replace("Arrow", "方向");
}

globalThis.DaoBladeKeyLabel = index => keyLabel(controls[CONTROLLER.skillActions[index]]);
globalThis.DaoBladeInputLabel = action => keyLabel(controls[action]);
function renderControls() {
  globalThis.DaoBladeScene?.controlsChanged?.();
  $$('[data-control]').forEach(node => { node.textContent = keyLabel(controls[node.dataset.control]); });
  $("#control-settings").innerHTML = Object.entries(ACTION_LABELS).filter(([action])=>action!=="dash_back" || (activeGame?.goldAction && !activeGame.frontDashOnly)).map(([action, label]) => `<button type="button" class="pixel-button" data-rebind="${action}"><span>${label}</span><kbd>${keyLabel(controls[action])}</kbd></button>`).join("");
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
    writeBackup();
    $("#save-status").textContent = "SQLite 已连接";
  } catch (error) {
    const backup = readBackup();
    try { saveData = backup ? JSON.parse(backup) : DEFAULT_STATE(); }
    catch (_) { saveData = DEFAULT_STATE(); }
    saveBlocked = true;
    $("#save-status").textContent = "本地备用存档";
    showToast("服务器存档不可用，已切换到浏览器备用存档", true);
  }
  normalizeState();
  renderAll();
  renderCheckpointRecovery();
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
  writeBackup();
  if (saveBlocked) { showToast("存档尚未同步，请重新登录或刷新后检查", true); return false; }
  const accountId = currentUser?.id || null;
  saveQueue = saveQueue.then(async () => {
    if (saveBlocked || accountId !== (currentUser?.id || null)) return false;
    try {
      const requestBody = currentUser ? { state: saveData, revision: saveRevision } : saveData;
      const response = await fetch("/api/state", { method: "POST", headers: { "Content-Type": "application/json", "X-CSRF-Token": csrfToken }, body: JSON.stringify(requestBody) });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "保存失败");
      saveRevision = payload.revision;
      $("#save-status").textContent = "进度已保存";
      if (message) showToast(message);
      return true;
    } catch (error) {
      saveBlocked = true;
      $("#save-status").textContent = "存档未同步";
      showToast(`存档未同步：${error.message}。请检查后刷新。`, true);
      return false;
    }
  });
  return saveQueue;
}

function readBackup() {
  try { return localStorage.getItem(backupKey()); } catch (_) { return null; }
}

function writeBackup() {
  // 浏览器空间不足或禁用存储不能阻止SQLite主存档保存。
  try { localStorage.setItem(backupKey(), JSON.stringify(saveData)); } catch (_) { /* 主存档状态仍由服务器响应决定。 */ }
}

function backupKey() { return currentUser ? `daoblade-backup-user-${currentUser.id}` : "daoblade-backup"; }

function entrySummary() { return globalThis.DaoBladeJourneyUI?.entrySummary?.() || null; }
async function drawEntryPortrait() {
  const canvas = $("#entry-character-canvas"), ctx = canvas?.getContext?.("2d");
  if (!ctx) return;
  ctx.imageSmoothingEnabled = false;
  ctx.fillStyle = "#214949"; ctx.fillRect(0, 0, 256, 320);
  ctx.fillStyle = "#42665c"; ctx.fillRect(0, 263, 256, 57);
  const summary = entrySummary(), cosmetic = summary?.cosmetic || "plain", color = summary?.color || "#b6dbe6";
  const renderer = globalThis.DaoBladeCharacterArt?.renderer;
  let drawn = false;
  try {
    await renderer?.load?.();
    ctx.save(); ctx.translate(128, 260); ctx.scale(2.45, 2.45); ctx.translate(-128, -260);
    drawn = !!renderer?.draw?.(ctx, { x: 103, y: 79, w: 50, h: 177, face: 1, hp: 1, onGround: true, vx: 0, vy: 0, animTime: 0 }, color, cosmetic);
    ctx.restore();
  } catch (_) { try { ctx.restore(); } catch (_) { /* 没有可恢复的画布状态。 */ } }
  if (!drawn) { ctx.fillStyle = "#e2d3a9"; ctx.fillRect(111, 86, 34, 35); ctx.fillStyle = "#244b50"; ctx.fillRect(101, 121, 54, 91); ctx.fillStyle = "#192c38"; ctx.fillRect(106, 212, 18, 48); ctx.fillRect(132, 212, 18, 48); ctx.fillStyle = color; ctx.fillRect(165, 98, 7, 115); }
}
function showEntry(mode, message = "") {
  entryMode = mode;
  const screen = $("#entry-screen"); if (!screen) return;
  screen.hidden = false;
  document.body?.classList?.add?.("entry-locked");
  const shell = $(".shell"); if (shell) shell.inert = true;
  const summary = entrySummary(), returning = mode === "return", form = mode === "login" || mode === "register";
  $("#entry-return").hidden = !returning;
  $("#entry-auth-form").hidden = !form;
  $("#entry-guest").hidden = mode === "loading" || mode === "error" || mode === "slots";
  if(mode!=="slots"&&globalThis.DaoBladeSaves)globalThis.DaoBladeSaves.reset();
  $("#entry-retry").hidden = mode !== "error";
  $("#entry-error").textContent = message;
  $("#entry-title").textContent = returning ? `剑客 ${currentUser.username}` : mode === "loading" ? "读取身份中" : mode === "error" ? "暂时无法继续" : "登录剑客账号";
  $("#entry-intro").textContent = returning ? "确认本次行旅，再进入青云新手村。" : mode === "loading" ? "正在核对当前剑修。" : mode === "error" ? "请重新读取；当前身份不会自动切换。" : "登录或注册后继续，也可选择本机游客征程。";
  if (returning && summary) {
    $("#entry-rank").textContent = summary.rank;
    $("#entry-clears").textContent = `${summary.clears} / 5`;
    $("#entry-trial").textContent = summary.trial ? `进行中：${{wood:"青木",fire:"离火",earth:"镇岳",metal:"庚金",water:"玄水"}[summary.trial.realm]}境${summary.trial.route === "hollow" ? "回廊" : "高径"} · ${summary.trial.checkpoint ? "剑碑恢复" : "入口恢复"}` : "暂无进行中的挑战";
  }
  $("#entry-tab-login").setAttribute?.("aria-pressed", String(mode !== "register"));
  $("#entry-tab-register").setAttribute?.("aria-pressed", String(mode === "register"));
  $("#entry-submit").textContent = mode === "register" ? "注册并选择征程" : "登录并选择征程";
  if(mode==='slots'){$("#entry-title").textContent='选择征程';$("#entry-intro").textContent='每个征程独立保存成长、调查与挑战。';}
  void drawEntryPortrait();
  $(returning ? "#entry-continue" : form ? "#entry-username" : "#entry-retry")?.focus?.({ preventScroll: true });
}
function enterVillage() {
  const summary = entrySummary();
  if (!summary || summary.blocked) { showEntry("error", "正式征程读取失败，请重新读取。"); return; }
  $("#entry-screen").hidden = true;
  document.body?.classList?.remove?.("entry-locked");
  const shell = $(".shell"); if (shell) shell.inert = false;
  showPanel("sanctuary");
  $("#village-canvas")?.focus?.({ preventScroll: true });
}
async function initializeSession() {
  showEntry("loading");
  try {
    const response = await fetch("/api/auth/me");
    if (!response.ok) throw new Error("无法检查登录状态");
    const payload = await response.json();
    currentUser = payload.user; csrfToken = payload.csrf_token;
    renderAccount();
    if(currentUser&&globalThis.DaoBladeSaves){await globalThis.DaoBladeSaves.open(currentUser,csrfToken);return;}
    if (currentUser) {
      await globalThis.DaoBladeJourneyUI?.load();
      if (!entrySummary() || entrySummary().blocked) throw new Error("正式征程读取失败");
    }
    showEntry(currentUser ? "return" : "login");
  } catch (error) { showEntry("error", error.message); }
}
async function leaveAccountForEntry() {
  if (entrySummary()?.dirty && !window.confirm("未保存的八宫草稿将丢失。确定切换身份吗？")) return;
  await saveQueue;
  try {
    if (currentUser) {
      const response = await fetch("/api/auth/logout", { method: "POST", headers: { "X-CSRF-Token": csrfToken } });
      if (!response.ok) throw new Error("退出失败，请重试");
    }
    if (activeGame) { activeGame.destroy(); activeGame = null; }
    currentUser = null; csrfToken = ""; saveRevision = 0; saveBlocked = false;
    selectedBeadId = null; pendingSocket = null;
    renderAccount(); showEntry("login"); showPanel("sanctuary");
  } catch (error) { if (document.body?.classList?.contains?.("entry-locked")) showEntry("error", error.message); else showToast(error.message, true); }
}
async function enterGuest() {
  if (entryBusy || entryMode === "error") return;
  entryBusy = true; $("#entry-guest").disabled = true;
  try {
    if (currentUser) await leaveAccountForEntry();
    if (currentUser) return;
    if(globalThis.DaoBladeSaves){await globalThis.DaoBladeSaves.open(null,csrfToken);return;}
    await globalThis.DaoBladeJourneyUI?.load();
    if (!entrySummary() || entrySummary().blocked) throw new Error("游客征程读取失败");
    enterVillage();
  } catch (error) { showEntry("error", error.message); }
  finally { entryBusy = false; $("#entry-guest").disabled = false; }
}

function renderAccount() {
  globalThis.DaoBladeArrayLabUI?.reset();
  globalThis.DaoBladeJourneyUI?.reset();
  $("#account-label").textContent = currentUser ? `剑客 ${currentUser.username}` : "游客试玩";
  $("#account-login").hidden = Boolean(currentUser);
  $("#account-logout").hidden = !currentUser;
  $("#account-import").hidden = !currentUser;
  $("#village-account-action").textContent = currentUser ? "退出登录" : "注册 / 登录";
  $("#village-import-action").hidden = !currentUser;
}

async function submitAccount(action, fromEntry = false) {
  if (fromEntry && entryBusy) return;
  if (activeGame && !activeGame.finished) return showToast("请先退出当前闯关再切换账号", true);
  await saveQueue;
  if (entrySummary()?.dirty && !window.confirm("未保存的八宫草稿将丢失。确定切换账号吗？")) return;
  const username = $(fromEntry ? "#entry-username" : "#account-username").value.trim();
  const password = $(fromEntry ? "#entry-password" : "#account-password").value;
  if (fromEntry) { entryBusy = true; $("#entry-submit").disabled = true; }
  try {
    const response = await fetch(`/api/auth/${action}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ username, password }) });
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.error || "账号操作失败");
    if (activeGame) { activeGame.destroy(); activeGame = null; }
    currentUser = payload.user;
    csrfToken = payload.csrf_token;
    selectedBeadId = null;
    pendingSocket = null;
    $(fromEntry ? "#entry-password" : "#account-password").value = "";
    if (!fromEntry) $("#account-dialog").close();
    renderAccount();
    if(globalThis.DaoBladeSaves){await globalThis.DaoBladeSaves.open(currentUser,csrfToken);return;}
    await globalThis.DaoBladeJourneyUI?.load();
    if (!entrySummary() || entrySummary().blocked) throw new Error("正式征程读取失败，请重试");
    if (fromEntry) enterVillage(); else showPanel("sanctuary");
    showToast(`欢迎，${currentUser.username}`);
  } catch (error) { if (fromEntry) showEntry(currentUser ? "error" : action, error.message); else showToast(error.message, true); }
  finally { if (fromEntry) { entryBusy = false; $("#entry-submit").disabled = false; } }
}

function closeVillageMenu() { const menu = $("#village-menu"), toggle = $("#village-menu-toggle"); if (menu) menu.hidden = true; toggle?.setAttribute?.("aria-expanded", "false"); }
function showPanel(name, {refreshJourney=true}={}) {
  closeVillageMenu();
  globalThis.DaoBladeSkillGuide?.stop();
  document.body?.classList?.remove("board-screen");
  const villageWindow = ["atlas", "bag", "journey", "shop", "manual"].includes(name);
  const wasWindow = document.body?.classList?.contains("village-window-open");
  if (villageWindow && !wasWindow) villageReturnFocus = document.activeElement;
  if (villageWindow) globalThis.DaoBladeVillage?.closeDialogue?.(false);
  if (name !== "game" && activeGame?.defeat) {
    activeGame.destroy(); activeGame = null;
  }
  if (activeGame && name !== "game" && !activeGame.finished) activeGame.setPause(true);
  document.body?.classList?.toggle("village-window-open", villageWindow);
  $$(".panel").forEach(panel => panel.classList.toggle("active", panel.id === `panel-${name}` || (villageWindow && panel.id === "panel-sanctuary")));
  const backdrop = $("#village-window-backdrop"), toolbar = $("#village-window-toolbar");
  if (backdrop) backdrop.hidden = !villageWindow;
  if (toolbar) toolbar.hidden = !villageWindow;
  const village = $("#panel-sanctuary"), header = $(".topbar");
  if (village) village.inert = villageWindow;
  if (header) header.inert = villageWindow;
  if (villageWindow) {
    const titles = { atlas: "青岚山川图", bag: "角色与背包", journey: "师门修行", shop: "剑坊商店", manual: "剑诀" };
    const title = $("#village-window-title"); if (title) title.textContent = titles[name];
    $("#village-window-close")?.focus?.({ preventScroll: true });
  } else if (wasWindow && name === "sanctuary") {
    (villageReturnFocus?.isConnected ? villageReturnFocus : $("#village-canvas"))?.focus?.({ preventScroll: true });
  }
  $$(".nav-button").forEach(button => button.classList.toggle("active", button.dataset.panel === name));
  if (name === "inventory") renderInventory();
  if (name === "cultivation") renderCultivation();
  if (name === "realms") renderRealms();
  if (!document.body?.classList?.contains?.("entry-locked") && refreshJourney && ["journey", "atlas", "bag", "sanctuary"].includes(name)) void globalThis.DaoBladeJourneyUI?.load();
  if (name === "journey") globalThis.DaoBladeBagua?.openTab?.('board');
  if (name === "bag") globalThis.DaoBladeJourneyHome?.showBag?.();
  if (name === "arraylab") void globalThis.DaoBladeArrayLabUI?.load();
  renderCheckpointRecovery();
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
  if (saveBlocked && !options.practice && !options.bossPractice && !options.labTrial) return showToast("存档未同步，请先刷新或重新登录；仍可进入练功场临时试招", true);
  showPanel("game");
  if (activeGame) activeGame.destroy();
  activeGame = new BattleGame(key, options);
  activeGame.start();
}

function renderCheckpointRecovery() {
  const available = Boolean(saveData.active_trial && (!activeGame || activeGame.finished));
  $("#restore-checkpoint").hidden = !available;
  $("#checkpoint-status").hidden = !available;
  $("#checkpoint-status").textContent = available ? "有未完成的火境剑碑试炼，将按原构筑恢复；重新开战会替换它。" : "";
}

function restoreCheckpoint() {
  if (saveBlocked) return showToast("存档未同步，请刷新后确认剑碑记录", true);
  if (activeGame && !activeGame.finished) return showToast("请先结束当前试炼", true);
  try {
    const trial = TRIALS.restore(saveData.active_trial, RULES);
    startRealm("fire", { trial });
  } catch (error) { showToast(error.message, true); }
}

function abandonCheckpoint(game) {
  if (game?.practice || !saveData.active_trial || saveData.active_trial.id !== game?.trial?.id) return;
  saveData.active_trial = null;
  renderCheckpointRecovery();
  void saveState("");
}

function continueCheckpoint() {
  const game = activeGame;
  if(game?.labRun){ if(!game.canContinueCheckpoint())return; $("#result-dialog").close(); void game.runUI.resumeTrial().catch(error=>{game.quit();showToast(error.message,true);}); return; }
  if (saveBlocked) return showToast("存档未同步，暂不能继续正式试炼", true);
  if (!game?.canContinueCheckpoint()) return;
  $("#result-dialog").close();
  startRealm(game.realmKey, { trial: game.trial });
}

globalThis.DaoBladeStartAfang = (session, compiled) => {
  if (!compiled?.campaign || !$("#panel-sanctuary").classList.contains("active") ||
      (activeGame && !activeGame.finished)) return false;
  startRealm("wood", {afang:session, labCompiled:compiled, practice:true});
  return true;
};

globalThis.DaoBladeStartJourney = (trial,compiled) => startRealm(trial.realm_id, {labTrial:trial,labCompiled:compiled});

globalThis.DaoBladeStartArrayTrial = (trial,compiled) => startRealm(trial.realm_id, {labTrial:trial,labCompiled:compiled});

const WOOD_FIRE_PROTOTYPE_FIXTURE=Object.freeze({
  id:"wood-fire-prototype-v1",
  q:Object.freeze({id:"zhen",name:"震荡",element:"wood",damage:22,cost:12,cooldown:1.5,range:170,variant:"基础"}),
  e:Object.freeze({id:"li",name:"离火",element:"fire",damage:22,cost:12,cooldown:1.5,range:170,variant:"基础"}),
});

function woodFirePrototypeCompiled(base){
  const clone=value=>JSON.parse(JSON.stringify(value));
  const compiled=clone(base);
  return {...compiled,combo:null,skills:[clone(WOOD_FIRE_PROTOTYPE_FIXTURE.q),clone(WOOD_FIRE_PROTOTYPE_FIXTURE.e)],minds:[],mind_levels:{},training:{sword:0,step:0,guard:0},prototype_fixture:WOOD_FIRE_PROTOTYPE_FIXTURE.id};
}

globalThis.DaoBladeWoodFirePrototypeFixture=WOOD_FIRE_PROTOTYPE_FIXTURE;
globalThis.DaoBladeCreateSwordPractice = (compiled,canvas,target="pounce",options={}) => {
  const woodFirePrototype=options.woodFirePrototype===true;
  let labCompiled=woodFirePrototype?woodFirePrototypeCompiled(compiled):compiled;
  if (!woodFirePrototype && options.qingfeng!==undefined) labCompiled={...labCompiled,
    normal_sword_profile: options.qingfeng?CONTROLLER.qingfeng.id:null};
  if (!woodFirePrototype && options.guardDrill) labCompiled={...labCompiled,sword_guard_profile:CONTROLLER.swordGuard.id};
  const realm = woodFirePrototype && options.realm === "wood" ? "wood" : "fire";
  const g=new BattleGame(realm,{swordPractice:true,practice:true,labCompiled,canvas,woodFirePrototype,measureCanvas:options.measureCanvas});
  g.level={...g.level,version:1,shortcuts:[],required_ids:[]};
  g.floorY=480;g.worldWidth=960;g.cameraX=0;
  g.platforms=[{id:"practice-floor",x:0,y:480,w:960,h:100,collision:"floor"}];
  g.altars=[];g.hazards=[];g.player.x=350;g.player.y=410;
  g.enemies=target==="boss"?[g.enemy("boss","抗性木偶",500,99999,"boss")]:[g.enemy("melee","扑击木偶",470,99999,"charger")];
  if(target==="surround")g.enemies.push(g.enemy("melee","背后木偶",240,99999,"skirmisher"));
  if (g.goldAction && !options.demoSkill) {
    g.skillDemo=true;
    g.player.x=options.actionWall?65:360;
    g.enemies=(options.actionWall?[163,224]:[442,511,641]).map(x=>g.enemy("dummy","金火演武桩",x,99999));
    if(options.actionWall)g.platforms.push({id:"gold-wall",x:30,y:380,w:22,h:100,collision:"solid"});
  }
  if (g.qingfeng && !options.demoSkill) {
    const layouts={near:[428,451,540],far:[476,617],high:[450],wall:[476]};
    const layout=options.qingfengLayout || "near";
    g.player.x=360;
    g.enemies=(layouts[layout]||layouts.near).map(x=>g.enemy("dummy","青锋演武桩",x,99999));
    if(layout==="high"){
      const target=g.enemies[0];
      target.y=g.floorY-61;target.h=6;
    }
    if(layout==="wall")g.platforms.push({id:"qingfeng-wall",x:437,y:386,w:12,h:94,collision:"solid"});
    g.qingfengGuide=Boolean(options.qingfengGuide);
  }
  if (g.swordGuard && options.guardDrill) {
    const [kind,variant,x,label]={light:["melee","skirmisher",433,"横斩木偶"],
      heavy:["melee","charger",506,"冲锋木偶"],shot:["ranged","caster",632,"投射木偶"]}[options.guardDrill];
    g.enemies=[g.enemy(kind,label,x,99999,variant)];
    g.enemies[0].attackCd=.6;
    g.qingfengGuide=false;
    g.platforms=g.platforms.filter(platform=>platform.id!=="qingfeng-wall");
  }
  if (options.demoSkill && g.cultivation) {
    // 固定木桩只用于试招，命中、灼烧、碰撞与后撤仍走正式战斗。
    const positions = {fire_brand:[437,495,603],
      retreat_slash:[411,564], sword_ultimate:[434,493,550,611,676,746]}[options.demoSkill];
    const mechanic=compiled.skills.find(skill=>skill?.id===options.demoSkill)?.mechanic;
    if (mechanic) {
      g.skillDemo=true;
      g.player.x=360;
      const xs=mechanic==="leap_slam" ? [280,414,460] : mechanic==="forge_edge" ? [439,468,528] :
        options.basicTerrain==="miss" ? [580] : [435,485];
      g.enemies=xs.map(x=>g.enemy("dummy","试招木桩",x,99999));
      if (options.basicTerrain==="wall") {
        const right=mechanic==="swallow_return" ? 339 : 458;
        g.platforms.push({id:"085-wall",x:right,y:380,w:14,h:100,collision:"solid"});
      }
      if (options.basicTerrain==="ceiling")
        g.platforms.push({id:"085-ceiling",x:326,y:392,w:142,h:14,collision:"solid"});
    } else if (options.demoSkill === "metal_thrust") {
      const face = options.thrustFacing === -1 ? -1 : 1;
      const distances = options.thrustGroup === "far" ? [164,315,354,-86] : [92,180,268,-86];
      g.skillDemo = true;
      g.thrustDemoFacing = face;
      g.player.x = 480 - g.player.w / 2;
      g.player.face = face;
      g.stats.qiRegen = 0;
      g.enemies = distances.map(distance => {
        const dummy = g.enemy("dummy", "试招木桩", 0, 99999);
        dummy.x = 480 + distance * face - dummy.w / 2;
        return dummy;
      });
      if(options.thrustGroup==="wall" || options.thrustGroup==="height"){
        const partial=options.thrustGroup==="height";
        g.platforms.push({id:"thrust-wall",x:480+(partial?152:245)*face-(face<0?12:0),
          y:partial?446:374,w:12,h:partial?34:106,collision:"solid"});
        if(partial)g.enemies[2].y-=30;
      }
    } else if (positions) {
      g.skillDemo = true;
      g.enemies = positions.map(x => g.enemy("dummy","试招木桩",x,99999));
      if (options.demoSkill === "retreat_slash" && options.retreatWall) {
        g.platforms.push({id:"retreat-wall", x:300,y:374,w:30,h:106,collision:"solid"});
      }
      if (options.demoSkill === "sword_ultimate") {
        g.player.swordMomentum=100;
        if(options.arrayMoving) g.enemies=[g.enemy("melee","穿阵木偶",730,99999,"charger")];
      }
    }
  }
  return g;
};

globalThis.DaoBladeStartArrayLab = compiled => startRealm("fire", { practice: true, labCompiled: compiled });
globalThis.DaoBladeStartBossPractice = (realm, compiled) => startRealm(realm, { bossPractice: true, labCompiled: compiled });

class BattleGame {
  constructor(realmKey, options = {}) {
    this.realmKey = realmKey;
    this.afang = options.afang || null;
    if (this.afang && options.labTrial) throw new Error("阿房宫体验使用独立临时状态");
    this.bossPractice = Boolean(options.bossPractice);
    if (this.bossPractice && options.labTrial) throw new Error("首领演练不能附带正式试炼");
    this.swordPractice = Boolean(options.swordPractice);
    this.woodFirePrototype = options.woodFirePrototype===true;
    if(this.woodFirePrototype&&!this.swordPractice)throw new Error("木火实验只能在隔离演武中启用");
    this.woodMarks = this.woodFirePrototype ? new Map() : null;
    this.burningBranches = this.woodFirePrototype ? new Map() : null;
    this.burningBranchAttackId = -1;
    this.practice = Boolean(options.practice || this.bossPractice || this.swordPractice || this.afang);
    this.labRun=Boolean(options.labTrial);
    this.labTrial=options.labTrial||null;
    this.labTrialId=this.labTrial?.id||null;
    this.labPending=false; this.labError=false;
    this.lab = this.practice||this.labRun ? options.labCompiled || null : null;
    this.labMetrics = { direct: 0, burn: 0, burst: 0 };
    this.skillInput=null; this.guardInput=0;
    this.journey=Boolean(this.lab?.campaign);
    this.cultivation=this.journey&&this.lab.cultivation_version===1;
    this.combatVersion=(this.swordPractice||this.afang)?3:this.journey?(this.labTrial?.combat_version??1):1;
    if(![1,2,3].includes(this.combatVersion))throw new Error("未知战斗版本，请保留存档");
    if(this.journey&&!this.swordPractice&&!this.afang&&![[1,1],[2,2],[2,3]].some(([map,combat])=>map===(this.labTrial.map_version??1)&&combat===this.combatVersion))throw new Error("地图/战斗版本不匹配，请保留存档");
    this.combatV2=this.combatVersion>=2;
    this.goldAction = CONTROLLER.usesGoldAction(this.lab, this.combatVersion);
    this.bladeTrails=Boolean(globalThis.DaoBladeGoldBasics?.trails(this));
    this.frontDashOnly = this.goldAction && globalThis.DaoBladeGoldBasics?.ember(this);
    this.qingfeng = CONTROLLER.usesQingfeng(this.lab, this.combatVersion);
    this.qingfengFlow=CONTROLLER.usesQingfengFlow(this.lab,this.combatVersion);
    this.qingfengForging=this.lab?.normal_sword_profile===CONTROLLER.qingfengForging.id;
    this.heldSwordGuard=this.lab?.sword_guard_profile===CONTROLLER.heldGuard.id;
    this.swordGuard = CONTROLLER.usesSwordGuard(this.lab, this.combatVersion);
    if (this.swordGuard) this.enemyHitInstances=new WeakSet();
    this.intents={};this.lastActionResult=null;this.regenDelay=0;this.guardNotice="";
    this.openedShortcuts=new Set(this.labTrial?.opened_shortcuts||[]);
    this.breakthrough=this.journey&&Boolean(this.labTrial?.breakthrough);
    this.runUI=this.journey?globalThis.DaoBladeJourneyUI:globalThis.DaoBladeArrayLabUI;
    this.level = this.afang ? this.afang.level : this.swordPractice ? LEVELS.getJourneyDefinition("fire","ridge",2) : this.journey ? LEVELS.getJourneyDefinition(realmKey,this.labTrial.map_id,this.breakthrough?1:this.labTrial.map_version??1,this.labTrial.layout_revision??null) : LEVELS.getDefinition(realmKey);
    this.checkpoint=this.labRun ? this.level.checkpoint||this.level.lab_checkpoint : this.level.checkpoint;
    if(this.labRun && (!this.checkpoint || this.labTrial.realm_id!==realmKey))throw new Error("试炼秘境与地图不匹配");
    this.realm = REALMS[realmKey];
    this.element = ELEMENTS[realmKey];
    this.canvas = options.canvas || $("#game-canvas");
    this.measureCanvas = options.measureCanvas;
    this.ctx = this.canvas.getContext("2d");
    this.ctx.imageSmoothingEnabled = false;
    this.width = 960;
    this.height = 540;
    this.worldWidth = this.level.world.width;
    this.floorY = this.level.world.floor_y;
    this.cameraX = 0;
    this.pause = false;
    this.finished = false;
    this.disposed = false;
    this.defeat = null;
    this.lastTime = performance.now();
    this.elapsed = 0;
    this.screenShake = 0;
    this.hitStop = 0;
    this.presentation = globalThis.DaoBladePresentation?.create() || null;
    const effects = globalThis.DaoBladeFX;
    this.fx = effects ? new effects.Player(effects.sharedAtlases, globalThis.DaoBladeGoldBasics?.clearSkillFx(this)) : null;
    if(this.fx)void this.fx.load();
    this.visualRandom = globalThis.DaoBladePresentation?.random("battle-particles") || (() => .5);
    this.shockwaveAttackId = -1;
    this.keys = new Set();
    this.keyboardKeys = new Set();
    this.touchPointers = new Map();
    this.events = globalThis.DaoBladeBattleEvents?.createChannel() || null;
    this.feedbackLayer = globalThis.DaoBladeCombatFeedback?.createLayer({ enabled: () => feedback.combatText }) || null;
    this.events?.subscribe(event => {
      if(this.palace&&event.type==='enemy_hit'){
        const target=this.enemies.find(e=>e.id===event.target_id);
        if(target){
          const away=target.x+target.w/2>=this.player.x+this.player.w/2?1:-1;
          const center=target.x+target.w/2;
          const x=clamp(event.position[0]+away*42,center-target.w/2-14,center+target.w/2+14);
          this.feedbackLayer?.push({...event,position:[x,Math.min(target.y+16,event.position[1])]});
          return;
        }
      }
      this.feedbackLayer?.push(event);
    });
    this.events?.subscribe(event => this.handleBattleEvent(event));
    this.nextEnemyId = 1;
    this.projectiles = [];
    this.particles = [];
    this.skillEffects = [];
    this.resuming = this.labRun ? Boolean(this.labTrial.checkpoint) : Boolean(!this.practice && this.checkpoint && options.trial?.activated && !options.trial.settled);
    this.trial = !this.practice && !this.labRun && this.checkpoint
      ? (this.resuming ? options.trial : TRIALS.create(options.state || saveData, RULES)) : null;
    this.snapshot = this.lab ? Object.freeze({ruleset_id: "array-lab-v1", rules_version: this.lab.rules_version, stats: RULES.createCombatSnapshot(DEFAULT_STATE()).stats, skill: this.lab.skill}) : this.trial?.snapshot || RULES.createCombatSnapshot(options.state || saveData);
    this.stats = this.snapshot.stats;
    if(this.journey){
      this.stats=JSON.parse(JSON.stringify(this.stats));
      const minds=this.lab.minds;
      if(minds.includes("qian"))this.stats.attack+=1+this.journeyMindLevel("qian");
      if(minds.includes("dui"))this.stats.qiRegen+=.5+.5*this.journeyMindLevel("dui");
      if(minds.includes("xun"))this.stats.speed+=8+4*this.journeyMindLevel("xun");
      if(minds.includes("gen"))this.stats.defense+=1+this.journeyMindLevel("gen");
      if(minds.includes("kun"))this.stats.hpMax+=10+5*this.journeyMindLevel("kun");
      this.stats.speed*=1+(this.lab.training?.step||0)*.02;
      this.stats.hpMax+=(this.lab.training?.guard||0)*5;
    }
    this.slashBonus = 0;
    this.swordQiCost = 20;
    if (this.cultivation) {
      const combined = key => (this.lab.bead_stats?.[key] ?? 0) + (this.lab.palace_stats?.[key] ?? 0);
      this.stats.hpMax += combined("max_hp");
      this.stats.qiMax += combined("max_qi");
      this.stats.qiRegen += combined("qi_regen");
      this.stats.defense += combined("defense");
      this.stats.speed += combined("move_speed");
      this.slashBonus = combined("slash_damage");
      this.swordQiCost = Math.max(1, 20 - combined("qi_cast_discount"));
    }
    this.worldArtAssets = this.afang ? null : globalThis.DaoBladeWorldAssets?.shared || null;
    this.enemyArt = !this.afang && globalThis.DaoBladeEnemyArt ? new globalThis.DaoBladeEnemyArt.Renderer(this.worldArtAssets) : null;
    this.sceneArt = !this.afang && globalThis.DaoBladeSceneArt ? new globalThis.DaoBladeSceneArt.Renderer(this.worldArtAssets) : null;
    this.worldArtReady = this.worldArtAssets?.loadRealm(realmKey, this.level.id);
    this.characterArt = globalThis.DaoBladeCharacterArt?.renderer || null;
    if (this.characterArt) void this.characterArt.load();
    this.player = this.makePlayer();
    if(this.bladeTrails) globalThis.DaoBladeTrails.reset(this);
    this.platforms = this.afang ? this.afang.platforms() : this.level.platforms.map(platform => ({ ...platform }));
    this.altars = this.practice ? [] : this.level.altars.map(altar => {
      const anchor = this.level.anchors[altar.anchor_id];
      return { id: altar.id, x: anchor.x, y: anchor.y - 28, taken: this.labRun ? this.labTrial.claimed_altars.includes(altar.id) : this.trial?.claimedAltars.has(altar.id) || false };
    });
    this.hazards = this.practice ? [] : this.level.hazards.map(hazard => ({ ...hazard }));
    if(this.level.version===2)this.syncShortcuts();
    this.hazardTimer = 0;
    this.enemyZones = [];
    this.enemies = this.afang ? [] : this.bossPractice ? this.makeEnemies().filter(e => e.kind === "boss") : this.practice ? [this.enemy("dummy", "试剑木桩", 620, 99999, "dummy")] : this.makeEnemies();
    if(this.breakthrough){this.enemies=this.enemies.filter(e=>e.kind==="boss");this.altars=[];this.hazards=[];}
    if (this.bossPractice||this.breakthrough) { this.player.x = 2600; this.platforms = [this.platforms[0]]; this.cameraX = 2200; }
    else if (!this.afang && this.lab && this.practice) { this.player.x = 240; this.enemies[0].x = 340; }
    if (this.resuming) {
      const anchor = this.level.anchors[this.checkpoint.anchor_id];
      this.player.x = anchor.x; this.player.y = anchor.y - this.player.h;
      for (const enemy of this.enemies) if (this.checkpoint.cleared_ids.includes(enemy.id)) { enemy.dead = true; enemy.hp = 0; }
      this.cameraX = clamp(this.player.x - this.width * .42, 0, this.worldWidth - this.width);
    }
    if(this.combatVersion===3)globalThis.DaoBladeSword.clear(this);
    if(this.afang?.cast)this.palace=new globalThis.AfangChallenge.Run(this);
    this.boundKeyDown = event => this.keyDown(event);
    this.boundKeyUp = event => this.keyUp(event);
    this.boundBlur = () => this.setPause(true);
    this.boundVisibility = () => { if (document.hidden) this.setPause(true); };
    this.boundPointerEnd = event => this.endTouchPointer(event.pointerId,event.type==="pointercancel");
  }

  syncShortcuts() {
    const ids=new Set(this.platforms.map(p=>p.id));
    for(const s of this.level.shortcuts||[])if(this.openedShortcuts.has(s.id)&&!ids.has(s.platform.id))this.platforms.push({...s.platform});
  }

  canExit() {
    return this.level.version===2&&!this.breakthrough&&this.level.required_ids.every(id=>this.enemies.some(e=>e.id===id&&e.dead));
  }

  interactWorld() {
    if(this.level.version!==2||this.breakthrough||this.finished||this.disposed||this.pause||this.labPending||this.labError)return;
    const p=this.player;
    if(p.hurt>0||p.dash>0||p.slash>0||p.qiCast>0||!p.onGround)return;
    if(this.afang){
      if(this.palace?.interact())return;
      this.afang.interact(this);
      return;
    }
    const shortcut=this.level.shortcuts.find(s=>!this.openedShortcuts.has(s.id)&&Math.abs(p.x-s.x)<75&&Math.abs(p.y+p.h-s.y)<45);
    if(shortcut){
      void this.labRecord("shortcut",{shortcut_id:shortcut.id},()=>{
        this.openedShortcuts.add(shortcut.id);this.syncShortcuts();
        showToast("捷径已开启并保存 · 可沿栈桥返回主路");
      });return;
    }
    if(Math.abs(p.x-this.level.exit.x)<90&&Math.abs(p.y+p.h-this.level.exit.y)<20){
      if(this.canExit())void this.finish(true);
      else showToast("出口未开放：先完成主路关键遭遇与首领",true);
    }
  }

  makePlayer() {
    const spawn = this.level.anchors.spawn;
    return { combatVersion:this.combatVersion,goldAction:this.goldAction,heldSwordGuard:this.heldSwordGuard,frontDashOnly:this.frontDashOnly,guardBreak:0, x: spawn.x, y: spawn.y - 70, w: 38, h: 70, vx: 0, vy: 0, face: 1, onGround: true, hp: this.stats.hpMax, qi: this.stats.qiMax, invuln: 0, slash: 0, slashDuration: .28, slashCooldown: 0, qiCast: 0, qiCooldown: 0, skillCooldowns: this.cultivation ? [0, 0, 0, 0] : [0, 0], swordQiCost: this.swordQiCost, swordMomentum: 0, momentumAttackId: -1, attackId: 0, combo: 0, lastSlashAt: -10, blocking: false, guardRecovery: false, blockStarted: -10, parryArmed: 0, parryLock: 0, counterWindow: 0, counterAttack: false, blockFlash: 0, dash: 0, dashCooldown: 0, dashDirection: 1, dashCharges:CONTROLLER.gold.dashCharges,
      dashRefill:0, dashDuration:.2, dashKind:null, dashTravelled:0, jumpCount: 0, jumpBuffer: 0, coyote: .1, queuedSlash: 0, hurt: 0, shield: 0, shieldTime: 0, flameBuff: 0, healCooldown: 0, animTime: 0 };
  }

  makeEnemies() {
    return this.level.encounters.map(spec => {
      const anchor = this.level.anchors[spec.anchor_id];
      const name = spec.kind === "boss" ? this.realm.boss : this.realm.enemies[spec.name_index];
      const enemy = this.enemy(spec.kind, name, anchor.x, spec.hp, spec.variant);
      enemy.y = anchor.y - enemy.h;
      enemy.spawn_anchor = spec.anchor_id;
      enemy.leash=spec.leash;enemy.optional=Boolean(spec.optional);
      enemy.homeX=anchor.x;enemy.homeY=anchor.y;
      return enemy;
    });
  }

  enemy(kind, name, x, hp, variant = kind) {
    const boss = kind === "boss";
    const height = boss ? 100 : variant === "caster" ? 64 : 62;
    const width = boss ? 66 : variant === "charger" ? 48 : 42;
    return { id: `enemy-${this.nextEnemyId++}`, kind, variant, name, x, y: this.floorY - height, w: width, h: height, hp, maxHp: hp, vx: 0, face: -1, attackCd: .8 + Math.random(), attackState: "idle", attackTimer: 0, attackType: "", attackHit: false, attackDirection: -1, comboStep: 0, hurt: 0, burn: 0, burnTick: 0, slow: 0, chill: 0, seeds: 0, engaged: false, dead: false, lastHit: -1 };
  }

  start() {
    if (this.afang) document.body.classList.add("afang-active");
    $("#retry-result").hidden=false;
    $("#leave-run").textContent=this.journey?"返回新手村（保留剑碑）":this.labRun?"返回阵盘（保留剑碑）":"放弃闯关";
    $("#return-sanctuary").textContent=this.journey?"返回新手村":this.labRun?"返回阵盘":"返回洞府";
    $("#realm-name").textContent = this.journey ? `${this.breakthrough?"筑基突破":"正式征程"} · ${this.element.realm}` : this.labRun ? `阵盘挑战 · ${this.element.realm}` : this.lab ? "阵盘试验 · 离火试招" : this.practice ? "练功场 · 临时试招" : `${this.element.zh} · ${this.element.realm}`;
    $("#objective-text").textContent = this.labRun ? "冻结配珠挑战 · 清除六敌胜利成长；剑碑保存后可续关" : this.lab ? "只读已保存配置 · Q施招，E按方案引爆/回火；无奖励，退出回阵盘" : this.practice ? "木桩会恢复，不结算战利品" : `击败 ${this.realm.enemies.join("、")}与${this.realm.boss}`;
    if (this.bossPractice) {
      $("#realm-name").textContent = `首领演练 · ${this.realm.boss}`;
      $("#objective-text").textContent = "与正式首领相同招式 · 观察预警并反击 · 无奖励，不影响未完成试炼";
      $("#leave-run").textContent = "退出演练回阵盘";
    }
    if(this.afang){
      $("#realm-name").textContent=this.level.title;
      $("#leave-run").textContent="返回新手村";
    }
    if (!this.practice && !this.labRun && !this.resuming) { saveData.active_trial = null; saveData.progress.runs += 1; void saveState(""); }
    renderCheckpointRecovery();
    $("#pause-overlay").classList.add("hidden");
    window.addEventListener("keydown", this.boundKeyDown);
    window.addEventListener("keyup", this.boundKeyUp);
    window.addEventListener("blur", this.boundBlur);
    window.addEventListener("pointerup", this.boundPointerEnd);
    window.addEventListener("pointercancel", this.boundPointerEnd);
    document.addEventListener("visibilitychange", this.boundVisibility);
    this.bindTouch();
    this.updateHud();
    requestAnimationFrame(time => this.loop(time));
  }

  destroy() {
    if(this.afang){
      this.palace?.cleanup();
      this.afang.dispose();
      document.body.classList.remove("afang-active");
      const encounter=$("#afang-encounter");
      if(encounter){encounter.hidden=true;encounter.onclick=null;}
      const button=$("#afang-visual");
      if(button){button.hidden=true;button.disabled=false;button.onclick=null;}
    }
    this.endBattleEvents("abandoned");
    this.feedbackLayer?.clear();
    this.presentation?.clear();
    this.fx?.clear();
    this.enemyArt?.clear();
    this.disposed = true;
    this.finished = true;
    if (this.defeat) { this.defeat.resolve(false); this.defeat = null; }
    window.removeEventListener("keydown", this.boundKeyDown);
    window.removeEventListener("keyup", this.boundKeyUp);
    window.removeEventListener("blur", this.boundBlur);
    window.removeEventListener("pointerup", this.boundPointerEnd);
    window.removeEventListener("pointercancel", this.boundPointerEnd);
    document.removeEventListener("visibilitychange", this.boundVisibility);
    if(globalThis.DaoBladeGoldBasics?.mode(this)) globalThis.DaoBladeGoldBasics.cancel(this,"end");
    this.clearInput();
    $("#pause-overlay").classList.add("hidden");
  }

  emitBattleEvent(type, data = {}) {
    if(this.palace&&type==="player_hurt")this.palace.hits++;
    if(this.palace&&type==="player_parried"){
      this.palace.parries++;this.palace.audit.perfect++;this.palace.score?.cue('parry');
    }
    if(this.palace&&type==="player_blocked")this.palace.audit.blocks++;
    const p = this.player;
    return this.events?.emit({ type, time: this.elapsed, source_id: "player", element: this.stats.primary,
      position: [p.x + p.w / 2, p.y + p.h / 2], ...data });
  }

  handleBattleEvent(event) {
    const direction=event.type==="enemy_hit"?Math.sign(event.position[0]-this.player.x-this.player.w/2)||this.player.face:-this.player.face;
    const effect=this.presentation?.push(event,direction);
    if(feedback.particles!==false)this.fx?.push(event, this.frontDashOnly,
      Boolean(event.type==="enemy_hit" && event.action_id==="slash" && this.player.qingfengStrike?.flow),this.qingfengForging);
    if(effect?.stop)this.hitStop=Math.max(this.hitStop,Math.min(.06,effect.stop));
    if (event.type === "battle_ended") battleAudio?.stop();
    else playBattleSound(event);
  }

  endBattleEvents(outcome) {
    this.woodMarks?.clear();
    this.burningBranches?.clear();
    if (!this.events || this.events.closed || this.eventsEnding) return;
    this.eventsEnding = true;
    try { this.emitBattleEvent("battle_ended", { action_id: "battle", phase: "complete", outcome }); }
    finally { this.events.close(); this.eventsEnding = false; }
  }

  clearInput(preserveArray=false) {
    if(this.combatVersion===3)globalThis.DaoBladeSword.cancel(this,preserveArray);
    if(this.bladeTrails) globalThis.DaoBladeTrails.cancel(this,"input");
    this.intents={};
    CONTROLLER.clearQingfengChain(this);
    if (this.player.qingfengStrike) this.player.qingfengStrike.linkPose=false;
    this.goldFollow=null; this.goldQiRequest=null; this.goldShot=null;
    this.dashGhosts=[]; this.player.dashFollowAllowed=false;
    this.skillInput=null; this.guardInput=0;
    const pointers = [...this.touchPointers];
    this.touchPointers.clear(); this.keyboardKeys.clear(); this.keys.clear();
    for (const [id, { button }] of pointers) this.releaseTouchCapture(button, id);
    const guard=this.player.guardAction;
    if (guard) {
      delete guard.backstep;
      delete guard.frontDash;
    }
    this.releaseHeldGuard();
    this.player.guardRecovery = false; this.player.blocking = this.player.guardAction?.kind==="ready"; this.player.parryArmed = 0; this.player.queuedSlash = 0; this.player.jumpBuffer = 0;
  }

  releaseTouchCapture(button, id) {
    try { if (button.hasPointerCapture?.(id)) button.releasePointerCapture(id); }
    catch (_) { /* 浏览器可能已自动释放；输入来源已先清理。 */ }
  }

  endTouchPointer(id,cancelled=false) {
    const pointer = this.touchPointers.get(id);
    if (!pointer) return;
    this.touchPointers.delete(id);
    const { action, button } = pointer;
    if (cancelled && action==="dash" && this.frontDashOnly) {
      const guard=this.player.guardAction;
      if (guard?.frontDash?.pointerId===id) delete guard.frontDash;
      if (this.intents.dash?.frontDash?.pointerId===id) delete this.intents.dash;
    }
    if (!this.keyboardKeys.has(action) && ![...this.touchPointers.values()].some(item => item.action === action)) this.keys.delete(action);
    if (this.combatV2 && action === "jump" && !this.keys.has("jump") && !this.player.basicAction) CONTROLLER.releaseJump(this.player);
    if(this.bladeTrails && action==="qi" && cancelled){
      if(this.intents.qi?.pointerId===id)delete this.intents.qi;
      if(this.trailQi.pose?.pointerId===id)globalThis.DaoBladeTrails.cancel(this,"input");
    }
    if(!this.bladeTrails&&this.combatVersion===3&&action==="qi"&&!this.keys.has("qi")){
      if(cancelled){this.goldQiRequest=null;this.goldShot=null;delete this.intents.qi;if(this.swordCharge)globalThis.DaoBladeSword.cancel(this);}
      else this.releaseSwordInput();
    }
    if(action==="block" && !this.keys.has("block"))this.releaseHeldGuard();
    if (!this.swordGuard && action === "block" && !this.keys.has("block")) {
      this.player.blocking = false; this.player.guardRecovery = false; this.guardInput = 0;
    }
    this.releaseTouchCapture(button, id);
  }

  quit() {
    if(this.afang){
      this.destroy();
      activeGame=null;
      showPanel("sanctuary",{refreshJourney:false});
      return;
    }
    const target = this.journey ? "sanctuary" : this.lab || this.bossPractice ? "arraylab" : this.practice ? "cultivation" : "realms";
    abandonCheckpoint(this);
    this.destroy();
    activeGame = null;
    showPanel(target);
  }

  setPause(value) {
    if ((this.finished && !this.defeat) || (!value && (this.labPending||this.labError))) return;
    this.pause = value;
    if (value) {battleAudio?.stop();this.palace?.score?.stop()}
    this.lastTime = performance.now();
    this.clearInput(true);
    $("#pause-overlay").classList.toggle("hidden", !value);
  }

  keyDown(event) {
    if (!this.swordPractice && document.querySelector("dialog[open]")?.open) return;
    const action = actionForCode(event.code);
    if (action==="dash_back" && this.frontDashOnly) return;
    if (action) event.preventDefault();
    if (event.repeat) return;
    if (action === "pause") return this.setPause(!this.pause);
    if (this.finished || this.pause || this.labPending || this.labError || !action) return;
    if (((this.frontDashOnly && action==="dash") || (this.bladeTrails && action==="qi") || (this.swordGuard && action==="block") || (action==="ultimate" && globalThis.DaoBladeSword.usesV1(this)) ||
        (CONTROLLER.skillActions.includes(action) && globalThis.DaoBladeGoldBasics?.mode(this)))
        && this.keys.has(action)) return;
    if (this.afang && action==="interact" && this.keys.has(action)) return;
    this.keyboardKeys.add(action);
    this.keys.add(action);
    this.performAction(action);
  }

  keyUp(event) {
    const action = actionForCode(event.code);
    if (action) {
      this.keyboardKeys.delete(action);
      if (![...this.touchPointers.values()].some(pointer => pointer.action === action)) this.keys.delete(action);
    }
    if (this.combatV2 && action === "jump" && !this.keys.has("jump") && !this.player.basicAction) CONTROLLER.releaseJump(this.player);
    if(!this.bladeTrails&&this.combatVersion===3&&action==="qi"&&!this.keys.has("qi"))this.releaseSwordInput();
    if(action==="block" && !this.keys.has("block"))this.releaseHeldGuard();
    if (!this.swordGuard && action === "block" && !this.keys.has("block")) {
      this.player.blocking = false; this.player.guardRecovery = false; this.guardInput = 0;
    }
  }

  performAction(action, pointerId) {
    if (this.disposed || this.finished || this.pause || this.labPending || this.labError) return;
    if(this.combatV2){
      if(action==="ultimate" && globalThis.DaoBladeSword.requestRecall(this)) return;
      if(action==="jump" && (this.swordCast?.array || this.swordArray || this.player.basicAction)) return;
      if(action==="interact"){if(!this.swordPractice)this.interactWorld();return;}
      if(!this.bladeTrails&&this.combatVersion===3&&action==="qi"){this.pressSwordInput();return;}
      if(action==="jump"&&!this.player.guardAction&&this.keys.has("down")&&CONTROLLER.drop(this.player,this.platforms))return;
      this.lastActionResult=CONTROLLER.enqueue(this,action,pointerId);
      return;
    }
    if(["slash","qi","block","dash"].includes(action))this.skillInput=null;
    if(["slash","qi","dao","dao2","dash"].includes(action)){this.player.guardRecovery=false;this.guardInput=0;}
    if (action === "jump") this.jump();
    else if (action === "slash") this.slash();
    else if (action === "block") this.beginBlock();
    else if (action === "qi") this.swordQi();
    else if (action === "dao") this.requestDaoSkill(0);
    else if (action === "dao2") this.requestDaoSkill(1);
    else if (action === "dash") this.dash();
  }

  bindTouch() {
    $$('[data-touch]').forEach(button => {
      if(button.dataset.touch==="dash_back") button.hidden=!this.goldAction || this.frontDashOnly;
      if(button.dataset.touch==="dash") button.textContent=this.goldAction?"前闪":"闪";
      button.onpointerdown = event => {
        event.preventDefault();
        const action = button.dataset.touch;
        if(action==="dash_back" && this.frontDashOnly)return;
        if (this.finished || this.disposed || this.pause || this.labPending || this.labError || (event.button !== undefined && event.button !== 0)) return;
        if (this.afang && action==="interact" && this.keys.has(action)) return;
        this.endTouchPointer(event.pointerId,true);
        this.touchPointers.set(event.pointerId, { action, button });
        try { button.setPointerCapture?.(event.pointerId); }
        catch (_) { /* 显式捕获不可用时由窗口pointerup/cancel兜底。 */ }
        if (((this.frontDashOnly && action==="dash") || (this.bladeTrails && action==="qi") || (this.swordGuard && action==="block") || (action==="ultimate" && globalThis.DaoBladeSword.usesV1(this)) ||
        (CONTROLLER.skillActions.includes(action) && globalThis.DaoBladeGoldBasics?.mode(this)))
            && this.keys.has(action)) return;
        this.keys.add(action);
        this.performAction(action,event.pointerId);
      };
      button.onpointerup = button.onpointercancel = button.onlostpointercapture = event => this.endTouchPointer(event.pointerId,event.type!=="pointerup");
    });
  }

  jump() {
    this.player.jumpBuffer = .14;
    this.tryJump();
  }

  tryJump() {
    const p = this.player;
    const first = p.onGround || p.coyote > 0;
    if (!p.jumpBuffer || p.basicAction || p.guardAction || p.dash > 0 || p.hurt > 0 || (p.guardBreak||0)>0 || (!first && (this.stats.mastery.xun < 1 || p.jumpCount >= 2))) return;
    p.vy = -(this.combatV2?CONTROLLER.config.jumpSpeed:500); p.onGround = false; p.coyote = 0; p.jumpCount = first ? 1 : p.jumpCount + 1; p.jumpBuffer = 0;
    if(this.combatV2&&p.jumpReleased)CONTROLLER.releaseJump(p);
    this.burst(p.x + 16, p.y + p.h, "#dbe8ed", 7);
  }

  slash() {
    const p = this.player;
    if (p.dash > 0 || p.hurt > 0 || p.qiCast > 0) return;
    if (p.slashCooldown > 0 || p.slash > 0) { p.queuedSlash = .2; return; }
    this.beginSlash();
  }

  slashBaseDamage() {
    return (this.stats.attack + (this.slashBonus ?? 0)) * (1 + (this.stats.affixes.attack || 0)/100)
      * (this.journey ? 1 + (this.lab.training?.sword || 0)*.03 : 1);
  }

  beginSlash(link=null) {
    const p = this.player;
    const front = this.goldAction && this.goldFollow?.kind === "front" &&
      !this.keys.has("down") && !(p.counterWindow > 0);
    const directionAtDash = this.goldFollow?.facing;
    this.goldFollow = null;
    p.slashVariant = front ? "front_follow" : null;
    const groundForm=this.qingfeng && p.onGround && !(p.counterWindow>0) && !this.keys.has("down");
    const fold = groundForm ? globalThis.DaoBladeGoldBasics?.follow(this) : null;
    if (fold) p.slashVariant = "swallow_follow";
    if(front && !fold) p.face=directionAtDash;
    else if(this.combatV2){
      const direction=Number(this.keys.has("right"))-Number(this.keys.has("left"));
      if(direction)p.face=direction;
    }
    p.blocking = false; p.parryArmed = 0;
    p.counterAttack = p.counterWindow > 0;
    p.counterWindow = 0;
    let form=null;
    p.qingfengStrike=null;
    if (groundForm) {
      p.combo=!fold && !front && link && link===this.qingfengChain ? link.stage+1 : 1;
      form=fold?.form ?? (this.qingfengForging?CONTROLLER.qingfengForging:this.qingfengFlow?CONTROLLER.qingfengFlow:CONTROLLER.qingfeng).forms[p.combo-1];
      if (form.finisher && !this.qingfengForging && globalThis.DaoBladeGoldBasics?.trails(this))
        form = {...form,windup:.210};
      p.slashDuration=form.windup+form.active+form.recovery;
      p.slash=p.slashCooldown=p.slashDuration;
      p.lastSlashAt=-10;
      p.qingfengStrike={stage:p.combo, facing:p.face, hits:new Set(), linkPose:null,
        resumedFromReady:p.combo>1 && (link.strike.linkPose===false ||
          this.qingfengFlow && p.face!==link.strike.facing),
        flow:this.qingfengFlow&&!fold, forging:this.qingfengForging&&!fold, form, ...(fold && {foldId:fold.id})};
      this.qingfengChain=form.finisher ? null : {
        stage:p.combo, strike:p.qingfengStrike, until:this.elapsed+p.slashDuration+CONTROLLER.qingfeng.linger,
      };
    }else{
      CONTROLLER.clearQingfengChain(this);
      p.combo = !front && this.elapsed - p.lastSlashAt < .68 ? p.combo % 3 + 1 : 1;
      p.lastSlashAt = this.elapsed;
      p.slashDuration = this.combatV2?CONTROLLER.config.slash[p.combo-1].duration:p.combo === 3 ? .36 : .28;
      p.slash = p.slashDuration;
      p.slashCooldown = (this.combatV2?CONTROLLER.config.slash[p.combo-1].cooldown:p.combo === 3 ? .47 : .32) * this.stats.cooldown;
    }
    p.queuedSlash = 0;
    if(this.combatVersion===3)globalThis.DaoBladeSword.beginStrike(this);
    p.attackId += 1;
    this.emitBattleEvent("slash_started", { action_id:"slash", attack_id:p.attackId, combo:p.combo,
      phase:"windup", outcome:p.slashVariant, ...(form && {sword_form:form.id,finisher:Boolean(form.finisher)}) });
    p.vx += p.face * (form?.push ?? (p.combo === 3 ? 105 : 48));
    if (!p.qingfengStrike?.flow)
      this.burst(p.x + p.w / 2 + p.face * 28, p.y + 34, elementColor(this.stats.primary), p.counterAttack ? 14 : 5);
  }

  blockInputBlocked() {
    const p = this.player;
    if(this.combatV2)return CONTROLLER.permit(p,"block").status!=="accepted";
    return p.dash > 0 || p.hurt > 0 || p.qiCast > 0 || p.slash > .12 || (p.slash > 0 && p.combo === 3);
  }

  beginBlock(ordinary = false, requestedAt = this.elapsed) {
    const p = this.player;
    if (this.blockInputBlocked()) {
      if (!ordinary && this.keys.has("block")) this.guardInput = 1;
      return;
    }
    this.guardInput = 0;
    p.guardRecovery = false; p.slash = 0; p.queuedSlash = 0; p.blocking = true; p.blockStarted = this.elapsed;
    if (this.swordGuard) {
      p.face=Number(this.keys.has("right"))-Number(this.keys.has("left")) || p.face;
      p.guardAction={kind:"ready",facing:p.face,started:p.animTime-(this.elapsed-requestedAt),duration:CONTROLLER.swordGuard.window, ordinary:Boolean(ordinary)};
      p.jumpBuffer=0;
      return;
    }
    p.parryArmed = ordinary ? 0 : p.parryLock <= 0 ? .22 : 0;
    if (!ordinary) p.parryLock = .5;
  }

  releaseHeldGuard() {
    if(!this.heldSwordGuard)return;
    delete this.intents.block;
    if(this.player.guardAction?.kind==="ready"){
      this.player.guardAction=null;
      this.player.blocking=false;
    }
  }

  flushGuardInput() {
    if (!this.guardInput) return;
    // A held guard is current intent, not a delayed one-shot skill request.
    if (!this.keys.has("block")) { this.guardInput = 0; return; }
    if (this.guardInput && !this.blockInputBlocked()) this.beginBlock(true);
  }

  updateSwordGuard() {
    const p=this.player, action=p.guardAction, rule=CONTROLLER.swordGuard;
    if (!action || (this.heldSwordGuard && action.kind==="ready" && this.keys.has("block"))) return;
    if (p.animTime-action.started < action.duration-1e-8) return;
    if(this.heldSwordGuard && action.kind==="stagger" && this.tryGuardBackstep())return;
    p.guardAction=!this.heldSwordGuard && action.kind==="ready" ? {kind:"miss",facing:action.facing,
      started:action.started+rule.window,duration:rule.miss} : null;
    p.blocking=false;
  }

  updateGuardFollowup() {
    const p=this.player, action=p.guardAction, rule=this.heldSwordGuard?CONTROLLER.heldGuard:CONTROLLER.swordGuard;
    if (!action) return;
    const age=p.animTime-action.started;
    if (action.kind==="stagger") this.tryGuardBackstep();
    else if (action.kind==="riposte" && !action.hit && age>=rule.riposte.windup-1e-8 && age<rule.riposte.windup+rule.riposte.active-1e-8) {
      if (!this.enemies.includes(action.target)) return;
      const contact=CONTROLLER.riposteContact(p,this.platforms,action.target,action.facing);
      if (!contact) return;
      action.hit=true;
      this.hitEnemy(contact.enemy,this.slashBaseDamage()*rule.riposte.multiplier,false,false,"sword_riposte","metal",false,contact.position);
    }
  }

  tryGuardBackstep() {
    const p=this.player, action=p.guardAction;
    if (action?.kind!=="stagger" || !(this.frontDashOnly ? action.frontDash : action.backstep) || p.hp<=0 || p.hurt>0 || p.dashCharges<=0 ||
        p.animTime-action.started<(this.heldSwordGuard?CONTROLLER.heldGuard.stagger:2*CONTROLLER.swordGuard.retreatStep)-1e-8) return;
    p.guardAction=null;
    p.face=action.facing;
    if(this.frontDashOnly) this.dash("front", action.frontDash.face);
    else this.dash("back");
    return true;
  }

  dash(kind = "front", face) {
    const p = this.player;
    if(this.combatV2&&CONTROLLER.permit(p,kind==="back"?"dash_back":"dash").status!=="accepted")return;
    if(this.goldAction){
      if(this.frontDashOnly) p.face=face ?? (Number(this.keys.has("right"))-Number(this.keys.has("left")) || p.face);
      if(p.dashCharges===CONTROLLER.gold.dashCharges)p.dashRefill=CONTROLLER.gold.dashRecovery;
      p.dashCharges--;
      p.blocking=false; p.parryArmed=0; p.slash=0; p.queuedSlash=0; p.lastSlashAt=-10;
      p.dashKind=kind; p.dashDirection=kind==="back"?-p.face:p.face;
      p.dash=p.dashDuration=CONTROLLER.gold.dashDuration;
      p.dashTravelled=0; p.dashFollowAllowed=true; p.nextDashGhost=12; p.dashGhostCount=0; p.vy=Math.min(0,p.vy);
      this.emitBattleEvent("skill_detail",{action_id:"dash_"+kind,outcome:"started",amount:p.dashCharges});
      return;
    }
    if (p.dashCooldown > 0 || p.dash > 0 || p.hurt > 0 || p.qiCast > 0 || (p.slash > 0 && (p.combo === 3 || p.slash > .12))) return;
    p.blocking = false; p.parryArmed = 0; p.slash = 0; p.queuedSlash = 0;
    p.dash = .2; p.dashCooldown = .88; p.dashDirection = (this.keys.has("right") ? 1 : 0) - (this.keys.has("left") ? 1 : 0) || p.face;
    p.face = p.dashDirection; p.vy = Math.min(0, p.vy);
    this.burst(p.x + p.w / 2, p.y + p.h / 2, elementColor(this.stats.primary), 9);
  }

  finishGoldDashStep(player, distance, dt) {
    const p = player;
    p.dashTravelled += distance;
    p.dash=Math.max(0,p.dash-dt);
    if(p.dash<=1e-8) {
      if(p.dashFollowAllowed)
        this.goldFollow={kind:p.dashKind,facing:p.face,expires:this.elapsed+CONTROLLER.gold.followWindow};
      p.dash=0; p.vx=0;
      this.emitBattleEvent("skill_detail",{action_id:"dash_"+p.dashKind,outcome:"completed",amount:p.dashTravelled});
    }
    if (distance > 0 && p.dashTravelled >= p.nextDashGhost && p.dashGhostCount < 3) {
      p.dashGhostCount++; p.nextDashGhost += 36;
      if(feedback.particles!==false && !window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
        const state=globalThis.DaoBladeActions?.createActionState({...p,dash:Math.max(p.dash,.001)});
        if(state) {
          this.dashGhosts=(this.dashGhosts||[]).filter(ghost=>ghost.expires>this.elapsed).slice(-5);
          this.dashGhosts.push({state,expires:this.elapsed+.12});
        }
      }
    }
  }

  pressSwordInput() {
    const p=this.player;
    if(!this.frontDashOnly && this.goldAction && p.dashFollowAllowed && p.dash>0 && p.dashKind==="back" && p.dash<=CONTROLLER.gold.prebuffer+1e-8) {
      this.goldQiRequest ??= {released:false};
      return;
    }
    const follow=!this.frontDashOnly && this.goldAction && this.goldFollow?.kind==="back" ? this.goldFollow : null;
    globalThis.DaoBladeSword.charge(this,follow);
    if(this.swordCharge && follow) this.goldFollow=null;
  }

  releaseSwordInput() {
    if(this.goldQiRequest) this.goldQiRequest.released=true;
    else globalThis.DaoBladeSword.release(this);
  }

  beginBufferedGoldQi() {
    const pending = this.goldQiRequest;
    this.goldQiRequest=null;
    if (this.frontDashOnly || this.goldFollow?.kind!=="back") return;
    this.pressSwordInput();
    if(pending.released) this.releaseSwordInput();
  }

  launchGoldQi() {
    const p=this.player, shot=this.goldShot;
    this.goldShot=null;
    if(!shot) return;
    const {charged,follow}=shot, cost=p.swordQiCost+(charged?8:0);
    if(p.qi<cost) return;
    const facing=follow?.facing ?? p.face;
    p.face=facing; p.qi-=cost; p.qiCooldown=.65*this.stats.cooldown;
    p.skillPose=null; p.qiCast=.25; p.castDuration=.25; p.qiVariant=follow?"back_follow":null;
    const width=30, x=p.x+(facing>0 ? p.w : -width);
    this.projectiles.push({type:"goldQi",owner:"player",x,y:p.y+25,w:width,h:20,
      vx:facing*640,vy:0,damage:this.slashBaseDamage()*CONTROLLER.gold.qiScale,remaining:CONTROLLER.gold.qiRange,
      life:1,charged});
    this.emitBattleEvent("skill_detail",{action_id:"gold_qi",outcome:follow?"back_follow":charged?"charged":"tap",amount:cost});
  }

  swordQi() {
    const p = this.player;
    if(this.goldAction) return this.launchGoldQi();
    if (p.qi < (p.swordQiCost??20) || p.qiCooldown > 0 || p.dash > 0 || p.hurt > 0 || p.blocking || p.slash > 0) return;
    const charged=this.combatVersion===3&&this.swordRelease;this.swordRelease=false;
    const cost = (p.swordQiCost??20) + (charged?8:0);
    if(p.qi<cost)return;
    p.qi -= cost; p.qiCooldown = .65 * this.stats.cooldown;
    p.skillPose = null;
    const damage = (charged?1.4:1)*this.stats.attack * (.72 + this.stats.mastery.qian * .12) * (1 + (this.stats.affixes.qiPower || 0) / 100);
    p.qiCast = .25; p.castDuration=.25;
    p.vx -= p.face * 35;
    this.projectiles.push({ type: "swordQi", owner: "player", x: p.x + (p.face > 0 ? p.w : -38), y: p.y + 24, vx: p.face * (this.stats.primary === "earth" ? 430 : 640), vy: 0, w: this.stats.primary === "earth" ? 58 : 48, h: this.stats.primary === "earth" ? 26 : 20, damage, life: 1.8, maxLife: 1.8, pierce: charged?1:(this.stats.primary === "metal" ? 2 : 0) + (this.stats.secondary === "metal" ? 1 : 0) + (this.stats.mastery.qian >= 1 ? 1 : 0), hitIds: new Set(), color: elementColor(this.stats.primary) });
    this.burst(p.x + p.w / 2 + p.face * 32, p.y + 33, "#dff6ff", 12);
  }

  skillInputBlocked(slot) {
    const p=this.player;
    if(this.combatV2)return CONTROLLER.permit(p,"dao").status!=="accepted"||
      (!globalThis.DaoBladeGoldBasics?.recast(this,slot) && p.skillCooldowns[slot]>0);
    return p.slash>0||p.hurt>0||p.qiCast>0||p.dash>0||p.skillCooldowns[slot]>0;
  }

  requestDaoSkill(slot) {
    if(this.disposed||this.finished||this.pause||this.labPending||this.labError)return;
    this.skillInput=null;
    if(this.player.blocking)return;
    this.player.queuedSlash=0;
    if(this.skillInputBlocked(slot)){this.skillInput={slot,remaining:.18};return;}
    this.daoSkill(slot);
  }

  flushSkillInput(dt) {
    const input=this.skillInput;if(!input)return;
    input.remaining=Math.max(0,input.remaining-dt);
    if(input.remaining===0||this.player.blocking){this.skillInput=null;return;}
    if(this.skillInputBlocked(input.slot))return;
    this.skillInput=null;
    // Cost, current build, facing and targets are checked by the real cast, not at keydown.
    this.daoSkill(input.slot);
  }

  journeyMindLevel(id){return this.lab.minds.includes(id)?(this.lab.mind_levels?.[id]||1):0;}

  journeySkill(slot){
    if(this.combatVersion===3)return globalThis.DaoBladeSword.cast(this,slot);
    const skill=this.lab.skills[slot],p=this.player;
    if(!skill)return showToast("此出战宫未连接核心，技能停用",true);
    if(this.pause||this.finished||this.disposed||this.labPending||this.labError||this.skillInputBlocked(slot)||p.blocking||p.qi<skill.cost)return;
    p.qi-=skill.cost;p.skillCooldowns[slot]=skill.cooldown*(this.lab.minds.includes("kan")?(.95-.05*this.journeyMindLevel("kan")):1);p.qiCast=.22;p.castDuration=.22;p.skillPose=skill.id;
    const before=p.x,center=p.x+p.w/2;
    if(skill.id==="xun"){
      if(this.combatV2){const vx=p.vx;p.vx=p.face*180/.008;CONTROLLER.physics(p,this.platforms,.008,this.worldWidth);p.vx=vx;}
      else p.x=clamp(p.x+p.face*180,0,this.worldWidth-p.w);
      p.invuln=Math.max(p.invuln,.2);
    }
    const targets=this.enemies.filter(e=>{
      if(e.dead||Math.abs(e.y+e.h/2-p.y-p.h/2)>105)return false;
      const dx=e.x+e.w/2-center;
      if(skill.id==="xun")return e.x+e.w>=Math.min(before,p.x)&&e.x<=Math.max(before,p.x)+p.w;
      return skill.id==="kun"?Math.abs(dx)<skill.range:dx*p.face>=0&&dx*p.face<=skill.range;
    });
    if(skill.id==="gen"){p.shield=Math.max(p.shield,12);p.shieldTime=3;}
    for(const e of targets){
      this.hitEnemy(e,skill.damage+(this.lab.minds.includes("li")?1+this.journeyMindLevel("li"):0),false,false,"journey_"+skill.id,skill.element);
      if(e.dead)continue;
      if(skill.id==="li"){e.labBurn=3;e.labBurnTick=1;}
      if(skill.id==="kan")e.slow=Math.max(e.slow,e.kind==="boss"?.8:2);
      if(skill.id==="zhen"&&e.kind!=="boss"){e.attackCd=Math.max(e.attackCd,.6);e.attackState="idle";e.attackTimer=0;}
      if(skill.id==="kun")e.x=clamp(e.x+Math.sign(e.x-center)*(e.kind==="boss"?15:70),30,this.worldWidth-80);
    }
    if(skill.id==="dui"&&targets.length)p.qi=Math.min(this.stats.qiMax,p.qi+8);
    showToast(`${slot?"E":"Q"} ${skill.name} · ${skill.element} · ${skill.variant}`);
  }

  arrayLabSkill(slot) {
    const skill = this.lab.skill, p = this.player;
    if (!skill.enabled) return showToast("离火核心未连接，技能暂时停用", true);
    if (slot !== 0 && !skill.burst && !skill.cycle) return showToast("当前方案未启用E变式", true);
    if (this.pause || this.finished || this.disposed || this.labPending || this.labError || p.hurt > 0 || p.slash > 0 || p.qiCast > 0 || p.dash > 0 || p.blocking || p.skillCooldowns[slot] > 0) return;
    const reach = skill.focus ? skill.focus_range : skill.range;
    const targets = this.enemies.filter(e => !e.dead && (e.x + e.w / 2 - p.x - p.w / 2) * p.face >= 0 && (e.x + e.w / 2 - p.x - p.w / 2) * p.face <= reach && Math.abs(e.y + e.h / 2 - p.y - p.h / 2) < 105);
    if (slot === 1 && !targets.some(e => e.labMarks > 0)) return showToast("前方没有可消耗火痕；先用Q留痕", true);
    const cost = slot ? (skill.cycle ? 0 : skill.burst_qi) : skill.qi;
    if (p.qi < cost) return showToast("剑意不足", true);
    p.qi -= cost; p.skillCooldowns[slot] = slot ? (skill.cycle ? skill.cycle_cooldown : skill.burst_cooldown) : skill.cooldown;
    p.qiCast = .22; p.skillPose = "li";
    let returnedMarks=0;
    for (const enemy of targets) {
      if (slot) {
        const marks = enemy.labMarks || 0; if (!marks) continue;
        enemy.labMarks = 0;
        if(skill.cycle){returnedMarks+=marks;continue;}
        this.hitEnemy(enemy, marks * skill.burst_per_mark, false, false, "lab_burst", "fire");
      } else {
        this.hitEnemy(enemy, skill.focus ? skill.focus_damage : skill.cycle ? skill.cycle_damage : skill.damage, false, false, "lab_fire", "fire");
        if (skill.mark) enemy.labMarks = Math.min(skill.max_marks, (enemy.labMarks || 0) + 1);
        if (skill.focus) { enemy.labBurn = skill.burn_seconds; enemy.labBurnTick = 1; }
      }
    }
    if(slot&&skill.cycle){
      p.qi=Math.min(this.stats.qiMax,p.qi+Math.min(skill.cycle_max_qi,returnedMarks*skill.cycle_qi_per_mark));
      p.shield=Math.max(p.shield,Math.min(skill.cycle_max_shield,returnedMarks*skill.cycle_shield_per_mark));
      p.shieldTime=Math.max(p.shieldTime,skill.cycle_shield_seconds);
    }
    this.skillEffects.push({x:p.x+p.w/2+p.face*reach/2,y:p.y+p.h/2,radius:reach/2,kind:"line",color:ELEMENTS.fire.color,life:.38});
    showToast(slot ? (skill.cycle ? "回火 · 收痕回剑意，短时护体" : "离火 · 消耗火痕引爆") : skill.focus ? "离火 · 聚焰持续灼烧" : "离火 · 留痕剑式");
  }

  daoSkill(slot = 0) {
    if (this.journey) return this.journeySkill(slot);
    if (this.lab) return this.arrayLabSkill(slot);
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
    const dt = Math.max(0, Math.min((time - this.lastTime) / 1000, .25));
    this.lastTime = time;
    if (this.defeat) {
      if (!document.hidden && !this.pause) this.advanceDefeat(Math.min(dt,.034));
    } else this.advanceBattleFrame(dt);
    this.enemyArt?.sync(this.enemies,this.elapsed);
    this.draw();
    // 先画出最终倒地帧，再允许结算对话框出现。
    if (this.defeat && this.defeat.elapsed >= this.defeat.duration) {
      this.defeat.resolve(true); this.defeat = null;
    }
    if (!this.disposed && (!this.finished || this.defeat)) requestAnimationFrame(next => this.loop(next));
  }

  advanceBattleFrame(dt) {
    if (document.hidden || this.disposed) return;
    // 实验逐个模拟步处理顿帧，技能在帧内命中后立即冻结余下的步长。
    const maxStep = this.woodFirePrototype || this.qingfeng || this.swordGuard ? 1 / 120 : .034;
    let remaining = dt;
    while (remaining > 0 && !this.finished && !this.pause && !this.labPending && !this.labError) {
      const step = Math.min(maxStep, remaining);
      remaining -= step;
      this.screenShake = Math.max(0, this.screenShake - step);
      this.updateFeedback(step);
      const frozen = Math.min(this.hitStop, step);
      this.hitStop -= frozen;
      if (step > frozen) this.update(step - frozen);
    }
  }

  advanceDefeat(dt) {
    if (!this.defeat) return;
    this.defeat.elapsed = Math.min(this.defeat.duration, this.defeat.elapsed + Math.max(0, dt));
    this.updateFeedback(dt);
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
    if(this.combatVersion===3&&(!Number.isFinite(dt)||dt<=0))return;
    // New runs use bounded 120 Hz policy/physics slices, including direct test calls.
    if(this.combatV2&&dt>1/120+1e-9){
      let left=dt;while(left>1e-9&&!this.finished&&!this.pause&&!this.labPending&&!this.labError){
        const step=Math.min(left,1/120);this.update(step);left-=step;
      }return;
    }
    if(this.pause||this.disposed)return;
    if(this.labPending||this.labError)return;
    if (this.finished) return;
    const p = this.player;
    this.afang?.constrain(p,true);
    if (this.swordGuard) this.tryGuardBackstep();
    const guard=p.guardAction;
    // Complete the actual retreat before the existing dash takes control of movement.
    const toBackstep=guard?.kind==="stagger" && (this.frontDashOnly ? guard.frontDash : guard.backstep) && !p.hurt
      ? guard.started+(this.heldSwordGuard?CONTROLLER.heldGuard.stagger:2*CONTROLLER.swordGuard.retreatStep)-p.animTime : 0;
    if (toBackstep>1e-8 && toBackstep<dt-1e-8) {
      this.update(toBackstep);
      this.update(dt-toBackstep);
      return;
    }
    this.elapsed += dt;
    this.palace?.step(dt);
    if(this.finished)return;
    if (this.woodMarks) {
      for (const deadlines of [this.woodMarks, this.burningBranches]) {
        for (const [id, expiresAt] of deadlines) {
          if (expiresAt - this.elapsed <= 1e-9) deadlines.delete(id);
        }
      }
    }
    // Feedback advances on its own clock in loop(), including hit-stop.
    p.animTime += dt;
    p.invuln = Math.max(0, p.invuln - dt); p.slash = Math.max(0, p.slash - dt); p.slashCooldown = Math.max(0, p.slashCooldown - dt); p.qiCast = Math.max(0, p.qiCast - dt); p.qiCooldown = Math.max(0, p.qiCooldown - dt); p.skillCooldowns = p.skillCooldowns.map(value => Math.max(0, value - dt)); p.blockFlash = Math.max(0, p.blockFlash - dt);
    p.parryArmed = Math.max(0, p.parryArmed - dt); p.parryLock = Math.max(0, p.parryLock - dt);
    if (p.skillGuard > 0) { p.skillGuard = Math.max(0, p.skillGuard - dt); if (p.skillGuard === 0) { p.skillParry = false; if (!this.keys.has("block")) p.blocking = false; } }
    p.counterWindow = Math.max(0, p.counterWindow - dt); p.queuedSlash = Math.max(0, p.queuedSlash - dt);
    p.jumpBuffer = Math.max(0, p.jumpBuffer - dt); p.dashCooldown = Math.max(0, p.dashCooldown - dt);
    if(this.goldAction){
      CONTROLLER.advanceDashCharges(p,dt);
      if(this.goldFollow && this.goldFollow.expires < this.elapsed) this.goldFollow=null;
    }else p.dash = Math.max(0, p.dash - dt);
    if(!p.qiCast)p.qiVariant=null;
    p.hurt = Math.max(0, p.hurt - dt);
    if(this.qingfeng && p.qingfengStrike) {
      const form=CONTROLLER.formFor(p);
      if(p.slash<=1e-8) {
        p.slash=p.slashCooldown=0;
        p.qingfengStrike=null;
      }else if(!form.finisher && p.qingfengStrike.linkPose===null && CONTROLLER.phase(p)==="recovery"){
        const direction=Number(this.keys.has("right"))-Number(this.keys.has("left"));
        p.qingfengStrike.linkPose=Boolean(this.qingfengChain && this.intents.slash?.qingfengLink===this.qingfengChain &&
          (!p.qingfengStrike.flow || !direction || direction===p.qingfengStrike.facing));
      }
    }
    // Only resume a held guard interrupted by damage; never re-arm perfect parry.
    if (p.guardRecovery && p.hurt <= 0) {
      p.guardRecovery = false;
      if (this.keys.has("block") && p.slash <= 0 && p.dash <= 0 && p.qiCast <= 0) { p.blocking = true; p.parryArmed = 0; }
    }
    if(this.combatV2){
      p.guardBreak=Math.max(0,(p.guardBreak||0)-dt);
      this.regenDelay=Math.max(0,this.regenDelay-dt);
      if(this.goldAction && this.goldQiRequest && p.dash<=0) this.beginBufferedGoldQi();
      if (this.swordGuard) this.updateSwordGuard();
      if(this.bladeTrails)globalThis.DaoBladeTrails.tick(this);
      CONTROLLER.consume(this,dt);
      if(this.heldSwordGuard && this.keys.has("block") && !p.guardAction &&
         CONTROLLER.permit(p,"block").status==="accepted")this.beginBlock(true);
      if(this.goldAction && !this.intents.qi && !p.qiCast) this.goldShot=null;
    }else this.flushGuardInput();
    p.shieldTime = Math.max(0, p.shieldTime - dt); if (!p.shieldTime) { p.shield = 0; p.skillShieldCounter = false; }
    p.flameBuff = Math.max(0, p.flameBuff - dt); p.healCooldown = Math.max(0, p.healCooldown - dt);
    p.slowTime = Math.max(0, (p.slowTime || 0) - dt);
    if (!this.combatV2 && p.queuedSlash > 0 && p.slashCooldown <= 0 && p.slash <= 0 && p.dash <= 0 && p.hurt <= 0 && p.qiCast <= 0) this.beginSlash();
    if(this.combatV2&&p.blocking)this.regenDelay=CONTROLLER.config.regenDelay;
    if(!this.combatV2||(!p.blocking&&this.regenDelay<=0))
      p.qi = Math.min(this.stats.qiMax, p.qi + this.stats.qiRegen * dt);
    const move = (this.keys.has("right") ? 1 : 0) - (this.keys.has("left") ? 1 : 0);
    if (move && !p.guardAction && p.dash <= 0 && p.slash <= 0 && p.hurt <= 0 && (!p.blocking||this.combatV2)
        && this.swordCast?.skill.id !== "retreat_slash" && !this.swordCast?.array
        && !(p.qiCast>0&&p.qiVariant==="back_follow")) p.face = move;
    if(!this.combatV2)this.flushSkillInput(dt);
    const basics = globalThis.DaoBladeGoldBasics;
    if (basics?.beforePhysics(this,move,dt)) {
      // Active ground and air skills supply velocity to this same terrain step.
    } else if (this.swordCast?.array || (this.swordCast?.v1 && this.swordCast.skill.retreat_first)) p.vx=0;
    else if (p.guardAction?.kind==="stagger") p.vx=CONTROLLER.staggerVelocity(p.guardAction,p.animTime,dt);
    else if (p.guardAction && p.guardAction.kind!=="ready") p.vx=0;
    else if (p.hurt > 0) p.vx *= Math.pow(.02, dt);
    else if (p.dash > 0) p.vx = p.dashDirection * (this.goldAction ?
      CONTROLLER.gold.dashSpeed * Math.min(1,p.dash/dt) : 570);
    else {
      const speed = this.stats.speed * (p.slowTime > 0 ? .7 : 1) * (this.swordCharge ? .5 : 1);
      const target = p.blocking || p.qiCast > 0 ? move * speed * .35 : move * speed;
      p.vx += (target - p.vx) * Math.min(1, dt * (this.combatV2?(p.onGround?CONTROLLER.config.groundAccel:CONTROLLER.config.airAccel):11));
      if (!move) p.vx *= Math.pow(this.combatV2?CONTROLLER.config.friction:.001, dt);
    }
    p.vy += (this.combatV2?CONTROLLER.config.gravity:1250) * dt;
    const wasGrounded = p.onGround;
    const xBeforeDash=p.x;
    if(this.afang) this.platforms=this.afang.platforms(this);
    if(this.combatV2)CONTROLLER.physics(p,this.platforms,dt,this.worldWidth);
    else {
    p.x = clamp(p.x + p.vx * dt, 0, this.worldWidth - p.w);
    p.y += p.vy * dt;
    p.onGround = false;
    for (const platform of this.platforms) {
      const oldBottom = p.y + p.h - p.vy * dt;
      if (p.vy >= 0 && p.x + p.w > platform.x && p.x < platform.x + platform.w && p.y + p.h >= platform.y && oldBottom <= platform.y + 8) {
        p.y = platform.y - p.h; p.vy = 0; p.onGround = true; p.jumpCount = 0;
      }
    }
    }
    this.afang?.afterMovement(this,xBeforeDash);
    basics?.afterPhysics(this,wasGrounded,xBeforeDash);
    if(this.goldAction && p.dash > 0) this.finishGoldDashStep(p,Math.abs(p.x-xBeforeDash),dt);
    if (this.swordGuard) this.updateGuardFollowup();
    p.coyote = p.onGround ? .11 : wasGrounded && !p.dropPlatform ? .11 : Math.max(0, p.coyote - dt);
    this.tryJump();
    if(this.qingfeng && !p.onGround && this.qingfengChain) CONTROLLER.clearQingfengChain(this);
    this.hazardTimer = Math.max(0, this.hazardTimer - dt);
    if (p.onGround && Math.abs(p.y + p.h - this.floorY) < 1 && this.hazardTimer === 0 && this.hazards.some(h => p.x + p.w > h.x && p.x < h.x + h.w && DaoBladeLevels.hazardState(h, this.elapsed).phase === "active")) {
      this.hazardTimer = 1;
      this.damagePlayer(9, p.x + (p.face > 0 ? 100 : -100),"environment","hazard",{guardable:false});
    }
    if (this.finished) { this.updateHud(); return; }
    this.altars.forEach(altar => {
      if (!altar.taken && this.overlap(p.x, p.y, p.w, p.h, altar.x, altar.y, 28, 28)) {
        if(this.labRun){
          this.labRecord("altar",{altar_id:altar.id},()=>{
            altar.taken=true;this.player.hp=Math.min(this.stats.hpMax,this.player.hp+12);
            this.player.qi=Math.min(this.stats.qiMax,this.player.qi+18);
            showToast("祭坛已保存：恢复气血与剑意，不重复领取");
          });return;
        }
        altar.taken = true;
        this.trial?.claimedAltars.add(altar.id);
        if (this.trial?.activated) this.persistCheckpoint();
        p.hp = Math.min(this.stats.hpMax, p.hp + 12);
        p.qi = Math.min(this.stats.qiMax, p.qi + 18);
        this.burst(altar.x + 14, altar.y + 14, "#dfad4c", 16);
        showToast("发现支路祭坛：恢复气血，通关后额外得珠");
      }
    });
    if(this.labPending)return;
    if (p.y > this.height + 120) this.damagePlayer(30, p.x - 20,"environment","hazard",{guardable:false});
    if (this.finished) { this.updateHud(); return; }
    if (p.y > this.height + 80) { if(p.basicAction) basics?.cancel(this,"no_landing"); p.x = Math.max(40, p.x - 180); this.afang?.constrain(p); p.y = 280; p.vy = 0; }

    const sword = globalThis.DaoBladeSword;
    if(sword?.usesV1(this)){
      // Settle natural ticks before any cast may draw from the future schedule.
      for(const enemy of this.enemies) if(!enemy.dead) this.updateLabBurn(enemy,dt);
    }
    basics?.tick(this);
    if(this.combatVersion===3)sword.tick(this,dt);
    if (p.slash > 0 && !this.swordStrike) {
      const progress = 1 - p.slash / p.slashDuration;
      const active = this.combatV2?CONTROLLER.phase(p)==="active":progress > .18 && progress < .78;
      if (active && p.qingfengStrike) basics?.latch(this);
      const form=CONTROLLER.formFor(p);
      let contacts=[];
      if (active && form) contacts=this.palace?.fire?this.palace.contacts(CONTROLLER,p):CONTROLLER.swordContacts(p,this.platforms,this.enemies);
      else if (active) {
        const range=this.combatV2?CONTROLLER.config.slash[p.combo-1].range:
          (p.combo===3?(this.stats.primary==="metal"?132:104):82)+(this.stats.secondary==="metal"?10:0);
        const left=p.face>0?p.x+p.w-4:p.x-range+4;
        contacts=this.enemies.filter(e=>!e.dead && e.lastHit!==p.attackId &&
          this.overlap(left,p.y+4,range,62,e.x,e.y,e.w,e.h)).map(enemy=>({enemy}));
      }
      const finishingTarget=this.woodFirePrototype?this.burningBranchTarget(contacts.map(hit=>hit.enemy)):null;
      contacts.forEach(({enemy:e,position}) => {
        e.lastHit = p.attackId;
        if(form) p.qingfengStrike.hits.add(e.id);
        const multiplier=form?.multiplier ??
          (this.goldAction && p.combo===3 ? CONTROLLER.gold.finisherScale : [1,1,1.12,1.34][p.combo]);
        let damage = this.slashBaseDamage() * multiplier;
        const crit = Math.random() < this.stats.crit;
        if (crit) damage *= 1.75;
        const slashDamage = damage * (p.counterAttack ? 1.35 : 1) * (p.nextSlashBuff ? 1.35 : 1);
        if(this.cultivation&&p.momentumAttackId!==p.attackId){
          p.momentumAttackId=p.attackId;
          globalThis.DaoBladeSword.gainMomentum(this);
        }
        const strike=p.qingfengStrike;
        const metadata=strike?.forgeId || strike?.foldId ? {
          cast_id:strike.foldId ?? strike.forgeId,
          skill_variant:strike.foldId ? (strike.forgeId ? "forged_swallow" : "swallow_follow") : "forge_edge",
          ...(strike.forgeFireShare ? {element_mix:{metal:1-strike.forgeFireShare,fire:strike.forgeFireShare}} : {}),
        } : null;
        this.hitEnemy(e, slashDamage, crit, false, "slash", form ? "metal" : null, e === finishingTarget, position, metadata);
        p.nextSlashBuff = 0;
        p.qi = Math.min(this.stats.qiMax, p.qi + 3 + (this.stats.secondary === "water" ? 1 : 0));
      });
    }
    if(this.bladeTrails)globalThis.DaoBladeTrails.sample(this);
    const enemyBefore=this.level.version===2?new Map(this.enemies.map(e=>[e.id,{x:e.x,y:e.y}])):null;
    this.updateEnemies(dt);
    if(enemyBefore)this.resolveEnemyTerrain(enemyBefore,dt);
    if (this.finished) { this.updateHud(); return; }
    this.updateEnemyZones(dt);
    if (this.finished) { this.updateHud(); return; }
    this.updateProjectiles(dt);

    this.skillEffects.forEach(effect => { effect.life -= dt; });
    this.skillEffects = this.skillEffects.filter(effect => effect.life > 0);
    const cameraTarget=p.x-this.width*.42+(this.combatV2?p.face*60:0);
    const minCamera=!this.afang&&this.level.version===2&&p.x>=2670?Math.max(0,2670-this.width*.2):0;
    if(this.afang) this.afang.updateCamera(this,dt);
    else this.cameraX += (clamp(cameraTarget,minCamera,this.worldWidth-this.width)-this.cameraX)*Math.min(1,dt*5);
    this.updateCheckpoint();
    this.updateHud();
    if (this.level.version!==2 || this.breakthrough) {
      if ((!this.practice || this.bossPractice) && !this.finished && !this.labPending && this.enemies.every(enemy => enemy.dead)) this.finish(true);
    }
  }

  resolveEnemyTerrain(before,dt){
    const solids=this.platforms.filter(s=>s.collision==="solid");
    for(const e of this.enemies){
      if(e.dead||e.kind==="dummy"||e.swordLift||e.slamLift||e.slamStep===this.elapsed)continue;
      const old=before.get(e.id);
      if(e.leash){e.x=clamp(e.x,e.leash.min,e.leash.max);e.y=e.homeY-e.h;continue;}
      // Basic ground pursuers can step onto low cover, never phase through walls.
      const under=solids.find(s=>e.x+e.w>s.x&&e.x<s.x+s.w&&s.h<=48);
      const support=under?under.y:this.floorY;
      if(under&&old.y+e.h>=under.y&&old.y+e.h<=this.floorY+1)e.y=under.y-e.h;
      else if(e.y+e.h<support){e.vy=(e.vy||0)+1250*dt;e.y=Math.min(support-e.h,e.y+e.vy*dt);}
      else {e.y=support-e.h;e.vy=0;}
      for(const s of solids.filter(s=>s.h>48)){
        const proxy={...e,x:old.x,vx:(e.x-old.x)/dt,vy:0};
        CONTROLLER.physics(proxy,[s],dt,this.worldWidth);e.x=proxy.x;
      }
      if(e.kind==="boss")e.x=clamp(e.x,2700,3030);
    }
  }

  updateLabBurn(enemy,dt) {
    if(this.bladeTrails)globalThis.DaoBladeTrails.burn(this,enemy);
    if(enemy.dead || !(this.lab && enemy.labBurn > 0)) return;
    const active=Math.min(dt,enemy.labBurn);
    enemy.labBurn=Math.max(0,enemy.labBurn-dt);
    enemy.labBurnTick-=active;
    if(enemy.labBurnTick<=.00001){
      enemy.labBurnTick+=1;
      this.hitEnemy(enemy,this.lab.skill.burn_damage,false,true,"lab_burn","fire");
    }
  }

  updateEnemies(dt) {
    const p = this.player;
    for (const enemy of this.enemies) {
      if (this.finished) break;
      if (enemy.dead) continue;
      if(this.level.version===2){
        if(enemy.leash){enemy.x=clamp(enemy.x,enemy.leash.min,enemy.leash.max);if(!enemy.swordLift&&!enemy.slamLift)enemy.y=enemy.homeY-enemy.h;}
        const section=this.level.sections.find(s=>enemy.homeX>=s.x&&enemy.homeX<s.end);
        if(enemy.attackState==="idle"&&!enemy.engaged&&(p.x<(section?.x||0)||enemy.x+enemy.w<this.cameraX+30||enemy.x>this.cameraX+this.width-50))continue;
      }
      if(!globalThis.DaoBladeSword?.usesV1(this)) this.updateLabBurn(enemy,dt);
      if (enemy.kind === "dummy") { enemy.hp = Math.min(enemy.maxHp, enemy.hp + 60 * dt); enemy.hurt = Math.max(0, enemy.hurt - dt); continue; }
      enemy.hurt = Math.max(0, enemy.hurt - dt); enemy.attackCd -= dt; enemy.slow = Math.max(0, enemy.slow - dt);
      if (enemy.slow === 0) enemy.chill = 0;

      if (enemy.burn > 0) { enemy.burn -= dt; enemy.burnTick -= dt; if (enemy.burnTick <= 0) { enemy.burnTick = .55; this.hitEnemy(enemy, 2 + (this.stats.affixes.burn || 0) * .08, false, true, "burn"); } }
      if (enemy.dead || this.finished) continue;
      if (globalThis.DaoBladeGoldBasics?.updateEnemy(this,enemy,dt)) {
        enemy.slamStep = this.elapsed;
        continue;
      }
      if(this.palace){
        if(enemy.rush){
          const dx=Math.sign(enemy.rush)*Math.min(Math.abs(enemy.rush),dt*920);
          enemy.x=clamp(enemy.x+dx,enemy.leash.min,enemy.leash.max);enemy.rush-=dx;
        }
        this.palace.ai(enemy,dt);continue;
      }
      const dx = p.x - enemy.x; const distance = Math.abs(dx); const direction = Math.sign(dx) || 1; const speed = (enemy.kind === "boss" ? 105 : enemy.variant === "stalker" ? 115 : 82) * (enemy.slow > 0 ? .55 : 1);
      if (enemy.attackState === "idle") enemy.face = direction;
      if (this.realmKey === "fire") {
        this.updateFireEnemy(enemy, dt, distance, direction, speed);
        continue;
      }
      if (enemy.kind === "boss") {
        this.updateRealmBoss(enemy, dt, distance, direction, speed);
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
            this.enemyWeaponHit(enemy,attackX,enemy.y+6,reach,enemy.h-10,
              enemy.kind === "boss" ? 23 : enemy.variant === "crusher" ? 17 : 12,enemy.attackType,enemy.guardCost||12);
          }
        } else if (enemy.attackState === "recover" && enemy.attackTimer <= 0) enemy.attackState = "idle";
      } else if (enemy.kind === "ranged") {
        if (distance < 190) enemy.x -= direction * speed * dt;
        else if (distance > 380 && (distance < 660 || enemy.engaged)) enemy.x += direction * speed * dt;
        if (distance < 660 && enemy.attackCd <= 0) this.beginEnemyAttack(enemy, "bolt", .55);
      } else {
        if (distance > 65 && (distance < 525 || enemy.engaged)) enemy.x += direction * speed * dt;
        if (distance < (enemy.kind === "boss" ? 160 : 115) && enemy.attackCd <= 0) {
          const rangedBoss = enemy.kind === "boss" && distance > 110;
          this.beginEnemyAttack(enemy, rangedBoss ? "bolt" : "slash", enemy.variant === "crusher" ? .7 : enemy.kind === "boss" ? .55 : .38);
        }
      }
      enemy.x = clamp(enemy.x, 40, this.worldWidth - 80);
    }
  }

  updateRealmBoss(enemy, dt, distance, direction, speed) {
    const p = this.player;
    const move = enemy.bossMove || { id: "slash", active: .18, recovery: .7, cooldown: .5, reach: 100 };
    if (enemy.attackState !== "idle") {
      enemy.attackTimer -= dt;
      if (enemy.attackState === "windup" && enemy.attackTimer <= 0) {
        enemy.attackState = "strike"; enemy.attackTimer = move.active; enemy.attackHit = false;
        if (move.projectile) {
          const target = enemy.attackTarget;
          this.enemyShot(enemy, enemy.attackDirection, move.id);
          const shot = this.projectiles.at(-1);
          shot.vx = enemy.attackDirection * move.speed;
          shot.vy = target ? clamp((target.y - shot.y) / Math.max(.1, Math.abs(target.x - shot.x) / move.speed), -move.speed, move.speed) : 0;
          shot.slow = move.slow || 0;
          shot.life = shot.maxLife = 4.2;
        } else if (move.id === "vines") {
          const target = enemy.attackTarget || { x: p.x + p.w / 2, foot: p.y + p.h };
          this.enemyZones.push({ source_id: enemy.id, x: target.x - move.radius, y: target.foot, w: move.radius * 2, warning: move.warning, life: .3, hit: false });
        }
      }
      if (enemy.attackState === "strike") {
        if (move.id === "thrust") enemy.x += enemy.attackDirection * move.speed * dt;
        if (!move.projectile && move.id !== "vines" && !enemy.attackHit) {
          const reach = move.reach, x = enemy.attackDirection > 0 ? enemy.x + enemy.w - 5 : enemy.x - reach + 5;
          this.enemyWeaponHit(enemy,x,enemy.y+6,reach,enemy.h-10,23,move.id,move.id==="slam"||move.id==="rock"?20:12);
        }
        if (enemy.attackTimer <= 0) { enemy.attackState = "recover"; enemy.attackTimer = move.recovery; }
      } else if (enemy.attackState === "recover") {
        if (this.realmKey === "metal" && enemy.attackTimer > move.recovery - .2) enemy.x -= enemy.attackDirection * 100 * dt;
        if (enemy.attackTimer <= 0) { enemy.attackState = "idle"; enemy.attackCd = move.cooldown; }
      }
    } else {
      const busy = this.enemies.some(other => other !== enemy && !other.dead && ["windup", "strike"].includes(other.attackState) && Math.abs(other.x - p.x) < 260);
      if (distance > 90 && (distance < 650 || enemy.engaged)) enemy.x += direction * speed * dt;
      if (!busy && enemy.attackCd <= 0 && distance < 650) {
        const moves = this.level.boss_moves;
        // 远处优先有射程的第二招，近身则交替，不站在原地空挥。
        enemy.bossMove = moves[distance > 190 ? 1 : enemy.comboStep++ % moves.length];
        this.beginEnemyAttack(enemy, enemy.bossMove.id, enemy.bossMove.windup);
        enemy.attackTarget = { x: p.x + p.w / 2, y: p.y + p.h / 2, foot: p.y + p.h };
      }
    }
    enemy.x = clamp(enemy.x, 40, this.worldWidth - 80);
  }

  updateEnemyZones(dt) {
    for (const zone of this.enemyZones) {
      if (!this.enemies.some(e => e.id === zone.source_id && !e.dead)) { zone.life = 0; continue; }
      if (zone.warning > 0) { zone.warning = Math.max(0, zone.warning - dt); continue; }
      zone.life = Math.max(0, zone.life - dt);
      const p = this.player;
      if (!zone.hit && p.onGround && Math.abs(p.y + p.h - zone.y) < 12 && p.x + p.w > zone.x && p.x < zone.x + zone.w) {
        zone.hit = true;
        if (this.damagePlayer(14, zone.x + zone.w / 2, zone.source_id, "vines",{guardable:false})) p.slowTime = Math.max(p.slowTime || 0, .7);
      }
    }
    this.enemyZones = this.enemyZones.filter(zone => zone.life > 0);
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
        if (!enemy.attackHit && ["slash", "dash"].includes(enemy.attackType)) {
          this.enemyWeaponHit(enemy,frontX,enemy.y+7,reach,enemy.h-12,
            enemy.kind === "boss" ? 24 : enemy.variant === "charger" ? 16 : 12,enemy.attackType,enemy.guardCost||12);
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
      else if (distance > 430 && (distance < 720 || enemy.engaged)) enemy.x += direction * speed * .65 * dt;
      if (!attackBusy && distance < 720 && enemy.attackCd <= 0) this.beginEnemyAttack(enemy, "fireball", .58);
    } else if (enemy.kind === "boss") {
      if (distance > 115 && (distance < 650 || enemy.engaged)) enemy.x += direction * speed * dt;
      if (!attackBusy && enemy.attackCd <= 0 && distance < 650) {
        enemy.comboStep += 1;
        if (distance < 135) this.beginEnemyAttack(enemy, enemy.comboStep % 3 === 0 ? "dash" : "slash", .38);
        else this.beginEnemyAttack(enemy, enemy.comboStep % 2 ? "wave" : "dash", .52);
      }
    } else {
      const preferred = enemy.variant === "charger" ? 150 : 62;
      if (distance > preferred && (distance < 560 || enemy.engaged)) enemy.x += direction * speed * (enemy.variant === "charger" ? 1.18 : 1) * dt;
      if (!attackBusy && enemy.attackCd <= 0 && distance < (enemy.variant === "charger" ? 245 : 76)) {
        this.beginEnemyAttack(enemy, enemy.variant === "charger" ? "dash" : "slash", enemy.variant === "charger" ? .46 : .3);
      }
    }
    enemy.x = clamp(enemy.x, 40, this.worldWidth - 80);
  }

  beginEnemyAttack(enemy, type, windup) {
    enemy.guardCost=type==="dash"||enemy.variant==="crusher"?20:12;
    enemy.attackType = type;
    enemy.attackState = "windup";
    enemy.attackTimer = windup;
    enemy.attackHit = false;
    enemy.attackDirection = enemy.face;
    if (this.swordGuard) enemy.attackInstance={};
  }

  enemyWeaponHit(enemy,x,y,w,h,amount,actionId,guardCost) {
    const p=this.player;
    if (!this.overlap(x,y,w,h,p.x,p.y,p.w,p.h)) return;
    enemy.attackHit=true;
    const from=-enemy.attackDirection;
    const incoming=this.swordGuard ? {instance:enemy.attackInstance ??= {}, from,
      heavy:CONTROLLER.heavyEnemyAttack(enemy,actionId),
      impact:[from>0 ? p.x+p.w : p.x,(Math.max(y,p.y)+Math.min(y+h,p.y+p.h))/2]} : null;
    this.damagePlayer(amount,enemy.x+enemy.w/2,enemy.id,actionId,{guardable:true,guardCost,incoming});
  }

  enemyShot(enemy, direction, type = "bolt") {
    const wave = type === "wave";
    this.projectiles.push({ type, owner: "enemy", source_id: enemy.id, guardHeavy:this.swordGuard && CONTROLLER.heavyEnemyAttack(enemy,type),
      x: enemy.x + enemy.w / 2, y: wave ? this.floorY - 28 : enemy.y + enemy.h * .35, vx: direction * (wave ? 360 : type === "fireball" ? 285 : 260), vy: type === "fireball" ? -45 : 0, gravity: type === "fireball" ? 95 : 0, w: wave ? 46 : 20, h: wave ? 28 : 18, damage: enemy.kind === "boss" ? 18 : 10, life: wave ? 2.2 : 3, maxLife: wave ? 2.2 : 3, color: this.element.color });
  }

  updateGoldQi(shot,dt) {
    const travel=Math.sign(shot.vx)*Math.min(shot.remaining,Math.abs(shot.vx)*dt);
    const walls=this.platforms.filter(platform=>["solid","floor"].includes(platform.collision));
    const contact=CONTROLLER.firstContact(shot,travel,walls,this.enemies);
    shot.x+=contact ? Math.sign(shot.vx)*contact.offset : travel;
    shot.remaining-=Math.abs(travel);
    if(!contact) {
      if(shot.remaining<=1e-8) shot.life=0;
      return;
    }
    shot.life=0;
    if(this.bladeTrails && Number.isInteger(shot.stage)){
      globalThis.DaoBladeTrails.impact(this,shot,contact);
      return;
    }
    if(contact.wall) return;
    const enemy=contact.object;
    globalThis.DaoBladeSword.gainMomentum(this);
    this.hitEnemy(enemy,shot.damage,false,false,"gold_qi","metal");
    if(enemy.dead) return;
    enemy.goldVulnerableUntil=this.elapsed+CONTROLLER.gold.vulnerability;
    this.emitBattleEvent("skill_detail",{action_id:"gold_qi",target_id:enemy.id,outcome:"vulnerable",
      amount:CONTROLLER.gold.vulnerability,position:[enemy.x+enemy.w/2,enemy.y]});
    if(shot.charged) {
      CONTROLLER.applyGoldBurn(enemy,CONTROLLER.gold.burnDuration);
      this.emitBattleEvent("skill_detail",{action_id:"gold_qi",target_id:enemy.id,outcome:"ignited",
        amount:CONTROLLER.gold.burnDuration,position:[enemy.x+enemy.w/2,enemy.y]});
    }
  }

  updateProjectiles(dt) {
    for (const shot of this.projectiles) {
      if (this.finished) break;
      if(shot.type==="goldQi") {
        this.updateGoldQi(shot,dt);
        continue;
      }
      shot.vy += (shot.gravity || 0) * dt;
      const oldShotX=shot.x;
      shot.x += shot.vx * dt; shot.y += shot.vy * dt; shot.life -= dt;
      if(this.level.version===2&&this.platforms.some(s=>(s.collision==="solid"||s.collision==="floor")&&shot.y<s.y+s.h&&shot.y+shot.h>s.y&&Math.min(oldShotX,shot.x)<s.x+s.w&&Math.max(oldShotX,shot.x)+shot.w>s.x)){shot.life=0;continue;}
      if (shot.owner === "player") {
        for (const enemy of this.enemies) {
          if (!enemy.dead && !shot.hitIds.has(enemy) && this.overlap(shot.x, shot.y, shot.w, shot.h, enemy.x, enemy.y, enemy.w, enemy.h)) {
            if(this.cultivation&&shot.hitIds.size===0)globalThis.DaoBladeSword.gainMomentum(this);
            shot.hitIds.add(enemy);
            this.hitEnemy(enemy, shot.damage, false, false, "qi");
            if (this.stats.primary === "fire") {
              this.enemies.filter(other => other !== enemy && !other.dead && Math.abs(other.x - enemy.x) < 72 && Math.abs(other.y - enemy.y) < 65).slice(0, 3).forEach(other => this.hitEnemy(other, shot.damage * .28, false, false, "burst"));
              this.burst(enemy.x, enemy.y, "#ffb15b", 12);
            }
            shot.pierce -= 1; if (shot.pierce < 0) { shot.life = 0; break; }
          }
        }
      } else if (this.overlap(shot.x, shot.y, shot.w, shot.h, this.player.x, this.player.y, this.player.w, this.player.h)) {
        const incoming=this.swordGuard ? {instance:shot,from:-Math.sign(shot.vx),heavy:shot.guardHeavy,
          impact:[shot.vx>0 ? shot.x+shot.w : shot.x,shot.y+shot.h/2]} : null;
        const hit = this.damagePlayer(shot.damage, shot.x + shot.w / 2, shot.source_id || "enemy-projectile", shot.type,
          incoming ? {guardable:true,incoming} : undefined);
        if (hit && (shot.slow || this.realmKey === "water")) this.player.slowTime = Math.max(this.player.slowTime || 0, shot.slow || 1.2);
        shot.life = 0;
      }
    }
    this.projectiles = this.projectiles.filter(shot => shot.life > 0 && shot.x > -100 && shot.x < this.worldWidth + 100);
  }

  burningBranchTarget(targets) {
    const p = this.player;
    if (!this.burningBranches?.size || p.combo !== 3 || p.counterAttack || this.burningBranchAttackId === p.attackId) return null;
    let closest = null, shortest = Infinity;
    for (const enemy of targets) {
      if (!this.burningBranches.has(enemy.id)) continue;
      const dx = enemy.x + enemy.w / 2 - p.x - p.w / 2;
      const dy = enemy.y + enemy.h / 2 - p.y - p.h / 2;
      const distance = dx * dx + dy * dy;
      if (distance < shortest || (distance === shortest && enemy.id < closest.id)) {
        closest = enemy;
        shortest = distance;
      }
    }
    return closest;
  }

  hitEnemy(enemy, damage, crit=false, dot=false, kind="skill", skillElement=null, finishBurningBranch=false, contact=null, metadata=null) {
    if (this.finished || enemy.dead || this.palace?.scene==="lesson" || (this.palace?.scene && this.palace.boss===enemy)) return;
    const p = this.player;
    if (!dot&&!this.cultivation) {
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
    if(this.journey&&!dot&&kind==="slash"&&(this.lab.minds.includes("zhen")||this.cultivation&&this.lab.palace==="zhen"))enemy.x=clamp(enemy.x+p.face*(enemy.kind==="boss"?1+(this.cultivation?1:this.journeyMindLevel("zhen")):6+4*(this.cultivation?1:this.journeyMindLevel("zhen"))),40,this.worldWidth-80);
    const form=kind==="slash" && contact ? CONTROLLER.formFor(p) : null;
    const finisher=kind==="slash" && (form ? Boolean(form.finisher) : this.goldAction && p.combo===3);
    const lightWave = kind==="gold_qi";
    if(this.bladeTrails)damage*=globalThis.DaoBladeTrails.bonus(this,enemy,kind,dot,damage);
    const markUsed = this.goldAction && kind==="slash" && !dot && enemy.goldVulnerableUntil > this.elapsed+1e-8;
    if(markUsed){
      enemy.goldVulnerableUntil=0;
      damage*=1+CONTROLLER.gold.vulnerabilityBonus;
      this.emitBattleEvent("skill_detail",{action_id:"slash",target_id:enemy.id,outcome:"vulnerability_used",
        amount:CONTROLLER.gold.vulnerabilityBonus,position:[enemy.x+enemy.w/2,enemy.y]});
    }
    const arrayImpact = kind==="journey_sword_ultimate" && globalThis.DaoBladeSword?.usesV1(this);
    const visualMetal = arrayImpact || (!metadata || !["fire","thunder_fire"].includes(metadata.phase)) && this.goldAction && ["slash","sword_riposte","gold_qi","journey_metal_thrust","journey_fire_brand","journey_retreat_slash"].includes(kind);
    const branchFinished = finishBurningBranch && this.burningBranches?.delete(enemy.id);
    if (branchFinished) {
      this.burningBranchAttackId = p.attackId;
      damage += enemy.kind === "boss" ? 3 : 6;
    }
    if (!dot && enemy.variant === "guard") damage *= .82;
    if (!dot && enemy.kind === "boss" && this.realmKey === "earth" && ["idle", "windup"].includes(enemy.attackState) && Math.sign(p.x + p.w / 2 - enemy.x - enemy.w / 2) === enemy.face) damage *= .7;
    if ((this.stats.affixes.burst || 0) && enemy.hp / enemy.maxHp < .3) damage *= 1 + this.stats.affixes.burst / 100;
    if (this.lab) this.labMetrics[kind === "lab_burn" ? "burn" :
      kind === "lab_burst" || kind === "fire_brand_cashout" ? "burst" : "direct"] += damage;
    // Actual damage starts local engagement; an unhit encounter keeps its original notice range.
    if(damage>0&&enemy.kind!=="dummy")enemy.engaged=true;
    if(this.palace){damage=this.palace.hit(enemy,damage);if(damage<=0)return;}
    enemy.hp -= damage;
    if(!lightWave && kind!=="fire_brand_cashout") enemy.hurt = .16;
    const impact=contact || [enemy.x+enemy.w/2,enemy.y+enemy.h/2];
    if (!(kind==="slash" && p.qingfengStrike?.flow))
      this.burst(impact[0],impact[1],visualMetal?"#fff0bb":metadata?.phase==="fire"?"#ff9a55":crit?"#fff0a5":this.element.color,
      dot?0:lightWave?3:finisher||crit?12:6);
    this.emitBattleEvent("enemy_hit", { element: skillElement || this.stats.primary, target_id: enemy.id, action_id: kind, attack_id: kind === "slash" ? p.attackId : 0,
      phase:"impact",position:impact,amount:damage,critical:crit,periodic:dot,combo:kind==="slash"?p.combo:0, ...metadata,
      ...(metadata?.element_mix && {element_damage:{metal:damage*metadata.element_mix.metal,fire:damage*metadata.element_mix.fire}}),
      ...(form && {sword_form:form.id,finisher:Boolean(form.finisher)}),
      outcome: branchFinished ? "wood_fire_finish" : finisher ? "gold_finisher" :
        arrayImpact ? "sword_array_impact" : visualMetal ? "gold_metal" : null });
    if (!dot && !lightWave) { this.hitStop = Math.max(this.hitStop, .026); this.screenShake = Math.max(this.screenShake, .11); }
    if (enemy.hp <= 0) {
      if (enemy.kind === "dummy") { enemy.hp = enemy.maxHp; return; }
      enemy.dead = true;
      this.palace?.death(enemy);
      delete enemy.fireBrandUntil;
      this.woodMarks?.delete(enemy.id);
      this.burningBranches?.delete(enemy.id);
      if (this.stats.mastery.dui > 0 || this.stats.affixes.heal) p.hp = Math.min(this.stats.hpMax, p.hp + 3 + this.stats.mastery.dui * 2 + (this.stats.affixes.heal || 0) * .2);
    }
  }

  resolveSwordGuard(result, incoming, sourceId, actionId, amount) {
    const p=this.player, rule=this.heldSwordGuard?CONTROLLER.heldGuard:CONTROLLER.swordGuard;
    const position=CONTROLLER.guardBladeContact(p,incoming.impact,this.characterArt?.guardGrip(p));
    const event={source_id:sourceId,target_id:"player",action_id:actionId,element:this.realmKey,phase:"defense",position};
    const facing=p.guardAction.facing, started=p.animTime;
    const cost=result==="heavy" ? CONTROLLER.config.heavyCost : CONTROLLER.config.guardCost;
    p.blocking=false;
    this.regenDelay=CONTROLLER.config.regenDelay;
    if (result==="perfect") {
      p.qi=Math.min(this.stats.qiMax,p.qi+rule.refund);
      this.guardNotice="完美格挡 · 剑意 +"+rule.refund;
      p.guardAction={kind:"light",facing,started,duration:rule.light};
      const target=this.enemies.find(enemy=>enemy.id===sourceId);
      if (CONTROLLER.riposteContact(p,this.platforms,target,facing)) {
        const {windup,active,recovery}=rule.riposte;
        p.guardAction={kind:"riposte",facing,started,duration:windup+active+recovery,target,hit:false};
      }
      this.emitBattleEvent("player_parried",{...event,amount,outcome:result});
      if (p.guardAction.kind==="riposte") this.emitBattleEvent("skill_detail",{action_id:"sword_riposte",target_id:sourceId,outcome:"started",phase:"windup",position});
      this.burst(...position,"#fff0a5",20);
    } else if (p.qi+1e-8<cost) {
      p.qi=0;p.guardBreak=CONTROLLER.config.guardBreak;p.hurt=p.guardBreak;p.guardAction=null;
      this.guardNotice="破防";
      this.emitBattleEvent("player_guard_broken",{...event,amount:cost});
      return "broken";
    } else {
      p.qi=Math.max(0,p.qi-cost);
      if(!this.heldSwordGuard)p.guardReadyAt=started+rule.cooldown;
      const heavy=result==="heavy";
      const keepHolding=this.heldSwordGuard && !heavy && this.keys.has("block");
      p.guardAction={kind:heavy?"stagger":keepHolding?"ready":"light",facing,started,
        duration:heavy?rule.stagger:rule.light,ordinary:keepHolding};
      p.blocking=keepHolding;
      this.guardNotice=(heavy?"重挡":"普通挡")+" · 剑意 -"+cost;
      this.emitBattleEvent("player_blocked",{...event,amount,guard_cost:cost,outcome:result});
      this.burst(...position,heavy?"#ffad72":"#b4dff5",heavy?16:9);
    }
    p.vx=0;
    return result;
  }

  damagePlayer(amount, sourceX, sourceId = "environment", actionId = "hazard", damage = {}) {
    const p = this.player;
    const dashSafe = this.goldAction ? p.dash > 0 && p.dashDuration-p.dash < CONTROLLER.gold.dashSafe
      : p.dash > .08 && p.dash <= .2;
    if (this.finished) return;
    if(this.palace?.scene)return;
    const incoming=damage.incoming;
    if (this.swordGuard && incoming?.instance) {
      if (this.enemyHitInstances.has(incoming.instance)) return;
      this.enemyHitInstances.add(incoming.instance);
    }
    if (p.invuln > 0 || dashSafe) return;
    const attackFromFront = Math.sign(sourceX - (p.x + p.w / 2)) === p.face;
    let guardBroken=false;
    let swordBlocked=false;
    const guardable=!this.combatV2||(damage.guardable??sourceId!=="environment");
    if (this.swordGuard) {
      const grade=damage.guardable===true && CONTROLLER.guardResult(p,incoming);
      if (grade) {
        const result=this.resolveSwordGuard(grade,incoming,sourceId,actionId,amount);
        if (result==="perfect") return;
        guardBroken=result==="broken";
        swordBlocked=!guardBroken;
        if (swordBlocked) amount*=1-this.stats.block;
      }
    } else if (p.blocking && attackFromFront && guardable && !(p.guardBreak>0)) {
      if (p.parryArmed > 0) {
        p.parryArmed = 0; p.invuln = .38; p.blockFlash = .32; p.counterWindow = .7;
        if(this.combatV2)this.guardNotice="精准格挡 · 回气+8";
        if (p.skillParry) {
          this.enemies.filter(e => !e.dead && Math.abs(e.x - p.x) < 135).slice(0, 3).forEach(e => this.hitEnemy(e, this.stats.attack * .75, false, false, "counter"));
          p.skillParry = false;
        }
        p.qi = Math.min(this.stats.qiMax, p.qi + 8);
        if (this.stats.primary === "metal") this.enemies.filter(e => !e.dead && Math.abs(e.x - p.x) < 100 && Math.sign(e.x + e.w / 2 - p.x - p.w / 2) === p.face).slice(0, 2).forEach(e => this.hitEnemy(e, this.stats.attack * .65, false, false, "counter"));
        if (this.stats.primary === "earth" || this.stats.mastery.gen >= 1) { p.shield = Math.min(18, p.shield + 9); p.shieldTime = 4; }
        if (this.stats.primary === "wood" && p.healCooldown <= 0) { p.hp = Math.min(this.stats.hpMax, p.hp + 5); p.healCooldown = 2; }
        if (this.stats.primary === "fire") p.flameBuff = 3;
        if (this.stats.primary === "water") this.enemies.filter(e => !e.dead && Math.abs(e.x - p.x) < 140).forEach(e => { e.slow = Math.max(e.slow, 1.5); });
        this.screenShake = Math.max(this.screenShake, .16);
        this.emitBattleEvent("player_parried", { source_id: sourceId, target_id: "player", action_id: actionId, element: this.realmKey, phase: "defense", amount });
        this.burst(p.x + p.w / 2, p.y + 30, "#fff0a5", 20); return;
      }
      const guardCost=damage.guardCost??(["slam","rock","dash"].includes(actionId)?20:12);
      if(this.combatV2){
        this.regenDelay=CONTROLLER.config.regenDelay;
        if(p.qi+1e-8<guardCost){
          p.qi=0;p.guardBreak=CONTROLLER.config.guardBreak;p.hurt=CONTROLLER.config.guardBreak;p.blocking=false;guardBroken=true;
          p.guardRecovery=this.keys.has("block");p.parryArmed=0;this.intents={};
          this.guardNotice="破防";this.emitBattleEvent("player_guard_broken",{source_id:sourceId,target_id:"player",action_id:actionId,phase:"defense",amount:guardCost});
        }else{
          p.qi=Math.max(0,p.qi-guardCost);this.guardNotice="普通挡 · 剑意 -"+guardCost;
          this.emitBattleEvent("player_blocked",{source_id:sourceId,target_id:"player",action_id:actionId,element:this.realmKey,phase:"defense",amount,guard_cost:guardCost});
          amount*=1-this.stats.block;
        }
      }else{
        this.emitBattleEvent("player_blocked", { source_id: sourceId, target_id: "player", action_id: actionId, element: this.realmKey, phase: "defense", amount });
        amount *= 1 - this.stats.block;
      }
    }
    amount = Math.max(1, amount - this.stats.defense);
    if (p.shield > 0) {
      const absorbed = Math.min(p.shield, amount);
      p.shield -= absorbed; amount -= absorbed;
      if(this.combatVersion===3)globalThis.DaoBladeSword.shieldHit(this,absorbed,sourceX,sourceId);
      if (absorbed && p.skillShieldCounter) {
        this.enemies.filter(e => !e.dead && Math.abs(e.x - p.x) < 110).slice(0, 2).forEach(e => this.hitEnemy(e, this.stats.attack * .45, false, false, "counter"));
        p.skillShieldCounter = false;
      }
    }
    if (amount <= 0) {
      if(guardBroken){p.hurt=.45;p.slash=0;p.dash=0;p.qiCast=0;p.queuedSlash=0;p.jumpBuffer=0;}
      return;
    }
    if (swordBlocked) {
      p.hp-=amount;
      this.emitBattleEvent("player_hurt",{source_id:sourceId,target_id:"player",action_id:actionId,element:this.realmKey,phase:"impact",amount,outcome:"sword_block"});
      if (p.hp<=0) this.finish(false);
      return true;
    }
    p.hp -= amount; p.invuln = .65; p.vx = sourceX < p.x + p.w / 2 ? 180 : -180; this.burst(p.x + p.w / 2, p.y + 30, "#ef5c45", 10);
    this.screenShake = Math.max(this.screenShake, .2);
    const heldGuard = (guardBroken || p.blocking || this.guardInput || this.intents?.block) && this.keys.has("block");
    this.skillInput=null; this.guardInput=0;
    p.guardRecovery = !this.swordGuard && Boolean(heldGuard); p.parryArmed = 0;
    if (this.swordGuard && p.guardAction?.kind!=="stagger") p.guardAction=null;
    if(this.combatV2)this.intents={};
    this.goldFollow=null; this.goldQiRequest=null; this.goldShot=null;
    CONTROLLER.clearQingfengChain(this); p.qingfengStrike=null;
    if(p.guardAction?.frontDash) delete p.guardAction.frontDash;
    if(this.bladeTrails)globalThis.DaoBladeTrails.cancel(this,"hurt");
    p.hurt = Math.max(.2,p.guardBreak||0); p.queuedSlash = 0; p.jumpBuffer = 0; p.slash = 0; p.dash = 0; p.qiCast = 0; p.blocking = false; p.skillGuard = 0; p.skillParry = false;
    if(this.swordArray || this.swordCast?.array) globalThis.DaoBladeSword.cancel(this,false,"hurt");
    if(globalThis.DaoBladeGoldBasics?.mode(this)) globalThis.DaoBladeGoldBasics.cancel(this,"hurt");
    this.emitBattleEvent("player_hurt", { source_id: sourceId, target_id: "player", action_id: actionId, element: this.realmKey, phase: "impact", amount });
    if (p.hp <= 0) this.finish(false);
    return true;
  }

  updateFeedback(dt) {
    this.presentation?.update(dt); this.feedbackLayer?.update(dt);this.fx?.update(dt);
    for(const p of this.particles){p.x+=p.vx*dt;p.y+=p.vy*dt;p.life-=dt;}
    this.particles=this.particles.filter(p=>p.life>0);
  }
  burst(x,y,color,count) {
    if(feedback.particles===false)return;
    const rng=this.visualRandom || (()=>.5);
    const available=Math.min(count,192-this.particles.length);
    for(let i=0;i<available;i++)this.particles.push({x,y,vx:(rng()-.5)*180,vy:(rng()-.5)*160,life:.25+rng()*.35,color});
  }
  overlap(ax, ay, aw, ah, bx, by, bw, bh) { return ax < bx + bw && ax + aw > bx && ay < by + bh && ay + ah > by; }

  defeatedIds(){return this.enemies.filter(e=>e.dead).map(e=>e.id);}

  async labRecord(action,extra,onSaved=()=>{}) {
    if(this.labPending||this.labError||this.disposed)return;
    this.labPending=true;this.clearInput();
    try {
      const payload=await this.runUI.trialAction(action,{trial_id:this.labTrial.id,...extra});
      if(this.disposed)return;
      if(payload.state.active_trial)this.labTrial=JSON.parse(JSON.stringify(payload.state.active_trial));
      onSaved(payload);
    } catch(error) {
      if(!this.disposed){this.labError=true;this.setPause(true);showToast(error.message+"；退出回阵盘重新读取后恢复",true);}
    } finally {this.labPending=false;}
  }

  updateCheckpoint() {
    if(this.swordPractice)return;
    if(this.labPending||this.labError||this.finished)return;
    if(this.breakthrough)return;
    if(this.labRun ? this.labTrial.checkpoint : !this.trial || this.trial.activated)return;
    const checkpoint = this.checkpoint, anchor = this.level.anchors[checkpoint.anchor_id];
    if (!checkpoint.cleared_ids.every(id => this.enemies.some(enemy => enemy.id === id && enemy.dead))) return;
    const p = this.player;
    if (!p.onGround || Math.abs(p.x - anchor.x) > 70 || Math.abs(p.y + p.h - anchor.y) > 2) return;
    if(this.labRun){
      void this.labRecord("checkpoint",{defeated_ids:this.defeatedIds()},()=>{
        p.hp=this.stats.hpMax;p.qi=this.stats.qiMax;
        showToast("剑碑已保存：原配珠冻结，失败或刷新可从此续关");
      });return;
    }
    this.trial.activated = true;
    p.hp = this.stats.hpMax; p.qi = this.stats.qiMax;
    this.persistCheckpoint();
    showToast("剑碑已激活：恢复气血与剑意。刷新后可从洞府继续；保存状态见顶部");
  }

  persistCheckpoint() {
    saveData.active_trial = TRIALS.encode(this.trial);
    renderCheckpointRecovery();
    void saveState("");
  }

  canContinueCheckpoint() {
    if(this.labRun)return Boolean(this.finished&&!this.labPending&&!this.labError&&this.lastOutcome==="defeat"&&this.labTrial?.checkpoint&&!this.disposed);
    return Boolean(this.finished && this.lastOutcome === "defeat" && !this.disposed && this.trial?.activated && !this.trial.settled);
  }

  async finish(win) {
    if(this.palace){this.palace.result(win);return;}
    if(this.afang){
      if(this.disposed) return;
      this.quit();
      if(!win) showToast("本次阿房宫体验已结束");
      return;
    }
    if (this.swordPractice) {
      if(globalThis.DaoBladeGoldBasics?.mode(this)) globalThis.DaoBladeGoldBasics.cancel(this,"end");
      this.finished = true;
      this.woodMarks?.clear();
      this.burningBranches?.clear();
      this.clearInput();
      return;
    }
    if (this.finished || this.trial?.settled) return;
    this.lastOutcome = win ? "victory" : "defeat";
    if (win && this.trial) this.trial.settled = true;
    if(globalThis.DaoBladeGoldBasics?.mode(this)) globalThis.DaoBladeGoldBasics.cancel(this,"end");
    this.finished = true;
    this.endBattleEvents(win ? "victory" : "defeat");
    const detach = () => {
      window.removeEventListener("keydown", this.boundKeyDown); window.removeEventListener("keyup", this.boundKeyUp);
      window.removeEventListener("pointerup", this.boundPointerEnd); window.removeEventListener("pointercancel", this.boundPointerEnd);
      window.removeEventListener("blur", this.boundBlur); document.removeEventListener("visibilitychange", this.boundVisibility);
    };
    // 不继承战斗遗留暂停；倒地开始后仍接受显式暂停/失焦，结束再释放监听。
    this.pause = false;
    this.clearInput(); $("#pause-overlay").classList.add("hidden");
    const visual = win ? Promise.resolve(true) : this.defeatVisual();
    if (win) detach(); else void visual.then(detach, detach);
    if (this.practice) {
      if (await visual && !this.disposed) {
        if (this.bossPractice) {
          $("#result-title").textContent = `${this.realm.boss} · 演练${win ? "通过" : "结束"}`;
          $("#result-message").textContent = "演练不发经验或修为，也不改变正式试炼。可再次演练，或返回阵盘。";
          $("#reward-list").innerHTML = '<div class="empty-message">演练无奖励</div>';
          $("#continue-checkpoint").hidden = true; $("#return-sanctuary").textContent = "返回阵盘";
          $("#result-dialog").showModal();
        } else { activeGame = null; showPanel(this.lab ? "arraylab" : "cultivation"); }
      }
      return;
    }
    if(this.labRun){await this.finishLab(win,visual);return;}
    $("#continue-checkpoint").hidden = !this.canContinueCheckpoint();
    const rewards = [];
    if (win) {
      saveData.active_trial = null;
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
      $("#result-message").textContent = this.canContinueCheckpoint()
        ? "剑碑仍在：续关保留原构筑与已领祭坛，后段敌人重置。刷新后可从洞府继续，请确认顶部保存状态。"
        : "本次未能击败守境者，已镶灵珠仍获得少量修为。调整路线后可以再次挑战。";
    }
    $("#reward-list").innerHTML = rewards.length ? rewards.map(bead => `<div class="reward-item" style="${beadStyle(bead)}"><b>${esc(bead.name)}</b><small>${QUALITY[bead.quality].zh} · ${bead.affixes.length}词条</small></div>`).join("") : '<div class="empty-message">本次没有获得新灵珠</div>';
    // 原有奖励和保存仍只执行一次；延迟的仅是结果窗口。
    renderAll();
    renderCheckpointRecovery();
    const [, present] = await Promise.all([saveState(""), visual]);
    if (present && !this.disposed) $("#result-dialog").showModal();
  }

  async finishLab(win,visual=Promise.resolve(true)) {
    this.labPending=true;
    try {
      if(this.labError){await this.runUI.load(true);this.labError=false;}
      const payload=await this.runUI.trialAction("settle",{trial_id:this.labTrial.id,win,defeated_ids:this.defeatedIds(),...(this.level.version===2&&!this.breakthrough&&win?{exit_id:this.level.exit.id}:{})});
      if(this.disposed)return;
      this.labTrial=payload.state.active_trial;this.labPending=false;
      $("#result-title").textContent=win?`${this.element.realm} · 阵盘试炼成功`:"阵盘试炼 · 道心未折";
      $("#result-message").textContent=win?`胜利已保存：修为 +${payload.receipt.spirit}，仅有效出战珠成长。返回阵盘可拆换并再次挑战。`:this.labTrial?.checkpoint?"剑碑已保存，原配珠与已领祭坛保留；续关重置后段敌人。失败不发经验。":"本次失败已保存，无经验奖励。返回阵盘调整，或重新挑战。";
      if(this.journey){
        $("#return-sanctuary").textContent="返回新手村";
        $("#result-title").textContent=this.breakthrough?(win?"筑基突破成功 · 容量6→10":"突破未成 · 修为未扣"):win?`${this.element.realm} · 正式征程胜利`:"正式征程 · 道心未折";
        $("#result-message").textContent=win?`已保存 · 修为${payload.receipt.spirit>=0?"+":""}${payload.receipt.spirit} · ${this.breakthrough?"新容量已开放，可装更多宫位":`外观券 +${payload.receipt.tickets}；基础${payload.receipt.base_spirit??12} / 支路${payload.receipt.branch_spirit??0} / 重复珠${payload.receipt.duplicate_spirit??0}；新珠已入匣`}`:this.labTrial?.checkpoint?"剑碑已保留，可按原构筑续关，无失败奖励":"失败无奖励，可返回调整后重试";
      }
      $("#reward-list").innerHTML=win?payload.receipt.xp_awards.map(a=>`<div class="reward-item"><b>${esc(payload.state.beads?.find(b=>b.id===a.id)?.name||a.id)}</b><small>经验 +${a.amount} → Lv${a.level}</small></div>`).join(""):'<div class="empty-message">未获得奖励</div>';
      if(win&&this.journey)$("#reward-list").innerHTML+=payload.receipt.drops.map(d=>`<div class="reward-item"><b>${esc(d.name)}</b><small>${d.duplicate?`重复转经验+${d.xp} / 修为+${d.spirit}`:"新珠已入匣"}</small></div>`).join("");
    } catch(error) {
      if(this.disposed)return;
      this.labError=true;this.labPending=false;
      $("#result-title").textContent="结算未确认";
      $("#result-message").textContent=error.message+"；重新挑战按钮会先重读并重试本次结算，服务器按试炼编号去重。也可返回阵盘核对。";
      $("#reward-list").textContent="尚未确认奖励，未在客户端发奖";
    }
    if(await visual&&!this.disposed){$("#retry-result").hidden=Boolean(this.journey&&this.breakthrough&&win&&!this.labError);$("#continue-checkpoint").hidden=!this.canContinueCheckpoint();$("#result-dialog").showModal();}
  }

  async restartLab() {
    if(this.labPending||this.disposed)return;
    if(this.labError&&this.finished){await this.finishLab(this.lastOutcome==="victory");return;}
    const ui=this.runUI;
    try {if(this.labError)await ui.load(true);await ui.restartTrial(this.labTrialId,this.journey?{realm_id:this.realmKey,map_id:this.level.map_id,breakthrough:this.breakthrough}:undefined);}catch(error){showToast(error.message,true);}
  }

  nearestEnemy() {
    const p=this.player,cx=p.x+p.w/2,cy=p.y+p.h/2;
    let nearest=null,best=Infinity;
    for(const enemy of this.enemies){
      if(enemy.dead)continue;
      const distance=Math.hypot(enemy.x+enemy.w/2-cx,enemy.y+enemy.h/2-cy);
      if(distance<best){nearest=enemy;best=distance;}
    }
    return nearest;
  }

  enemyReadout() {
    const enemy=this.nearestEnemy();if(!enemy)return "敌人已肃清";
    const p=this.player,dx=enemy.x+enemy.w/2-p.x-p.w/2,dy=enemy.y+enemy.h/2-p.y-p.h/2;
    const side=Math.abs(dx)<8?"贴身":dx<0?"左侧":"右侧";
    if(Math.hypot(dx,dy)>600)return `${side}远处有敌人，靠近后观察`;
    const behind=dx*p.face < -8?" · 身后，请转身":"";
    const warnings={dash:"蓄力突进",slash:"准备挥击",fireball:"准备火球",wave:"准备剑波",bolt:"准备远程攻击"};
    const phase=enemy.attackState==="windup"?(enemy.bossMove ? `${enemy.bossMove.label} · ${enemy.attackTimer.toFixed(1)}秒后出手 · ${enemy.bossMove.hint}` : warnings[enemy.attackType]||"准备攻击"):
      enemy.attackState==="strike"?"正在出招":enemy.attackState==="recover"?"收招中":enemy.hurt>0?"受击中":"观察中";
    const zone = this.enemyZones.find(z => Math.abs(z.x + z.w / 2 - p.x - p.w / 2) < z.w / 2 + 100);
    const danger = zone ? ` · 缠根阵${zone.warning > 0 ? ` ${zone.warning.toFixed(1)}秒后生效` : "生效中"}：离开标记或跳起` : "";
    const guard = enemy.kind === "boss" && this.realmKey === "earth" && ["idle", "windup"].includes(enemy.attackState) ? " · 正面守势，绕背或等收招" : "";
    return `近敌 ${enemy.name} · ${side}${behind} · 相距${Math.round(Math.abs(dx))} · 气血 ${Math.ceil(clamp(enemy.hp,0,enemy.maxHp))}/${enemy.maxHp} · ${phase}${guard}${danger}`;
  }

  journeyRouteReadout(){
    if(this.breakthrough)return "筑基心劫无支路、不发普通掉落，成功才扣24修为。";
    const center=this.player.x+this.player.w/2;
    if(this.level.version===2){
      const s=this.level.shortcuts.find(s=>!this.openedShortcuts.has(s.id)&&Math.abs(center-s.x)<160);
      if(s&&Math.abs(this.player.y+this.player.h-s.y)<90)return "支路机关 · "+keyLabel(controls.interact)+"开启回环栈桥；"+keyLabel(controls.down)+"＋跳跃穿过单向平台下落";
      if(this.canExit())return "出口已开放 · 前往右侧离境门，按"+keyLabel(controls.interact)+"确认离境；可选守卫不影响通关";
    }
    const altar=this.altars.filter(a=>!a.taken).sort((a,b)=>Math.abs(a.x+14-center)-Math.abs(b.x+14-center))[0];
    const count=this.altars.filter(a=>a.taken).length;
    if(!altar||Math.abs(altar.x+14-center)>700)return `可选祭坛已领${count}/2 · 主路无需特定配珠；支路可返回。`;
    const dx=altar.x+14-center,above=this.player.y+this.player.h>altar.y+32;
    return `可选祭坛 · ${dx<0?"左侧":"右侧"}相距${Math.round(Math.abs(dx))} · ${above?"上层，沿阶台单跳":"已到高台，可步行靠近"} · 回复12血/18气，胜利另+4修为 · 已领${count}/2`;
  }

  terrainReadout() {
    const center = this.player.x + this.player.w / 2;
    const hazard = this.hazards.filter(h => center >= h.x - 200 && center <= h.x + h.w + 120)
      .sort((a,b) => Math.abs(a.x + a.w / 2 - center) - Math.abs(b.x + b.w / 2 - center))[0];
    if (!hazard) return "";
    const state = DaoBladeLevels.hazardState(hazard, this.elapsed);
    const seconds = (Math.ceil(state.remaining * 10) / 10).toFixed(1);
    const phase = state.phase === "safe" ? "安全" : state.phase === "warning" ? "预警" : "生效";
    return ` · ${hazard.label}${phase} ${seconds}s · 地面危险，跳跃或上高台避开`;
  }

  skillCue(touch=false) {
    return globalThis.DaoBladeSword?.cues?.(this,{
      slot:i=>touch ? "点本槽" : "再按 "+globalThis.DaoBladeKeyLabel(i),
      slash:touch ? "点普攻" : globalThis.DaoBladeInputLabel("slash"),
      recall:touch?"点「收」":"再按 "+globalThis.DaoBladeKeyLabel(3),
      defend:[controls.block,controls.dash,...(this.frontDashOnly?[]:[controls.dash_back])].map(keyLabel).join("/"),
    });
  }

  updateHud() {
    if(this.swordPractice){
      if(this.bladeTrails)globalThis.DaoBladeScene?.practiceCombat(this);
      return;
    }
    const cueElement=$("#battle-skill-cue");
    if(cueElement){
      const cue=this.skillCue(globalThis.matchMedia?.("(any-pointer: coarse)").matches);
      cueElement.hidden=!cue;
      if(cue){
        if(cueElement.textContent!==cue.text)cueElement.textContent=cue.text;
        cueElement.style.setProperty?.("--recall-left",Math.round((cue.progress||0)*100)+"%");
      }
    }
    if(this.afang){
      $("#objective-text").textContent=this.palace ? this.afang.room.label+" · "+this.palace.objective() : this.afang.room.label+" · "+(this.afang.encounterLive?"模拟遭遇":this.afang.open ? "门已开" : "体验版 · "+(this.afang.inHall?"前往幕前":"前往"+this.afang.room.gate));
    } else if (!this.practice) {
      const objective = this.level.version===2
        ? (this.level.sections.find(s=>this.player.x>=s.x&&this.player.x<s.end)?.label||"秘境")
          +" · 主路"+this.level.required_ids.filter(id=>this.enemies.some(e=>e.id===id&&e.dead)).length+"/"+this.level.required_ids.length
          +(this.canExit()?" · 出口已开放，按交互键离境":" · 可选支路不强制清怪")
        : globalThis.DaoBladeLevelProgress?.objective(this.realmKey, this.player.x, this.enemies);
      if (objective) $("#objective-text").textContent = objective + (this.labRun ? (this.labTrial?.checkpoint ? " · 剑碑已保存" : " · 前段清场后前往剑碑") : this.trial
        ? this.trial.activated ? " · 剑碑已激活" : " · 前段清场后前往剑碑恢复"
        : "") + this.terrainReadout();
    }
    globalThis.DaoBladeScene?.battle?.(this);
    $("#hud-hp").textContent = `${Math.ceil(Math.max(0, this.player.hp))} / ${this.stats.hpMax}`;
    const guardHint=this.swordGuard ? this.swordGuardHud() : this.player.guardBreak>0 ? "破防 "+this.player.guardBreak.toFixed(1)+"s"
      : this.player.blocking ? "普通挡耗12 / 重击20 · 停止回气" : this.guardNotice || "精准格挡回气；下＋跳跃下落";
    $("#hud-qi").textContent = Math.floor(this.player.qi)+" / "+this.stats.qiMax+(this.combatV2?" · "+guardHint:"");
    $("#hud-enemies").textContent = this.enemies.filter(enemy => !enemy.dead).length;
    if(!globalThis.DaoBladeScene || !this.journey)$("#skill-hud").textContent = this.stats.loadout.active.map((key, index) => `${keyLabel(controls[index ? "dao2" : "dao"])} ${key ? TRIGRAMS[key].skill : "未装备"}${this.player.skillCooldowns[index] > 0 ? ` ${this.player.skillCooldowns[index].toFixed(1)}s` : ""}`).join(" · ");
    if(this.journey&&!this.afang){
      $("#objective-text").textContent=(this.breakthrough?"筑基心劫 · 击败离火剑魁，成功后扣24修为，容量升至10":$("#objective-text").textContent+" · "+this.level.route_label);
    }
    $("#enemy-readout").textContent=this.enemyReadout();
    const route=$("#route-readout");if(route){route.hidden=!this.journey||Boolean(this.afang);route.textContent=this.journey&&!this.afang?this.journeyRouteReadout():"";}
    const markedTarget=this.nearestEnemy();
    if (this.lab && (!globalThis.DaoBladeScene || !this.journey)) $("#skill-hud").textContent = `${this.lab.skill.enabled ? "Q " + (this.lab.skill.focus ? "聚焰" : "离火留痕") + (this.lab.skill.burst ? " · E引爆" : this.lab.skill.cycle ? " · E回火" : "") : "核心未连接 · 技能停用"} · Q ${this.player.skillCooldowns[0].toFixed(1)}s${(this.lab.skill.burst||this.lab.skill.cycle)?" / E "+this.player.skillCooldowns[1].toFixed(1)+"s":""} · 护盾${Math.ceil(this.player.shield)} · 近敌火痕 ${markedTarget?.labMarks || 0}/3 · 直伤${Math.round(this.labMetrics.direct)} / 灼烧${this.labMetrics.burn} / 引爆${this.labMetrics.burst}`;
    const dashHud=$("#hud-dash");
    if(dashHud){
      dashHud.hidden=!this.goldAction;
      if(this.goldAction)dashHud.textContent=this.goldDashHud();
    }
    if(this.journey){
      const ultimate=this.swordArray ? (this.swordArray.ready ? "可收剑" : "剑阵已布") :
        this.swordCast?.array ? "聚剑中" : this.player.swordMomentum+"/100";
      if(!globalThis.DaoBladeScene || !this.journey)$("#skill-hud").textContent=this.lab.skills.map((s,i)=>s?`${globalThis.DaoBladeKeyLabel(i)} ${s.name}(${s.element}) ${i===3?ultimate:this.player.skillCooldowns[i].toFixed(1)+"s"}`:`${globalThis.DaoBladeKeyLabel(i)}停用`).join(" · ")+` · 心法${this.lab.minds.join("/")||"无"} · 护盾${Math.ceil(this.player.shield)}`;
    }
  }

  draw() {

    const ctx = this.ctx;
    const rect=this.measureCanvas?.() ?? this.canvas.getBoundingClientRect?.();
    const viewWidth = this.skillDemo ? 720 : 960;
    const framing = this.thrustDemoFacing === -1 ? .7 : .3;
    const cameraX = this.skillDemo ? this.player.x + this.player.w / 2 - viewWidth * framing : this.cameraX;
    const view = globalThis.DaoBladeViewport?.calculate(rect?.width || 960, rect?.height || 540,
      cameraX, this.worldWidth, globalThis.devicePixelRatio || 1, viewWidth);
    if (view && this.afang) view.camera=Math.round(this.afang.camera(this.cameraX,view.w,this.player));
    if (view && this.skillDemo) view.y = view.h * .85 - this.floorY;
    if(view){
      const w=Math.round(view.width*view.pixels),h=Math.round(view.height*view.pixels);
      if(this.canvas.width!==w||this.canvas.height!==h){this.canvas.width=w;this.canvas.height=h;}
      ctx.save();ctx.setTransform(view.scale*view.pixels,0,0,view.scale*view.pixels,0,0);ctx.imageSmoothingEnabled=false;
    }
    this.renderView=view;
    const camera = view?.camera??this.cameraX; const [dark, light] = this.realm.bg;
    const gradient = ctx.createLinearGradient(0, 0, 0, this.height); gradient.addColorStop(0, dark); gradient.addColorStop(1, light); ctx.fillStyle = gradient; ctx.fillRect(0, 0, this.width, this.height);
    if(view){ctx.fillRect(0,0,view.w,view.h);ctx.translate(0,view.y);ctx.fillStyle=dark;ctx.fillRect(0,this.floorY,view.w,view.h);}
    this.drawBackground(ctx, camera);
    const d07 = this.level.layout_revision === "d07";
    const drawDecor = (layer, worldSpace=false) => {
      this.sceneArt?.decorations?.(ctx, this.realmKey, layer, camera, view?.w||this.width, this.floorY, this.labTrial?.map_id, worldSpace);
    };
    if (d07) {
      drawDecor("far");
      drawDecor("mid");
    }
    ctx.save(); ctx.translate(-camera + (feedback.shake && this.screenShake > 0 ? (this.presentation?.shake()[0] || 0) : 0), feedback.shake && this.screenShake > 0 ? (this.presentation?.shake()[1] || 0) : 0);
    if(this.afang){
      this.afang.architecture(ctx,camera,view?.w||this.width,this.elapsed,feedback.particles!==false);
    }
    for (const platform of this.platforms) this.drawPlatform(ctx, platform);
    if(this.afang)this.afang.exitHint(ctx,keyLabel(controls.interact),this.player);
    if (d07) drawDecor("fore", true);
    if(!this.afang&&this.level.version===2&&!this.breakthrough){
      ctx.font="15px sans-serif";
      for(const mark of this.level.landmarks){ctx.fillStyle="#d9c49b";ctx.fillText(mark.label,mark.x,230);}
      for(const s of this.level.shortcuts){
        ctx.fillStyle=this.openedShortcuts.has(s.id)?"#9bd3a7":"#d7ac69";if(!this.sceneArt?.prop(ctx,this.realmKey,"shortcut",s.x+9,s.y,this.openedShortcuts.has(s.id)))ctx.fillRect(s.x,s.y-40,18,40);
        ctx.fillText(this.openedShortcuts.has(s.id)?"回环栈桥已开":keyLabel(controls.interact)+" 开启回环栈桥",s.x-50,s.y-55);
      }
      const exit=this.level.exit;ctx.fillStyle=this.canExit()?"#99e7b0":"#737a92";if(!this.sceneArt?.prop(ctx,this.realmKey,"exit",exit.x+33,exit.y,this.canExit())){ctx.fillRect(exit.x,exit.y-95,12,95);ctx.fillRect(exit.x+55,exit.y-95,12,95);ctx.fillRect(exit.x,exit.y-100,67,8);}
      ctx.fillText(this.canExit()?keyLabel(controls.interact)+" 确认离境":"主路与首领未完成",exit.x-35,exit.y-115);
      if (d07) {
        ctx.fillStyle = this.canExit() ? "#f8cf7a" : "#8e8874";
        ctx.globalAlpha = this.canExit() ? .9 + .1*Math.sin(this.elapsed*4) : .55;
        ctx.fillRect(exit.x+27,exit.y-87,12,6);
        ctx.globalAlpha = 1;
      }
    }
    this.hazards.forEach(hazard => {
      const state = DaoBladeLevels.hazardState(hazard, this.elapsed);
      ctx.fillStyle = this.element.color; ctx.globalAlpha = state.phase === "active" ? .85 : state.phase === "warning" ? .55 : .2;
      for (let x = hazard.x; x < hazard.x + hazard.w; x += 15) { ctx.fillRect(x, this.floorY - 8, 9, 8); ctx.fillRect(x + 3, this.floorY - 17, 3, 9); }
      ctx.globalAlpha = 1;
      if (d07) this.sceneArt?.warningBand?.(ctx, hazard, this.floorY, state.phase, this.elapsed);
    });
    this.altars.filter(altar => !altar.taken).forEach(altar => {
      if(!this.sceneArt?.prop(ctx,this.realmKey,"altar",altar.x+14,altar.y+28)){
      ctx.fillStyle = "#6b5436"; ctx.fillRect(altar.x + 4, altar.y + 17, 20, 11);
      ctx.fillStyle = "#dfad4c"; ctx.fillRect(altar.x + 10, altar.y + 2, 8, 15);
      ctx.fillStyle = "#fff0b5"; ctx.fillRect(altar.x + 13, altar.y - 3, 2, 8);
      }
      if(this.journey){ctx.fillStyle="#fff0b5";ctx.font="12px sans-serif";ctx.fillText("可选祭坛 · 补给 / 修为",altar.x-45,altar.y-12);}
    });
    if (!this.breakthrough&&(this.trial||this.labRun)) {
      const activated=this.labRun?Boolean(this.labTrial?.checkpoint):this.trial.activated;
      const anchor = this.level.anchors[this.checkpoint.anchor_id];
      ctx.fillStyle = activated ? "#f4d576" : "#858991";
      if (d07) this.sceneArt?.checkpointFlag?.(ctx, anchor.x - 14, anchor.y, activated);
      if(!this.sceneArt?.prop(ctx,this.realmKey,"swordstone",anchor.x+18,anchor.y,activated)){
      ctx.fillRect(anchor.x + 8, anchor.y - 62, 20, 62);
      ctx.fillRect(anchor.x, anchor.y - 12, 36, 12);
      }
      ctx.font = "14px sans-serif"; ctx.textAlign = "center";
      ctx.fillText(activated ? "剑碑 · 已激活" : "剑碑 · 清除前段守卫", anchor.x + 18, anchor.y - 74);
      ctx.textAlign = "left";
    }
    this.enemies.forEach(enemy => {
      if (!enemy.dead) {
        if(this.palace){
          this.palace.decorations=feedback.particles!==false&&!window.matchMedia('(prefers-reduced-motion: reduce)').matches;
          this.palace.actor(ctx,enemy);
        }else this.drawEnemy(ctx, enemy);
        if(this.bladeTrails && enemy.kind!=="boss")globalThis.DaoBladeTrails.drawStatus(this,ctx,enemy);
        if(this.goldAction && enemy.goldVulnerableUntil > this.elapsed) {
          const x=Math.round(enemy.x+enemy.w/2+12), y=Math.round(enemy.y-18);
          ctx.fillStyle="#211923"; ctx.fillRect(x-7,y-6,14,12);
          ctx.strokeStyle="#ffdf92"; ctx.lineWidth=2;
          ctx.beginPath(); ctx.moveTo(x-5,y+4); ctx.lineTo(x-1,y-4); ctx.lineTo(x+1,y);
          ctx.lineTo(x+5,y-4); ctx.stroke();
        }
      }
      else this.enemyArt?.draw(ctx, this.realmKey, this.enemyArt.states.get(enemy.id));
    });
    if (this.thrustDemoFacing) this.drawThrustPracticeGuide(ctx);
    if (this.qingfengGuide) this.drawQingfengReach(ctx,true);
    this.projectiles.forEach(shot => this.drawProjectile(ctx, shot));
    this.skillEffects.forEach(effect => {
      ctx.save(); ctx.globalAlpha = clamp(effect.life * 2, 0, 1); ctx.strokeStyle = effect.color; ctx.lineWidth = 5;
      if (effect.kind === "line") ctx.strokeRect(effect.x - effect.radius, effect.y - 12, effect.radius * 2, 24);
      else { ctx.beginPath(); ctx.arc(effect.x, effect.y, effect.radius * (1.35 - effect.life * .5), 0, Math.PI * 2); ctx.stroke(); }
      ctx.restore();
    });
    this.particles.forEach(particle => { ctx.globalAlpha = clamp(particle.life * 2, 0, 1); ctx.fillStyle = particle.color; ctx.fillRect(Math.round(particle.x), Math.round(particle.y), 4, 4); }); ctx.globalAlpha = 1;
    if(this.combatVersion===3)globalThis.DaoBladeSword.draw(this,ctx,feedback.particles!==false);
    globalThis.DaoBladeGoldBasics?.draw(this,ctx,feedback.particles!==false);
    if(this.bladeTrails)globalThis.DaoBladeTrails.draw(this,ctx,feedback.particles!==false);
    if(this.goldAction && !this.qingfengFlow && feedback.particles!==false) {
      for(const ghost of this.dashGhosts||[]) if(ghost.expires>this.elapsed) {
        ctx.save();
        ctx.globalAlpha=.27*(ghost.expires-this.elapsed)/.12;
        this.characterArt?.drawState(ctx,ghost.state,"#e2d6a8",this.lab?.cosmetic||"plain",{ghost:true});
        ctx.restore();
      }
    }
    if(feedback.particles!==false) {
      this.fx?.drawLuoyueBackground?.(ctx);
      this.fx?.drawSkillContacts?.(ctx);
    }
    this.palace?.impacts(ctx);
    this.afang?.drawOpponent(ctx);
    this.drawPlayer(ctx, this.player);
    if(feedback.particles!==false)this.fx?.draw(ctx);
    this.feedbackLayer?.draw(ctx);
    this.afang?.foreground(ctx,camera,view?.w||this.width);
    this.palace?.warn(ctx);this.palace?.hud();
    if(!this.palace)this.drawThreats(ctx);
    ctx.restore();
    if(!this.journey)this.drawMinimap(ctx);
    if(view)ctx.restore();
  }

  drawThreats(ctx) {
    // 重要危险提示最后绘制，关闭装饰反馈也不能隐藏。
    for (const enemy of this.enemies) this.enemyArt?.warning?.(ctx,this.enemyArt.states.get(enemy.id));
    ctx.save();
    try {
      ctx.globalAlpha = 1; ctx.filter = "none"; ctx.font = "13px sans-serif";
      ctx.textAlign = "left"; ctx.textBaseline = "alphabetic";
      const outline = (x, y, w, h, color) => {
        ctx.strokeStyle = "#091426"; ctx.lineWidth = 6; ctx.strokeRect(x, y, w, h);
        ctx.strokeStyle = color; ctx.lineWidth = 2; ctx.strokeRect(x, y, w, h);
      };
      const drawLabel = (text, x, y, color) => {
        ctx.strokeStyle = "#091426"; ctx.lineWidth = 4;
        ctx.strokeText?.(text, x, y);
        ctx.fillStyle = color; ctx.fillText(text, x, y);
      };
      for (const hazard of this.hazards) {
        const {phase, remaining} = DaoBladeLevels.hazardState(hazard, this.elapsed);
        const label = phase === "safe" ? "安全" : phase === "warning" ? "预警" : "生效";
        const color = phase === "safe" ? "#fff0b5" : phase === "warning" ? "#ffe29b" : "#ffb474";
        const seconds = (Math.ceil(remaining * 10) / 10).toFixed(1);
        if (phase !== "safe") outline(hazard.x, this.floorY - 20, hazard.w, 10, color);
        drawLabel(`${hazard.label} · ${label} ${seconds}s`, hazard.x - 8, this.floorY - 28, color);
      }
      for (const zone of this.enemyZones) {
        if (zone.life <= 0) continue;
        const warning = zone.warning > 0;
        const color = warning ? "#ffe29b" : "#8dda85";
        const text = warning ? `缠根阵 ${zone.warning.toFixed(1)}s · 跳起/移开` : "缠根阵 · 生效";
        outline(zone.x, zone.y - 12, zone.w, 12, color);
        drawLabel(text, zone.x, zone.y - 18, color);
      }
    } finally {ctx.restore();}
  }

  drawBackground(ctx, camera) {
    if(this.afang){
      this.afang.background(ctx,camera,this.renderView||{w:this.width,h:this.height,y:0},this.elapsed,feedback.particles!==false);
      return;
    }
    if(this.sceneArt?.background(ctx,this.realmKey,camera,this.renderView?.w||this.width,this.renderView?.h||this.height,this.elapsed,this.level.id,this.level.world.width))return;
    ctx.fillStyle = "rgba(5,10,18,.36)";
    for (let i = -1; i < 8; i++) { const x = i * 310 - (camera * .18 % 310); ctx.beginPath(); ctx.moveTo(x, 420); ctx.lineTo(x + 130, 190 - (i % 2) * 55); ctx.lineTo(x + 285, 420); ctx.fill(); }
    ctx.save();
    ctx.globalAlpha = .24;
    for (let i = -1; i < 9; i++) {
      const x = i * 190 - (camera * .35 % 190);
      if (this.realmKey === "metal") {
        ctx.fillStyle = "#8d9aa8"; ctx.fillRect(x + 62, 245, 14, 205); ctx.fillRect(x + 49, 241, 40, 8);
        ctx.fillStyle = "#e7e4d6"; ctx.fillRect(x + 66, 205, 6, 50);
      } else if (this.realmKey === "wood") {
        ctx.fillStyle = "#214a38"; ctx.fillRect(x + 58, 245, 27, 205);
        ctx.fillStyle = "#52be7b"; ctx.fillRect(x + 17, 205, 111, 52); ctx.fillRect(x + 34, 175, 81, 32);
      } else if (this.realmKey === "water") {
        ctx.fillStyle = "#4083a0"; ctx.fillRect(x + 24, 247, 17, 190); ctx.fillRect(x + 105, 247, 17, 190); ctx.fillRect(x + 14, 233, 118, 14);
        ctx.fillStyle = "#8bcce0"; ctx.fillRect(x + 63, 258, 5, 179);
      } else if (this.realmKey === "fire") {
        ctx.fillStyle = "#7e302b"; ctx.fillRect(x + 43, 278, 72, 158); ctx.fillRect(x + 25, 262, 108, 17);
        ctx.fillStyle = "#ef5c45"; ctx.fillRect(x + 52, 305, 55, 9); ctx.fillRect(x + 65, 341, 27, 65);
      } else {
        ctx.fillStyle = "#a48a67"; ctx.fillRect(x + 35, 257, 82, 177); ctx.fillRect(x + 23, 246, 105, 13);
        ctx.fillStyle = "#cf9849"; ctx.fillRect(x + 64, 275, 23, 90);
      }
    }
    ctx.restore();
    ctx.fillStyle = this.element.color; ctx.globalAlpha = .1;
    for (let i = 0; i < 22; i++) ctx.fillRect((i * 173 - camera * .6) % 1250, 135 + (i * 61 % 250), 18, 3);
    ctx.globalAlpha = 1;
  }

  drawPlatform(ctx, platform) {
    if(this.afang){
      this.afang.platform(ctx,platform,this.renderView?.camera??this.cameraX,this.renderView?.w||this.width);
      return;
    }
    if(this.sceneArt?.platform(ctx,this.realmKey,platform,this.renderView?.camera??this.cameraX,this.renderView?.w||this.width))return;
    ctx.fillStyle = this.realmKey === "wood" ? "#183c2d" : this.realmKey === "water" ? "#183e55" : this.realmKey === "fire" ? "#3b1c1a" : this.realmKey === "earth" ? "#4a3926" : "#323d4b";
    ctx.fillRect(platform.x, platform.y, platform.w, platform.h); ctx.fillStyle = this.element.color; ctx.globalAlpha = .35; ctx.fillRect(platform.x, platform.y, platform.w, 6); ctx.globalAlpha = 1;
    for (let x = platform.x + 12; x < platform.x + platform.w; x += 32) { ctx.fillStyle = "rgba(0,0,0,.22)"; ctx.fillRect(x, platform.y + 18, 14, 6); }
  }

  goldDashHud() {
    const p=this.player;
    return "闪避 " + "◆".repeat(p.dashCharges) + "◇".repeat(CONTROLLER.gold.dashCharges-p.dashCharges)
      + (p.dashRefill>0 ? " · "+p.dashRefill.toFixed(1)+"秒" : "");
  }

  swordGuardHud() {
    const p=this.player;
    if (p.guardBreak>0) return "破防 "+p.guardBreak.toFixed(1)+"s";
    const kind=p.guardAction?.kind;
    if (kind==="ready") return "架剑 · 普通挡耗12 / 重击20";
    if (kind==="light") return this.guardNotice;
    if (kind==="riposte") return this.heldSwordGuard?"贴锋回斩":"回锋";
    if (kind==="stagger") return "重挡收势 · "+globalThis.DaoBladeInputLabel(this.frontDashOnly?"dash":"dash_back")+(this.frontDashOnly?" 可缓冲前闪":" 可缓冲后闪");
    if (kind==="miss") return "架空收势";
    const cooldown=p.guardReadyAt-p.animTime;
    if (cooldown>1e-8) return "格挡冷却 "+(Math.ceil(cooldown*10)/10).toFixed(1)+"s";
    return globalThis.DaoBladeInputLabel("block")+(this.heldSwordGuard?" 按住架剑":" 点按架剑");
  }

  drawPlayer(ctx, p) {
    const skillView = this.combatVersion === 3 && p === this.player
      ? (globalThis.DaoBladeGoldBasics?.view(this) ?? globalThis.DaoBladeTrails?.view(this) ?? globalThis.DaoBladeSword?.cultivationAction?.(this) ?? globalThis.DaoBladeSword?.liAction?.(this)) : null;
    const actionState = globalThis.DaoBladeActions?.createActionState(p, skillView);
    if(feedback.particles!==false&&!this.goldAction)this.fx?.drawAction(ctx,actionState,this.stats.primary);
    const trails=feedback.particles!==false;
    const bladeVfx=p === this.player ? globalThis.DaoBladeGoldBasics?.bladeVfx(this) : null;
    const swordRegions=(trails || this.bladeTrails) && actionState?.normal_sword && actionState.phase==="active"
      ? CONTROLLER.swordRegions(p,this.platforms) : null;
    if (actionState && this.characterArt?.drawState(ctx,actionState,elementColor(this.stats.primary),
        this.lab?.cosmetic||"plain",{trails,fx:this.fx,swordRegions,bladeVfx,structuredTrail:this.bladeTrails})) {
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
    } else {
      this.drawPlayerCanvas(ctx, p, actionState, bladeVfx);
      if(p.qingfengStrike && !this.qingfengGuide)this.drawQingfengReach(ctx,false);
    }
  }

  drawQingfengReach(ctx, guide) {
    const p=this.player, form=CONTROLLER.formFor(p);
    if(!form || !p.slash) return;
    const phase=CONTROLLER.phase(p);
    if(phase==="recovery" || (!guide && phase==="windup" && !form.finisher))return;
    ctx.save();
    ctx.strokeStyle=phase==="active"?"#f4de9b":"#ae956c";
    ctx.fillStyle=phase==="active"?"#fff4d7":"#dcb07c";
    if(guide)ctx.setLineDash([4,3]);
    for(const band of CONTROLLER.swordRegions(p,this.platforms,form)){
      const left=band.face>0?band.origin:band.origin-band.reach;
      if(guide)ctx.strokeRect(left,band.top,band.reach,band.bottom-band.top);
      else if(phase==="active")ctx.fillRect(left,Math.round((band.top+band.bottom)/2),band.reach,2);
      else ctx.fillRect(band.origin-3,band.top,6,2);
    }
    ctx.restore();
  }

  drawThrustPracticeGuide(ctx) {
    const p = this.player;
    const center = p.x + p.w / 2;
    const thrust = this.lab.skills.find(skill => skill?.id === "metal_thrust");
    const boundary = center + thrust.range * p.face;
    ctx.save();
    ctx.font = "16px sans-serif";
    ctx.textAlign = "center";
    for (const enemy of this.enemies) {
      const x = enemy.x + enemy.w / 2;
      const distance = Math.round((x - center) * p.face);
      ctx.fillStyle = distance < 0 || distance > thrust.range ? "#b9c1cb" : "#ffe5a6";
      ctx.fillText(distance < 0 ? "后 " + -distance : String(distance), x, enemy.y - 17);
    }
    ctx.fillStyle = "#f2bd61";
    ctx.fillRect(boundary - 1, this.floorY - 13, 2, 13);
    ctx.fillText("射程 " + thrust.range, boundary, this.floorY + 19);
    ctx.restore();
  }

  drawPlayerCanvas(ctx, p, actionState, bladeVfx) {
    const paintFlame = (length, rotation = Math.PI / 2) => {
      if (!bladeVfx) return;
      ctx.save();
      ctx.rotate(rotation);
      globalThis.DaoBladeGoldBasics.paintBlade(ctx, bladeVfx, length);
      ctx.restore();
    };
    const hitFlicker = p.hp > 0 && p.invuln > 0 && Math.floor(p.invuln * 20) % 2;
    const x = Math.round(p.x), y = Math.round(p.y);
    const guard=p.hp>0 ? p.guardAction : null;
    const basic=p.hp>0 ? p.basicAction : null;
    const running = !guard && !basic && p.onGround && Math.abs(p.vx) > 35;
    const bob = basic?.phase==="landing_recovery" ? 4 :
      running ? Math.round(Math.sin(p.animTime * 15) * 2) : 0;
    const step = guard?.kind==="stagger" ? Math.sin((p.animTime-guard.started)/guard.duration*Math.PI*2)*6
      : running ? Math.sin(p.animTime * 15) * 4 : 0;
    ctx.fillStyle = "rgba(0,0,0,.35)";
    ctx.fillRect(x - 5, y + p.h - 3, p.w + 14, 6);
    ctx.save();
    if (hitFlicker) ctx.globalAlpha = .38;
    const thrust = actionState?.skill_id === "metal_thrust" && actionState.skill_phase
      ? globalThis.DaoBladeCharacterArt?.thrustPose(actionState.skill_phase, actionState.skill_progress, 1.15) : null;
    const face = guard?.facing ?? ((thrust || this.frontDashOnly) ? actionState?.facing ?? p.face : p.face);
    if (face < 0) { ctx.translate(x + p.w, y + bob); ctx.scale(-1, 1); } else ctx.translate(x, y + bob);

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

    if (guard) {
      const {offset,angle}=CONTROLLER.guardCanvasGrip(p);
      ctx.save();ctx.translate(p.w/2+offset[0],p.h+offset[1]);ctx.rotate(angle);
      ctx.fillStyle="#dce8ee";ctx.fillRect(-2,-51,5,46);
      ctx.fillStyle="#dfad4c";ctx.fillRect(-7,-7,15,4);
      ctx.fillStyle="#475967";ctx.fillRect(-2,-3,5,10);paintFlame(50,0);ctx.restore();
    } else if (p.blocking) {
      ctx.save(); ctx.translate(30, 34); ctx.rotate(-.78); ctx.fillStyle = "#dce8ee"; ctx.fillRect(-3, -28, 6, 59); ctx.fillStyle = "#dfad4c"; ctx.fillRect(-8, 17, 16, 5); ctx.restore();
      ctx.strokeStyle = p.blockFlash > 0 ? "#fff0a5" : "rgba(126,196,229,.72)"; ctx.lineWidth = p.blockFlash > 0 ? 6 : 3;
      ctx.beginPath(); ctx.moveTo(50, 11); ctx.lineTo(61, 23); ctx.lineTo(61, 46); ctx.lineTo(50, 58); ctx.lineTo(39, 46); ctx.lineTo(39, 23); ctx.closePath(); ctx.stroke();
      ctx.fillStyle = "rgba(78,178,224,.12)"; ctx.fill();
    } else if (p.slash > 0) {
      const progress = 1 - p.slash / p.slashDuration;
      const start = p.combo === 2 ? 1.65 : p.combo === 3 ? -.15 : -1.25;
      const sweep = p.combo === 2 ? -2.45 : p.combo === 3 ? 3.5 : 2.35;
      const angle = start + sweep * progress;
      ctx.save(); ctx.translate(31, 34); ctx.rotate(angle); ctx.fillStyle = "#dfad4c"; ctx.fillRect(-7, -4, 14, 7); ctx.fillStyle = "#eef5f5"; ctx.fillRect(4, -2, p.combo === 3 ? 63 : 52, 5); ctx.fillStyle = "#91a8b8"; ctx.fillRect(15, 3, 40, 2); paintFlame(p.combo === 3 ? 66 : 54); ctx.restore();
      if (feedback.particles !== false) {
        ctx.strokeStyle = elementColor(this.stats.primary); ctx.globalAlpha = .25 + Math.sin(progress * Math.PI) * .7; ctx.lineWidth = p.combo === 3 ? 11 : 7; ctx.beginPath();
        if (p.combo === 2) ctx.arc(30, 34, 58, 1.8, -.85, true); else ctx.arc(30, 34, p.combo === 3 ? 70 : 58, -1.35, 1.1); ctx.stroke(); ctx.globalAlpha = 1;
      }
      if (p.combo === 3 && this.stats.primary === "metal") { ctx.fillStyle = "rgba(231,228,214,.58)"; ctx.fillRect(72, 27, 65, 7); }
      if (p.combo === 3 && this.stats.primary === "earth") { ctx.fillStyle = "rgba(207,152,73,.54)"; ctx.fillRect(44, 57, 90, 10); }
    } else if (thrust) {
      const [gripX, gripY] = globalThis.DaoBladeCharacterArt.thrustGrip(thrust);
      ctx.save();
      ctx.translate(p.w / 2 + gripX, p.h + gripY - bob);
      ctx.rotate(thrust.weaponAngle - Math.PI / 2);
      ctx.fillStyle = "#dfad4c"; ctx.fillRect(-6, -3, 13, 6);
      ctx.fillStyle = "#fff1cb"; ctx.fillRect(7, -2, 43, 4);
      paintFlame(49);
      ctx.restore();
    } else if (basic) {
      const angle={windup:-.38,rise:-1.95,dive:.72,advance:0,retreat:-.55,brake:-.22,landing_recovery:.52}[basic.phase] ?? -.42;
      ctx.save();ctx.translate(28,32);ctx.rotate(angle);
      ctx.fillStyle="#d9b17d";ctx.fillRect(-6,-4,13,8);
      ctx.fillStyle="#eaf5ff";ctx.fillRect(7,-2,41,4);paintFlame(47);ctx.restore();
    } else if (p.qiCast > 0) {
      ctx.fillStyle = "#dfad4c"; ctx.fillRect(27, 30, 11, 6); ctx.fillStyle = "#eaf7ff"; ctx.fillRect(35, 31, 48, 4);
      ctx.save(); ctx.translate(33, 33); paintFlame(49); ctx.restore();
      ctx.strokeStyle = elementColor(this.stats.primary); ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(42, 34, 20 + p.qiCast * 35, 0, Math.PI * 2); ctx.stroke();
      if (p.skillPose) {
        ctx.fillStyle = elementColor(this.stats.primary);
        ctx.fillRect(43, 3, 25, 3); ctx.fillRect(46, 11, 21, 3); ctx.fillRect(48, 19, 17, 3);
        ctx.fillStyle = "#fff4d3"; ctx.fillRect(55, 4, 4, 17);
      }
    } else {
      ctx.save(); ctx.translate(28, 30); ctx.rotate(-.58); ctx.fillStyle = "#dfad4c"; ctx.fillRect(-5, -3, 13, 6); ctx.fillStyle = "#dce8ee"; ctx.fillRect(7, -2, 43, 4); paintFlame(49); ctx.restore();
    }
    ctx.restore();
    if (p.dash > 0) { ctx.fillStyle = elementColor(this.stats.primary); ctx.globalAlpha = .25; ctx.fillRect(x - p.face * 26, y + 10, p.w, p.h - 18); ctx.globalAlpha = 1; }
    if (p.shield > 0) { ctx.strokeStyle = "#dfad4c"; ctx.lineWidth = 3; ctx.strokeRect(x - 5, y - 5, p.w + 10, p.h + 10); }
  }

  drawEnemy(ctx, enemy) {
    if(enemy.kind!=="dummy"&&this.enemyArt?.draw(ctx,this.realmKey,this.enemyArt.states.get(enemy.id),{impact:this.presentation?.impact(enemy.id,enemy.kind==="boss"),telegraph:false}))return;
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
    if(shot.type==="goldQi"){
      if(facing<0)ctx.translate(-shot.w,0);
      if(Number.isInteger(shot.stage)){
        const fire=shot.stage===2, middle=shot.h/2, tail=[26,43,53][shot.stage];
        ctx.fillStyle=fire?"#e8472c":"#bb862b";
        ctx.beginPath();ctx.moveTo(-tail,middle);ctx.lineTo(11,2);
        ctx.lineTo(30,middle);ctx.lineTo(10,shot.h-2);ctx.closePath();ctx.fill();
        if(shot.stage>0){
          ctx.fillStyle=fire?"#ff9146":"#fdd57d";
          ctx.fillRect(-tail*.55,middle-4,tail*.85,8);
          ctx.fillRect(-tail*.75,middle+5,tail*.52,2);
        }
        ctx.fillStyle="#fff7d9";ctx.fillRect(-tail*.35,middle-1,29+tail*.35,3);
        ctx.restore();
        return;
      }
      ctx.fillStyle="#645448";
      ctx.beginPath();ctx.moveTo(-13,10);ctx.lineTo(14,4);ctx.lineTo(30,10);ctx.lineTo(13,15);ctx.closePath();ctx.fill();
      ctx.fillStyle="#eac785";ctx.fillRect(0,8,24,5);
      ctx.fillStyle="#fff8e2";ctx.fillRect(4,9,25,2);
      if(shot.charged){
        ctx.fillStyle="#f58c57";ctx.fillRect(-7,12,4,2);ctx.fillRect(-13,6,2,2);
      }
    } else if (shot.type === "swordQi") {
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
    const x = 20, y = 72, w = 210; ctx.fillStyle = "rgba(4,9,16,.72)"; ctx.fillRect(x - 8, y - 8, w + 16, 30); ctx.fillStyle = "#405269"; ctx.fillRect(x, y + 5, w, 4);
    ctx.fillStyle = "#f1eadb"; ctx.fillRect(x + this.player.x / this.worldWidth * w - 3, y, 6, 14);
    this.enemies.filter(e => !e.dead).forEach(e => { ctx.fillStyle = e.kind === "boss" ? "#dfad4c" : this.element.color; ctx.fillRect(x + e.x / this.worldWidth * w - 2, y + 3, e.kind === "boss" ? 7 : 4, e.kind === "boss" ? 8 : 5); });
  }
}

function bindUi() {
  window.addEventListener("error",event=>{const notice=$("#runtime-error");if(notice){notice.hidden=false;notice.textContent="运行异常，请保留存档并反馈："+event.message;}});

  $("#entry-auth-form").addEventListener("submit", event => { event.preventDefault(); void submitAccount(entryMode === "register" ? "register" : "login", true); });
  $("#entry-tab-login").addEventListener("click", () => showEntry("login"));
  $("#entry-tab-register").addEventListener("click", () => showEntry("register"));
  $("#entry-continue").addEventListener("click", enterVillage);
  $("#entry-switch").addEventListener("click", () => { void leaveAccountForEntry(); });
  $("#entry-guest").addEventListener("click", () => { void enterGuest(); });
  $("#entry-retry").addEventListener("click", () => { void initializeSession(); });

  $("#result-dialog").addEventListener("cancel", event => event.preventDefault());
  $("#restore-checkpoint").addEventListener("click", restoreCheckpoint);
  $("#account-login").addEventListener("click", () => $("#account-dialog").showModal());
  $("#village-menu-toggle").addEventListener("click", () => { const menu = $("#village-menu"); menu.hidden = !menu.hidden; $("#village-menu-toggle").setAttribute("aria-expanded", String(!menu.hidden)); if (!menu.hidden) menu.querySelector("button")?.focus(); });
  $("#village-settings").addEventListener("click", () => { closeVillageMenu(); $("#settings-run").click(); });
  $("#village-account-action").addEventListener("click", () => { closeVillageMenu(); $(currentUser ? "#account-logout" : "#account-login").click(); });
  $("#village-import-action").addEventListener("click", () => { closeVillageMenu(); $("#account-import").click(); });
  document.addEventListener?.("click", event => { if (!event.target.closest?.(".village-menu-wrap")) closeVillageMenu(); });
  window.addEventListener("keydown", event => { if (event.code === "Escape" && !$("#village-menu").hidden) { event.preventDefault(); closeVillageMenu(); $("#village-menu-toggle").focus(); } });
  $("#close-account").addEventListener("click", () => $("#account-dialog").close());
  $("#submit-login").addEventListener("click", () => submitAccount("login"));
  $("#submit-register").addEventListener("click", () => submitAccount("register"));
  $("#account-logout").addEventListener("click", () => { void leaveAccountForEntry(); });
  $("#account-import").addEventListener("click", async () => {
    if(globalThis.DaoBladeSaves){try{await globalThis.DaoBladeSaves.reselect();}catch(e){showToast(e.message,true);}return;}
    if (!currentUser || !window.confirm("仅当账号没有存档时可以导入游客存档。确定导入吗？")) return;
    try {
      const response = await fetch("/api/auth/import-guest", { method: "POST", headers: { "X-CSRF-Token": csrfToken } });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "导入失败");
      await globalThis.DaoBladeJourneyUI?.load();
      showToast("游客存档已导入当前账号");
    } catch (error) { showToast(error.message, true); }
  });
  $$(".nav-button").forEach(button => button.addEventListener("click", () => showPanel(button.dataset.panel)));
  $$('[data-go]').forEach(button => button.addEventListener("click", () => showPanel(button.dataset.go)));
  $("#village-window-close")?.addEventListener("click", () => showPanel("sanctuary"));
  $("#village-window-backdrop")?.addEventListener("click", () => showPanel("sanctuary"));
  window.addEventListener("keydown", event => {
    if (event.code === "Escape" && document.body?.classList?.contains("village-window-open") && !document.querySelector("dialog[open]")) {
      event.preventDefault(); showPanel("sanctuary");
    }
  });
  $("#confirm-socket").addEventListener("click", confirmSocket);
  $("#socket-dialog").addEventListener("close", () => { if (!keepSocketPreview) pendingSocket = null; keepSocketPreview = false; });
  $("#preview-practice").addEventListener("click", () => { keepSocketPreview = true; startRealm("fire", { practice: true, state: previewSocketState() }); });
  $("#practice-run").addEventListener("click", () => startRealm("fire", { practice: true, state: previewSocketState() }));
  $("#pause-run").addEventListener("click", () => activeGame?.setPause(true));
  $("#resume-run").addEventListener("click", () => activeGame?.setPause(false));
  $("#retry-run").addEventListener("click", () => { if(activeGame?.labRun){void activeGame.restartLab();return;} if (activeGame) startRealm(activeGame.realmKey, { practice: activeGame.practice, bossPractice: activeGame.bossPractice, labCompiled: activeGame.lab, state: activeGame.practice ? previewSocketState() : saveData }); });
  $("#quit-run").addEventListener("click", () => activeGame?.quit());
  $("#leave-run").addEventListener("click", () => activeGame?.quit());
  $("#settings-run").addEventListener("click", () => { activeGame?.setPause(true); globalThis.DaoBladeVillage?.clearInput?.(); renderControls(); $("#settings-dialog").showModal(); });
  $("#shake-toggle").checked = feedback.shake;
  $("#sound-toggle").checked = feedback.sound;
  $("#combat-text-toggle").checked = feedback.combatText;
  $("#particles-toggle").checked = feedback.particles!==false;
  for (const [id, key] of [["shake-toggle", "shake"], ["sound-toggle", "sound"], ["combat-text-toggle", "combatText"], ["particles-toggle", "particles"]]) {
    $(`#${id}`).addEventListener("change", event => {
      feedback[key] = event.target.checked;
      if (key === "sound" && !feedback.sound) {battleAudio?.stop();activeGame?.palace?.score?.stop()}
      if(key==="particles"&&!feedback.particles&&activeGame){activeGame.particles=[];activeGame.fx?.clear();}
      if (key === "combatText" && !feedback.combatText) activeGame?.feedbackLayer?.clear();
      localStorage.setItem("daoblade-feedback", JSON.stringify(feedback));
    });
  }
  $("#settings-dialog").addEventListener("close", () => { if (pendingRebindListener) window.removeEventListener("keydown", pendingRebindListener, true); pendingRebindListener = null; });
  $("#close-settings").addEventListener("click", () => $("#settings-dialog").close());
  $("#reset-controls").addEventListener("click", () => { controls = { ...DEFAULT_CONTROLS }; localStorage.setItem("daoblade-controls", JSON.stringify(controls)); renderControls(); });
  $("#return-sanctuary").addEventListener("click", event => {
    event.preventDefault(); $("#result-dialog").close();
    const target=activeGame?.journey?"sanctuary":activeGame?.labRun||activeGame?.bossPractice?"arraylab":"sanctuary"; activeGame?.destroy(); activeGame = null; showPanel(target);
  });
  $("#continue-checkpoint").addEventListener("click", continueCheckpoint);
  $("#retry-result").addEventListener("click", event => {
    event.preventDefault(); $("#result-dialog").close();
    if(activeGame?.labRun){void activeGame.restartLab();return;}
    if(activeGame?.bossPractice){startRealm(activeGame.realmKey,{bossPractice:true,labCompiled:activeGame.lab});return;}
    if (activeGame) startRealm(activeGame.realmKey);
  });
  renderControls();
}

globalThis.DaoBladeEntry={show:showEntry,enter:enterVillage,logout:leaveAccountForEntry};
bindUi();
initializeSession();
