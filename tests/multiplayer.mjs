
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { CONFIG } from "../BattleRoyale_BP/scripts/config.js";
import { GameState } from "../BattleRoyale_BP/scripts/game/GameState.js";

let active;
const noop = () => {};
const system = {
  get currentTick() { return active.tick; },
  run(callback) { this.runTimeout(callback, 1); },
  runTimeout(callback, delay) { active.tasks.push({ at: active.tick + Math.max(delay, 1), callback }); },
};
const world = {
  getAllPlayers: () => [...active.online],
  getDimension: () => active.dimension,
  sendMessage: (message) => active.messages.push(message),
};
globalThis.matchTestApi = { system, world };
const source = [
  "export const { system, world } = globalThis.matchTestApi;",
  "export const EquipmentSlot = { Head:'head', Chest:'chest', Legs:'legs', Feet:'feet', Offhand:'offhand' };",
  "export const GameMode = { Adventure:'adventure', Spectator:'spectator', Creative:'creative' };",
  "export const InputPermissionCategory = { Movement:'movement' };",
].join("\n");
const hook = registerHooks({
  resolve(specifier, context, next) {
    return specifier === "@minecraft/server"
      ? { url: "data:text/javascript," + encodeURIComponent(source), shortCircuit: true }
      : next(specifier, context);
  },
});
const { GameManager } = await import("../BattleRoyale_BP/scripts/game/GameManager.js");
const { PlayerManager } = await import("../BattleRoyale_BP/scripts/player/PlayerManager.js");
hook.deregister();

function player(name) {
  const tags = new Set();
  const messages = [];
  return {
    name, messages, tags, typeId: "minecraft:player", movement: true,
    addTag: (tag) => tags.add(tag), removeTag: (tag) => tags.delete(tag), hasTag: (tag) => tags.has(tag),
    setGameMode(mode) { this.mode = mode; },
    teleport(point) { this.location = { ...point }; },
    sendMessage: (message) => messages.push(message),
    getComponent: () => undefined, getEffects: () => [], extinguishFire: noop, resetLevel: noop,
    clearVelocity: noop, onScreenDisplay: { setTitle: noop },
    inputPermissions: null,
  };
}

function makePlayer(name) {
  const p = player(name);
  p.inputPermissions = { setPermissionCategory(_, movement) { p.movement = movement; } };
  return p;
}

function setup(names) {
  const online = names.map(makePlayer);
  const results = [];
  const spawnPoints = Array.from({ length: names.length }, (_, i) => ({ x: i * 8, y: 75, z: 10 }));
  active = {
    tick: 0, tasks: [], online, messages: [],
    dimension: { id: CONFIG.DIMENSION_ID, setBlockType: noop },
  };
  const runtimeSettings = { values: { countdownSeconds: 1, finishReturnSeconds: 1, pvpGraceSeconds: 2 } };
  const playerManager = new PlayerManager(CONFIG, runtimeSettings);
  const lifecycle = { start: noop, stop: noop, reset: noop };
  const manager = new GameManager(CONFIG, {
    playerManager, runtimeSettings,
    mapGenerator: { cancelCurrentJob: noop, getSpawnPoints: () => spawnPoints, ensureLocationLoaded: async () => {}, clear: async () => true },
    terrainManager: { setAutoGenerationSuppressed: noop },
    lootManager: { cancelCurrentJob: noop, cleanupDroppedItems: noop },
    zoneManager: lifecycle, zoneVisualManager: lifecycle,
    hudManager: { showTitleToParticipants: noop, showMatchResult: (value) => results.push(value) },
    specialWeaponManager: lifecycle, projectileWeaponManager: lifecycle, supplyDropManager: lifecycle,
    lobbyManager: { build: async () => {} }, shopManager: { remove: async () => {} },
    undergroundManager: lifecycle, undergroundVaultManager: lifecycle,
    mobBattleArenaManager: { clearMobs: noop, build: async () => {} },
  });
  manager.lobbyReady = true;
  manager.arenaPrepared = true;
  return { manager, playerManager, online, results };
}

async function step() {
  active.tick++;
  const ready = active.tasks.filter((job) => job.at <= active.tick);
  active.tasks = active.tasks.filter((job) => job.at > active.tick);
  for (const { callback } of ready) callback();
  await new Promise((resolve) => setImmediate(resolve));
}

