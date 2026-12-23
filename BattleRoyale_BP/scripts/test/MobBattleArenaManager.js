import {
  BlockComponentTypes,
  BlockPermutation,
  BlockVolume,
  EquipmentSlot,
  ItemStack,
  system,
  world,
} from "@minecraft/server";
import { ActionFormData } from "@minecraft/server-ui";
import { contentError, contentLog, sleepTicks } from "../utils.js";

const PRESETS = Object.freeze({
  zombies: Object.freeze([
    "minecraft:zombie",
    "minecraft:zombie",
    "minecraft:zombie",
    "minecraft:husk",
    "minecraft:husk",
    "minecraft:zombie",
  ]),
  ranged: Object.freeze([
    "minecraft:skeleton",
    "minecraft:stray",
    "minecraft:skeleton",
    "minecraft:stray",
  ]),
  mixed: Object.freeze([
    "minecraft:zombie",
    "minecraft:husk",
    "minecraft:skeleton",
    "minecraft:stray",
    "minecraft:spider",
    "minecraft:zombie",
    "minecraft:skeleton",
    "minecraft:spider",
  ]),
  tanks: Object.freeze([
    "minecraft:ravager",
    "minecraft:ravager",
  ]),
});

const MOB_LABELS = Object.freeze({
  "minecraft:zombie": "訓練ゾンビ",
  "minecraft:husk": "訓練ハスク",
  "minecraft:skeleton": "訓練スケルトン",
  "minecraft:stray": "訓練ストレイ",
  "minecraft:spider": "訓練スパイダー",
  "minecraft:ravager": "耐久ラヴェジャー",
});

const HEALING_SUPPLIES = Object.freeze([
  Object.freeze({ typeId: "minecraft:golden_apple", targetAmount: 16, label: "金のリンゴ" }),
  Object.freeze({ typeId: "minecraft:enchanted_golden_apple", targetAmount: 2, label: "エンチャントされた金のリンゴ" }),
  Object.freeze({ typeId: "minecraft:cooked_beef", targetAmount: 32, label: "焼き牛肉" }),
  Object.freeze({ typeId: "minecraft:milk_bucket", targetAmount: 1, label: "ミルク" }),
]);

const NETHERITE_ARMOR = Object.freeze([
  Object.freeze({ slot: EquipmentSlot.Head, typeId: "minecraft:netherite_helmet", label: "ヘルメット" }),
  Object.freeze({ slot: EquipmentSlot.Chest, typeId: "minecraft:netherite_chestplate", label: "チェストプレート" }),
  Object.freeze({ slot: EquipmentSlot.Legs, typeId: "minecraft:netherite_leggings", label: "レギンス" }),
  Object.freeze({ slot: EquipmentSlot.Feet, typeId: "minecraft:netherite_boots", label: "ブーツ" }),
]);

const DAMAGE_CREDIT_TICKS = 200;

export class MobBattleArenaManager {
  constructor(config) {
    this.config = config;
    this.settings = config.MOB_TEST_ARENA;
    this.openPlayers = new Set();
    this.usingCommandTickingArea = false;
    this.lastHealthText = new Map();
    this.trackedMobs = new Map();
    this.spawnedCount = 0;
    this.defeatedCount = 0;
    this.playerKills = new Map();
    this.lastDamagerByMob = new Map();
    this.lastLiveCount = -1;
    this.reportedPlacementErrors = new Set();
  }

  get dimension() {
    return world.getDimension(this.config.DIMENSION_ID);
  }

