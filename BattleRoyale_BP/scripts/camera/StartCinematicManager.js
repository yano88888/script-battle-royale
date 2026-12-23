import { EasingType } from "@minecraft/server";
import { contentError, contentLog, sleepTicks } from "../utils.js";

export class StartCinematicManager {
  constructor(config, mapGenerator) {
    this.config = config;
    this.mapGenerator = mapGenerator;
    this.activePlayers = new Set();
  }

  async play(players, shouldContinue = () => true) {
    const settings = this.config.START_CINEMATIC;
    if (!settings?.enabled || players.length === 0) return;

    const { center, halfSize, topY } = this.config.MAP;
    const summary = this.mapGenerator.getGenerationSummary();
    const profile = this.mapGenerator.getGenerationProfile();
    const themeLine = profile?.theme?.name ?? "§6都市戦";
    const hotDistrictLine = profile?.hotDistrict?.name
      ? `§f物資密集: §e${profile.hotDistrict.name}`
      : "§f街を偵察中";
    const landmarkLine = profile?.landmarks?.length
      ? `§f目印: §b${profile.landmarks.map((entry) => entry.name).join("・")}`
      : "§e街を上空から連続飛行中…";
    const routeTicks = settings.firstShotTicks + settings.flyoverTicks + settings.plazaShotTicks;
    const sampleTicks = Math.max(1, settings.sampleTicks ?? 2);
    const route = [
      { x: center.x - halfSize + 24, y: topY + 14, z: center.z - halfSize + 28 },
      { x: center.x - 76, y: topY + 10, z: center.z - halfSize + 18 },
      { x: center.x + 54, y: topY + 8, z: center.z - halfSize + 24 },
      { x: center.x + halfSize - 24, y: topY + 12, z: center.z - 42 },
      { x: center.x + halfSize - 34, y: topY + 8, z: center.z + halfSize - 34 },
      { x: center.x + 42, y: topY - 2, z: center.z + halfSize - 28 },
      { x: center.x, y: center.y + 48, z: center.z + 82 },
      { x: center.x, y: center.y + 31, z: center.z - 48 },
    ];
    const facingLocation = { x: center.x, y: center.y + 8, z: center.z };

    contentLog(`start cinematic seamless route started / players=${players.length} / ticks=${routeTicks} / samples=${Math.ceil(routeTicks / sampleTicks)} / ${summary}`);
    try {
      for (const player of players) {
        try {
          player.camera.fade({
            fadeColor: { red: 0, green: 0, blue: 0 },
            fadeTime: { fadeInTime: 0.25, holdTime: 0.2, fadeOutTime: 0.35 },
          });
          player.camera.setCamera("minecraft:free", {
            location: route[0],
            facingLocation,
          });
          player.onScreenDisplay.setTitle("§6バトルロイヤル", {
            subtitle: `${themeLine}\n${hotDistrictLine}`,
            fadeInDuration: 5,
            stayDuration: Math.max(20, routeTicks - 15),
            fadeOutDuration: 10,
          });
          player.onScreenDisplay.setActionBar(landmarkLine);
          this.activePlayers.add(player);
        } catch (error) {
          contentError(`camera tour unavailable / player=${player.name}`, error);
        }
      }

      // 長いカメラ命令を地点ごとに連結すると、境界で停止や折れが発生する。
      // Catmull-Rom曲線を短い等時間サンプルへ分け、各サンプルを線形補間して
      // 最初から最後まで一度も静止しない1本の飛行経路として再生する。
      const frameCount = Math.max(1, Math.ceil(routeTicks / sampleTicks));
      let nextLoggedPercent = 25;
      for (let frame = 1; frame <= frameCount; frame += 1) {
        if (!shouldContinue()) return;
        const rawProgress = frame / frameCount;
        const continuousProgress = rawProgress * rawProgress * (3 - 2 * rawProgress);
        const location = this._sampleRoute(route, continuousProgress);
        this._movePlayers(location, facingLocation, sampleTicks);
        const percent = Math.round(rawProgress * 100);
        if (percent >= nextLoggedPercent) {
          contentLog(`seamless camera route checkpoint / progress=${nextLoggedPercent}% / activePlayers=${this.activePlayers.size}`);
          nextLoggedPercent += 25;
        }
        await sleepTicks(sampleTicks);
      }
    } finally {
      this.clear();
      contentLog("start cinematic completed or safely cleared");
    }
  }

  _sampleRoute(points, progress) {
    const segmentCount = points.length - 1;
    const scaled = Math.min(segmentCount, Math.max(0, progress) * segmentCount);
    const index = Math.min(segmentCount - 1, Math.floor(scaled));
    const localT = scaled - index;
    const p0 = points[Math.max(0, index - 1)];
    const p1 = points[index];
    const p2 = points[Math.min(points.length - 1, index + 1)];
    const p3 = points[Math.min(points.length - 1, index + 2)];
    return {
      x: this._catmullRom(p0.x, p1.x, p2.x, p3.x, localT),
      y: this._catmullRom(p0.y, p1.y, p2.y, p3.y, localT),
      z: this._catmullRom(p0.z, p1.z, p2.z, p3.z, localT),
    };
  }

  _catmullRom(p0, p1, p2, p3, t) {
    const t2 = t * t;
    const t3 = t2 * t;
    return 0.5 * (
      (2 * p1)
      + (-p0 + p2) * t
      + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2
      + (-p0 + 3 * p1 - 3 * p2 + p3) * t3
    );
  }

  _movePlayers(location, facingLocation, sampleTicks) {
    for (const player of [...this.activePlayers]) {
      try {
        player.camera.setCamera("minecraft:free", {
          location,
          facingLocation,
          easeOptions: {
            easeTime: Math.max(0.05, sampleTicks / this.config.TICKS_PER_SECOND),
            easeType: EasingType.Linear,
          },
        });
      } catch (error) {
        this.activePlayers.delete(player);
        contentError(`camera tour move failed / player=${player.name}`, error);
        try {
          player.camera.clear();
        } catch {
          // 切断済みなら何もしない。
        }
      }
    }
  }

  clear() {
    for (const player of this.activePlayers) {
      try {
        player.camera.clear();
      } catch {
        // 切断済み、またはカメラ非対応環境では通常視点のまま続行する。
      }
    }
    this.activePlayers.clear();
  }
}
