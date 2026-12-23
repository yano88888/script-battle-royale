import { BlockPermutation, BlockTypes, BlockVolume, system, world } from "@minecraft/server";
import { contentError, contentLog, describeError, randomChoice, randomInt, shuffle, sleepTicks } from "../utils.js";
import { createGenerationProfile, describeGenerationProfile } from "./GenerationProfile.js";
import { buildVaultPlan, getVaultLayouts } from "../underground/VaultLayout.js";

const WALL_PALETTES = [
  ["minecraft:brick_block", "minecraft:smooth_stone"],
  ["minecraft:stone_bricks", "minecraft:polished_andesite"],
  ["minecraft:orange_terracotta", "minecraft:smooth_sandstone"],
  ["minecraft:light_gray_concrete", "minecraft:gray_concrete"],
  ["minecraft:spruce_planks", "minecraft:cobblestone"],
];

function normalizedVolume(from, to) {
  return new BlockVolume(
    {
      x: Math.min(from.x, to.x),
      y: Math.min(from.y, to.y),
      z: Math.min(from.z, to.z),
    },
    {
      x: Math.max(from.x, to.x),
      y: Math.max(from.y, to.y),
      z: Math.max(from.z, to.z),
    },
  );
}

export class MapGenerator {
  constructor(config) {
    this.config = config;
    this.spawnPoints = [];
    this.lootPoints = [];
    this.priorityLootPoints = [];
    this.supplyPoints = [];
    this.undergroundSpawnPoints = [];
    this.vaultLayout = undefined;
    this.lastVaultSite = undefined;
    this.currentJobId = undefined;
    this.currentResolve = undefined;
    this.jobToken = 0;
    this.generated = false;
    this.usingCommandTickingArea = false;
    this.activeAreaKey = undefined;
    this.batchToken = 0;
    this.lastFailure = undefined;
    this.reportedPermutationFailures = new Set();
    this.generationProfile = undefined;
    this.lastGenerationSignature = "";
  }

  get dimension() {
    return world.getDimension(this.config.DIMENSION_ID);
  }

  getSpawnPoints() {
    return [...this.spawnPoints];
  }

  getLootPoints() {
    return [...this.lootPoints];
  }

  getPriorityLootPoints() {
    return [...this.priorityLootPoints];
  }

  getSupplyPoints() {
    return [...this.supplyPoints];
  }

  getUndergroundSpawnPoints() {
    return [...this.undergroundSpawnPoints];
  }

  getVaultLayout() {
    return this.generated ? this.vaultLayout : undefined;
  }

  getGenerationSummary() {
    return describeGenerationProfile(this.generationProfile);
  }

  getGenerationProfile() {
    if (!this.generationProfile) return undefined;
    return {
      ...this.generationProfile,
      landmarks: [...this.generationProfile.landmarks],
    };
  }

  async enableTickingArea(bounds) {
    const { center, halfSize, tickingAreaName } = this.config.MAP;
    const from = bounds?.from ?? {
      x: center.x - halfSize,
      y: center.y - 1,
      z: center.z - halfSize,
    };
    const to = bounds?.to ?? {
      x: center.x + halfSize,
      y: this.config.MAP.topY,
      z: center.z + halfSize,
    };
    const areaKey = `${from.x},${from.z}:${to.x},${to.z}`;

    if (this.usingCommandTickingArea) {
      try {
        this.dimension.runCommand(`tickingarea remove ${tickingAreaName}`);
      } catch {
        // 既に削除済みなら続行する。
      }
      this.usingCommandTickingArea = false;
      this.activeAreaKey = undefined;
    }

    try {
      const manager = world.tickingAreaManager;
      const existing = manager.getTickingArea(tickingAreaName);
      if (existing?.isFullyLoaded && this.activeAreaKey === areaKey) return;
      if (existing) manager.removeTickingArea(existing);

      const options = {
        dimension: this.dimension,
        from,
        to,
      };
      if (!manager.hasCapacity(options)) {
        throw new Error(`Ticking area capacity is insufficient (max=${manager.maxChunkCount}).`);
      }
      await manager.createTickingArea(tickingAreaName, options);
      this.usingCommandTickingArea = false;
      this.activeAreaKey = areaKey;
      return;
    } catch (apiError) {
      // TickingAreaManagerが利用できない環境では従来コマンドへフォールバックする。
      try {
        this.dimension.runCommand(`tickingarea remove ${tickingAreaName}`);
      } catch {
        // 未登録なら無視する。
      }
      try {
        this.dimension.runCommand(
          `tickingarea add ${from.x} ${center.y} ${from.z} ${to.x} ${center.y} ${to.z} ${tickingAreaName} true`,
        );
        this.usingCommandTickingArea = true;
        this.activeAreaKey = areaKey;
        await sleepTicks(10);
        return;
      } catch (commandError) {
        throw new Error(`チャンク読込に失敗: API=${String(apiError)} / command=${String(commandError)}`);
      }
    }
  }

  disableTickingArea() {
    const name = this.config.MAP.tickingAreaName;
    if (this.usingCommandTickingArea) {
      try {
        this.dimension.runCommand(`tickingarea remove ${name}`);
      } catch {
        // 存在しなければ何もしない。
      }
      this.usingCommandTickingArea = false;
      this.activeAreaKey = undefined;
      return;
    }
    try {
      const manager = world.tickingAreaManager;
      if (manager.hasTickingArea(name)) manager.removeTickingArea(name);
    } catch {
      // 利用不能なランタイムでは何もしない。
    }
    this.activeAreaKey = undefined;
  }

  async generate(onProgress = (_progress) => {}) {
    this.cancelCurrentJob();
    this.lastFailure = undefined;
    const batchToken = this.batchToken;
    this.spawnPoints = [];
    this.lootPoints = [];
    this.priorityLootPoints = [];
    this.supplyPoints = [];
    this.undergroundSpawnPoints = [];
    this.generated = false;
    this.vaultLayout = undefined;

    this.generationProfile = createGenerationProfile(
      this.config.MAP.randomization,
      this.lastGenerationSignature,
    );
    this.lastGenerationSignature = this.generationProfile.signature;
    contentLog(
      `city generation profile selected / signature=${this.generationProfile.signature} / ${describeGenerationProfile(this.generationProfile)}`,
    );

    const operations = this._createCityPlan();
    this._validateBlockTypes(operations);
    const success = await this._runBatchedOperations(operations, onProgress, batchToken);
    if (!success && this.lastFailure) throw this.lastFailure;
    this.generated = success;
    if (success && this.vaultLayout) {
      this.lastVaultSite = this.vaultLayout.id;
      const { entrance } = this.vaultLayout;
      contentLog(`underground vault generated / site=${this.vaultLayout.id} / entrance=${entrance.x},${entrance.y},${entrance.z}`);
    }
    return success;
  }

  async clear(onProgress = (_progress) => {}) {
    this.cancelCurrentJob();
    const batchToken = this.batchToken;
    const operations = this._createClearPlan(true);
    const success = await this._runBatchedOperations(operations, onProgress, batchToken);
    if (success) {
      this.generated = false;
      this.spawnPoints = [];
      this.lootPoints = [];
      this.priorityLootPoints = [];
      this.supplyPoints = [];
      this.undergroundSpawnPoints = [];
      this.vaultLayout = undefined;
      this.disableTickingArea();
    }
    return success;
  }

  async resetToFlatTerrain(onProgress = (_progress) => {}) {
    this.cancelCurrentJob();
    const batchToken = this.batchToken;
    const operations = this._createClearPlan(true);
    const { center, halfSize } = this.config.MAP;
    this._fill(
      operations,
      { x: center.x - halfSize, y: center.y - 4, z: center.z - halfSize },
      { x: center.x + halfSize, y: center.y - 2, z: center.z + halfSize },
      "minecraft:dirt",
    );
    this._fill(
      operations,
      { x: center.x - halfSize, y: center.y - 1, z: center.z - halfSize },
      { x: center.x + halfSize, y: center.y - 1, z: center.z + halfSize },
      "minecraft:grass_block",
    );
    this._validateBlockTypes(operations);
    const success = await this._runBatchedOperations(operations, onProgress, batchToken);
    if (success) this.clearGeneratedState();
    return success;
  }

  clearGeneratedState() {
    this.generated = false;
    this.spawnPoints = [];
    this.lootPoints = [];
    this.priorityLootPoints = [];
    this.supplyPoints = [];
    this.undergroundSpawnPoints = [];
    this.vaultLayout = undefined;
    this.disableTickingArea();
  }

  cancelCurrentJob() {
    this.batchToken += 1;
    this.jobToken += 1;
    if (this.currentJobId !== undefined) {
      try {
        system.clearJob(this.currentJobId);
      } catch {
        // 完了済みなら何もしない。
      }
      this.currentJobId = undefined;
    }
    if (this.currentResolve) {
      this.currentResolve(false);
      this.currentResolve = undefined;
    }
  }

  async _runBatchedOperations(operations, onProgress, batchToken) {
    const batches = this._createOperationBatches(operations);
    const total = batches.reduce((sum, batch) => sum + batch.operations.length, 0);
    let completed = 0;

    for (let batchIndex = 0; batchIndex < batches.length; batchIndex += 1) {
      const batch = batches[batchIndex];
      if (batchToken !== this.batchToken) return false;
      contentLog(`city batch ${batchIndex + 1}/${batches.length} loading / x=${batch.bounds.from.x}..${batch.bounds.to.x} z=${batch.bounds.from.z}..${batch.bounds.to.z}`);
      await this.enableTickingArea(batch.bounds);
      if (batchToken !== this.batchToken) return false;
      const success = await this._runOperations(
        batch.operations,
        (progress) => onProgress((completed + progress * batch.operations.length) / Math.max(1, total)),
        10,
      );
      if (!success || batchToken !== this.batchToken) return false;
      completed += batch.operations.length;
    }
    return true;
  }

  createLocationBatches(locations) {
    const batches = new Map();
    for (const location of locations) {
      const tile = this._tileAt(location.x, location.z);
      const key = `${tile.x},${tile.z}`;
      if (!batches.has(key)) {
        batches.set(key, {
          bounds: this._tileBounds(tile.x, tile.z),
          items: [],
        });
      }
      batches.get(key).items.push(location);
    }
    return [...batches.values()];
  }

  async ensureLocationLoaded(location) {
    const [batch] = this.createLocationBatches([location]);
    if (!batch) throw new Error(`Cannot resolve map tile for ${location.x},${location.y},${location.z}`);
    await this.enableTickingArea(batch.bounds);
  }

  _createOperationBatches(operations) {
    const batches = new Map();
    for (const operation of operations) {
      const minX = Math.min(operation.from.x, operation.to.x);
      const maxX = Math.max(operation.from.x, operation.to.x);
      const minZ = Math.min(operation.from.z, operation.to.z);
      const maxZ = Math.max(operation.from.z, operation.to.z);
      const start = this._tileAt(minX, minZ);
      const end = this._tileAt(maxX, maxZ);

      for (let tileX = start.x; tileX <= end.x; tileX += 1) {
        for (let tileZ = start.z; tileZ <= end.z; tileZ += 1) {
          const bounds = this._tileBounds(tileX, tileZ);
          const key = `${tileX},${tileZ}`;
          if (!batches.has(key)) batches.set(key, { bounds, operations: [] });
          const clippedOperation = {
            from: {
              x: Math.max(minX, bounds.from.x),
              y: Math.min(operation.from.y, operation.to.y),
              z: Math.max(minZ, bounds.from.z),
            },
            to: {
              x: Math.min(maxX, bounds.to.x),
              y: Math.max(operation.from.y, operation.to.y),
              z: Math.min(maxZ, bounds.to.z),
            },
            block: operation.block,
            states: operation.states,
          };
          batches.get(key).operations.push(...this._splitFillOperation(clippedOperation));
        }
      }
    }
    return [...batches.values()];
  }

