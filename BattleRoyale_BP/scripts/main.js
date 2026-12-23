import { system, world } from "@minecraft/server";
import { CONFIG } from "./config.js";
import { DebugCommandManager } from "./admin/DebugCommandManager.js";
import { AdminControlManager } from "./admin/AdminControlManager.js";
import { StartCinematicManager } from "./camera/StartCinematicManager.js";
import { ProjectileWeaponManager } from "./combat/ProjectileWeaponManager.js";
import { SpecialWeaponManager } from "./combat/SpecialWeaponManager.js";
import { SupplyDropManager } from "./events/SupplyDropManager.js";
import { GameManager } from "./game/GameManager.js";
import { RuntimeSettings } from "./game/RuntimeSettings.js";
import { HudManager } from "./hud/HudManager.js";
import { NameTagManager } from "./hud/NameTagManager.js";
import { LobbyManager } from "./lobby/LobbyManager.js";
import { LootManager } from "./loot/LootManager.js";
import { MapGenerator } from "./map/MapGenerator.js";
import { TerrainManager } from "./map/TerrainManager.js";
import { PlayerManager } from "./player/PlayerManager.js";
import { ParticipationManager } from "./player/ParticipationManager.js";
import { ExplosionProtectionManager } from "./protection/ExplosionProtectionManager.js";
import { ShopManager } from "./shop/ShopManager.js";
import { MobBattleArenaManager } from "./test/MobBattleArenaManager.js";
import { UndergroundManager } from "./underground/UndergroundManager.js";
import { UndergroundVaultManager } from "./underground/UndergroundVaultManager.js";
import { ZoneManager } from "./zone/ZoneManager.js";
import { ZoneVisualManager } from "./zone/ZoneVisualManager.js";
import { contentError, contentLog } from "./utils.js";

contentLog("main.js loaded / version 1.11.2");

const runtimeSettings = new RuntimeSettings(CONFIG);
const playerManager = new PlayerManager(CONFIG, runtimeSettings);
const mapGenerator = new MapGenerator(CONFIG);
const startCinematicManager = new StartCinematicManager(CONFIG, mapGenerator);
const terrainManager = new TerrainManager(CONFIG, mapGenerator);
const lootManager = new LootManager(CONFIG, mapGenerator);
const zoneManager = new ZoneManager(CONFIG, playerManager, runtimeSettings);
const zoneVisualManager = new ZoneVisualManager(CONFIG, playerManager, zoneManager);
const undergroundVaultManager = new UndergroundVaultManager(CONFIG, mapGenerator, playerManager);
const mobBattleArenaManager = new MobBattleArenaManager(CONFIG);
const hudManager = new HudManager(CONFIG, playerManager, zoneManager, undergroundVaultManager, mobBattleArenaManager);
const nameTagManager = new NameTagManager(CONFIG);
const specialWeaponManager = new SpecialWeaponManager(CONFIG, playerManager);
const projectileWeaponManager = new ProjectileWeaponManager(CONFIG, playerManager);
const supplyDropManager = new SupplyDropManager(CONFIG, mapGenerator, lootManager, zoneManager, runtimeSettings);
const lobbyManager = new LobbyManager(CONFIG);
const shopManager = new ShopManager(CONFIG, playerManager, mapGenerator);
const undergroundManager = new UndergroundManager(CONFIG, playerManager, mapGenerator, runtimeSettings);

const gameManager = new GameManager(CONFIG, {
  playerManager,
  mapGenerator,
  terrainManager,
  lootManager,
  zoneManager,
  zoneVisualManager,
  hudManager,
  specialWeaponManager,
  projectileWeaponManager,
  supplyDropManager,
  lobbyManager,
  shopManager,
  undergroundManager,
  undergroundVaultManager,
  runtimeSettings,
  startCinematicManager,
  nameTagManager,
  mobBattleArenaManager,
});

const debugCommandManager = new DebugCommandManager(CONFIG, gameManager);
const adminControlManager = new AdminControlManager(CONFIG, gameManager, lobbyManager, mobBattleArenaManager);
const participationManager = new ParticipationManager(gameManager, playerManager, lobbyManager);
const explosionProtectionManager = new ExplosionProtectionManager(CONFIG);
try {
  gameManager.subscribeEvents();
  specialWeaponManager.subscribe();
  projectileWeaponManager.subscribe();
  undergroundManager.subscribe();
  undergroundVaultManager.subscribe();
  mobBattleArenaManager.subscribe();
  shopManager.subscribe();
  adminControlManager.subscribe();
  participationManager.subscribe();
  explosionProtectionManager.subscribe();
  debugCommandManager.subscribe();
  contentLog("event subscriptions completed");
} catch (error) {
  contentError("event subscription failed", error);
  throw error;
}

system.run(() => {
  contentLog("world-ready callback started");
  explosionProtectionManager.initialize();
  gameManager.initialize()
    .then(() => adminControlManager.initialize())
    .catch((error) => {
      contentError("initialization failed", error);
      world.sendMessage(`§c[BR] 初期化エラー: ${String(error)}`);
    });
});
system.runInterval(() => gameManager.tick(), 1);