  subscribe() {
    world.beforeEvents.playerInteractWithBlock.subscribe((event) => {
      if (!event.isFirstEvent || !this.isControl(event.block)) return;
      event.cancel = true;
      const player = event.player;
      system.run(() => this.open(player));
    });
    world.afterEvents.entityHurt.subscribe((event) => {
      let hurtId;
      try {
        hurtId = event.hurtEntity.id;
      } catch {
        return;
      }
      if (!this.trackedMobs.has(hurtId)) return;
      const attackerName = this._resolvePlayerName(event.damageSource);
      if (!attackerName) return;
      this.lastDamagerByMob.set(hurtId, {
        playerName: attackerName,
        tick: system.currentTick,
      });
    });
    world.afterEvents.entityDie.subscribe((event) => {
      let deadId;
      try {
        deadId = event.deadEntity.id;
      } catch {
        return;
      }
      const deadType = this.trackedMobs.get(deadId);
      if (!deadType) return;
      this.trackedMobs.delete(deadId);
      this.defeatedCount += 1;
      const directKiller = this._resolvePlayerName(event.damageSource);
      const recent = this.lastDamagerByMob.get(deadId);
      const killer = directKiller
        ?? (recent && system.currentTick - recent.tick <= DAMAGE_CREDIT_TICKS ? recent.playerName : "不明");
      this.lastDamagerByMob.delete(deadId);
      if (killer !== "不明") this.playerKills.set(killer, (this.playerKills.get(killer) ?? 0) + 1);
      contentLog(`mob test target defeated / type=${deadType} / killer=${killer} / playerKills=${this.playerKills.get(killer) ?? 0} / totalDefeated=${this.defeatedCount}`);
    });
  }

  async build() {
    if (!this.settings.enabled) return false;
    await this.ensureLoaded();
    this.clearMobs(false);
    const { center, halfSize, floorY } = this.settings;
    const minX = center.x - halfSize;
    const maxX = center.x + halfSize;
    const minZ = center.z - halfSize;
    const maxZ = center.z + halfSize;
    const dimension = this.dimension;

    dimension.fillBlocks(
      new BlockVolume(
        { x: minX - 1, y: floorY - 1, z: minZ - 1 },
        { x: maxX + 1, y: floorY + 9, z: maxZ + 1 },
      ),
      "minecraft:air",
    );
    dimension.fillBlocks(
      new BlockVolume({ x: minX, y: floorY - 1, z: minZ }, { x: maxX, y: floorY - 1, z: maxZ }),
      "minecraft:polished_blackstone",
    );
    dimension.fillBlocks(
      new BlockVolume({ x: minX, y: floorY, z: minZ }, { x: maxX, y: floorY, z: maxZ }),
      "minecraft:deepslate_tiles",
    );
    dimension.fillBlocks(
      new BlockVolume({ x: minX + 2, y: floorY, z: minZ + 2 }, { x: maxX - 2, y: floorY, z: maxZ - 2 }),
      "minecraft:smooth_stone",
    );

    // 発射位置から5・10・15ブロック付近を色分けし、範囲攻撃の広がりを確認しやすくする。
    for (const marker of [
      { xOffset: -5, blockType: "minecraft:cyan_concrete" },
      { xOffset: 1, blockType: "minecraft:lime_concrete" },
      { xOffset: 7, blockType: "minecraft:orange_concrete" },
    ]) {
      dimension.fillBlocks(
        new BlockVolume(
          { x: center.x + marker.xOffset, y: floorY, z: center.z - 8 },
          { x: center.x + marker.xOffset + 1, y: floorY, z: center.z + 8 },
        ),
        marker.blockType,
      );
    }
    dimension.fillBlocks(
      new BlockVolume(
        { x: minX + 2, y: floorY, z: center.z - 1 },
        { x: maxX - 2, y: floorY, z: center.z + 1 },
      ),
      "minecraft:light_gray_concrete",
    );

    // 爆発やノックバックでも落下しない、暗所化したガラス壁と屋根。
    for (const x of [minX, maxX]) {
      dimension.fillBlocks(
        new BlockVolume({ x, y: floorY + 1, z: minZ }, { x, y: floorY + 7, z: maxZ }),
        "minecraft:tinted_glass",
      );
    }
    for (const z of [minZ, maxZ]) {
      dimension.fillBlocks(
        new BlockVolume({ x: minX, y: floorY + 1, z }, { x: maxX, y: floorY + 7, z }),
        "minecraft:tinted_glass",
      );
    }
    dimension.fillBlocks(
      new BlockVolume({ x: minX, y: floorY + 8, z: minZ }, { x: maxX, y: floorY + 8, z: maxZ }),
      "minecraft:tinted_glass",
    );
    for (const x of [minX, center.x, maxX]) {
      dimension.fillBlocks(
        new BlockVolume({ x, y: floorY + 8, z: minZ }, { x, y: floorY + 8, z: maxZ }),
        "minecraft:polished_deepslate",
      );
    }
    for (let x = minX + 3; x <= maxX - 3; x += 5) {
      for (let z = minZ + 3; z <= maxZ - 3; z += 5) {
        dimension.setBlockType({ x, y: floorY, z }, "minecraft:sea_lantern");
      }
    }

    this.repairControl();
    await sleepTicks(2);
    const button = this._controlButtonLocation();
    const placed = this.dimension.getBlock(button)?.typeId.endsWith("_button") ?? false;
    contentLog(`mob test arena generated / center=${center.x},${floorY},${center.z} / size=${halfSize * 2 + 1} / controlButton=${placed}`);
    if (!placed) world.sendMessage("§c[BR] モブ試験闘技場のボタンを設置できませんでした。紫の台座本体を押してください。");
    return true;
  }

