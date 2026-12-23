import { ItemStack, system, world } from "@minecraft/server";
import { ActionFormData, MessageFormData, ModalFormData } from "@minecraft/server-ui";
import { PROJECTILE_WEAPON_IDS } from "../combat/ProjectileWeaponManager.js";
import { createSpecialWeapon, SPECIAL_WEAPONS } from "../combat/SpecialWeaponManager.js";
import { contentError, contentLog } from "../utils.js";

const REMOTE_TYPE = "minecraft:goat_horn";
const REMOTE_MARKER = "§0br_admin_remote";
const ADMIN_CLAIMED_PROPERTY = "br:admin_claimed";
const MELEE_3D_WEAPON_IDS = Object.freeze(["VOID_KATANA", "SOLAR_GREATSWORD", "STORM_CHAIN_SPEAR"]);
const WEAPON_MENU_ENTRIES = Object.freeze([
  Object.freeze({ id: "STORM_REPEATER", detail: "広域実ダメージ / 半径9・最大24体・高速連射" }),
  Object.freeze({ id: "EMBER_CANNON", detail: "広域実ダメージ / 半径12・最大32体・爆風炎上" }),
  Object.freeze({ id: "FROST_WAND", detail: "広域実ダメージ / 半径10・最大24体・極寒鈍足" }),
  Object.freeze({ id: "VOID_KATANA", detail: "専用外見 / 暗闇・弱体化・加速" }),
  Object.freeze({ id: "SOLAR_GREATSWORD", detail: "専用外見 / 強炎上・範囲攻撃" }),
  Object.freeze({ id: "STORM_CHAIN_SPEAR", detail: "専用外見 / 引き寄せ・連鎖" }),
  Object.freeze({ id: "EMBER_BLADE", detail: "炎上" }),
  Object.freeze({ id: "GALE_BREAKER", detail: "強ノックバック" }),
  Object.freeze({ id: "FROST_FANG", detail: "移動低下" }),
  Object.freeze({ id: "VENOM_EDGE", detail: "毒" }),
  Object.freeze({ id: "VAMPIRE_BLADE", detail: "吸血回復" }),
  Object.freeze({ id: "THUNDER_SPEAR", detail: "連鎖攻撃" }),
  Object.freeze({ id: "GRAVITY_MACE", detail: "打ち上げ" }),
]);

export class AdminControlManager {
  constructor(config, gameManager, lobbyManager, mobBattleArenaManager) {
    this.config = config;
    this.gameManager = gameManager;
    this.lobbyManager = lobbyManager;
    this.mobBattleArenaManager = mobBattleArenaManager;
    this.openPlayers = new Set();
  }

  subscribe() {
    world.beforeEvents.playerInteractWithBlock.subscribe((event) => {
      if (!this.lobbyManager.isAdminControl(event.block) || !event.isFirstEvent) return;
      event.cancel = true;
      const player = event.player;
      system.run(() => this.open(player));
    });

    world.beforeEvents.itemUse.subscribe((event) => {
      if (!this._isRemote(event.itemStack)) return;
      event.cancel = true;
      const player = event.source;
      system.run(() => this.open(player));
    });

    world.afterEvents.playerSpawn.subscribe((event) => {
      system.runTimeout(() => {
        this.ensureInitialAdmin(event.player);
        this.giveRemote(event.player);
      }, 2);
    });

    system.runInterval(() => this.refreshAll(), 100);
  }

  initialize() {
    const players = world.getAllPlayers();
    const existing = players.find((player) => player.hasTag(this.config.ADMIN_TAG));
    if (existing) {
      this._markAdminClaimed();
    } else if (players[0]) {
      this.ensureInitialAdmin(players[0]);
    }
    this.refreshAll();
  }

  ensureInitialAdmin(player) {
    if (!this.config.AUTO_GRANT_FIRST_ADMIN || this._isAdminClaimed()) return false;
    player.addTag(this.config.ADMIN_TAG);
    this._markAdminClaimed();
    player.sendMessage("§d[BR管理]§r このワールドの最初の管理者として登録しました。");
    contentLog(`first admin granted / player=${player.name}`);
    return true;
  }

  refreshAll() {
    for (const player of world.getAllPlayers()) this.giveRemote(player);
  }

