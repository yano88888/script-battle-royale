import { EntityDamageCause, EquipmentSlot, ItemStack, MolangVariableMap, system, world } from "@minecraft/server";
import { contentError, contentLog } from "../utils.js";

const MARKER_PREFIX = "§0§0BR_SPECIAL:";

const CHARGE_RULES = Object.freeze({
  VOID_KATANA: Object.freeze({ requiredTicks: 20, readyWindowTicks: 120, label: "§5虚空刀", color: "purple" }),
  SOLAR_GREATSWORD: Object.freeze({ requiredTicks: 28, readyWindowTicks: 120, label: "§6日輪大剣", color: "gold" }),
  STORM_CHAIN_SPEAR: Object.freeze({ requiredTicks: 22, readyWindowTicks: 120, label: "§b雷鎖槍", color: "cyan" }),
});

export const SPECIAL_WEAPONS = Object.freeze({
  EMBER_BLADE: Object.freeze({
    typeId: "minecraft:netherite_sword",
    nameTag: "§c§l紅蓮剣§r",
    lore: ["§7ほぼ毎攻撃: 追加12ダメージ + 10秒炎上", "§8固有効果の間隔: 0.6秒", "§d戦況を変える最高級特殊武器"],
    cooldownTicks: 12,
  }),
  GALE_BREAKER: Object.freeze({
    typeId: "minecraft:diamond_axe",
    nameTag: "§b§l疾風の戦斧§r",
    lore: ["§7ほぼ毎攻撃: 追加14ダメージ + 超吹き飛ばし", "§8固有効果の間隔: 0.6秒", "§d戦況を変える最高級特殊武器"],
    cooldownTicks: 12,
  }),
  FROST_FANG: Object.freeze({
    typeId: "minecraft:diamond_sword",
    nameTag: "§3§l氷牙§r",
    lore: ["§7ほぼ毎攻撃: 追加10ダメージ + 極寒の移動低下", "§8固有効果の間隔: 0.5秒", "§9希少な特殊武器"],
    cooldownTicks: 10,
  }),
  VENOM_EDGE: Object.freeze({
    typeId: "minecraft:iron_sword",
    nameTag: "§2§l毒蝕の短剣§r",
    lore: ["§7ほぼ毎攻撃: 追加8ダメージ + 8秒猛毒III", "§8固有効果の間隔: 0.6秒", "§a上質な特殊武器"],
    cooldownTicks: 12,
  }),
  VAMPIRE_BLADE: Object.freeze({
    typeId: "minecraft:golden_sword",
    nameTag: "§4§l吸血剣§r",
    lore: ["§7ほぼ毎攻撃: 追加12ダメージ + 自分を12回復", "§8固有効果の間隔: 0.8秒", "§9希少な特殊武器"],
    cooldownTicks: 16,
  }),
  THUNDER_SPEAR: Object.freeze({
    typeId: "minecraft:trident",
    nameTag: "§e§l雷鳴槍§r",
    lore: ["§7ほぼ毎攻撃: 追加14ダメージ + 周囲6体へ強連鎖", "§8固有効果の間隔: 0.6秒", "§d戦況を変える最高級特殊武器"],
    cooldownTicks: 12,
  }),
  GRAVITY_MACE: Object.freeze({
    typeId: "minecraft:mace",
    nameTag: "§5§l重力槌§r",
    lore: ["§7ほぼ毎攻撃: 追加18ダメージ + 高空へ打ち上げ", "§8固有効果の間隔: 0.8秒", "§d戦況を変える最高級特殊武器"],
    cooldownTicks: 16,
  }),
  VOID_KATANA: Object.freeze({
    typeId: "br:void_katana",
    nameTag: "§5§l虚空刀§r",
    lore: ["§7ほぼ毎攻撃: 次元斬り14ダメージ + 暗闇・弱体化", "§5しゃがみ1秒: 追加26ダメージへ強化", "§8使用者は一時的に加速", "§8固有効果の間隔: 0.5秒", "§d3Dモデル・発光・抜刀構え"],
    cooldownTicks: 10,
  }),
  SOLAR_GREATSWORD: Object.freeze({
    typeId: "br:solar_greatblade",
    nameTag: "§6§l日輪大剣§r",
    lore: ["§7ほぼ毎攻撃: 追加18ダメージ + 10秒炎上", "§6しゃがみ1.4秒: 追加32ダメージへ強化", "§7周囲の敵へ強力な炎を拡散", "§8固有効果の間隔: 0.7秒", "§d3Dモデル・発光・両手構え"],
    cooldownTicks: 14,
  }),
  STORM_CHAIN_SPEAR: Object.freeze({
    typeId: "br:storm_chain_spear",
    nameTag: "§b§l雷鎖槍§r",
    lore: ["§7ほぼ毎攻撃: 追加13ダメージ + 敵を引き寄せ", "§bしゃがみ1.1秒: 追加24ダメージへ強化", "§7近くの敵7体へ強連鎖", "§8固有効果の間隔: 0.55秒", "§d3Dモデル・発光・槍構え"],
    cooldownTicks: 11,
  }),
  STORM_REPEATER: Object.freeze({
    typeId: "br:storm_repeater",
    nameTag: "§b§l蒼雷連弩§r",
    lore: ["§7使用: 超高速の雷弾を連射", "§c直撃14 + 半径9内の最大24体へ10実ダメージ", "§8再発射: 0.3秒 / 弾薬不要", "§d広域照準補正・近接信管・範囲リング"],
    cooldownTicks: 6,
  }),
  EMBER_CANNON: Object.freeze({
    typeId: "br:ember_cannon",
    nameTag: "§6§l炎星砲§r",
    lore: ["§7使用: 戦場を覆う火球を発射", "§c直撃32 + 半径12内の最大32体へ24実ダメージ", "§8炎上・爆風 / 地形破壊なし / 2秒", "§d広域照準補正・近接信管・範囲リング"],
    cooldownTicks: 40,
  }),
  FROST_WAND: Object.freeze({
    typeId: "br:frost_wand",
    nameTag: "§3§l霜晶杖§r",
    lore: ["§7使用: 広域凍結弾を発射", "§c直撃20 + 半径10内の最大24体へ14実ダメージ", "§8極寒鈍足 / 再発射0.8秒 / 弾薬不要", "§d広域照準補正・近接信管・範囲リング"],
    cooldownTicks: 16,
  }),
});

