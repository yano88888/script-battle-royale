import { EntityDamageCause, EquipmentSlot, MolangVariableMap, system, world } from "@minecraft/server";
import { getSpecialWeaponId } from "./SpecialWeaponManager.js";
import { contentError, contentLog } from "../utils.js";

const COMPONENT_ID = "br:projectile_weapon";
const PROJECTILE_TAG = "br_special_projectile";
const MAX_PROJECTILE_AGE_TICKS = 200;

export const PROJECTILE_WEAPON_IDS = Object.freeze([
  "STORM_REPEATER",
  "EMBER_CANNON",
  "FROST_WAND",
]);

const PROJECTILE_RULES = Object.freeze({
  STORM_REPEATER: Object.freeze({
    label: "§b蒼雷連弩",
    projectileType: "minecraft:snowball",
    speed: 5.2,
    uncertainty: 0,
    cooldownTicks: 6,
    cooldownCategory: "br_storm_repeater",
    directDamage: 14,
    splashDamage: 10,
    radius: 9,
    maxSplashTargets: 24,
    aimDistance: 58,
    aimConeDot: 0.86,
    hitRadius: 2.25,
    color: "cyan",
    trailParticle: "minecraft:basic_smoke_particle",
    fireSound: "item.crossbow.shoot",
    hitSound: "random.orb",
  }),
  EMBER_CANNON: Object.freeze({
    label: "§6炎星砲",
    projectileType: "minecraft:snowball",
    speed: 3.3,
    uncertainty: 0,
    cooldownTicks: 40,
    cooldownCategory: "br_ember_cannon",
    directDamage: 32,
    splashDamage: 24,
    radius: 12,
    maxSplashTargets: 32,
    fireSeconds: 10,
    aimDistance: 52,
    aimConeDot: 0.78,
    hitRadius: 3,
    color: "orange",
    trailParticle: "minecraft:basic_flame_particle",
    fireSound: "random.explode",
    hitSound: "random.explode",
  }),
  FROST_WAND: Object.freeze({
    label: "§3霜晶杖",
    projectileType: "minecraft:snowball",
    speed: 4.3,
    uncertainty: 0,
    cooldownTicks: 16,
    cooldownCategory: "br_frost_wand",
    directDamage: 20,
    splashDamage: 14,
    radius: 10,
    maxSplashTargets: 24,
    slownessTicks: 240,
    aimDistance: 54,
    aimConeDot: 0.84,
    hitRadius: 2.5,
    color: "ice",
    trailParticle: "minecraft:snowflake_particle",
    fireSound: "random.glass",
    hitSound: "random.glass",
  }),
});

let activeManager;

// カスタムアイテムのイベント登録はstartupの早期実行中に行う必要がある。
// 実際の発射は次tickへ送って、通常実行コンテキストで安全にEntityを生成する。
system.beforeEvents.startup.subscribe(({ itemComponentRegistry }) => {
  itemComponentRegistry.registerCustomComponent(COMPONENT_ID, {
    onUse(event) {
      const player = event.source;
      const itemTypeId = event.itemStack?.typeId;
      system.run(() => activeManager?._onUse(player, itemTypeId));
    },
  });
});

function colorVariables(red, green, blue) {
  const variables = new MolangVariableMap();
  variables.setColorRGB("variable.color", { red, green, blue });
  return variables;
}

export class ProjectileWeaponManager {
  constructor(config, playerManager) {
    this.config = config;
    this.playerManager = playerManager;
    this.cooldowns = new Map();
    this.activeProjectiles = new Map();
    this.testModeEnabled = config.TEST_MODE;
    this.colors = undefined;
    activeManager = this;
  }

  subscribe() {
    world.afterEvents.projectileHitEntity.subscribe((event) => this._onProjectileHitEntity(event));
    world.afterEvents.projectileHitBlock.subscribe((event) => this._onProjectileHitBlock(event));
  }

  setTestModeEnabled(enabled) {
    this.testModeEnabled = Boolean(enabled);
  }

  reset() {
    this.cooldowns.clear();
    for (const record of this.activeProjectiles.values()) {
      try {
        if (record.entity?.isValid) record.entity.remove();
      } catch {
        // 既に着弾・アンロード済みなら削除不要。
      }
    }
    this.activeProjectiles.clear();
  }

