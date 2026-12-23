import { world } from "@minecraft/server";
import { contentError, contentLog } from "../utils.js";

const PROPERTY_ID = "br:time_settings";

const PRESETS = Object.freeze({
  quick: Object.freeze({
    countdownSeconds: 3,
    pvpGraceSeconds: 20,
    finishReturnSeconds: 8,
    zoneWaitSeconds: Object.freeze([120, 120, 90, 60, 0]),
    zoneShrinkSeconds: Object.freeze([0, 45, 45, 45, 45]),
    zoneDamageIntervalSeconds: 1,
    supplyFirstAfterSeconds: 90,
    supplyIntervalSeconds: 120,
    supplyMarkerDurationSeconds: 120,
    undergroundInitialDelaySeconds: 8,
    undergroundSpawnIntervalSeconds: 8,
    undergroundWarningSeconds: 1,
    undergroundPointCooldownSeconds: 20,
    undergroundEmptyCleanupSeconds: 10,
  }),
  long: Object.freeze({
    countdownSeconds: 10,
    pvpGraceSeconds: 60,
    finishReturnSeconds: 15,
    zoneWaitSeconds: Object.freeze([360, 300, 240, 180, 0]),
    zoneShrinkSeconds: Object.freeze([0, 90, 90, 90, 90]),
    zoneDamageIntervalSeconds: 1,
    supplyFirstAfterSeconds: 240,
    supplyIntervalSeconds: 300,
    supplyMarkerDurationSeconds: 180,
    undergroundInitialDelaySeconds: 20,
    undergroundSpawnIntervalSeconds: 12,
    undergroundWarningSeconds: 2,
    undergroundPointCooldownSeconds: 45,
    undergroundEmptyCleanupSeconds: 15,
  }),
});

function clampNumber(value, fallback, minimum, maximum) {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.min(maximum, Math.max(minimum, Math.round(number)));
}

function cloneValues(values) {
  return {
    ...values,
    zoneWaitSeconds: [...values.zoneWaitSeconds],
    zoneShrinkSeconds: [...values.zoneShrinkSeconds],
  };
}

export class RuntimeSettings {
  constructor(config) {
    this.config = config;
    this.defaults = this._createDefaults();
    this.values = cloneValues(this.defaults);
  }

  load() {
    try {
      const stored = world.getDynamicProperty(PROPERTY_ID);
      if (typeof stored === "string" && stored.length > 0) {
        this.values = this._sanitize(JSON.parse(stored));
        contentLog(`runtime time settings loaded / ${this.getCompactSummary()}`);
      } else {
        contentLog(`runtime time settings using defaults / ${this.getCompactSummary()}`);
      }
    } catch (error) {
      this.values = cloneValues(this.defaults);
      contentError("runtime time settings load failed; defaults restored", error);
    }
  }

  update(patch) {
    this.values = this._sanitize({ ...this.values, ...patch });
    this._save();
    contentLog(`runtime time settings updated / ${this.getCompactSummary()}`);
    return this.snapshot();
  }

  reset() {
    this.values = cloneValues(this.defaults);
    this._save();
    contentLog(`runtime time settings reset / ${this.getCompactSummary()}`);
    return this.snapshot();
  }

  applyPreset(presetId) {
    if (presetId === "standard") return this.reset();
    const preset = PRESETS[presetId];
    if (!preset) return undefined;
    this.values = this._sanitize(preset);
    this._save();
    contentLog(`runtime time preset applied / preset=${presetId} / ${this.getCompactSummary()}`);
    return this.snapshot();
  }

  snapshot() {
    return cloneValues(this.values);
  }

  getZonePhases() {
    return this.config.ZONE.phases.map((phase, index) => ({
      ...phase,
      waitSeconds: this.values.zoneWaitSeconds[index],
      shrinkSeconds: this.values.zoneShrinkSeconds[index],
    }));
  }

  getZoneDurationSeconds() {
    const phases = this.getZonePhases();
    return phases[0].waitSeconds
      + phases.slice(1).reduce((sum, phase) => sum + phase.waitSeconds + phase.shrinkSeconds, 0);
  }

  getCompactSummary() {
    return `countdown=${this.values.countdownSeconds}s pvp=${this.values.pvpGraceSeconds}s zone=${this.getZoneDurationSeconds()}s supply=${this.values.supplyFirstAfterSeconds}/${this.values.supplyIntervalSeconds}s underground=${this.values.undergroundInitialDelaySeconds}/${this.values.undergroundSpawnIntervalSeconds}s`;
  }

  getDisplayText() {
    const duration = this.getZoneDurationSeconds();
    const minutes = Math.floor(duration / 60);
    const seconds = duration % 60;
    return [
      `§fカウントダウン: §e${this.values.countdownSeconds}秒`,
      `§f対人戦禁止: §b${this.values.pvpGraceSeconds}秒`,
      `§f安全エリア最終到達: §6${minutes}分${String(seconds).padStart(2, "0")}秒`,
      `§f補給: §d初回${this.values.supplyFirstAfterSeconds}秒 / 間隔${this.values.supplyIntervalSeconds}秒`,
      `§f地下の敵: §2初回${this.values.undergroundInitialDelaySeconds}秒 / 間隔${this.values.undergroundSpawnIntervalSeconds}秒`,
      `§f終了後ロビー: §a${this.values.finishReturnSeconds}秒`,
    ].join("\n");
  }