function colorVariables(red, green, blue) {
  const variables = new MolangVariableMap();
  variables.setColorRGB("variable.color", { red, green, blue });
  return variables;
}

export function createSpecialWeapon(specialId) {
  const definition = SPECIAL_WEAPONS[specialId];
  if (!definition) throw new Error(`Unknown special weapon: ${specialId}`);
  const stack = new ItemStack(definition.typeId, 1);
  stack.nameTag = definition.nameTag;
  stack.setLore([...definition.lore, `${MARKER_PREFIX}${specialId}`]);
  return stack;
}

export function getSpecialWeaponId(stack) {
  if (!stack) return undefined;
  const customTypeMatch = Object.entries(SPECIAL_WEAPONS).find(([, definition]) => (
    definition.typeId.startsWith("br:") && definition.typeId === stack.typeId
  ));
  if (customTypeMatch) return customTypeMatch[0];

  const marker = stack.getLore().find((line) => line.startsWith(MARKER_PREFIX));
  const specialId = marker?.slice(MARKER_PREFIX.length);
  if (specialId && SPECIAL_WEAPONS[specialId]) return specialId;

  // コンテナ移動などで不可視Loreが欠落したワールドでも、専用名と
  // ベースアイテムが一致すれば特殊武器として復旧認識する。
  return Object.entries(SPECIAL_WEAPONS).find(([, definition]) => (
    definition.typeId === stack.typeId && definition.nameTag === stack.nameTag
  ))?.[0];
}

export class SpecialWeaponManager {
  constructor(config, playerManager) {
    this.config = config;
    this.playerManager = playerManager;
    this.cooldowns = new Map();
    this.chargeStates = new Map();
    this.testModeEnabled = config.TEST_MODE;
    // 色変数は最初の能力発動時に生成し、main.js読込中のNative API呼び出しを避ける。
    this.red = undefined;
    this.cyan = undefined;
    this.gold = undefined;
    this.green = undefined;
    this.purple = undefined;
  }

