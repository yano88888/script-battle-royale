import { BlockVolume, ItemStack, system, world } from "@minecraft/server";
import { createSpecialWeapon } from "../combat/SpecialWeaponManager.js";
import { broadcast, contentError, contentLog, distanceSquaredXZ, randomChoice, sameBlockLocation } from "../utils.js";
import { VAULT_GATE, VAULT_SEALED_CACHE } from "./VaultLayout.js";
import { VaultGuide } from "./VaultGuide.js";

export class UndergroundVaultManager {
  constructor(config, mapGenerator, playerManager) {
    this.config = config;
    this.settings = config.UNDERGROUND_VAULT;
    this.mapGenerator = mapGenerator;
    this.playerManager = playerManager;
    this.guardIds = new Set();
    this.guide = new VaultGuide(config);
    this.site = undefined;
    this.state = "inactive";
    this.opensAt = 0;
    this.reportedFailure = false;
  }

  get dimension() {
    return world.getDimension(this.config.DIMENSION_ID);
  }

  subscribe() {
    world.afterEvents.entityDie.subscribe(({ deadEntity, damageSource }) => {
      if (!this.guardIds.delete(deadEntity.id)) return;
      contentLog(`underground vault guard defeated / site=${this.site.id} / remaining=${this.guardIds.size} / cause=${damageSource.cause}`);
      if (this.guardIds.size === 0) this.state = "cleared";
    });
    // 退出時にアンロードされていた警備Mobも、ロードされた時点で除去する。
    world.afterEvents.entityLoad.subscribe(({ entity }) => {
      if (entity.hasTag(this.settings.guardTag) && !this.guardIds.has(entity.id)) this._removeGuard(entity);
    });
    world.beforeEvents.playerInteractWithBlock.subscribe((event) => {
      if (!["rewarded", "empty"].includes(this.state) || event.block.dimension.id !== this.config.DIMENSION_ID) return;
      if (!sameBlockLocation(event.block.location, this.site.cache)) return;
      if (!this.playerManager.getData(event.player.name)?.alive) event.cancel = true;
    });
  }

  start() {
    this.stop();
    if (!this.settings.enabled) return;
    this.site = this.mapGenerator.getVaultLayout();
    if (!this.site) return;
    this.state = "waiting";
    this.opensAt = system.currentTick + this.settings.opensAfterSeconds * this.config.TICKS_PER_SECOND;
    contentLog(`underground vault scheduled / site=${this.site.id} / delay=${this.settings.opensAfterSeconds}s`);
  }

  stop() {
    this.site = undefined;
    this.state = "inactive";
    this.reportedFailure = false;
    this.guardIds.clear();
    this.guide.reset();
    try {
      for (const guard of this.dimension.getEntities({ tags: [this.settings.guardTag] })) this._removeGuard(guard);
    } catch (error) {
      contentError("underground vault guard cleanup failed", error);
    }
  }

  tick() {
    if (!this.site || system.currentTick % 10 !== 0) return;
    const site = this.site;
    const players = this.playerManager.getOnlineParticipants().filter((player) => player.isValid
      && this.playerManager.getData(player.name)?.alive
      && player.dimension.id === this.config.DIMENSION_ID);
    if (this.state === "waiting" && system.currentTick >= this.opensAt) {
      this.state = "ready";
      const { x, y, z } = site.guide?.surface ?? site.entrance;
      const landmark = site.guide ? "金の屋根から下り、金のラインをたどってください。" : "地下で黄黒の入口を探してください。";
      broadcast(`§6封鎖倉庫 解禁｜${site.label}側 §fX=${x} Y=${y} Z=${z}。${landmark}`);
      contentLog(`underground vault unlocked / site=${site.id} / guide=${x},${y},${z}`);
      for (const player of players) this.guide.announce(player, site);
    }
    try {
      if (this.state === "ready" && this._hasApproachingPlayer(site.entrance, players) && this._isVaultLoaded(site)) {
        this._openVault(site);
        this.guide.burst(players, site.at(0, 1, site.roomStart - 1), false);
      }
      if (this.state === "cleared" && this.dimension.isChunkLoaded(site.cache)) {
        this._placeReward(site);
        this.guide.burst(players, site.cache, true);
      }
      if (this.state === "rewarded" && system.currentTick % this.config.TICKS_PER_SECOND === 0
        && this.dimension.isChunkLoaded(site.cache)) {
        const container = this.dimension.getBlock(site.cache)?.getComponent("minecraft:inventory")?.container;
        if (container && container.emptySlotsCount === container.size) {
          this.state = "empty";
          contentLog(`underground vault reward collected / site=${site.id}`);
        }
      }
    } catch (error) {
      if (!this.reportedFailure) {
        this.reportedFailure = true;
        contentError(`underground vault operation failed / site=${site.id} / state=${this.state}`, error);
      }
    }
    this.guide.tick(this.dimension, site, this.state, players);
  }

