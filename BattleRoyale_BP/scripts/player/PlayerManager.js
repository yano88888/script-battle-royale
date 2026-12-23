import {
  EquipmentSlot,
  GameMode,
  InputPermissionCategory,
  system,
  world,
} from "@minecraft/server";
import { contentLog, shuffle } from "../utils.js";

const EQUIPMENT_SLOTS = [
  EquipmentSlot.Head,
  EquipmentSlot.Chest,
  EquipmentSlot.Legs,
  EquipmentSlot.Feet,
  EquipmentSlot.Offhand,
];

export class PlayerManager {
  constructor(config, runtimeSettings) {
    this.config = config;
    this.runtimeSettings = runtimeSettings;
    this.participants = new Map();
    this.lastDamage = new Map();
    this.countdownAnchors = new Map();
    this.pvpGraceEndsAtTick = 0;
  }

  captureParticipants(players) {
    this.participants.clear();
    this.lastDamage.clear();

    for (const player of players) {
      this._clearMatchTags(player);
      if (!this.isParticipationEnabled(player)) {
        contentLog(`participant capture skipped / player=${player.name} / selected=observer`);
        continue;
      }
      this.participants.set(player.name, {
        name: player.name,
        alive: true,
        kills: 0,
      });
      this._setMatchTags(player, true);
      contentLog(`participant captured / player=${player.name} / alive=true / kills=0`);
    }
    contentLog(`participant capture completed / participants=${this.participants.size} / online=${players.length}`);
    return this.participants.size;
  }

  isParticipationEnabled(player) {
    return !player.hasTag(this.config.TAGS.spectateNext);
  }

  getSelectedPlayers(players = world.getAllPlayers()) {
    return players.filter((player) => this.isParticipationEnabled(player));
  }

  toggleParticipation(player) {
    const tag = this.config.TAGS.spectateNext;
    if (player.hasTag(tag)) {
      player.removeTag(tag);
      contentLog(`participation preference saved / player=${player.name} / nextMatch=participant`);
      return true;
    }
    player.addTag(tag);
    contentLog(`participation preference saved / player=${player.name} / nextMatch=observer`);
    return false;
  }

  getParticipationLabel(player) {
    return this.isParticipationEnabled(player) ? "§a参加登録" : "§7観戦登録";
  }

  hasParticipant(name) {
    return this.participants.has(name);
  }

  getData(name) {
    return this.participants.get(name);
  }

  getAliveData() {
    return [...this.participants.values()].filter((data) => data.alive);
  }

  getAliveCount() {
    return this.getAliveData().length;
  }

  getOnlinePlayer(name) {
    return world.getAllPlayers().find((player) => player.name === name);
  }

  getOnlineParticipants() {
    return world.getAllPlayers().filter((player) => this.participants.has(player.name));
  }

  prepareForGeneration(safeLocation, dimension) {
    for (const player of this.getOnlineParticipants()) {
      this.clearPlayer(player);
      // 街のチャンクはTickingAreaManagerが読む。プレイヤーは安全なロビーで待機させる。
      player.setGameMode(GameMode.Adventure);
      this.setMovement(player, false);
      player.teleport(safeLocation, { dimension, keepVelocity: false });
      player.onScreenDisplay.setTitle("§e街を生成中", {
        subtitle: "しばらくお待ちください",
        fadeInDuration: 0,
        stayDuration: 40,
        fadeOutDuration: 10,
      });
    }
  }

  prepareObserversForMatch(dimension) {
    for (const player of world.getAllPlayers()) {
      if (this.hasParticipant(player.name)) continue;
      this.applyObserverMode(player, dimension);
    }
  }

  applyObserverMode(player, dimension = world.getDimension(this.config.DIMENSION_ID)) {
    this._clearMatchTags(player);
    player.addTag(this.config.TAGS.observer);
    this.setMovement(player, true);
    player.clearVelocity();

    if (player.hasTag(this.config.ADMIN_TAG)) {
      // 管理者はSpectatorだとブロック操作・管理UI確認ができないため、
      // ロビーに残したままCreativeで運営できるようにする。
      player.setGameMode(GameMode.Creative);
      player.teleport(this.config.LOBBY.spawn, { dimension, keepVelocity: false });
      player.sendMessage("§d[BR] 管理者観戦: クリエイティブでロビーから運営できます。");
      contentLog(`observer mode applied / player=${player.name} / mode=creative-admin / location=lobby`);
      return "admin";
    }

    player.setGameMode(GameMode.Spectator);
    player.teleport(
      {
        x: this.config.MAP.center.x + 0.5,
        y: this.config.MAP.center.y + 48,
        z: this.config.MAP.center.z + 0.5,
      },
      { dimension, keepVelocity: false },
    );
    player.sendMessage("§7[BR] 今回は不参加です。観戦モードへ移行します。");
    contentLog(`observer mode applied / player=${player.name} / mode=spectator / location=arena-overview`);
    return "spectator";
  }

