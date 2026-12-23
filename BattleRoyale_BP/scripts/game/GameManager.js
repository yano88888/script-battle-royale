import { system, world } from "@minecraft/server";
import { GameState, GameStateMachine } from "./GameState.js";
import { broadcast, contentError, contentLog, describeError, randomChoice, sleepTicks } from "../utils.js";

const TEST_MODE_PROPERTY_ID = "br:test_mode";

export class GameManager {
  constructor(config, managers) {
    this.config = config;
    this.stateMachine = new GameStateMachine();
    this.playerManager = managers.playerManager;
    this.mapGenerator = managers.mapGenerator;
    this.terrainManager = managers.terrainManager;
    this.lootManager = managers.lootManager;
    this.zoneManager = managers.zoneManager;
    this.zoneVisualManager = managers.zoneVisualManager;
    this.hudManager = managers.hudManager;
    this.specialWeaponManager = managers.specialWeaponManager;
    this.projectileWeaponManager = managers.projectileWeaponManager;
    this.supplyDropManager = managers.supplyDropManager;
    this.lobbyManager = managers.lobbyManager;
    this.shopManager = managers.shopManager;
    this.undergroundManager = managers.undergroundManager;
    this.undergroundVaultManager = managers.undergroundVaultManager;
    this.runtimeSettings = managers.runtimeSettings;
    this.startCinematicManager = managers.startCinematicManager;
    this.nameTagManager = managers.nameTagManager;
    this.mobBattleArenaManager = managers.mobBattleArenaManager;
    this.testModeEnabled = config.TEST_MODE;
    this.startLocked = false;
    this.finishLocked = false;
    this.resetInProgress = false;
    this.preparingArena = false;
    this.arenaPrepared = false;
    this.lobbyReady = false;
    this.initializing = false;
    this.pvpGraceAnnounced = true;
    this.winnerCheckScheduled = false;
    this.runToken = 0;
    this.matchStartedAtTick = undefined;
    this.resultReturnAtTick = 0;
  }

  get state() {
    return this.stateMachine.current;
  }

  isState(expected) {
    return this.stateMachine.current === expected;
  }

  _transition(next, reason = "game-flow") {
    const previous = this.stateMachine.current;
    this.stateMachine.transition(next);
    contentLog(`game state changed / from=${previous} / to=${next} / reason=${reason}`);
  }

  _resetState(reason = "reset") {
    this.matchStartedAtTick = undefined;
    this.resultReturnAtTick = 0;
    const previous = this.stateMachine.current;
    this.stateMachine.reset();
    contentLog(`game state reset / from=${previous} / to=${GameState.WAITING} / reason=${reason}`);
  }

  async initialize() {
    contentLog("GameManager.initialize started");
    this.undergroundVaultManager.stop();
    this.runtimeSettings.load();
    this._loadTestMode();
    this.specialWeaponManager.setTestModeEnabled(this.testModeEnabled);
    this.projectileWeaponManager.setTestModeEnabled(this.testModeEnabled);
    this.initializing = true;
    for (const player of world.getAllPlayers()) this.playerManager.holdSafely(player);
    try {
      await this.lobbyManager.build(this.testModeEnabled);
      contentLog("lobby build completed");
      await this.mobBattleArenaManager.build();
      contentLog("mob test arena build completed");
      this.lobbyReady = true;
    } finally {
      this.initializing = false;
    }
    // 初期化中の最後に入室したプレイヤーも取りこぼさない。
    this._routeAllPlayersToLobby(true);
    this.startLocked = true;
    let backupState;
    try {
      backupState = await this.terrainManager.ensureBackup((progress) => {
        for (const player of world.getAllPlayers()) {
          player.onScreenDisplay.setActionBar(`§b元地形を初回バックアップ中... ${Math.floor(progress * 100)}%`);
        }
      });
    } finally {
      this.startLocked = false;
    }
    if (backupState === "created") broadcast("元地形の初回バックアップが完了しました。");
    if (backupState === "unavailable") {
      broadcast("§e既に街が存在するため元地形は保存できません。地形リセット時は平坦な草地へ戻します。");
    }
    broadcast("スクリプト・バトルロイヤル v1.11.2");
    if (this.terrainManager.isAutoGenerationSuppressed()) {
      broadcast("地形リセット状態です。左側の青い生成ボタンで街を生成できます。");
    } else {
      broadcast("左の青い台で街を生成し、中央の緑の台で試合を始めます。開始条件は画面下に表示します。");
    }
  }