  subscribe() {
    world.afterEvents.entityHitEntity.subscribe((event) => this._onHit(event));
  }

  reset() {
    this.cooldowns.clear();
    this.chargeStates.clear();
  }

  setTestModeEnabled(enabled) {
    this.testModeEnabled = Boolean(enabled);
  }

  tick() {
    const onlineNames = new Set();
    for (const player of world.getAllPlayers()) {
      onlineNames.add(player.name);
      const equippable = player.getComponent("minecraft:equippable");
      const heldItem = equippable?.getEquipment(EquipmentSlot.Mainhand);
      const specialId = getSpecialWeaponId(heldItem);
      const rule = CHARGE_RULES[specialId];
      const data = this.playerManager.getData(player.name);
      const canCharge = Boolean(data?.alive) || (this.testModeEnabled && player.hasTag(this.config.ADMIN_TAG));
      if (!rule || !canCharge) {
        this.chargeStates.delete(player.name);
        continue;
      }

      let state = this.chargeStates.get(player.name);
      if (state?.specialId !== specialId) {
        state = undefined;
        this.chargeStates.delete(player.name);
      }

      if (player.isSneaking) {
        if (!state) {
          state = { specialId, startedAtTick: system.currentTick, ready: false, releasedAtTick: undefined };
          this.chargeStates.set(player.name, state);
          contentLog(`weapon charge started / player=${player.name} weapon=${specialId}`);
        }
        state.releasedAtTick = undefined;
        const elapsed = system.currentTick - state.startedAtTick;
        if (!state.ready && elapsed >= rule.requiredTicks) {
          state.ready = true;
          contentLog(`weapon charge ready / player=${player.name} weapon=${specialId} ticks=${elapsed}`);
          try {
            player.playSound("random.orb", { volume: 0.75, pitch: specialId === "SOLAR_GREATSWORD" ? 0.7 : 1.25 });
          } catch {
            // サウンド再生不能でもチャージ状態は維持する。
          }
        }
        if (system.currentTick % 5 === 0) {
          const filled = state.ready ? 10 : Math.min(9, Math.floor((elapsed / rule.requiredTicks) * 10));
          // Bedrockの環境依存フォントで四角記号が豆腐表示になるため、ASCIIだけで表示する。
          const gauge = `[${"|".repeat(filled)}${".".repeat(10 - filled)}]`;
          const percent = state.ready ? 100 : Math.min(99, Math.floor((elapsed / rule.requiredTicks) * 100));
          player.onScreenDisplay.setActionBar(state.ready
            ? `${rule.label} §fチャージ完了 §e次の一撃を強化`
            : `${rule.label} §fチャージ中 ${gauge} ${percent}%`);
        }
        if (system.currentTick % 10 === 0) this._showChargeAura(player, rule.color, state.ready);
        continue;
      }

      if (!state?.ready) {
        if (state) contentLog(`weapon charge canceled / player=${player.name} weapon=${specialId}`);
        this.chargeStates.delete(player.name);
        continue;
      }
      state.releasedAtTick ??= system.currentTick;
      if (system.currentTick - state.releasedAtTick > rule.readyWindowTicks) {
        this.chargeStates.delete(player.name);
        contentLog(`weapon charge expired / player=${player.name} weapon=${specialId}`);
      } else if (system.currentTick % 20 === 0) {
        player.onScreenDisplay.setActionBar(`${rule.label} §fチャージ保持中 §7(次の一撃で発動)`);
      }
    }

    for (const playerName of this.chargeStates.keys()) {
      if (!onlineNames.has(playerName)) this.chargeStates.delete(playerName);
    }
  }

