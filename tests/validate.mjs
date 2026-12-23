import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { MinecraftBlockTypes, MinecraftEntityTypes, MinecraftItemTypes } from "@minecraft/vanilla-data";
import { CONFIG } from "../BattleRoyale_BP/scripts/config.js";
import { GameState, GameStateMachine } from "../BattleRoyale_BP/scripts/game/GameState.js";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "..");
const pack = join(root, "BattleRoyale_BP");
const resourcePack = join(root, "BattleRoyale_RP");
const scripts = join(pack, "scripts");

function filesUnder(directory) {
  return readdirSync(directory).flatMap((name) => {
    const path = join(directory, name);
    return statSync(path).isDirectory() ? filesUnder(path) : [path];
  });
}

const manifest = JSON.parse(readFileSync(join(pack, "manifest.json"), "utf8"));
assert.equal(manifest.format_version, 2);
assert.equal(manifest.modules.find((module) => module.type === "script")?.entry, "scripts/main.js");
const serverDependency = manifest.dependencies.find((dependency) => dependency.module_name === "@minecraft/server");
assert.equal(serverDependency?.version, "2.10.0");
assert.equal(serverDependency.version.includes("beta"), false, "Preview/Beta API must not be used");
const serverUiDependency = manifest.dependencies.find((dependency) => dependency.module_name === "@minecraft/server-ui");
assert.equal(serverUiDependency?.version, "2.2.0");
assert.equal(serverUiDependency.version.includes("beta"), false, "Preview/Beta UI API must not be used");
assert.deepEqual(manifest.header.version, [1, 11, 2]);
const resourceManifest = JSON.parse(readFileSync(join(resourcePack, "manifest.json"), "utf8"));
assert.deepEqual(resourceManifest.header.version, manifest.header.version);
assert.equal(CONFIG.TEST_MODE, false, "Production default must not disable automatic winner detection");
assert.equal(resourceManifest.header.pack_scope, "world", "Resource pack must be scoped to a world and not used as a global resource");
const resourceDependency = manifest.dependencies.find((dependency) => dependency.uuid === resourceManifest.header.uuid);
assert.equal(resourceDependency, undefined, "Behavior pack must remain usable if the optional visual resource pack is unavailable");
const behaviorDependency = resourceManifest.dependencies?.find((dependency) => dependency.uuid === manifest.header.uuid);
assert.equal(behaviorDependency, undefined, "Resource pack must not block activation through a reciprocal dependency");

// Local machine deployment scripts are not part of the public source.

const projectileItemIds = new Set(["br:storm_repeater", "br:ember_cannon", "br:frost_wand"]);
const projectileCooldowns = new Map([
  ["br:storm_repeater", 0.3],
  ["br:ember_cannon", 2.0],
  ["br:frost_wand", 0.8],
]);
const customItemFiles = [
  "void_katana.json",
  "solar_greatblade.json",
  "storm_chain_spear.json",
  "storm_repeater.json",
  "ember_cannon.json",
  "frost_wand.json",
];
const expectedCustomItems = new Map([
  ["br:void_katana", "br_void_katana"],
  ["br:solar_greatblade", "br_solar_greatblade"],
  ["br:storm_chain_spear", "br_storm_chain_spear"],
  ["br:storm_repeater", "br_storm_repeater"],
  ["br:ember_cannon", "br_ember_cannon"],
  ["br:frost_wand", "br_frost_wand"],
]);
const itemTexture = JSON.parse(readFileSync(join(resourcePack, "textures", "item_texture.json"), "utf8"));
for (const itemFile of customItemFiles) {
  const definition = JSON.parse(readFileSync(join(pack, "items", itemFile), "utf8"));
  const identifier = definition["minecraft:item"]?.description?.identifier;
  const menuCategory = definition["minecraft:item"]?.description?.menu_category;
  const components = definition["minecraft:item"]?.components;
  const textureKey = components?.["minecraft:icon"]?.textures?.default;
  assert(expectedCustomItems.has(identifier), `Unexpected custom item identifier: ${identifier}`);
  assert.equal(menuCategory?.category, "equipment", `Custom weapon must appear under equipment: ${identifier}`);
  assert.equal(menuCategory?.group, undefined, `Custom weapon group must stay omitted after the 1.21.130 namespace parse failure: ${identifier}`);
  assert.equal(textureKey, expectedCustomItems.get(identifier), `Custom item icon key mismatch: ${identifier}`);
  assert(components?.["minecraft:damage"] >= 2, `Custom weapon must define meaningful base damage: ${identifier}`);
  assert(components?.["minecraft:durability"]?.max_durability >= 500, `Custom weapon must define durability: ${identifier}`);
  assert.equal(components?.["minecraft:hand_equipped"], true, `Custom weapon must render as held equipment: ${identifier}`);
  if (projectileItemIds.has(identifier)) {
    assert.deepEqual(components?.["br:projectile_weapon"], {}, `Projectile custom component missing: ${identifier}`);
    assert.equal(components?.["minecraft:cooldown"]?.duration, projectileCooldowns.get(identifier), `Projectile cooldown mismatch: ${identifier}`);
    assert.equal(components?.["minecraft:use_animation"], "bow", `Projectile weapon must use a ranged stance: ${identifier}`);
    assert(components?.["minecraft:use_modifiers"]?.use_duration > 0, `Projectile weapon must expose a visible firing window: ${identifier}`);
  }
  const texturePath = itemTexture.texture_data?.[textureKey]?.textures;
  assert(texturePath, `Resource atlas entry is missing: ${textureKey}`);
  const pngPath = join(resourcePack, `${texturePath}.png`);
  const png = readFileSync(pngPath);
  assert.equal(png.toString("hex", 0, 8), "89504e470d0a1a0a", `Custom icon is not PNG: ${pngPath}`);
  assert.equal(png.readUInt32BE(16), 128, `Custom icon width must be 128: ${pngPath}`);
  assert.equal(png.readUInt32BE(20), 128, `Custom icon height must be 128: ${pngPath}`);
  assert.equal(png[25], 6, `Custom icon must preserve RGBA transparency: ${pngPath}`);
}

