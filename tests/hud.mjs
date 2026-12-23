import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { MinecraftBlockTypes } from "@minecraft/vanilla-data";
import { CONFIG } from "../BattleRoyale_BP/scripts/config.js";
import { GameState } from "../BattleRoyale_BP/scripts/game/GameState.js";

const mockModule = `data:text/javascript,${encodeURIComponent(`
  export const { system, world, BlockComponentTypes, BlockPermutation } = globalThis.hudTestApi;
  export const BlockVolume = {}, ItemStack = {};
`)}`;
registerHooks({
  resolve(specifier, context, nextResolve) {
    return specifier === "@minecraft/server" ? { url: mockModule, shortCircuit: true } : nextResolve(specifier, context);
  },
});

const players = ["winner", "observer", "training"].map((name) => {
  const messages = [];
  const bars = [];
  const titles = [];
  return {
    name, messages, bars, titles, location: { x: 11, y: 64, z: 0 },
    dimension: { id: CONFIG.DIMENSION_ID }, getRotation: () => ({ y: 0 }),
    sendMessage: (message) => messages.push(message),
    onScreenDisplay: {
      setActionBar: (bar) => bars.push(bar),
      setTitle: (title, options) => titles.push({ title, ...options }),
    },
  };
});
const lamps = new Map();
let signText;
const noop = () => {};
const timeouts = [];
const system = {
  currentTick: 40,
  runTimeout(callback, delay) { timeouts.push({ callback, delay }); },
};
globalThis.hudTestApi = {
  system,
  world: {
    getAllPlayers: () => players,
    getDimension: () => ({
      setBlockType(location, block) { lamps.set(JSON.stringify(location), block); },
      getBlock: () => ({
        setPermutation: noop,
        getComponent: () => ({ setText(value) { signText = value; }, setWaxed: noop }),
      }),
    }),
  },
  BlockComponentTypes: { Sign: "minecraft:sign" },
  BlockPermutation: { resolve: noop },
};

const { GameManager } = await import("../BattleRoyale_BP/scripts/game/GameManager.js");
const { HudManager } = await import("../BattleRoyale_BP/scripts/hud/HudManager.js");
const { LobbyManager } = await import("../BattleRoyale_BP/scripts/lobby/LobbyManager.js");
const { relativeDirection } = await import("../BattleRoyale_BP/scripts/utils.js");
const origin = { x: 0, z: 0 };
assert.equal(relativeDirection(origin, 0, { x: 0, z: 10 }), "正面");
assert.equal(relativeDirection(origin, 0, { x: -10, z: 0 }), "右");
assert.equal(relativeDirection(origin, 0, { x: 10, z: 0 }), "左");
assert.equal(relativeDirection(origin, 90, { x: 0, z: 10 }), "左");
assert.equal(relativeDirection(origin, -180, { x: 0, z: -10 }), "正面");