  _onHit(event) {
    const attacker = event.damagingEntity;
    if (attacker.typeId !== "minecraft:player") return;

    const equippable = attacker.getComponent("minecraft:equippable");
    const heldItem = equippable?.getEquipment(EquipmentSlot.Mainhand);
    const specialId = getSpecialWeaponId(heldItem);
    if (!specialId) return;

    const data = this.playerManager.getData(attacker.name);
    const canUseTestWeapon = this.testModeEnabled && attacker.hasTag(this.config.ADMIN_TAG);
    if (!data?.alive && !canUseTestWeapon) {
      attacker.onScreenDisplay.setActionBar("§e特殊武器は試合中に発動します §7(テストモード管理者は開始前も使用可)");
      contentLog(`special weapon blocked / player=${attacker.name} weapon=${specialId} / not alive participant`);
      return;
    }
    if (event.hitEntity.typeId === "minecraft:player" && this.playerManager.isPvpGraceActive()) return;

    const definition = SPECIAL_WEAPONS[specialId];
    const cooldownKey = `${attacker.name}:${specialId}`;
    const charged = this._consumeCharge(attacker.name, specialId);
    if (!charged && (this.cooldowns.get(cooldownKey) ?? 0) > system.currentTick) return;
    this.cooldowns.set(cooldownKey, system.currentTick + definition.cooldownTicks);

    contentLog(`special weapon triggered / player=${attacker.name} weapon=${specialId} target=${event.hitEntity.typeId} mode=${data?.alive ? "match" : "test"} charged=${charged}`);
    system.run(() => this._activate(specialId, attacker, event.hitEntity, charged));
  }

