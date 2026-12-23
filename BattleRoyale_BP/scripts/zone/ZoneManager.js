import { world } from "@minecraft/server";
import { distanceSquaredXZ } from "../utils.js";

function lerp(from, to, ratio) {
  return from + (to - from) * ratio;
}

export class ZoneManager {
  constructor(config, playerManager, runtimeSettings) {
    this.config = config;
    this.playerManager = playerManager;
    this.runtimeSettings = runtimeSettings;
    this.active = false;
    this.phaseIndex = -1;
    this.center = { ...config.MAP.center };
    this.currentRadius = 0;
    this.secondsRemaining = 0;
    this.tickCounter = 0;
    this.damageCounter = 0;
    this.stage = "inactive";
    this.shrinkElapsedTicks = 0;
    this.shrinkTotalTicks = 0;
    this.shrinkStartRadius = 0;
    this.shrinkStartCenter = { ...config.MAP.center };
    this.shrinkTargetCenter = { ...config.MAP.center };
  }

  start() {
    this.active = true;
    this.phaseIndex = 0;
    this.center = { ...this.config.MAP.center };
    this.currentRadius = this.currentPhase.radius;
    this.secondsRemaining = this.currentPhase.waitSeconds;
    this.tickCounter = 0;
    this.damageCounter = 0;
    this.stage = "waiting";
    this.shrinkElapsedTicks = 0;
    this.shrinkTotalTicks = 0;
    world.sendMessage(`§6[BR]§r 安全エリア 第1段階 / 半径 ${this.currentRadius} / ${this.secondsRemaining}秒後に縮小開始`);
  }

  stop() {
    this.active = false;
  }

  reset() {
    this.active = false;
    this.phaseIndex = -1;
    this.center = { ...this.config.MAP.center };
    this.currentRadius = 0;
    this.secondsRemaining = 0;
    this.tickCounter = 0;
    this.damageCounter = 0;
    this.stage = "inactive";
    this.shrinkElapsedTicks = 0;
    this.shrinkTotalTicks = 0;
    this.shrinkStartRadius = 0;
    this.shrinkStartCenter = { ...this.config.MAP.center };
    this.shrinkTargetCenter = { ...this.config.MAP.center };
  }

  tick() {
    if (!this.active || !this.currentPhase) return;

    this.tickCounter += 1;
    this.damageCounter += 1;

    if (this.stage === "shrinking") {
      this._tickShrink();
    } else if (this.stage === "waiting" && this.tickCounter >= this.config.TICKS_PER_SECOND) {
      this.tickCounter = 0;
      if (this.secondsRemaining > 0) this.secondsRemaining -= 1;
      if (this.secondsRemaining <= 0) this.advancePhase();
    }

    const damageIntervalTicks = this.runtimeSettings.values.zoneDamageIntervalSeconds * this.config.TICKS_PER_SECOND;
    if (this.damageCounter >= damageIntervalTicks) {
      this.damageCounter = 0;
      this.damageOutsidePlayers();
    }
  }

  advancePhase() {
    const phases = this.runtimeSettings.getZonePhases();
    if (!this.active) {
      this.start();
      return;
    }
    if (this.stage === "shrinking") return;
    if (this.phaseIndex >= phases.length - 1) {
      this.stage = "final";
      this.secondsRemaining = 0;
      return;
    }

    const nextIndex = this.phaseIndex + 1;
    const nextPhase = phases[nextIndex];
    this.phaseIndex = nextIndex;
    this.stage = "shrinking";
    this.shrinkElapsedTicks = 0;
    this.shrinkTotalTicks = Math.max(1, nextPhase.shrinkSeconds * this.config.TICKS_PER_SECOND);
    this.shrinkStartRadius = this.currentRadius;
    this.shrinkStartCenter = { ...this.center };
    this.shrinkTargetCenter = this._chooseTargetCenter(nextPhase.radius);
    this.secondsRemaining = nextPhase.shrinkSeconds;
    world.sendMessage(
      `§6[BR]§r 安全エリア縮小開始: 第${this.phaseIndex + 1}段階 / ${nextPhase.shrinkSeconds}秒で半径 ${nextPhase.radius}へ`,
    );
  }

