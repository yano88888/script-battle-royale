export const VAULT_GATE = "minecraft:iron_block";
export const VAULT_SEALED_CACHE = "minecraft:chiseled_deepslate";
export const VAULT_GUIDE_LIGHT = "minecraft:ochre_froglight";

function getEntranceGuide(config, id, at, route, wall) {
  const entrance = config.UNDERGROUND.entrances.find((entry) => entry.id === id);
  if (!entrance) return undefined;

  const { center } = config.MAP;
  const { floorY, routeOffsets } = config.UNDERGROUND;
  const roof = { x: center.x + entrance.x, y: center.y + 5, z: center.z + entrance.z };
  const surfaceFacing = entrance.dx > 0 ? 4 : entrance.dx < 0 ? 5 : entrance.dz > 0 ? 2 : 3;
  const vaultFacing = entrance.dx > 0 ? 5 : entrance.dx < 0 ? 4 : entrance.dz > 0 ? 3 : 2;
  const sideOffset = entrance.dx * entrance.z - entrance.dz * entrance.x;
  const innerRoute = routeOffsets.filter((offset) => Math.sign(offset) === Math.sign(route))
    .reduce((nearest, offset) => Math.abs(offset) < Math.abs(nearest) ? offset : nearest, route);
  const hasParallelRoute = Math.abs(innerRoute) < Math.abs(route)
    && routeOffsets.includes(sideOffset) && routeOffsets.includes(-sideOffset);
  const innerDepth = Math.abs(innerRoute) - Math.abs(route);
  const routePoints = hasParallelRoute ? [
    at(sideOffset, 0, innerDepth),
    at(-sideOffset, 0, innerDepth),
    at(-sideOffset, 0, 0),
    at(0, 0, 0),
    at(0, 0, wall - 2),
  ] : [];
  return {
    surface: { ...roof, y: center.y },
    roof,
    direction: { x: entrance.dx, z: entrance.dz },
    surfaceSign: { x: roof.x - entrance.dx, y: roof.y - 1, z: roof.z - entrance.dz },
    vaultSign: at(0, 5, wall - 1),
    surfaceFacing,
    vaultFacing,
    landing: {
      x: roof.x + entrance.dx * (center.y - 1 - floorY),
      y: floorY,
      z: roof.z + entrance.dz * (center.y - 1 - floorY),
    },
    routePoints,
  };
}

function box(at, left, bottom, near, right, top, far) {
  const a = at(left, bottom, near);
  const b = at(right, top, far);
  return {
    from: { x: Math.min(a.x, b.x), y: a.y, z: Math.min(a.z, b.z) },
    to: { x: Math.max(a.x, b.x), y: b.y, z: Math.max(a.z, b.z) },
  };
}

export function getVaultLayouts(config) {
  if (!config.UNDERGROUND.enabled) return [];
  const { center, halfSize } = config.MAP;
  const { floorY, halfLength, corridorHalfWidth, routeOffsets } = config.UNDERGROUND;
  const routeReach = Math.min(halfLength, halfSize - 12);
  const wall = corridorHalfWidth + 1;
  const roomStart = wall + 6;
  // 枝が中央を横切る既存の路線・交差点へ重ならない設定だけを使う。
  if (routeReach < 8 || routeOffsets.some((offset) => Math.abs(offset) <= 8 + corridorHalfWidth)) return [];
  const sites = [
    { id: "north", label: "北", dx: 0, dz: -1, route: Math.min(...routeOffsets) },
    { id: "south", label: "南", dx: 0, dz: 1, route: Math.max(...routeOffsets) },
    { id: "west", label: "西", dx: -1, dz: 0, route: Math.min(...routeOffsets) },
    { id: "east", label: "東", dx: 1, dz: 0, route: Math.max(...routeOffsets) },
  ];
  return sites.flatMap(({ id, label, dx, dz, route }) => {
    // 外周路線の中央から外向きに分岐。交差点や階段の範囲を避ける。
    if (!Number.isFinite(route) || Math.abs(route) < 50 || Math.abs(route) > routeReach || Math.abs(route) + roomStart + 15 > halfSize) return [];
    if (Math.sign(route) !== (dx || dz)) return [];
    const at = (side, up, depth) => ({
      x: center.x + Math.abs(dx) * route + dz * side + dx * depth,
      y: floorY + up,
      z: center.z + Math.abs(dz) * route - dx * side + dz * depth,
    });
    return [{
      id,
      label,
      at,
      wall,
      roomStart,
      entrance: at(0, 1, wall - 1),
      entranceLamp: at(0, 5, wall),
      guide: getEntranceGuide(config, id, at, route, wall),
      gate: box(at, -2, 1, roomStart, 2, 4, roomStart),
      cache: at(0, 1, roomStart + 13),
      guardPositions: [[-3, 6], [3, 6], [0, 10]].map(([side, depth]) => {
        const point = at(side, 1, roomStart + depth);
        return { x: point.x + 0.5, y: point.y, z: point.z + 0.5 };
      }),
      branchBounds: box(at, -3, -1, wall, 3, 6, roomStart - 1),
      roomBounds: box(at, -7, -1, roomStart, 7, 6, roomStart + 15),
    }];
  });
}