  repairControl() {
    if (!this.settings.enabled) return;
    const core = this.settings.controlCore;
    const dimension = this.dimension;
    dimension.fillBlocks(
      new BlockVolume({ x: core.x - 2, y: core.y - 1, z: core.z }, { x: core.x + 2, y: core.y + 3, z: core.z }),
      "minecraft:polished_blackstone",
    );
    dimension.fillBlocks(
      new BlockVolume({ x: core.x - 2, y: core.y - 1, z: core.z - 1 }, { x: core.x + 2, y: core.y - 1, z: core.z + 1 }),
      "minecraft:purple_concrete",
    );
    dimension.setBlockType(core, "minecraft:amethyst_block");
    dimension.setBlockType({ x: core.x - 2, y: core.y + 1, z: core.z }, "minecraft:sea_lantern");
    dimension.setBlockType({ x: core.x + 2, y: core.y + 1, z: core.z }, "minecraft:sea_lantern");
    this._placeButton();
    this._placeSign();
  }

  isControl(block) {
    if (!this.settings.enabled) return false;
    const core = this.settings.controlCore;
    const button = this._controlButtonLocation();
    const atButton = block.typeId.endsWith("_button")
      && block.location.x === button.x
      && block.location.y === button.y
      && block.location.z === button.z;
    const atCore = block.typeId === "minecraft:amethyst_block"
      && block.location.x === core.x
      && block.location.y === core.y
      && block.location.z === core.z;
    const atBase = block.typeId === "minecraft:purple_concrete"
      && block.location.y === core.y - 1
      && Math.abs(block.location.x - core.x) <= 2
      && Math.abs(block.location.z - core.z) <= 1;
    return atButton || atCore || atBase;
  }

  async open(player) {
    if (!player.hasTag(this.config.ADMIN_TAG)) {
      player.sendMessage(`§c[BR試験場] 管理タグ ${this.config.ADMIN_TAG} が必要です。`);
      return;
    }
    if (this.openPlayers.has(player.name)) return;
    this.openPlayers.add(player.name);
    try {
      const count = this.getLiveMobs().length;
      const playerKills = this.playerKills.get(player.name) ?? 0;
      const response = await new ActionFormData()
        .title("モブ試験闘技場")
        .body(`§f生存Mob: §e${count}体 §8| §f自分のキル: §a${playerKills} §8| §f全体撃破: §6${this.defeatedCount}§r\n床の色線は射程・範囲確認用です。召喚Mobには体力を表示します。`)
        .button("§d闘技場へ移動\n§7安全な射撃位置")
        .button("§2近接Mob 6体\n§7ゾンビ・ハスク")
        .button("§b遠距離Mob 4体\n§7スケルトン・ストレイ")
        .button("§6混成ウェーブ 8体\n§7移動・遠距離をまとめて試験")
        .button("§c耐久標的 2体\n§7ラヴェジャー・100体力")
        .button("§a全訓練Mobを全回復")
        .button("§a自分を全回復")
        .button("§6回復アイテム補給\n§7金リンゴ・食料・ミルク")
        .button("§8ネザライト装備\n§7全身4部位を自動装備")
        .button("§4訓練Mobとドロップを全削除")
        .button("§fロビーへ戻る")
        .show(player);
      if (response.canceled || response.selection === undefined) return;
      await this._execute(response.selection, player);
    } catch (error) {
      contentError(`mob test arena UI failed / player=${player.name}`, error);
      player.sendMessage("§c[BR試験場] 操作に失敗しました。コンテンツログを確認してください。");
    } finally {
      this.openPlayers.delete(player.name);
    }
  }