  async prepareArena() {
    if (this.state !== GameState.WAITING || this.preparingArena) return false;
    this.startLocked = true;
    this.preparingArena = true;
    this.arenaPrepared = false;
    this._transition(GameState.GENERATING, "arena-generation");
    contentLog("arena generation started");
    broadcast("ロビー生成完了。街・建物・物資を自動生成中です。");

    // 生成ボタンを旧ロビーや離れた場所から操作した場合も、全員を
    // 街の消去範囲外にある新ロビーへ戻してからブロック更新を始める。
    for (const player of world.getAllPlayers()) {
      this.playerManager.resetPlayerToLobby(player);
      player.onScreenDisplay.setActionBar("§e安全なロビーへ退避しました。街を生成中...");
    }

    let mapProgress = -1;
    try {
      const mapReady = await this.mapGenerator.generate((progress) => {
        const bucket = Math.floor(progress * 10);
        if (bucket === mapProgress) return;
        mapProgress = bucket;
        for (const player of world.getAllPlayers()) {
          player.onScreenDisplay.setActionBar(`§e街・建物を自動生成中... ${bucket * 10}%`);
        }
      });
      if (!mapReady) throw new Error("街の自動生成ジョブが完了しませんでした。");

      const lootReady = await this.lootManager.placeLoot(this.mapGenerator.getLootPoints(), (progress) => {
        for (const player of world.getAllPlayers()) {
          player.onScreenDisplay.setActionBar(`§b物資を自動配置中... ${Math.floor(progress * 100)}%`);
        }
      });
      if (!lootReady) throw new Error("物資の自動配置処理が完了しませんでした。");

      await this.shopManager.spawn();

      this.arenaPrepared = true;
      this.terrainManager.setAutoGenerationSuppressed(false);
      for (const player of world.getAllPlayers()) {
        player.onScreenDisplay.setActionBar("§a街の生成完了。画面下で開始条件を確認してください。");
      }
      broadcast("街・高層建物・地下格子網・物資・中央広場の4専門売店の生成が完了しました。");
      broadcast(`今回の街: ${this.mapGenerator.getGenerationSummary()}`);
      contentLog(`arena generation completed / lootPoints=${this.mapGenerator.getLootPoints().length}`);
      contentLog(`underground generation completed / monsterSpawnPoints=${this.mapGenerator.getUndergroundSpawnPoints().length} / entrances=${this.config.UNDERGROUND.entrances.length}`);
      contentLog(`city shops completed / vendors=${this.config.SHOP.vendors.length}`);
      return true;
    } finally {
      this.preparingArena = false;
      if (this.isState(GameState.GENERATING)) this._transition(GameState.WAITING, "arena-generation-finished");
      this.startLocked = false;
    }
  }

  subscribeEvents() {
    world.beforeEvents.playerInteractWithBlock.subscribe((event) => {
      const isGenerate = this.lobbyManager.isGenerateControl(event.block);
      const isStart = this.lobbyManager.isStartControl(event.block);
      if (!isGenerate && !isStart) return;
      if (!event.isFirstEvent) return;
      contentLog(`start control input detected / player=${event.player.name} / block=${event.block.typeId}`);
      const player = event.player;
      // beforeEventsは制限実行なので、メッセージ送信と状態変更を次tickへ移す。
      system.run(() => {
        try {
          if (isGenerate) {
            player.sendMessage("§6[BR]§r 街の生成操作を受け付けました。");
            this.requestGenerate(player);
          } else {
            player.sendMessage("§6[BR]§r 試合開始操作を受け付けました。");
            this.requestStart(player);
          }
        } catch {
          // 操作直後に退出した場合は無視する。
        }
      });
    });

    world.afterEvents.entityHurt.subscribe((event) => {
      if (this.state !== GameState.PLAYING) return;
      this.playerManager.recordDamage(event.hurtEntity, this._resolveDamageAttacker(event.damageSource));
    });

    world.beforeEvents.entityHurt.subscribe((event) => {
      if (this.state !== GameState.PLAYING) return;
      const attacker = this._resolveDamageAttacker(event.damageSource);
      if (!this.playerManager.shouldBlockPvp(event.hurtEntity, attacker)) return;
      event.cancel = true;
      system.run(() => {
        try {
          const attackingPlayer = /** @type {import("@minecraft/server").Player} */ (attacker);
          attackingPlayer.onScreenDisplay.setActionBar(
            `§b対人戦保護中 §f— あと ${this.playerManager.getPvpGraceSecondsRemaining()} 秒`,
          );
        } catch {
          // 攻撃者が切断した場合は無視する。
        }
      });
    });

    world.afterEvents.entityDie.subscribe((event) => this.handleEntityDeath(event));
    world.afterEvents.playerSpawn.subscribe((event) => this.handlePlayerSpawn(event));
    world.afterEvents.playerLeave.subscribe((event) => this.handlePlayerLeave(event));
  }