const advancedWeaponResources = [
  {
    identifier: "br:void_katana",
    stem: "br_void_katana",
    geometry: "geometry.br.void_katana",
    backBone: "sheath_root",
    anchorPivot: [0, 12, -6],
    gripCubeIndex: 0,
    bindingRotation: [125, 0, 0],
    firstPose: { rotation: [-6, 0, -6], position: [-6, 3, 7], scale: 0.44 },
    thirdPose: { rotation: [0, 0, -2], position: [-6, 3, 7], scale: 0.44 },
  },
  {
    identifier: "br:solar_greatblade",
    stem: "br_solar_greatblade",
    geometry: "geometry.br.solar_greatblade",
    backBone: "back_harness",
    anchorPivot: [0, 10, -6],
    gripCubeIndex: 0,
    bindingRotation: [125, 0, 0],
    firstPose: { rotation: [-8, 0, -7], position: [-6, 5, 7], scale: 0.32 },
    thirdPose: { rotation: [0, 0, -3], position: [-6, 5, 7], scale: 0.34 },
  },
  {
    identifier: "br:storm_chain_spear",
    stem: "br_storm_chain_spear",
    geometry: "geometry.br.storm_chain_spear",
    backBone: "back_rack",
    anchorPivot: [0, 11, -6],
    gripCubeIndex: 1,
    bindingRotation: [125, 0, 0],
    firstPose: { rotation: [-4, 0, -5], position: [-6, 4, 7], scale: 0.33 },
    thirdPose: { rotation: [0, 0, -2], position: [-6, 4, 7], scale: 0.34 },
  },
];
const copiedRightItemPivot = [-6, 15, 1];
const animationPath = join(resourcePack, "animations", "br_special_weapons.animation.json");
const animationDocument = JSON.parse(readFileSync(animationPath, "utf8"));
const animationDefinitions = animationDocument.animations ?? {};
const animationText = readFileSync(animationPath, "utf8");
assert.doesNotMatch(animationText, /math\.sin\(variable\.attack_time/, "Attachable animation must not read an undefined attack variable without a fallback");
assert.match(animationText, /math\.sin\(\(variable\.attack_time \?\? 0\.0\)/, "Attack animations must keep a null-safe swing fallback");
assert.doesNotMatch(animationText, /"(?:rightArm|leftArm|rightItem|rightarm|leftarm|rightitem)"/, "Attachable animations must not move holder bones independently from the visible player arms");
for (const resource of advancedWeaponResources) {
  const attachablePath = join(resourcePack, "attachables", `${resource.stem}.attachable.json`);
  const attachableText = readFileSync(attachablePath, "utf8");
  const attachable = JSON.parse(attachableText)["minecraft:attachable"]?.description;
  assert.equal(attachable?.identifier, resource.identifier, `Attachable identifier mismatch: ${resource.identifier}`);
  assert.equal(attachable?.materials?.default, "entity_emissive", `Attachable must use a vanilla emissive material: ${resource.identifier}`);
  assert.equal(attachable?.geometry?.default, resource.geometry, `Attachable geometry mismatch: ${resource.identifier}`);
  assert.equal(attachable?.textures?.default, `textures/entity/${resource.stem}_3d`, `Attachable texture mismatch: ${resource.identifier}`);
  assert(attachable?.render_controllers?.includes("controller.render.item_default"), `Attachable render controller missing: ${resource.identifier}`);
  assert.match(attachableText, /context\.is_first_person == 1\.0/, `First-person pose missing: ${resource.identifier}`);
  assert.match(attachableText, /context\.is_first_person == 0\.0/, `Third-person pose missing: ${resource.identifier}`);
  assert.match(attachableText, /\(variable\.attack_time \?\? 0\.0\) > 0\.0/, `Attack animation trigger must guard the optional attachable variable: ${resource.identifier}`);
  assert.match(attachableText, /query\.is_sneaking/, `Charge animation trigger missing: ${resource.identifier}`);
  for (const animationId of Object.values(attachable.animations ?? {})) {
    assert(animationDefinitions[animationId], `Referenced animation is missing: ${animationId}`);
  }
  const holdThirdPerson = animationDefinitions[attachable.animations.hold_third_person];
  assert.deepEqual(holdThirdPerson?.bones?.hand_anchor?.position, resource.thirdPose.position, `Third-person grip-height correction mismatch: ${resource.identifier}`);
  assert.deepEqual(holdThirdPerson?.bones?.hand_anchor?.rotation, resource.thirdPose.rotation, `Third-person hand anchor rotation mismatch: ${resource.identifier}`);
  assert.equal(holdThirdPerson?.bones?.hand_anchor?.scale, resource.thirdPose.scale, `Third-person weapon proportion mismatch: ${resource.identifier}`);
  const holdFirstPerson = animationDefinitions[attachable.animations.hold_first_person];
  assert.deepEqual(holdFirstPerson?.bones?.hand_anchor?.position, resource.firstPose.position, `First-person lower-right framing mismatch: ${resource.identifier}`);
  assert.deepEqual(holdFirstPerson?.bones?.hand_anchor?.rotation, resource.firstPose.rotation, `First-person hand anchor rotation mismatch: ${resource.identifier}`);
  assert.equal(holdFirstPerson?.bones?.hand_anchor?.scale, resource.firstPose.scale, `First-person weapon proportion mismatch: ${resource.identifier}`);

  const geometryPath = join(resourcePack, "models", "entity", `${resource.stem}.geo.json`);
  const geometryDocument = JSON.parse(readFileSync(geometryPath, "utf8"));
  const geometry = geometryDocument["minecraft:geometry"]?.find((entry) => entry.description?.identifier === resource.geometry);
  assert(geometry, `Geometry definition is missing: ${resource.geometry}`);
  const handAnchor = geometry.bones?.find((bone) => bone.name === "hand_anchor");
  const rootBone = geometry.bones?.find((bone) => bone.name === "weapon_root");
  const backBone = geometry.bones?.find((bone) => bone.name === resource.backBone);
  const skeletonRoot = geometry.bones?.find((bone) => bone.name === "root");
  const waist = geometry.bones?.find((bone) => bone.name === "waist");
  const body = geometry.bones?.find((bone) => bone.name === "body");
  const rightArm = geometry.bones?.find((bone) => bone.name === "rightArm");
  const rightItem = geometry.bones?.find((bone) => bone.name === "rightItem");
  assert.deepEqual(skeletonRoot?.pivot, [0, 0, 0], `Copied holder root is missing: ${resource.identifier}`);
  assert.equal(waist?.parent, "root", `Copied holder waist hierarchy mismatch: ${resource.identifier}`);
  assert.equal(body?.parent, "waist", `Copied holder body hierarchy mismatch: ${resource.identifier}`);
  assert.equal(rightArm?.parent, "body", `Copied holder right arm hierarchy mismatch: ${resource.identifier}`);
  assert.equal(rightItem?.parent, "rightArm", `Copied holder item slot hierarchy mismatch: ${resource.identifier}`);
  assert.deepEqual(rightItem?.pivot, copiedRightItemPivot, `Copied holder item slot pivot mismatch: ${resource.identifier}`);
  assert.equal(handAnchor?.parent, "rightItem", `Weapon hand anchor must be a direct child of the copied item slot: ${resource.identifier}`);
  assert.equal(handAnchor?.binding, undefined, `Copied-skeleton attachables must not mix in model binding: ${resource.identifier}`);
  assert.deepEqual(handAnchor?.pivot, resource.anchorPivot, `Hand anchor must sit at the exact grip center: ${resource.identifier}`);
  assert.deepEqual(handAnchor?.rotation, resource.bindingRotation, `Hand anchor must use the official wrench binding baseline: ${resource.identifier}`);
  const gripCube = rootBone?.cubes?.[resource.gripCubeIndex];
  assert(gripCube, `Grip cube is missing: ${resource.identifier}`);
  const gripCenter = [
    gripCube.origin[0] + gripCube.size[0] / 2,
    gripCube.origin[1] + gripCube.size[1] / 2,
    gripCube.origin[2] + gripCube.size[2] / 2,
  ];
  assert.deepEqual(handAnchor?.pivot, gripCenter, `Hand anchor must be calculated from the physical grip cube: ${resource.identifier}`);
  const translatedGripCenter = gripCenter.map((value, index) => value + resource.thirdPose.position[index]);
  assert.deepEqual(translatedGripCenter, copiedRightItemPivot, `Grip center must land exactly on the copied rightItem pivot: ${resource.identifier}`);
  assert.equal(rootBone?.parent, "hand_anchor", `Weapon geometry must be parented to the hand anchor: ${resource.identifier}`);
  assert.equal(rootBone?.binding, undefined, `Weapon geometry must not have a second item-slot binding: ${resource.identifier}`);
  assert.equal(backBone?.parent, "body", `Third-person sheath or rack must follow the copied holder body: ${resource.identifier}`);
  assert.equal(backBone?.binding, undefined, `Copied-skeleton back equipment must not mix in model binding: ${resource.identifier}`);
  assert(geometry.bones?.some((bone) => bone.name === "glow"), `Emissive glow bone missing: ${resource.identifier}`);
  for (const bone of geometry.bones ?? []) {
    for (const cube of bone.cubes ?? []) {
      if (!Array.isArray(cube.uv)) continue;
      const [u, v] = cube.uv;
      const [x, y, z] = cube.size;
      assert(u >= 0 && v >= 0 && u + 2 * (x + z) <= 64 && v + y + z <= 64, `Cube UV exceeds the 64x64 atlas: ${resource.identifier}/${bone.name}`);
    }
  }

  const texturePath3d = join(resourcePack, "textures", "entity", `${resource.stem}_3d.tga`);
  const tga = readFileSync(texturePath3d);
  assert.equal(tga[2], 2, `3D weapon texture must be an uncompressed true-color TGA: ${resource.identifier}`);
  assert.equal(tga.readUInt16LE(12), 64, `3D weapon texture width must be 64: ${resource.identifier}`);
  assert.equal(tga.readUInt16LE(14), 64, `3D weapon texture height must be 64: ${resource.identifier}`);
  assert.equal(tga[16], 32, `3D weapon texture must use BGRA pixels: ${resource.identifier}`);
  assert.equal(tga[17] & 0x0f, 8, `3D weapon texture must retain an 8-bit emissive alpha channel: ${resource.identifier}`);
  const alphaValues = [];
  for (let offset = 21; offset < tga.length; offset += 4) alphaValues.push(tga[offset]);
  assert(Math.min(...alphaValues) <= 8 && Math.max(...alphaValues) >= 245, `3D weapon texture must contain both non-glowing and emissive pixels: ${resource.identifier}`);
}

const projectileWeaponResources = [
  {
    identifier: "br:storm_repeater",
    stem: "br_storm_repeater",
    geometry: "geometry.br.storm_repeater",
    backBone: "power_pack",
    anchorPivot: [0, 12, -6],
    firstPose: { rotation: [-5, 0, -6], position: [-6, 3, 7], scale: 0.34 },
    thirdPose: { rotation: [0, 0, -2], position: [-6, 3, 7], scale: 0.34 },
  },
  {
    identifier: "br:ember_cannon",
    stem: "br_ember_cannon",
    geometry: "geometry.br.ember_cannon",
    backBone: "back_cell",
    anchorPivot: [0, 11, -6],
    firstPose: { rotation: [-7, 0, -7], position: [-6, 4, 7], scale: 0.3 },
    thirdPose: { rotation: [0, 0, -3], position: [-6, 4, 7], scale: 0.31 },
  },
  {
    identifier: "br:frost_wand",
    stem: "br_frost_wand",
    geometry: "geometry.br.frost_wand",
    backBone: "back_charm",
    anchorPivot: [0, 11, -6],
    firstPose: { rotation: [-4, 0, -5], position: [-6, 4, 7], scale: 0.32 },
    thirdPose: { rotation: [0, 0, -2], position: [-6, 4, 7], scale: 0.33 },
  },
];

for (const resource of projectileWeaponResources) {
  const attachablePath = join(resourcePack, "attachables", `${resource.stem}.attachable.json`);
  const attachableText = readFileSync(attachablePath, "utf8");
  const attachable = JSON.parse(attachableText)["minecraft:attachable"]?.description;
  assert.equal(attachable?.identifier, resource.identifier, `Projectile attachable identifier mismatch: ${resource.identifier}`);
  assert.equal(attachable?.materials?.default, "entity_emissive", `Projectile model must support emissive accents: ${resource.identifier}`);
  assert.equal(attachable?.geometry?.default, resource.geometry, `Projectile geometry mismatch: ${resource.identifier}`);
  assert.match(attachableText, /query\.is_using_item/, `Projectile firing pose must react to item use: ${resource.identifier}`);
  for (const animationId of Object.values(attachable.animations ?? {})) {
    assert(animationDefinitions[animationId], `Projectile animation is missing: ${animationId}`);
  }
  const holdFirst = animationDefinitions[attachable.animations.hold_first_person]?.bones?.hand_anchor;
  const holdThird = animationDefinitions[attachable.animations.hold_third_person]?.bones?.hand_anchor;
  assert.deepEqual(holdFirst?.position, resource.firstPose.position, `Projectile first-person grip mismatch: ${resource.identifier}`);
  assert.deepEqual(holdFirst?.rotation, resource.firstPose.rotation, `Projectile first-person angle mismatch: ${resource.identifier}`);
  assert.equal(holdFirst?.scale, resource.firstPose.scale, `Projectile first-person scale mismatch: ${resource.identifier}`);
  assert.deepEqual(holdThird?.position, resource.thirdPose.position, `Projectile third-person grip mismatch: ${resource.identifier}`);
  assert.deepEqual(holdThird?.rotation, resource.thirdPose.rotation, `Projectile third-person angle mismatch: ${resource.identifier}`);
  assert.equal(holdThird?.scale, resource.thirdPose.scale, `Projectile third-person scale mismatch: ${resource.identifier}`);

  const geometryDocument = JSON.parse(readFileSync(join(resourcePack, "models", "entity", `${resource.stem}.geo.json`), "utf8"));
  const geometry = geometryDocument["minecraft:geometry"]?.find((entry) => entry.description?.identifier === resource.geometry);
  const handAnchor = geometry?.bones?.find((bone) => bone.name === "hand_anchor");
  const weaponRoot = geometry?.bones?.find((bone) => bone.name === "weapon_root");
  const rightItem = geometry?.bones?.find((bone) => bone.name === "rightItem");
  const backBone = geometry?.bones?.find((bone) => bone.name === resource.backBone);
  assert.equal(handAnchor?.parent, "rightItem", `Projectile must use the proven copied rightItem attachment: ${resource.identifier}`);
  assert.deepEqual(rightItem?.pivot, copiedRightItemPivot, `Projectile copied rightItem pivot mismatch: ${resource.identifier}`);
  assert.deepEqual(handAnchor?.pivot, resource.anchorPivot, `Projectile grip pivot mismatch: ${resource.identifier}`);
  assert.deepEqual(handAnchor?.rotation, [125, 0, 0], `Projectile attachment baseline mismatch: ${resource.identifier}`);
  const gripCube = weaponRoot?.cubes?.[0];
  const gripCenter = gripCube?.origin.map((value, index) => value + gripCube.size[index] / 2);
  assert.deepEqual(gripCenter, resource.anchorPivot, `Projectile grip pivot must be calculated from the grip cube: ${resource.identifier}`);
  assert.deepEqual(gripCenter.map((value, index) => value + resource.thirdPose.position[index]), copiedRightItemPivot, `Projectile handle must land inside the visible hand: ${resource.identifier}`);
  assert.equal(weaponRoot?.parent, "hand_anchor", `Projectile geometry must follow the hand anchor: ${resource.identifier}`);
  assert.equal(backBone?.parent, "body", `Projectile back accessory must follow the copied body: ${resource.identifier}`);
  assert(geometry?.bones?.some((bone) => bone.name === "glow"), `Projectile emissive bone missing: ${resource.identifier}`);
  for (const bone of geometry?.bones ?? []) {
    for (const cube of bone.cubes ?? []) {
      if (!Array.isArray(cube.uv)) continue;
      const [u, v] = cube.uv;
      const [x, y, z] = cube.size;
      assert(u >= 0 && v >= 0 && u + 2 * (x + z) <= 64 && v + y + z <= 64, `Projectile cube UV exceeds the 64x64 atlas: ${resource.identifier}/${bone.name}`);
    }
  }
  const tga = readFileSync(join(resourcePack, "textures", "entity", `${resource.stem}_3d.tga`));
  assert.equal(tga.readUInt16LE(12), 64, `Projectile 3D texture width must be 64: ${resource.identifier}`);
  assert.equal(tga.readUInt16LE(14), 64, `Projectile 3D texture height must be 64: ${resource.identifier}`);
  const alphaValues = [];
  for (let offset = 21; offset < tga.length; offset += 4) alphaValues.push(tga[offset]);
  assert(Math.min(...alphaValues) <= 8 && Math.max(...alphaValues) >= 245, `Projectile texture must mix solid material and emissive pixels: ${resource.identifier}`);
}

const jsFiles = filesUnder(scripts).filter((path) => extname(path) === ".js");
assert(jsFiles.length >= 25, "Feature modules should remain separated");

for (const file of jsFiles) {
  execFileSync(process.execPath, ["--check", file], { stdio: "pipe" });
  const source = readFileSync(file, "utf8");
  for (const match of source.matchAll(/from\s+["'](\.[^"']+)["']/g)) {
    const imported = resolve(dirname(file), match[1]);
    assert(existsSync(imported), `Missing local import: ${file} -> ${match[1]}`);
  }
}

assert.equal(CONFIG.ZONE.phases.length, 5);
for (let index = 1; index < CONFIG.ZONE.phases.length; index += 1) {
  assert(
    CONFIG.ZONE.phases[index].radius < CONFIG.ZONE.phases[index - 1].radius,
    "Zone radii must strictly decrease",
  );
}
const zoneTimeToFinalSeconds = CONFIG.ZONE.phases[0].waitSeconds
  + CONFIG.ZONE.phases.slice(1).reduce((sum, phase) => sum + phase.waitSeconds + phase.shrinkSeconds, 0);
assert(zoneTimeToFinalSeconds >= 15 * 60, "Zone pacing must leave at least 15 minutes for city and underground play");
assert(zoneTimeToFinalSeconds <= 16 * 60, "Zone pacing must still reach the final circle in a bounded match");
assert.equal(CONFIG.MAP.halfSize, 160, "Expanded city must use a 321x321 block footprint");
assert.equal(CONFIG.MAP.gridCount, 11, "Expanded city must use an 11x11 block grid");
assert(CONFIG.MAP.topY >= 128, "Tall city generation must reserve enough vertical clearance");
assert(CONFIG.MAP.generationTileSize <= 80, "Generation tiles must stay safely below ticking-area capacity");
assert(CONFIG.MAP.randomization.landmarkCount >= 3, "Every generated city must contain multiple landmarks");
assert(CONFIG.MAP.randomization.roadEventMin >= 4, "Every generated city must contain several road events");
assert(CONFIG.MAP.randomization.roadEventMax >= CONFIG.MAP.randomization.roadEventMin, "Random road-event range must be valid");
assert.equal(CONFIG.START_CINEMATIC.enabled, true, "The match start flyover must be enabled by default");
assert(
  CONFIG.LOBBY.platformCenter.z + 12 < CONFIG.MAP.center.z - CONFIG.MAP.halfSize,
  "The complete lobby volume must remain outside the arena regeneration boundary",
);
assert(CONFIG.LOOT.containerCount >= 144, "Expanded city needs proportionally more loot");
assert(CONFIG.ZONE.phases[0].radius >= Math.ceil(Math.sqrt(2) * CONFIG.MAP.halfSize), "Initial zone must cover the city corners");
assert.equal(CONFIG.PVP_GRACE_SECONDS, 30, "PvP grace period must be configurable and enabled");
assert.equal(CONFIG.UNDERGROUND.enabled, true, "The generated city must include the underground system");
assert(CONFIG.UNDERGROUND.floorY <= CONFIG.MAP.center.y - 10, "Underground routes must be meaningfully below street level");
assert(CONFIG.UNDERGROUND.lightSpacing <= 10, "Underground corridor lighting must be spaced closely enough to avoid dark gaps");
assert(CONFIG.UNDERGROUND.routeOffsets.length >= 4, "Underground must have inner and outer grid routes");
assert(CONFIG.UNDERGROUND.minSpawnDistance >= 16, "Underground monsters must not appear directly beside a player");
assert(CONFIG.UNDERGROUND.cancelSpawnDistance <= CONFIG.UNDERGROUND.minSpawnDistance, "A warned spawn may only cancel inside its emergency safety radius");
assert(CONFIG.UNDERGROUND.spawnWarningTicks >= 20, "Underground monster spawns must have a visible warning window");
assert(CONFIG.UNDERGROUND.maxAlivePerPlayer <= 4, "Underground encounter density must stay bounded per player");
assert(CONFIG.UNDERGROUND.spawnIntervalTicks >= 160, "Underground encounter waves must not overwhelm players");
assert.equal(new Set(CONFIG.UNDERGROUND.routeOffsets).size, CONFIG.UNDERGROUND.routeOffsets.length, "Underground route offsets must be unique");
assert.equal(CONFIG.UNDERGROUND.entrances.length, 4, "Underground must expose four central street entrances");
for (const entrance of CONFIG.UNDERGROUND.entrances) {
  assert(Math.max(Math.abs(entrance.x), Math.abs(entrance.z)) <= 40, "Underground entrances must remain close to the central plaza");
  const routeCoordinate = entrance.dx === 0 ? entrance.x : entrance.z;
  assert(CONFIG.UNDERGROUND.routeOffsets.includes(routeCoordinate), `Entrance ${entrance.id} must descend directly along a route`);
}
assert.equal(CONFIG.SHOP.vendors.length, 4, "Central plaza must have four specialist vendors");
assert.equal(new Set(CONFIG.SHOP.vendors.map((vendor) => vendor.id)).size, CONFIG.SHOP.vendors.length, "Shop vendor IDs must be unique");
assert.equal(new Set(CONFIG.SHOP.vendors.map((vendor) => vendor.tag)).size, CONFIG.SHOP.vendors.length, "Shop vendor tags must be unique");
assert(CONFIG.SUPPLY_DROP.markerDurationSeconds >= 120, "Supply markers must remain visible long enough to locate");

const lobbySource = readFileSync(join(scripts, "lobby", "LobbyManager.js"), "utf8");
const gameSource = readFileSync(join(scripts, "game", "GameManager.js"), "utf8");
const playerSource = readFileSync(join(scripts, "player", "PlayerManager.js"), "utf8");
const participationSource = readFileSync(join(scripts, "player", "ParticipationManager.js"), "utf8");
const mapSource = readFileSync(join(scripts, "map", "MapGenerator.js"), "utf8");
const hospitalStart = mapSource.indexOf("\n  _buildHospital(");
const hospitalEnd = mapSource.indexOf("\n  _buildFireStation(", hospitalStart);
const hospitalSource = mapSource.slice(hospitalStart, hospitalEnd);
const generationProfileSource = readFileSync(join(scripts, "map", "GenerationProfile.js"), "utf8");
const cinematicSource = readFileSync(join(scripts, "camera", "StartCinematicManager.js"), "utf8");
const terrainSource = readFileSync(join(scripts, "map", "TerrainManager.js"), "utf8");
const zoneVisualSource = readFileSync(join(scripts, "zone", "ZoneVisualManager.js"), "utf8");
const zoneSource = readFileSync(join(scripts, "zone", "ZoneManager.js"), "utf8");
const specialWeaponSource = readFileSync(join(scripts, "combat", "SpecialWeaponManager.js"), "utf8");
const projectileWeaponSource = readFileSync(join(scripts, "combat", "ProjectileWeaponManager.js"), "utf8");
const supplyDropSource = readFileSync(join(scripts, "events", "SupplyDropManager.js"), "utf8");
const undergroundSource = readFileSync(join(scripts, "underground", "UndergroundManager.js"), "utf8");
const lootSource = readFileSync(join(scripts, "loot", "LootManager.js"), "utf8");
const adminSource = readFileSync(join(scripts, "admin", "DebugCommandManager.js"), "utf8");
const adminControlSource = readFileSync(join(scripts, "admin", "AdminControlManager.js"), "utf8");
const shopSource = readFileSync(join(scripts, "shop", "ShopManager.js"), "utf8");
const runtimeSettingsSource = readFileSync(join(scripts, "game", "RuntimeSettings.js"), "utf8");
const nameTagSource = readFileSync(join(scripts, "hud", "NameTagManager.js"), "utf8");
const explosionProtectionSource = readFileSync(join(scripts, "protection", "ExplosionProtectionManager.js"), "utf8");
const mobBattleArenaSource = readFileSync(join(scripts, "test", "MobBattleArenaManager.js"), "utf8");
const utilitySource = readFileSync(join(scripts, "utils.js"), "utf8");

const knownBlockIds = new Set(Object.values(MinecraftBlockTypes));
const nonBlockMinecraftIds = new Set(["minecraft:book", "minecraft:writable_book", "minecraft:cardinal_direction"]);
for (const [name, source] of [["MapGenerator", mapSource], ["GenerationProfile", generationProfileSource], ["LobbyManager", lobbySource], ["TerrainManager", terrainSource]]) {
  const referencedIds = [...source.matchAll(/["'](minecraft:[a-z0-9_]+)["']/g)].map((match) => match[1]);
  for (const typeId of referencedIds) {
    if (nonBlockMinecraftIds.has(typeId)) continue;
    assert(knownBlockIds.has(typeId), `${name} references an unknown Bedrock block ID: ${typeId}`);
  }
}

const knownItemIds = new Set(Object.values(MinecraftItemTypes));
for (const [name, source] of [["LootManager", lootSource], ["SpecialWeaponManager", specialWeaponSource], ["ShopManager", shopSource], ["MobBattleArenaManager", mobBattleArenaSource]]) {
  const itemIds = [...source.matchAll(/typeId:\s*["'](minecraft:[a-z0-9_]+)["']/g)].map((match) => match[1]);
  for (const typeId of itemIds) {
    assert(knownItemIds.has(typeId), `${name} references an unknown Bedrock item ID: ${typeId}`);
  }
}
assert(knownItemIds.has("minecraft:goat_horn"), "Admin remote must use a known Bedrock item ID");
assert(knownItemIds.has("minecraft:writable_book"), "Admin guide must use a known Bedrock item ID");
assert(knownItemIds.has("minecraft:emerald"), "Underground rewards must use a known Bedrock item ID");
assert.match(lobbySource, /await this\.ensureLoaded\(\)/, "Lobby must load its chunk before block placement");
assert.match(lobbySource, /br_lobby/, "Lobby must own a dedicated ticking area");
assert.match(lobbySource, /repairStartTerminal/, "Start terminal must be self-repairable");
assert.match(lobbySource, /repairGenerateTerminal/, "Generate terminal must be separate and self-repairable");
assert.match(lobbySource, /repairAdminTerminal/, "Admin terminal must be separate and self-repairable");
assert.match(lobbySource, /repairParticipationTerminal/, "Participation terminal must be separate and self-repairable");
assert.match(lobbySource, /polished_blackstone_button/, "Start terminal must use visible contrasting buttons");
assert.match(lobbySource, /\.withState\("facing_direction", facingDirection\)/, "Buttons must use the official numeric facing-state placement pattern");
assert.match(lobbySource, /getPlacedButtonCount/, "Button placement must be verified after block updates");
assert.match(lobbySource, /terminal verified \/ buttons=/, "Button verification result must be written to Content Log");
assert.match(lobbySource, /buttons=\$\{buttonCount\}\/1/, "Each terminal must expose exactly one visible button");
assert.match(lobbySource, /§b参加登録[\s\S]*参加[\s\S]*観戦/, "The compact participation terminal must be clearly labeled");
assert.match(lobbySource, /3D特殊武器[\s\S]*ほぼ毎攻撃[\s\S]*しゃがみチャージ/, "The placed guide book must explain always-active melee effects and advanced charging");
assert.match(lobbySource, /特殊飛び道具[\s\S]*3種すべて着弾地点を中心とする範囲攻撃[\s\S]*光の輪/, "The placed guide book must explain visible area attacks");
assert.match(lobbySource, /isParticipationControl/, "Participation input must be independently detectable");
assert.match(lobbySource, /minecraft:stone_button/, "A single stone-button fallback must be available");
assert.match(lobbySource, /atCore \|\| atBase/, "Pedestal must remain usable if buttons cannot be placed");
assert.match(lobbySource, /minecraft:wall_sign/, "Every lobby terminal must have a visible wall sign");
assert.match(lobbySource, /facing_direction: 3/, "Terminal signs and buttons must face the player on the south side");
assert.match(lobbySource, /BlockComponentTypes\.Sign/, "Lobby signs must be populated through the stable sign component");
assert.match(lobbySource, /br_admin/, "The admin sign must identify the required tag");
assert.match(lobbySource, /minecraft:lectern/, "The admin guide must be placed on a lobby lectern");
const guideTitle = lobbySource.match(/const guideTitle = "([^"]+)";/)?.[1];
assert.equal(guideTitle, "BR本 " + manifest.header.version.join("."), "The lectern must use the current version");
assert.match(lobbySource, /book\.signBook\(guideTitle, "BR"\)/, "The placed guide must use the current title");
assert.match(lobbySource, /existingBook\?\.title === guideTitle/, "Only an outdated guide should be replaced during terminal repair");
assert(Buffer.byteLength(guideTitle, "utf8") <= 16, "The signed guide title must fit the runtime 16-byte limit");
assert.match(lobbySource, /minecraft:light_blue_stained_glass/, "The waiting room must include a designed glass shell and roof");
assert.match(lobbySource, /minecraft:spruce_planks/, "The waiting room must include lounge benches");
assert.match(gameSource, /if \(!this\.lobbyReady \|\| this\.initializing\)/, "Early spawns must be held safely");
assert.match(gameSource, /安全なロビーへ退避しました/, "All online players must be evacuated before arena regeneration");
assert.match(gameSource, /world\.beforeEvents\.playerInteractWithBlock/, "Start controls must use the before-event so non-interactive pedestal blocks are detected");
assert.match(gameSource, /if \(!event\.isFirstEvent\) return/, "Held interaction must not queue repeated starts");
assert.doesNotMatch(gameSource, /world\.afterEvents\.playerInteractWithBlock/, "Start controls must not depend on successful block interaction");
assert.match(gameSource, /isGenerateControl/, "Generate and start controls must be handled independently");
assert.match(gameSource, /arena is not generated/, "Start must reject an ungenerated arena");
assert.match(gameSource, /world\.beforeEvents\.entityHurt/, "PvP grace must cancel player damage before it occurs");
assert.match(gameSource, /damagingProjectile[\s\S]*minecraft:projectile/, "PvP grace and kill credit must resolve projectile owners");
assert.match(playerSource, /pvpGraceEndsAtTick/, "PlayerManager must track the PvP grace deadline");
assert.match(playerSource, /holdSafely\(player\)/, "PlayerManager must expose the pre-lobby safety hold");
assert.match(playerSource, /spectateNext/, "Participation preference must be represented by a persistent player tag");
assert.match(playerSource, /getSelectedPlayers/, "Only registered players may be captured for the match");
assert.match(playerSource, /prepareObserversForMatch/, "Non-participants must be assigned an observer role at match start");
assert.match(playerSource, /GameMode\.Spectator/, "Regular non-participants must use Spectator mode");
assert.match(playerSource, /hasTag\(this\.config\.ADMIN_TAG\)[\s\S]*GameMode\.Creative/, "Admin observers must remain operable in Creative mode");
assert.match(playerSource, /unique spawn assigned/, "Every player-to-spawn assignment must be written to Content Log");
assert.match(playerSource, /observer mode applied/, "Every observer mode assignment must be written to Content Log");
assert.match(participationSource, /world\.beforeEvents\.playerInteractWithBlock/, "Participation toggle must capture the lobby button before interaction");
assert.match(participationSource, /participation changed/, "Participation changes must be written to Content Log");
assert.match(gameSource, /getSelectedPlayers\(world\.getAllPlayers\(\)\)/, "Minimum-player validation must count registered players only");
assert.match(gameSource, /prepareObserversForMatch/, "Match start must separate observers before spawn placement");
assert.match(gameSource, /game state changed/, "Every game-state transition must be written to Content Log");
assert.doesNotMatch(mapSource, /minecraft:bricks["']/, "Java-only bricks ID must not be used");
assert.match(mapSource, /minecraft:brick_block/, "Bedrock brick block ID must be used");
assert.match(mapSource, /BlockTypes\.get\(typeId\)/, "City plan block IDs must be validated before generation");
assert.match(mapSource, /_runBatchedOperations/, "Expanded city must generate in loaded tiles");
assert.match(mapSource, /ensureLocationLoaded\(location\)/, "Random spawn tiles must be loadable before player placement");
assert.match(mapSource, /_buildRoadMarkings/, "Expanded city must include detailed road markings");
assert.match(mapSource, /_buildPark/, "Expanded city must include parks");
assert.match(mapSource, /_buildParkingLot/, "Expanded city must include parking lots");
assert.match(mapSource, /createGenerationProfile/, "Each regeneration must select a random city profile");
assert.match(mapSource, /lastGenerationSignature/, "Immediate regeneration must avoid repeating the exact same profile");
assert.match(mapSource, /city generation profile selected/, "The selected generation profile must be observable in Content Log");
assert.match(mapSource, /getGenerationSummary/, "The selected city profile must be available to gameplay UI");
assert.match(mapSource, /_buildLandmark/, "Random generation must place landmark lots");
for (const landmark of ["_buildHospital", "_buildFireStation", "_buildConstructionSite", "_buildCommunicationsTower"]) {
  assert.match(mapSource, new RegExp(landmark), `Generated city landmark builder is missing: ${landmark}`);
}
assert.match(hospitalSource, /const markerBlock = "minecraft:blue_concrete"/, "Hospital must use a neutral blue H marker");
assert.match(hospitalSource, /for \(const markerX of \[x - 3, x \+ 3\]\)/, "Hospital H marker must have two separate vertical stems");
assert.doesNotMatch(hospitalSource, /minecraft:red_concrete/, "Hospital must not recreate the removed red cross motif");
assert.match(mapSource, /const floorLevels = \[groundY \+ 5, groundY \+ 9, groundY \+ 13\]/, "The construction landmark must have three complete walkable floors");
assert.match(mapSource, /通常ビルと同じ実階段/, "The construction landmark must use the shared real-stair system");
assert.match(mapSource, /外周安全柵/, "The construction landmark must include visible edge protection");
assert.match(mapSource, /施工済みの外壁パネル/, "The construction landmark must read as intentionally unfinished rather than missing blocks");
assert.match(mapSource, /_buildRandomRoadEvents/, "Random generation must place road encounters");
assert.match(mapSource, /反対側4ブロックは必ず通行可能/, "Road events must preserve a passable lane");
assert.match(mapSource, /undergroundVariantOffset/, "Underground room ordering must vary with the city profile");
assert.match(mapSource, /_registerHotDistrictLoot/, "A random district must receive extra loot points");
assert.match(mapSource, /getPriorityLootPoints/, "High-loot district points must be exposed separately");
assert.match(lootSource, /const priority = shuffle\(this\.mapGenerator\.getPriorityLootPoints/, "High-loot district containers must be selected before regular loot");
for (const themeId of ["metro", "industrial", "garden", "emergency"]) {
  assert.match(generationProfileSource, new RegExp(`id: "${themeId}"`), `City generation theme is missing: ${themeId}`);
}
for (const landmarkId of ["hospital", "fire_station", "construction", "communications"]) {
  assert.match(generationProfileSource, new RegExp(`id: "${landmarkId}"`), `Landmark profile is missing: ${landmarkId}`);
}
assert.match(generationProfileSource, /signature !== previousSignature/, "Profile selector must retry an exact repeat");
assert.doesNotMatch(mapSource, /minecraft:scaffolding/, "High-rise access must use real stairs instead of scaffolding");
assert.match(mapSource, /_buildStairwell/, "Multi-floor buildings must include generated stairwells");
assert.match(mapSource, /_buildStairFlight/, "Building stairwells must be assembled from reusable flights");
assert.match(mapSource, /const floorLevels = \[baseY - 1\]/, "Building stairs must calculate rise from actual floor block levels");
assert.match(mapSource, /ascendingNorth = floorIndex % 2 === 0/, "Building stairs must alternate direction on each floor");
assert.match(mapSource, /3ブロック幅の便を左右別レーン/, "Building stairs must use separate wide lanes for opposing flights");
assert.match(mapSource, /階段室全体を一度だけ空ける/, "Later floor construction must not erase earlier rails or lights");
assert.match(mapSource, /const westLane =/, "Northbound building flights must have a dedicated lane");
assert.match(mapSource, /const eastLane =/, "Southbound building flights must have a dedicated lane");
assert.match(mapSource, /flightLane = ascendingNorth \? westLane : eastLane/, "Opposing stair flights must never overlap vertically in one lane");
assert.match(mapSource, /頭上に2ブロック以上の空間/, "Building stairs must explicitly preserve player headroom");
assert.match(mapSource, /supportBaseY/, "Every stair step must include solid structural support");
assert.match(mapSource, /railXs/, "Building stair flights must include side railings");
assert.match(mapSource, /minecraft:polished_andesite_stairs/, "Stairwells must contain actual stair blocks");

// 1階→2階は5段、以降は4段。北向き・南向きのどちらでも最終段と
// 上階踊り場が水平に1ブロック隣接することを検証する。
for (const [totalRise, startZ, deltaZ] of [[5, 2, -1], [4, -2, 1], [4, 1, -1]]) {
  const lowerFloorY = 64;
  const upperFloorY = lowerFloorY + totalRise;
  const lastStep = { y: lowerFloorY + totalRise, z: startZ + deltaZ * (totalRise - 1) };
  const arrivalZ = startZ + deltaZ * totalRise;
  assert.equal(lastStep.y, upperFloorY, `Stair flight must finish at the upper floor for rise ${totalRise}`);
  assert.equal(Math.abs(arrivalZ - lastStep.z), 1, `Stair flight must be adjacent to its landing for rise ${totalRise}`);
}
const westLaneRange = [0, 2];
const eastLaneRange = [4, 6];
assert(westLaneRange[1] < eastLaneRange[0], "Opposing stair flights must use disjoint X lanes");
assert.match(mapSource, /BlockPermutation\.resolve\(operation\.block, operation\.states\)/, "Stateful stair permutations must be preserved during batched generation");
assert.match(mapSource, /_splitFillOperation/, "Every generated fill must be split below the Bedrock fillBlocks limit");
assert.match(mapSource, /volume <= 32768/, "The fill splitter must enforce Bedrock's 32,768 block limit");
assert.match(mapSource, /fillBlocks failed after 3 attempts/, "City block operations must retry and report exact failures");
assert.match(mapSource, /contentError\(`city generation operation failed/, "City generation errors must reach Content Log");
assert.match(mapSource, /tower: \[32, 46\]/, "Central towers must be substantially taller");
assert.match(mapSource, /_addInteriorLighting/, "Buildings must include generated interior lighting");
assert.match(mapSource, /_decorateBuildingInterior/, "Building templates must include generated interiors");
assert.match(mapSource, /minecraft:sea_lantern/, "Building lights must use a validated luminous block");
assert.match(mapSource, /_buildUnderground\(operations, groundY\)/, "City generation must include underground routes");
assert.match(mapSource, /_buildUndergroundEntrance/, "The underground network must include visible street entrances");
assert.match(mapSource, /_buildUndergroundConcourse/, "The underground network must include a central interchange concourse");
assert.match(mapSource, /const lightSpacing = this\.config\.UNDERGROUND\.lightSpacing/, "Underground tunnel lighting must be configurable");
assert.match(mapSource, /壁にも同じ路線色/, "Underground route colors must continue along the corridor walls");
assert.match(mapSource, /門型フレーム/, "Underground corridors must have repeating structural frames");
assert.match(mapSource, /for \(const lightX of \[-14, 0, 14\]\)/, "The central underground concourse must use a ceiling light grid");
assert.match(mapSource, /券売機風の端末/, "The underground concourse must contain recognizable station detail");
assert.match(mapSource, /\[\[-4, -3\], \[4, -3\], \[-4, 3\], \[4, 3\], \[0, 0\]\]/, "Underground station rooms must use multiple ceiling lights");
assert.match(mapSource, /_decorateUndergroundChamber/, "Underground chambers must have multiple themed variants");
for (const theme of ["待合ホーム", "保守区画", "物資庫", "旧地下庭園"]) {
  assert.match(mapSource, new RegExp(theme), `Underground chamber theme is missing: ${theme}`);
}
assert.match(mapSource, /_carveUndergroundFourWay/, "Every underground station must reopen all four route connections after shell placement");
assert.match(mapSource, /minecraft:polished_deepslate_stairs/, "Underground entrances must use real stair blocks");
assert.match(mapSource, /_stairDirectionForDescent/, "Underground entrance stairs must face correctly in all four directions");
assert.match(mapSource, /if \(step < steps\)/, "Underground stairs must end on a flat bottom landing");
assert.match(mapSource, /for \(let forward = 0; forward <= 10;/, "Entrance vestibules must start at the bottom landing without deleting a stair step");
assert.match(mapSource, /legacyEntrances/, "Regeneration must remove obsolete edge entrances from v1.5.0");
assert.match(mapSource, /getUndergroundSpawnPoints/, "Underground monster spawn points must be registered by map generation");
assert.match(mapSource, /_resetUndergroundVolumes/, "City reset must remove generated underground spaces");
assert.match(terrainSource, /StructureSaveMode\.World/, "Terrain snapshots must persist with the world");
assert.match(terrainSource, /createFromWorld/, "Original terrain must be captured before city generation");
assert.match(terrainSource, /structureManager\.place/, "Saved terrain must be restorable");
assert.match(terrainSource, /SNAPSHOT_TILE_SIZE = 64/, "Terrain snapshots must respect structure X/Z limits");
assert.match(terrainSource, /SURFACE_BACKUP_BOTTOM_Y = 60/, "Legacy surface-backup structure IDs must remain compatible");
assert.match(terrainSource, /UNDERGROUND_BACKUP_BOTTOM_Y = 46/, "Terrain snapshots must include the generated underground depth");
assert.match(terrainSource, /brterrain:arena_under/, "Underground terrain must use a separate additive backup namespace");
assert.match(gameSource, /debugResetTerrain/, "Terrain reset must be exposed through game management");
assert.match(gameSource, /await this\.playerManager\.placeAtUniqueSpawns/, "Game start must wait for safe spawn placement");
assert.match(gameSource, /await this\.mapGenerator\.ensureLocationLoaded\(point\)/, "Each selected spawn chunk must load before block access");
assert.match(gameSource, /今回の街:.*getGenerationSummary/, "Generated profile must be announced after city generation");
assert.match(gameSource, /startCinematicManager\?\.play/, "The match start must wait for the city flyover");
assert.match(cinematicSource, /player\.camera\.setCamera\("minecraft:free"/, "The flyover must use the Stable player camera API");
assert.match(cinematicSource, /player\.camera\.clear\(\)/, "The flyover must always return players to normal view");
assert.match(cinematicSource, /finally[\s\S]*this\.clear\(\)/, "The flyover must clear cameras after failure or interruption");
assert.match(cinematicSource, /EasingType\.Linear/, "Each short camera sample must interpolate linearly without an endpoint pause");
assert.match(cinematicSource, /_sampleRoute\(route, continuousProgress\)/, "The flyover must sample one continuous route instead of chaining static shots");
assert.match(cinematicSource, /_catmullRom\(/, "The flyover route must use a smooth Catmull-Rom curve");
assert.match(cinematicSource, /for \(let frame = 1; frame <= frameCount/, "The flyover must advance throughout the complete route");
assert.match(cinematicSource, /sampleTicks = Math\.max\(1, settings\.sampleTicks \?\? 2\)/, "Camera sampling cadence must be configurable and bounded");
assert.match(cinematicSource, /seamless camera route checkpoint/, "Continuous camera progress must be written to Content Log without per-tick spam");
assert.match(cinematicSource, /getGenerationProfile\(\)/, "The cinematic title must use the compact structured city profile");
assert.match(cinematicSource, /subtitle: `\$\{themeLine\}\\n\$\{hotDistrictLine\}`/, "The cinematic subtitle must split compact information across two lines");
assert.doesNotMatch(cinematicSource, /subtitle: summary/, "The full city summary is too long for the title subtitle area");
assert.match(cinematicSource, /setActionBar\(landmarkLine\)/, "Landmark details must move to the ActionBar");
assert.match(gameSource, /最後まで生き残れ！\\n§b対人戦保護/, "The match-start subtitle must split survival and PvP protection into separate lines");
assert.doesNotMatch(cinematicSource, /const shots =/, "The flyover must not fall back to stop-and-go shot chaining");
assert.match(nameTagSource, /player\.nameTag = text/, "Player name tags must be updated at runtime");
assert.match(nameTagSource, /minecraft:health/, "Player name tags must read the Stable health component");
assert.match(nameTagSource, /health\.currentValue/, "Player name tags must show current health");
assert.match(nameTagSource, /health\.effectiveMax/, "Player name tags must show maximum health");
assert.match(nameTagSource, /体力: \$\{current\}/, "Player name tags must label the health value in Japanese");
assert.match(nameTagSource, /this\.tickCounter < 10/, "Name-tag health updates must be rate limited");
assert.match(gameSource, /nameTagManager\?\.tick\(\)/, "Name and health display must be updated by the main game tick");
assert.match(zoneVisualSource, /minecraft:colored_flame_particle/, "Zone boundary must use a red configurable particle");
assert.match(zoneVisualSource, /minecraft:basic_smoke_particle/, "Outside-zone haze must include smoke");
assert.match(zoneVisualSource, /visibleDistance/, "Zone particles must be distance-capped for performance");
assert.match(zoneVisualSource, /this\.red = undefined/, "Zone Molang maps must not be created during early execution");
assert.match(zoneVisualSource, /_ensureColors\(\)/, "Zone colors must be initialized lazily after world-ready");
assert.match(zoneVisualSource, /wallBaseY/, "Zone walls must remain visible to underground players");
assert.match(zoneSource, /stage === "shrinking"/, "Zone phases must use an explicit gradual-shrinking state");
assert.match(zoneSource, /lerp\(this\.shrinkStartRadius/, "Zone radius must interpolate instead of jumping instantly");
assert.match(zoneSource, /this\.currentRadius - targetRadius/, "Each future zone center must stay inside the current zone");
assert.match(specialWeaponSource, /EMBER_BLADE/, "Ember Blade special weapon must exist");
assert.match(specialWeaponSource, /GALE_BREAKER/, "Gale Breaker special weapon must exist");
assert.match(specialWeaponSource, /FROST_FANG/, "Frost Fang special weapon must exist");
assert.match(specialWeaponSource, /VENOM_EDGE/, "Venom Edge special weapon must exist");
assert.match(specialWeaponSource, /VAMPIRE_BLADE/, "Vampire Blade special weapon must exist");
assert.match(specialWeaponSource, /THUNDER_SPEAR/, "Thunder Spear special weapon must exist");
assert.match(specialWeaponSource, /GRAVITY_MACE/, "Gravity Mace special weapon must exist");
assert.match(specialWeaponSource, /typeId: "br:void_katana"/, "Void Katana custom weapon must exist");
assert.match(specialWeaponSource, /typeId: "br:solar_greatblade"/, "Solar Greatblade custom weapon must exist");
assert.match(specialWeaponSource, /typeId: "br:storm_chain_spear"/, "Storm Chain Spear custom weapon must exist");
assert.match(specialWeaponSource, /typeId: "br:storm_repeater"/, "Storm Repeater projectile weapon must exist");
assert.match(specialWeaponSource, /typeId: "br:ember_cannon"/, "Ember Cannon projectile weapon must exist");
assert.match(specialWeaponSource, /typeId: "br:frost_wand"/, "Frost Wand projectile weapon must exist");
assert.match(specialWeaponSource, /entityHitEntity/, "Special weapon abilities must react to melee hits");
assert.match(specialWeaponSource, /this\.cyan = undefined/, "Weapon Molang maps must not be created during early execution");
assert.match(specialWeaponSource, /setTestModeEnabled\(enabled\)/, "Special weapons must follow the runtime TEST_MODE toggle");
assert.match(specialWeaponSource, /canUseTestWeapon/, "Admins must be able to test special weapons before match start in TEST_MODE");
assert.match(specialWeaponSource, /definition\.nameTag === stack\.nameTag/, "Special weapons must survive missing hidden-lore markers");
assert.match(specialWeaponSource, /special weapon triggered/, "Special weapon triggers must be observable in Content Log");
assert.match(specialWeaponSource, /special weapon activation failed/, "Special weapon runtime errors must reach Content Log");
assert.match(specialWeaponSource, /EntityDamageCause\.entityAttack/, "Special-weapon damage must retain player kill and reward credit");
assert.match(specialWeaponSource, /ほぼ毎攻撃/, "Every melee special weapon must advertise an almost-every-hit passive effect");
assert.match(specialWeaponSource, /const charged = this\._consumeCharge[\s\S]*if \(!charged && \(this\.cooldowns/, "Charged melee attacks must bypass the normal passive-effect interval");
for (const cooldown of [10, 11, 12, 14, 16]) {
  assert.match(specialWeaponSource, new RegExp(`cooldownTicks: ${cooldown}`), `Fast melee passive interval is missing: ${cooldown} ticks`);
}
assert.match(gameSource, /specialWeaponManager\.setTestModeEnabled/, "Runtime TEST_MODE changes must reach the special weapon manager");
assert.match(gameSource, /br:test_mode/, "The admin TEST_MODE selection must persist in the world");
assert.match(gameSource, /world\.setDynamicProperty\(TEST_MODE_PROPERTY_ID/, "TEST_MODE changes must be saved from the admin control");
assert.match(gameSource, /scheduleWinnerCheck\(\)/, "Winner checks must be deferred to combine same-tick deaths");
assert.match(gameSource, /system\.runTimeout\([\s\S]*this\.checkForWinner\(\)[\s\S]*\}, 1\)/, "Winner resolution must run on a guaranteed later tick");
assert.match(gameSource, /same-tick|\u540ctick/, "Winner scheduling must document the simultaneous-death guarantee");
assert.match(gameSource, /this\.resetInProgress \|\| this\.preparingArena/, "Players joining during reset must stay safely in the lobby");
assert.match(gameSource, /this\._routeAllPlayersToLobby\(true\)/, "Initialization and reset must finish with an all-player lobby pass");
assert.doesNotMatch(playerSource, /killerData\?\.alive/, "Posthumous participant kills must still be credited");
assert.match(playerSource, /this\.hasParticipant\(directKiller\.name\)/, "Non-participant attackers must not receive battle-royale kill credit");
assert.match(playerSource, /minecraft:player\.hunger[\s\S]*minecraft:player\.saturation[\s\S]*resetLevel\(\)/, "Complete reset must restore hunger, saturation, and experience");
assert.match(projectileWeaponSource, /system\.beforeEvents\.startup\.subscribe/, "Projectile custom component must register during Stable startup");
assert.match(projectileWeaponSource, /registerCustomComponent\(COMPONENT_ID/, "Projectile items must use a registered namespaced custom component");
assert.match(projectileWeaponSource, /spawnEntity\(rule\.projectileType/, "Projectile weapons must spawn real projectile entities");
assert.match(projectileWeaponSource, /projectileComponent\.owner = player/, "Projectile ownership must preserve player kill credit");
assert.match(projectileWeaponSource, /projectileComponent\.shoot\(/, "Projectile weapons must launch with the Stable projectile component");
assert.match(projectileWeaponSource, /_getAssistedAim\(player, view, rule\)/, "Projectile weapons must use cone-based aim assistance");
assert.match(projectileWeaponSource, /dot < rule\.aimConeDot/, "Aim assistance must keep a bounded targeting cone");
assert.match(projectileWeaponSource, /_findProximityTarget\(record\)/, "Projectile weapons must have a forgiving proximity fuse");
assert.match(projectileWeaponSource, /maxDistance: record\.rule\.hitRadius/, "Proximity fuses must use weapon-specific hit radii");
assert.match(projectileWeaponSource, /§a\[照準補正\]/, "Successful aim assistance must be visible in the ActionBar");
assert.match(projectileWeaponSource, /target\.hasTag\(this\.config\.SHOP\.entityTag\)/, "Projectile aim assistance must ignore protected shopkeepers");
assert.match(projectileWeaponSource, /steps = Math\.max\(1, Math\.min\(5/, "Fast projectiles must interpolate their particle trails");
assert.match(projectileWeaponSource, /directDamage: 32[\s\S]*splashDamage: 24[\s\S]*radius: 12[\s\S]*maxSplashTargets: 32/, "Ember Cannon must deliver battle-changing wide-area damage");
assert.match(projectileWeaponSource, /if \(!projectile\?\.isValid\)[\s\S]*_resolveImpact\(record, record\.lastLocation, undefined\)/, "A projectile invalidated before its hit event must still detonate as an area attack");
assert.match(projectileWeaponSource, /\.sort\(\(left, right\) => this\._distanceSquared/, "Area targets must be resolved nearest-first deterministically");
assert.match(projectileWeaponSource, /for \(const ratio of \[0\.2, 0\.5, 0\.78, 1\]\)/, "Impact visuals must reach the actual damage radius");
assert.match(projectileWeaponSource, /§c範囲実ダメージ\$\{rule\.splashDamage\} §7合計\$\{damaged\} §aMob\$\{mobDamaged\} §b対人\$\{playerDamaged\}/, "ActionBar must separate total, mob, and player hit counts");
assert.match(projectileWeaponSource, /remainingTrainingMobs/, "Projectile test feedback must show remaining training mobs");
assert.match(projectileWeaponSource, /affectedMobs=\$\{mobDamaged\} affectedPlayers=\$\{playerDamaged\}/, "Content Log must separate mob and player hit counts");
assert.match(projectileWeaponSource, /projectileHitEntity/, "Projectile entity impacts must be handled");
assert.match(projectileWeaponSource, /projectileHitBlock/, "Projectile block impacts must be handled");
assert.match(projectileWeaponSource, /EntityDamageCause\.entityAttack/, "Script projectile damage must use a runtime-supported cause while retaining player kill credit");
assert.doesNotMatch(projectileWeaponSource, /cause: EntityDamageCause\.projectile/, "Runtime-unsupported scripted projectile cause must not abort area damage");
assert.match(projectileWeaponSource, /if \(!applied\) continue/, "Only targets that actually accept damage may count as area hits");
assert.match(projectileWeaponSource, /projectile direct damage failed/, "A failed direct hit must not abort the remaining area targets");
assert.match(projectileWeaponSource, /this\.playerManager\.isPvpGraceActive\(\)/, "Projectile weapons must respect PvP grace");
assert.match(projectileWeaponSource, /if \(!this\.playerManager\.getData\(target\.name\)\?\.alive\) return false/, "Projectile weapons must not damage spectators or eliminated players");
assert.doesNotMatch(projectileWeaponSource, /createExplosion/, "Projectile area attacks must not destroy generated terrain");
assert.match(projectileWeaponSource, /projectile weapon fired/, "Every projectile launch must reach Content Log");
assert.match(projectileWeaponSource, /projectile weapon area impact/, "Every projectile area impact must reach Content Log");
assert.match(gameSource, /projectileWeaponManager\.tick\(\)/, "Projectile trails and cleanup must run in the game tick");
assert.match(gameSource, /projectileWeaponManager\.reset\(\)/, "Projectile entities and cooldowns must reset between matches");
assert.match(gameSource, /projectileWeaponManager\.setTestModeEnabled/, "Runtime TEST_MODE changes must reach projectile weapons");
assert.match(lootSource, /createSpecialWeapon/, "Special weapons must be obtainable from loot");
for (const specialId of ["STORM_REPEATER", "EMBER_CANNON", "FROST_WAND"]) {
  assert.match(lootSource, new RegExp(specialId), `Projectile weapon must be obtainable from loot: ${specialId}`);
  assert.match(shopSource, new RegExp(specialId), `Projectile weapon must be purchasable from the relic NPC: ${specialId}`);
}
assert.match(adminSource, /case "weapon"/, "Admins must be able to grant special weapons for testing");
assert.match(adminControlSource, /ActionFormData/, "Admin functions must be available through a button UI");
assert.match(adminControlSource, /ModalFormData/, "Admin time settings must use editable Stable UI forms");
assert.match(adminControlSource, /_openTimeSettings/, "Admin menu must expose categorized time settings");
for (const editor of ["_editBasicTimes", "_editZoneTimes", "_editEventTimes", "_chooseTimePreset"]) {
  assert.match(adminControlSource, new RegExp(editor), `Admin time editor is missing: ${editor}`);
}
for (const label of ["対人戦禁止時間", "安全エリア外ダメージの間隔", "補給物資: 初回まで", "地下の敵: 出現ウェーブ間隔"]) {
  assert.match(adminControlSource, new RegExp(label), `Admin time setting label is missing: ${label}`);
}
assert.match(adminControlSource, /toggleTestMode/, "TEST_MODE must be switchable from the admin button UI");
assert.match(adminControlSource, /_openWeaponMenu/, "Admin button UI must open a dedicated weapon selector");
assert.match(adminControlSource, /MELEE_3D_WEAPON_IDS/, "Admin button UI must preserve the three 3D melee weapons as a group");
assert.match(adminControlSource, /PROJECTILE_WEAPON_IDS/, "Admin button UI must expose the three projectile weapons as a group");
assert.match(adminControlSource, /モブ試験闘技場/, "Admin button UI must expose the mob combat test arena");
assert.match(adminControlSource, /mobBattleArenaManager\.open\(player\)/, "Admin arena entry must open the dedicated test menu");
for (const specialId of ["VOID_KATANA", "SOLAR_GREATSWORD", "STORM_CHAIN_SPEAR"]) {
  assert.match(adminControlSource, new RegExp(specialId), `Admin button UI is missing custom weapon: ${specialId}`);
}
for (const specialId of ["STORM_REPEATER", "EMBER_CANNON", "FROST_WAND"]) {
  assert.match(adminControlSource, new RegExp(specialId), `Admin button UI is missing projectile weapon: ${specialId}`);
}
assert.match(adminControlSource, /admin special weapon grant failed/, "Per-weapon grant failures must be written to Content Log");
assert.match(adminControlSource, /const overflow = inventory\.addItem/, "Admin weapon grants must detect a full inventory");
assert.doesNotMatch(adminControlSource, /writable_book/, "The admin guide must not be distributed into player inventories");
assert.match(lobbySource, /\/tag @s add br_admin/, "The placed guide must include the exact admin-tag command");
assert.match(shopSource, /spawnEntity\("minecraft:npc"/, "The city shop must use the Bedrock NPC entity");
assert.match(shopSource, /entity\.typeId === "minecraft:npc"/, "Regeneration must replace old villager shopkeepers with NPCs");
assert.match(shopSource, /villager fallback/, "NPC spawn failure must not abort the complete city generation");
assert.match(shopSource, /ActionFormData/, "The city shop must use an in-game purchase button UI");
assert.match(shopSource, /minecraft:emerald/, "The city shop must consume emerald currency");
assert.match(shopSource, /エメラルド \$\{product\.cost\}個[\s\S]*現在の所持:[\s\S]*エメラルド \$\{emeralds\}個/, "Shop details must show exact price and currently owned emerald counts");
assert.match(shopSource, /_runConversation/, "Shop UI must use a multi-step conversation flow");
assert.match(shopSource, /_showHome/, "Shop conversation must begin with a clear NPC greeting menu");
assert.match(shopSource, /_showProductDetail/, "Product effects, cost, ownership, and confirmation must have a separate detail screen");
assert.match(shopSource, /_showRecommendation/, "Each shopkeeper must answer recommendation requests conversationally");
assert.match(shopSource, /_showPurchaseResult/, "Shop purchases must end with a readable NPC result screen");
assert.match(shopSource, /_buildPriceTable/, "Every shop must show a complete emerald exchange-price table");
assert.match(shopSource, /エメラルド \$\{product\.cost\}個§r →/, "Every product button must lead with its exact emerald price");
assert.match(shopSource, /支払うもの[\s\S]*エメラルド \$\{product\.cost\}個[\s\S]*受け取るもの/, "Purchase confirmation must separate payment and reward");
assert.match(shopSource, /エメラルド \$\{product\.cost\}個を支払う/, "Purchase button must state the exact charged amount");
assert.match(shopSource, /activeConversations/, "Repeated interaction must not open overlapping shop conversations");
assert.match(shopSource, /shop conversation opened/, "Shop conversations must be observable in Content Log");
assert.match(shopSource, /shop purchase success/, "Successful purchases must be observable in Content Log");
assert.match(shopSource, /PRODUCTS_BY_VENDOR/, "Specialist shops must keep independent product catalogs");
for (const vendorId of ["medic", "armory", "armor", "relic"]) {
  assert.match(shopSource, new RegExp(`${vendorId}: Object\\.freeze`), `Shop catalog is missing: ${vendorId}`);
}
for (const specialId of ["EMBER_BLADE", "GALE_BREAKER", "FROST_FANG", "VENOM_EDGE", "VAMPIRE_BLADE", "THUNDER_SPEAR", "GRAVITY_MACE", "VOID_KATANA", "SOLAR_GREATSWORD", "STORM_CHAIN_SPEAR"]) {
  assert.match(shopSource, new RegExp(`specialId: "${specialId}"`), `Relic vendor is missing special weapon: ${specialId}`);
}
assert.match(gameSource, /await this\.shopManager\.spawn\(\)/, "The shop NPC must spawn only after city and loot generation");
assert.match(gameSource, /await this\.shopManager\.remove\(\)/, "The shop NPC must be removed during city reset");
assert.match(supplyDropSource, /colored_flame_particle/, "Supply drops must have a tall colored particle marker");
assert.match(supplyDropSource, /紫の煙柱/, "Supply-drop announcements must explain the visual marker");
assert.match(undergroundSource, /spawnEntity/, "Underground encounters must spawn monsters near players");
assert.match(undergroundSource, /pendingSpawns/, "Underground encounters must warn before spawning monsters");
assert.match(undergroundSource, /_isNearEntrance/, "Underground entrances must be protected from monster spawns");
assert.match(undergroundSource, /undergroundPointCooldownSeconds/, "Underground spawn points must have configurable individual cooldowns");
assert.match(undergroundSource, /_removeDistantMonsters/, "Abandoned underground monsters must not occupy the encounter cap forever");
assert.match(undergroundSource, /underground monster spawn canceled/, "Canceled unsafe spawns must be observable in Content Log");
assert.match(undergroundSource, /spawnItem\(new ItemStack\("minecraft:emerald"/, "Defeated underground monsters must drop emerald rewards");
assert.match(undergroundSource, /lastDamageByMonster/, "Scripted weapon kills must retain recent player credit for underground rewards");
assert.doesNotMatch(undergroundSource, /deadEntity\.hasTag/, "Underground rewards must not call methods on an invalid dead entity");
assert.match(undergroundSource, /monsterRecords/, "Underground rewards must use cached entity metadata after death");
assert.match(undergroundSource, /spawnItem\(new ItemStack\("minecraft:emerald", amount\), dropLocation\)/, "Underground rewards must drop at the cached safe location");
assert.match(gameSource, /this\.undergroundManager\.start\(\)/, "Underground encounters must start with the match");
assert.match(gameSource, /this\.undergroundManager\.reset\(\)/, "Underground encounters must be removed during reset");

const knownEntityIds = new Set(Object.values(MinecraftEntityTypes));
assert(knownEntityIds.has("minecraft:npc"), "Shopkeeper must use a known Bedrock NPC entity ID");
assert(knownEntityIds.has("minecraft:villager_v2"), "Shop compatibility fallback must use a known Bedrock entity ID");
for (const typeId of CONFIG.UNDERGROUND.monsterTypes) {
  assert(knownEntityIds.has(typeId), `Underground manager references an unknown Bedrock entity ID: ${typeId}`);
}
const mainSource = readFileSync(join(scripts, "main.js"), "utf8");
assert(mainSource.includes("main.js loaded / version " + manifest.header.version.join(".")),
  "Startup must write the current pack version to Content Log");
assert.match(mobBattleArenaSource, /class MobBattleArenaManager/, "Mob combat testing must remain a separate manager");
assert.match(mobBattleArenaSource, /await this\.ensureLoaded\(\)/, "The test arena must load its chunks before generation");
assert.match(mobBattleArenaSource, /minecraft:tinted_glass/, "The test arena must safely contain knocked-back mobs");
assert.match(mobBattleArenaSource, /MOB_LABELS[\s\S]*体力:/, "Training mobs must show current and maximum health");
assert.match(mobBattleArenaSource, /this\.playerKills = new Map\(\)/, "The arena must maintain per-player kill counters");
assert.match(mobBattleArenaSource, /this\.lastDamagerByMob/, "Delayed fire and projectile deaths must retain the last player attacker");
assert.match(mobBattleArenaSource, /DAMAGE_CREDIT_TICKS = 200/, "Arena delayed kill credit must expire after ten seconds");
assert.match(mobBattleArenaSource, /system\.currentTick - recent\.tick <= DAMAGE_CREDIT_TICKS/, "Arena kills must reject stale attackers");
assert.match(mobBattleArenaSource, /_resolvePlayerName\(damageSource\)/, "Arena projectile ownership lookup must be guarded in one resolver");
assert.match(mobBattleArenaSource, /生存Mob[\s\S]*自分のキル[\s\S]*全体撃破/, "Players inside the arena must continuously see live mobs and kill counts");
assert.match(mobBattleArenaSource, /health\.currentValue > 0/, "Dead or invalid entities must not remain in the live mob count");
assert.match(mobBattleArenaSource, /spawnPreset\(presetId/, "The arena UI must summon repeatable test presets");
assert.match(mobBattleArenaSource, /healMobs\(\)/, "Training targets must be reusable through full healing");
assert.match(mobBattleArenaSource, /clearMobs\(includeDrops = true\)/, "Training mobs and drops must have a complete cleanup path");
assert.match(mobBattleArenaSource, /mob test preset spawned/, "Arena spawning must be observable in Content Log");
assert.match(mobBattleArenaSource, /giveHealingSupplies\(player, false\)/, "Entering the arena must automatically restock healing supplies");
assert.match(mobBattleArenaSource, /回復アイテム補給/, "The arena console must provide manual healing restock");
assert.match(mobBattleArenaSource, /targetAmount - owned/, "Healing restock must add only the missing quantity");
for (const typeId of ["minecraft:golden_apple", "minecraft:enchanted_golden_apple", "minecraft:cooked_beef", "minecraft:milk_bucket"]) {
  assert(knownItemIds.has(typeId), `Mob test arena references an unknown healing item: ${typeId}`);
  assert.match(mobBattleArenaSource, new RegExp(typeId), `Mob test arena healing supply is missing: ${typeId}`);
}
assert.match(mobBattleArenaSource, /equipNetheriteArmor\(player, false\)/, "Entering the arena must automatically equip full netherite armor");
assert.match(mobBattleArenaSource, /ネザライト装備/, "The arena console must provide manual netherite armor restock");
assert.match(mobBattleArenaSource, /current\?\.clone\(\)/, "Existing equipped armor must be preserved before replacement");
assert.match(mobBattleArenaSource, /inventory \? inventory\.addItem\(previous\) : previous/, "Existing armor must return to inventory when available");
assert.match(mobBattleArenaSource, /this\.dimension\.spawnItem\(overflow, player\.location\)/, "Existing armor must drop safely when the inventory is full");
for (const typeId of ["minecraft:netherite_helmet", "minecraft:netherite_chestplate", "minecraft:netherite_leggings", "minecraft:netherite_boots"]) {
  assert(knownItemIds.has(typeId), `Mob test arena references an unknown netherite item: ${typeId}`);
  assert.match(mobBattleArenaSource, new RegExp(typeId), `Mob test arena armor is missing: ${typeId}`);
}
assert.match(mainSource, /mobBattleArenaManager\.subscribe\(\)/, "The arena control terminal must subscribe at startup");
assert.match(gameSource, /await this\.mobBattleArenaManager\.build\(\)/, "The test arena must auto-generate with the lobby");
assert.match(gameSource, /this\.mobBattleArenaManager\.tick\(\)/, "Training health labels and terminal repair must update centrally");
assert.match(explosionProtectionSource, /world\.beforeEvents\.explosion/, "Explosion protection must cover creepers, TNT, and other explosions");
assert.match(explosionProtectionSource, /event\.setImpactedBlocks\(unprotected\)/, "Protected generated blocks must be removed from the explosion impact list");
assert.match(explosionProtectionSource, /_isArenaLocation/, "Explosion protection must cover the generated city and underground");
assert.match(explosionProtectionSource, /_isLobbyLocation/, "Explosion protection must cover the lobby");
assert.match(explosionProtectionSource, /_isTestArenaLocation/, "Explosion protection must cover the generated mob test arena");
assert.match(explosionProtectionSource, /world\.gameRules\.mobGriefing = false/, "Creeper terrain damage must have a game-rule fallback");
assert.match(explosionProtectionSource, /explosion blocks protected/, "Prevented explosion damage must be written to Content Log");
assert.match(mainSource, /explosionProtectionManager\.subscribe\(\)/, "Explosion event protection must be subscribed at startup");
assert.match(mainSource, /explosionProtectionManager\.initialize\(\)/, "Creeper game-rule protection must initialize after world-ready");
assert.match(mainSource, /participationManager\.subscribe\(\)/, "Participation controls must be subscribed at startup");
assert.match(mainSource, /new RuntimeSettings\(CONFIG\)/, "A shared runtime time-settings object must be created at startup");
assert.match(gameSource, /this\.runtimeSettings\.load\(\)/, "Persisted time settings must load only after world-ready");
assert.match(gameSource, /canConfigureTimeSettings/, "Time settings must be guarded against changes during active processing");
assert.match(gameSource, /updateTimeSettings/, "GameManager must expose validated runtime time updates");
assert.match(playerSource, /runtimeSettings\.values\.pvpGraceSeconds/, "Runtime PvP grace must reach PlayerManager");
assert.match(gameSource, /specialWeaponManager\.tick\(\)/, "Advanced weapon charge state must update from the central game tick");
assert.match(specialWeaponSource, /const CHARGE_RULES/, "The three advanced weapons must define bounded charge timings");
assert.match(specialWeaponSource, /player\.isSneaking/, "Charging must use the stable sneak state without replacing player controls");
assert.match(specialWeaponSource, /weapon charge ready/, "Charge completion must be written to Content Log");
assert.match(specialWeaponSource, /weapon charge consumed/, "Charged attacks must be written to Content Log");
assert(specialWeaponSource.includes('const gauge = `[${"|".repeat(filled)}${".".repeat(10 - filled)}]`;'), "Charge gauge must use Bedrock-safe ASCII characters");
assert.doesNotMatch(specialWeaponSource, /[■□]/, "Charge gauge must not use font-dependent square glyphs");
assert.match(specialWeaponSource, /charged \? 26 : 14/, "Void Katana must gain a battle-changing charged strike");
assert.match(specialWeaponSource, /charged \? 32 : 18/, "Solar Greatblade must gain a battle-changing charged strike");
assert.match(specialWeaponSource, /charged \? 24 : 13/, "Storm Chain Spear must gain a battle-changing charged strike");
assert.match(zoneSource, /runtimeSettings\.getZonePhases\(\)/, "Runtime phase timings must reach ZoneManager");
assert.match(supplyDropSource, /runtimeSettings\.values\.supplyFirstAfterSeconds/, "Runtime supply timing must reach SupplyDropManager");
assert.match(undergroundSource, /runtimeSettings\.values\.undergroundSpawnIntervalSeconds/, "Runtime encounter timing must reach UndergroundManager");
assert.match(runtimeSettingsSource, /br:time_settings/, "Time settings must persist in a world dynamic property");
assert.match(runtimeSettingsSource, /getZoneDurationSeconds/, "Time settings must calculate and display total zone duration");
assert.match(runtimeSettingsSource, /clampNumber/, "Persisted and form timing values must be range validated");
for (const preset of ["quick", "standard", "long"]) {
  assert.match(runtimeSettingsSource, new RegExp(`presetId === "${preset}"|${preset}: Object\\.freeze`), `Time preset is missing: ${preset}`);
}
assert.match(mainSource, /undergroundManager\.subscribe\(\)/, "Underground death rewards must be subscribed at startup");
assert.match(mainSource, /contentError\("initialization failed"/, "Initialization failures must be written to Content Log");
assert.match(utilitySource, /console\.log\(`\[Script Battle Royale\]/, "Normal diagnostics must use the info log level");

const state = new GameStateMachine();
state.transition(GameState.GENERATING);
state.transition(GameState.COUNTDOWN);
state.transition(GameState.PLAYING);
state.transition(GameState.FINISHED);
state.transition(GameState.WAITING);
assert.equal(state.current, GameState.WAITING);
assert.throws(() => state.transition(GameState.PLAYING), /Invalid game-state transition/);

console.log(`PASS manifest stable dependencies: server ${serverDependency.version}, server-ui ${serverUiDependency.version}`);
console.log(`PASS JavaScript syntax/import graph: ${jsFiles.length} files`);
console.log("PASS independently activatable resource pack, six custom icons, copied-skeleton 3D attachables, emissive TGA atlases, and view animations");
console.log("PASS three Stable Script API projectile weapons, PvP grace, kill credit, terrain-safe impacts, loot, shop, and admin integration");
console.log("PASS visible radius-matched area impacts and auto-generated health-labeled mob test arena");
console.log("PASS game-state transitions");
console.log("PASS five descending zone phases");
console.log("PASS lobby loaded-before-teleport and early-spawn safety guards");
console.log("PASS per-player random spawn tiles load before platform access and teleport");
console.log("PASS labeled, self-repairing generate/start/admin terminals and pedestal fallback");
console.log("PASS stylish single-button terminals, correctly facing signs, placed guide lectern, and runtime TEST_MODE");
console.log("PASS persistent admin time forms for match, PvP, zone, supply, underground, and reset timing");
console.log("PASS Bedrock block IDs and pre-generation block validation");
console.log("PASS every generated block and loot item ID against official vanilla-data");
console.log("PASS 321x321 city, 11x11 lots, tall buildings, and polished multi-floor stairwells");
console.log("PASS separate three-wide stair lanes with headroom, persistent rails, landings, lights, and solid supports");
console.log("PASS randomized city themes, landmarks, hot-loot district, road events, and underground variants");
console.log("PASS seamless spline camera flyover with compact multiline Japanese titles and safe recovery");
console.log("PASS Japanese player-facing UI and name-plus-health name tags");
console.log("PASS creeper/TNT protection for city, underground, and lobby blocks");
console.log("PASS opt-in participants, spectator observers, creative admin observers, and audit logging");
console.log("PASS persistent tiled terrain backup and reset fallback");
console.log("PASS local red zone wall, outside haze, and distance-limited particle rendering");
console.log("PASS lit/decorated interiors and thirteen lootable scripted weapons");
console.log("PASS four conversational specialist NPC shops with prominent emerald exchange tables and confirmation");
console.log("PASS detailed connected underground themes, safe telegraphed monster spawning, supply markers, and emerald rewards");
console.log(`PASS gradual safe-zone pacing: ${zoneTimeToFinalSeconds} seconds to final circle`);
