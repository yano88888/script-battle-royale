import { ItemStack, system, world } from "@minecraft/server";
import { contentError, contentLog, randomChoice, randomInt, shuffle } from "../utils.js";

export class UndergroundManager {
  constructor(config, playerManager, mapGenerator, runtimeSettings) {
    this.config = config;
    this.playerManager = playerManager;
    this.mapGenerator = mapGenerator;
    this.runtimeSettings = runtimeSettings;
    this.active = false;
    this.lastSpawnTick = 0;
    this.lastDamageByMonster = new Map();
    this.spawnedMonsterIds = new Set();
    this.monsterRecords = new Map();
    this.pendingSpawns = new Map();
    this.lastSpawnByPoint = new Map();
    this.noPlayerSinceTick = undefined;
  }

  get dimension() {
    return world.getDimension(this.config.DIMENSION_ID);
  }

  subscribe() {
    world.afterEvents.entityHurt.subscribe((event) => this._handleHurt(event));
    world.afterEvents.entityDie.subscribe((event) => this._handleDeath(event));
  }

  start() {
    this.cleanup();
    this.active = this.config.UNDERGROUND.enabled;
    const timings = this.runtimeSettings.values;
    this.lastSpawnTick = system.currentTick
      - timings.undergroundSpawnIntervalSeconds * this.config.TICKS_PER_SECOND
      + timings.undergroundInitialDelaySeconds * this.config.TICKS_PER_SECOND;
    if (this.active) {
      contentLog(`underground encounters started / spawnPoints=${this.mapGenerator.getUndergroundSpawnPoints().length}`);
    }
  }

  stop() {
    this.active = false;
    this.cleanup();
  }

  reset() {
    this.stop();
    this.lastSpawnTick = 0;
    this.noPlayerSinceTick = undefined;
  }

  tick() {
    if (!this.active || !this.mapGenerator.generated) return;
    const settings = this.config.UNDERGROUND;
    const undergroundPlayers = this._getUndergroundPlayers();
    this._processPendingSpawns(undergroundPlayers);
    if (undergroundPlayers.length === 0) {
      this._handleEmptyUnderground(settings);
      return;
    }
    this.noPlayerSinceTick = undefined;
    const spawnIntervalTicks = this.runtimeSettings.values.undergroundSpawnIntervalSeconds * this.config.TICKS_PER_SECOND;
    if (system.currentTick - this.lastSpawnTick < spawnIntervalTicks) return;
    this.lastSpawnTick = system.currentTick;

    const existing = this._removeDistantMonsters(this._getMonsters(), undergroundPlayers, settings.despawnDistance);
    this.spawnedMonsterIds = new Set(existing.map((monster) => monster.id));
    const dynamicCap = Math.min(settings.maxAlive, undergroundPlayers.length * settings.maxAlivePerPlayer);
    const reservedCapacity = existing.length + this.pendingSpawns.size;
    const capacity = Math.max(0, dynamicCap - reservedCapacity);
    const requested = settings.spawnPerWave
      + Math.max(0, undergroundPlayers.length - 1) * settings.spawnPerExtraPlayer;
    const spawnCount = Math.min(capacity, requested);
    if (spawnCount <= 0) return;

    const candidates = shuffle(this.mapGenerator.getUndergroundSpawnPoints()).filter((point) => {
      const distancesSquared = undergroundPlayers.map((player) => this._horizontalDistanceSquared(player.location, point));
      const nearPlayer = distancesSquared.some((distanceSquared) => (
        distanceSquared >= settings.minSpawnDistance ** 2
        && distanceSquared <= settings.maxSpawnDistance ** 2
      ));
      const tooCloseToAnyPlayer = distancesSquared.some((distanceSquared) => distanceSquared < settings.minSpawnDistance ** 2);
      const occupied = existing.some((monster) => {
        return this._horizontalDistanceSquared(monster.location, point) < 5 * 5;
      });
      const key = this._pointKey(point);
      const pointCooldownTicks = this.runtimeSettings.values.undergroundPointCooldownSeconds * this.config.TICKS_PER_SECOND;
      const coolingDown = system.currentTick - (this.lastSpawnByPoint.get(key) ?? -pointCooldownTicks)
        < pointCooldownTicks;
      return nearPlayer
        && !tooCloseToAnyPlayer
        && !occupied
        && !this.pendingSpawns.has(key)
        && !coolingDown
        && !this._isNearEntrance(point, settings.entranceSafeRadius);
    });

    let scheduled = 0;
    for (const point of candidates) {
      if (scheduled >= spawnCount) break;
      const typeId = randomChoice(settings.monsterTypes);
      if (!typeId) break;
      const key = this._pointKey(point);
      this.pendingSpawns.set(key, {
        point,
        typeId,
        spawnAtTick: system.currentTick
          + this.runtimeSettings.values.undergroundWarningSeconds * this.config.TICKS_PER_SECOND,
      });
      this.lastSpawnByPoint.set(key, system.currentTick);
      this._showSpawnWarning(point, undergroundPlayers);
      scheduled += 1;
    }
    if (scheduled > 0) {
      contentLog(`underground monster wave queued / count=${scheduled} players=${undergroundPlayers.length} alive=${existing.length}`);
    }
  }