  tick() {
    this.nameTagManager?.tick();
    this.mobBattleArenaManager.tick();
    this.specialWeaponManager.tick();
    this.projectileWeaponManager.tick();
    if (this.state === GameState.WAITING && this.lobbyReady && system.currentTick % 100 === 0) {
      try {
        this.lobbyManager.repairTerminals(this.testModeEnabled);
      } catch {
        // チャンク切替中なら次の5秒周期で再試行する。
      }
    }
    if (this.state === GameState.WAITING && this.lobbyReady && !this.startLocked && system.currentTick % 40 === 0) {
      const players = world.getAllPlayers();
      const readiness = this.hudManager.showWaitingLobby(players, {
        arenaPrepared: this.arenaPrepared,
        selected: this.playerManager.getSelectedPlayers(players).length,
        required: this.getMinimumPlayers(),
        testMode: this.testModeEnabled,
      });
      try {
        this.lobbyManager.updateStartReadiness(readiness);
      } catch (error) {
        contentError("lobby readiness display failed", error);
      }
    }
    if (this.state === GameState.COUNTDOWN) {
      this.playerManager.holdCountdownPositions(world.getDimension(this.config.DIMENSION_ID));
    }
    if (this.zoneManager.active) {
      this.zoneManager.tick();
      this.zoneVisualManager.tick();
    }
    if (this.state === GameState.PLAYING) {
      if (!this.pvpGraceAnnounced && !this.playerManager.isPvpGraceActive()) {
        this.pvpGraceAnnounced = true;
        broadcast("§c対人戦解禁！ プレイヤーへの攻撃が有効になりました。");
      }
      this.supplyDropManager.tick();
      this.undergroundManager.tick();
      this.undergroundVaultManager.tick();
      this.hudManager.tick();
    }
    if (this.state === GameState.FINISHED && !this.resetInProgress && this.resultReturnAtTick > system.currentTick
      && system.currentTick % 10 === 0) {
      const seconds = Math.ceil((this.resultReturnAtTick - system.currentTick) / this.config.TICKS_PER_SECOND);
      this.hudManager.showReturnCountdown(seconds);
    }
    this.shopManager.tick();
  }

  requestGenerate(requestingPlayer) {
    if (this.state !== GameState.WAITING || this.startLocked || this.resetInProgress || this.preparingArena) {
      requestingPlayer?.sendMessage(`§c現在は生成できません。状態: ${this._stateLabel(this.state)}`);
      return false;
    }
    if (this.arenaPrepared) {
      requestingPlayer?.sendMessage("§e街はすでに生成済みです。中央の緑の開始ボタンと画面下の開始条件を確認してください。");
      return false;
    }
    contentLog(`generation accepted / player=${requestingPlayer?.name ?? "system"}`);
    this.prepareArena().catch((error) => this._handleGenerationError(error));
    return true;
  }

  requestStart(requestingPlayer) {
    if (this.state !== GameState.WAITING || this.startLocked || this.resetInProgress) {
      contentLog(`start rejected / state=${this.state} / locked=${this.startLocked} / resetting=${this.resetInProgress}`);
      requestingPlayer?.sendMessage(`§c現在は開始できません。状態: ${this._stateLabel(this.state)}`);
      return false;
    }
    if (!this.arenaPrepared) {
      requestingPlayer?.sendMessage("§c街が未生成です。先に左側の青い生成ボタンを押してください。");
      contentLog("start rejected / arena is not generated");
      return false;
    }

    const players = this.playerManager.getSelectedPlayers(world.getAllPlayers());
    const requiredPlayers = this.getMinimumPlayers();
    if (players.length < requiredPlayers) {
      contentLog(`start rejected / registered=${players.length} / required=${requiredPlayers}`);
      requestingPlayer?.sendMessage(`§c開始には ${requiredPlayers} 人必要です。現在 ${players.length} 人です。`);
      return false;
    }

    this.startLocked = true;
    contentLog(`start accepted / player=${requestingPlayer?.name ?? "system"} / registered=${players.length}`);
    this.startGame().catch((error) => this._handleStartError(error));
    return true;
  }

