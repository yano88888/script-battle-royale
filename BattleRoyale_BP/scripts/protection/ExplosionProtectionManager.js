import { system, world } from "@minecraft/server";
import { contentError, contentLog } from "../utils.js";

export class ExplosionProtectionManager {
  constructor(config) {
    this.config = config;
  }

  subscribe() {
    world.beforeEvents.explosion.subscribe((event) => {
      try {
        if (event.dimension.id !== this.config.DIMENSION_ID) return;
        const impacted = event.getImpactedBlocks();
        const unprotected = impacted.filter((block) => !this._isProtected(block.location));
        const protectedCount = impacted.length - unprotected.length;
        if (protectedCount <= 0) return;

        // 爆発そのものとエンティティへの影響は残し、生成物に当たるブロックだけを除外する。
        event.setImpactedBlocks(unprotected);
        const source = event.source?.typeId ?? "不明";
        system.run(() => contentLog(
          `explosion blocks protected / source=${source} / protected=${protectedCount} / unprotected=${unprotected.length}`,
        ));
      } catch (error) {
        system.run(() => contentError("explosion protection failed", error));
      }
    });
    contentLog("explosion protection subscribed / arena+lobby blocks are protected");
  }

  initialize() {
    try {
      // クリーパーはイベント側でも保護するが、ゲームルールでも地形破壊を止めて二重化する。
      // TNTなどの爆発は上のsetImpactedBlocksで街・地下・ロビーだけを保護する。
      world.gameRules.mobGriefing = false;
      contentLog("creeper terrain damage disabled / mobGriefing=false");
    } catch (error) {
      contentError("creeper terrain protection initialization failed", error);
    }
  }

  _isProtected(location) {
    return this._isArenaLocation(location)
      || this._isLobbyLocation(location)
      || this._isTestArenaLocation(location);
  }

  _isArenaLocation(location) {
    const { center, halfSize, topY } = this.config.MAP;
    const bottomY = Math.min(center.y - 5, this.config.UNDERGROUND.floorY - 2);
    return location.x >= center.x - halfSize
      && location.x <= center.x + halfSize
      && location.z >= center.z - halfSize
      && location.z <= center.z + halfSize
      && location.y >= bottomY
      && location.y <= topY;
  }

  _isLobbyLocation(location) {
    const { platformCenter } = this.config.LOBBY;
    return location.x >= platformCenter.x - 14
      && location.x <= platformCenter.x + 14
      && location.z >= platformCenter.z - 12
      && location.z <= platformCenter.z + 12
      && location.y >= platformCenter.y - 2
      && location.y <= platformCenter.y + 10;
  }

  _isTestArenaLocation(location) {
    if (!this.config.MOB_TEST_ARENA.enabled) return false;
    const { center, halfSize, floorY } = this.config.MOB_TEST_ARENA;
    return location.x >= center.x - halfSize - 1
      && location.x <= center.x + halfSize + 1
      && location.z >= center.z - halfSize - 1
      && location.z <= center.z + halfSize + 1
      && location.y >= floorY - 2
      && location.y <= floorY + 10;
  }
}
