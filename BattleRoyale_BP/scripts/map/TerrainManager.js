import { StructureSaveMode, world } from "@minecraft/server";
import { sleepTicks } from "../utils.js";

const SNAPSHOT_TILE_SIZE = 64;
// 旧版の地上バックアップIDを維持し、地下帯だけを別構造として追加保存する。
const SURFACE_BACKUP_BOTTOM_Y = 60;
const UNDERGROUND_BACKUP_BOTTOM_Y = 46;
const UNDERGROUND_BACKUP_TOP_Y = 59;

export class TerrainManager {
  constructor(config, mapGenerator) {
    this.config = config;
    this.mapGenerator = mapGenerator;
    this.suppressedProperty = "br:terrain_reset_active";
  }

  get dimension() {
    return world.getDimension(this.config.DIMENSION_ID);
  }

  get structureManager() {
    return world.structureManager;
  }

  isAutoGenerationSuppressed() {
    try {
      return world.getDynamicProperty(this.suppressedProperty) === true;
    } catch {
      return false;
    }
  }

  setAutoGenerationSuppressed(suppressed) {
    try {
      world.setDynamicProperty(this.suppressedProperty, suppressed);
    } catch {
      // 動的プロパティを利用できない旧環境では現在のセッションだけ継続する。
    }
  }

  hasCompleteBackup() {
    return this._tiles().every((tile) => this.structureManager.get(tile.id) !== undefined);
  }

  getStatusText() {
    const backup = this.hasCompleteBackup() ? "元地形バックアップあり" : "元地形バックアップなし";
    const generation = this.isAutoGenerationSuppressed() ? "自動生成停止中" : "自動生成有効";
    return `${backup} / ${generation}`;
  }

  async ensureBackup(onProgress = (_progress) => {}) {
    const surfaceTiles = this._surfaceTiles();
    const undergroundTiles = this._undergroundTiles();
    const surfaceComplete = this._hasTiles(surfaceTiles);
    const undergroundComplete = this._hasTiles(undergroundTiles);
    if (surfaceComplete && undergroundComplete) return "existing";

    if (!surfaceComplete && await this._looksLikeGeneratedCity()) return "unavailable";
    if (!undergroundComplete && await this._looksLikeGeneratedUnderground()) return "unavailable";

    const tilesToCapture = [];
    if (!surfaceComplete) {
      this._deletePartialBackup(surfaceTiles);
      tilesToCapture.push(...surfaceTiles);
    }
    if (!undergroundComplete) {
      this._deletePartialBackup(undergroundTiles);
      tilesToCapture.push(...undergroundTiles);
    }
    await this._captureTiles(tilesToCapture, onProgress);
    return "created";
  }

  async restoreOrFlatten(onProgress = (_progress) => {}) {
    if (!this.hasCompleteBackup()) {
      const flattened = await this.mapGenerator.resetToFlatTerrain(onProgress);
      if (!flattened) return undefined;
      this._deletePartialBackup();
      await this._captureTiles(this._tiles(), () => {});
      this.setAutoGenerationSuppressed(true);
      return "flat";
    }

    const tiles = this._tiles();
    for (let index = 0; index < tiles.length; index += 1) {
      const tile = tiles[index];
      await this.mapGenerator.enableTickingArea(tile.loadingBounds);
      this.structureManager.place(tile.id, this.dimension, tile.from);
      onProgress((index + 1) / tiles.length);
      await sleepTicks(2);
    }

    this.mapGenerator.clearGeneratedState();
    this.setAutoGenerationSuppressed(true);
    return "backup";
  }

  async _captureTiles(tiles, onProgress) {
    for (let index = 0; index < tiles.length; index += 1) {
      const tile = tiles[index];
      await this.mapGenerator.enableTickingArea(tile.loadingBounds);
      this.structureManager.createFromWorld(
        tile.id,
        this.dimension,
        tile.from,
        tile.to,
        {
          includeBlocks: true,
          includeEntities: false,
          saveMode: StructureSaveMode.World,
        },
      );
      onProgress((index + 1) / tiles.length);
      await sleepTicks(2);
    }
  }