  async startGame() {
    const token = ++this.runToken;
    this._transition(GameState.GENERATING, "match-start-preparation");
    const onlinePlayers = world.getAllPlayers();
    const participantCount = this.playerManager.captureParticipants(onlinePlayers);
    const observerCount = onlinePlayers.length - participantCount;
    const participantNames = this.playerManager.getOnlineParticipants().map((player) => player.name).join(",") || "none";
    const observerNames = onlinePlayers.filter((player) => !this.playerManager.hasParticipant(player.name)).map((player) => player.name).join(",") || "none";
    contentLog(`match roster locked / participants=[${participantNames}] / observers=[${observerNames}]`);
    this.mobBattleArenaManager.clearMobs(true);
    broadcast(`参加 ${participantCount} 人・観戦 ${observerCount} 人でゲーム準備を開始します。`);

    const dimension = world.getDimension(this.config.DIMENSION_ID);
    this.playerManager.prepareForGeneration(this.config.LOBBY.spawn, dimension);
    this.playerManager.prepareObserversForMatch(dimension);

    if (!this.arenaPrepared) throw new Error("街が未生成のため開始できません。");

    await this.playerManager.placeAtUniqueSpawns(
      this.mapGenerator.getSpawnPoints(),
      dimension,
      async (point) => {
        contentLog(`loading spawn tile / x=${Math.floor(point.x)} z=${Math.floor(point.z)}`);
        await this.mapGenerator.ensureLocationLoaded(point);
      },
    );
    this._transition(GameState.COUNTDOWN, "players-positioned");

    await this.startCinematicManager?.play(
      this.playerManager.getOnlineParticipants(),
      () => token === this.runToken && this.state === GameState.COUNTDOWN,
    );
    if (token !== this.runToken || this.state !== GameState.COUNTDOWN) return;

    for (let value = this.runtimeSettings.values.countdownSeconds; value >= 1; value -= 1) {
      if (token !== this.runToken || this.state !== GameState.COUNTDOWN) return;
      this.hudManager.showTitleToParticipants(`§e${value}`, "", { stayDuration: 18 });
      await sleepTicks(this.config.TICKS_PER_SECOND);
    }

    if (token !== this.runToken || this.state !== GameState.COUNTDOWN) return;
    const pvpGraceSeconds = this.runtimeSettings.values.pvpGraceSeconds;
    const startSubtitle = pvpGraceSeconds > 0
      ? `§f最後まで生き残れ！\n§b対人戦保護 ${pvpGraceSeconds}秒`
      : "§f最後まで生き残れ！";
    this.hudManager.showTitleToParticipants("§a試合開始", startSubtitle, { stayDuration: 30, fadeOutDuration: 10 });
    this._transition(GameState.PLAYING, "countdown-completed");
    this.matchStartedAtTick = system.currentTick;
    this.playerManager.startPlaying();
    this.pvpGraceAnnounced = pvpGraceSeconds <= 0;
    this.zoneManager.start();
    this.supplyDropManager.start();
    this.undergroundManager.start();
    this.undergroundVaultManager.start();
    broadcast("ゲーム開始！");
    if (!this.pvpGraceAnnounced) {
      broadcast(`最初の ${pvpGraceSeconds} 秒間はプレイヤー同士のダメージが無効です。`);
    }
    this.scheduleWinnerCheck();
  }