  async _execute(selection, player) {
    if (selection === 0) {
      this.teleportPlayer(player);
      return;
    }
    if (selection >= 1 && selection <= 4) {
      const presetId = ["zombies", "ranged", "mixed", "tanks"][selection - 1];
      const spawned = this.spawnPreset(presetId, player.name);
      player.sendMessage(`§d[BR試験場] ${spawned}体を召喚しました。武器の着弾半径と巻き込み数を確認してください。`);
      return;
    }
    if (selection === 5) {
      const healed = this.healMobs();
      player.sendMessage(`§a[BR試験場] ${healed}体を全回復しました。`);
      return;
    }
    if (selection === 6) {
      player.getComponent("minecraft:health")?.resetToMaxValue();
      player.sendMessage("§a[BR試験場] 自分の体力を全回復しました。");
      contentLog(`mob test player healed / player=${player.name}`);
      return;
    }
    if (selection === 7) {
      this.giveHealingSupplies(player, true);
      return;
    }
    if (selection === 8) {
      this.equipNetheriteArmor(player, true);
      return;
    }
    if (selection === 9) {
      const removed = this.clearMobs(true);
      player.sendMessage(`§4[BR試験場] ${removed}体と場内ドロップを削除しました。`);
      return;
    }
    if (selection === 10) {
      player.teleport(this.config.LOBBY.spawn, { dimension: this.dimension });
      contentLog(`mob test return to lobby / player=${player.name}`);
    }
  }

  teleportPlayer(player) {
    player.teleport(this.settings.playerSpawn, { dimension: this.dimension });
    this.giveHealingSupplies(player, false);
    this.equipNetheriteArmor(player, false);
    player.sendMessage("§d[BR試験場] ネザライト一式と回復セットを支給しました。紫の端末からMobを召喚できます。");
    contentLog(`mob test arena teleport / player=${player.name}`);
  }

  equipNetheriteArmor(player, announce = true) {
    const equippable = player.getComponent("minecraft:equippable");
    if (!equippable) {
      if (announce) player.sendMessage("§c[BR試験場] 防具スロットを取得できませんでした。");
      contentLog(`mob test netherite armor unavailable / player=${player.name}`);
      return 0;
    }
    const inventory = player.getComponent("minecraft:inventory")?.container;
    let equipped = 0;
    let returned = 0;
    let dropped = 0;
    const failed = [];
    for (const armor of NETHERITE_ARMOR) {
      try {
        const current = equippable.getEquipment(armor.slot);
        if (current?.typeId === armor.typeId) continue;
        const previous = current?.clone();
        equippable.setEquipment(armor.slot, new ItemStack(armor.typeId, 1));
        equipped += 1;
        if (!previous) continue;
        const overflow = inventory ? inventory.addItem(previous) : previous;
        if (overflow) {
          this.dimension.spawnItem(overflow, player.location);
          dropped += 1;
        } else {
          returned += 1;
        }
      } catch (error) {
        failed.push(armor.label);
        contentError(`mob test netherite armor equip failed / player=${player.name} / slot=${armor.label}`, error);
      }
    }
    if (announce || equipped > 0 || failed.length > 0) {
      if (failed.length > 0) {
        player.sendMessage(`§c[BR試験場] 装備に失敗: ${failed.join("、")}。コンテンツログを確認してください。`);
      } else if (equipped > 0) {
        const returnText = dropped > 0
          ? "元の防具はインベントリ満杯のため足元へ落としました。"
          : returned > 0
            ? "元の防具はインベントリへ戻しました。"
            : "全身4部位を装備しました。";
        player.sendMessage(`§8[BR試験場] ネザライト防具を装備しました。${returnText}`);
      } else {
        player.sendMessage("§7[BR試験場] ネザライト防具は全身装備済みです。");
      }
    }
    contentLog(`mob test netherite armor / player=${player.name} / equipped=${equipped} / returned=${returned} / dropped=${dropped} / failed=${failed.length}`);
    return equipped;
  }