  tick() {
    for (const [projectileId, record] of this.activeProjectiles) {
      const projectile = record.entity;
      if (!record.owner?.isValid || system.currentTick - record.firedAtTick > MAX_PROJECTILE_AGE_TICKS) {
        this.activeProjectiles.delete(projectileId);
        try {
          if (projectile?.isValid) projectile.remove();
        } catch {
          // Projectileは着弾と同tickに無効になる場合がある。
        }
        continue;
      }
      if (!projectile?.isValid) {
        // Bedrockでは着弾と同tickにProjectileが無効化され、hitイベントが届かない場合がある。
        // 最後に確認できた座標で必ず範囲攻撃を成立させ、一点攻撃への退行を防ぐ。
        this.activeProjectiles.delete(projectileId);
        if (record.lastLocation) this._resolveImpact(record, record.lastLocation, undefined);
        continue;
      }
      const proximityTarget = this._findProximityTarget(record);
      if (proximityTarget) {
        const impactLocation = { ...projectile.location };
        this.activeProjectiles.delete(projectileId);
        try {
          if (projectile.isValid) projectile.remove();
        } catch {
          // 近接信管作動と同tickに無効化されても着弾処理は続行する。
        }
        this._resolveImpact(record, impactLocation, proximityTarget);
        continue;
      }
      this._spawnTrail(projectile, record);
    }

    if (system.currentTick % 100 === 0) {
      const onlineNames = new Set(world.getAllPlayers().map((player) => player.name));
      for (const key of this.cooldowns.keys()) {
        const separator = key.indexOf(":");
        const playerName = separator >= 0 ? key.slice(0, separator) : key;
        if (!onlineNames.has(playerName) || (this.cooldowns.get(key) ?? 0) <= system.currentTick) {
          this.cooldowns.delete(key);
        }
      }
    }
  }

  _onUse(player, itemTypeId) {
    if (!player?.isValid || player.typeId !== "minecraft:player") return;
    const equippable = player.getComponent("minecraft:equippable");
    const heldItem = equippable?.getEquipment(EquipmentSlot.Mainhand);
    if (!heldItem || heldItem.typeId !== itemTypeId) return;
    const specialId = getSpecialWeaponId(heldItem);
    const rule = PROJECTILE_RULES[specialId];
    if (!rule) return;

    const data = this.playerManager.getData(player.name);
    const canUseTestWeapon = this.testModeEnabled && player.hasTag(this.config.ADMIN_TAG);
    if (!data?.alive && !canUseTestWeapon) {
      player.onScreenDisplay.setActionBar("§e飛び道具は試合中に発射できます §7(テストモード管理者は開始前も使用可)");
      contentLog(`projectile weapon blocked / player=${player.name} weapon=${specialId} / not alive participant`);
      return;
    }

    const cooldownKey = `${player.name}:${specialId}`;
    const cooldownEnd = this.cooldowns.get(cooldownKey) ?? 0;
    if (cooldownEnd > system.currentTick) {
      const remaining = Math.ceil((cooldownEnd - system.currentTick) / 20 * 10) / 10;
      player.onScreenDisplay.setActionBar(`${rule.label} §7再発射まで ${remaining.toFixed(1)}秒`);
      return;
    }

    try {
      const view = player.getViewDirection();
      const head = player.getHeadLocation();
      const muzzle = {
        x: head.x + view.x * 1.25,
        y: head.y - 0.12 + view.y * 1.25,
        z: head.z + view.z * 1.25,
      };
      const aim = this._getAssistedAim(player, view, rule);
      const projectile = player.dimension.spawnEntity(rule.projectileType, muzzle);
      projectile.addTag(PROJECTILE_TAG);
      projectile.addTag(`br_${specialId.toLowerCase()}`);
      const projectileComponent = projectile.getComponent("minecraft:projectile");
      if (!projectileComponent) {
        projectile.remove();
        throw new Error(`${rule.projectileType} にminecraft:projectileがありません。`);
      }
      projectileComponent.owner = player;
      projectileComponent.shoot({
        x: aim.direction.x * rule.speed,
        y: aim.direction.y * rule.speed,
        z: aim.direction.z * rule.speed,
      }, { uncertainty: rule.uncertainty });

      this.activeProjectiles.set(projectile.id, {
        entity: projectile,
        owner: player,
        ownerName: player.name,
        specialId,
        rule,
        firedAtTick: system.currentTick,
        lastLocation: { ...muzzle },
      });
      this.cooldowns.set(cooldownKey, system.currentTick + rule.cooldownTicks);
      player.startItemCooldown(rule.cooldownCategory, rule.cooldownTicks);
      this._damageHeldItem(equippable, heldItem);
      this._muzzleFlash(player, muzzle, rule);
      player.onScreenDisplay.setActionBar(`${rule.label} §f— 発射${aim.target ? " §a[照準補正]" : ""}`);
      contentLog(`projectile weapon fired / player=${player.name} weapon=${specialId} projectile=${projectile.id} aimAssist=${Boolean(aim.target)} target=${aim.target?.typeId ?? "none"}`);
    } catch (error) {
      contentError(`projectile weapon fire failed / player=${player.name} weapon=${specialId}`, error);
      player.onScreenDisplay.setActionBar("§c発射に失敗しました。コンテンツログを確認してください。");
    }
  }