  giveRemote(player) {
    if (!player.hasTag(this.config.ADMIN_TAG)) return false;
    const inventory = player.getComponent("minecraft:inventory")?.container;
    if (!inventory) return false;
    if (this._hasRemote(inventory)) return false;
    const remote = new ItemStack(REMOTE_TYPE, 1);
    remote.nameTag = "§d§lBR管理メニュー§r §7[使用]";
    remote.setLore([REMOTE_MARKER, "§7使用すると管理ボタンを開きます"]);
    remote.keepOnDeath = true;
    inventory.addItem(remote);
    return true;
  }

  async open(player) {
    if (!player.hasTag(this.config.ADMIN_TAG)) {
      player.sendMessage(`§c[BR管理] 管理タグ ${this.config.ADMIN_TAG} が必要です。`);
      return;
    }
    if (this.openPlayers.has(player.name)) return;
    this.openPlayers.add(player.name);

    const testLabel = this.gameManager.isTestMode() ? "§a有効" : "§c無効";
    const form = new ActionFormData()
      .title("BR 管理メニュー")
      .body(`${this.gameManager.getStatusText()}\n\n紫の管理台: テストモード ${testLabel}`)
      .button(`§dテストモード切替\n現在: ${testLabel}`)
      .button("§b街を生成")
      .button("§a試合を強制開始")
      .button("§c試合を強制終了")
      .button("§4試合を即時リセット")
      .button("§6元地形へリセット")
      .button("§e街だけ削除")
      .button("§3物資を再配置")
      .button("§5安全エリア開始 / 次へ縮小")
      .button("§d補給物資を投下")
      .button(`§6特殊武器を選んで入手\n§7全${Object.keys(SPECIAL_WEAPONS).length}種・飛び道具3種・個別`)
      .button("§dモブ試験闘技場\n§7移動・召喚・回復・全削除")
      .button("§f生存者・状態を表示")
      .button("§b時間設定\n§7カウント・安全エリア・補給・地下");

    try {
      const response = await form.show(player);
      if (response.canceled || response.selection === undefined) return;
      await this._execute(response.selection, player);
    } catch (error) {
      contentError(`admin UI failed for ${player.name}`, error);
      player.sendMessage("§c[BR管理] 管理画面を開けませんでした。別の画面を閉じて再度お試しください。");
    } finally {
      this.openPlayers.delete(player.name);
    }
  }

  async _execute(selection, player) {
    switch (selection) {
      case 0: {
        const enabled = this.gameManager.toggleTestMode();
        await this.lobbyManager.build(enabled);
        player.sendMessage(`§d[BR管理] テストモードを${enabled ? "有効" : "無効"}にしました。`);
        break;
      }
      case 1:
        player.sendMessage(this.gameManager.requestGenerate(player)
          ? "§b[BR管理] 街生成を開始しました。"
          : "§c[BR管理] 現在は街を生成できません。");
        break;
      case 2:
        player.sendMessage(this.gameManager.requestStart(player)
          ? "§a[BR管理] 試合開始を受け付けました。"
          : "§c[BR管理] 先に街を生成するか、現在の処理完了を待ってください。");
        break;
      case 3:
        if (await this._confirm(player, "試合を終了", "現在の試合を終了して結果表示後にリセットしますか？")) {
          await this.gameManager.finishGame(undefined, "管理者が試合を終了しました");
        }
        break;
      case 4:
        if (await this._confirm(player, "即時リセット", "街と試合データを削除してロビーへ戻しますか？")) {
          await this.gameManager.resetGame();
        }
        break;
      case 5:
        if (await this._confirm(player, "地形リセット", "街を削除し、保存済みの元地形へ復元しますか？")) {
          const result = await this.gameManager.debugResetTerrain();
          const resultLabel = result === "backup" ? "保存地形へ復元" : result === "flat" ? "平坦地形へ復元" : "";
          player.sendMessage(result
            ? `§6[BR管理] 地形リセット完了: ${resultLabel}`
            : "§c[BR管理] 待機中のみ実行できます。");
        }
        break;
      case 6:
        player.sendMessage(await this.gameManager.debugClearCity()
          ? "§e[BR管理] 街を削除しました。"
          : "§c[BR管理] 現在は街を削除できません。");
        break;
      case 7:
        player.sendMessage(await this.gameManager.debugPlaceLoot()
          ? "§3[BR管理] 物資を再配置しました。"
          : "§c[BR管理] 先に街を生成してください。");
        break;
      case 8:
        if (this.gameManager.zoneManager.active) this.gameManager.debugShrinkZone();
        else this.gameManager.debugStartZone();
        player.sendMessage("§5[BR管理] 安全エリアを開始、または次の段階へ進めました。");
        break;
      case 9:
        player.sendMessage(await this.gameManager.debugDropSupply()
          ? "§d[BR管理] 補給物資を投下しました。"
          : "§c[BR管理] 投下候補地点がありません。");
        break;
      case 10: {
        await this._openWeaponMenu(player);
        break;
      }
      case 11:
        await this.mobBattleArenaManager.open(player);
        break;
      case 12:
        player.sendMessage(`§6[BR管理]§r ${this.gameManager.getStatusText()}\n${this.gameManager.getAliveText()}`);
        break;
      case 13:
        await this._openTimeSettings(player);
        break;
      default:
        break;
    }
  }