  _splitFillOperation(operation) {
    // Dimension.fillBlocksは1回32,768ブロックまで。将来マップ寸法を変えても
    // 上限を超えないよう、体積が収まるまで最長辺を二分する。
    const size = {
      x: operation.to.x - operation.from.x + 1,
      y: operation.to.y - operation.from.y + 1,
      z: operation.to.z - operation.from.z + 1,
    };
    const volume = size.x * size.y * size.z;
    if (volume <= 32768) return [operation];

    const axis = Object.entries(size)
      .filter(([, length]) => length > 1)
      .sort((left, right) => right[1] - left[1])[0]?.[0];
    if (!axis) {
      throw new Error(`Cannot split oversized fill operation: ${volume} blocks.`);
    }

    const midpoint = Math.floor((operation.from[axis] + operation.to[axis]) / 2);
    const first = {
      ...operation,
      from: { ...operation.from },
      to: { ...operation.to, [axis]: midpoint },
    };
    const second = {
      ...operation,
      from: { ...operation.from, [axis]: midpoint + 1 },
      to: { ...operation.to },
    };
    return [
      ...this._splitFillOperation(first),
      ...this._splitFillOperation(second),
    ];
  }

  _tileAt(x, z) {
    const { center, halfSize, generationTileSize } = this.config.MAP;
    return {
      x: Math.floor((x - (center.x - halfSize)) / generationTileSize),
      z: Math.floor((z - (center.z - halfSize)) / generationTileSize),
    };
  }

  _tileBounds(tileX, tileZ) {
    const { center, halfSize, generationTileSize, topY } = this.config.MAP;
    const minMapX = center.x - halfSize;
    const minMapZ = center.z - halfSize;
    const maxMapX = center.x + halfSize;
    const maxMapZ = center.z + halfSize;
    const minX = minMapX + tileX * generationTileSize;
    const minZ = minMapZ + tileZ * generationTileSize;
    return {
      from: { x: minX, y: center.y - 1, z: minZ },
      to: {
        x: Math.min(minX + generationTileSize - 1, maxMapX),
        y: topY,
        z: Math.min(minZ + generationTileSize - 1, maxMapZ),
      },
    };
  }