  giveHealingSupplies(player, announce = true) {
    const inventory = player.getComponent("minecraft:inventory")?.container;
    if (!inventory) {
      if (announce) player.sendMessage("§c[BR試験場] インベントリを取得できませんでした。");
      return 0;
    }
    let addedTotal = 0;
    const addedLabels = [];
    for (const supply of HEALING_SUPPLIES) {
      const owned = this._countItem(inventory, supply.typeId);
      const missing = Math.max(0, supply.targetAmount - owned);
      if (missing === 0) continue;
      const overflow = inventory.addItem(new ItemStack(supply.typeId, missing));
      const added = missing - (overflow?.amount ?? 0);
      if (added <= 0) continue;
      addedTotal += added;
      addedLabels.push(`${supply.label}×${added}`);
    }
    if (announce || addedTotal > 0) {
      player.sendMessage(addedTotal > 0
        ? `§6[BR試験場] 回復セット補給: ${addedLabels.join("、")}`
        : "§7[BR試験場] 回復セットは必要数を所持済みです。");
    }
    contentLog(`mob test healing supplies / player=${player.name} / added=${addedTotal}`);
    return addedTotal;
  }

  spawnPreset(presetId, requestedBy = "system") {
    const types = PRESETS[presetId];
    if (!types) return 0;
    const { center, floorY, entityTag } = this.settings;
    const positions = [
      { x: center.x - 2.5, y: floorY + 1, z: center.z - 4.5 },
      { x: center.x - 2.5, y: floorY + 1, z: center.z + 4.5 },
      { x: center.x + 3.5, y: floorY + 1, z: center.z - 4.5 },
      { x: center.x + 3.5, y: floorY + 1, z: center.z + 4.5 },
      { x: center.x + 8.5, y: floorY + 1, z: center.z - 5.5 },
      { x: center.x + 8.5, y: floorY + 1, z: center.z + 5.5 },
      { x: center.x + 8.5, y: floorY + 1, z: center.z - 1.5 },
      { x: center.x + 8.5, y: floorY + 1, z: center.z + 1.5 },
    ];
    let spawned = 0;
    for (let index = 0; index < types.length; index += 1) {
      try {
        const entity = this.dimension.spawnEntity(types[index], positions[index % positions.length]);
        entity.addTag(entityTag);
        entity.addTag(`br_test_${presetId}`);
        this.trackedMobs.set(entity.id, entity.typeId);
        if (presetId === "zombies" && index < 3) this._equipTrainingArmor(entity);
        this._refreshNameTag(entity, true);
        spawned += 1;
      } catch (error) {
        contentError(`mob test spawn failed / preset=${presetId} / type=${types[index]}`, error);
      }
    }
    this.spawnedCount += spawned;
    contentLog(`mob test preset spawned / preset=${presetId} / requestedBy=${requestedBy} / spawned=${spawned}`);
    return spawned;
  }

  healMobs() {
    let healed = 0;
    for (const entity of this.getLiveMobs()) {
      try {
        entity.getComponent("minecraft:health")?.resetToMaxValue();
        this._refreshNameTag(entity, true);
        healed += 1;
      } catch {
        // 死亡処理中のEntityは除外する。
      }
    }
    contentLog(`mob test targets healed / count=${healed}`);
    return healed;
  }

  clearMobs(includeDrops = true) {
    let removed = 0;
    for (const entity of this.getMobs()) {
      try {
        entity.remove();
        removed += 1;
      } catch {
        // 同tickで死亡済みなら削除不要。
      }
    }
    this.lastHealthText.clear();
    this.trackedMobs.clear();
    this.spawnedCount = 0;
    this.defeatedCount = 0;
    this.playerKills.clear();
    this.lastDamagerByMob.clear();
    this.lastLiveCount = -1;
    if (includeDrops) {
      const { center, halfSize } = this.settings;
      for (const item of this.dimension.getEntities({ type: "minecraft:item", location: center, maxDistance: halfSize * 1.6 })) {
        try {
          item.remove();
        } catch {
          // 取得と同時に消えたアイテムは無視する。
        }
      }
    }
    contentLog(`mob test targets cleared / count=${removed} / drops=${includeDrops}`);
    return removed;
  }