  handleEntityDeath(event) {
    if (this.state !== GameState.COUNTDOWN && this.state !== GameState.PLAYING) return;
    const dead = event.deadEntity;
    if (dead.typeId !== "minecraft:player" || !this.playerManager.hasParticipant(dead.name)) return;

    const result = this.playerManager.eliminate(dead, this._resolveDamageAttacker(event.damageSource));
    if (!result) return;
    const killText = result.killerName ? ` / ${result.killerName} のキル` : "";
    broadcast(`${dead.name} が脱落しました${killText}。残り ${this.playerManager.getAliveCount()} 人`);

    system.run(() => {
      const player = this.playerManager.getOnlinePlayer(dead.name);
      if (player) this.playerManager.makeSpectator(player);
    });

    if (this.state === GameState.PLAYING) this.scheduleWinnerCheck();
  }

  handlePlayerSpawn(event) {
    const player = event.player;
    // 初回スポーンは initialize() より先に発火する場合がある。
    // 空中へ落ち始める前に、その場で観戦状態へ固定する。
    if (!this.lobbyReady || this.initializing) {
      contentLog(`player spawn routed / player=${player.name} / destination=safety-hold / lobbyReady=${this.lobbyReady} / initializing=${this.initializing}`);
      this.playerManager.holdSafely(player);
      player.sendMessage("§6[BR]§r ロビーを自動生成中です。安全状態で待機します。");
      return;
    }

    system.run(() => {
      if (this.resetInProgress || this.preparingArena) {
        const reason = this.resetInProgress ? "reset" : "arena-generation";
        contentLog(`player spawn routed / player=${player.name} / destination=lobby / reason=${reason}`);
        this.playerManager.resetPlayerToLobby(player);
        player.sendMessage(this.resetInProgress
          ? "§6[BR]§r 試合データを安全にリセット中です。ロビーでお待ちください。"
          : "§6[BR]§r 街・建物・物資を自動生成中です。ロビーでお待ちください。");
        return;
      }
      if (this.state === GameState.WAITING) {
        contentLog(`player spawn routed / player=${player.name} / destination=lobby / reason=waiting`);
        this.playerManager.resetPlayerToLobby(player);
        this._sendLobbyInstructions(player);
        return;
      }

      const data = this.playerManager.getData(player.name);
      if (!data) {
        contentLog(`player spawn routed / player=${player.name} / destination=observer / reason=not-in-roster`);
        this.playerManager.applyObserverMode(player);
      } else if (!data.alive) {
        contentLog(`player spawn routed / player=${player.name} / destination=observer / reason=eliminated`);
        this.playerManager.makeSpectator(player);
      }
    });
  }

  handlePlayerLeave(event) {
    if (
      this.state !== GameState.GENERATING
      && this.state !== GameState.COUNTDOWN
      && this.state !== GameState.PLAYING
    ) return;
    if (!this.playerManager.eliminateDisconnected(event.playerName)) return;
    broadcast(`${event.playerName} は退出したため脱落しました。`);
    if (this.state === GameState.PLAYING) this.scheduleWinnerCheck();
  }

  scheduleWinnerCheck() {
    if (this.state !== GameState.PLAYING || this.testModeEnabled || this.finishLocked || this.winnerCheckScheduled) return;
    this.winnerCheckScheduled = true;
    // 同tickの相打ちや複数死亡を全て反映してから、1度だけ勝者を決める。
    system.runTimeout(() => {
      this.winnerCheckScheduled = false;
      if (this.state === GameState.PLAYING) this.checkForWinner();
    }, 1);
  }

  checkForWinner() {
    const alive = this.playerManager.getAliveData();
    if (this.testModeEnabled || alive.length > 1 || this.finishLocked) return;
    const winnerName = alive.length === 1 ? alive[0].name : undefined;
    this.finishGame(winnerName, winnerName ? "最後の生存者" : "生存者なし");
  }

  async finishGame(winnerName, reason = "ゲーム終了") {
    if (this.finishLocked || this.state === GameState.WAITING) return;
    this.finishLocked = true;
    this.winnerCheckScheduled = false;
    const token = ++this.runToken;
    this.startCinematicManager?.clear();
    this.mapGenerator.cancelCurrentJob();
    this.lootManager.cancelCurrentJob();
    this.zoneManager.stop();
    this.zoneVisualManager.reset();
    this.specialWeaponManager.reset();
    this.projectileWeaponManager.reset();
    this.supplyDropManager.stop();
    this.undergroundManager.stop();
    this.undergroundVaultManager.stop();

    if (this.state !== GameState.FINISHED) this._transition(GameState.FINISHED, reason);
    const now = system.currentTick;
    const returnDelay = this.runtimeSettings.values.finishReturnSeconds * this.config.TICKS_PER_SECOND;
    this.resultReturnAtTick = now + returnDelay;
    const elapsedSeconds = Math.floor((now - (this.matchStartedAtTick ?? now)) / this.config.TICKS_PER_SECOND);
    this.hudManager.showMatchResult({ winnerName, reason, elapsedSeconds });

    await sleepTicks(returnDelay);
    if (token === this.runToken && this.state === GameState.FINISHED) await this.resetGame();
  }