  async _openWeaponMenu(player) {
    const form = new ActionFormData()
      .title("特殊武器を入手")
      .body("空きスロットを用意してください。飛び道具は手に持って使用すると、弾薬なしで実体弾を発射します。")
      .button("§b3D飛び道具3種を入手\n§7蒼雷連弩・炎星砲・霜晶杖")
      .button("§d3D近接武器3種を入手\n§7虚空刀・日輪大剣・雷鎖槍")
      .button(`§6特殊武器を全${Object.keys(SPECIAL_WEAPONS).length}種入手`);
    for (const entry of WEAPON_MENU_ENTRIES) {
      form.button(`${SPECIAL_WEAPONS[entry.id].nameTag}\n§7${entry.detail}`);
    }
    form.button("§8戻る");

    const response = await form.show(player);
    if (response.canceled || response.selection === undefined) return;
    const backIndex = WEAPON_MENU_ENTRIES.length + 3;
    if (response.selection === backIndex) return;
    if (response.selection === 0) {
      this._giveSpecialWeapons(player, PROJECTILE_WEAPON_IDS);
      return;
    }
    if (response.selection === 1) {
      this._giveSpecialWeapons(player, MELEE_3D_WEAPON_IDS);
      return;
    }
    if (response.selection === 2) {
      this._giveSpecialWeapons(player, Object.keys(SPECIAL_WEAPONS));
      return;
    }
    const entry = WEAPON_MENU_ENTRIES[response.selection - 3];
    if (entry) this._giveSpecialWeapons(player, [entry.id]);
  }

  _giveSpecialWeapons(player, specialIds) {
    const inventory = player.getComponent("minecraft:inventory")?.container;
    if (!inventory) throw new Error("プレイヤーのインベントリを取得できません。");
    let given = 0;
    const failed = [];
    for (const specialId of specialIds) {
      const definition = SPECIAL_WEAPONS[specialId];
      const label = definition?.nameTag.replace(/§./g, "") ?? specialId;
      try {
        const overflow = inventory.addItem(createSpecialWeapon(specialId));
        if (overflow) {
          failed.push(`${label}(空き不足)`);
          continue;
        }
        given += 1;
        contentLog(`admin special weapon granted / player=${player.name} / weapon=${specialId}`);
      } catch (error) {
        failed.push(label);
        contentError(`admin special weapon grant failed / player=${player.name} / weapon=${specialId}`, error);
      }
    }
    player.sendMessage(`§6[BR管理] 特殊武器を${given}個付与しました。`);
    if (failed.length > 0) player.sendMessage(`§c付与失敗: ${failed.join("、")}`);
    contentLog(`admin special weapon grant completed / player=${player.name} / requested=${specialIds.length} / given=${given} / failed=${failed.length}`);
  }

  async _openTimeSettings(player) {
    if (!this.gameManager.canConfigureTimeSettings()) {
      player.sendMessage("§c[BR管理] 時間設定は待機中かつ処理停止中に変更してください。");
      return;
    }

    let keepOpen = true;
    while (keepOpen && this.gameManager.canConfigureTimeSettings()) {
      const menu = new ActionFormData()
        .title("BR 時間設定")
        .body(
          `${this.gameManager.getTimeSettingsText()}\n\n` +
          "§7設定はワールドへ保存され、次回起動後も維持されます。",
        )
        .button("§e試合の基本時間\n§7カウント・対人戦禁止・終了後")
        .button("§6安全エリア時間\n§7各段階の待機・縮小")
        .button("§d補給・地下時間\n§7投下と敵の出現")
        .button("§b時間プリセット\n§7短め・標準・長め")
        .button("§cすべて初期値に戻す")
        .button("§8閉じる");
      const response = await menu.show(player);
      if (response.canceled || response.selection === undefined || response.selection === 5) return;
      if (response.selection === 0) await this._editBasicTimes(player);
      if (response.selection === 1) await this._editZoneTimes(player);
      if (response.selection === 2) await this._editEventTimes(player);
      if (response.selection === 3) await this._chooseTimePreset(player);
      if (response.selection === 4) {
        const confirmed = await this._confirm(player, "時間設定を初期化", "カウントダウン、安全エリア、補給、地下をすべて初期値へ戻しますか？");
        if (confirmed) {
          const reset = this.gameManager.resetTimeSettings();
          player.sendMessage(reset ? "§a[BR管理] 時間設定を初期値へ戻しました。" : "§c[BR管理] 現在は変更できません。");
        }
      }
      keepOpen = this.gameManager.canConfigureTimeSettings();
    }
  }