export function buildVaultPlan(site) {
  const { at, wall, roomStart } = site;
  const operations = [];
  const fill = (block, left, bottom, near, right, top, far) => {
    operations.push({ ...box(at, left, bottom, near, right, top, far), block });
  };
  const point = (block, location) => operations.push({ from: location, to: location, block });
  if (site.guide) buildEntranceGuide(site.guide, operations);
  operations.push(
    { ...site.branchBounds, block: "minecraft:deepslate_tiles" },
    { ...site.roomBounds, block: "minecraft:deepslate_tiles" },
  );
  fill("minecraft:air", -2, 1, wall, 2, 4, roomStart);
  fill("minecraft:air", -6, 1, roomStart + 1, 6, 5, roomStart + 14);
  for (let side = -3; side <= 3; side += 1) {
    fill(side % 2 === 0 ? "minecraft:yellow_concrete" : "minecraft:black_concrete", side, 0, wall - 2, side, 0, roomStart);
  }
  fill("minecraft:polished_blackstone_bricks", -3, 5, wall, 3, 5, wall);
  for (const side of [-3, 3]) {
    fill("minecraft:polished_blackstone_bricks", side, 1, wall, side, 4, wall);
    point(VAULT_GUIDE_LIGHT, at(side, 3, wall));
    point(VAULT_GUIDE_LIGHT, at(side, 5, wall));
  }
  point("minecraft:redstone_block", site.entranceLamp);
  operations.push({ ...site.gate, block: VAULT_GATE });
  for (const side of [-5, 5]) {
    for (const depth of [3, 8, 12]) {
      point("minecraft:sea_lantern", at(side, 5, roomStart + depth));
    }
    fill("minecraft:spruce_planks", side, 1, roomStart + 10, side, 2, roomStart + 12);
  }
  fill("minecraft:yellow_concrete", -3, 0, roomStart + 11, 3, 0, roomStart + 14);
  fill("minecraft:polished_blackstone_bricks", -2, 0, roomStart + 12, 2, 0, roomStart + 13);
  for (const side of [-3, 3]) {
    point(VAULT_GUIDE_LIGHT, at(side, 0, roomStart + 11));
    point(VAULT_GUIDE_LIGHT, at(side, 0, roomStart + 14));
  }
  point(VAULT_GUIDE_LIGHT, at(0, 5, roomStart + 13));
  point(VAULT_SEALED_CACHE, site.cache);
  return operations;
}

function buildEntranceGuide(guide, operations) {
  const { roof, direction, landing, routePoints } = guide;
  const tile = (block, from, to = from) => operations.push({ block, from, to });
  const trim = (side, depth, y) => ({
    x: roof.x + direction.z * side + direction.x * depth,
    y: roof.y + y,
    z: roof.z - direction.x * side + direction.z * depth,
  });
  const canopy = box((side, up, depth) => trim(side, depth, up), -3, 0, -1, 3, 0, 1);
  tile("minecraft:yellow_stained_glass", canopy.from, canopy.to);
  for (let side = -3; side <= 3; side += 1) {
    tile(side % 3 === 0 ? VAULT_GUIDE_LIGHT : "minecraft:polished_blackstone_bricks", trim(side, -1, 0));
    tile(side === 0 ? VAULT_GUIDE_LIGHT : "minecraft:yellow_concrete", trim(side, 0, -1));
  }
  for (const side of [-3, 3]) {
    tile(VAULT_GUIDE_LIGHT, trim(side, 0, 1));
    tile(VAULT_GUIDE_LIGHT, trim(side, 0, -3));
  }
  for (let index = 0; index < routePoints.length; index += 1) {
    const from = index === 0 ? landing : routePoints[index - 1];
    const to = routePoints[index];
    const dx = Math.sign(to.x - from.x);
    const dz = Math.sign(to.z - from.z);
    const length = Math.abs(to.x - from.x) + Math.abs(to.z - from.z);
    for (let step = 0; step <= length; step += 1) {
      tile(step % 6 === 0 || step === length ? VAULT_GUIDE_LIGHT : "minecraft:yellow_concrete", {
        x: from.x + dx * step, y: from.y, z: from.z + dz * step,
      });
    }
  }
}
