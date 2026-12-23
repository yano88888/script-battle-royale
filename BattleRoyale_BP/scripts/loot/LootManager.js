import { ItemStack, system, world } from "@minecraft/server";
import { createSpecialWeapon } from "../combat/SpecialWeaponManager.js";
import { randomChoice, randomInt, shuffle, weightedChoice } from "../utils.js";

const RARITY_WEIGHTS = [
  { value: "COMMON", weight: 62 },
  { value: "UNCOMMON", weight: 25 },
  { value: "RARE", weight: 10 },
  { value: "EPIC", weight: 3 },
];

const LOOT_TABLES = Object.freeze({
  COMMON: [
    { typeId: "minecraft:emerald", min: 1, max: 3 },
    { typeId: "minecraft:stone_sword", min: 1, max: 1 },
    { typeId: "minecraft:bow", min: 1, max: 1 },
    { typeId: "minecraft:arrow", min: 4, max: 12 },
    { typeId: "minecraft:cooked_beef", min: 2, max: 6 },
    { typeId: "minecraft:bread", min: 2, max: 5 },
    { typeId: "minecraft:leather_helmet", min: 1, max: 1 },
    { typeId: "minecraft:leather_boots", min: 1, max: 1 },
  ],
  UNCOMMON: [
    { specialId: "VENOM_EDGE" },
    { typeId: "minecraft:emerald", min: 3, max: 6 },
    { typeId: "minecraft:iron_sword", min: 1, max: 1 },
    { typeId: "minecraft:crossbow", min: 1, max: 1 },
    { typeId: "minecraft:arrow", min: 10, max: 20 },
    { typeId: "minecraft:golden_apple", min: 1, max: 2 },
    { typeId: "minecraft:chainmail_chestplate", min: 1, max: 1 },
    { typeId: "minecraft:iron_helmet", min: 1, max: 1 },
    { typeId: "minecraft:shield", min: 1, max: 1 },
  ],
  RARE: [
    { specialId: "FROST_FANG" },
    { specialId: "VAMPIRE_BLADE" },
    { specialId: "VOID_KATANA" },
    { specialId: "FROST_WAND" },
    { typeId: "minecraft:diamond_sword", min: 1, max: 1 },
    { typeId: "minecraft:diamond_helmet", min: 1, max: 1 },
    { typeId: "minecraft:diamond_boots", min: 1, max: 1 },
    { typeId: "minecraft:ender_pearl", min: 1, max: 3 },
    { typeId: "minecraft:golden_apple", min: 2, max: 4 },
  ],
  EPIC: [
    { specialId: "EMBER_BLADE" },
    { specialId: "GALE_BREAKER" },
    { specialId: "THUNDER_SPEAR" },
    { specialId: "GRAVITY_MACE" },
    { specialId: "VOID_KATANA" },
    { specialId: "SOLAR_GREATSWORD" },
    { specialId: "STORM_CHAIN_SPEAR" },
    { specialId: "STORM_REPEATER" },
    { specialId: "EMBER_CANNON" },
    { typeId: "minecraft:netherite_sword", min: 1, max: 1 },
    { typeId: "minecraft:diamond_chestplate", min: 1, max: 1 },
    { typeId: "minecraft:enchanted_golden_apple", min: 1, max: 1 },
    { typeId: "minecraft:totem_of_undying", min: 1, max: 1 },
  ],
});

export class LootManager {
  constructor(config, mapGenerator) {
    this.config = config;
    this.mapGenerator = mapGenerator;
    this.placedLocations = [];
    this.lastAvailablePoints = [];
    this.currentJobId = undefined;
    this.currentResolve = undefined;
    this.jobToken = 0;
  }

  get dimension() {
    return world.getDimension(this.config.DIMENSION_ID);
  }