  damageOutsidePlayers() {
    const phase = this.currentPhase;
    if (!phase) return;
    const radiusSquared = this.currentRadius * this.currentRadius;

    for (const player of this.playerManager.getOnlineParticipants()) {
      const data = this.playerManager.getData(player.name);
      if (!data?.alive || player.dimension.id !== this.config.DIMENSION_ID) continue;
      if (distanceSquaredXZ(player.location, this.center) <= radiusSquared) continue;
      try {
        player.applyDamage(phase.damage);
      } catch {
        // 死亡と同じtickに無効化されたPlayerは無視する。
      }
    }
  }

  contains(location, margin = 0) {
    const radius = Math.max(0, this.currentRadius - margin);
    return distanceSquaredXZ(location, this.center) <= radius * radius;
  }

  getOutsideDistance(location) {
    if (!this.currentPhase) return 0;
    const dx = location.x - this.center.x;
    const dz = location.z - this.center.z;
    return Math.max(0, Math.sqrt(dx * dx + dz * dz) - this.currentRadius);
  }

  getPhaseNumber() {
    return this.phaseIndex >= 0 ? this.phaseIndex + 1 : 0;
  }

  getSecondsRemaining() {
    return this.secondsRemaining;
  }

  getCurrentRadius() {
    return this.currentRadius;
  }

  isShrinking() {
    return this.stage === "shrinking";
  }

  getTimerLabel() {
    if (this.stage === "shrinking") return "縮小中";
    if (this.stage === "final") return "最終区域";
    return "次の縮小";
  }

  get currentPhase() {
    return this.runtimeSettings.getZonePhases()[this.phaseIndex];
  }

  _tickShrink() {
    this.shrinkElapsedTicks += 1;
    const ratio = Math.min(1, this.shrinkElapsedTicks / this.shrinkTotalTicks);
    const eased = ratio * ratio * (3 - 2 * ratio);
    this.currentRadius = lerp(this.shrinkStartRadius, this.currentPhase.radius, eased);
    this.center = {
      x: lerp(this.shrinkStartCenter.x, this.shrinkTargetCenter.x, eased),
      y: this.config.MAP.center.y,
      z: lerp(this.shrinkStartCenter.z, this.shrinkTargetCenter.z, eased),
    };
    this.secondsRemaining = Math.max(
      0,
      Math.ceil((this.shrinkTotalTicks - this.shrinkElapsedTicks) / this.config.TICKS_PER_SECOND),
    );
    if (ratio < 1) return;

    this.currentRadius = this.currentPhase.radius;
    this.center = { ...this.shrinkTargetCenter };
    this.stage = this.phaseIndex >= this.runtimeSettings.getZonePhases().length - 1 ? "final" : "waiting";
    this.secondsRemaining = this.stage === "waiting" ? this.currentPhase.waitSeconds : 0;
    this.tickCounter = 0;
    world.sendMessage(
      this.stage === "final"
        ? `§c[BR] 最終安全エリア到達 / 半径 ${this.currentRadius}`
        : `§6[BR]§r 第${this.phaseIndex + 1}段階 縮小完了 / 半径 ${this.currentRadius} / 次まで ${this.secondsRemaining}秒`,
    );
  }

  _chooseTargetCenter(targetRadius) {
    if (!this.config.ZONE.moveCenter || this.phaseIndex <= 0) return { ...this.center };
    // 新しい円が現在の円からはみ出さない範囲だけ中心を動かす。
    const maxShift = Math.max(0, this.currentRadius - targetRadius) * 0.72;
    const angle = Math.random() * Math.PI * 2;
    const distance = Math.sqrt(Math.random()) * maxShift;
    return {
      x: this.center.x + Math.cos(angle) * distance,
      y: this.config.MAP.center.y,
      z: this.center.z + Math.sin(angle) * distance,
    };
  }
}