  holdSafely(player) {
    try {
      player.setGameMode(GameMode.Spectator);
      this.setMovement(player, false);
      player.clearVelocity();
    } catch {
      // 初期スポーン処理が完了していない場合は次tickで再試行される。
    }
  }

  async placeAtUniqueSpawns(spawnPoints, dimension, ensureLocationLoaded) {
    const players = shuffle(this.getOnlineParticipants());
    const points = shuffle(spawnPoints);
    if (points.length === 0) throw new Error("Spawn point list is empty.");
    this.countdownAnchors.clear();

    for (let index = 0; index < players.length; index += 1) {
      const player = players[index];
      const point = points[index % points.length];
      await ensureLocationLoaded(point);
      const blockX = Math.floor(point.x);
      const blockY = Math.floor(point.y);
      const blockZ = Math.floor(point.z);
      const safePoint = { x: blockX + 0.5, y: blockY + 0.1, z: blockZ + 0.5 };

      // 生成失敗やブロック更新順に左右されず、必ず足場と身長分の空間を確保する。
      dimension.setBlockType({ x: blockX, y: blockY - 1, z: blockZ }, "minecraft:reinforced_deepslate");
      dimension.setBlockType({ x: blockX, y: blockY, z: blockZ }, "minecraft:air");
      dimension.setBlockType({ x: blockX, y: blockY + 1, z: blockZ }, "minecraft:air");

      player.setGameMode(GameMode.Adventure);
      player.teleport(safePoint, {
        dimension,
        keepVelocity: false,
        facingLocation: this.config.MAP.center,
      });
      this.setMovement(player, false);
      this.countdownAnchors.set(player.name, safePoint);
      contentLog(`unique spawn assigned / player=${player.name} / x=${safePoint.x} y=${safePoint.y} z=${safePoint.z}`);
    }
  }

  holdCountdownPositions(dimension) {
    for (const player of this.getOnlineParticipants()) {
      const data = this.getData(player.name);
      const anchor = this.countdownAnchors.get(player.name);
      if (!data?.alive || !anchor) continue;
      try {
        player.teleport(anchor, { dimension, keepVelocity: false });
      } catch {
        // 切断処理中なら次tickへ。
      }
    }
  }

  startPlaying() {
    this.pvpGraceEndsAtTick = system.currentTick
      + this.runtimeSettings.values.pvpGraceSeconds * this.config.TICKS_PER_SECOND;
    for (const player of this.getOnlineParticipants()) {
      const data = this.getData(player.name);
      if (!data?.alive) {
        this.makeSpectator(player);
        continue;
      }
      player.setGameMode(GameMode.Adventure);
      this.setMovement(player, true);
      contentLog(`participant released / player=${player.name} / mode=adventure`);
    }
    this.countdownAnchors.clear();
  }

  isPvpGraceActive() {
    return this.getPvpGraceSecondsRemaining() > 0;
  }

  getPvpGraceSecondsRemaining() {
    return Math.max(0, Math.ceil((this.pvpGraceEndsAtTick - system.currentTick) / this.config.TICKS_PER_SECOND));
  }

  shouldBlockPvp(victim, attacker) {
    if (!this.isPvpGraceActive()) return false;
    if (victim?.typeId !== "minecraft:player" || attacker?.typeId !== "minecraft:player") return false;
    if (victim.name === attacker.name) return false;
    return Boolean(this.getData(victim.name)?.alive && this.getData(attacker.name)?.alive);
  }

  setMovement(player, enabled) {
    try {
      player.inputPermissions.setPermissionCategory(InputPermissionCategory.Movement, enabled);
    } catch {
      // 入力権限が利用できない古いランタイムでも、ゲーム全体は継続させる。
    }
  }

  recordDamage(victim, attacker) {
    if (!victim || !attacker || victim.typeId !== "minecraft:player" || attacker.typeId !== "minecraft:player") return;
    if (victim.name === attacker.name) return;
    if (!this.hasParticipant(victim.name) || !this.hasParticipant(attacker.name)) return;
    this.lastDamage.set(victim.name, {
      attackerName: attacker.name,
      tick: system.currentTick,
    });
  }

  eliminate(player, directKiller) {
    const data = this.getData(player.name);
    if (!data || !data.alive) return undefined;

    data.alive = false;
    let killerName;
    if (
      directKiller?.typeId === "minecraft:player"
      && directKiller.name !== player.name
      && this.hasParticipant(directKiller.name)
    ) {
      killerName = directKiller.name;
    } else {
      const recent = this.lastDamage.get(player.name);
      if (recent && system.currentTick - recent.tick <= 200) killerName = recent.attackerName;
    }

    // 相打ちや死後の炎・飛び道具でも、参加者による正当な撃破は加算する。
    const killerData = killerName ? this.getData(killerName) : undefined;
    const killAwarded = Boolean(killerData && killerName !== player.name);
    if (killerData && killerName !== player.name) killerData.kills += 1;

    this.lastDamage.delete(player.name);
    return { eliminated: data, killerName: killAwarded ? killerName : undefined, killAwarded };
  }

