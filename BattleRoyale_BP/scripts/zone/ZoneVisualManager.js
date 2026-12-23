import { MolangVariableMap } from "@minecraft/server";

const TAU = Math.PI * 2;

function createColor(red, green, blue) {
  const variables = new MolangVariableMap();
  variables.setColorRGB("variable.color", { red, green, blue });
  return variables;
}

export class ZoneVisualManager {
  constructor(config, playerManager, zoneManager) {
    this.config = config;
    this.playerManager = playerManager;
    this.zoneManager = zoneManager;
    this.tickCounter = 0;
    // MolangVariableMapはワールド初期化後に生成する。トップレベルの早期実行停止を防ぐ。
    this.red = undefined;
    this.darkRed = undefined;
  }

  tick() {
    if (!this.zoneManager.active || !this.zoneManager.currentPhase) return;
    this.tickCounter += 1;
    if (this.tickCounter < this.config.ZONE.visuals.intervalTicks) return;
    this.tickCounter = 0;
    this._ensureColors();

    for (const player of this.playerManager.getOnlineParticipants()) {
      const data = this.playerManager.getData(player.name);
      if (!data?.alive || player.dimension.id !== this.config.DIMENSION_ID) continue;
      this._renderForPlayer(player);
    }
  }

  reset() {
    this.tickCounter = 0;
  }

  _renderForPlayer(player) {
    const center = this.zoneManager.center;
    const radius = this.zoneManager.getCurrentRadius();
    const dx = player.location.x - center.x;
    const dz = player.location.z - center.z;
    const playerDistance = Math.sqrt(dx * dx + dz * dz);
    const boundaryDistance = Math.abs(playerDistance - radius);
    const visualConfig = this.config.ZONE.visuals;

    if (boundaryDistance <= visualConfig.visibleDistance) {
      const nearestAngle = playerDistance > 0.01 ? Math.atan2(dz, dx) : 0;
      const halfArc = Math.min(0.72, visualConfig.visibleDistance / Math.max(1, radius));
      const sampleCount = visualConfig.arcSamples;
      const wallBaseY = player.location.y < center.y - 4
        ? Math.floor(player.location.y) - 1
        : center.y;

      for (let sample = 0; sample < sampleCount; sample += 1) {
        const ratio = sampleCount <= 1 ? 0.5 : sample / (sampleCount - 1);
        const angle = nearestAngle - halfArc + halfArc * 2 * ratio;
        const x = center.x + Math.cos(angle) * radius;
        const z = center.z + Math.sin(angle) * radius;

        for (let yOffset = 1; yOffset <= visualConfig.wallHeight; yOffset += visualConfig.heightStep) {
          const location = { x, y: wallBaseY + yOffset, z };
          this._spawn(player, "minecraft:colored_flame_particle", location, this.red);
          if ((sample + yOffset) % 2 === 0) {
            this._spawn(player, "minecraft:basic_smoke_particle", { x, y: location.y + 0.35, z });
          }
        }
      }
    }

    if (playerDistance > radius) this._renderOutsideHaze(player);
  }

  _ensureColors() {
    if (this.red && this.darkRed) return;
    this.red = createColor(1, 0.025, 0.01);
    this.darkRed = createColor(0.42, 0.005, 0.005);
  }

  _renderOutsideHaze(player) {
    const amount = this.config.ZONE.visuals.outsideHazeParticles;
    const seed = this.tickCounter + player.location.x * 0.071 + player.location.z * 0.113;
    for (let index = 0; index < amount; index += 1) {
      const angle = (index / amount) * TAU + seed;
      const distance = 1.7 + (index % 4) * 0.85;
      const location = {
        x: player.location.x + Math.cos(angle) * distance,
        y: player.location.y + 0.25 + (index % 5) * 0.75,
        z: player.location.z + Math.sin(angle) * distance,
      };
      this._spawn(player, "minecraft:colored_flame_particle", location, index % 3 === 0 ? this.darkRed : this.red);
      if (index % 2 === 0) {
        this._spawn(player, "minecraft:basic_smoke_particle", {
          x: location.x,
          y: location.y + 0.45,
          z: location.z,
        });
      }
    }
  }

  _spawn(player, particleId, location, variables) {
    try {
      player.spawnParticle(particleId, location, variables);
    } catch {
      // チャンク切替中やリスポーン直後は、次の描画周期で再試行する。
    }
  }
}
