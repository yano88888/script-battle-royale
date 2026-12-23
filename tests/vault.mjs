import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { MinecraftBlockTypes, MinecraftEntityTypes } from "@minecraft/vanilla-data";
import { CONFIG } from "../BattleRoyale_BP/scripts/config.js";
import { buildVaultPlan, getVaultLayouts, VAULT_GATE, VAULT_GUIDE_LIGHT, VAULT_SEALED_CACHE } from "../BattleRoyale_BP/scripts/underground/VaultLayout.js";

// Bedrock実機でのみ存在するAPIを差し替え、製品コードの生成・試合進行をそのまま呼ぶ。
const stubModule = `data:text/javascript,${encodeURIComponent(`
  const stub = globalThis.vaultTestApi;
  export const { world, system, ItemStack, BlockVolume } = stub;
  export const BlockTypes = {}, EntityDamageCause = {}, EquipmentSlot = {};
  export const BlockComponentTypes = { Sign: "minecraft:sign" };
  export const BlockPermutation = { resolve: (typeId, states) => ({ typeId, states }) };
  export class MolangVariableMap { setColorRGB() {} }
`)}`;
registerHooks({
  resolve(specifier, context, nextResolve) {
    return specifier === "@minecraft/server" ? { url: stubModule, shortCircuit: true } : nextResolve(specifier, context);
  },
});

const signals = new Map();
const subscribe = (name) => ({ subscribe: (callback) => signals.set(name, callback) });
const spawned = new Map();
const messages = [];
const items = new Map();
const signs = new Map();
const effects = { sounds: [], titles: [], particles: [] };
let worldPlan;
let isLoaded = true;
let rewardWrites = 0;
let failSpawnOn;
let spawnCount = 0;
let rewardSlotUnavailable = false;

const contains = (volume, point) => ["x", "y", "z"].every((axis) => (
  point[axis] >= Math.min(volume.from[axis], volume.to[axis])
  && point[axis] <= Math.max(volume.from[axis], volume.to[axis])
));
const blockAt = (plan, point) => plan.findLast((volume) => contains(volume, point))?.block;

const dimension = {
  id: CONFIG.DIMENSION_ID,
  getEntities: ({ tags }) => [...spawned.values()].filter((entity) => tags.every((tag) => entity.hasTag(tag))),
  isChunkLoaded: () => isLoaded,
  getBlock(point) {
    const key = `${point.x},${point.y},${point.z}`;
    return {
      typeId: blockAt(worldPlan, point),
      setPermutation(permutation) {
        worldPlan.push({ from: point, to: point, block: permutation.typeId });
        signs.set(key, { facing: permutation.states.facing_direction });
      },
      getComponent: (type) => type === "minecraft:sign" ? {
        setText(text) { signs.get(key).text = text; },
        setWaxed(waxed) { signs.get(key).waxed = waxed; },
      } : ({
        container: {
          size: 27,
          get emptySlotsCount() { return 27 - items.size; },
          setItem(slot, item) {
            if (rewardSlotUnavailable && slot === 1) throw new Error("test inventory failure");
            items.set(slot, item);
          },
        },
      }),
    };
  },
  setBlockType(point, block) {
    worldPlan.push({ from: point, to: point, block });
    if (block === "minecraft:barrel") rewardWrites += 1;
    if (block === VAULT_SEALED_CACHE) items.clear();
  },
  fillBlocks(volume, block) {
    worldPlan.push({ ...volume, block });
  },
  spawnEntity(typeId, _location, options) {
    assert.equal(options.initialPersistence, true);
    spawnCount += 1;
    if (spawnCount === failSpawnOn) throw new Error("test spawn failure");
    const id = "guard-" + spawnCount;
    const tags = new Set();
    const entity = { id, typeId, addTag: (tag) => tags.add(tag), hasTag: (tag) => tags.has(tag), remove: () => spawned.delete(id) };
    spawned.set(id, entity);
    return entity;
  },
};

const system = { currentTick: 0 };
globalThis.vaultTestApi = {
  system,
  world: {
    getDimension: () => dimension,
    sendMessage: (message) => messages.push(message),
    afterEvents: { entityDie: subscribe("die"), entityLoad: subscribe("load") },
    beforeEvents: { playerInteractWithBlock: subscribe("interact") },
  },
  ItemStack: class {
    constructor(typeId, amount = 1) { Object.assign(this, { typeId, amount }); }
    setLore(lore) { this.lore = lore; }
  },
  BlockVolume: class {
    constructor(from, to) { Object.assign(this, { from, to }); }
  },
};