  _onProjectileHitEntity(event) {
    const record = this.activeProjectiles.get(event.projectile.id);
    if (!record) return;
    this.activeProjectiles.delete(event.projectile.id);
    const target = event.getEntityHit().entity;
    this._resolveImpact(record, event.location, target);
  }

  _onProjectileHitBlock(event) {
    const record = this.activeProjectiles.get(event.projectile.id);
    if (!record) return;
    this.activeProjectiles.delete(event.projectile.id);
    this._resolveImpact(record, event.location, undefined);
  }

  _resolveImpact(record, location, directTarget) {
    const { owner, ownerName, specialId, rule } = record;
    if (!owner?.isValid) {
      contentLog(`projectile impact discarded / owner left / player=${ownerName} weapon=${specialId}`);
      return;
    }
    try {
      this._impactBurst(owner.dimension, location, rule);
      let damaged = 0;
      let mobDamaged = 0;
      let playerDamaged = 0;
      if (directTarget?.isValid && this._canAffect(owner, directTarget)) {
        try {
          if (this._applyWeaponEffect(directTarget, rule.directDamage, owner, specialId, true, rule)) {
            this._applyAreaImpulse(directTarget, location, specialId);
            damaged += 1;
            if (directTarget.typeId === "minecraft:player") playerDamaged += 1;
            else mobDamaged += 1;
          }
        } catch (error) {
          contentError(`projectile direct damage failed / player=${ownerName} weapon=${specialId} target=${directTarget.typeId}`, error);
        }
      }

      const areaTargets = owner.dimension.getEntities({ location, maxDistance: rule.radius })
        .filter((entity) => (
          entity.id !== owner.id
          && entity.id !== directTarget?.id
          && entity.hasComponent("minecraft:health")
          && this._canAffect(owner, entity)
        ))
        .sort((left, right) => this._distanceSquared(left.location, location) - this._distanceSquared(right.location, location));

      let splashTargets = 0;
      for (const entity of areaTargets) {
        try {
          const applied = this._applyWeaponEffect(entity, rule.splashDamage, owner, specialId, false, rule);
          if (!applied) continue;
          this._applyAreaImpulse(entity, location, specialId);
          splashTargets += 1;
          damaged += 1;
          if (entity.typeId === "minecraft:player") playerDamaged += 1;
          else mobDamaged += 1;
          if (splashTargets >= rule.maxSplashTargets) break;
        } catch (error) {
          contentError(`projectile area target failed / player=${ownerName} weapon=${specialId}`, error);
          // 1体が無効でも、残りの範囲対象は処理する。
        }
      }

      const arenaTag = this.config.MOB_TEST_ARENA?.entityTag;
      const remainingTrainingMobs = this.testModeEnabled && arenaTag
        ? owner.dimension.getEntities({ tags: [arenaTag] }).filter((entity) => {
          if (!entity.isValid) return false;
          try {
            const health = entity.getComponent("minecraft:health");
            return Boolean(health && health.currentValue > 0);
          } catch {
            return false;
          }
        }).length
        : undefined;
      const arenaStatus = remainingTrainingMobs === undefined ? "" : ` §d闘技場残り${remainingTrainingMobs}`;
      owner.onScreenDisplay.setActionBar(
        `${rule.label} §f— §c範囲実ダメージ${rule.splashDamage} §7合計${damaged} §aMob${mobDamaged} §b対人${playerDamaged}${arenaStatus}`,
      );
      owner.playSound(rule.hitSound, {
        volume: specialId === "EMBER_CANNON" ? 0.75 : 0.55,
        pitch: specialId === "FROST_WAND" ? 1.35 : specialId === "STORM_REPEATER" ? 1.65 : 0.8,
      });
      contentLog(`projectile weapon area impact / player=${ownerName} weapon=${specialId} direct=${Boolean(directTarget)} directDamage=${rule.directDamage} splashDamage=${rule.splashDamage} radius=${rule.radius} affected=${damaged} affectedMobs=${mobDamaged} affectedPlayers=${playerDamaged} remainingTrainingMobs=${remainingTrainingMobs ?? "n/a"} x=${location.x.toFixed(1)} y=${location.y.toFixed(1)} z=${location.z.toFixed(1)}`);
    } catch (error) {
      contentError(`projectile weapon impact failed / player=${ownerName} weapon=${specialId}`, error);
    }
  }