  async resetGame() {
    if (this.resetInProgress) return false;
    this.resetInProgress = true;
    try {
      this.runToken += 1;
      this.startCinematicManager?.clear();
      this.mapGenerator.cancelCurrentJob();
      this.lootManager.cancelCurrentJob();
      this.zoneManager.reset();
      this.zoneVisualManager.reset();
      this.specialWeaponManager.reset();
      this.projectileWeaponManager.reset();
      this.supplyDropManager.reset();
      this.undergroundManager.reset();
      this.undergroundVaultManager.stop();
      this.mobBattleArenaManager.clearMobs(true);
      this.lootManager.cleanupDroppedItems();
      this.arenaPrepared = false;
      this.terrainManager.setAutoGenerationSuppressed(false);

      await this.lobbyManager.build(this.testModeEnabled);
      this.playerManager.resetAllPlayers();
      await this.shopManager.remove();
      await this.mapGenerator.clear();
      await this.lobbyManager.build(this.testModeEnabled);
      await this.mobBattleArenaManager.build();

      this._resetState("match-reset-completed");
      // リセット処理中に入室した人も、最後に必ずロビー状態へそろえる。
      this._routeAllPlayersToLobby(true);
      this.startLocked = false;
      this.finishLocked = false;
      this.winnerCheckScheduled = false;
      broadcast("リセット完了。次の試合は左側の青い生成ボタンから生成してください。");
      return true;
    } catch (error) {
      this._resetState("match-reset-error");
      this.startLocked = false;
      this.finishLocked = false;
      this.winnerCheckScheduled = false;
      broadcast(`§cリセット中にエラーが発生しました: ${describeError(error)}`);
      throw error;
    } finally {
      this.resetInProgress = false;
    }
  }

  async debugGenerateCity() {
    if (this.state !== GameState.WAITING || this.preparingArena || this.arenaPrepared) return false;
    return this.prepareArena();
  }

  async debugClearCity() {
    if (this.state !== GameState.WAITING) return false;
    this.startLocked = true;
    this._transition(GameState.GENERATING, "debug-city-clear");
    try {
      this.undergroundManager.reset();
      this.undergroundVaultManager.stop();
      await this.shopManager.remove();
      const success = await this.mapGenerator.clear();
      if (success) this.arenaPrepared = false;
      return success;
    } finally {
      if (this.isState(GameState.GENERATING)) this._transition(GameState.WAITING, "debug-city-clear-finished");
      this.startLocked = false;
    }
  }

  async debugResetTerrain() {
    if (this.state !== GameState.WAITING || this.preparingArena || this.resetInProgress) return undefined;
    this.resetInProgress = true;
    this.startLocked = true;
    this.runToken += 1;
    this.startCinematicManager?.clear();
    this.mapGenerator.cancelCurrentJob();
    this.lootManager.cancelCurrentJob();
    this.zoneManager.reset();
    this.zoneVisualManager.reset();
    this.specialWeaponManager.reset();
    this.projectileWeaponManager.reset();
    this.supplyDropManager.reset();
    this.undergroundManager.reset();
    this.undergroundVaultManager.stop();
    this.mobBattleArenaManager.clearMobs(true);
    this.lootManager.cleanupDroppedItems();

    try {
      await this.lobbyManager.build(this.testModeEnabled);
      this.playerManager.resetAllPlayers();
      await this.shopManager.remove();
      const result = await this.terrainManager.restoreOrFlatten((progress) => {
        for (const player of world.getAllPlayers()) {
          player.onScreenDisplay.setActionBar(`§a地形をリセット中... ${Math.floor(progress * 100)}%`);
        }
      });
      if (!result) throw new Error("地形リセット処理が完了しませんでした。");
      this.arenaPrepared = false;
      this._routeAllPlayersToLobby(true);
      const message = result === "backup"
        ? "保存していた元地形へ復元しました。"
        : "元地形バックアップがないため、平坦な草地へリセットしました。";
      broadcast(`${message} 街の自動生成は停止中です。`);
      return result;
    } finally {
      this.startLocked = false;
      this.resetInProgress = false;
    }
  }