  _activate(specialId, attacker, target, charged = false) {
    if (!target?.isValid) return;
    try {
      this._ensureColors();
      if (specialId === "EMBER_BLADE") {
        this._dealAbilityDamage(target, 12, attacker);
        target.setOnFire(10, true);
        this._burst(target.location, this.red, "minecraft:basic_flame_particle");
        attacker.onScreenDisplay.setActionBar("§c紅蓮剣 §f— 炎上発動");
        attacker.playSound("fire.ignite", { volume: 0.7, pitch: 1.15 });
        return;
      }

      if (specialId === "GALE_BREAKER") {
        this._dealAbilityDamage(target, 14, attacker);
        const dx = target.location.x - attacker.location.x;
        const dz = target.location.z - attacker.location.z;
        const length = Math.max(0.001, Math.sqrt(dx * dx + dz * dz));
        target.applyImpulse({ x: (dx / length) * 2.2, y: 0.75, z: (dz / length) * 2.2 });
        this._burst(target.location, this.gold, "minecraft:basic_smoke_particle");
        attacker.onScreenDisplay.setActionBar("§b疾風の戦斧 §f— 衝撃波発動");
        attacker.playSound("random.explode", { volume: 0.35, pitch: 1.65 });
        return;
      }

      if (specialId === "FROST_FANG") {
        this._dealAbilityDamage(target, 10, attacker);
        target.addEffect("slowness", 160, { amplifier: 3, showParticles: true });
        this._burst(target.location, this.cyan, "minecraft:basic_smoke_particle");
        attacker.onScreenDisplay.setActionBar("§3氷牙 §f— 凍結発動");
        attacker.playSound("random.glass", { volume: 0.55, pitch: 0.8 });
        return;
      }

      if (specialId === "VENOM_EDGE") {
        this._dealAbilityDamage(target, 8, attacker);
        target.addEffect("poison", 160, { amplifier: 2, showParticles: true });
        this._burst(target.location, this.green, "minecraft:basic_smoke_particle");
        attacker.onScreenDisplay.setActionBar("§2毒蝕の短剣 §f— 猛毒発動");
        return;
      }

      if (specialId === "VAMPIRE_BLADE") {
        this._dealAbilityDamage(target, 12, attacker);
        const health = attacker.getComponent("minecraft:health");
        if (health) health.setCurrentValue(Math.min(health.effectiveMax, health.currentValue + 12));
        this._burst(target.location, this.red, "minecraft:basic_smoke_particle");
        attacker.onScreenDisplay.setActionBar("§4吸血剣 §f— 体力を12回復");
        return;
      }

      if (specialId === "THUNDER_SPEAR") {
        this._dealAbilityDamage(target, 14, attacker);
        let chained = 0;
        for (const entity of target.dimension.getEntities({ location: target.location, maxDistance: 7 })) {
          if (entity.id === target.id || entity.id === attacker.id || !entity.hasComponent("minecraft:health")) continue;
          if (entity.typeId === "minecraft:player" && this.playerManager.isPvpGraceActive()) continue;
          try {
            this._dealAbilityDamage(entity, 8, attacker);
            chained += 1;
            if (chained >= 6) break;
          } catch {
            // ダメージを受けないEntityは次の候補へ。
          }
        }
        this._burst(target.location, this.gold, "minecraft:basic_flame_particle");
        attacker.onScreenDisplay.setActionBar(`§e雷鳴槍 §f— 連鎖 ${chained} 体`);
        attacker.playSound("random.explode", { volume: 0.3, pitch: 1.9 });
        return;
      }

      if (specialId === "GRAVITY_MACE") {
        this._dealAbilityDamage(target, 18, attacker);
        target.applyImpulse({ x: 0, y: 1.85, z: 0 });
        this._burst(target.location, this.purple, "minecraft:basic_smoke_particle");
        attacker.onScreenDisplay.setActionBar("§5重力槌 §f— 打ち上げ発動");
        return;
      }

      if (specialId === "VOID_KATANA") {
        this._dealAbilityDamage(target, charged ? 26 : 14, attacker);
        target.addEffect("darkness", charged ? 120 : 70, { amplifier: 0, showParticles: true });
        target.addEffect("weakness", charged ? 140 : 80, { amplifier: charged ? 2 : 1, showParticles: true });
        attacker.addEffect("speed", charged ? 100 : 60, { amplifier: charged ? 3 : 2, showParticles: true });
        this._burst(target.location, this.purple, "minecraft:basic_smoke_particle");
        attacker.onScreenDisplay.setActionBar(charged ? "§5虚空刀 §f— §d完全次元斬り発動" : "§5虚空刀 §f— 次元斬り発動");
        attacker.playSound("mob.endermen.portal", { volume: charged ? 1 : 0.65, pitch: charged ? 0.85 : 1.35 });
        return;
      }

      if (specialId === "SOLAR_GREATSWORD") {
        this._dealAbilityDamage(target, charged ? 32 : 18, attacker);
        target.setOnFire(charged ? 15 : 10, true);
        let ignited = 0;
        for (const entity of target.dimension.getEntities({ location: target.location, maxDistance: charged ? 8 : 5 })) {
          if (entity.id === target.id || entity.id === attacker.id || !entity.hasComponent("minecraft:health")) continue;
          if (entity.typeId === "minecraft:player" && this.playerManager.isPvpGraceActive()) continue;
          try {
            this._dealAbilityDamage(entity, charged ? 16 : 9, attacker);
            entity.setOnFire(charged ? 12 : 7, true);
            ignited += 1;
            if (ignited >= (charged ? 8 : 5)) break;
          } catch {
            // ダメージを受けないEntityは次の候補へ。
          }
        }
        this._burst(target.location, this.gold, "minecraft:basic_flame_particle");
        attacker.onScreenDisplay.setActionBar(charged
          ? `§6日輪大剣 §f— §e極大太陽爆発 ${ignited}体へ拡散`
          : `§6日輪大剣 §f— 太陽爆発 ${ignited}体へ拡散`);
        attacker.playSound("random.explode", { volume: charged ? 0.85 : 0.5, pitch: charged ? 0.8 : 1.25 });
        return;
      }

      if (specialId === "STORM_CHAIN_SPEAR") {
        this._dealAbilityDamage(target, charged ? 24 : 13, attacker);
        const dx = attacker.location.x - target.location.x;
        const dz = attacker.location.z - target.location.z;
        const length = Math.max(0.001, Math.sqrt(dx * dx + dz * dz));
        const pullStrength = charged ? 1.65 : 1.05;
        target.applyImpulse({ x: (dx / length) * pullStrength, y: charged ? 0.4 : 0.28, z: (dz / length) * pullStrength });
        let chained = 0;
        for (const entity of target.dimension.getEntities({ location: target.location, maxDistance: charged ? 9 : 6 })) {
          if (entity.id === target.id || entity.id === attacker.id || !entity.hasComponent("minecraft:health")) continue;
          if (entity.typeId === "minecraft:player" && this.playerManager.isPvpGraceActive()) continue;
          try {
            this._dealAbilityDamage(entity, charged ? 13 : 7, attacker);
            chained += 1;
            if (chained >= (charged ? 7 : 4)) break;
          } catch {
            // ダメージを受けないEntityは次の候補へ。
          }
        }
        this._burst(target.location, this.cyan, "minecraft:basic_smoke_particle");
        attacker.onScreenDisplay.setActionBar(charged
          ? `§b雷鎖槍 §f— §3暴風拘束 + 連鎖${chained}体`
          : `§b雷鎖槍 §f— 引き寄せ + 連鎖${chained}体`);
        attacker.playSound("random.orb", { volume: charged ? 1 : 0.8, pitch: charged ? 0.45 : 0.65 });
      }
    } catch (error) {
      // 攻撃と同時に対象が死亡・アンロードされた場合も原因をContent Logへ残す。
      contentError(`special weapon activation failed / player=${attacker.name} weapon=${specialId}`, error);
      try {
        attacker.onScreenDisplay.setActionBar("§c特殊武器の発動に失敗しました。コンテンツログを確認してください。");
      } catch {
        // 攻撃者が同時に退出した場合は表示できない。
      }
    }
  }