async function until(condition, message) {
  for (let i = 0; i < 160 && !condition(); i++) await step();
  assert(condition(), message);
}

async function start(manager, player) {
  assert.equal(manager.requestStart(player), true);
  assert.equal(manager.requestStart(player), false, "two start requests cannot launch two matches");
  await until(() => manager.state === GameState.PLAYING, "round failed to start");
}

function death(manager, victim, attacker) {
  manager.handleEntityDeath({ deadEntity: victim, damageSource: { damagingEntity: attacker } });
}

{
  const { manager, playerManager, online: [a, b, c], results } = setup(["a","b","observer"]);
  playerManager.toggleParticipation(c);
  playerManager.toggleParticipation(b);
  assert.equal(manager.requestStart(a), false, "there is only one selected player");
  playerManager.toggleParticipation(b);
  await start(manager, a);
  assert.equal(new Set([a.location.x,b.location.x]).size, 2);
  assert.equal(c.mode, "spectator");
  assert.equal(playerManager.getAliveCount(), 2);
  assert.equal(playerManager.shouldBlockPvp(a,b), true);
  await until(() => !playerManager.shouldBlockPvp(a,b), "PvP grace did not expire");
  death(manager,b,a);
  death(manager,b,a);
  await until(() => manager.state === GameState.FINISHED, "round did not finish");
  assert.equal(results.length, 1);
  assert.equal(results[0].winnerName, a.name);
  assert.equal(playerManager.getData(a.name).kills, 1);
  assert.equal(b.mode, "spectator");
  await until(() => manager.state === GameState.WAITING, "round did not reset");
  assert.equal(playerManager.participants.size, 0);
  assert.equal(playerManager.isParticipationEnabled(c), false);
  assert.deepEqual(a.location, CONFIG.LOBBY.spawn);
  manager.arenaPrepared = true;
  await start(manager, b);
  assert.equal(playerManager.getData(b.name).kills, 0);
  assert.equal(playerManager.getAliveCount(), 2);
  console.log("PASS simulated 2-player match, observer, kill, duplicate event, reset and second match");
}
{
  const h=setup(["a","b","c"]); const { manager,playerManager,online,results }=h;
  const [a,b,c]=online;
  await start(manager,a);
  online.splice(online.indexOf(b),1);
  manager.handlePlayerLeave({playerName:b.name});
  await step();
  assert.equal(playerManager.getAliveCount(),2);
  const late=makePlayer("late");
  online.push(late,b);
  manager.handlePlayerSpawn({player:late,initialSpawn:true});
  manager.handlePlayerSpawn({player:b,initialSpawn:true});
  await step();
  assert.equal(late.mode,"spectator");
  assert.equal(b.mode,"spectator");
  assert.equal(playerManager.getData(b.name).alive,false);
  online.splice(online.indexOf(c),1);
  manager.handlePlayerLeave({playerName:c.name});
  await until(() => manager.state===GameState.FINISHED,"disconnect did not set winner");
  assert.equal(results[0].winnerName,a.name);
  assert.equal(playerManager.getData(a.name).kills,0);
  console.log("PASS simulated 3-player disconnect, reconnect and late arrival");
}
{
  const { manager,online:[a,b],results }=setup(["a","b"]);
  await start(manager,a);
  death(manager,a,b);
  death(manager,b,a);
  await until(() => manager.state===GameState.FINISHED,"simultaneous elimination did not finish");
  assert.equal(results.length,1);
  assert.equal(results[0].winnerName,undefined);
  console.log("PASS simulated same-tick double knockout has no winner");
}
{
  const { manager,playerManager,online,results }=setup(Array.from({ length: 8 },(_,i)=>"p"+i));
  await start(manager,online[0]);
  assert.equal(new Set(online.map((p)=>p.location.x)).size,8);
  for(let i=1;i<online.length;i++) death(manager,online[i],online[0]);
  await until(() => manager.state===GameState.FINISHED,"8-player battle did not finish");
  assert.equal(results.length,1);
  assert.equal(results[0].winnerName,online[0].name);
  assert.equal(playerManager.getData(online[0].name).kills,7);
  console.log("PASS simulated 8-player match, separate spawns and one winner");
}