  _applyWeaponEffect(target, damage, owner, specialId, direct, rule) {
    // Bedrock 1.21.130ではScript APIからprojectile causeを指定すると
    // UnsupportedFunctionalityErrorになるため、プレイヤーの攻撃として帰属させる。
    const applied = target.applyDamage(damage, {
      cause: EntityDamageCause.entityAttack,
      damagingEntity: owner,
    });
    if (!applied) return false;
    try {
      if (specialId === "EMBER_CANNON") {
        target.setOnFire(direct ? rule.fireSeconds + 2 : rule.fireSeconds, true);
      }
      if (specialId === "FROST_WAND") {
        target.addEffect("slowness", direct ? rule.slownessTicks : Math.floor(rule.slownessTicks * 0.65), {
          amplifier: direct ? 2 : 1,
          showParticles: true,
        });
        if (direct) target.addEffect("weakness", 100, { amplifier: 1, showParticles: true });
      }
    } catch {
      // 致死ダメージ直後にEntityが無効化されても、成立済みのダメージは命中として数える。
    }
    return true;
  }

  _applyAreaImpulse(target, origin, specialId) {
    if (specialId !== "EMBER_CANNON") return;
    try {
      const dx = target.location.x - origin.x;
      const dz = target.location.z - origin.z;
      const length = Math.max(0.25, Math.sqrt(dx * dx + dz * dz));
      target.applyImpulse({ x: dx / length * 0.7, y: 0.28, z: dz / length * 0.7 });
    } catch {
      // 固定Entityなど、衝撃を受けない対象にもダメージ処理は残す。
    }
  }

  _distanceSquared(left, right) {
    const dx = left.x - right.x;
    const dy = left.y - right.y;
    const dz = left.z - right.z;
    return dx * dx + dy * dy + dz * dz;
  }

  _getAssistedAim(player, view, rule) {
    let best;
    let bestScore = -Infinity;
    const head = player.getHeadLocation();
    for (const entity of player.dimension.getEntities({ location: player.location, maxDistance: rule.aimDistance })) {
      if (entity.id === player.id || !entity.hasComponent("minecraft:health") || !this._canAffect(player, entity)) continue;
      const target = entity.location;
      const dx = target.x - head.x;
      const dy = target.y + 0.85 - head.y;
      const dz = target.z - head.z;
      const distance = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (distance < 0.001) continue;
      const direction = { x: dx / distance, y: dy / distance, z: dz / distance };
      const dot = view.x * direction.x + view.y * direction.y + view.z * direction.z;
      if (dot < rule.aimConeDot) continue;
      const score = dot - distance * 0.0015;
      if (score <= bestScore) continue;
      bestScore = score;
      best = { entity, direction };
    }
    return best ? { direction: best.direction, target: best.entity } : { direction: view, target: undefined };
  }

  _findProximityTarget(record) {
    const projectile = record.entity;
    if (!projectile?.isValid) return undefined;
    const location = projectile.location;
    let nearest;
    let nearestDistanceSquared = Infinity;
    for (const entity of projectile.dimension.getEntities({ location, maxDistance: record.rule.hitRadius })) {
      if (entity.id === projectile.id || entity.id === record.owner.id || !entity.hasComponent("minecraft:health")) continue;
      if (!this._canAffect(record.owner, entity)) continue;
      const dx = entity.location.x - location.x;
      const dy = entity.location.y + 0.75 - location.y;
      const dz = entity.location.z - location.z;
      const distanceSquared = dx * dx + dy * dy + dz * dz;
      if (distanceSquared >= nearestDistanceSquared) continue;
      nearest = entity;
      nearestDistanceSquared = distanceSquared;
    }
    return nearest;
  }