  getMobs() {
    if (!this.settings.enabled) return [];
    try {
      return this.dimension.getEntities({ tags: [this.settings.entityTag] });
    } catch {
      return [];
    }
  }

  getLiveMobs() {
    return this.getMobs().filter((entity) => {
      if (!entity.isValid) return false;
      try {
        const health = entity.getComponent("minecraft:health");
        return Boolean(health && health.currentValue > 0);
      } catch {
        return false;
      }
    });
  }

  isPlayerInside(player) {
    if (!player?.isValid || player.dimension.id !== this.config.DIMENSION_ID) return false;
    const { center, halfSize, floorY } = this.settings;
    const location = player.location;
    return location.x >= center.x - halfSize
      && location.x <= center.x + halfSize
      && location.z >= center.z - halfSize
      && location.z <= center.z + halfSize
      && location.y >= floorY - 1
      && location.y <= floorY + 10;
  }

  tick() {
    if (!this.settings.enabled) return;
    if (system.currentTick % 10 === 0) {
      const liveMobs = this.getLiveMobs();
      const liveIds = new Set();
      for (const entity of liveMobs) {
        liveIds.add(entity.id);
        this._refreshNameTag(entity, false);
      }
      for (const id of this.lastHealthText.keys()) {
        if (!liveIds.has(id)) this.lastHealthText.delete(id);
      }
      for (const [id, recent] of this.lastDamagerByMob) {
        if (!liveIds.has(id) && system.currentTick - recent.tick > DAMAGE_CREDIT_TICKS) {
          this.lastDamagerByMob.delete(id);
        }
      }
      for (const player of world.getAllPlayers()) {
        if (!this.isPlayerInside(player)) continue;
        try {
          const playerKills = this.playerKills.get(player.name) ?? 0;
          player.onScreenDisplay.setActionBar(
            `§d試験闘技場 §8| §f生存Mob §e${liveMobs.length} §8| §f自分のキル §a${playerKills} §8| §f全体撃破 §6${this.defeatedCount}`,
          );
        } catch {
          // 退出処理中のPlayerは次回更新で除外する。
        }
      }
      if (liveMobs.length !== this.lastLiveCount) {
        contentLog(`mob test live count / alive=${liveMobs.length} / spawned=${this.spawnedCount} / defeated=${this.defeatedCount}`);
        this.lastLiveCount = liveMobs.length;
      }
    }
    if (system.currentTick % 100 === 0) {
      try {
        this.repairControl();
      } catch {
        // チャンクの切替中なら次の周期に再試行する。
      }
    }
  }

  _refreshNameTag(entity, force) {
    try {
      const health = entity.getComponent("minecraft:health");
      if (!health) return;
      const current = Math.max(0, Math.ceil(health.currentValue));
      const maximum = Math.max(1, Math.ceil(health.effectiveMax));
      const label = MOB_LABELS[entity.typeId] ?? "訓練Mob";
      const text = `§f${label}\n§c体力: ${current}§7/§c${maximum}`;
      if (!force && this.lastHealthText.get(entity.id) === text) return;
      entity.nameTag = text;
      this.lastHealthText.set(entity.id, text);
    } catch {
      // 死亡直後の無効Entityは次の更新で整理する。
    }
  }

  _resolvePlayerName(damageSource) {
    try {
      if (damageSource.damagingEntity?.typeId === "minecraft:player") {
        return /** @type {import("@minecraft/server").Player} */ (damageSource.damagingEntity).name;
      }
    } catch {
      // 攻撃実体が死亡・削除済みなら発射体側を調べる。
    }
    try {
      const owner = damageSource.damagingProjectile?.getComponent("minecraft:projectile")?.owner;
      if (owner?.typeId === "minecraft:player") {
        return /** @type {import("@minecraft/server").Player} */ (owner).name;
      }
    } catch {
      // 発射体が消滅済みなら、直近10秒の攻撃履歴だけを使う。
    }
    return undefined;
  }

