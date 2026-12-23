import { system, world } from "@minecraft/server";

export function sleepTicks(ticks) {
  return new Promise((resolve) => system.runTimeout(() => resolve(undefined), Math.max(0, ticks)));
}

export function randomInt(min, max) {
  const low = Math.ceil(min);
  const high = Math.floor(max);
  return Math.floor(Math.random() * (high - low + 1)) + low;
}

export function randomChoice(values) {
  return values.length === 0 ? undefined : values[randomInt(0, values.length - 1)];
}

export function shuffle(values) {
  const result = [...values];
  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = randomInt(0, i);
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

export function weightedChoice(entries) {
  const total = entries.reduce((sum, entry) => sum + entry.weight, 0);
  let roll = Math.random() * total;
  for (const entry of entries) {
    roll -= entry.weight;
    if (roll <= 0) return entry.value;
  }
  return entries.length > 0 ? entries[entries.length - 1].value : undefined;
}

export function sameBlockLocation(a, b) {
  return Math.floor(a.x) === Math.floor(b.x)
    && Math.floor(a.y) === Math.floor(b.y)
    && Math.floor(a.z) === Math.floor(b.z);
}

export function distanceSquaredXZ(a, b) {
  const dx = a.x - b.x;
  const dz = a.z - b.z;
  return dx * dx + dz * dz;
}

const DIRECTIONS = ["正面", "右前", "右", "右後ろ", "後ろ", "左後ろ", "左", "左前"];

export function relativeDirection(from, yaw, target) {
  const angle = Math.atan2(from.x - target.x, target.z - from.z) * 180 / Math.PI - yaw;
  return DIRECTIONS[(Math.round(angle / 45) % 8 + 8) % 8];
}

export function formatClock(totalSeconds) {
  if (!Number.isFinite(totalSeconds) || totalSeconds < 0) return "--:--";
  const seconds = Math.max(0, Math.ceil(totalSeconds));
  const minutes = Math.floor(seconds / 60);
  return `${minutes}:${String(seconds % 60).padStart(2, "0")}`;
}

export function broadcast(message) {
  contentLog(`broadcast: ${message}`);
  world.sendMessage(`§6[BR]§r ${message}`);
}

export function describeError(error) {
  return error instanceof Error ? `${error.name}: ${error.message}` : String(error);
}

export function contentLog(message) {
  console.log(`[Script Battle Royale] ${message}`);
}

export function contentError(context, error) {
  const details = describeError(error);
  const stack = error instanceof Error && error.stack ? `\n${error.stack}` : "";
  console.error(`[Script Battle Royale ERROR] ${context}: ${details}${stack}`);
}

export function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}
