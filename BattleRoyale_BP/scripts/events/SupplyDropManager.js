import { MolangVariableMap, system, world } from "@minecraft/server";
import { contentError, contentLog, randomChoice } from "../utils.js";

export class SupplyDropManager {
  constructor(config, mapGenerator, lootManager, zoneManager, runtimeSettings) {
    this.config = config;
    this.mapGenerator = mapGenerator;
    this.lootManager = lootManager;
    this.zoneManager = zoneManager;
    this.runtimeSettings = runtimeSettings;
    this.active = false;
    this.secondsRemaining = 0;
    this.tickCounter = 0;
    this.dropCount = 0;
    this.usedKeys = new Set();
    this.markers = [];
    this.markerColor = undefined;
    this.reportedMarkerFailure = false;
  }

  start() {
    this.reset();
    this.active = this.config.SUPPLY_DROP.enabled;
    this.secondsRemaining = this.runtimeSettings.values.supplyFirstAfterSeconds;
  }

  stop() {
    this.active = false;
    this.markers = [];
    this.reportedMarkerFailure = false;
  }

  reset() {
    this.active = false;
    this.secondsRemaining = 0;
    this.tickCounter = 0;
    this.dropCount = 0;
    this.usedKeys.clear();
    this.markers = [];
    this.reportedMarkerFailure = false;
  }

  tick() {
    this._tickMarkers();
    if (!this.active) return;
    this.tickCounter += 1;
    if (this.tickCounter < this.config.TICKS_PER_SECOND) return;
    this.tickCounter = 0;
    this.secondsRemaining -= 1;

    if (this.secondsRemaining <= 0) {
      this.dropNow().catch((error) => {
        world.sendMessage(`§c[BR] 補給物資の配置に失敗しました: ${String(error)}`);
      });
      this.secondsRemaining = this.runtimeSettings.values.supplyIntervalSeconds;
      if (this.dropCount >= this.config.SUPPLY_DROP.maxDrops) this.active = false;
    }
  }

  async dropNow() {
    const candidates = this.mapGenerator.getSupplyPoints().filter((point) => {
      const key = `${point.x},${point.y},${point.z}`;
      return !this.usedKeys.has(key) && this.zoneManager.contains(point, 4);
    });
    const point = randomChoice(candidates);
    if (!point) return false;

    const key = `${point.x},${point.y},${point.z}`;
    this.usedKeys.add(key);
    const [batch] = this.mapGenerator.createLocationBatches([point]);
    if (batch) await this.mapGenerator.enableTickingArea(batch.bounds);
    this.lootManager.createSupplyCrate(point);
    this.dropCount += 1;
    this.markers.push({
      location: { x: point.x + 0.5, y: point.y, z: point.z + 0.5 },
      blockLocation: { x: point.x, y: point.y, z: point.z },
      expiresAtTick: system.currentTick + this.runtimeSettings.values.supplyMarkerDurationSeconds * this.config.TICKS_PER_SECOND,
    });
    world.sendMessage(`§d§l[BR] 補給物資投下！§r §fX=${point.x} Z=${point.z} §d— 紫の煙柱が目印`);
    for (const player of world.getAllPlayers()) {
      try {
        player.onScreenDisplay.setTitle("§d補給物資", {
          subtitle: `§fX=${point.x} Z=${point.z} §7／紫の煙柱を探せ`,
          fadeInDuration: 5,
          stayDuration: 50,
          fadeOutDuration: 15,
        });
        player.playSound("random.explode", { volume: 0.45, pitch: 0.7 });
      } catch {
        // 画面切替中のプレイヤーはチャット告知だけ受け取る。
      }
    }
    contentLog(`supply drop marker started / x=${point.x} y=${point.y} z=${point.z}`);
    return true;
  }

  _tickMarkers() {
    if (this.markers.length === 0) return;
    if (system.currentTick % this.config.SUPPLY_DROP.markerIntervalTicks !== 0) return;
    this._ensureMarkerColor();
    const height = this.config.SUPPLY_DROP.markerHeight;
    const visibleDistanceSquared = this.config.SUPPLY_DROP.markerVisibleDistance ** 2;
    this.markers = this.markers.filter((marker) => {
      if (system.currentTick >= marker.expiresAtTick) return false;
      try {
        if (world.getDimension(this.config.DIMENSION_ID).getBlock(marker.blockLocation)?.typeId !== "minecraft:chest") {
          return false;
        }
      } catch {
        return true;
      }

      for (const viewer of world.getAllPlayers()) {
        if (viewer.dimension.id !== this.config.DIMENSION_ID) continue;
        const dx = viewer.location.x - marker.location.x;
        const dz = viewer.location.z - marker.location.z;
        if (dx * dx + dz * dz > visibleDistanceSquared) continue;
        try {
          for (let yOffset = 1; yOffset <= height; yOffset += 4) {
            viewer.spawnParticle(
              "minecraft:colored_flame_particle",
              { x: marker.location.x, y: marker.location.y + yOffset, z: marker.location.z },
              this.markerColor,
            );
          }
          for (let index = 0; index < 8; index += 1) {
            const angle = (index / 8) * Math.PI * 2;
            const point = {
              x: marker.location.x + Math.cos(angle) * 1.6,
              y: marker.location.y + 0.7,
              z: marker.location.z + Math.sin(angle) * 1.6,
            };
            viewer.spawnParticle("minecraft:basic_smoke_particle", point);
          }
        } catch (error) {
          if (!this.reportedMarkerFailure) {
            this.reportedMarkerFailure = true;
            contentError("supply marker particle failed", error);
          }
        }
      }
      return true;
    });
  }

  _ensureMarkerColor() {
    if (this.markerColor) return;
    this.markerColor = new MolangVariableMap();
    this.markerColor.setColorRGB("variable.color", { red: 0.9, green: 0.03, blue: 1 });
  }

  getSecondsRemaining() {
    return this.active ? this.secondsRemaining : -1;
  }
}