  async _editBasicTimes(player) {
    const current = this.gameManager.getTimeSettings();
    const response = await new ModalFormData()
      .title("試合の基本時間")
      .slider("開始カウントダウン（秒）", 1, 30, { defaultValue: current.countdownSeconds, valueStep: 1 })
      .slider("対人戦禁止時間（秒）", 0, 300, { defaultValue: current.pvpGraceSeconds, valueStep: 5 })
      .slider("勝敗決定後、ロビーへ戻るまで（秒）", 3, 60, { defaultValue: current.finishReturnSeconds, valueStep: 1 })
      .submitButton("この時間を保存")
      .show(player);
    if (response.canceled || !response.formValues) return;
    const saved = this.gameManager.updateTimeSettings({
      countdownSeconds: this._formNumber(response.formValues[0], current.countdownSeconds),
      pvpGraceSeconds: this._formNumber(response.formValues[1], current.pvpGraceSeconds),
      finishReturnSeconds: this._formNumber(response.formValues[2], current.finishReturnSeconds),
    });
    player.sendMessage(saved ? "§a[BR管理] 試合の基本時間を保存しました。" : "§c[BR管理] 現在は変更できません。");
  }

  async _editZoneTimes(player) {
    const current = this.gameManager.getTimeSettings();
    const form = new ModalFormData().title("安全エリア時間設定");
    for (let index = 0; index < 4; index += 1) {
      form.slider(`第${index + 1}段階: 縮小開始まで（秒）`, 0, 900, {
        defaultValue: current.zoneWaitSeconds[index],
        valueStep: 15,
      });
    }
    for (let index = 1; index < 5; index += 1) {
      form.slider(`第${index + 1}段階: 縮小にかける時間（秒）`, 5, 300, {
        defaultValue: current.zoneShrinkSeconds[index],
        valueStep: 5,
      });
    }
    form.slider("安全エリア外ダメージの間隔（秒）", 1, 10, {
      defaultValue: current.zoneDamageIntervalSeconds,
      valueStep: 1,
    });
    form.submitButton("安全エリア時間を保存");
    const response = await form.show(player);
    if (response.canceled || !response.formValues) return;

    const zoneWaitSeconds = [...current.zoneWaitSeconds];
    const zoneShrinkSeconds = [...current.zoneShrinkSeconds];
    let cursor = 0;
    for (let index = 0; index < 4; index += 1) {
      zoneWaitSeconds[index] = this._formNumber(response.formValues[cursor], current.zoneWaitSeconds[index]);
      cursor += 1;
    }
    for (let index = 1; index < 5; index += 1) {
      zoneShrinkSeconds[index] = this._formNumber(response.formValues[cursor], current.zoneShrinkSeconds[index]);
      cursor += 1;
    }
    const zoneDamageIntervalSeconds = this._formNumber(
      response.formValues[cursor],
      current.zoneDamageIntervalSeconds,
    );
    const saved = this.gameManager.updateTimeSettings({
      zoneWaitSeconds,
      zoneShrinkSeconds,
      zoneDamageIntervalSeconds,
    });
    player.sendMessage(saved
      ? `§a[BR管理] 安全エリア時間を保存しました。\n${this.gameManager.getTimeSettingsText()}`
      : "§c[BR管理] 現在は変更できません。");
  }

