import { randomChoice, randomInt, shuffle } from "../utils.js";

const THEMES = Object.freeze([
  Object.freeze({
    id: "metro",
    name: "§b近未来メトロ",
    description: "高層ビルとオフィスが多い青白い都心",
    accentBlock: "minecraft:light_blue_concrete",
    heightOffset: 4,
    palettes: Object.freeze([
      Object.freeze(["minecraft:light_gray_concrete", "minecraft:gray_concrete"]),
      Object.freeze(["minecraft:white_concrete", "minecraft:light_blue_concrete"]),
      Object.freeze(["minecraft:quartz_block", "minecraft:polished_andesite"]),
      Object.freeze(["minecraft:stone_bricks", "minecraft:smooth_stone"]),
    ]),
    templates: Object.freeze({
      central: Object.freeze(["office", "office", "tower", "tower", "tower", "large", "shop"]),
      middle: Object.freeze(["shop", "large", "office", "office", "warehouse", "park", "parking"]),
      edge: Object.freeze(["small", "warehouse", "parking", "shop", "office", "park"]),
    }),
  }),
  Object.freeze({
    id: "industrial",
    name: "§6工業都市",
    description: "倉庫・レンガ・保守設備が多い重厚な街",
    accentBlock: "minecraft:orange_concrete",
    heightOffset: -2,
    palettes: Object.freeze([
      Object.freeze(["minecraft:brick_block", "minecraft:smooth_stone"]),
      Object.freeze(["minecraft:deepslate_bricks", "minecraft:polished_deepslate"]),
      Object.freeze(["minecraft:gray_concrete", "minecraft:orange_concrete"]),
      Object.freeze(["minecraft:spruce_planks", "minecraft:cobblestone"]),
    ]),
    templates: Object.freeze({
      central: Object.freeze(["office", "large", "large", "tower", "warehouse", "shop"]),
      middle: Object.freeze(["warehouse", "warehouse", "large", "office", "parking", "shop"]),
      edge: Object.freeze(["small", "warehouse", "warehouse", "parking", "parking", "shop"]),
    }),
  }),
  Object.freeze({
    id: "garden",
    name: "§a緑化都市",
    description: "公園と低層建築が多く、緑の導線が残る街",
    accentBlock: "minecraft:lime_concrete",
    heightOffset: -4,
    palettes: Object.freeze([
      Object.freeze(["minecraft:smooth_sandstone", "minecraft:orange_terracotta"]),
      Object.freeze(["minecraft:white_concrete", "minecraft:lime_concrete"]),
      Object.freeze(["minecraft:spruce_planks", "minecraft:stone_bricks"]),
      Object.freeze(["minecraft:light_gray_concrete", "minecraft:green_concrete"]),
    ]),
    templates: Object.freeze({
      central: Object.freeze(["office", "large", "tower", "shop", "park", "park"]),
      middle: Object.freeze(["small", "shop", "large", "park", "park", "office", "parking"]),
      edge: Object.freeze(["small", "small", "park", "park", "warehouse", "shop"]),
    }),
  }),
  Object.freeze({
    id: "emergency",
    name: "§c非常警戒都市",
    description: "赤い警戒色と検問跡が目立つ緊張感のある街",
    accentBlock: "minecraft:red_concrete",
    heightOffset: 0,
    palettes: Object.freeze([
      Object.freeze(["minecraft:white_concrete", "minecraft:red_concrete"]),
      Object.freeze(["minecraft:gray_concrete", "minecraft:yellow_concrete"]),
      Object.freeze(["minecraft:brick_block", "minecraft:red_concrete"]),
      Object.freeze(["minecraft:stone_bricks", "minecraft:white_concrete"]),
    ]),
    templates: Object.freeze({
      central: Object.freeze(["office", "office", "tower", "large", "large", "shop"]),
      middle: Object.freeze(["small", "large", "office", "warehouse", "parking", "shop"]),
      edge: Object.freeze(["small", "warehouse", "parking", "parking", "shop", "park"]),
    }),
  }),
]);

const LANDMARKS = Object.freeze([
  Object.freeze({ id: "hospital", name: "救急病院" }),
  Object.freeze({ id: "fire_station", name: "消防署" }),
  Object.freeze({ id: "construction", name: "建設現場" }),
  Object.freeze({ id: "communications", name: "通信塔" }),
]);

const DISTRICTS = Object.freeze([
  Object.freeze({ id: "northwest", name: "北西地区", xSign: -1, zSign: -1 }),
  Object.freeze({ id: "northeast", name: "北東地区", xSign: 1, zSign: -1 }),
  Object.freeze({ id: "southwest", name: "南西地区", xSign: -1, zSign: 1 }),
  Object.freeze({ id: "southeast", name: "南東地区", xSign: 1, zSign: 1 }),
]);

export function createGenerationProfile(options, previousSignature = "") {
  let profile;
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const theme = randomChoice(THEMES) ?? THEMES[0];
    const landmarks = shuffle(LANDMARKS).slice(0, options.landmarkCount);
    const hotDistrict = randomChoice(DISTRICTS) ?? DISTRICTS[0];
    const roadEventCount = randomInt(options.roadEventMin, options.roadEventMax);
    const undergroundVariantOffset = randomInt(0, 3);
    const signature = `${theme.id}:${landmarks.map((entry) => entry.id).join(",")}:${hotDistrict.id}:${roadEventCount}:${undergroundVariantOffset}`;
    profile = {
      theme,
      landmarks,
      hotDistrict,
      roadEventCount,
      undergroundVariantOffset,
      signature,
    };
    if (signature !== previousSignature) break;
  }
  return profile;
}

export function describeGenerationProfile(profile) {
  if (!profile) return "街構成未抽選";
  return `${profile.theme.name}§r / 目印施設: ${profile.landmarks.map((entry) => entry.name).join("・")} / 物資密集: ${profile.hotDistrict.name} / 道路上の変化: ${profile.roadEventCount}か所`;
}
