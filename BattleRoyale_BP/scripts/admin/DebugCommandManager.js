import { system, world } from "@minecraft/server";
import { createSpecialWeapon, SPECIAL_WEAPONS } from "../combat/SpecialWeaponManager.js";

const WEAPON_ALIASES = Object.freeze({
  ember: "EMBER_BLADE",
  gale: "GALE_BREAKER",
  frost: "FROST_FANG",
  venom: "VENOM_EDGE",
  vampire: "VAMPIRE_BLADE",
  thunder: "THUNDER_SPEAR",
  gravity: "GRAVITY_MACE",
  void: "VOID_KATANA",
  solar: "SOLAR_GREATSWORD",
  storm: "STORM_CHAIN_SPEAR",
});

const HELP = [
  "help",
  "start",
  "stop",
  "reset",
  "generate",
  "clear",
  "terrain-reset",
  "terrain-status",
  "loot",
  "zone-start",
  "zone-shrink",
  "drop",
  "weapon <ember|gale|frost|venom|vampire|thunder|gravity|void|solar|storm|all>",
  "alive",
  "state",
  "test",
  "revive <player>",
].join(", ");

export class DebugCommandManager {
  constructor(config, gameManager) {
    this.config = config;
    this.gameManager = gameManager;
  }

  subscribe() {
    system.afterEvents.scriptEventReceive.subscribe((event) => {
      if (event.id !== this.config.ADMIN_SCRIPT_EVENT) return;
      const source = event.sourceEntity;
      if (source?.typeId === "minecraft:player" && !source.hasTag(this.config.ADMIN_TAG)) {
        const playerSource = /** @type {import("@minecraft/server").Player} */ (source);
        playerSource.sendMessage(`§c管理タグ ${this.config.ADMIN_TAG} が必要です。`);
        return;
      }
      this.execute(event.message.trim(), source).catch((error) => {
        this.reply(source, `§c管理コマンド失敗: ${String(error)}`);
      });
    });
  }

  async execute(message, source) {
    const [command = "help", ...args] = message.split(/\s+/);
    switch (command.toLowerCase()) {
      case "help":
        this.reply(source, `§e/scriptevent ${this.config.ADMIN_SCRIPT_EVENT} <管理コマンド>§r\n${HELP}`);
        break;
      case "start":
        this.reply(source, this.gameManager.requestStart(source) ? "開始処理を受け付けました。" : "開始できませんでした。");
        break;
      case "stop":
        await this.gameManager.finishGame(undefined, "管理者が試合を終了しました");
        break;
      case "reset":
        await this.gameManager.resetGame();
        break;
      case "generate":
        this.reply(source, await this.gameManager.debugGenerateCity() ? "街を生成しました。" : "現在は生成できません。");
        break;
      case "clear":
        this.reply(source, await this.gameManager.debugClearCity() ? "街を削除しました。" : "現在は削除できません。");
        break;
      case "terrain-reset": {
        const result = await this.gameManager.debugResetTerrain();
        const message = result === "backup"
          ? "保存済みの元地形へ復元しました。"
          : result === "flat"
            ? "バックアップがないため平坦な草地へリセットしました。"
            : "待機中かつ生成停止中のみ実行できます。";
        this.reply(source, message);
        break;
      }
      case "terrain-status":
        this.reply(source, this.gameManager.getTerrainStatusText());
        break;
      case "loot":
        this.reply(source, await this.gameManager.debugPlaceLoot() ? "物資を再配置しました。" : "先に街を生成してください。");
        break;
      case "zone-start":
        this.gameManager.debugStartZone();
        this.reply(source, "安全エリアを開始しました。");
        break;
      case "zone-shrink":
        this.gameManager.debugShrinkZone();
        this.reply(source, "安全エリアを1段階縮小しました。");
        break;
      case "drop":
        this.reply(source, await this.gameManager.debugDropSupply() ? "補給物資を配置しました。" : "配置候補がありません。");
        break;
      case "weapon": {
        if (source?.typeId !== "minecraft:player") {
          this.reply(source, "weaponは入手するプレイヤー本人から実行してください。");
          break;
        }
        const playerSource = /** @type {import("@minecraft/server").Player} */ (source);
        const requested = (args[0] ?? "all").toLowerCase();
        const ids = requested === "all"
          ? Object.keys(SPECIAL_WEAPONS)
          : [WEAPON_ALIASES[requested]].filter(Boolean);
        if (ids.length === 0) {
          this.reply(source, "指定は ember / gale / frost / venom / vampire / thunder / gravity / void / solar / storm / all のいずれかです。");
          break;
        }
        const inventory = playerSource.getComponent("minecraft:inventory")?.container;
        if (!inventory) throw new Error("プレイヤーのインベントリを取得できません。");
        for (const specialId of ids) inventory.addItem(createSpecialWeapon(specialId));
        this.reply(source, `特殊武器を付与しました: ${requested}`);
        break;
      }
      case "alive":
        this.reply(source, this.gameManager.getAliveText());
        break;
      case "state":
        this.reply(source, this.gameManager.getStatusText());
        break;
      case "test":
        this.reply(source, `テストモード=${this.gameManager.toggleTestMode() ? "有効" : "無効"}`);
        break;
      case "revive": {
        const name = args.join(" ");
        this.reply(source, this.gameManager.debugRevive(name) ? `${name} を復活させました。` : "テストモード有効かつ試合中のみ復活できます。");
        break;
      }
      default:
        this.reply(source, `不明なコマンドです。使用可能: ${HELP}`);
    }
  }

  reply(source, message) {
    if (source?.typeId === "minecraft:player") {
      const playerSource = /** @type {import("@minecraft/server").Player} */ (source);
      playerSource.sendMessage(`§6[BR管理]§r ${message}`);
    } else world.sendMessage(`§6[BR管理]§r ${message}`);
  }
}