  async _looksLikeGeneratedCity() {
    const { center, cellSize } = this.config.MAP;
    const offsets = [Math.floor(cellSize / 2), 12, -Math.floor(cellSize / 2), -12];
    const samples = offsets.flatMap((offset) => [
      { x: center.x + offset, y: center.y - 1, z: center.z },
      { x: center.x, y: center.y - 1, z: center.z + offset },
    ]);
    const batches = this.mapGenerator.createLocationBatches(samples);
    let roadMatches = 0;
    for (const batch of batches) {
      await this.mapGenerator.enableTickingArea(batch.bounds);
      for (const location of batch.items) {
        const typeId = this.dimension.getBlock(location)?.typeId;
        if (typeId === "minecraft:black_concrete" || typeId === "minecraft:yellow_concrete") {
          roadMatches += 1;
        }
      }
    }
    return roadMatches >= 2;
  }

  async _looksLikeGeneratedUnderground() {
    const { center } = this.config.MAP;
    const floorY = this.config.UNDERGROUND.floorY;
    const samples = [
      { x: center.x + 13, y: floorY, z: center.z },
      { x: center.x - 13, y: floorY, z: center.z },
      { x: center.x, y: floorY, z: center.z + 13 },
      { x: center.x, y: floorY, z: center.z - 13 },
    ];
    let matches = 0;
    for (const batch of this.mapGenerator.createLocationBatches(samples)) {
      await this.mapGenerator.enableTickingArea(batch.bounds);
      for (const location of batch.items) {
        const typeId = this.dimension.getBlock(location)?.typeId;
        if (typeId === "minecraft:polished_deepslate" || typeId === "minecraft:deepslate_tiles") {
          matches += 1;
        }
      }
    }
    return matches >= 2;
  }

  _hasTiles(tiles) {
    return tiles.every((tile) => this.structureManager.get(tile.id) !== undefined);
  }

  _deletePartialBackup(tiles = this._tiles()) {
    for (const tile of tiles) {
      try {
        if (this.structureManager.get(tile.id)) this.structureManager.delete(tile.id);
      } catch {
        // 壊れた途中保存があっても、残りの区画を確認する。
      }
    }
  }

  _tiles() {
    return [...this._surfaceTiles(), ...this._undergroundTiles()];
  }

  _surfaceTiles() {
    return this._createTiles(
      SURFACE_BACKUP_BOTTOM_Y,
      this.config.MAP.topY,
      "brterrain:arena",
    );
  }

  _undergroundTiles() {
    return this._createTiles(
      UNDERGROUND_BACKUP_BOTTOM_Y,
      UNDERGROUND_BACKUP_TOP_Y,
      "brterrain:arena_under",
    );
  }

  _createTiles(fromY, toY, idPrefix) {
    const { center, halfSize } = this.config.MAP;
    const minX = center.x - halfSize;
    const maxX = center.x + halfSize;
    const minZ = center.z - halfSize;
    const maxZ = center.z + halfSize;
    const tiles = [];
    let tileX = 0;

    for (let x = minX; x <= maxX; x += SNAPSHOT_TILE_SIZE) {
      let tileZ = 0;
      for (let z = minZ; z <= maxZ; z += SNAPSHOT_TILE_SIZE) {
        const toX = Math.min(x + SNAPSHOT_TILE_SIZE - 1, maxX);
        const toZ = Math.min(z + SNAPSHOT_TILE_SIZE - 1, maxZ);
        const id = `${idPrefix}_${halfSize}_${fromY}_${toY}_${tileX}_${tileZ}`;
        tiles.push({
          id,
          from: { x, y: fromY, z },
          to: { x: toX, y: toY, z: toZ },
          loadingBounds: {
            from: { x, y: fromY, z },
            to: { x: toX, y: toY, z: toZ },
          },
        });
        tileZ += 1;
      }
      tileX += 1;
    }
    return tiles;
  }
}