const { MapGenerator } = await import("../BattleRoyale_BP/scripts/map/MapGenerator.js");
const { UndergroundVaultManager } = await import("../BattleRoyale_BP/scripts/underground/UndergroundVaultManager.js");
const { SPECIAL_WEAPONS } = await import("../BattleRoyale_BP/scripts/combat/SpecialWeaponManager.js");
const layouts = getVaultLayouts(CONFIG);
const map = new MapGenerator(CONFIG);
const groundY = CONFIG.MAP.center.y - 1;
const blockIds = new Set(Object.values(MinecraftBlockTypes));
const entityIds = new Set(Object.values(MinecraftEntityTypes));
assert.equal(layouts.length, 4);
assert.equal(CONFIG.UNDERGROUND_VAULT.guardTypes.length, 3);
assert(CONFIG.UNDERGROUND_VAULT.guardTypes.every((type) => entityIds.has(type)));
assert(CONFIG.UNDERGROUND_VAULT.rewardWeapons.every((id) => SPECIAL_WEAPONS[id]?.typeId.startsWith("br:")));
const resetPlan = map._createClearPlan(true);
for (const site of layouts) {
  const plan = [...resetPlan];
  const withoutVault = new MapGenerator({ ...CONFIG, UNDERGROUND_VAULT: { ...CONFIG.UNDERGROUND_VAULT, enabled: false } });
  withoutVault._buildUnderground(plan, groundY);
  const vaultBlocks = buildVaultPlan(site);
  plan.push(...vaultBlocks);
  for (const operation of vaultBlocks) {
    assert(blockIds.has(operation.block), operation.block);
    const fitsUnderground = operation.from.y >= 46 && operation.to.y <= 59;
    const fitsSurface = operation.from.y >= groundY + 1 && operation.to.y <= groundY + 7;
    assert(fitsUnderground || fitsSurface, "Vault must fit the saved underground or surface terrain bands");
  }
  const { guide } = site;
  assert.equal(guide.routePoints.length, 5);
  assert.equal(blockAt(plan, guide.vaultSign), "minecraft:air");
  for (const [loc, facing] of [[guide.surfaceSign, guide.surfaceFacing], [guide.vaultSign, guide.vaultFacing]]) {
    const vectors = { 2: [0, -1], 3: [0, 1], 4: [-1, 0], 5: [1, 0] };
    const [dx, dz] = vectors[facing];
    const support = { x: loc.x - dx, y: loc.y, z: loc.z - dz };
    assert.notEqual(blockAt(plan, support), "minecraft:air");
    assert.notEqual(blockAt(plan, support), undefined);
  }
  for (const [index, to] of guide.routePoints.entries()) {
    const from = index === 0 ? guide.landing : guide.routePoints[index - 1];
    assert(from.x === to.x || from.z === to.z, "Gold route must follow the tunnels");
    const length = Math.abs(to.x - from.x) + Math.abs(to.z - from.z);
    for (let step = 0; step <= length; step += 1) {
      const loc = { x: from.x + step * Math.sign(to.x - from.x), y: from.y, z: from.z + step * Math.sign(to.z - from.z) };
      assert([VAULT_GUIDE_LIGHT, "minecraft:yellow_concrete"].includes(blockAt(plan, loc)));
      for (const height of [1, 2]) {
        assert.equal(blockAt(plan, { ...loc, y: loc.y + height }), "minecraft:air", `${site.id} guide blocked at ${loc.x},${loc.z}`);
      }
    }
  }
  for (let depth = 0; depth < site.roomStart + 13; depth += 1) {
    assert.notEqual(blockAt(plan, site.at(0, 0, depth)), "minecraft:air", `${site.id} must have a solid floor`);
    const expected = depth === site.roomStart ? VAULT_GATE : "minecraft:air";
    assert.equal(blockAt(plan, site.at(0, 1, depth)), expected, `${site.id} blocked at depth ${depth}`);
    assert.equal(blockAt(plan, site.at(0, 2, depth)), expected, `${site.id} lacks headroom at depth ${depth}`);
  }
  assert.equal(blockAt(plan, site.cache), VAULT_SEALED_CACHE);
  assert.equal(blockAt(resetPlan, site.cache), "minecraft:stone");
  assert.equal(blockAt(resetPlan, site.gate.from), "minecraft:stone");
  for (const point of site.guardPositions) {
    const feet = { x: Math.floor(point.x), y: point.y, z: Math.floor(point.z) };
    assert.equal(blockAt(plan, feet), "minecraft:air");
    assert.equal(blockAt(plan, { ...feet, y: feet.y + 1 }), "minecraft:air");
    assert.notEqual(blockAt(plan, { ...feet, y: feet.y - 1 }), "minecraft:air");
  }
}