  async placeLoot(points, onProgress = (_progress) => {}) {
    this.cancelCurrentJob();
    this.lastAvailablePoints = [...points];
    this.placedLocations = [];
    const priority = shuffle(this.mapGenerator.getPriorityLootPoints?.() ?? []);
    const priorityKeys = new Set(priority.map((point) => `${point.x},${point.y},${point.z}`));
    const regular = shuffle(points.filter((point) => !priorityKeys.has(`${point.x},${point.y},${point.z}`)));
    // 高Loot地区の追加候補は先に確定し、残り枠だけを街全体から抽選する。
    const selected = [...priority, ...regular]
      .slice(0, Math.min(this.config.LOOT.containerCount, points.length));
    const token = ++this.jobToken;
    const batches = this.mapGenerator.createLocationBatches(selected);
    let completed = 0;

    for (const batch of batches) {
      if (token !== this.jobToken) return false;
      await this.mapGenerator.enableTickingArea(batch.bounds);
      if (token !== this.jobToken) return false;
      const success = await this._placeBatch(batch.items, token, (placed) => {
        onProgress((completed + placed) / Math.max(1, selected.length));
      });
      if (!success || token !== this.jobToken) return false;
      completed += batch.items.length;
    }
    return true;
  }

  _placeBatch(selected, token, onPlaced) {
    return new Promise((resolve) => {
      this.currentResolve = resolve;
      const self = this;

      function* job() {
        let success = true;
        try {
          for (let index = 0; index < selected.length; index += 1) {
            if (token !== self.jobToken) {
              success = false;
              break;
            }
            self._createContainer(selected[index], false);
            onPlaced(index + 1);
            yield;
          }
        } catch (error) {
          success = false;
          world.sendMessage(`§c[BR] 物資配置エラー: ${String(error)}`);
        } finally {
          if (token === self.jobToken) {
            self.currentJobId = undefined;
            self.currentResolve = undefined;
            resolve(success);
          }
        }
      }

      this.currentJobId = system.runJob(job());
    });
  }

  async reroll() {
    this.cancelCurrentJob();
    const previousLocations = [...this.placedLocations];
    for (const batch of this.mapGenerator.createLocationBatches(previousLocations)) {
      await this.mapGenerator.enableTickingArea(batch.bounds);
      for (const location of batch.items) {
        try {
          this.dimension.setBlockType(location, "minecraft:air");
        } catch {
          // 個別ブロックが既に消えていても残りを続行する。
        }
      }
    }
    return this.placeLoot(this.lastAvailablePoints);
  }

  createSupplyCrate(location) {
    this._createContainer(location, true, "minecraft:chest");
    return location;
  }

  cleanupDroppedItems() {
    const { center, halfSize } = this.config.MAP;
    try {
      const entities = this.dimension.getEntities({
        type: "minecraft:item",
        location: center,
        maxDistance: halfSize * 2,
      });
      for (const entity of entities) entity.remove();
    } catch {
      // チャンクが閉じている場合は街削除を優先する。
    }
    this.placedLocations = [];
  }

  cancelCurrentJob() {
    this.jobToken += 1;
    if (this.currentJobId !== undefined) {
      try {
        system.clearJob(this.currentJobId);
      } catch {
        // 完了済み。
      }
      this.currentJobId = undefined;
    }
    if (this.currentResolve) {
      this.currentResolve(false);
      this.currentResolve = undefined;
    }
  }

  _createContainer(location, supplyDrop, blockType = "minecraft:barrel") {
    const blockLocation = {
      x: Math.floor(location.x),
      y: Math.floor(location.y),
      z: Math.floor(location.z),
    };
    this.dimension.setBlockType(blockLocation, blockType);
    const block = this.dimension.getBlock(blockLocation);
    const container = block?.getComponent("minecraft:inventory")?.container;
    if (!container) throw new Error(`Container component missing at ${blockLocation.x},${blockLocation.y},${blockLocation.z}`);
    container.clearAll();

    const rolls = supplyDrop
      ? randomInt(5, 7)
      : randomInt(this.config.LOOT.rollsMin, this.config.LOOT.rollsMax);

    for (let i = 0; i < rolls; i += 1) {
      const rarity = supplyDrop
        ? weightedChoice([{ value: "RARE", weight: 75 }, { value: "EPIC", weight: 25 }])
        : weightedChoice(RARITY_WEIGHTS);
      const definition = randomChoice(LOOT_TABLES[rarity]);
      try {
        const stack = definition.specialId
          ? createSpecialWeapon(definition.specialId)
          : new ItemStack(definition.typeId, randomInt(definition.min, definition.max));
        const slot = randomInt(0, container.size - 1);
        if (!container.getItem(slot)) container.setItem(slot, stack);
        else container.addItem(stack);
      } catch {
        // 将来アイテムIDが変更された場合も、残りのLootは配置する。
      }
    }

    this.placedLocations.push(blockLocation);
  }
}