  _canAffect(owner, target) {
    if (target.hasTag(this.config.SHOP.entityTag)) return false;
    if (target.typeId !== "minecraft:player") return true;
    if (this.playerManager.isPvpGraceActive()) return false;
    if (!this.playerManager.getData(target.name)?.alive) return false;
    return target.id !== owner.id;
  }

  _damageHeldItem(equippable, heldItem) {
    try {
      const durability = heldItem.getComponent("minecraft:durability");
      if (!durability) return;
      if (durability.damage + 1 >= durability.maxDurability) {
        equippable.setEquipment(EquipmentSlot.Mainhand, undefined);
        return;
      }
      durability.damage += 1;
      equippable.setEquipment(EquipmentSlot.Mainhand, heldItem);
    } catch (error) {
      contentError("projectile weapon durability update failed", error);
    }
  }

  _muzzleFlash(player, location, rule) {
    try {
      this._ensureColors();
      player.dimension.spawnParticle("minecraft:colored_flame_particle", location, this.colors[rule.color]);
      player.dimension.spawnParticle(rule.trailParticle, location);
      player.playSound(rule.fireSound, {
        volume: rule === PROJECTILE_RULES.EMBER_CANNON ? 0.55 : 0.7,
        pitch: rule === PROJECTILE_RULES.FROST_WAND ? 1.45 : rule === PROJECTILE_RULES.STORM_REPEATER ? 1.35 : 0.85,
      });
    } catch {
      // 見た目や音の失敗で発射自体は止めない。
    }
  }

  _spawnTrail(projectile, record) {
    try {
      this._ensureColors();
      const location = projectile.location;
      const previous = record.lastLocation ?? location;
      const dx = location.x - previous.x;
      const dy = location.y - previous.y;
      const dz = location.z - previous.z;
      const distance = Math.sqrt(dx * dx + dy * dy + dz * dz);
      const steps = Math.max(1, Math.min(5, Math.ceil(distance / 1.1)));
      for (let step = 1; step <= steps; step += 1) {
        const ratio = step / steps;
        const point = {
          x: previous.x + dx * ratio,
          y: previous.y + dy * ratio,
          z: previous.z + dz * ratio,
        };
        projectile.dimension.spawnParticle(record.rule.trailParticle, point);
        if ((system.currentTick + step) % 2 === 0) {
          projectile.dimension.spawnParticle("minecraft:colored_flame_particle", point, this.colors[record.rule.color]);
        }
      }
      record.lastLocation = { ...location };
    } catch {
      // チャンク境界や着弾直前の一時的な無効化は無視する。
    }
  }

  _impactBurst(dimension, location, rule) {
    this._ensureColors();
    // ダメージ判定と同じ半径まで多重リングを描き、範囲攻撃であることを視覚化する。
    for (const ratio of [0.2, 0.5, 0.78, 1]) {
      const ringRadius = rule.radius * ratio;
      const samples = ratio === 1 ? 28 : 18;
      for (let index = 0; index < samples; index += 1) {
        const angle = index / samples * Math.PI * 2;
        const point = {
          x: location.x + Math.cos(angle) * ringRadius,
          y: location.y + 0.15 + (index % 3) * 0.18,
          z: location.z + Math.sin(angle) * ringRadius,
        };
        dimension.spawnParticle("minecraft:colored_flame_particle", point, this.colors[rule.color]);
        if (index % 5 === 0) dimension.spawnParticle(rule.trailParticle, point);
      }
    }
    for (let ray = 0; ray < 12; ray += 1) {
      const angle = ray / 12 * Math.PI * 2;
      const distance = rule.radius * (0.3 + (ray % 3) * 0.25);
      dimension.spawnParticle(rule.trailParticle, {
        x: location.x + Math.cos(angle) * distance,
        y: location.y + 0.5 + (ray % 4) * 0.55,
        z: location.z + Math.sin(angle) * distance,
      });
    }
  }

  _ensureColors() {
    if (this.colors) return;
    this.colors = Object.freeze({
      cyan: colorVariables(0.02, 0.75, 1),
      orange: colorVariables(1, 0.2, 0.01),
      ice: colorVariables(0.65, 0.95, 1),
    });
  }
}