  cleanup() {
    for (const monster of this._getMonsters()) {
      try {
        monster.remove();
      } catch {
        // アンロードと重なった個体は次のワールド読込時に自然消滅へ任せる。
      }
    }
    this.lastDamageByMonster.clear();
    this.spawnedMonsterIds.clear();
    this.monsterRecords.clear();
    this.pendingSpawns.clear();
    this.lastSpawnByPoint.clear();
    this.noPlayerSinceTick = undefined;
  }

  _getUndergroundPlayers() {
    const settings = this.config.UNDERGROUND;
    return this.playerManager.getOnlineParticipants().filter((player) => {
      const data = this.playerManager.getData(player.name);
      return data?.alive
        && player.dimension.id === this.config.DIMENSION_ID
        && player.location.y >= settings.floorY - 2
        && player.location.y <= settings.floorY + 9;
    });
  }

  _processPendingSpawns(undergroundPlayers) {
    const settings = this.config.UNDERGROUND;
    if (undergroundPlayers.length === 0) {
      this.pendingSpawns.clear();
      return;
    }

    for (const [key, pending] of this.pendingSpawns) {
      if (system.currentTick < pending.spawnAtTick) {
        if ((pending.spawnAtTick - system.currentTick) % settings.warningParticleIntervalTicks === 0) {
          this._showSpawnWarning(pending.point, undergroundPlayers);
        }
        continue;
      }
      this.pendingSpawns.delete(key);
      const tooClose = undergroundPlayers.some((player) => (
        this._horizontalDistanceSquared(player.location, pending.point) < settings.cancelSpawnDistance ** 2
      ));
      if (tooClose || this._isSpawnPointBlocked(pending.point)) {
        contentLog(`underground monster spawn canceled / point=${key} reason=${tooClose ? "player-close" : "blocked"}`);
        continue;
      }
      try {
        const monster = this.dimension.spawnEntity(pending.typeId, pending.point);
        monster.addTag(settings.entityTag);
        monster.nameTag = "§2地下略奪者 §a[エメラルド報酬]";
        this.spawnedMonsterIds.add(monster.id);
        this.monsterRecords.set(monster.id, {
          typeId: monster.typeId,
          location: { ...monster.location },
        });
        this._showSpawnBurst(pending.point, undergroundPlayers);
        contentLog(`underground monster spawned / type=${pending.typeId} point=${key}`);
      } catch (error) {
        contentError(`underground monster spawn failed / x=${pending.point.x} y=${pending.point.y} z=${pending.point.z}`, error);
      }
    }
  }

  _showSpawnWarning(point, players) {
    for (const player of players) {
      if (this._horizontalDistanceSquared(player.location, point) > (this.config.UNDERGROUND.maxSpawnDistance + 12) ** 2) continue;
      try {
        player.spawnParticle("minecraft:basic_smoke_particle", { ...point, y: point.y + 0.2 });
      } catch {
        // チャンク切替中の粒子失敗は次の予兆tickで再試行する。
      }
    }
  }

  _showSpawnBurst(point, players) {
    for (const player of players) {
      if (this._horizontalDistanceSquared(player.location, point) > (this.config.UNDERGROUND.maxSpawnDistance + 12) ** 2) continue;
      try {
        for (let index = 0; index < 5; index += 1) {
          player.spawnParticle("minecraft:basic_smoke_particle", {
            x: point.x + (index - 2) * 0.18,
            y: point.y + 0.3 + (index % 2) * 0.35,
            z: point.z + (2 - index) * 0.12,
          });
        }
        player.playSound("mob.zombie.say", { volume: 0.35, pitch: 0.72 });
      } catch {
        // 演出に失敗してもMob本体の生成は維持する。
      }
    }
  }

  _handleEmptyUnderground(settings) {
    if (this.noPlayerSinceTick === undefined) this.noPlayerSinceTick = system.currentTick;
    const cleanupTicks = this.runtimeSettings.values.undergroundEmptyCleanupSeconds * this.config.TICKS_PER_SECOND;
    if (system.currentTick - this.noPlayerSinceTick < cleanupTicks) return;
    const monsters = this._getMonsters();
    for (const monster of monsters) {
      const monsterId = monster.id;
      try {
        monster.remove();
        this._forgetMonster(monsterId);
      } catch {
        // アンロード中は次の周期で再確認する。
      }
    }
    if (monsters.length > 0) contentLog(`underground abandoned monsters cleaned / count=${monsters.length}`);
    this.spawnedMonsterIds.clear();
    this.monsterRecords.clear();
    this.lastDamageByMonster.clear();
    this.noPlayerSinceTick = system.currentTick;
  }

  _removeDistantMonsters(monsters, players, despawnDistance) {
    const kept = [];
    for (const monster of monsters) {
      const nearSomeone = players.some((player) => (
        this._horizontalDistanceSquared(player.location, monster.location) <= despawnDistance ** 2
      ));
      if (nearSomeone) {
        kept.push(monster);
        continue;
      }
      try {
        monster.remove();
        this._forgetMonster(monster.id);
      } catch {
        kept.push(monster);
      }
    }
    return kept;
  }