const participants = new Map([["winner", { alive: true, kills: 2 }]]);
const playerManager = {
  participants,
  getSelectedPlayers: () => [players[0]],
  getData: (name) => participants.get(name),
  getAliveCount: () => 1,
  getPvpGraceSecondsRemaining: () => 20,
  getParticipationLabel: (player) => player.name === "observer" ? "観戦登録" : "参加登録",
};
const zoneManager = {
  active: true, center: origin, stage: "waiting",
  stop() { this.active = false; },
  tick: noop,
  getPhaseNumber: () => 2,
  getTimerLabel: () => "次の縮小",
  getSecondsRemaining: () => 65,
  getOutsideDistance: () => 10.75,
};
const mobBattleArenaManager = { tick: noop, isPlayerInside: (player) => player.name === "training" };
const undergroundVaultManager = { tick: noop, stop: noop, getHudText: () => "倉庫案内" };
const lobbyManager = new LobbyManager(CONFIG);
const hudManager = new HudManager(CONFIG, playerManager, zoneManager, undergroundVaultManager, mobBattleArenaManager);
const manager = new GameManager(CONFIG, {
  playerManager, zoneManager, undergroundVaultManager, hudManager, lobbyManager, mobBattleArenaManager,
  mapGenerator: { cancelCurrentJob: noop }, lootManager: { cancelCurrentJob: noop },
  zoneVisualManager: { reset: noop, tick: noop }, shopManager: { tick: noop },
  specialWeaponManager: { tick: noop, reset: noop }, projectileWeaponManager: { tick: noop, reset: noop },
  supplyDropManager: { stop: noop }, undergroundManager: { stop: noop },
  runtimeSettings: { values: { finishReturnSeconds: 10 } },
});
const [winner, observer, training] = players;
manager.lobbyReady = true;
manager.tick();
assert.match(winner.bars.at(-1), /青の台で街生成/);
assert.match(observer.bars.at(-1), /観戦登録/);
assert.equal(training.bars.length, 0, "Lobby hints must not overwrite the training arena counter");
assert.match(signText, /街の生成待ち/);
assert.deepEqual(new Set(lamps.values()), new Set(["minecraft:ochre_froglight"]));

system.currentTick = 80;
manager.arenaPrepared = true;
manager.tick();
assert.match(winner.bars.at(-1), /必要2人[\s\S]*開始まであと1人/);
assert.match(signText, /あと1人/);

system.currentTick = 120;
manager.testModeEnabled = true;
manager.tick();
assert.match(winner.bars.at(-1), /必要1人[\s\S]*緑の台で試合開始/);
assert.match(signText, /開始できます/);
assert.deepEqual(new Set(lamps.values()), new Set(["minecraft:verdant_froglight"]));
const blockIds = new Set(Object.values(MinecraftBlockTypes));
assert(blockIds.has("minecraft:ochre_froglight") && blockIds.has("minecraft:verdant_froglight"));
assert([...lamps.values()].every((block) => Object.values(MinecraftBlockTypes).includes(block)));
assert.equal(training.bars.length, 0);

for (let tick = 0; tick < 10; tick += 1) hudManager.tick();
assert.match(winner.bars.at(-1), /対人戦まで 20秒\n.*安全圏外 11m .*右へ.*次の縮小 .*1:05/);
assert.doesNotMatch(winner.bars.at(-1), /倉庫案内/);
assert.match(observer.bars.at(-1), /観戦[\s\S]*次の縮小/);
assert.doesNotMatch(observer.bars.at(-1), /安全圏外|撃破/);
assert.equal(training.bars.length, 0, "Match status must not overwrite the training arena counter");
zoneManager.getOutsideDistance = () => 0;
for (let tick = 0; tick < 10; tick += 1) hudManager.tick();
assert.match(winner.bars.at(-1), /倉庫案内/);

for (const state of [GameState.GENERATING, GameState.COUNTDOWN, GameState.PLAYING]) {
  manager.stateMachine.transition(state);
}
manager.matchStartedAtTick = 120;
system.currentTick = 1480;
const finish = manager.finishGame(winner.name, "最後の生存者");
assert.equal(timeouts[0].delay, 200);
assert.match(winner.titles.at(-1).title, /優勝/);
assert.match(winner.messages.at(-1), /優勝 winner .*対人撃破 2 .*試合時間 1:08/);
assert.match(observer.messages.at(-1), /優勝 winner .*観戦/);
assert.equal(training.titles.length, 0);
system.currentTick += 40;
manager.tick();
assert.match(winner.bars.at(-1), /ロビーへ戻るまで .*8秒/);

// 先に管理操作でリセットした場合、前の対戦の待機タイマーは新しい対戦に作用しない。
manager.runToken += 1;
manager._resetState();
manager.resetGame = () => assert.fail("A superseded match must not reset again");
timeouts[0].callback();
await finish;
assert.equal(manager.resultReturnAtTick, 0);
console.log("PASS normal match HUD, lobby readiness lights, zone heading, spectator view, result and superseded reset");
