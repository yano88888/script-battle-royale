import { formatClock, relativeDirection } from "../utils.js";

export function getLobbyReadiness({ arenaPrepared, selected, required }) {
  if (!arenaPrepared) {
    return { hint: "青の台で街生成", sign: "街の生成待ち", ready: false, color: "§b" };
  }
  if (selected < required) {
    return { hint: `開始まであと${required - selected}人`, sign: `あと${required - selected}人`, ready: false, color: "§e" };
  }
  return { hint: "緑の台で試合開始", sign: "開始できます", ready: true, color: "§a" };
}

export function formatLobbyHud(role, lobby, readiness) {
  const mode = lobby.testMode ? " §8| §6テスト" : "";
  return `${role} §8| §f参加 ${lobby.selected}人 §7(必要${lobby.required}人)${mode}\n`
    + `${readiness.color}${readiness.hint} §8| §7入口の水色で切替`;
}

export function formatPlayingHud(match, player) {
  const alive = `§f生存 §a${match.alive}/${match.total}`;
  const kills = `§8| §f撃破 §e${player.kills ?? 0}`;
  const zone = match.phase > 0
    ? `§b安全圏 ${match.phase} §f${match.zoneLabel}${match.finalZone ? "" : ` §b${formatClock(match.zoneSeconds)}`}`
    : "§7安全圏 停止中";
  if (!player.alive) return `§7観戦 §8| ${alive}${player.kills === undefined ? "" : ` ${kills}`}\n${zone}`;

  const pvp = match.pvpSeconds > 0 ? `§b対人戦まで ${match.pvpSeconds}秒` : "§c対人戦 解禁";
  const score = `${alive} ${kills} §8| ${pvp}`;
  if (player.outsideDistance > 0) {
    const direction = relativeDirection(player.position, player.yaw, player.zoneCenter);
    return `${score}\n§c安全圏外 ${Math.ceil(player.outsideDistance)}m §f· ${direction}へ §8| ${zone}`;
  }

  return `${score}\n${zone}${player.vault ? ` §8| §r${player.vault}` : ""}`;
}

export function formatResult(result, name, data) {
  const won = result.winnerName === name;
  const winner = result.winnerName ? `優勝 ${result.winnerName}` : result.reason;
  const score = data ? `対人撃破 ${data.kills}` : "観戦";
  return {
    title: won ? "§6§l優勝" : "§e試合終了",
    subtitle: `§f${won ? name : winner}`,
    chat: `§6[試合結果]§r ${winner} §8| §f${score} §8| §f試合時間 ${formatClock(result.elapsedSeconds)}`,
  };
}