  getTerrainStatusText() {
    return this.terrainManager.getStatusText();
  }

  async debugPlaceLoot() {
    if (!this.mapGenerator.generated) return false;
    return this.lootManager.reroll();
  }

  debugStartZone() {
    this.zoneManager.start();
  }

  debugShrinkZone() {
    this.zoneManager.advancePhase();
  }

  async debugDropSupply() {
    if (!this.zoneManager.active) this.zoneManager.start();
    return this.supplyDropManager.dropNow();
  }

  debugRevive(playerName) {
    if (!this.testModeEnabled || this.state !== GameState.PLAYING) return false;
    const player = this.playerManager.getOnlinePlayer(playerName);
    const spawn = randomChoice(this.mapGenerator.getSpawnPoints());
    return Boolean(player && spawn && this.playerManager.revive(player, spawn));
  }

  canConfigureTimeSettings() {
    return this.state === GameState.WAITING && !this.startLocked && !this.preparingArena && !this.resetInProgress;
  }

  canChangeParticipation() {
    return this.state === GameState.WAITING && !this.startLocked && !this.preparingArena && !this.resetInProgress;
  }

  getTimeSettings() {
    return this.runtimeSettings.snapshot();
  }

  getTimeSettingsText() {
    return this.runtimeSettings.getDisplayText();
  }

  updateTimeSettings(values) {
    if (!this.canConfigureTimeSettings()) return false;
    this.runtimeSettings.update(values);
    broadcast(`§d[BR設定]§r 試合時間設定を更新しました。安全エリア最終到達: ${this._formatSeconds(this.runtimeSettings.getZoneDurationSeconds())}`);
    return true;
  }

  applyTimePreset(presetId) {
    if (!this.canConfigureTimeSettings()) return false;
    const result = this.runtimeSettings.applyPreset(presetId);
    if (!result) return false;
    const presetNames = { quick: "短め", standard: "標準", long: "長め" };
    broadcast(`§d[BR設定]§r 時間プリセット「${presetNames[presetId] ?? presetId}」を適用しました。安全エリア最終到達: ${this._formatSeconds(this.runtimeSettings.getZoneDurationSeconds())}`);
    return true;
  }

  resetTimeSettings() {
    if (!this.canConfigureTimeSettings()) return false;
    this.runtimeSettings.reset();
    broadcast("§d[BR設定]§r すべての時間設定を初期値へ戻しました。");
    return true;
  }

  getStatusText() {
    const registered = this.playerManager.getSelectedPlayers(world.getAllPlayers()).length;
    return `状態=${this._stateLabel(this.state)} / 自動生成済み=${this.arenaPrepared ? "はい" : "いいえ"} / 登録=${registered} / 試合参加=${this.playerManager.participants.size} / 生存=${this.playerManager.getAliveCount()} / テストモード=${this.testModeEnabled ? "有効" : "無効"} / 最終縮小=${this._formatSeconds(this.runtimeSettings.getZoneDurationSeconds())}`;
  }

  isTestMode() {
    return this.testModeEnabled;
  }

  getMinimumPlayers() {
    return this.testModeEnabled ? 1 : this.config.MIN_PLAYERS;
  }

  toggleTestMode() {
    this.testModeEnabled = !this.testModeEnabled;
    try {
      world.setDynamicProperty(TEST_MODE_PROPERTY_ID, this.testModeEnabled);
      contentLog(`test mode saved / enabled=${this.testModeEnabled}`);
    } catch (error) {
      contentError("test mode save failed", error);
    }
    this.specialWeaponManager.setTestModeEnabled(this.testModeEnabled);
    this.projectileWeaponManager.setTestModeEnabled(this.testModeEnabled);
    this.lobbyManager.repairAdminTerminal(this.testModeEnabled);
    broadcast(`テストモードを ${this.testModeEnabled ? "有効" : "無効"} に変更しました。`);
    if (!this.testModeEnabled && this.state === GameState.PLAYING) this.scheduleWinnerCheck();
    return this.testModeEnabled;
  }