  eliminateDisconnected(playerName) {
    const data = this.getData(playerName);
    if (!data || !data.alive) return false;
    data.alive = false;
    this.lastDamage.delete(playerName);
    return true;
  }

  makeSpectator(player) {
    const tags = this.config.TAGS;
    try {
      player.removeTag(tags.alive);
      player.addTag(tags.eliminated);
      player.addTag(tags.observer);
      this.setMovement(player, true);
      if (player.hasTag(this.config.ADMIN_TAG)) {
        player.setGameMode(GameMode.Creative);
        player.teleport(this.config.LOBBY.spawn, {
          dimension: world.getDimension(this.config.DIMENSION_ID),
          keepVelocity: false,
        });
        player.sendMessage("§d敗退後は管理者クリエイティブとしてロビー運営へ移行しました。");
        contentLog(`eliminated mode applied / player=${player.name} / mode=creative-admin / location=lobby`);
        return;
      }
      player.setGameMode(GameMode.Spectator);
      player.teleport(
        {
          x: this.config.MAP.center.x + 0.5,
          y: this.config.MAP.center.y + 24,
          z: this.config.MAP.center.z + 0.5,
        },
        { dimension: world.getDimension(this.config.DIMENSION_ID), keepVelocity: false },
      );
      player.sendMessage("§7敗退しました。観戦モードに移行します。");
      contentLog(`eliminated mode applied / player=${player.name} / mode=spectator / location=arena-overview`);
    } catch {
      // 死亡直後など、Player がまだ操作不能な tick は respawn イベントで再試行する。
    }
  }

  revive(player, spawnPoint) {
    const data = this.getData(player.name);
    if (!data) return false;
    data.alive = true;
    this.clearPlayer(player);
    this._setMatchTags(player, true);
    player.setGameMode(GameMode.Adventure);
    this.setMovement(player, true);
    player.teleport(spawnPoint, {
      dimension: world.getDimension(this.config.DIMENSION_ID),
      keepVelocity: false,
    });
    return true;
  }

  resetAllPlayers() {
    for (const player of world.getAllPlayers()) this.resetPlayerToLobby(player);
    this.participants.clear();
    this.lastDamage.clear();
    this.countdownAnchors.clear();
    this.pvpGraceEndsAtTick = 0;
  }

  resetPlayerToLobby(player) {
    this.clearPlayer(player);
    this.setMovement(player, true);
    player.setGameMode(GameMode.Adventure);
    this._clearMatchTags(player);
    player.teleport(this.config.LOBBY.spawn, {
      dimension: world.getDimension(this.config.DIMENSION_ID),
      keepVelocity: false,
    });
    contentLog(`player reset to lobby / player=${player.name} / nextMatch=${this.isParticipationEnabled(player) ? "participant" : "observer"}`);
  }

  clearPlayer(player) {
    try {
      player.getComponent("minecraft:inventory")?.container?.clearAll();
    } catch {
      // Player が切断処理中なら無視する。
    }

    try {
      const equippable = player.getComponent("minecraft:equippable");
      for (const slot of EQUIPMENT_SLOTS) equippable?.setEquipment(slot, undefined);
    } catch {
      // 装備コンポーネントがない場合は何もしない。
    }

    try {
      for (const effect of player.getEffects()) player.removeEffect(effect.typeId);
      player.extinguishFire();
    } catch {
      // リスポーン直後の状態解除失敗は、他の初期化を妨げない。
    }
    try {
      player.getComponent("minecraft:health")?.resetToMaxValue();
    } catch {
      // health の準備前でも、満腹度と経験値は別途初期化する。
    }
    try {
      player.getComponent("minecraft:player.hunger")?.resetToMaxValue();
      player.getComponent("minecraft:player.saturation")?.resetToMaxValue();
    } catch {
      // 食料系属性が準備前の場合は無視する。
    }
    try {
      player.resetLevel();
    } catch {
      // 経験値の準備前でも、その他のリセットは完了させる。
    }
  }

  _setMatchTags(player, alive) {
    const tags = this.config.TAGS;
    this._clearMatchTags(player);
    player.addTag(tags.participant);
    player.addTag(alive ? tags.alive : tags.eliminated);
  }

  _clearMatchTags(player) {
    const tags = this.config.TAGS;
    for (const tag of [tags.participant, tags.alive, tags.eliminated, tags.observer]) {
      try {
        player.removeTag(tag);
      } catch {
        // タグ未所持または無効な Player は無視する。
      }
    }
  }
}
