"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const replay = require("./probes/li-q069.js");

const output = process.argv[2];
if (!output) throw Error("Usage: node tools/trace_li_q.cjs OUTPUT.json [BASELINE.json]");
const root = process.cwd();
const gameContext = require(path.join(root, "tests/helpers/load-game.cjs"));
const builds = require(path.join(root, "tests/helpers/journey-builds.json"));
const li = builds.find(build => build.skills[0].id === "li" && !build.skills[1] && !build.combo);
const make = (particles = true) => {
  const api = gameContext([], { particles, shake: false, sound: false, combatText: false }, 69301);
  return new api.BattleGame("fire", {
    swordPractice: true, practice: true, labCompiled: structuredClone(li),
  });
};

function outcomes(trace) {
  return {
    scenario: trace.scenario, fps: trace.fps, inputs: trace.inputs,
    releases: trace.releases.map(({ effect, ...authority }) => authority),
    events: trace.events.filter(event => ["enemy_hit", "player_hurt"].includes(event.type)),
    frames: trace.frames.map(({ effect, visual_phase, ...gameplay }) => gameplay),
  };
}

const traces = [];
for (const fps of [30, 60, 120]) {
  for (const scenario of Object.keys(replay.scenarios)) {
    const trace = replay.run(make(), scenario, { fps });
    const direct = trace.events.filter(event => event.type === "enemy_hit" && !event.periodic);
    const burn = trace.events.filter(event => event.type === "enemy_hit" && event.periodic);
    const hits = ["right", "left", "edge", "pause", "turn"].includes(scenario) ? 1 : 0;
    const releases = scenario === "interrupt" ? 0 : 1;
    assert.equal(trace.releases.length, releases, fps + "Hz release " + scenario);
    assert.equal(direct.length, hits, fps + "Hz direct hit " + scenario);
    assert.equal(burn.length, scenario === "pause" ? 1 : 3 * hits, fps + "Hz burn " + scenario);
    if (hits) assert.equal(direct[0].tick, trace.releases[0].tick);
    if (scenario === "turn") assert.equal(trace.releases[0].face, -1);
    if (scenario === "pause") assert.ok(trace.releases[0].time > 1);
    assert.equal(trace.frames.at(-1).qi, scenario === "pause" ? 100 - li.skills[0].cost * 2 : 100 - li.skills[0].cost);
    assert.deepEqual(outcomes(replay.run(make(false), scenario, { fps })), outcomes(trace));
    traces.push(trace);
  }
}
if (process.argv[3]) {
  const baseline = JSON.parse(fs.readFileSync(process.argv[3], "utf8"));
  assert.deepEqual(traces.map(outcomes), baseline.map(outcomes), "candidate gameplay trace must match frozen baseline");
}
fs.mkdirSync(path.dirname(output), { recursive: true });
fs.writeFileSync(output, JSON.stringify(traces));
console.log("Li Q gameplay trace passed " + traces.length + " scenarios at 30/60/120 Hz; " + output);