  _runOperations(operations, onProgress, warmupTicks) {
    const token = ++this.jobToken;
    return new Promise((resolve) => {
      this.currentResolve = resolve;
      const dimension = this.dimension;
      const self = this;

      function* job() {
        let success = true;
        let activeOperation;
        let activeIndex = -1;
        try {
          for (let i = 0; i < warmupTicks; i += 1) yield;
          for (let index = 0; index < operations.length; index += 1) {
            if (token !== self.jobToken) {
              success = false;
              break;
            }
            const operation = operations[index];
            activeOperation = operation;
            activeIndex = index;
            let block = operation.block;
            if (operation.states) {
              try {
                block = BlockPermutation.resolve(operation.block, operation.states);
              } catch (permutationError) {
                const key = `${operation.block}:${JSON.stringify(operation.states)}`;
                if (!self.reportedPermutationFailures.has(key)) {
                  self.reportedPermutationFailures.add(key);
                  contentError(`block state fallback / ${key}`, permutationError);
                }
                // 向きstateだけが将来変更された場合も、既定向きの階段で街生成を継続する。
                block = operation.block;
              }
            }

            let placed = false;
            let lastError;
            for (let attempt = 1; attempt <= 3 && !placed; attempt += 1) {
              try {
                dimension.fillBlocks(normalizedVolume(operation.from, operation.to), block);
                placed = true;
              } catch (error) {
                lastError = error;
                if (attempt < 3) {
                  // ticking area作成直後のチャンク反映遅延を数tick待って再試行する。
                  for (let wait = 0; wait < 4; wait += 1) yield;
                }
              }
            }
            if (!placed) {
              throw new Error(
                `fillBlocks failed after 3 attempts / block=${operation.block} / from=${operation.from.x},${operation.from.y},${operation.from.z} / to=${operation.to.x},${operation.to.y},${operation.to.z} / cause=${describeError(lastError)}`,
              );
            }
            if (index % 8 === 0 || index === operations.length - 1) {
              onProgress((index + 1) / operations.length);
            }
            yield;
          }
        } catch (error) {
          success = false;
          self.lastFailure = error;
          const operationText = activeOperation
            ? `index=${activeIndex}/${operations.length} block=${activeOperation.block}`
            : "before first operation";
          contentError(`city generation operation failed / ${operationText}`, error);
          world.sendMessage(`§c[BR] 街生成エラー: ${describeError(error)}`);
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

  _createCityPlan() {
    const operations = this._createClearPlan(false);
    const { center, halfSize, gridCount, cellSize, roadWidth } = this.config.MAP;
    const profile = this.generationProfile ?? createGenerationProfile(this.config.MAP.randomization);
    const groundY = center.y - 1;

    this._fill(
      operations,
      { x: center.x - halfSize, y: groundY, z: center.z - halfSize },
      { x: center.x + halfSize, y: groundY, z: center.z + halfSize },
      "minecraft:smooth_stone",
    );

    const halfGrid = Math.floor(gridCount / 2);
    const lotCenters = [];
    for (let i = -halfGrid; i <= halfGrid; i += 1) lotCenters.push(i * cellSize);

    const roadLines = [];
    for (let i = -halfGrid; i < halfGrid; i += 1) roadLines.push(Math.round((i + 0.5) * cellSize));
    roadLines.unshift(-halfGrid * cellSize - Math.floor(cellSize / 2));
    roadLines.push(halfGrid * cellSize + Math.floor(cellSize / 2));

    // ランドマークは中央広場を避け、毎回別の中～外周街区へ割り当てる。
    const landmarkCandidates = shuffle(
      lotCenters.flatMap((xOffset) => lotCenters.map((zOffset) => ({ xOffset, zOffset })))
        .filter(({ xOffset, zOffset }) => {
          const distance = Math.max(Math.abs(xOffset), Math.abs(zOffset));
          return distance >= cellSize * 2 && distance <= cellSize * 4;
        }),
    );
    const landmarkByLot = new Map();
    for (let index = 0; index < profile.landmarks.length; index += 1) {
      const candidate = landmarkCandidates[index];
      if (!candidate) break;
      landmarkByLot.set(`${candidate.xOffset},${candidate.zOffset}`, profile.landmarks[index].id);
    }

    const roadHalf = Math.floor(roadWidth / 2);
    // 歩道を先に敷き、交差点では後から道路が上書きされるようにする。
    for (const offset of roadLines) {
      this._fill(
        operations,
        { x: center.x + offset - roadHalf - 2, y: groundY, z: center.z - halfSize },
        { x: center.x + offset - roadHalf - 1, y: groundY, z: center.z + halfSize },
        "minecraft:light_gray_concrete",
      );
      this._fill(
        operations,
        { x: center.x + offset + roadHalf + 1, y: groundY, z: center.z - halfSize },
        { x: center.x + offset + roadHalf + 2, y: groundY, z: center.z + halfSize },
        "minecraft:light_gray_concrete",
      );
      this._fill(
        operations,
        { x: center.x - halfSize, y: groundY, z: center.z + offset - roadHalf - 2 },
        { x: center.x + halfSize, y: groundY, z: center.z + offset - roadHalf - 1 },
        "minecraft:light_gray_concrete",
      );
      this._fill(
        operations,
        { x: center.x - halfSize, y: groundY, z: center.z + offset + roadHalf + 1 },
        { x: center.x + halfSize, y: groundY, z: center.z + offset + roadHalf + 2 },
        "minecraft:light_gray_concrete",
      );
    }

    for (const offset of roadLines) {
      this._fill(
        operations,
        { x: center.x + offset - roadHalf, y: groundY, z: center.z - halfSize },
        { x: center.x + offset + roadHalf, y: groundY, z: center.z + halfSize },
        "minecraft:black_concrete",
      );
      this._fill(
        operations,
        { x: center.x - halfSize, y: groundY, z: center.z + offset - roadHalf },
        { x: center.x + halfSize, y: groundY, z: center.z + offset + roadHalf },
        "minecraft:black_concrete",
      );
    }
    this._buildRoadMarkings(operations, roadLines, groundY);

    for (const xOffset of roadLines) {
      for (const zOffset of roadLines) {
        const point = { x: center.x + xOffset + 0.5, y: center.y, z: center.z + zOffset + 0.5 };
        this.spawnPoints.push(point);
        if (Math.abs(xOffset) < halfSize - 4 && Math.abs(zOffset) < halfSize - 4) {
          this.supplyPoints.push({ ...point, x: Math.floor(point.x), z: Math.floor(point.z) });
        }
      }
    }

    for (const xOffset of lotCenters) {
      for (const zOffset of lotCenters) {
        const lotX = center.x + xOffset;
        const lotZ = center.z + zOffset;
        if (xOffset === 0 && zOffset === 0) {
          this._buildPlaza(operations, lotX, lotZ, groundY);
          continue;
        }

        const landmarkId = landmarkByLot.get(`${xOffset},${zOffset}`);
        if (landmarkId) {
          this._buildLandmark(operations, landmarkId, lotX, lotZ, groundY, profile);
          continue;
        }

        const distance = Math.max(Math.abs(xOffset), Math.abs(zOffset));
        const edgeDistrict = distance >= cellSize * 3;
        const centralDistrict = distance <= cellSize * 1.5;
        const templates = centralDistrict
          ? profile.theme.templates.central
          : edgeDistrict
            ? profile.theme.templates.edge
            : profile.theme.templates.middle;
        const template = randomChoice(templates);

        if (template === "park") {
          this._buildPark(operations, lotX, lotZ, groundY);
          this._registerHotDistrictLoot(profile, xOffset, zOffset, lotX, lotZ, groundY);
          continue;
        }
        if (template === "parking") {
          this._buildParkingLot(operations, lotX, lotZ, groundY);
          this._registerHotDistrictLoot(profile, xOffset, zOffset, lotX, lotZ, groundY);
          continue;
        }

        const size = template === "small" ? 13 : template === "shop" ? 16 : 18;
        const height = this._heightForTemplate(template, profile.theme.heightOffset);
        this._buildBuilding(operations, lotX, lotZ, groundY, size, height, template);
        this._registerHotDistrictLoot(profile, xOffset, zOffset, lotX, lotZ, groundY);
      }
    }

    this._buildStreetDetails(operations, roadLines, groundY, profile);
    this._buildRandomRoadEvents(operations, roadLines, lotCenters, groundY, profile);
    // 再生成では旧版の入口・地下室が残らないよう、地下だけを先に埋め戻す。
    this._resetUndergroundVolumes(operations, groundY);
    this._buildUnderground(operations, groundY);
    return operations;
  }

  _createClearPlan(includeFoundation) {
    const operations = [];
    const { center, halfSize, topY } = this.config.MAP;
    const bottomY = includeFoundation ? center.y - 1 : center.y;
    const segment = 24;

    for (let x = center.x - halfSize; x <= center.x + halfSize; x += segment) {
      for (let z = center.z - halfSize; z <= center.z + halfSize; z += segment) {
        this._fill(
          operations,
          { x, y: bottomY, z },
          {
            x: Math.min(x + segment - 1, center.x + halfSize),
            y: topY,
            z: Math.min(z + segment - 1, center.z + halfSize),
          },
          "minecraft:air",
        );
      }
    }
    if (includeFoundation && this.config.UNDERGROUND.enabled) {
      this._resetUndergroundVolumes(operations, center.y - 1);
    }
    return operations;
  }

  _buildUnderground(operations, groundY) {
    const underground = this.config.UNDERGROUND;
    if (!underground.enabled) return;
    const { center } = this.config.MAP;
    const floorY = underground.floorY;
    const ceilingY = floorY + 5;
    const halfWidth = underground.corridorHalfWidth;
    const length = Math.min(underground.halfLength, this.config.MAP.halfSize - 12);
    const routeOffsets = underground.routeOffsets ?? [-13, 13];

    // 地下鉄風の外殻を先に作り、内部をくり抜く。内周と外周をつなぐ
    // 4本ずつの格子路線にして、どの入口からも複数経路を選べるようにする。
    for (const offset of routeOffsets) {
      this._buildUndergroundTube(
        operations,
        { x: center.x - length, z: center.z + offset },
        { x: center.x + length, z: center.z + offset },
        floorY,
        ceilingY,
        halfWidth,
        "horizontal",
      );
      this._buildUndergroundTube(
        operations,
        { x: center.x + offset, z: center.z - length },
        { x: center.x + offset, z: center.z + length },
        floorY,
        ceilingY,
        halfWidth,
        "vertical",
      );
    }

    // 中央は4本の内周路線をまとめる大コンコース。壁を置いた後に
    // 接続口を再度くり抜くため、生成順にかかわらず行き止まりにならない。
    this._buildUndergroundConcourse(operations, center.x, center.z, floorY, ceilingY, halfWidth);
    this.undergroundSpawnPoints.push(
      { x: center.x - 10.5, y: floorY + 1, z: center.z - 5.5 },
      { x: center.x + 10.5, y: floorY + 1, z: center.z - 5.5 },
      { x: center.x - 10.5, y: floorY + 1, z: center.z + 5.5 },
      { x: center.x + 10.5, y: floorY + 1, z: center.z + 5.5 },
    );
    this.lootPoints.push(
      { x: center.x - 12, y: floorY + 1, z: center.z },
      { x: center.x + 12, y: floorY + 1, z: center.z },
      { x: center.x, y: floorY + 1, z: center.z - 12 },
      { x: center.x, y: floorY + 1, z: center.z + 12 },
    );

    let chamberIndex = 0;
    for (const offsetX of routeOffsets) {
      for (const offsetZ of routeOffsets) {
        // 中央コンコースに含まれる4交差点は別室を重ねない。
        if (Math.abs(offsetX) <= 13 && Math.abs(offsetZ) <= 13) continue;
        const x = center.x + offsetX;
        const z = center.z + offsetZ;
        const variant = chamberIndex + (this.generationProfile?.undergroundVariantOffset ?? 0);
        this._buildUndergroundChamber(operations, x, z, floorY, ceilingY, halfWidth, variant);
        this.undergroundSpawnPoints.push(
          { x: x - 4.5, y: floorY + 1, z: z - 3.5 },
          { x: x + 4.5, y: floorY + 1, z: z + 3.5 },
        );
        this.lootPoints.push({ x, y: floorY + 1, z });
        chamberIndex += 1;
      }
    }

    // 入口は旧版の街外周から中央広場周辺の主要道路へ移動。
    for (const configuredEntrance of underground.entrances) {
      const entrance = {
        ...configuredEntrance,
        x: center.x + configuredEntrance.x,
        z: center.z + configuredEntrance.z,
      };
      this._buildUndergroundEntrance(operations, entrance, groundY, floorY, ceilingY, halfWidth);
    }
    if (this.config.UNDERGROUND_VAULT.enabled) {
      const sites = getVaultLayouts(this.config);
      const alternatives = sites.filter((site) => site.id !== this.lastVaultSite);
      this.vaultLayout = randomChoice(alternatives.length > 0 ? alternatives : sites);
      if (this.vaultLayout) operations.push(...buildVaultPlan(this.vaultLayout));
    }
  }

  _buildUndergroundTube(operations, from, to, floorY, ceilingY, halfWidth, direction) {
    const horizontal = from.z === to.z;
    const outerFrom = horizontal
      ? { x: from.x, y: floorY - 1, z: from.z - halfWidth - 1 }
      : { x: from.x - halfWidth - 1, y: floorY - 1, z: from.z };
    const outerTo = horizontal
      ? { x: to.x, y: ceilingY + 1, z: to.z + halfWidth + 1 }
      : { x: to.x + halfWidth + 1, y: ceilingY + 1, z: to.z };
    const innerFrom = horizontal
      ? { x: from.x, y: floorY + 1, z: from.z - halfWidth }
      : { x: from.x - halfWidth, y: floorY + 1, z: from.z };
    const innerTo = horizontal
      ? { x: to.x, y: ceilingY, z: to.z + halfWidth }
      : { x: to.x + halfWidth, y: ceilingY, z: to.z };
    const floorFrom = { ...innerFrom, y: floorY };
    const floorTo = { ...innerTo, y: floorY };

    this._fill(operations, outerFrom, outerTo, "minecraft:deepslate_tiles");
    this._fill(operations, innerFrom, innerTo, "minecraft:air");
    this._fill(operations, floorFrom, floorTo, "minecraft:polished_deepslate");

    // 路線色を床へ通し、交差点でも方向が分かるようにする。
    const guideBlock = direction === "horizontal" ? "minecraft:cyan_concrete" : "minecraft:orange_concrete";
    const guideFrom = horizontal
      ? { x: from.x, y: floorY, z: from.z }
      : { x: from.x, y: floorY, z: from.z };
    const guideTo = horizontal
      ? { x: to.x, y: floorY, z: to.z }
      : { x: to.x, y: floorY, z: to.z };
    this._fill(operations, guideFrom, guideTo, guideBlock);
    // 壁にも同じ路線色を通す。床を見なくても東西線・南北線を判別できる。
    if (horizontal) {
      for (const side of [-halfWidth - 1, halfWidth + 1]) {
        this._fill(
          operations,
          { x: from.x, y: floorY + 2, z: from.z + side },
          { x: to.x, y: floorY + 2, z: to.z + side },
          guideBlock,
        );
      }
    } else {
      for (const side of [-halfWidth - 1, halfWidth + 1]) {
        this._fill(
          operations,
          { x: from.x + side, y: floorY + 2, z: from.z },
          { x: to.x + side, y: floorY + 2, z: to.z },
          guideBlock,
        );
      }
    }

    const start = horizontal ? from.x : from.z;
    const end = horizontal ? to.x : to.z;
    const lightSpacing = this.config.UNDERGROUND.lightSpacing ?? 10;
    let lightIndex = 0;
    for (let position = start + 6; position <= end - 6; position += lightSpacing) {
      const light = horizontal
        ? { x: position, y: ceilingY + 1, z: from.z }
        : { x: from.x, y: ceilingY + 1, z: position };
      this._fill(operations, light, light, "minecraft:sea_lantern");
      if (lightIndex % 2 === 0) {
        // 20ブロックごとの門型フレームで、長い直線通路に奥行きと区切りを作る。
        const beamFrom = horizontal
          ? { x: position, y: ceilingY, z: from.z - halfWidth }
          : { x: from.x - halfWidth, y: ceilingY, z: position };
        const beamTo = horizontal
          ? { x: position, y: ceilingY, z: from.z + halfWidth }
          : { x: from.x + halfWidth, y: ceilingY, z: position };
        this._fill(operations, beamFrom, beamTo, "minecraft:polished_blackstone_bricks");
        this._fill(
          operations,
          horizontal ? { x: position, y: ceilingY, z: from.z } : { x: from.x, y: ceilingY, z: position },
          horizontal ? { x: position, y: ceilingY, z: from.z } : { x: from.x, y: ceilingY, z: position },
          "minecraft:sea_lantern",
        );
        for (const side of [-halfWidth - 1, halfWidth + 1]) {
          const support = horizontal
            ? { x: position, y: floorY + 1, z: from.z + side }
            : { x: from.x + side, y: floorY + 1, z: position };
          this._fill(operations, support, { ...support, y: ceilingY }, "minecraft:smooth_basalt");
          this._fill(operations, { ...support, y: floorY + 3 }, { ...support, y: floorY + 3 }, "minecraft:sea_lantern");
        }
      }
      lightIndex += 1;
    }
  }

  _buildUndergroundConcourse(operations, x, z, floorY, ceilingY, halfWidth) {
    this._fill(
      operations,
      { x: x - 19, y: floorY - 1, z: z - 19 },
      { x: x + 19, y: ceilingY + 3, z: z + 19 },
      "minecraft:deepslate_bricks",
    );
    this._fill(
      operations,
      { x: x - 18, y: floorY + 1, z: z - 18 },
      { x: x + 18, y: ceilingY + 2, z: z + 18 },
      "minecraft:air",
    );
    this._fill(
      operations,
      { x: x - 18, y: floorY, z: z - 18 },
      { x: x + 18, y: floorY, z: z + 18 },
      "minecraft:polished_deepslate",
    );
    // 4路線の色をコンコース中央まで延長する。
    for (const offset of [-13, 13]) {
      this._fill(operations, { x: x - 18, y: floorY, z: z + offset }, { x: x + 18, y: floorY, z: z + offset }, "minecraft:cyan_concrete");
      this._fill(operations, { x: x + offset, y: floorY, z: z - 18 }, { x: x + offset, y: floorY, z: z + 18 }, "minecraft:orange_concrete");
    }
    for (const [pillarX, pillarZ] of [[x - 8, z - 8], [x + 8, z - 8], [x - 8, z + 8], [x + 8, z + 8]]) {
      this._fill(
        operations,
        { x: pillarX, y: floorY + 1, z: pillarZ },
        { x: pillarX, y: ceilingY + 2, z: pillarZ },
        "minecraft:polished_blackstone_bricks",
      );
      this._fill(operations, { x: pillarX, y: ceilingY + 3, z: pillarZ }, { x: pillarX, y: ceilingY + 3, z: pillarZ }, "minecraft:sea_lantern");
    }
    for (const lightX of [-14, 0, 14]) {
      for (const lightZ of [-14, 0, 14]) {
        const light = { x: x + lightX, y: ceilingY + 3, z: z + lightZ };
        this._fill(operations, light, light, "minecraft:sea_lantern");
      }
    }
    this._fill(operations, { x: x - 3, y: floorY, z: z - 3 }, { x: x + 3, y: floorY, z: z + 3 }, "minecraft:light_gray_concrete");
    this._fill(operations, { x: x - 2, y: floorY, z: z - 2 }, { x: x + 2, y: floorY, z: z + 2 }, "minecraft:lime_concrete");
    for (const [benchX, benchZ] of [[x - 15, z - 6], [x + 13, z + 6], [x - 6, z + 15], [x + 6, z - 15]]) {
      this._fill(operations, { x: benchX, y: floorY + 1, z: benchZ }, { x: benchX + 2, y: floorY + 1, z: benchZ }, "minecraft:dark_oak_planks");
    }
    // 柱に券売機風の端末を付け、中央コンコースを単なる空洞にしない。
    for (const [machineX, machineZ] of [[x - 7, z - 8], [x + 7, z + 8], [x - 8, z + 7], [x + 8, z - 7]]) {
      this._fill(operations, { x: machineX, y: floorY + 1, z: machineZ }, { x: machineX, y: floorY + 2, z: machineZ }, "minecraft:iron_block");
      this._fill(operations, { x: machineX, y: floorY + 2, z: machineZ }, { x: machineX, y: floorY + 2, z: machineZ }, "minecraft:gold_block");
    }
    // 外殻で路線を塞がないよう、4本の路線位置へ接続口を最後に開ける。
    for (const offset of [-13, 13]) {
      this._fill(operations, { x: x + offset - halfWidth, y: floorY + 1, z: z - 20 }, { x: x + offset + halfWidth, y: ceilingY, z: z + 20 }, "minecraft:air");
      this._fill(operations, { x: x + offset - halfWidth, y: floorY, z: z - 20 }, { x: x + offset + halfWidth, y: floorY, z: z + 20 }, "minecraft:polished_deepslate");
      this._fill(operations, { x: x - 20, y: floorY + 1, z: z + offset - halfWidth }, { x: x + 20, y: ceilingY, z: z + offset + halfWidth }, "minecraft:air");
      this._fill(operations, { x: x - 20, y: floorY, z: z + offset - halfWidth }, { x: x + 20, y: floorY, z: z + offset + halfWidth }, "minecraft:polished_deepslate");
    }
    for (const offset of [-13, 13]) {
      this._fill(operations, { x: x - 20, y: floorY, z: z + offset }, { x: x + 20, y: floorY, z: z + offset }, "minecraft:cyan_concrete");
      this._fill(operations, { x: x + offset, y: floorY, z: z - 20 }, { x: x + offset, y: floorY, z: z + 20 }, "minecraft:orange_concrete");
    }
  }

  _buildUndergroundChamber(operations, x, z, floorY, ceilingY, halfWidth, variant) {
    const bandBlocks = ["minecraft:cyan_concrete", "minecraft:orange_concrete", "minecraft:lime_concrete"];
    const band = bandBlocks[variant % bandBlocks.length];
    this._fill(operations, { x: x - 8, y: floorY - 1, z: z - 7 }, { x: x + 8, y: ceilingY + 2, z: z + 7 }, "minecraft:mossy_stone_bricks");
    this._fill(operations, { x: x - 7, y: floorY + 1, z: z - 6 }, { x: x + 7, y: ceilingY + 1, z: z + 6 }, "minecraft:air");
    this._fill(operations, { x: x - 7, y: floorY, z: z - 6 }, { x: x + 7, y: floorY, z: z + 6 }, "minecraft:polished_deepslate");
    this._fill(operations, { x: x - 7, y: floorY + 3, z: z - 6 }, { x: x + 7, y: floorY + 3, z: z - 6 }, band);
    this._fill(operations, { x: x - 7, y: floorY + 3, z: z + 6 }, { x: x + 7, y: floorY + 3, z: z + 6 }, band);
    for (const [pillarX, pillarZ] of [[x - 6, z - 5], [x + 6, z - 5], [x - 6, z + 5], [x + 6, z + 5]]) {
      this._fill(operations, { x: pillarX, y: floorY + 1, z: pillarZ }, { x: pillarX, y: ceilingY + 1, z: pillarZ }, "minecraft:cracked_deepslate_tiles");
    }
    this._fill(operations, { x: x - 4, y: floorY + 1, z: z - 4 }, { x: x - 1, y: floorY + 1, z: z - 4 }, "minecraft:dark_oak_planks");
    this._fill(operations, { x: x + 1, y: floorY + 1, z: z + 4 }, { x: x + 4, y: floorY + 1, z: z + 4 }, "minecraft:dark_oak_planks");
    for (const [lightX, lightZ] of [[-4, -3], [4, -3], [-4, 3], [4, 3], [0, 0]]) {
      const light = { x: x + lightX, y: ceilingY + 2, z: z + lightZ };
      this._fill(operations, light, light, "minecraft:sea_lantern");
    }
    this._carveUndergroundFourWay(operations, x, z, floorY, ceilingY, halfWidth, 9);
    this._fill(operations, { x: x - 1, y: floorY, z: z - 1 }, { x: x + 1, y: floorY, z: z + 1 }, "minecraft:lime_concrete");
    this._decorateUndergroundChamber(operations, x, z, floorY, variant);
  }

  _decorateUndergroundChamber(operations, x, z, floorY, variant) {
    const roomVariant = variant % 4;
    if (roomVariant === 0) {
      // 待合ホーム: 黄色い安全帯と左右の長椅子。
      this._fill(operations, { x: x - 6, y: floorY, z: z - 5 }, { x: x + 6, y: floorY, z: z - 5 }, "minecraft:yellow_concrete");
      this._fill(operations, { x: x - 6, y: floorY, z: z + 5 }, { x: x + 6, y: floorY, z: z + 5 }, "minecraft:yellow_concrete");
      this._fill(operations, { x: x - 5, y: floorY + 1, z: z - 5 }, { x: x - 2, y: floorY + 1, z: z - 5 }, "minecraft:spruce_planks");
      this._fill(operations, { x: x + 2, y: floorY + 1, z: z + 5 }, { x: x + 5, y: floorY + 1, z: z + 5 }, "minecraft:spruce_planks");
    } else if (roomVariant === 1) {
      // 保守区画: 壁際の制御盤・配管・作業台。
      for (const [panelX, panelZ] of [[x - 6, z - 5], [x + 6, z + 5]]) {
        this._fill(operations, { x: panelX, y: floorY + 1, z: panelZ }, { x: panelX, y: floorY + 2, z: panelZ }, "minecraft:iron_block");
        this._fill(operations, { x: panelX, y: floorY + 3, z: panelZ }, { x: panelX, y: floorY + 3, z: panelZ }, "minecraft:redstone_lamp");
      }
      this._fill(operations, { x: x - 6, y: floorY + 1, z: z + 4 }, { x: x - 6, y: floorY + 3, z: z + 4 }, "minecraft:iron_bars");
      this._fill(operations, { x: x + 6, y: floorY + 1, z: z - 4 }, { x: x + 6, y: floorY + 1, z: z - 4 }, "minecraft:crafting_table");
    } else if (roomVariant === 2) {
      // 物資庫: 戦闘動線を塞がない四隅へ木箱と作業灯をまとめる。
      for (const [crateX, crateZ] of [[x - 6, z - 5], [x + 6, z - 5], [x - 6, z + 5], [x + 6, z + 5]]) {
        this._fill(operations, { x: crateX, y: floorY + 1, z: crateZ }, { x: crateX, y: floorY + 1, z: crateZ }, "minecraft:barrel");
      }
      this._fill(operations, { x: x - 5, y: floorY + 2, z: z - 5 }, { x: x - 3, y: floorY + 2, z: z - 5 }, "minecraft:iron_bars");
      this._fill(operations, { x: x + 4, y: floorY + 2, z: z + 5 }, { x: x + 4, y: floorY + 2, z: z + 5 }, "minecraft:sea_lantern");
    } else {
      // 旧地下庭園: 苔と植栽を隅へ寄せ、廃駅らしい変化を付ける。
      for (const [gardenX, gardenZ] of [[x - 6, z - 5], [x + 6, z + 5]]) {
        this._fill(operations, { x: gardenX - 1, y: floorY, z: gardenZ - 1 }, { x: gardenX + 1, y: floorY, z: gardenZ + 1 }, "minecraft:moss_block");
        this._fill(operations, { x: gardenX, y: floorY + 1, z: gardenZ }, { x: gardenX, y: floorY + 2, z: gardenZ }, "minecraft:azalea_leaves");
        this._fill(operations, { x: gardenX, y: floorY + 1, z: gardenZ }, { x: gardenX, y: floorY + 1, z: gardenZ }, "minecraft:glowstone");
      }
    }
  }

  _carveUndergroundFourWay(operations, x, z, floorY, ceilingY, halfWidth, reach) {
    this._fill(operations, { x: x - reach, y: floorY + 1, z: z - halfWidth }, { x: x + reach, y: ceilingY, z: z + halfWidth }, "minecraft:air");
    this._fill(operations, { x: x - reach, y: floorY, z: z - halfWidth }, { x: x + reach, y: floorY, z: z + halfWidth }, "minecraft:polished_deepslate");
    this._fill(operations, { x: x - halfWidth, y: floorY + 1, z: z - reach }, { x: x + halfWidth, y: ceilingY, z: z + reach }, "minecraft:air");
    this._fill(operations, { x: x - halfWidth, y: floorY, z: z - reach }, { x: x + halfWidth, y: floorY, z: z + reach }, "minecraft:polished_deepslate");
  }

  _buildUndergroundEntrance(operations, entrance, groundY, floorY, ceilingY, halfWidth) {
    const steps = groundY - floorY;
    const perpendicular = { x: entrance.dz, z: entrance.dx };
    const stairDirection = this._stairDirectionForDescent(entrance.dx, entrance.dz);
    for (let step = 0; step <= steps; step += 1) {
      const x = entrance.x + entrance.dx * step;
      const z = entrance.z + entrance.dz * step;
      const y = groundY - step;
      for (let side = -2; side <= 2; side += 1) {
        const floor = { x: x + perpendicular.x * side, y, z: z + perpendicular.z * side };
        if (step < steps) {
          this._fill(
            operations,
            floor,
            floor,
            "minecraft:polished_deepslate_stairs",
            { weirdo_direction: stairDirection, upside_down_bit: false },
          );
        } else {
          // 最下段は通路と同じ高さの平坦な踊り場にする。
          this._fill(operations, floor, floor, "minecraft:polished_deepslate");
        }
        this._fill(operations, { ...floor, y: y + 1 }, { ...floor, y: y + 4 }, "minecraft:air");
      }
      for (const side of [-3, 3]) {
        const wall = { x: x + perpendicular.x * side, y, z: z + perpendicular.z * side };
        this._fill(operations, wall, { ...wall, y: y + 4 }, "minecraft:deepslate_bricks");
      }
      if (step % 4 === 2) {
        for (const side of [-3, 3]) {
          const light = { x: x + perpendicular.x * side, y: y + 3, z: z + perpendicular.z * side };
          this._fill(operations, light, light, "minecraft:sea_lantern");
        }
      }
    }

    // 階段下に前室と10ブロックの直結口を作る。駅室や柱が後から重なっても
    // 最後に空気を置くことで、本線まで必ず歩いて抜けられる。
    const bottom = {
      x: entrance.x + entrance.dx * steps,
      z: entrance.z + entrance.dz * steps,
    };
    // forward=-1から掘ると最後から2段目を空気で消してしまい、2ブロックの
    // 落差ができていた。最下段の踊り場から掘り始めて連続させる。
    for (let forward = 0; forward <= 10; forward += 1) {
      const x = bottom.x + entrance.dx * forward;
      const z = bottom.z + entrance.dz * forward;
      this._fill(
        operations,
        { x: x - Math.abs(perpendicular.x) * halfWidth, y: floorY + 1, z: z - Math.abs(perpendicular.z) * halfWidth },
        { x: x + Math.abs(perpendicular.x) * halfWidth, y: ceilingY, z: z + Math.abs(perpendicular.z) * halfWidth },
        "minecraft:air",
      );
      this._fill(
        operations,
        { x: x - Math.abs(perpendicular.x) * halfWidth, y: floorY, z: z - Math.abs(perpendicular.z) * halfWidth },
        { x: x + Math.abs(perpendicular.x) * halfWidth, y: floorY, z: z + Math.abs(perpendicular.z) * halfWidth },
        "minecraft:polished_deepslate",
      );
    }
    for (let forward = 0; forward <= 4; forward += 1) {
      const marker = {
        x: bottom.x + entrance.dx * forward,
        y: floorY,
        z: bottom.z + entrance.dz * forward,
      };
      this._fill(operations, marker, marker, "minecraft:lime_concrete");
    }

    // 地上から見つけやすい、緑ガラス屋根と発光柱を持つ地下鉄入口。
    for (const side of [-3, 3]) {
      const x = entrance.x + perpendicular.x * side;
      const z = entrance.z + perpendicular.z * side;
      this._fill(
        operations,
        { x, y: groundY + 1, z },
        { x, y: groundY + 7, z },
        "minecraft:polished_blackstone_bricks",
      );
      this._fill(operations, { x, y: groundY + 3, z }, { x, y: groundY + 3, z }, "minecraft:sea_lantern");
      this._fill(operations, { x, y: groundY + 7, z }, { x, y: groundY + 7, z }, "minecraft:sea_lantern");
    }
    this._fill(
      operations,
      {
        x: entrance.x - Math.abs(perpendicular.x) * 3 - Math.abs(entrance.dx),
        y: groundY + 6,
        z: entrance.z - Math.abs(perpendicular.z) * 3 - Math.abs(entrance.dz),
      },
      {
        x: entrance.x + Math.abs(perpendicular.x) * 3 + Math.abs(entrance.dx) * 2,
        y: groundY + 6,
        z: entrance.z + Math.abs(perpendicular.z) * 3 + Math.abs(entrance.dz) * 2,
      },
      "minecraft:lime_stained_glass",
    );
    this._fill(operations, { x: entrance.x, y: groundY + 6, z: entrance.z }, { x: entrance.x, y: groundY + 6, z: entrance.z }, "minecraft:sea_lantern");
  }

  _stairDirectionForDescent(dx, dz) {
    // weirdo_direction: 0=東、1=西、2=南、3=北。階段は上り方向を向けるため、
    // 入口の下り方向とは反対向きにする。
    if (dx > 0) return 1;
    if (dx < 0) return 0;
    if (dz > 0) return 3;
    return 2;
  }

  _resetUndergroundVolumes(operations, groundY) {
    const underground = this.config.UNDERGROUND;
    const { center } = this.config.MAP;
    const floorY = underground.floorY;
    const ceilingY = floorY + 5;
    const halfWidth = underground.corridorHalfWidth;
    const length = Math.min(underground.halfLength, this.config.MAP.halfSize - 12);
    const routeOffsets = underground.routeOffsets ?? [-13, 13];
    // 選択地点はワールドの再読込をまたぐため、過去に生成し得る範囲を埋め戻す。
    for (const { branchBounds, roomBounds } of getVaultLayouts(this.config)) {
      operations.push({ ...branchBounds, block: "minecraft:stone" }, { ...roomBounds, block: "minecraft:stone" });
    }
    for (const offset of routeOffsets) {
      this._fill(
        operations,
        { x: center.x - length, y: floorY - 1, z: center.z + offset - halfWidth - 1 },
        { x: center.x + length, y: ceilingY + 1, z: center.z + offset + halfWidth + 1 },
        "minecraft:stone",
      );
      this._fill(
        operations,
        { x: center.x + offset - halfWidth - 1, y: floorY - 1, z: center.z - length },
        { x: center.x + offset + halfWidth + 1, y: ceilingY + 1, z: center.z + length },
        "minecraft:stone",
      );
    }

    // 全交差点室と中央コンコースを埋め戻す。
    for (const offsetX of routeOffsets) {
      for (const offsetZ of routeOffsets) {
        this._fill(
          operations,
          { x: center.x + offsetX - 8, y: floorY - 1, z: center.z + offsetZ - 7 },
          { x: center.x + offsetX + 8, y: ceilingY + 2, z: center.z + offsetZ + 7 },
          "minecraft:stone",
        );
      }
    }
    this._fill(operations, { x: center.x - 19, y: floorY - 1, z: center.z - 19 }, { x: center.x + 19, y: ceilingY + 3, z: center.z + 19 }, "minecraft:stone");

    // 現行入口とv1.5.0の外周入口を両方消し、更新後の再生成で残骸を残さない。
    const legacyEntrances = [
      { x: 13, z: -length, dx: 0, dz: 1 },
      { x: -13, z: length, dx: 0, dz: -1 },
      { x: -length, z: -13, dx: 1, dz: 0 },
      { x: length, z: 13, dx: -1, dz: 0 },
    ];
    const entrances = [...underground.entrances, ...legacyEntrances];
    const steps = groundY - floorY;
    for (const entrance of entrances) {
      const x = center.x + entrance.x;
      const z = center.z + entrance.z;
      const endX = x + entrance.dx * (steps + 10);
      const endZ = z + entrance.dz * (steps + 10);
      const perpendicular = { x: entrance.dz, z: entrance.dx };
      this._fill(
        operations,
        {
          x: Math.min(x, endX) - Math.abs(perpendicular.x) * 4,
          y: floorY,
          z: Math.min(z, endZ) - Math.abs(perpendicular.z) * 4,
        },
        {
          x: Math.max(x, endX) + Math.abs(perpendicular.x) * 4,
          y: groundY - 1,
          z: Math.max(z, endZ) + Math.abs(perpendicular.z) * 4,
        },
        "minecraft:stone",
      );
    }
  }

  _buildRoadMarkings(operations, roadLines, groundY) {
    const { center, halfSize, roadWidth } = this.config.MAP;
    const roadHalf = Math.floor(roadWidth / 2);

    // 中央線は交差点の手前で途切れる破線にする。
    for (const offset of roadLines) {
      for (let position = -halfSize + 6; position <= halfSize - 6; position += 11) {
        const end = Math.min(position + 3, halfSize - 5);
        if (!roadLines.some((road) => Math.abs(road - position) <= roadHalf + 4)) {
          this._fill(
            operations,
            { x: center.x + offset, y: groundY, z: center.z + position },
            { x: center.x + offset, y: groundY, z: center.z + end },
            "minecraft:yellow_concrete",
          );
          this._fill(
            operations,
            { x: center.x + position, y: groundY, z: center.z + offset },
            { x: center.x + end, y: groundY, z: center.z + offset },
            "minecraft:yellow_concrete",
          );
        }
      }
    }

    // 主要交差点の半数へ横断歩道を置き、単調な道路に変化を付ける。
    const innerRoads = roadLines.slice(1, -1);
    innerRoads.forEach((xOffset, xIndex) => {
      innerRoads.forEach((zOffset, zIndex) => {
        if ((xIndex + zIndex) % 2 !== 0) return;
        for (let stripe = -roadHalf; stripe <= roadHalf; stripe += 2) {
          this._fill(
            operations,
            { x: center.x + xOffset + stripe, y: groundY, z: center.z + zOffset - roadHalf - 2 },
            { x: center.x + xOffset + stripe, y: groundY, z: center.z + zOffset - roadHalf - 1 },
            "minecraft:white_concrete",
          );
          this._fill(
            operations,
            { x: center.x + xOffset + stripe, y: groundY, z: center.z + zOffset + roadHalf + 1 },
            { x: center.x + xOffset + stripe, y: groundY, z: center.z + zOffset + roadHalf + 2 },
            "minecraft:white_concrete",
          );
          this._fill(
            operations,
            { x: center.x + xOffset - roadHalf - 2, y: groundY, z: center.z + zOffset + stripe },
            { x: center.x + xOffset - roadHalf - 1, y: groundY, z: center.z + zOffset + stripe },
            "minecraft:white_concrete",
          );
          this._fill(
            operations,
            { x: center.x + xOffset + roadHalf + 1, y: groundY, z: center.z + zOffset + stripe },
            { x: center.x + xOffset + roadHalf + 2, y: groundY, z: center.z + zOffset + stripe },
            "minecraft:white_concrete",
          );
        }
      });
    });
  }

  _buildPlaza(operations, x, z, groundY) {
    this._fill(
      operations,
      { x: x - 10, y: groundY, z: z - 10 },
      { x: x + 10, y: groundY, z: z + 10 },
      "minecraft:stone_bricks",
    );
    this._fill(
      operations,
      { x: x - 8, y: groundY, z: z - 2 },
      { x: x + 8, y: groundY, z: z + 2 },
      "minecraft:polished_andesite",
    );
    this._fill(
      operations,
      { x: x - 2, y: groundY, z: z - 8 },
      { x: x + 2, y: groundY, z: z + 8 },
      "minecraft:polished_andesite",
    );
    this._fill(
      operations,
      { x: x - 4, y: groundY + 1, z: z - 4 },
      { x: x + 4, y: groundY + 1, z: z + 4 },
      "minecraft:quartz_block",
    );
    this._fill(
      operations,
      { x: x - 3, y: groundY + 2, z: z - 3 },
      { x: x + 3, y: groundY + 2, z: z + 3 },
      "minecraft:light_blue_stained_glass",
    );
    this._fill(
      operations,
      { x, y: groundY + 2, z },
      { x, y: groundY + 7, z },
      "minecraft:sea_lantern",
    );
    this._fill(operations, { x: x - 8, y: groundY + 1, z: z - 8 }, { x: x - 4, y: groundY + 1, z: z - 8 }, "minecraft:spruce_planks");
    this._fill(operations, { x: x + 4, y: groundY + 1, z: z + 8 }, { x: x + 8, y: groundY + 1, z: z + 8 }, "minecraft:spruce_planks");

    // 4方向へ専門店を配置。色分けした屋根で遠くから店の種類を判別できる。
    this._buildMarketStall(operations, x - 8, z, groundY, "minecraft:red_wool", "minecraft:white_wool", "x");
    this._buildMarketStall(operations, x + 8, z, groundY, "minecraft:gray_wool", "minecraft:white_wool", "x");
    this._buildMarketStall(operations, x, z - 8, groundY, "minecraft:blue_wool", "minecraft:white_wool", "z");
    this._buildMarketStall(operations, x, z + 8, groundY, "minecraft:purple_wool", "minecraft:black_wool", "z");
    this.lootPoints.push(
      { x: x - 7, y: groundY + 1, z: z - 7 },
      { x: x + 7, y: groundY + 1, z: z + 7 },
      { x: x - 7, y: groundY + 1, z: z + 7 },
      { x: x + 7, y: groundY + 1, z: z - 7 },
    );
  }

  _buildMarketStall(operations, x, z, groundY, primary, stripe, axis) {
    const wideX = axis === "x" ? 2 : 1;
    const wideZ = axis === "z" ? 2 : 1;
    for (const [postX, postZ] of [
      [x - wideX, z - wideZ],
      [x + wideX, z - wideZ],
      [x - wideX, z + wideZ],
      [x + wideX, z + wideZ],
    ]) {
      this._fill(operations, { x: postX, y: groundY + 1, z: postZ }, { x: postX, y: groundY + 3, z: postZ }, "minecraft:dark_oak_fence");
    }
    this._fill(
      operations,
      { x: x - wideX, y: groundY + 4, z: z - wideZ },
      { x: x + wideX, y: groundY + 4, z: z + wideZ },
      primary,
    );
    if (axis === "x") {
      this._fill(operations, { x, y: groundY + 4, z: z - wideZ }, { x, y: groundY + 4, z: z + wideZ }, stripe);
    } else {
      this._fill(operations, { x: x - wideX, y: groundY + 4, z }, { x: x + wideX, y: groundY + 4, z }, stripe);
    }
    this._fill(operations, { x, y: groundY + 4, z }, { x, y: groundY + 4, z }, "minecraft:sea_lantern");
    this._fill(operations, { x: x - 1, y: groundY, z: z - 1 }, { x: x + 1, y: groundY, z: z + 1 }, "minecraft:quartz_block");
  }

  _heightForTemplate(template, heightOffset) {
    const ranges = {
      tower: [32, 46],
      office: [22, 32],
      large: [16, 24],
      warehouse: [10, 14],
      shop: [9, 13],
      small: [8, 12],
    };
    const [minimum, maximum] = ranges[template] ?? ranges.small;
    // テーマ差を付けつつ、屋上設備を含めてMAP.topYを超えない高さに制限する。
    const safeMaximum = this.config.MAP.topY - this.config.MAP.center.y - 8;
    return Math.max(8, Math.min(safeMaximum, randomInt(minimum, maximum) + heightOffset));
  }

  _isHotDistrictLot(profile, xOffset, zOffset) {
    if (!profile || xOffset === 0 || zOffset === 0) return false;
    return Math.sign(xOffset) === profile.hotDistrict.xSign
      && Math.sign(zOffset) === profile.hotDistrict.zSign;
  }

  _registerHotDistrictLoot(profile, xOffset, zOffset, lotX, lotZ, groundY) {
    if (!this._isHotDistrictLot(profile, xOffset, zOffset)) return;
    const cellSize = this.config.MAP.cellSize;
    const checker = Math.abs(Math.round(xOffset / cellSize)) + Math.abs(Math.round(zOffset / cellSize));
    if (checker % 2 !== 0) return;
    // 入口寄りの空間へ追加Lootを置き、同じ街でも探索優先地区を毎試合変える。
    const point = { x: lotX + 3, y: groundY + 1, z: lotZ - 4 };
    this.lootPoints.push(point);
    this.priorityLootPoints.push(point);
  }

  _buildLandmark(operations, landmarkId, x, z, groundY, profile) {
    if (landmarkId === "hospital") {
      this._buildHospital(operations, x, z, groundY);
    } else if (landmarkId === "fire_station") {
      this._buildFireStation(operations, x, z, groundY);
    } else if (landmarkId === "construction") {
      this._buildConstructionSite(operations, x, z, groundY, profile.theme.accentBlock);
    } else {
      this._buildCommunicationsTower(operations, x, z, groundY, profile.theme.accentBlock);
    }
  }

  _buildHospital(operations, x, z, groundY) {
    const height = 26;
    this._buildBuilding(
      operations,
      x,
      z,
      groundY,
      18,
      height,
      "office",
      ["minecraft:white_concrete", "minecraft:light_blue_concrete"],
    );
    const facadeZ = z - 10;
    const markerY = groundY + 16;
    const markerBlock = "minecraft:blue_concrete";
    // 病院正面は宗教・団体の標章と混同しない青い「H」マーカーにする。
    for (const markerX of [x - 3, x + 3]) {
      this._fill(
        operations,
        { x: markerX, y: markerY - 3, z: facadeZ },
        { x: markerX, y: markerY + 3, z: facadeZ },
        markerBlock,
      );
    }
    this._fill(operations, { x: x - 3, y: markerY, z: facadeZ }, { x: x + 3, y: markerY, z: facadeZ }, markerBlock);
    this._fill(operations, { x: x - 5, y: groundY + 1, z: z + 6 }, { x: x - 3, y: groundY + 2, z: z + 7 }, "minecraft:white_wool");
    this.lootPoints.push({ x: x + 5, y: groundY + 1, z: z - 4 });
  }

  _buildFireStation(operations, x, z, groundY) {
    this._buildBuilding(
      operations,
      x,
      z,
      groundY,
      18,
      13,
      "warehouse",
      ["minecraft:brick_block", "minecraft:red_concrete"],
    );
    this._fill(operations, { x: x - 8, y: groundY + 7, z: z - 10 }, { x: x + 8, y: groundY + 8, z: z - 10 }, "minecraft:red_concrete");
    for (const sirenX of [x - 5, x + 5]) {
      this._fill(operations, { x: sirenX, y: groundY + 10, z: z - 10 }, { x: sirenX, y: groundY + 10, z: z - 10 }, "minecraft:redstone_lamp");
    }
    this.lootPoints.push({ x: x + 6, y: groundY + 1, z: z - 4 });
  }

  _buildConstructionSite(operations, x, z, groundY, accentBlock) {
    // 骨組みだけが宙に浮いた生成ミスに見えないよう、基礎・実床・階段・安全柵を
    // 先に完成させる。外壁だけを部分施工にして「建設中」を表現する。
    this._fill(operations, { x: x - 9, y: groundY, z: z - 9 }, { x: x + 9, y: groundY, z: z + 9 }, "minecraft:smooth_stone");

    const gridOffsets = [-7, 0, 7];
    for (const offsetX of gridOffsets) {
      for (const offsetZ of gridOffsets) {
        this._fill(
          operations,
          { x: x + offsetX, y: groundY + 1, z: z + offsetZ },
          { x: x + offsetX, y: groundY + 14, z: z + offsetZ },
          "minecraft:polished_andesite",
        );
      }
    }

    const floorLevels = [groundY + 5, groundY + 9, groundY + 13];
    for (const floorY of floorLevels) {
      // 全階に歩ける床を置き、後段の共通階段処理で必要な開口だけを施工する。
      this._fill(
        operations,
        { x: x - 7, y: floorY, z: z - 7 },
        { x: x + 7, y: floorY, z: z + 7 },
        "minecraft:smooth_stone",
      );

      // 柱間の主梁。床の下面から構造が分かるが、空中の枠には見えない。
      for (const axisOffset of gridOffsets) {
        this._fill(
          operations,
          { x: x - 7, y: floorY, z: z + axisOffset },
          { x: x + 7, y: floorY, z: z + axisOffset },
          "minecraft:polished_andesite",
        );
        this._fill(
          operations,
          { x: x + axisOffset, y: floorY, z: z - 7 },
          { x: x + axisOffset, y: floorY, z: z + 7 },
          "minecraft:polished_andesite",
        );
      }

      // 各階の外周安全柵。南面中央は資材搬入用に4ブロック空ける。
      this._fill(operations, { x: x - 7, y: floorY + 1, z: z + 7 }, { x: x + 7, y: floorY + 1, z: z + 7 }, "minecraft:iron_bars");
      this._fill(operations, { x: x - 7, y: floorY + 1, z: z - 7 }, { x: x - 3, y: floorY + 1, z: z - 7 }, "minecraft:iron_bars");
      this._fill(operations, { x: x + 3, y: floorY + 1, z: z - 7 }, { x: x + 7, y: floorY + 1, z: z - 7 }, "minecraft:iron_bars");
      this._fill(operations, { x: x - 7, y: floorY + 1, z: z - 6 }, { x: x - 7, y: floorY + 1, z: z + 6 }, "minecraft:iron_bars");
      this._fill(operations, { x: x + 7, y: floorY + 1, z: z - 6 }, { x: x + 7, y: floorY + 1, z: z + 6 }, "minecraft:iron_bars");

      for (const [lightX, lightZ] of [[-4, -4], [4, -4], [-4, 4], [4, 4]]) {
        this._fill(
          operations,
          { x: x + lightX, y: floorY, z: z + lightZ },
          { x: x + lightX, y: floorY, z: z + lightZ },
          "minecraft:sea_lantern",
        );
      }
    }

    // 施工済みの外壁パネルを階ごとにずらし、欠損ではなく工事途中だと分かる外観にする。
    this._fill(operations, { x: x - 7, y: groundY + 1, z: z + 7 }, { x: x + 1, y: groundY + 4, z: z + 7 }, "minecraft:light_gray_concrete");
    this._fill(operations, { x: x - 7, y: groundY + 6, z: z + 7 }, { x: x - 1, y: groundY + 8, z: z + 7 }, "minecraft:light_gray_concrete");
    this._fill(operations, { x: x + 7, y: groundY + 6, z: z - 6 }, { x: x + 7, y: groundY + 8, z: z + 1 }, "minecraft:light_gray_concrete");
    this._fill(operations, { x: x - 6, y: groundY + 10, z: z - 7 }, { x: x + 1, y: groundY + 12, z: z - 7 }, "minecraft:light_gray_concrete");
    this._fill(operations, { x: x - 3, y: groundY + 2, z: z + 7 }, { x: x - 1, y: groundY + 3, z: z + 7 }, "minecraft:glass");

    // 地上階の現場事務所。入口と窓を空け、物資地点としても利用する。
    this._fill(operations, { x: x - 6, y: groundY + 1, z: z - 6 }, { x: x - 1, y: groundY + 4, z: z - 2 }, "minecraft:blue_concrete");
    this._fill(operations, { x: x - 5, y: groundY + 1, z: z - 5 }, { x: x - 2, y: groundY + 3, z: z - 3 }, "minecraft:air");
    this._fill(operations, { x: x - 4, y: groundY + 1, z: z - 2 }, { x: x - 3, y: groundY + 3, z: z - 2 }, "minecraft:air");
    this._fill(operations, { x: x - 6, y: groundY + 2, z: z - 4 }, { x: x - 6, y: groundY + 3, z: z - 3 }, "minecraft:glass");
    this._fill(operations, { x: x - 6, y: groundY + 4, z: z - 6 }, { x: x - 1, y: groundY + 4, z: z - 2 }, accentBlock);

    // 通常ビルと同じ実階段を使い、1階から最上階までジャンプなしで接続する。
    this._buildStairwell(operations, {
      centerX: x,
      centerZ: z,
      baseY: groundY + 1,
      height: 14,
    });

    // 階段室の空間確保で消えた右奥の外周柵だけを復旧する。
    // 階段の上階踊り場はz+6までなので、動線を塞がず落下も防げる。
    for (const floorY of floorLevels) {
      this._fill(operations, { x: x + 2, y: floorY + 1, z: z + 7 }, { x: x + 7, y: floorY + 1, z: z + 7 }, "minecraft:iron_bars");
      this._fill(operations, { x: x + 7, y: floorY + 1, z: z + 2 }, { x: x + 7, y: floorY + 1, z: z + 6 }, "minecraft:iron_bars");
    }

    // 地上から見えるタワークレーン。柱は建物外周へ寄せ、床や階段を貫通させない。
    this._fill(operations, { x: x + 9, y: groundY + 1, z: z + 8 }, { x: x + 9, y: groundY + 23, z: z + 8 }, "minecraft:yellow_concrete");
    this._fill(operations, { x: x - 8, y: groundY + 23, z: z + 8 }, { x: x + 9, y: groundY + 23, z: z + 8 }, "minecraft:yellow_concrete");
    this._fill(operations, { x: x + 6, y: groundY + 22, z: z + 8 }, { x: x + 9, y: groundY + 22, z: z + 8 }, "minecraft:yellow_concrete");
    this._fill(operations, { x: x - 8, y: groundY + 18, z: z + 8 }, { x: x - 8, y: groundY + 22, z: z + 8 }, "minecraft:iron_bars");
    this._fill(operations, { x: x - 8, y: groundY + 17, z: z + 8 }, { x: x - 8, y: groundY + 17, z: z + 8 }, accentBlock);

    // 敷地境界は低い安全柵にし、南側中央を正面入口として必ず開ける。
    this._fill(operations, { x: x - 9, y: groundY + 1, z: z - 9 }, { x: x - 3, y: groundY + 1, z: z - 9 }, "minecraft:yellow_concrete");
    this._fill(operations, { x: x + 3, y: groundY + 1, z: z - 9 }, { x: x + 9, y: groundY + 1, z: z - 9 }, "minecraft:yellow_concrete");
    this._fill(operations, { x: x - 9, y: groundY + 1, z: z - 8 }, { x: x - 9, y: groundY + 1, z: z + 9 }, "minecraft:iron_bars");
    this._fill(operations, { x: x + 9, y: groundY + 1, z: z - 8 }, { x: x + 9, y: groundY + 1, z: z + 7 }, "minecraft:iron_bars");

    for (const [crateX, crateZ] of [[3, -6], [5, -6], [-5, 5]]) {
      this._fill(
        operations,
        { x: x + crateX, y: groundY + 1, z: z + crateZ },
        { x: x + crateX + 1, y: groundY + 2, z: z + crateZ + 1 },
        "minecraft:oak_planks",
      );
    }
    this.lootPoints.push(
      { x: x - 3, y: groundY + 1, z: z - 4 },
      { x: x + 4, y: groundY + 1, z: z - 4 },
      { x: x - 4, y: groundY + 6, z: z + 4 },
    );
  }

  _buildCommunicationsTower(operations, x, z, groundY, accentBlock) {
    this._buildBuilding(
      operations,
      x,
      z,
      groundY,
      13,
      9,
      "small",
      ["minecraft:light_gray_concrete", accentBlock],
    );
    const roofY = groundY + 11;
    this._fill(operations, { x, y: roofY, z }, { x, y: roofY + 20, z }, "minecraft:iron_bars");
    for (const braceY of [roofY + 5, roofY + 10, roofY + 15]) {
      this._fill(operations, { x: x - 3, y: braceY, z }, { x: x + 3, y: braceY, z }, "minecraft:iron_bars");
      this._fill(operations, { x, y: braceY, z: z - 3 }, { x, y: braceY, z: z + 3 }, "minecraft:iron_bars");
    }
    this._fill(operations, { x, y: roofY + 21, z }, { x, y: roofY + 21, z }, "minecraft:sea_lantern");
    this.lootPoints.push({ x: x - 4, y: groundY + 1, z: z - 3 });
  }

  _buildBuilding(operations, centerX, centerZ, groundY, size, height, template, forcedPalette = undefined) {
    const half = Math.floor(size / 2);
    const minX = centerX - half;
    const maxX = centerX + half;
    const minZ = centerZ - half;
    const maxZ = centerZ + half;
    const palettePool = this.generationProfile?.theme.palettes ?? WALL_PALETTES;
    const [wall, accent] = forcedPalette ?? randomChoice(palettePool);
    const baseY = groundY + 1;

    this._fill(operations, { x: minX, y: groundY, z: minZ }, { x: maxX, y: groundY, z: maxZ }, accent);
    this._fill(operations, { x: minX, y: baseY, z: minZ }, { x: maxX, y: baseY + height - 1, z: maxZ }, wall);
    this._fill(
      operations,
      { x: minX + 1, y: baseY, z: minZ + 1 },
      { x: maxX - 1, y: baseY + height - 2, z: maxZ - 1 },
      "minecraft:air",
    );

    // 南側の入口。倉庫は搬入口を広くする。
    const entranceHalf = template === "warehouse" ? 3 : 1;
    const entranceHeight = template === "warehouse" ? 4 : 2;
    this._fill(
      operations,
      { x: centerX - entranceHalf, y: baseY, z: minZ },
      { x: centerX + entranceHalf, y: baseY + entranceHeight, z: minZ },
      "minecraft:air",
    );

    // 4ブロックごとの窓帯で、階数が外観から分かるようにする。
    const windowLevels = template === "warehouse"
      ? [baseY + 3]
      : Array.from({ length: Math.max(1, Math.floor((height - 2) / 4)) }, (_, index) => baseY + 2 + index * 4);
    for (const windowY of windowLevels) {
      if (windowY + 1 >= baseY + height - 1) continue;
      this._fill(operations, { x: minX, y: windowY, z: centerZ - 3 }, { x: minX, y: windowY + 1, z: centerZ + 3 }, "minecraft:glass");
      this._fill(operations, { x: maxX, y: windowY, z: centerZ - 3 }, { x: maxX, y: windowY + 1, z: centerZ + 3 }, "minecraft:glass");
      this._fill(operations, { x: centerX - 3, y: windowY, z: maxZ }, { x: centerX + 3, y: windowY + 1, z: maxZ }, "minecraft:glass");
      if (template !== "warehouse") {
        this._fill(operations, { x: minX + 2, y: windowY, z: minZ }, { x: centerX - 3, y: windowY + 1, z: minZ }, "minecraft:glass");
        this._fill(operations, { x: centerX + 3, y: windowY, z: minZ }, { x: maxX - 2, y: windowY + 1, z: minZ }, "minecraft:glass");
      }
    }

    if (["large", "office", "tower"].includes(template)) {
      for (let floorY = baseY + 4; floorY < baseY + height - 1; floorY += 4) {
        // 実際に歩ける中間階。階段用の開口部は後段でまとめて施工する。
        this._fill(
          operations,
          { x: minX + 1, y: floorY, z: minZ + 1 },
          { x: maxX - 1, y: floorY, z: maxZ - 1 },
          accent,
        );
        this._fill(
          operations,
          { x: centerX + 2, y: floorY, z: centerZ + 2 },
          { x: centerX + 3, y: floorY, z: centerZ + 3 },
          "minecraft:air",
        );
        this.lootPoints.push({ x: minX + 2, y: floorY + 1, z: maxZ - 2 });
      }
    }

    if (template === "shop") {
      // 店舗は広いショーウィンドウと色付きのひさしを持つ。
      this._fill(operations, { x: minX + 2, y: baseY + 1, z: minZ }, { x: maxX - 2, y: baseY + 3, z: minZ }, "minecraft:glass");
      this._fill(operations, { x: minX + 1, y: baseY + 4, z: minZ - 1 }, { x: maxX - 1, y: baseY + 4, z: minZ - 1 }, "minecraft:orange_wool");
      this._fill(
        operations,
        { x: centerX - 1, y: baseY, z: minZ },
        { x: centerX + 1, y: baseY + 2, z: minZ },
        "minecraft:air",
      );
    }

    if (template === "warehouse") {
      // 屋根の採光窓と荷物棚。
      this._fill(operations, { x: centerX - 4, y: baseY + height - 1, z: minZ + 3 }, { x: centerX + 4, y: baseY + height - 1, z: minZ + 4 }, "minecraft:glass");
      this._fill(operations, { x: minX + 3, y: baseY, z: centerZ - 5 }, { x: minX + 4, y: baseY + 2, z: centerZ + 5 }, "minecraft:spruce_planks");
      this._fill(operations, { x: maxX - 4, y: baseY, z: centerZ - 5 }, { x: maxX - 3, y: baseY + 2, z: centerZ + 5 }, "minecraft:spruce_planks");
    }

    this._decorateBuildingInterior(
      operations,
      { centerX, centerZ, minX, maxX, minZ, maxZ, baseY, height, half },
      template,
      accent,
    );
    if (["large", "office", "tower"].includes(template)) {
      this._buildStairwell(operations, { centerX, centerZ, baseY, height });
    }
    this._addInteriorLighting(
      operations,
      { centerX, centerZ, baseY, height, half },
      template,
    );

    // 道路側から入口が分かる照明付きファサード。
    const entranceLightY = baseY + entranceHeight + 1;
    this._fill(
      operations,
      { x: centerX - entranceHalf - 1, y: baseY, z: minZ - 1 },
      { x: centerX - entranceHalf - 1, y: entranceLightY, z: minZ - 1 },
      accent,
    );
    this._fill(
      operations,
      { x: centerX + entranceHalf + 1, y: baseY, z: minZ - 1 },
      { x: centerX + entranceHalf + 1, y: entranceLightY, z: minZ - 1 },
      accent,
    );
    this._fill(
      operations,
      { x: centerX - entranceHalf - 1, y: entranceLightY, z: minZ - 1 },
      { x: centerX + entranceHalf + 1, y: entranceLightY, z: minZ - 1 },
      accent,
    );
    this._fill(
      operations,
      { x: centerX, y: entranceLightY, z: minZ - 1 },
      { x: centerX, y: entranceLightY, z: minZ - 1 },
      "minecraft:sea_lantern",
    );

    // 屋上の縁、設備、タワーのアンテナ。
    this._fill(operations, { x: minX, y: baseY + height, z: minZ }, { x: maxX, y: baseY + height, z: minZ }, wall);
    this._fill(operations, { x: minX, y: baseY + height, z: maxZ }, { x: maxX, y: baseY + height, z: maxZ }, wall);
    this._fill(operations, { x: minX, y: baseY + height, z: minZ + 1 }, { x: minX, y: baseY + height, z: maxZ - 1 }, wall);
    this._fill(operations, { x: maxX, y: baseY + height, z: minZ + 1 }, { x: maxX, y: baseY + height, z: maxZ - 1 }, wall);
    this._fill(operations, { x: centerX - 2, y: baseY + height, z: centerZ - 1 }, { x: centerX + 2, y: baseY + height + 1, z: centerZ + 1 }, "minecraft:iron_block");
    if (template === "tower") {
      this._fill(operations, { x: centerX, y: baseY + height + 2, z: centerZ }, { x: centerX, y: baseY + height + 6, z: centerZ }, "minecraft:iron_bars");
      this._fill(operations, { x: centerX, y: baseY + height + 7, z: centerZ }, { x: centerX, y: baseY + height + 7, z: centerZ }, "minecraft:sea_lantern");
    }

    this.lootPoints.push(
      { x: centerX, y: baseY, z: centerZ },
      { x: minX + 2, y: baseY, z: maxZ - 2 },
    );
    if (["large", "office", "tower", "warehouse"].includes(template)) {
      this.lootPoints.push({ x: maxX - 2, y: baseY, z: maxZ - 2 });
    }
  }

  _addInteriorLighting(operations, bounds, template) {
    const { centerX, centerZ, baseY, height, half } = bounds;
    const roofY = baseY + height - 1;
    const ceilingLevels = [roofY];
    if (["large", "office", "tower"].includes(template)) {
      for (let floorY = baseY + 4; floorY < roofY; floorY += 4) ceilingLevels.unshift(floorY);
    }

    const inset = Math.max(2, Math.min(4, half - 2));
    const lightOffsets = template === "warehouse"
      ? [[-5, -4], [0, -4], [5, -4], [-5, 4], [0, 4], [5, 4]]
      : [[-inset, -inset], [inset, -inset], [-inset, inset], [inset, inset]];

    for (const ceilingY of ceilingLevels) {
      for (const [offsetX, offsetZ] of lightOffsets) {
        this._fill(
          operations,
          { x: centerX + offsetX, y: ceilingY, z: centerZ + offsetZ },
          { x: centerX + offsetX, y: ceilingY, z: centerZ + offsetZ },
          "minecraft:sea_lantern",
        );
      }
    }
  }

  _buildStairwell(operations, bounds) {
    const { centerX, centerZ, baseY, height } = bounds;
    const roofY = baseY + height - 1;
    const shaftMinX = centerX - 1;
    const dividerX = centerX + 3;
    const shaftMaxX = centerX + 7;
    const westLane = Object.freeze({ minX: centerX, maxX: centerX + 2 });
    const eastLane = Object.freeze({ minX: centerX + 4, maxX: centerX + 6 });
    const northLanding = Object.freeze({ minZ: centerZ - 4, maxZ: centerZ - 3 });
    const southLanding = Object.freeze({ minZ: centerZ + 2, maxZ: centerZ + 4 });

    // 実際の床ブロックYを列挙する。1階床はbaseY-1、上階床はbaseY+4から
    // 4ブロック間隔なので、最初の階だけ5段、以降は4段必要になる。
    const floorLevels = [baseY - 1];
    for (let floorY = baseY + 4; floorY < roofY; floorY += 4) floorLevels.push(floorY);

    // 先に階段室全体を一度だけ空ける。階ごとに空け直すと、直前の階で置いた
    // 手すりや照明を次のループが消してしまうため、一括施工にする。
    this._fill(
      operations,
      { x: shaftMinX, y: baseY, z: northLanding.minZ },
      { x: shaftMaxX, y: roofY - 1, z: southLanding.maxZ },
      "minecraft:air",
    );

    // 往路と復路を同じ縦レーンへ重ねると、上の便が下の便の頭上を塞ぐ。
    // 西レーンは北上、東レーンは南下専用とし、広い踊り場で左右を接続する。
    for (const floorY of floorLevels) {
      for (const { minZ, maxZ } of [northLanding, southLanding]) {
        this._fill(
          operations,
          { x: shaftMinX, y: floorY, z: minZ },
          { x: shaftMaxX, y: floorY, z: maxZ },
          "minecraft:polished_andesite",
        );
        this._fill(
          operations,
          { x: shaftMinX, y: floorY + 1, z: minZ },
          { x: shaftMinX, y: floorY + 1, z: maxZ },
          "minecraft:iron_bars",
        );
        this._fill(
          operations,
          { x: shaftMaxX, y: floorY + 1, z: minZ },
          { x: shaftMaxX, y: floorY + 1, z: maxZ },
          "minecraft:iron_bars",
        );
      }
    }

    for (let floorIndex = 0; floorIndex < floorLevels.length - 1; floorIndex += 1) {
      const lowerFloorY = floorLevels[floorIndex];
      const upperFloorY = floorLevels[floorIndex + 1];
      const steps = upperFloorY - lowerFloorY;
      const ascendingNorth = floorIndex % 2 === 0;
      const deltaZ = ascendingNorth ? -1 : 1;
      const arrivalZ = ascendingNorth ? northLanding.maxZ : southLanding.minZ;
      const startZ = arrivalZ - deltaZ * steps;
      const flightLane = ascendingNorth ? westLane : eastLane;
      const railXs = ascendingNorth
        ? [shaftMinX, dividerX]
        : [dividerX, shaftMaxX];

      // 3ブロック幅の便を左右別レーンへ置く。上下階の便が同じ座標に重ならず、
      // 全段でプレイヤーの頭上に2ブロック以上の空間を確保できる。
      this._buildStairFlight(operations, {
        minX: flightLane.minX,
        maxX: flightLane.maxX,
        startY: lowerFloorY + 1,
        startZ,
        deltaZ,
        steps,
        direction: ascendingNorth ? 3 : 2,
        railXs,
        supportBaseY: lowerFloorY + 1,
      });

      const lightX = Math.floor((flightLane.minX + flightLane.maxX) / 2);
      this._fill(
        operations,
        { x: lightX, y: upperFloorY, z: arrivalZ },
        { x: lightX, y: upperFloorY, z: arrivalZ },
        "minecraft:sea_lantern",
      );
    }
  }

  _buildStairFlight(operations, flight) {
    const { minX, maxX, startY, startZ, deltaZ, steps, direction, railXs, supportBaseY } = flight;
    for (let step = 0; step < steps; step += 1) {
      const y = startY + step;
      const z = startZ + deltaZ * step;
      if (y > supportBaseY) {
        this._fill(
          operations,
          { x: minX, y: supportBaseY, z },
          { x: maxX, y: y - 1, z },
          "minecraft:polished_andesite",
        );
      }
      this._fill(
        operations,
        { x: minX, y, z },
        { x: maxX, y, z },
        "minecraft:polished_andesite_stairs",
        { weirdo_direction: direction, upside_down_bit: false },
      );
      for (const railX of railXs) {
        this._fill(
          operations,
          { x: railX, y: y + 1, z },
          { x: railX, y: y + 1, z },
          "minecraft:iron_bars",
        );
      }
    }
  }

  _decorateBuildingInterior(operations, bounds, template, accent) {
    const { centerX, centerZ, minX, maxX, minZ, maxZ, baseY, height } = bounds;

    if (template === "small") {
      // 小型住宅: 二部屋構成と生活設備。
      this._fill(operations, { x: minX + 1, y: baseY, z: centerZ + 1 }, { x: maxX - 1, y: baseY + 2, z: centerZ + 1 }, accent);
      this._fill(operations, { x: centerX - 1, y: baseY, z: centerZ + 1 }, { x: centerX + 1, y: baseY + 1, z: centerZ + 1 }, "minecraft:air");
      this._fill(operations, { x: minX + 1, y: baseY, z: maxZ - 1 }, { x: minX + 3, y: baseY + 1, z: maxZ - 1 }, "minecraft:bookshelf");
      this._fill(operations, { x: maxX - 2, y: baseY, z: maxZ - 1 }, { x: maxX - 1, y: baseY, z: maxZ - 1 }, "minecraft:furnace");
      this._fill(operations, { x: minX + 2, y: baseY, z: minZ + 2 }, { x: minX + 2, y: baseY, z: minZ + 2 }, "minecraft:crafting_table");
      return;
    }

    if (template === "shop") {
      // 店舗: レジカウンター、商品棚、バックヤード。
      this._fill(operations, { x: centerX - 4, y: baseY, z: centerZ + 3 }, { x: centerX + 4, y: baseY, z: centerZ + 3 }, "minecraft:quartz_block");
      this._fill(operations, { x: centerX + 2, y: baseY + 1, z: centerZ + 3 }, { x: centerX + 3, y: baseY + 1, z: centerZ + 3 }, "minecraft:iron_block");
      this._fill(operations, { x: minX + 2, y: baseY, z: centerZ - 1 }, { x: minX + 2, y: baseY + 2, z: maxZ - 2 }, "minecraft:bookshelf");
      this._fill(operations, { x: maxX - 2, y: baseY, z: centerZ - 1 }, { x: maxX - 2, y: baseY + 2, z: maxZ - 2 }, "minecraft:bookshelf");
      return;
    }

    if (template === "warehouse") {
      // 倉庫: 中央通路を残し、パレットと作業台を追加。
      this._fill(operations, { x: centerX - 5, y: baseY, z: maxZ - 4 }, { x: centerX - 2, y: baseY + 1, z: maxZ - 2 }, "minecraft:oak_planks");
      this._fill(operations, { x: centerX + 2, y: baseY, z: maxZ - 4 }, { x: centerX + 5, y: baseY + 2, z: maxZ - 2 }, "minecraft:barrel");
      this._fill(operations, { x: centerX - 1, y: baseY, z: centerZ + 4 }, { x: centerX + 1, y: baseY, z: centerZ + 5 }, "minecraft:iron_block");
      return;
    }

    // 大型ビル: 各階を完全な空箱にせず、廊下・部屋・机を作る。
    if (["large", "office", "tower"].includes(template)) {
      const floorBases = [baseY];
      for (let floorY = baseY + 4; floorY < baseY + height - 1; floorY += 4) floorBases.push(floorY + 1);

      for (const floorBase of floorBases) {
        if (floorBase + 2 >= baseY + height - 1) continue;
        this._fill(operations, { x: minX + 1, y: floorBase, z: centerZ + 1 }, { x: maxX - 1, y: floorBase + 2, z: centerZ + 1 }, accent);
        this._fill(operations, { x: centerX - 1, y: floorBase, z: centerZ + 1 }, { x: centerX + 1, y: floorBase + 1, z: centerZ + 1 }, "minecraft:air");
        this._fill(operations, { x: minX + 3, y: floorBase, z: centerZ - 3 }, { x: minX + 5, y: floorBase, z: centerZ - 2 }, "minecraft:spruce_planks");
        this._fill(operations, { x: maxX - 5, y: floorBase, z: centerZ - 3 }, { x: maxX - 3, y: floorBase, z: centerZ - 2 }, "minecraft:spruce_planks");
        this._fill(operations, { x: minX + 1, y: floorBase, z: maxZ - 2 }, { x: minX + 1, y: floorBase + 2, z: maxZ - 2 }, "minecraft:bookshelf");
      }
    }
  }

  _buildPark(operations, centerX, centerZ, groundY) {
    this._fill(operations, { x: centerX - 9, y: groundY, z: centerZ - 9 }, { x: centerX + 9, y: groundY, z: centerZ + 9 }, "minecraft:cobblestone");
    this._fill(operations, { x: centerX - 8, y: groundY, z: centerZ - 8 }, { x: centerX + 8, y: groundY, z: centerZ + 8 }, "minecraft:grass_block");
    this._fill(operations, { x: centerX - 1, y: groundY, z: centerZ - 8 }, { x: centerX + 1, y: groundY, z: centerZ + 8 }, "minecraft:polished_andesite");
    this._fill(operations, { x: centerX - 8, y: groundY, z: centerZ - 1 }, { x: centerX + 8, y: groundY, z: centerZ + 1 }, "minecraft:polished_andesite");

    for (const [offsetX, offsetZ] of [[-5, -5], [5, -5], [-5, 5], [5, 5]]) {
      const x = centerX + offsetX;
      const z = centerZ + offsetZ;
      this._fill(operations, { x: x - 2, y: groundY + 4, z: z - 2 }, { x: x + 2, y: groundY + 6, z: z + 2 }, "minecraft:oak_leaves");
      this._fill(operations, { x, y: groundY + 1, z }, { x, y: groundY + 5, z }, "minecraft:oak_log");
    }
    this._fill(operations, { x: centerX - 7, y: groundY + 1, z: centerZ + 2 }, { x: centerX - 4, y: groundY + 1, z: centerZ + 2 }, "minecraft:spruce_planks");
    this._fill(operations, { x: centerX + 4, y: groundY + 1, z: centerZ - 2 }, { x: centerX + 7, y: groundY + 1, z: centerZ - 2 }, "minecraft:spruce_planks");
    this.lootPoints.push(
      { x: centerX - 6, y: groundY + 1, z: centerZ },
      { x: centerX + 6, y: groundY + 1, z: centerZ },
    );
  }

  _buildParkingLot(operations, centerX, centerZ, groundY) {
    this._fill(operations, { x: centerX - 9, y: groundY, z: centerZ - 9 }, { x: centerX + 9, y: groundY, z: centerZ + 9 }, "minecraft:light_gray_concrete");
    this._fill(operations, { x: centerX - 8, y: groundY, z: centerZ - 8 }, { x: centerX + 8, y: groundY, z: centerZ + 8 }, "minecraft:gray_concrete");
    for (let xOffset = -6; xOffset <= 6; xOffset += 4) {
      this._fill(operations, { x: centerX + xOffset, y: groundY, z: centerZ - 7 }, { x: centerX + xOffset, y: groundY, z: centerZ - 1 }, "minecraft:white_concrete");
      this._fill(operations, { x: centerX + xOffset, y: groundY, z: centerZ + 1 }, { x: centerX + xOffset, y: groundY, z: centerZ + 7 }, "minecraft:white_concrete");
    }
    const carColors = ["minecraft:red_concrete", "minecraft:blue_concrete", "minecraft:yellow_concrete", "minecraft:white_concrete"];
    this._fill(operations, { x: centerX - 5, y: groundY + 1, z: centerZ - 6 }, { x: centerX - 3, y: groundY + 1, z: centerZ - 2 }, randomChoice(carColors));
    this._fill(operations, { x: centerX + 3, y: groundY + 1, z: centerZ + 2 }, { x: centerX + 5, y: groundY + 1, z: centerZ + 6 }, randomChoice(carColors));
    this._fill(operations, { x: centerX - 4, y: groundY + 2, z: centerZ - 5 }, { x: centerX - 4, y: groundY + 2, z: centerZ - 3 }, "minecraft:glass");
    this._fill(operations, { x: centerX + 4, y: groundY + 2, z: centerZ + 3 }, { x: centerX + 4, y: groundY + 2, z: centerZ + 5 }, "minecraft:glass");
    this.lootPoints.push(
      { x: centerX - 7, y: groundY + 1, z: centerZ + 7 },
      { x: centerX + 7, y: groundY + 1, z: centerZ - 7 },
    );
  }

  _buildRandomRoadEvents(operations, roadLines, lotCenters, groundY, profile) {
    const { center, roadWidth } = this.config.MAP;
    const roadHalf = Math.floor(roadWidth / 2);
    const candidates = shuffle([
      ...roadLines.slice(1, -1).flatMap((roadOffset) => lotCenters.map((segmentOffset) => ({
        orientation: "vertical",
        roadOffset,
        segmentOffset,
      }))),
      ...roadLines.slice(1, -1).flatMap((roadOffset) => lotCenters.map((segmentOffset) => ({
        orientation: "horizontal",
        roadOffset,
        segmentOffset,
      }))),
    ].filter(({ roadOffset, segmentOffset }) => Math.max(Math.abs(roadOffset), Math.abs(segmentOffset)) >= 40));
    const eventTypes = profile.theme.id === "emergency"
      ? ["checkpoint", "checkpoint", "barricade", "wreck"]
      : ["barricade", "wreck", "checkpoint"];

    for (const candidate of candidates.slice(0, profile.roadEventCount)) {
      const type = randomChoice(eventTypes);
      const vertical = candidate.orientation === "vertical";
      const x = center.x + (vertical ? candidate.roadOffset : candidate.segmentOffset);
      const z = center.z + (vertical ? candidate.segmentOffset : candidate.roadOffset);
      // 道路幅7の片側3ブロックだけを使用し、反対側4ブロックは必ず通行可能にする。
      const from = vertical
        ? { x: x - roadHalf, y: groundY + 1, z: z - 2 }
        : { x: x - 2, y: groundY + 1, z: z - roadHalf };
      const to = vertical
        ? { x: x - 1, y: groundY + 1, z: z + 2 }
        : { x: x + 2, y: groundY + 1, z: z - 1 };

      if (type === "wreck") {
        this._fill(operations, from, to, randomChoice(["minecraft:red_concrete", "minecraft:blue_concrete", "minecraft:gray_concrete"]));
        const glassFrom = vertical
          ? { x: x - roadHalf + 1, y: groundY + 2, z: z - 1 }
          : { x: x - 1, y: groundY + 2, z: z - roadHalf + 1 };
        const glassTo = vertical
          ? { x: x - 1, y: groundY + 2, z: z + 1 }
          : { x: x + 1, y: groundY + 2, z: z - 1 };
        this._fill(operations, glassFrom, glassTo, "minecraft:glass");
      } else if (type === "checkpoint") {
        this._fill(operations, from, { ...to, y: groundY + 2 }, "minecraft:iron_bars");
        const signal = vertical
          ? { x: x - 1, y: groundY + 3, z }
          : { x, y: groundY + 3, z: z - 1 };
        this._fill(operations, signal, signal, profile.theme.accentBlock);
      } else {
        this._fill(operations, from, to, "minecraft:red_concrete");
        const stripeFrom = vertical
          ? { x: x - roadHalf, y: groundY + 2, z }
          : { x, y: groundY + 2, z: z - roadHalf };
        const stripeTo = vertical
          ? { x: x - 1, y: groundY + 2, z }
          : { x, y: groundY + 2, z: z - 1 };
        this._fill(operations, stripeFrom, stripeTo, "minecraft:white_concrete");
      }

      // 開いている側の歩道にイベントLootを置く。交差点スポーンとは重ならない。
      this.lootPoints.push(vertical
        ? { x: x + roadHalf + 2, y: groundY + 1, z }
        : { x, y: groundY + 1, z: z + roadHalf + 2 });
    }
  }

  _buildStreetDetails(operations, roadLines, groundY, profile = this.generationProfile) {
    const { center, halfSize } = this.config.MAP;
    for (const xOffset of roadLines) {
      for (let zOffset = -halfSize + 8; zOffset <= halfSize - 8; zOffset += 20) {
        if (roadLines.some((road) => Math.abs(road - zOffset) < 5)) continue;
        const x = center.x + xOffset + 4;
        const z = center.z + zOffset;
        this._fill(operations, { x, y: groundY, z }, { x, y: groundY, z }, profile?.theme.accentBlock ?? "minecraft:light_gray_concrete");
        this._fill(operations, { x, y: groundY + 1, z }, { x, y: groundY + 3, z }, "minecraft:iron_bars");
        this._fill(operations, { x, y: groundY + 4, z }, { x, y: groundY + 4, z }, "minecraft:lantern");
        this.lootPoints.push({ x: x - 1, y: groundY + 1, z });
      }
    }
  }

  _fill(operations, from, to, block, states = undefined) {
    operations.push({ from, to, block, states });
  }

  _validateBlockTypes(operations) {
    const missing = [...new Set(operations.map((operation) => operation.block))]
      .filter((typeId) => !BlockTypes.get(typeId));
    if (missing.length > 0) {
      throw new Error(`統合版で利用できないブロックID: ${missing.join(", ")}`);
    }
  }
}