  _createDefaults() {
    return this._sanitize({
      countdownSeconds: this.config.COUNTDOWN_SECONDS,
      pvpGraceSeconds: this.config.PVP_GRACE_SECONDS,
      finishReturnSeconds: this.config.FINISH_RETURN_SECONDS,
      zoneWaitSeconds: this.config.ZONE.phases.map((phase) => phase.waitSeconds),
      zoneShrinkSeconds: this.config.ZONE.phases.map((phase) => phase.shrinkSeconds),
      zoneDamageIntervalSeconds: Math.max(1, Math.round(this.config.ZONE.damageIntervalTicks / this.config.TICKS_PER_SECOND)),
      supplyFirstAfterSeconds: this.config.SUPPLY_DROP.firstAfterSeconds,
      supplyIntervalSeconds: this.config.SUPPLY_DROP.intervalSeconds,
      supplyMarkerDurationSeconds: this.config.SUPPLY_DROP.markerDurationSeconds,
      undergroundInitialDelaySeconds: Math.round(this.config.UNDERGROUND.initialSpawnDelayTicks / this.config.TICKS_PER_SECOND),
      undergroundSpawnIntervalSeconds: Math.round(this.config.UNDERGROUND.spawnIntervalTicks / this.config.TICKS_PER_SECOND),
      undergroundWarningSeconds: Math.max(1, Math.round(this.config.UNDERGROUND.spawnWarningTicks / this.config.TICKS_PER_SECOND)),
      undergroundPointCooldownSeconds: Math.round(this.config.UNDERGROUND.spawnPointCooldownTicks / this.config.TICKS_PER_SECOND),
      undergroundEmptyCleanupSeconds: Math.round(this.config.UNDERGROUND.despawnAfterEmptyTicks / this.config.TICKS_PER_SECOND),
    });
  }

  _sanitize(values) {
    const fallback = this.defaults ?? {
      countdownSeconds: 5,
      pvpGraceSeconds: 30,
      finishReturnSeconds: 10,
      zoneWaitSeconds: [210, 180, 150, 120, 0],
      zoneShrinkSeconds: [0, 70, 70, 65, 60],
      zoneDamageIntervalSeconds: 1,
      supplyFirstAfterSeconds: 150,
      supplyIntervalSeconds: 180,
      supplyMarkerDurationSeconds: 150,
      undergroundInitialDelaySeconds: 12,
      undergroundSpawnIntervalSeconds: 9,
      undergroundWarningSeconds: 2,
      undergroundPointCooldownSeconds: 30,
      undergroundEmptyCleanupSeconds: 10,
    };
    const sourceWaits = Array.isArray(values?.zoneWaitSeconds) ? values.zoneWaitSeconds : fallback.zoneWaitSeconds;
    const sourceShrinks = Array.isArray(values?.zoneShrinkSeconds) ? values.zoneShrinkSeconds : fallback.zoneShrinkSeconds;
    const zoneWaitSeconds = this.config.ZONE.phases.map((_, index) => (
      index === this.config.ZONE.phases.length - 1
        ? 0
        : clampNumber(sourceWaits[index], fallback.zoneWaitSeconds[index], 0, 900)
    ));
    const zoneShrinkSeconds = this.config.ZONE.phases.map((_, index) => (
      index === 0
        ? 0
        : clampNumber(sourceShrinks[index], fallback.zoneShrinkSeconds[index], 5, 300)
    ));
    return {
      countdownSeconds: clampNumber(values?.countdownSeconds, fallback.countdownSeconds, 1, 30),
      pvpGraceSeconds: clampNumber(values?.pvpGraceSeconds, fallback.pvpGraceSeconds, 0, 300),
      finishReturnSeconds: clampNumber(values?.finishReturnSeconds, fallback.finishReturnSeconds, 3, 60),
      zoneWaitSeconds,
      zoneShrinkSeconds,
      zoneDamageIntervalSeconds: clampNumber(values?.zoneDamageIntervalSeconds, fallback.zoneDamageIntervalSeconds, 1, 10),
      supplyFirstAfterSeconds: clampNumber(values?.supplyFirstAfterSeconds, fallback.supplyFirstAfterSeconds, 15, 900),
      supplyIntervalSeconds: clampNumber(values?.supplyIntervalSeconds, fallback.supplyIntervalSeconds, 30, 900),
      supplyMarkerDurationSeconds: clampNumber(values?.supplyMarkerDurationSeconds, fallback.supplyMarkerDurationSeconds, 30, 600),
      undergroundInitialDelaySeconds: clampNumber(values?.undergroundInitialDelaySeconds, fallback.undergroundInitialDelaySeconds, 0, 180),
      undergroundSpawnIntervalSeconds: clampNumber(values?.undergroundSpawnIntervalSeconds, fallback.undergroundSpawnIntervalSeconds, 3, 120),
      undergroundWarningSeconds: clampNumber(values?.undergroundWarningSeconds, fallback.undergroundWarningSeconds, 1, 10),
      undergroundPointCooldownSeconds: clampNumber(values?.undergroundPointCooldownSeconds, fallback.undergroundPointCooldownSeconds, 5, 180),
      undergroundEmptyCleanupSeconds: clampNumber(values?.undergroundEmptyCleanupSeconds, fallback.undergroundEmptyCleanupSeconds, 5, 180),
    };
  }

  _save() {
    try {
      world.setDynamicProperty(PROPERTY_ID, JSON.stringify(this.values));
    } catch (error) {
      contentError("runtime time settings save failed", error);
      throw error;
    }
  }
}