let site = layouts[0];
worldPlan = buildVaultPlan(site);
const player = {
  name: "tester", isValid: true, dimension,
  location: { x: 0.5, y: groundY + 1, z: 0.5 },
  getRotation: () => ({ x: 0, y: 0 }),
  onScreenDisplay: { setTitle: (...args) => effects.titles.push(args) },
  playSound: (...args) => effects.sounds.push(args),
  spawnParticle: (...args) => effects.particles.push(args),
};
const manager = new UndergroundVaultManager(CONFIG, { getVaultLayout: () => site }, {
  getOnlineParticipants: () => [player],
  getData: (name) => ({ alive: name === player.name }),
});
manager.subscribe();
manager.start();
assert.match(manager.getHudText(player), /解禁まで .*1:00/);
function tickAt(tick) {
  system.currentTick = tick;
  manager.tick();
}
function expectLoggedError(tick, message) {
  const logs = [];
  const originalError = console.error;
  try {
    console.error = (line) => logs.push(line);
    tickAt(tick);
  } finally {
    console.error = originalError;
  }
  assert.equal(logs.length, 1);
  assert.match(logs[0], message);
}
tickAt(1190);
assert.equal(messages.length, 0);
assert.equal(effects.particles.length, 0);
assert.match([...signs.values()][0].text, /封鎖中/);
tickAt(1200);
assert.equal(messages.length, 1);
assert.equal(effects.titles.length, 1);
assert.equal(effects.particles.length, 6);
assert.match(manager.getHudText(player), /金の地下入口.*m/);
assert.match([...signs.values()][0].text, /進入可能/);
assert([...signs.values()].every(({ waxed }) => waxed));
assert.equal(spawned.size, 0, "A player above ground must not open the gate");
player.location = site.entrance;
assert.match(manager.getHudText(player), /黄黒のゲートへ/);
isLoaded = false;
tickAt(1210);
assert.equal(spawned.size, 0, "Unloaded chunks must defer the opening");
isLoaded = true;
failSpawnOn = 2;
expectLoggedError(1220, /test spawn failure/);
assert.equal(spawned.size, 0, "A failed second spawn must roll back the first one");
assert.equal(blockAt(worldPlan, site.gate.from), VAULT_GATE);
tickAt(1230);
assert.equal(spawned.size, 3);
assert.equal(blockAt(worldPlan, site.gate.from), "minecraft:air");
const guards = [...spawned.values()];
signals.get("load")({ entity: guards[0] });
assert(spawned.has(guards[0].id), "A current guard must remain when its chunk reloads");
const die = (guard) => {
  spawned.delete(guard.id);
  signals.get("die")({ deadEntity: { id: guard.id }, damageSource: { cause: "entityAttack" } });
};
die(guards[0]);
die(guards[0]);
die(guards[1]);
assert.match(manager.getHudText(player), /警備兵 あと .*1体/);
tickAt(1240);
assert.equal(rewardWrites, 0, "A duplicate death event must not unlock the reward early");
die(guards[2]);
rewardSlotUnavailable = true;
expectLoggedError(1250, /test inventory failure/);
assert.equal(items.size, 0);
assert.equal(blockAt(worldPlan, site.cache), VAULT_SEALED_CACHE, "Partial reward contents must be rolled back");
rewardSlotUnavailable = false;
tickAt(1260);
tickAt(1270);
assert.equal(rewardWrites, 2, "There must be only one successful reward placement after the retry");
assert.equal(items.size, 4);
assert.match(items.get(0).typeId, /^br:/);
assert.equal(items.get(3).amount, 8);
assert.match(manager.getHudText(player), /報酬解放/);
assert(effects.sounds.some(([sound]) => sound === "random.levelup"));
const spectator = { player: { name: "spectator" }, block: { dimension, location: site.cache }, cancel: false };
signals.get("interact")(spectator);
assert.equal(spectator.cancel, true);
items.clear();
tickAt(1280);
assert.equal(manager.getHudText(player), "");
assert.match([...signs.values()][0].text, /回収済み/);
manager.stop();
site = layouts[1];
worldPlan = buildVaultPlan(site);
player.location = site.entrance;
manager.start();
tickAt(2480);
assert.equal(spawned.size, 3);
manager.stop();
assert.equal(spawned.size, 0);
const stale = dimension.spawnEntity("minecraft:husk", site.guardPositions[0], { initialPersistence: true });
stale.addTag(CONFIG.UNDERGROUND_VAULT.guardTag);
signals.get("load")({ entity: stale });
assert.equal(spawned.size, 0);
console.log("PASS vault walking routes in all four directions, signs, HUD, effects, guard tracking, reward, cleanup and second match");
