import { system, world } from "@minecraft/server";
import { contentError, contentLog } from "../utils.js";

export class ParticipationManager {
  constructor(gameManager, playerManager, lobbyManager) {
    this.gameManager = gameManager;
    this.playerManager = playerManager;
    this.lobbyManager = lobbyManager;
  }

  subscribe() {
    world.beforeEvents.playerInteractWithBlock.subscribe((event) => {
      if (!this.lobbyManager.isParticipationControl(event.block) || !event.isFirstEvent) return;
      event.cancel = true;
      const player = event.player;
      system.run(() => {
        try {
          if (!this.gameManager.canChangeParticipation()) {
            player.sendMessage(`§c[BR] 今は参加状態を変更できません。状態: ${this.gameManager.state}`);
            return;
          }
          const participating = this.playerManager.toggleParticipation(player);
          const label = participating ? "§a参加" : "§7観戦";
          player.sendMessage(`§6[BR]§r 次の試合: ${label}§r に設定しました。`);
          player.onScreenDisplay.setTitle(participating ? "§a参加登録" : "§7観戦登録", {
            subtitle: participating
              ? "試合開始時に街へ配置されます"
              : player.hasTag(this.gameManager.config.ADMIN_TAG)
                ? "管理者はクリエイティブでロビー運営"
                : "試合開始時に観戦モードへ移行",
            fadeInDuration: 0,
            stayDuration: 35,
            fadeOutDuration: 10,
          });
          contentLog(`participation changed / player=${player.name} / mode=${participating ? "participant" : "observer"}`);
        } catch (error) {
          contentError(`participation toggle failed / player=${player.name}`, error);
          player.sendMessage("§c[BR] 参加状態の変更に失敗しました。コンテンツログを確認してください。");
        }
      });
    });
  }
}