  _dealAbilityDamage(target, amount, attacker) {
    target.applyDamage(amount, {
      cause: EntityDamageCause.entityAttack,
      damagingEntity: attacker,
    });
  }

  _consumeCharge(playerName, specialId) {
    const state = this.chargeStates.get(playerName);
    if (!state?.ready || state.specialId !== specialId) return false;
    this.chargeStates.delete(playerName);
    contentLog(`weapon charge consumed / player=${playerName} weapon=${specialId}`);
    return true;
  }

  _showChargeAura(player, colorName, ready) {
    try {
      this._ensureColors();
      const color = this[colorName] ?? this.purple;
      const count = ready ? 8 : 4;
      for (let index = 0; index < count; index += 1) {
        const angle = (index / count) * Math.PI * 2 + system.currentTick * 0.08;
        player.spawnParticle("minecraft:colored_flame_particle", {
          x: player.location.x + Math.cos(angle) * (ready ? 0.85 : 0.55),
          y: player.location.y + 0.45 + (index % 3) * 0.38,
          z: player.location.z + Math.sin(angle) * (ready ? 0.85 : 0.55),
        }, color);
      }
    } catch (error) {
      contentError(`weapon charge particle failed / player=${player.name}`, error);
    }
  }

  _burst(location, color, secondaryParticle) {
    for (const viewer of world.getAllPlayers()) {
      if (viewer.dimension.id !== this.config.DIMENSION_ID) continue;
      const dx = viewer.location.x - location.x;
      const dz = viewer.location.z - location.z;
      if (dx * dx + dz * dz > 64 * 64) continue;
      for (const radius of [0.8, 1.65, 2.5]) {
        for (let index = 0; index < 16; index += 1) {
          const angle = (index / 16) * Math.PI * 2;
          const point = {
            x: location.x + Math.cos(angle) * radius,
            y: location.y + 0.25 + (index % 4) * 0.36,
            z: location.z + Math.sin(angle) * radius,
          };
          try {
            viewer.spawnParticle("minecraft:colored_flame_particle", point, color);
            if (index % 4 === 0) viewer.spawnParticle(secondaryParticle, point);
          } catch {
            // 観戦者側のチャンク切替は無視する。
          }
        }
      }
    }
  }

  _ensureColors() {
    if (this.red && this.cyan && this.gold && this.green && this.purple) return;
    this.red = colorVariables(1, 0.03, 0.01);
    this.cyan = colorVariables(0.02, 0.72, 1);
    this.gold = colorVariables(1, 0.7, 0.04);
    this.green = colorVariables(0.08, 0.85, 0.12);
    this.purple = colorVariables(0.65, 0.08, 1);
  }
}
