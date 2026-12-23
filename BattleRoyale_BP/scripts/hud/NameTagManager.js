import { world } from "@minecraft/server";
import { contentError, contentLog } from "../utils.js";

export class NameTagManager {
  constructor(config) {
    this.config = config;
    this.tickCounter = 0;
    this.lastTextByPlayer = new Map();
    this.reportedPlayers = new Set();
    contentLog("player name and health display initialized");
  }

  tick() {
    this.tickCounter += 1;
    if (this.tickCounter < 10) return;
    this.tickCounter = 0;

    const onlineNames = new Set();
    for (const player of world.getAllPlayers()) {
      onlineNames.add(player.name);
      try {
        const health = player.getComponent("minecraft:health");
        const current = health ? Math.max(0, Math.ceil(health.currentValue)) : 0;
        const maximum = health ? Math.max(1, Math.ceil(health.effectiveMax)) : 20;
        const text = `§f${player.name}\n§c体力: ${current}§7/§c${maximum}`;
        if (this.lastTextByPlayer.get(player.name) === text) continue;
        player.nameTag = text;
        this.lastTextByPlayer.set(player.name, text);
      } catch (error) {
        if (this.reportedPlayers.has(player.name)) continue;
        this.reportedPlayers.add(player.name);
        contentError(`player name and health display failed / player=${player.name}`, error);
      }
    }

    for (const name of this.lastTextByPlayer.keys()) {
      if (!onlineNames.has(name)) this.lastTextByPlayer.delete(name);
    }
    for (const name of this.reportedPlayers) {
      if (!onlineNames.has(name)) this.reportedPlayers.delete(name);
    }
  }
}