  _isNearEntrance(point, safeRadius) {
    const groundY = this.config.MAP.center.y - 1;
    const steps = groundY - this.config.UNDERGROUND.floorY;
    return this.config.UNDERGROUND.entrances.some((entrance) => {
      const bottom = {
        x: this.config.MAP.center.x + entrance.x + entrance.dx * steps,
        z: this.config.MAP.center.z + entrance.z + entrance.dz * steps,
      };
      return this._horizontalDistanceSquared(bottom, point) < safeRadius ** 2;
    });
  }

  _isSpawnPointBlocked(point) {
    try {
      const blockLocation = {
        x: Math.floor(point.x),
        y: Math.floor(point.y),
        z: Math.floor(point.z),
      };
      const feet = this.dimension.getBlock(blockLocation);
      const head = this.dimension.getBlock({ ...blockLocation, y: blockLocation.y + 1 });
      return !feet?.isAir || !head?.isAir;
    } catch {
      return true;
    }
  }

  _horizontalDistanceSquared(first, second) {
    const dx = first.x - second.x;
    const dz = first.z - second.z;
    return dx * dx + dz * dz;
  }

  _pointKey(point) {
    return `${Math.floor(point.x)},${Math.floor(point.y)},${Math.floor(point.z)}`;
  }

  _handleHurt(event) {
    if (!this.active) return;
    let hurtId;
    try {
      hurtId = event.hurtEntity.id;
    } catch {
      return;
    }
    if (!this.spawnedMonsterIds.has(hurtId)) return;
    const attacker = this._resolvePlayerAttacker(event.damageSource);
    if (!attacker || !this.playerManager.getData(attacker.name)?.alive) return;
    this.lastDamageByMonster.set(hurtId, {
      playerName: attacker.name,
      tick: system.currentTick,
    });
    try {
      this.monsterRecords.set(hurtId, {
        typeId: event.hurtEntity.typeId,
        location: { ...event.hurtEntity.location },
      });
    } catch {
      // 死亡と同tickで無効化された場合は、直前の保存座標を使う。
    }
  }

  _handleDeath(event) {
    if (!this.active) return;
    let deadId;
    try {
      deadId = event.deadEntity.id;
    } catch {
      return;
    }
    if (!this.spawnedMonsterIds.has(deadId)) return;
    const record = this.monsterRecords.get(deadId);
    let killer = this._resolvePlayerAttacker(event.damageSource);
    const recentDamage = this.lastDamageByMonster.get(deadId);
    this._forgetMonster(deadId);
    if (!killer && recentDamage && system.currentTick - recentDamage.tick <= 200) {
      killer = this.playerManager.getOnlinePlayer(recentDamage.playerName);
    }
    if (!killer || !this.playerManager.getData(killer.name)?.alive) {
      contentLog(`underground monster defeated without eligible player / entity=${record?.typeId ?? "unknown"}`);
      return;
    }

    const amount = randomInt(this.config.UNDERGROUND.emeraldMin, this.config.UNDERGROUND.emeraldMax);
    try {
      const dropLocation = record?.location ?? killer.location;
      this.dimension.spawnItem(new ItemStack("minecraft:emerald", amount), dropLocation);
      killer.onScreenDisplay.setActionBar(`§a地下報酬 §f— エメラルド ${amount}個をドロップ`);
      killer.playSound("random.orb", { volume: 0.7, pitch: 1.2 });
      contentLog(`underground emerald reward / player=${killer.name} amount=${amount}`);
    } catch (error) {
      contentError(`underground emerald reward failed / player=${killer.name}`, error);
    }
  }

  _resolvePlayerAttacker(damageSource) {
    if (damageSource.damagingEntity?.typeId === "minecraft:player") return damageSource.damagingEntity;
    try {
      const owner = damageSource.damagingProjectile?.getComponent("minecraft:projectile")?.owner;
      if (owner?.typeId === "minecraft:player") return owner;
    } catch {
      // 発射体が消滅済みなら直接攻撃者だけを使用する。
    }
    return undefined;
  }

  _getMonsters() {
    try {
      const monsters = this.dimension.getEntities({
        tags: [this.config.UNDERGROUND.entityTag],
        location: { ...this.config.MAP.center, y: this.config.UNDERGROUND.floorY + 2 },
        maxDistance: this.config.MAP.halfSize * 2,
      });
      for (const monster of monsters) {
        this.spawnedMonsterIds.add(monster.id);
        this.monsterRecords.set(monster.id, {
          typeId: monster.typeId,
          location: { ...monster.location },
        });
      }
      return monsters;
    } catch {
      return [];
    }
  }

  _forgetMonster(monsterId) {
    this.lastDamageByMonster.delete(monsterId);
    this.spawnedMonsterIds.delete(monsterId);
    this.monsterRecords.delete(monsterId);
  }
}