  _loadTestMode() {
    try {
      const stored = world.getDynamicProperty(TEST_MODE_PROPERTY_ID);
      this.testModeEnabled = typeof stored === "boolean" ? stored : Boolean(this.config.TEST_MODE);
      contentLog(`test mode loaded / enabled=${this.testModeEnabled} / source=${typeof stored === "boolean" ? "world" : "config"}`);
    } catch (error) {
      this.testModeEnabled = Boolean(this.config.TEST_MODE);
      contentError("test mode load failed; config default restored", error);
    }
  }

  _routeAllPlayersToLobby(sendInstructions = false) {
    for (const player of world.getAllPlayers()) {
      try {
        this.playerManager.resetPlayerToLobby(player);
        if (sendInstructions) this._sendLobbyInstructions(player);
      } catch (error) {
        contentError(`player lobby routing failed / player=${player.name}`, error);
      }
    }
  }

  getAliveText() {
    const alive = this.playerManager.getAliveData();
    return alive.length > 0
      ? alive.map((data) => `${data.name}(撃破:${data.kills})`).join(", ")
      : "生存者なし";
  }

  _formatSeconds(totalSeconds) {
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = totalSeconds % 60;
    return `${minutes}:${String(seconds).padStart(2, "0")}`;
  }

  _stateLabel(state) {
    return {
      [GameState.WAITING]: "待機中",
      [GameState.GENERATING]: "生成・準備中",
      [GameState.COUNTDOWN]: "開始前カウント",
      [GameState.PLAYING]: "試合中",
      [GameState.FINISHED]: "終了処理中",
    }[state] ?? state;
  }

  _resolveDamageAttacker(damageSource) {
    if (damageSource.damagingEntity?.typeId === "minecraft:player") {
      return damageSource.damagingEntity;
    }
    try {
      const owner = damageSource.damagingProjectile
        ?.getComponent("minecraft:projectile")
        ?.owner;
      if (owner?.typeId === "minecraft:player") return owner;
    } catch {
      // 発射体が既に消滅している場合は、直接のダメージ元だけを使用する。
    }
    return damageSource.damagingEntity;
  }

  async _handleStartError(error) {
    this.startCinematicManager?.clear();
    contentError("start sequence failed", error);
    broadcast(`§c開始処理に失敗しました: ${describeError(error)}`);
    try {
      if (this.state !== GameState.FINISHED && this.state !== GameState.WAITING) {
        this._transition(GameState.FINISHED, "start-sequence-error");
      }
      await this.resetGame();
    } catch (resetError) {
      contentError("automatic reset after start failure failed", resetError);
      broadcast(`§c自動リセットにも失敗しました: ${describeError(resetError)}`);
      this._resetState("automatic-reset-error");
      this.startLocked = false;
      this.finishLocked = false;
      this.resetInProgress = false;
    }
  }

  _handleGenerationError(error) {
    contentError("arena generation failed", error);
    broadcast(`§c街の生成に失敗しました: ${describeError(error)}`);
    this.mapGenerator.cancelCurrentJob();
    this.lootManager.cancelCurrentJob();
    this.undergroundManager.reset();
    this.undergroundVaultManager.stop();
    this.shopManager.remove().catch((shopError) => contentError("shop cleanup after generation failure failed", shopError));
    this._resetState("generation-error");
    this.startLocked = false;
    this.preparingArena = false;
    this.arenaPrepared = false;
  }

  _sendLobbyInstructions(player) {
    player.sendMessage("§6[BR]§r 入口の水色『参加登録』で参加/観戦を切り替えます。初期状態は参加です。");
    player.sendMessage("§6[BR]§r 奥の青い台が街生成、緑＋金の台が試合開始です。先に生成、完了後に開始の順で押してください。");
    player.sendMessage(`§6[BR]§r 現在の登録: ${this.playerManager.getParticipationLabel(player)}`);
    player.sendMessage(`§d紫の管理台§r: 管理タグ ${this.config.ADMIN_TAG} で管理メニューを開けます。`);
    player.sendMessage("§d管理メニュー→モブ試験闘技場§r: 範囲攻撃・近接攻撃を体力表示付きMobで確認できます。");
    if (this.testModeEnabled) player.sendMessage("§eテストモード: 1人開始可・自動勝利判定なし");
  }
}
