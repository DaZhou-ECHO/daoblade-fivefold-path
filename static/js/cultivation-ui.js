"use strict";
(function(root) {
  const $ = id => document.getElementById(id);
  const editor = $("cultivation-editor");
  if (!editor) return;

  const esc = value => String(value ?? "").replace(/[&<>"']/g, c => (
    {"&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;"}[c]
  ));
  const statNames = {
    max_hp:"最大气血", max_qi:"最大剑意", qi_regen:"自然回气／秒",
    defense:"防御", slash_damage:"普通劈砍基础伤害", move_speed:"移动速度",
    qi_cast_discount:"基础剑气节省剑意",
  };
  const compass = ["xun","li","kun","zhen","heart","dui","gen","kan","qian"];
  const defaults = ["Q","E","R","T"];
  const describeStats = (stats = {}, signed = false) => Object.entries(stats)
    .filter(([key,value]) => statNames[key] && value)
    .map(([key,value]) => statNames[key] + " " + ((value > 0 || !signed) ? "+" : "") + Number(value.toFixed(2)));
  let snapshot = null, preview = null, previewToken = 0, previewTimer = null, previewDraft = "";
  let practice = null, practiceFrame = 0, practiceToken = 0, practiceReturn = null;
  let selectedSkill = null;
  const demoSlots = {metal_thrust:0, fire_brand:1, retreat_slash:2, sword_ultimate:3};
  const controller = root.DaoBladeController;
  const actionBySlot = controller.skillActions;
  const normalSwordLabel = qingfeng => qingfeng ? "青锋四式" : "旧式三连";
  function practiceCanvasMeasure(canvas) {
    const viewport = canvas.parentElement;
    const desktopAtTwo = root.matchMedia("(resolution: 2dppx) and (pointer: fine)");
    return () => {
      if (!desktopAtTwo.matches) return canvas.getBoundingClientRect();
      const rect = viewport.getBoundingClientRect();
      if (!rect.width || !rect.height) return rect;
      // Measure the stable layout box. Only the composed bitmap is pixel-aligned.
      const snap = value => Math.round(value * 2) / 2;
      const values = {
        "--practice-left": snap(rect.left) - rect.left,
        "--practice-top": snap(rect.top) - rect.top,
        "--practice-width": snap(rect.width),
        "--practice-height": snap(rect.height)
      };
      for (const [name, value] of Object.entries(values)) {
        const pixels = value + "px";
        if (canvas.style.getPropertyValue(name) !== pixels) canvas.style.setProperty(name, pixels);
      }
      return rect;
    };
  }

  const api = () => root.DaoBladeJourneyUI;
  const live = () => snapshot?.draft?.cultivation_v2;
  const config = () => snapshot?.config?.cultivation_v2;
  const beads = () => {
    const rows = [...(snapshot?.state?.beads || []), ...(snapshot?.state?.cultivation_legacy_beads || [])];
    return [...new Map(rows.map(bead => [bead.id, bead])).values()];
  };
  const goldFire = draft => draft?.primary === "metal" && draft.secondary === "fire";
  const slotName = i => i === 3 ? "终极槽" : "基础槽 " + (i + 1);
  const keyLabel = i => root.DaoBladeKeyLabel?.(i) || defaults[i];
  const activeCatalog = () => config()?.gold_fire_basics ?? config()?.gold_fire_skills ?? config()?.skills;
  const skillName = id => activeCatalog()?.find(skill => skill.id === id)?.name || "空位";
  function draftStatus() {
    const draft = live();
    if (!snapshot || !draft) return "";
    return JSON.stringify(draft);
  }
  function toggleDisabled(disabled) {
    editor.querySelectorAll("select, input, [data-cultivation-edit]").forEach(control => { control.disabled = disabled; });
  }
  function editable() {
    return Boolean(snapshot && live() && !snapshot.busy && !snapshot.blocked &&
      !snapshot.migrationRequired && !snapshot.state.active_trial);
  }
  function apply(change, refocus) {
    try {
      api().editCultivation(change);
      if (refocus) editor.querySelector(refocus)?.focus({preventScroll:true});
    } catch (error) {
      $("cultivation-error").textContent = error.message;
    }
  }
  function currentStats() {
    return previewDraft === draftStatus() ? preview : (snapshot?.dirty ? null : snapshot?.savedCompiled);
  }
  function renderStats() {
    const saved = snapshot?.savedCompiled;
    const draft = currentStats();
    const stats = describeStats(draft?.bead_stats);
    const delta = Object.fromEntries(Object.keys(statNames).map(key => [
      key, (draft?.bead_stats?.[key] || 0) - (saved?.bead_stats?.[key] || 0),
    ]));
    const change = describeStats(delta, true);
    $("cultivation-stat-summary").textContent = !draft ? "正在核对草稿……" :
      (stats.join(" · ") || "当前没有生效词条") + (snapshot.dirty && change.length ? "｜相对已保存：" + change.join(" · ") : "");
    const definitions = config()?.sets || [];
    const inventory = new Map(beads().map(bead => [bead.id, bead]));
    $("cultivation-sets").innerHTML = (draft?.set_progress || []).map(set => {
      const model = definitions.find(entry => entry.id === set.id);
      const missing = (set.missing || []).map(id => inventory.get(id)?.name ||
        snapshot.config.catalog?.find(item => item.id === id)?.name || id);
      const bonus = model ? describeStats({[model.stat]:model.bonus}).join("") : "";
      return '<li><strong>' + esc(set.name) + ' ' + esc(set.count) + '/3</strong> · ' + esc(set.active ? "已生效" : "未生效") +
        (bonus ? ' · ' + esc(bonus) : '') + (missing.length ? '<small>缺少 ' + esc(missing.join("、")) + '</small>' : '') + '</li>';
    }).join("");
  }
  function queuePreview() {
    clearTimeout(previewTimer);
    const ticket = ++previewToken;
    if (!editable() || !snapshot.dirty) return;
    const build = live(), key = draftStatus();
    if (previewDraft === key && preview) return;
    previewTimer = setTimeout(async () => {
      try {
        const result = await api().previewBuild({cultivation_v2: build});
        if (ticket !== previewToken || key !== draftStatus()) return;
        preview = result.compiled;
        previewDraft = key;
        renderStats();
      } catch (error) {
        if (ticket === previewToken) $("cultivation-stat-summary").textContent = error.message;
      }
    }, 160);
  }
  function renderSlots(draft, skills, supported, canEdit) {
    $("cultivation-slots").innerHTML = draft.slots.map((id, i) => {
      const type = i === 3 ? "ultimate" : "basic";
      const available = supported ? skills.filter(skill => skill.type === type && draft.victories >= skill.required_wins) : [];
      const options = available.map(skill => '<option value="' + esc(skill.id) + '"' +
        (id === skill.id ? " selected" : "") + '>' + esc(skill.name) + '</option>').join("");
      return '<label class="cultivation-slot' + (i === 3 ? " ultimate" : "") + '"><span><strong>' +
        esc(keyLabel(i)) + '</strong> ' + slotName(i) + '</span><select aria-label="' + slotName(i) +
        '" data-cultivation-slot="' + i + '"' + (!canEdit || !supported ? " disabled" : "") + '><option value="">' +
        (supported ? "空位" : "待完成") + '</option>' + options + '</select></label>';
    }).join("");
    $("cultivation-slots").querySelectorAll("[data-cultivation-slot]").forEach(select => {
      select.onchange = () => apply({slot:Number(select.dataset.cultivationSlot), skill:select.value || null},
        '[data-cultivation-slot="' + select.dataset.cultivationSlot + '"]');
    });
  }
  function thrustOption(enhancement) {
    const option=config().thrust_enhancements.find(item => item.id === enhancement);
    return option && {...option, ...config().gold_fire_basic_upgrades?.[enhancement], name:option.name};
  }
  function skillDetails(skill, draft, base = false) {
    const ranked = !base && draft.victories >= 2;
    const stats = ranked && skill.id === "metal_thrust" ? thrustOption(draft.enhancement) ?? skill : skill;
    if (skill.mechanic === "forge_edge") return stats.cost+" 剑意 · "+skill.charges+" 次 · "+skill.duration+
      " 秒 · 伤害 ×"+skill.damage_scale.toFixed(2)+" · 攻击距离 +"+stats.reach_bonus+" · 冷却 "+skill.cooldown+" 秒";
    if (skill.mechanic === "thunder_cross") return skill.cost+" 剑意 · 前冲 "+skill.advance_distance+
      " · 金伤 "+skill.damage+" · "+skill.recast_window.toFixed(2)+" 秒再按 · 火伤 "+
      (ranked ? config().gold_fire_advanced_slam.fire_damage : skill.fire_damage)+" · 冷却 "+skill.cooldown+" 秒";
    if (skill.mechanic === "leap_slam") {
      const advanced = skill.id === "retreat_slash" ? config().gold_fire_advanced_rotating_slam
        : config().gold_fire_advanced_slam;
      return skill.cost+" 剑意 · 金伤 "+skill.damage+" · 火伤 "+
        (ranked ? advanced?.fire_damage ?? skill.fire_damage : skill.fire_damage)+" · 冷却 "+skill.cooldown+" 秒";
    }
    if (skill.mechanic === "swallow_return") return skill.cost+" 剑意 · 突刺伤害 "+skill.damage+
      " · 命中后可撤 "+skill.retreat_distance+" · 向前位移上限 "+skill.advance_distance+" · 正面窄刃 "+skill.range+" · 拔锋伤害 ×"+skill.follow_scale.toFixed(2)+" · 冷却 "+skill.cooldown+" 秒";
    const burn = skill.burn_duration && (ranked ? config().fire_brand_advanced_duration : skill.burn_duration);
    return [skill.type === "ultimate" ? "100 剑势" : stats.cost + " 剑意",
      "射程 " + stats.range + " · 基础伤害 " + skill.damage,
      skill.cooldown ? "冷却 " + skill.cooldown + " 秒" : "",
      skill.max_targets < 99 ? "最多 " + skill.max_targets + " 个目标" : "",
      burn ? "灼烧 " + burn + " 秒" : "",
      skill.tip_bonus ? "剑尖 " + (skill.tip_distance ?? Number((stats.range * skill.tip_start).toFixed(2))) + "–" + stats.range + " · 首个目标伤害 +" + skill.tip_bonus : "",
      skill.retreat_distance ? "后撤最多 " + skill.retreat_distance : ""].filter(Boolean).join(" · ");
  }

  function renderEnhancements(draft, skills, canEdit) {
    const section = $("cultivation-enhancements");
    section.hidden = draft.victories < 2;
    if (section.hidden) return;
    const base = skills.find(skill => skill.id === "metal_thrust");
    const saved = snapshot.state.cultivation_v2;
    const slot = draft.slots.indexOf(base.id);
    const savedSlot = goldFire(saved) ? saved.slots.indexOf(base.id) : -1;
    const slotText = index => index < 0 ? "未装配" : keyLabel(index) + " 槽";
    const values = stats => (base.mechanic ? "攻击距离 +" + stats.reach_bonus : "射程 " + stats.range)
      + " · 消耗 " + stats.cost + " 剑意";
    const describe = (enhancement, stats, index) =>
      (thrustOption(enhancement)?.name ?? "未强化") + " · " + values(stats) + " · " + slotText(index);
    const changed = !goldFire(saved) || draft.enhancement !== saved.enhancement || slot !== savedSlot;
    const currentStats = thrustOption(draft.enhancement) ?? base;
    const savedStats = snapshot.savedCompiled?.skills[savedSlot] ?? thrustOption(saved?.enhancement) ?? base;
    $("cultivation-enhancement-current").textContent =
      (changed ? "当前草稿" : "当前已保存") + " · " + describe(draft.enhancement, currentStats, slot) +
      (changed ? "｜已保存 · " + describe(saved?.enhancement, savedStats, savedSlot) : "");
    const fireUpgrades = [config().gold_fire_advanced_slam, config().gold_fire_advanced_rotating_slam].filter(Boolean);
    $("cultivation-enhancement-burn").textContent = base.mechanic
      ? "二胜同时提升火伤：" + fireUpgrades.map(skill=>skill.name+" "+skill.fire_damage+" 点").join("、")+"。"
      : "二胜同时将离火引灼烧延长至 " + config().fire_brand_advanced_duration + " 秒。";
    section.querySelectorAll("[data-cultivation-enhancement]").forEach(button => {
      const option = thrustOption(button.dataset.cultivationEnhancement);
      button.disabled = !canEdit;
      button.setAttribute("aria-pressed", String(draft.enhancement === option.id));
      button.innerHTML = "<strong>" + esc(option.name) + "</strong><small>" +
        esc(values(option) + " · " + slotText(slot)) + "</small>";
    });
  }

  function showSlotChange(skill, slots) {
    const current = slots.indexOf(skill.id);
    const destination = Number($("cultivation-choose-slots").querySelector("input:checked")?.value);
    const displaced = slots[destination];
    $("cultivation-slot-change").textContent =
      current === destination ? skill.name + "已在 " + keyLabel(destination) + " 槽" :
      current >= 0 && displaced ? keyLabel(current) + " 与 " + keyLabel(destination) + " 互换：" +
        skill.name + " → " + keyLabel(destination) + "，" + skillName(displaced) + " → " + keyLabel(current) :
      skill.name + " → " + keyLabel(destination) +
        (displaced ? "，" + skillName(displaced) + "卸下" : current >= 0 ? "，原槽留空" : "");
  }

  function renderTree(draft, skills, supported, canEdit) {
    const notes = $("cultivation-tree-note");
    const milestones = $("cultivation-milestones");
    milestones.hidden = !supported;
    if (!supported) {
      notes.textContent = "待完成 · 可以保存此组合并使用基础操作出战，四个专属槽暂不可用。";
      $("cultivation-tree").innerHTML = ["基础技能一","基础技能二","基础技能三","终极技能"].map(label =>
        '<li class="cultivation-skill-card locked"><strong>' + label + '</strong><small>待完成</small></li>'
      ).join("");
      $("cultivation-enhancements").hidden = true;
      return;
    }
    const wins = draft.victories;
    const [first,second,third,ultimate]=skills.map(skill=>skill.name);
    milestones.innerHTML = [["入门",first+"、"+second],["一胜",third],
      ["二胜",first+"强化、"+second+"进阶"],["三胜",ultimate]].map(([step,label], i) =>
      '<li class="' + (wins >= i ? 'reached' : '') + '"><strong>' + step +
      '</strong><span>' + label + '</span><small>' + (wins >= i ? '已达成' : '未达成') + '</small></li>').join("");
    notes.textContent = wins < 1 ? "下一步：金主火副完成首次正式试炼，解锁"+third+"。" :
      wins < 2 ? "下一步：第二次胜利解锁"+first+"选择和"+second+"强化。" :
      wins < 3 ? "下一步：第三次胜利解锁万剑归宗。" : "金火阶段已全部解锁。";
    $("cultivation-tree").innerHTML = skills.map(skill => {
      const ready = wins >= skill.required_wins;
      const equipped = draft.slots.indexOf(skill.id);
      return '<li class="cultivation-skill-card' + (ready ? "" : " locked") + '"><span class="cultivation-element" data-element="' +
        esc(skill.element) + '">' + esc(config().elements[skill.element]) + '</span><div><strong>' + esc(skill.name) +
        '</strong><p>' + esc(skill.description) + '</p><small>' + esc(skillDetails(skill,draft)) + '</small><small class="cultivation-slot-state">' + (ready ?
          equipped < 0 ? "可装配" : esc(keyLabel(equipped)) + " 槽 · " + (draft.slots[equipped] === snapshot.state.cultivation_v2?.slots[equipped] ? "已保存" : "草稿") :
          "需金火胜利 " + skill.required_wins + " 次") +
        '</small></div><div class="cultivation-card-actions"><button type="button" class="pixel-button small" data-cultivation-demo="' + esc(skill.id) + '"' +
        (!canEdit ? " disabled" : "") + '>' + (ready ? "试招" : "预演") +
        '</button><button type="button" class="pixel-button small" data-cultivation-skill="' + esc(skill.id) + '"' +
        (!ready || !canEdit ? " disabled" : "") + '>' + (ready ? "选择槽位" : "未解锁") + '</button></div></li>';
    }).join("");
    $("cultivation-tree").querySelectorAll("[data-cultivation-demo]").forEach(button => {
      button.onclick = run(() => tryPractice(skills.find(skill => skill.id === button.dataset.cultivationDemo)));
    });
    $("cultivation-tree").querySelectorAll("[data-cultivation-skill]").forEach(button => {
      button.onclick = () => {
        const skill = skills.find(item => item.id === button.dataset.cultivationSkill);
        if (!skill) return;
        selectedSkill = skill;
        let selectedSlot = draft.slots.indexOf(skill.id);
        if (selectedSlot < 0) selectedSlot = skill.type === "ultimate" ? 3 : [0,1,2].find(i => !draft.slots[i]) ?? 0;
        const allowed = skill.type === "ultimate" ? [3] : [0,1,2];
        $("cultivation-choose-copy").textContent = skill.name;
        $("cultivation-choose-detail").textContent = skillDetails(skill, draft);
        $("cultivation-choose-slots").innerHTML = allowed.map(i => '<label><input type="radio" name="cultivation-choose-slot" value="' +
          i + '"' + (i === selectedSlot ? " checked" : "") + '> ' + esc(keyLabel(i)) + ' · ' +
          slotName(i) + ' · ' + esc(skillName(draft.slots[i])) + '</label>').join("");
        $("cultivation-choose-slots").onchange = () => showSlotChange(skill, draft.slots);
        showSlotChange(skill, draft.slots);
        $("cultivation-skill-dialog").showModal();
      };
    });
    renderEnhancements(draft, skills, canEdit);
  }
  function renderEquipment(draft, canEdit) {
    const capacity = snapshot.config.ranks[snapshot.state.rank].capacity;
    const inventory = beads(), installed = new Set(draft.sockets);
    const entries = snapshot.savedCompiled?.bead_catalog || {};
    const sets = config().sets;
    $("cultivation-bead-capacity").textContent = "已装 " + installed.size + " / " + capacity + " · 共 " + inventory.length + " 颗";
    $("cultivation-inventory").innerHTML = inventory.map(bead => {
      const data = entries[bead.id];
      const set = sets.find(item => item.id === data?.set_id);
      const traits = describeStats(data?.stats);
      const historical = data?.affixes?.filter(affix => !affix.stat) || [];
      const activeAffixes = data?.affixes?.filter(affix => affix.stat) || [];
      const selected = installed.has(bead.id);
      return '<article class="cultivation-bead"><span class="cultivation-element" data-element="' + esc(bead.element) + '">' +
        esc(config().elements[bead.element]) + '</span><div><strong>' + esc(bead.name) + '</strong><small> Lv' +
        esc(bead.level) + ' · 经验 ' + esc(bead.xp) + (set ? " · " + esc(set.name) : "") + '</small><p>' +
        esc(traits.join(" · ") || "见生效数值") + '</p>' + (activeAffixes.length ? '<small>已计入：' +
        esc(activeAffixes.map(affix => affix.label).join("、")) + '</small>' : "") +
        (historical.length ? '<small>历史词条 · 仅保留记录：' +
        esc(historical.map(affix => affix.label).join("、")) + '</small>' : "") +
        '</div><button type="button" class="pixel-button small" data-cultivation-bead="' + esc(bead.id) + '"' +
        (!canEdit || (!selected && installed.size >= capacity) ? " disabled" : "") + '>' + (selected ? "取下" : "镶嵌") + '</button></article>';
    }).join("") || "<p>当前还没有灵珠。正式试炼胜利后可获得。</p>";
    $("cultivation-inventory").querySelectorAll("[data-cultivation-bead]").forEach(button => {
      button.onclick = () => {
        const id = button.dataset.cultivationBead, nodeIndex = inventory.findIndex(bead => bead.id === id);
        apply({bead:id});
        $("cultivation-inventory").querySelectorAll("[data-cultivation-bead]")[nodeIndex]?.focus({preventScroll:true});
      };
    });
    const directions = new Map(snapshot.config.palaces.map(palace => [palace.id, palace]));
    const effects = new Map(config().palaces.map(palace => [palace.id, palace]));
    $("cultivation-palace-summary").textContent = "当前 " + (directions.get(draft.palace)?.name || "") + "宫 · " +
      (effects.get(draft.palace)?.description || "");
    $("cultivation-palaces").innerHTML = compass.map(id => {
      if (id === "heart") return '<div class="cultivation-compass-center">剑心</div>';
      const p = directions.get(id), effect = effects.get(id);
      return '<button type="button" class="pixel-button" data-cultivation-palace="' + id + '" aria-pressed="' +
        (id === draft.palace) + '"' + (!canEdit ? " disabled" : "") + '><span aria-hidden="true">' + esc(p.symbol) +
        '</span><strong>' + esc(p.name) + '宫 · ' + esc(p.direction) + '</strong><small>' + esc(effect?.description) + '</small></button>';
    }).join("");
    $("cultivation-palaces").querySelectorAll("[data-cultivation-palace]").forEach(button => {
      button.onclick = () => apply({palace:button.dataset.cultivationPalace}, '[data-cultivation-palace="' + button.dataset.cultivationPalace + '"]');
    });
  }
  function update(next) {
    const prior = snapshot;
    snapshot = next;
    if (!next) {
      ++previewToken;
      clearTimeout(previewTimer);
      preview = null;
      previewDraft = "";
      stopPractice();
      if ($("cultivation-skill-dialog").open) $("cultivation-skill-dialog").close();
      if ($("cultivation-migration-dialog").open) $("cultivation-migration-dialog").close();
    }
    if (prior && (!next || JSON.stringify(prior.draft) !== JSON.stringify(next.draft) || next.state.active_trial)) stopPractice();
    const needsMigration = Boolean(next?.migrationRequired);
    const draft = live(), canEdit = editable();
    $("cultivation-loading").hidden = Boolean(draft || needsMigration);
    $("cultivation-migration").hidden = !needsMigration;
    $("cultivation-fields").hidden = !draft || needsMigration;
    $("cultivation-error").textContent = next?.error || "";
    $("cultivation-reload").disabled = Boolean(next?.busy || next?.dirty);
    $("cultivation-discard").disabled = !next?.dirty || Boolean(next.busy || next.state.active_trial);
    $("cultivation-migration-open").disabled = Boolean(next?.busy || next?.blocked);
    $("cultivation-migration-confirm").disabled = Boolean(next?.busy || next?.blocked);
    if (!draft || needsMigration) return;
    const c = config(), supported = goldFire(draft), label = c.elements[draft.primary] + "主" + c.elements[draft.secondary] + "副";
    for (const [key,id] of [["primary","cultivation-primary"],["secondary","cultivation-secondary"]]) {
      const control = $(id);
      if (!control.options.length) control.innerHTML = Object.entries(c.elements).map(([value,name]) =>
        '<option value="' + esc(value) + '">' + esc(name) + '</option>').join("");
      control.value = draft[key];
    }
    toggleDisabled(!canEdit);
    $("cultivation-pair-label").textContent = label + (supported ? "" : " · 待完成");
    $("cultivation-save").disabled = !canEdit || (!next.dirty && draft.confirmed);
    $("cultivation-save").textContent = draft.confirmed ? "保存构筑" : "确认主副属性";
    const trial = next.state.active_trial;
    $("cultivation-status").textContent = trial ? "试炼进行中 · 本局构筑已冻结" :
      next.busy ? "正在与存档同步" : next.dirty ? "草稿未保存 · 请在出战前保存" :
      !draft.confirmed ? "选好主副属性和招式，再确认保存。" : "已保存";
    const compiled = trial ? trial.compiled : next.savedCompiled;
    const combatVersion = trial ? trial.combat_version ?? 1 : compiled?.combat_version;
    const normalSword = $("cultivation-normal-sword");
    normalSword.hidden = !trial && !next.state.cultivation_v2.confirmed;
    normalSword.textContent = (trial ? "本局普攻 · " : "已保存构筑普攻 · ") +
      normalSwordLabel(controller.usesQingfeng(compiled, combatVersion)) +
      (controller.usesQingfengFlow(compiled, combatVersion) ? " · 连势新版" : "");
    $("cultivation-practice").disabled = !canEdit || !supported || !draft.slots.some(Boolean);
    renderSlots(draft, activeCatalog(), supported, canEdit);
    renderTree(draft, activeCatalog(), supported, canEdit);
    renderEquipment(draft, canEdit);
    renderStats();
    queuePreview();
  }

  function disposePractice() {
    if (!practice) return;
    practice.clearInput();
    practice.disposed = true;
    practice.endBattleEvents("practice_closed");
    practice.feedbackLayer?.clear();
    practice.fx?.clear();
    practice.enemyArt?.clear();
    practice = null;
  }
  function stopPractice(close = true) {
    ++practiceToken;
    cancelAnimationFrame(practiceFrame);
    disposePractice();
    if (close && $("cultivation-practice-dialog").open) $("cultivation-practice-dialog").close();
    if (close) practiceReturn?.focus();
    practiceReturn = null;
  }
  async function tryPractice(skill = null) {
    const token = ++practiceToken;
    practiceReturn = document.activeElement;
    const draft = live();
    const unlocked = skill && draft.victories >= skill.required_wins;
    const equipped = skill ? draft.slots.indexOf(skill.id) : -1;
    const slot = skill ? (equipped < 0 ? demoSlots[skill.id] : equipped) : -1;
    const trialDraft = unlocked && equipped < 0
      ? {...draft, slots:draft.slots.map((value, i) => i === slot ? skill.id : value)} : draft;
    const {compiled} = await api().previewBuild({cultivation_v2:trialDraft}, true);
    if (token !== practiceToken || !$("panel-journey").classList.contains("active")) return;
    const canvas = $("cultivation-practice-canvas");
    const measureCanvas = practiceCanvasMeasure(canvas);
    const dialog = $("cultivation-practice-dialog");
    const controls = $("cultivation-practice-controls");
    const message = $("cultivation-practice-result");
    if (skill) {
      // 已学招式使用服务端编译结果。对未学招式，只在这个练习实例借用基础数据。
      const stats = unlocked ? compiled.skills[slot] : {...skill};
      compiled.skills = [null,null,null,null];
      compiled.skills[slot] = stats;
    }
    $("cultivation-practice-title").textContent = skill ? skill.name + (unlocked ? " · 试招" : " · 未习得预演") : "当前构筑 · 试招";
    $("cultivation-practice-detail").textContent = skill
      ? skillDetails(skill, draft, !unlocked) + "。可移动、转身后再出招。试招不计入存档。"
      : "点击画面后使用战斗按键，或点击下方招式。试招不计入存档。";
    if (!skill && compiled.gold_fire_skill_profile && !compiled.gold_fire_basic_profile) $("cultivation-practice-detail").textContent +=
      " 退斩从落脚点取144。贯锋的剑尖从180开始；近身用退斩后转防，挂符后也可走位或后闪取剑尖。";
    if (compiled.skills[3]?.recall_open) $("cultivation-practice-detail").textContent +=
      " 满剑势按 " + keyLabel(3) + " 布剑，剑线亮起后再点按收剑，也可等待自动收剑。";
    const thrustDemo = skill?.id === "metal_thrust" && !skill.mechanic;
    let basicTerrain="";
    let thrustGroup="near", retreatWall=false, strike=null, arrayMoving=false;
    let qingfengLayout="near", qingfengGuide=false, guardDrill="";
    const groupButtons = new Map();
    if (thrustDemo) $("cultivation-practice-detail").textContent +=
      " 木桩标示与角色中心的距离，最多贯穿前方两桩。转身后选择桩组可镜像重摆。";
    function reset() {
      const thrustFacing = practice?.player.face;
      disposePractice();
      practice = root.DaoBladeCreateSwordPractice(compiled, canvas, "pounce",
        {demoSkill:skill?.id, basicTerrain, thrustGroup, thrustFacing, retreatWall, arrayMoving, qingfengLayout, qingfengGuide, guardDrill, measureCanvas});
      strike = null;
      message.textContent = "选择招式开始。";
      practice.events?.subscribe(event => {
        if (event.skill_variant && (skill?.mechanic || compiled.gold_fire_basic_profile)) {
          const cue = {forge_applied:"炉火已附刃 · 四次出剑",forge_spent:"炉火剩余 "+event.amount+" 次",
            slam_land:"金锋触地",slam_fire:"炉火爆裂",thunder_recast_ready:"可再按本槽 · 后撤火斩",
            swallow_recast_ready:"刺中 · 可再按本槽后撤",
            swallow_follow_ready:"落脚 · 普攻可拔锋",basic_interrupted:"招式中断"}[event.outcome];
          if(cue) message.textContent=cue;
          if(event.type==="enemy_hit") message.textContent=(event.phase==="thunder_fire"?"回焰":event.phase==="fire"?"火爆":"命中")+" · "+Math.round(event.amount)+" 伤害";
          return;
        }
        if (practice.swordGuard) {
          const riposte=practice.heldSwordGuard?"贴锋回斩":"回锋";
          if (event.type==="player_parried") message.textContent="完美格挡 · 剑意 +8";
          if (event.type==="player_blocked") message.textContent=(event.outcome==="heavy" ? "重挡" : "普通挡")+" · 剑意 −"+event.guard_cost;
          if (event.type==="player_guard_broken") message.textContent="剑意不足 · 破防";
          if (event.action_id==="sword_riposte") {
            message.textContent=event.type==="enemy_hit" ? riposte+" · "+Math.round(event.amount)+" 伤害" : "完美格挡 · "+riposte+"起手";
            return;
          }
        }
        if (event.sword_form && ["slash_started","enemy_hit"].includes(event.type)) {
          const form=root.DaoBladeController.qingfeng.forms.find(entry=>entry.id===event.sword_form);
          if (event.type==="slash_started") {
            strike={id:"qingfeng",name:form.name,targets:new Set(),damage:0};
            message.textContent=form.name+" · "+(event.finisher?"淬锋蓄势":"起剑");
          } else if(strike?.id==="qingfeng"){
            strike.targets.add(event.target_id);strike.damage+=event.amount;
            message.textContent=strike.name+" · "+strike.targets.size+" 靶 · "+Math.round(strike.damage)+" 伤害";
          }
          return;
        }
        if(event.action_id==="sword_ultimate" && event.type==="skill_detail"){
          const prompt={array_windup:"聚剑中 · 等待剑线落位",array_deployed:"剑线已固定 · 可以移动",
            array_ready:"按 "+keyLabel(3)+" 收剑，或等自动收剑",array_cancelled:"剑阵中断",
            array_missed:"收剑挥空 · 直击 0 个目标"}[event.outcome];
          if(prompt){
            message.textContent=prompt;
            return;
          }
        }
        if (!skill && practice.goldAction && event.type==="skill_detail") {
          const label={started:"闪避已受理，余",completed:"闪避位移 ",vulnerable:"金纹易伤 ",
            ...(event.action_id==="gold_qi" && {ignited:"普通灼烧 "}),
            vulnerability_used:"普攻消耗易伤 ",back_follow:"后闪接剑气，耗剑意 ",tap:"剑气，耗剑意 ",charged:"蓄力剑气，耗剑意 "}[event.outcome];
          if(label){
            const suffix=event.outcome==="completed"?" 像素":event.outcome==="started"?" 格":
              ["vulnerable","ignited"].includes(event.outcome)?" 秒":"";
            const value=event.outcome==="vulnerability_used"? "+"+Math.round(event.amount*100)+"%":Math.round(event.amount)+suffix;
            message.textContent=label+value;
            return;
          }
        }
        if (event.type === "skill_released") {
          strike = {name:skillName(event.action_id), id:event.action_id, targets:new Set(), damage:0, burn:0};
        } else if (strike && event.type === "skill_detail" && event.action_id === strike.id) {
          if (event.outcome === "tip_hit") strike.tip = event.amount;
          if (event.outcome === "ignited") strike.ignited = event.amount;
          if (event.outcome === "fire_brand_cashout") strike.cashout = event.amount;
          if (event.outcome === "retreat" || event.outcome === "retreat_blocked") {
            strike.retreat = Math.round(event.amount);
            strike.blocked = event.outcome === "retreat_blocked";
          }
        } else if (strike && event.type === "enemy_hit") {
          if (event.action_id === "journey_" + strike.id) {
            strike.targets.add(event.target_id);
            strike.damage += event.amount;
          } else if (strike.id === "fire_brand" && event.action_id === "lab_burn") {
            strike.burn += event.amount;
          }
        } else return;
        if (strike) message.textContent = strike.name + " · 释放｜直击 " + strike.targets.size +
          " 个目标 · 伤害 " + Math.round(strike.damage) + (strike.burn ? " · 灼烧累计 " + Math.round(strike.burn) : "") +
          (strike.tip ? " · 剑尖 +" + strike.tip : "") + (strike.ignited ? " · 挂火 " + strike.ignited + " 秒" : "") +
          (strike.cashout ? " · 提前兑现 " + strike.cashout + " 跳" : "") +
          (strike.retreat !== undefined ? " · 实际后撤 " + strike.retreat + (strike.blocked ? "（地形截停）" : "") : "") +
          (thrustDemo ? " · 消耗 " + compiled.skills[slot].cost + " 剑意" : "");
      });
      practice.draw();
      canvas.focus();
    }
    controls.replaceChildren();
    dialog.showModal();
    reset();
    function control(text, handler) {
      const button = document.createElement("button");
      button.className = "pixel-button small";
      button.type = "button";
      button.textContent = text;
      button.onclick = handler;
      controls.append(button);
      return button;
    }
    compiled.skills.forEach((entry, i) => {
      if (entry) control(keyLabel(i) + " · " + entry.name, () => {
        canvas.focus();
        const p = practice?.player;
        if (!p) return;
        if(i===3 && (practice.swordArray || practice.swordCast?.array)){
          practice.performAction(actionBySlot[i]);
          return;
        }
        if (root.DaoBladeGoldBasics?.recast(practice,i)) {
          practice.performAction(actionBySlot[i]);return;
        }
        if (p.skillCooldowns[i] > 0 || (i === 3 ? p.swordMomentum < 100 : p.qi < entry.cost)) {
          message.textContent = p.skillCooldowns[i] > 0 ? "招式冷却中。" : i === 3 ? "剑势未满。可重置后重演。" : "剑意不足。";
          return;
        }
        practice.performAction(actionBySlot[i]);
      }).dataset.practiceSlot = i;
    });
    if (thrustDemo) {
      for (const [group, label] of [["near", "近桩组"], ["far", "远桩组"], ["wall", "墙体对照"], ["height", "高低桩与矮墙"]]) {
        const button = control(label, () => {
          thrustGroup = group;
          for (const [id, item] of groupButtons) item.setAttribute("aria-pressed", String(id === group));
          reset();
        });
        button.dataset.thrustGroup = group;
        button.setAttribute("aria-pressed", String(group === thrustGroup));
        groupButtons.set(group, button);
      }
    }
    if (skill?.id==="sword_ultimate" && compiled.skills[3]?.recall_open) {
      control("切换至移动木偶", event => {
        arrayMoving=!arrayMoving;
        event.currentTarget.textContent=arrayMoving ? "切换至固定木桩" : "切换至移动木偶";
        reset();
      });
    }
    if (skill?.id === "retreat_slash" && !skill.mechanic) {
      control("切换至贴墙试招", event => {
        retreatWall = !retreatWall;
        event.currentTarget.textContent = retreatWall ? "切换至开阔试招" : "切换至贴墙试招";
        reset();
      }).dataset.retreatTerrain = "";
    }
    if (skill?.mechanic) {
      control("普攻",()=>{canvas.focus();practice?.performAction("slash");});
      if (skill.mechanic==="forge_edge") control("架剑",()=>{canvas.focus();practice?.performAction("block");});
      const layouts=[["","开阔"],["wall","墙体对照"]];
      if (skill.mechanic==="leap_slam") layouts.push(["ceiling","低顶"]);
      if (["swallow_return","thunder_cross"].includes(skill.mechanic)) layouts.push(["miss","远桩挥空"]);
      for (const [value,label] of layouts) control(label,()=>{basicTerrain=value;reset();}).dataset.basicTerrain=value;
    }
    if (!skill && practice.goldAction) {
      for(const [label,action] of [["前闪","dash"],...(practice.frontDashOnly?[]:[["后闪","dash_back"]]),["普攻","slash"]]){
        control(label,()=>{canvas.focus();practice?.performAction(action);});
      }
      const drill=document.createElement("select");
      drill.setAttribute("aria-label","格挡演武对手");
      for (const [id,label] of [["","固定靶"],["light","横斩木偶"],["heavy","冲锋木偶"],["shot","投射木偶"]]) {
        const option=document.createElement("option");
        option.value=id;option.textContent=label;drill.append(option);
      }
      drill.onchange=()=>{guardDrill=drill.value;reset();};
      controls.append(drill);
      control("架剑",()=>{canvas.focus();practice?.performAction("block");});
      $("cultivation-practice-detail").textContent+=" 选格挡对手后"+(practice.heldSwordGuard?"按住 ":"点按 ")+root.DaoBladeInputLabel("block")+(practice.heldSwordGuard?" 持续架剑。近身完美挡可贴锋回斩。":" 单次架剑。近身完美挡可回锋。")+"普通挡重击可按 "+root.DaoBladeInputLabel(practice.frontDashOnly?"dash":"dash_back")+(practice.frontDashOnly?" 缓冲前闪。":" 缓冲后闪。");
      const wave=control("剑气 · 可按住蓄力",()=>canvas.focus());
      wave.addEventListener("pointerdown",event=>{
        event.preventDefault();canvas.focus();
        wave.setPointerCapture(event.pointerId);practice?.performAction("qi");
      });
      wave.addEventListener("pointerup",()=>practice?.releaseSwordInput());
      wave.addEventListener("pointercancel",()=>practice?.clearInput());
      wave.addEventListener("keydown",event=>{
        if(!event.repeat && ["Space","Enter"].includes(event.code)){event.preventDefault();practice?.performAction("qi");}
      });
      wave.addEventListener("keyup",event=>{
        if(["Space","Enter"].includes(event.code)){event.preventDefault();practice?.releaseSwordInput();}
      });
    }
    if (!skill) {
      const hint = practice.qingfeng
        ? " · 在地面按节奏点按普攻。前三式收势可格挡或闪避。"
        : " · 按节奏点按普攻可接三连。";
      $("cultivation-practice-detail").textContent += " 演武普攻 · " + normalSwordLabel(practice.qingfeng) + (practice.qingfengFlow ? " · 连势新版" : "") + hint;
    }
    if (!skill && practice.qingfeng) {
      const layout=document.createElement("select");
      layout.setAttribute("aria-label","青锋四式靶位");
      for(const [id,label] of [["near","近身双桩"],["far","远距桩"],["high","高桩"],["wall","隔墙桩"]]){
        const option=document.createElement("option");
        option.value=id;option.textContent=label;layout.append(option);
      }
      layout.onchange=()=>{
        qingfengLayout=layout.value;
        const drill=controls.querySelector('[aria-label="格挡演武对手"]');
        if (drill) drill.value=guardDrill="";
        reset();
      };
      controls.append(layout);
      control("显示剑路",event=>{
        qingfengGuide=!qingfengGuide;practice.qingfengGuide=qingfengGuide;
        event.currentTarget.setAttribute("aria-pressed",String(qingfengGuide));
        canvas.focus();
      }).setAttribute("aria-pressed","false");
      const book=document.createElement("details");
      const summary=document.createElement("summary");
      summary.textContent="青锋四式剑谱";
      book.append(summary);
      for(const [title,note] of [
        ["照隙","取青萍剑「仙人画图」探锋意象。远距单靶，轻快试探。"],
        ["回澜","取公开资料中「苍龙探爪」的平斩意象。回身横斩近处双靶。"],
        ["起锋","取传统撩剑剑路。由低向高，收势可转防守。"],
        ["淬锋落岳","取《写真青萍剑》「立劈华山」招名意象。蓄势重劈，适合敌人露出空当。"],
      ]){
        const row=document.createElement("p"), name=document.createElement("strong");
        name.textContent=title+"　";row.append(name,note);book.append(row);
      }
      controls.append(book);
    }
    control("重置木桩和资源", reset).id = "cultivation-practice-reset";
    if (skill) control("转身", () => {
      if (practice && !practice.swordCast && !practice.player.qiCast && !practice.player.basicAction) practice.player.face *= -1;
      canvas.focus();
    });
    let last = performance.now();
    const tick = now => {
      if (token !== practiceToken || !practice) return;
      if (!practice.pause && !document.hidden) practice.advanceBattleFrame(Math.min(.05, (now - last) / 1000));
      practice.draw();
      last = now;
      const p = practice.player;
      const cue=practice.skillCue()?.text;
      $("cultivation-practice-status").textContent = "气血 " + Math.ceil(p.hp) + " · 剑意 " + Math.floor(p.qi) +
        " · 剑势 " + (p.swordMomentum || 0) + "/100" + (practice.goldAction ? " · "+practice.goldDashHud() : "") +
        (practice.swordGuard ? " · "+practice.swordGuardHud() : "") +
        (cue ? " · "+cue : "") + (practice.pause ? " · 已暂停" : "");
      practiceFrame = requestAnimationFrame(tick);
    };
    practiceFrame = requestAnimationFrame(tick);
  }
  const run = fn => async () => {
    try { await fn(); } catch (error) { $("cultivation-error").textContent = error.message; }
  };
  $("cultivation-primary").onchange = event => apply({primary:event.target.value});
  $("cultivation-secondary").onchange = event => apply({secondary:event.target.value});
  $("cultivation-save").onclick = run(() => api().saveDraft());
  $("cultivation-reload").onclick = run(() => api().load());
  $("cultivation-discard").onclick = () => api().discardDraft();
  $("cultivation-migration-open").onclick = run(() => api().previewUnify());
  $("cultivation-migration-confirm").onclick = async () => {
    $("cultivation-migration-error").textContent = "";
    $("cultivation-migration-confirm").disabled = true;
    try {
      await api().confirmCultivationMigration();
      $("cultivation-migration-dialog").close();
      if (!$("panel-journey").classList.contains("active")) {
        document.querySelector('[data-panel="journey"]')?.click();
      }
      root.DaoBladeBagua?.openTab("board");
      $("cultivation-status").textContent = "已升级存档。请确认新版主副属性与出战构筑。";
    } catch (error) {
      $("cultivation-migration-error").textContent = error.message;
    } finally {
      $("cultivation-migration-confirm").disabled = Boolean(snapshot?.busy || snapshot?.blocked);
    }
  };
  $("cultivation-migration-cancel").onclick = () => $("cultivation-migration-dialog").close();
  $("cultivation-practice").onclick = run(() => tryPractice());
  $("cultivation-practice-close").onclick = () => stopPractice();
  $("cultivation-practice-dialog").addEventListener("close", () => {
    if (!$("cultivation-practice-dialog").open && practice) stopPractice();
  });
  $("cultivation-practice-canvas").addEventListener("keydown", event => {
    if (event.code === "Escape") return;
    event.stopPropagation();
    practice?.keyDown(event);
  });
  $("cultivation-practice-canvas").addEventListener("keyup", event => {
    event.stopPropagation();
    practice?.keyUp(event);
  });
  root.addEventListener("blur", () => { if (practice) { practice.clearInput(); practice.pause = true; } });
  $("cultivation-practice-canvas").addEventListener("focus", () => { if (practice) practice.pause = false; });
  document.addEventListener("visibilitychange", () => {
    if (practice && document.hidden) {
      practice.clearInput();
      practice.pause = true;
    }
  });
  $("cultivation-skill-cancel").onclick = () => $("cultivation-skill-dialog").close();
  $("cultivation-skill-confirm").onclick = () => {
    if (!selectedSkill) return;
    const slot = $("cultivation-choose-slots").querySelector("input:checked");
    if (!slot) return;
    $("cultivation-skill-dialog").close();
    apply({slot:Number(slot.value), skill:selectedSkill.id}, '[data-cultivation-slot="' + slot.value + '"]');
  };
  $("cultivation-enhancements").querySelectorAll("[data-cultivation-enhancement]").forEach(button => {
    button.onclick = () => apply({enhancement:button.dataset.cultivationEnhancement});
  });
  function showMigration(benefits) {
    $("cultivation-migration-error").textContent = "";
    $("cultivation-migration-copy").textContent = (benefits.ends_trial ?
      "确认后，本档进行中的旧试炼将结束。旧检查点无法继续，未结算的奖励不会发放。" :
      "本档没有正在进行的旧试炼。") + " 已拥有的珠子、已结算的奖励、修为与关卡进度将保留。";
    if (benefits.bead_count) $("cultivation-migration-copy").textContent += " 当前正式珠 " + benefits.bead_count + " 颗。";
    if (!$("cultivation-migration-dialog").open) $("cultivation-migration-dialog").showModal();
  }
  root.DaoBladeCultivationUI = {update, showMigration, focusBeads() {
    const section = $("cultivation-inventory").closest("details");
    section.open = true;
    section.querySelector("summary")?.focus();
  }, focusPalace(id) {
    $("cultivation-palace-section").open = true;
    $("cultivation-palaces").querySelector('[data-cultivation-palace="' + id + '"]')?.focus();
  }};
})(globalThis);