  getHudText(player) {
    if (!this.site) return "";
    return this.guide.hud(player, this.site, this.state, this.opensAt, this.guardIds.size);
  }

  _hasApproachingPlayer(entrance, players) {
    return players.some((player) => {
      const position = player.location;
      return Math.abs(position.y - entrance.y) <= 3
        && distanceSquaredXZ(position, entrance) <= this.settings.approachRadius ** 2;
    });
  }

  _isVaultLoaded(site) {
    return [
      site.gate.from, site.gate.to, site.cache, site.entranceLamp, ...site.guardPositions,
    ].every((location) => this.dimension.isChunkLoaded(location));
  }

  _openVault(site) {
    const dimension = this.dimension;
    const door = new BlockVolume(site.gate.from, site.gate.to);
    if (dimension.getBlock(site.gate.from)?.typeId !== VAULT_GATE) throw new Error("Vault gate is missing.");
    const guards = [];
    try {
      for (const [index, point] of site.guardPositions.entries()) {
        const type = this.settings.guardTypes[index];
        const guard = dimension.spawnEntity(type, point, { initialPersistence: true });
        guards.push(guard);
        guard.addTag(this.settings.guardTag);
        guard.nameTag = "§6封鎖倉庫の警備兵";
      }
      dimension.setBlockType(site.entranceLamp, "minecraft:sea_lantern");
      dimension.fillBlocks(door, "minecraft:air");
      for (const guard of guards) this.guardIds.add(guard.id);
    } catch (error) {
      for (const guard of guards) this._removeGuard(guard);
      dimension.setBlockType(site.entranceLamp, "minecraft:redstone_block");
      dimension.fillBlocks(door, VAULT_GATE);
      throw error;
    }
    this.state = "defending";
    this.reportedFailure = false;
    contentLog(`underground vault opened / site=${site.id} / guards=${this.guardIds.size}`);
    broadcast(`§6${site.label}の封鎖倉庫が開門。§r 警備兵${this.guardIds.size}体を倒すと報酬が出ます。`);
  }

  _placeReward(site) {
    const dimension = this.dimension;
    const weaponId = randomChoice(this.settings.rewardWeapons);
    const rewards = [
      createSpecialWeapon(weaponId),
      new ItemStack("minecraft:diamond_chestplate"),
      new ItemStack("minecraft:golden_apple", 2),
      new ItemStack("minecraft:emerald", 8),
    ];
    if (dimension.getBlock(site.cache)?.typeId !== VAULT_SEALED_CACHE) throw new Error("Vault reward pedestal is missing.");
    dimension.setBlockType(site.cache, "minecraft:barrel");
    try {
      const container = dimension.getBlock(site.cache)?.getComponent("minecraft:inventory")?.container;
      if (!container) throw new Error("Vault reward inventory is unavailable.");
      for (const [slot, reward] of rewards.entries()) container.setItem(slot, reward);
    } catch (error) {
      dimension.setBlockType(site.cache, VAULT_SEALED_CACHE);
      throw error;
    }
    this.state = "rewarded";
    this.reportedFailure = false;
    contentLog(`underground vault reward placed / site=${site.id} / weapon=${weaponId} / x=${site.cache.x} y=${site.cache.y} z=${site.cache.z}`);
    broadcast(`§a${site.label}の封鎖倉庫を制圧！§r 奥の金色の台に報酬の樽が出現しました。`);
  }

  _removeGuard(guard) {
    try {
      guard.remove();
    } catch (error) {
      if (guard.isValid) contentError("underground vault guard removal failed", error);
    }
  }
}
