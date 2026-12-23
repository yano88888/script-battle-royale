import { BlockComponentTypes, BlockPermutation, MolangVariableMap, system } from "@minecraft/server";
import { contentError, contentLog, distanceSquaredXZ, formatClock, relativeDirection } from "../utils.js";

const STAGE_LABELS = {
  waiting: "§c封鎖中",
  ready: "§b進入可能",
  defending: "§e警備戦",
  cleared: "§a制圧完了",
  rewarded: "§a報酬解放",
  empty: "§7回収済み",
};

export class VaultGuide {
  constructor(config) {
    this.config = config;
    this.colors = new Map();
    this.reset();
  }

  reset() {
    this.signStates = new Map();
    this.reportedFailures = new Set();
  }

  hud(player, site, state, opensAt, guardsRemaining) {
    if (player.dimension.id !== this.config.DIMENSION_ID || state === "empty") return "";
    if (state === "waiting") {
      const time = formatClock(Math.max(0, (opensAt - system.currentTick) / this.config.TICKS_PER_SECOND));
      return `§6封鎖倉庫 §f解禁まで §e${time}`;
    }
    const position = player.location;
    const underground = position.y <= site.entrance.y + 3;
    const near = underground && distanceSquaredXZ(position, site.entrance) <= 22 ** 2;
    if (near && state === "defending") return `§6封鎖倉庫 §f警備兵 あと §e${guardsRemaining}体`;
    if (near && state === "cleared") return "§6封鎖倉庫 §a制圧完了";
    if (near && state === "rewarded") return "§6封鎖倉庫 §a報酬解放 §f奥の金色の台へ";
    if (underground) {
      const path = site.guide?.routePoints.length ? "金のラインをたどる" : "黄黒の入口を探す";
      return `§6封鎖倉庫 §f${near ? "黄黒のゲートへ" : `${site.label}側 · ${path}`}`;
    }
    const entrance = site.guide?.surface;
    if (!entrance) return `§6封鎖倉庫 §f${site.label}側の地下へ`;
    const distance = Math.hypot(entrance.x + 0.5 - position.x, entrance.z + 0.5 - position.z);
    if (distance < 5 && Math.abs(position.y - entrance.y) < 5) return "§6封鎖倉庫 §f金の屋根から地下へ";
    const direction = relativeDirection(position, player.getRotation().y, { x: entrance.x + 0.5, z: entrance.z + 0.5 });
    return `§6封鎖倉庫 §f金の地下入口 §e${Math.ceil(distance)}m §f${direction}`;
  }

  tick(dimension, site, state, players) {
    const guide = site.guide;
    if (!guide) return;
    this._sign(dimension, guide.surfaceSign, guide.surfaceFacing, state, "金のラインへ");
    this._sign(dimension, guide.vaultSign, guide.vaultFacing, state, "警備倉庫");
    if (state === "waiting" || state === "empty" || !dimension.isChunkLoaded(guide.roof)) return;

    const step = system.currentTick / 10;
    for (const player of players) {
      if (distanceSquaredXZ(player.location, guide.roof) > 68 ** 2 || player.location.y < guide.surface.y - 6) continue;
      this._present("entrance particles", () => {
        // 交互に回る二筋の光。屋根より上に限定して階段の視界を確保する。
        for (let index = 0; index < 6; index += 1) {
          const angle = step * 0.77 + (index % 2) * Math.PI + index * 0.38;
          player.spawnParticle("minecraft:colored_flame_particle", {
            x: guide.roof.x + 0.5 + Math.cos(angle) * (1.6 - index * 0.14),
            y: guide.roof.y + 1.1 + index * 1.1,
            z: guide.roof.z + 0.5 + Math.sin(angle) * (1.6 - index * 0.14),
          }, this._color("gold"));
        }
      });
    }
  }

  announce(player, site) {
    this._present("unlock title", () => {
      player.onScreenDisplay.setTitle("§6封鎖倉庫", {
        subtitle: site.guide ? `§e${site.label}側 · 金の屋根へ` : `§e${site.label}側の地下へ`,
        fadeInDuration: 4,
        stayDuration: 30,
        fadeOutDuration: 8,
      });
      player.playSound("random.orb", { volume: 0.55, pitch: 0.8 });
    });
  }

  burst(players, at, reward) {
    for (const player of players) {
      if (distanceSquaredXZ(player.location, at) > 24 ** 2 || Math.abs(player.location.y - at.y) > 6) continue;
      this._present(reward ? "reward effects" : "gate effects", () => {
        player.playSound(reward ? "random.levelup" : "random.orb", {
          volume: 0.65,
          pitch: reward ? 1.05 : 0.55,
        });
        for (let index = 0; index < 12; index += 1) {
          const angle = index / 12 * 2 * Math.PI;
          const radius = reward ? 1.65 : 1.2;
          player.spawnParticle("minecraft:colored_flame_particle", {
            x: at.x + 0.5 + Math.cos(angle) * radius,
            y: at.y + 0.4 + (index % 3) * 0.45,
            z: at.z + 0.5 + Math.sin(angle) * radius,
          }, this._color(reward ? "gold" : "cyan"));
        }
      });
    }
  }

  _sign(dimension, location, facingDirection, state, instruction) {
    const key = `sign ${location.x},${location.y},${location.z}`;
    if (this.signStates.get(key) === state || !dimension.isChunkLoaded(location)) return;
    this._present(key, () => {
      const block = dimension.getBlock(location);
      if (!block) return;
      if (block.typeId !== "minecraft:wall_sign") {
        block.setPermutation(BlockPermutation.resolve("minecraft:wall_sign", { facing_direction: facingDirection }));
      }
      const sign = block.getComponent(BlockComponentTypes.Sign);
      if (!sign) throw new Error("Vault sign component is unavailable.");
      sign.setText(`§6§l封鎖倉庫§r\n${STAGE_LABELS[state]}§r\n${instruction}`);
      sign.setWaxed(true);
      this.signStates.set(key, state);
      contentLog(`vault guide sign updated / ${key} / state=${state}`);
    });
  }

  _color(name) {
    if (!this.colors.has(name)) {
      const value = new MolangVariableMap();
      value.setColorRGB("variable.color", name === "gold"
        ? { red: 1, green: 0.72, blue: 0.18 }
        : { red: 0.19, green: 0.86, blue: 1 });
      this.colors.set(name, value);
    }
    return this.colors.get(name);
  }

  _present(action, callback) {
    try {
      callback();
    } catch (error) {
      if (this.reportedFailures.has(action)) return;
      this.reportedFailures.add(action);
      contentError(`vault guide ${action} failed`, error);
    }
  }
}
