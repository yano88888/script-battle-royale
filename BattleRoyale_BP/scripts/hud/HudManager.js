import { world } from "@minecraft/server";
import { contentError, contentLog } from "../utils.js";
import { formatLobbyHud, formatPlayingHud, formatResult, getLobbyReadiness } from "./MatchDisplay.js";

export class HudManager {
  constructor(config, playerManager, zoneManager, undergroundVaultManager, mobBattleArenaManager) {
    this.config = config;
    this.playerManager = playerManager;
    this.zoneManager = zoneManager;
    this.undergroundVaultManager = undergroundVaultManager;
    this.mobBattleArenaManager = mobBattleArenaManager;
    this.tickCounter = 0;
  }

  tick() {
    this.tickCounter += 1;
    if (this.tickCounter < 10) return;
    this.tickCounter = 0;

    const match = {
      alive: this.playerManager.getAliveCount(),
      total: this.playerManager.participants.size,
      phase: this.zoneManager.active ? this.zoneManager.getPhaseNumber() : 0,
      zoneLabel: this.zoneManager.getTimerLabel(),
      finalZone: this.zoneManager.stage === "final",
      zoneSeconds: this.zoneManager.getSecondsRemaining(),
      pvpSeconds: this.playerManager.getPvpGraceSecondsRemaining(),
    };

    for (const player of world.getAllPlayers()) {
      try {
        if (this.mobBattleArenaManager.isPlayerInside(player)) continue;
        const data = this.playerManager.getData(player.name);
        const position = player.location;
        const outsideDistance = data?.alive && match.phase > 0 && player.dimension.id === this.config.DIMENSION_ID
          ? this.zoneManager.getOutsideDistance(position) : 0;
        player.onScreenDisplay.setActionBar(formatPlayingHud(match, {
          alive: data?.alive,
          kills: data?.kills,
          outsideDistance,
          position,
          yaw: outsideDistance > 0 ? player.getRotation().y : 0,
          zoneCenter: this.zoneManager.center,
          vault: data?.alive && outsideDistance === 0 ? this.undergroundVaultManager.getHudText(player) : "",
        }));
      } catch {
        // Player が切断中なら次回更新へ。
      }
    }
  }

  showWaitingLobby(players, lobby) {
    const readiness = getLobbyReadiness(lobby);
    for (const player of players) {
      try {
        if (this.mobBattleArenaManager.isPlayerInside(player)) continue;
        const role = this.playerManager.getParticipationLabel(player);
        player.onScreenDisplay.setActionBar(formatLobbyHud(role, lobby, readiness));
      } catch {
        // 切断中なら次回更新へ。
      }
    }
    return readiness;
  }

  showMatchResult(result) {
    contentLog(`match result / winner=${result.winnerName ?? "none"} / elapsed=${result.elapsedSeconds}s / reason=${result.reason}`);
    for (const player of world.getAllPlayers()) {
      try {
        const data = this.playerManager.getData(player.name);
        const display = formatResult(result, player.name, data);
        player.sendMessage(display.chat);
        if (this.mobBattleArenaManager.isPlayerInside(player)) continue;
        player.onScreenDisplay.setTitle(display.title, {
          subtitle: display.subtitle,
          fadeInDuration: 4,
          stayDuration: this.config.TICKS_PER_SECOND * 3,
          fadeOutDuration: 12,
        });
      } catch (error) {
        contentError("match result display failed", error);
      }
    }
  }

  showReturnCountdown(seconds) {
    for (const player of world.getAllPlayers()) {
      try {
        if (this.mobBattleArenaManager.isPlayerInside(player)) continue;
        player.onScreenDisplay.setActionBar(`§6試合結果 §8| §fロビーへ戻るまで §e${seconds}秒`);
      } catch {
        // 切断中なら次回更新へ。
      }
    }
  }

  showTitleToParticipants(title, subtitle = "", options = {}) {
    for (const player of this.playerManager.getOnlineParticipants()) {
      try {
        player.onScreenDisplay.setTitle(title, {
          subtitle,
          fadeInDuration: options.fadeInDuration ?? 0,
          stayDuration: options.stayDuration ?? 20,
          fadeOutDuration: options.fadeOutDuration ?? 0,
        });
      } catch {
        // 切断中なら無視する。
      }
    }
  }
}