  async _editEventTimes(player) {
    const current = this.gameManager.getTimeSettings();
    const response = await new ModalFormData()
      .title("補給・地下イベント時間")
      .slider("補給物資: 初回まで（秒）", 15, 900, { defaultValue: current.supplyFirstAfterSeconds, valueStep: 15 })
      .slider("補給物資: 投下間隔（秒）", 30, 900, { defaultValue: current.supplyIntervalSeconds, valueStep: 15 })
      .slider("補給物資: 紫マーカー表示（秒）", 30, 600, { defaultValue: current.supplyMarkerDurationSeconds, valueStep: 15 })
      .slider("地下の敵: 初回出現まで（秒）", 0, 180, { defaultValue: current.undergroundInitialDelaySeconds, valueStep: 5 })
      .slider("地下の敵: 出現ウェーブ間隔（秒）", 3, 120, { defaultValue: current.undergroundSpawnIntervalSeconds, valueStep: 1 })
      .slider("地下の敵: 煙の予兆時間（秒）", 1, 10, { defaultValue: current.undergroundWarningSeconds, valueStep: 1 })
      .slider("地下の敵: 同じ地点の再出現待ち（秒）", 5, 180, { defaultValue: current.undergroundPointCooldownSeconds, valueStep: 5 })
      .slider("地下無人後: 敵を整理するまで（秒）", 5, 180, { defaultValue: current.undergroundEmptyCleanupSeconds, valueStep: 5 })
      .submitButton("イベント時間を保存")
      .show(player);
    if (response.canceled || !response.formValues) return;
    const values = response.formValues;
    const saved = this.gameManager.updateTimeSettings({
      supplyFirstAfterSeconds: this._formNumber(values[0], current.supplyFirstAfterSeconds),
      supplyIntervalSeconds: this._formNumber(values[1], current.supplyIntervalSeconds),
      supplyMarkerDurationSeconds: this._formNumber(values[2], current.supplyMarkerDurationSeconds),
      undergroundInitialDelaySeconds: this._formNumber(values[3], current.undergroundInitialDelaySeconds),
      undergroundSpawnIntervalSeconds: this._formNumber(values[4], current.undergroundSpawnIntervalSeconds),
      undergroundWarningSeconds: this._formNumber(values[5], current.undergroundWarningSeconds),
      undergroundPointCooldownSeconds: this._formNumber(values[6], current.undergroundPointCooldownSeconds),
      undergroundEmptyCleanupSeconds: this._formNumber(values[7], current.undergroundEmptyCleanupSeconds),
    });
    player.sendMessage(saved ? "§a[BR管理] 補給・地下イベント時間を保存しました。" : "§c[BR管理] 現在は変更できません。");
  }

  async _chooseTimePreset(player) {
    const response = await new ActionFormData()
      .title("時間プリセット")
      .body("プリセットはすべての時間項目をまとめて変更します。")
      .button("§e短め 約9分30秒\n§7対人戦禁止20秒")
      .button("§a標準 約15分25秒\n§7現在の初期設定")
      .button("§b長め 約24分\n§7対人戦禁止60秒")
      .button("§8戻る")
      .show(player);
    if (response.canceled || response.selection === undefined || response.selection === 3) return;
    const presetIds = ["quick", "standard", "long"];
    const presetId = presetIds[response.selection];
    const presetNames = { quick: "短め", standard: "標準", long: "長め" };
    const saved = this.gameManager.applyTimePreset(presetId);
    player.sendMessage(saved
      ? `§a[BR管理] ${presetNames[presetId]}プリセットを保存しました。\n${this.gameManager.getTimeSettingsText()}`
      : "§c[BR管理] 現在は変更できません。");
  }

  _formNumber(value, fallback) {
    return typeof value === "number" && Number.isFinite(value) ? value : fallback;
  }

  async _confirm(player, title, body) {
    const response = await new MessageFormData()
      .title(title)
      .body(body)
      .button1("実行する")
      .button2("キャンセル")
      .show(player);
    return !response.canceled && response.selection === 0;
  }

  _hasRemote(inventory) {
    for (let slot = 0; slot < inventory.size; slot += 1) {
      if (this._isRemote(inventory.getItem(slot))) return true;
    }
    return false;
  }

  _isRemote(itemStack) {
    return itemStack?.typeId === REMOTE_TYPE && itemStack.getLore().includes(REMOTE_MARKER);
  }

  _isAdminClaimed() {
    try {
      return world.getDynamicProperty(ADMIN_CLAIMED_PROPERTY) === true;
    } catch {
      return false;
    }
  }

  _markAdminClaimed() {
    try {
      world.setDynamicProperty(ADMIN_CLAIMED_PROPERTY, true);
    } catch {
      // 動的プロパティが利用できない環境でも、プレイヤータグによる管理は継続する。
    }
  }
}