  _equipTrainingArmor(entity) {
    try {
      const equippable = entity.getComponent("minecraft:equippable");
      if (!equippable) return;
      equippable.setEquipment(EquipmentSlot.Head, new ItemStack("minecraft:iron_helmet", 1));
      equippable.setEquipment(EquipmentSlot.Chest, new ItemStack("minecraft:iron_chestplate", 1));
      equippable.setEquipment(EquipmentSlot.Legs, new ItemStack("minecraft:iron_leggings", 1));
      equippable.setEquipment(EquipmentSlot.Feet, new ItemStack("minecraft:iron_boots", 1));
    } catch (error) {
      contentError(`mob test armor equip failed / type=${entity.typeId}`, error);
    }
  }

  _countItem(inventory, typeId) {
    let amount = 0;
    for (let slot = 0; slot < inventory.size; slot += 1) {
      const item = inventory.getItem(slot);
      if (item?.typeId === typeId) amount += item.amount;
    }
    return amount;
  }

  _placeButton() {
    const location = this._controlButtonLocation();
    try {
      const block = this.dimension.getBlock(location);
      if (!block) throw new Error("Control button location is unavailable.");
      block.setPermutation(
        BlockPermutation.resolve("minecraft:polished_blackstone_button").withState("facing_direction", 3),
      );
    } catch (error) {
      const key = `button:${location.x},${location.y},${location.z}`;
      if (this.reportedPlacementErrors.has(key)) return;
      this.reportedPlacementErrors.add(key);
      contentError("mob test control button placement failed", error);
    }
  }

  _placeSign() {
    const core = this.settings.controlCore;
    const location = { x: core.x, y: core.y + 2, z: core.z + 1 };
    try {
      const block = this.dimension.getBlock(location);
      if (!block) throw new Error("Control sign location is unavailable.");
      block.setPermutation(BlockPermutation.resolve("minecraft:wall_sign", { facing_direction: 3 }));
      const sign = block.getComponent(BlockComponentTypes.Sign);
      if (!sign) throw new Error("Sign component is unavailable.");
      sign.setText("§dモブ試験場\n§f召喚・回復\n§f全削除\n§8br_admin");
      sign.setWaxed(true);
    } catch (error) {
      const key = "mob-test-control-sign";
      if (this.reportedPlacementErrors.has(key)) return;
      this.reportedPlacementErrors.add(key);
      contentError("mob test control sign placement failed", error);
    }
  }

  _controlButtonLocation() {
    const core = this.settings.controlCore;
    return { x: core.x, y: core.y, z: core.z + 1 };
  }

  async ensureLoaded() {
    if (this.usingCommandTickingArea) return;
    const { center, halfSize, floorY, tickingAreaName } = this.settings;
    try {
      const manager = world.tickingAreaManager;
      const existing = manager.getTickingArea(tickingAreaName);
      if (existing?.isFullyLoaded) return;
      if (existing) manager.removeTickingArea(existing);
      const options = {
        dimension: this.dimension,
        from: { x: center.x - halfSize - 2, y: floorY - 2, z: center.z - halfSize - 2 },
        to: { x: center.x + halfSize + 2, y: floorY + 10, z: center.z + halfSize + 2 },
      };
      if (!manager.hasCapacity(options)) throw new Error("Mob test ticking area capacity is insufficient.");
      await manager.createTickingArea(tickingAreaName, options);
      this.usingCommandTickingArea = false;
      return;
    } catch (apiError) {
      try {
        this.dimension.runCommand(`tickingarea remove ${tickingAreaName}`);
      } catch {
        // 初回は未登録。
      }
      try {
        this.dimension.runCommand(
          `tickingarea add ${center.x - halfSize - 2} ${floorY} ${center.z - halfSize - 2} ${center.x + halfSize + 2} ${floorY} ${center.z + halfSize + 2} ${tickingAreaName} true`,
        );
        this.usingCommandTickingArea = true;
        await sleepTicks(20);
      } catch (commandError) {
        throw new Error(`モブ試験闘技場のチャンク読込失敗: API=${String(apiError)} / command=${String(commandError)}`);
      }
    }
  }
}
