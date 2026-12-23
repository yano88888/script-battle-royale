import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const outputDirectory = resolve(here, "..", "BattleRoyale_RP", "textures", "entity");
const WIDTH = 64;
const HEIGHT = 64;

function createCanvas(color) {
  return Array.from({ length: HEIGHT }, () => (
    Array.from({ length: WIDTH }, () => [...color])
  ));
}

function fill(canvas, x, y, width, height, color) {
  for (let py = Math.max(0, y); py < Math.min(HEIGHT, y + height); py += 1) {
    for (let px = Math.max(0, x); px < Math.min(WIDTH, x + width); px += 1) {
      canvas[py][px] = [...color];
    }
  }
}

function border(canvas, x, y, width, height, color) {
  fill(canvas, x, y, width, 1, color);
  fill(canvas, x, y + height - 1, width, 1, color);
  fill(canvas, x, y, 1, height, color);
  fill(canvas, x + width - 1, y, 1, height, color);
}

function diagonal(canvas, x, y, width, height, color, spacing = 4) {
  for (let py = 0; py < height; py += 1) {
    for (let px = 0; px < width; px += 1) {
      if ((px + py) % spacing === 0) canvas[y + py][x + px] = [...color];
    }
  }
}

function writeTga(path, canvas) {
  const header = Buffer.alloc(18);
  header[2] = 2;
  header.writeUInt16LE(WIDTH, 12);
  header.writeUInt16LE(HEIGHT, 14);
  header[16] = 32;
  header[17] = 0x28;
  const pixels = Buffer.alloc(WIDTH * HEIGHT * 4);
  let offset = 0;
  for (let y = 0; y < HEIGHT; y += 1) {
    for (let x = 0; x < WIDTH; x += 1) {
      const [red, green, blue, alpha] = canvas[y][x];
      pixels[offset] = blue;
      pixels[offset + 1] = green;
      pixels[offset + 2] = red;
      pixels[offset + 3] = alpha;
      offset += 4;
    }
  }
  writeFileSync(path, Buffer.concat([header, pixels]));
}

function voidKatana() {
  const canvas = createCanvas([8, 5, 18, 0]);
  fill(canvas, 0, 0, 14, 15, [18, 16, 28, 8]);
  diagonal(canvas, 0, 0, 14, 15, [93, 24, 171, 100], 4);
  fill(canvas, 16, 0, 15, 15, [31, 34, 49, 5]);
  border(canvas, 16, 0, 15, 15, [206, 216, 255, 55]);
  fill(canvas, 32, 0, 30, 15, [28, 18, 49, 6]);
  diagonal(canvas, 32, 0, 30, 15, [132, 45, 226, 150], 5);
  fill(canvas, 0, 16, 22, 39, [38, 22, 82, 18]);
  border(canvas, 0, 16, 22, 39, [202, 218, 255, 90]);
  diagonal(canvas, 0, 16, 22, 39, [96, 242, 255, 245], 6);
  fill(canvas, 24, 16, 14, 39, [77, 14, 135, 145]);
  diagonal(canvas, 24, 16, 14, 39, [121, 250, 255, 255], 3);
  fill(canvas, 40, 16, 22, 39, [12, 10, 24, 2]);
  border(canvas, 40, 16, 22, 39, [99, 33, 168, 70]);
  fill(canvas, 0, 56, 64, 8, [63, 18, 116, 80]);
  diagonal(canvas, 0, 56, 64, 8, [164, 239, 255, 255], 5);
  return canvas;
}

function solarGreatblade() {
  const canvas = createCanvas([24, 9, 2, 0]);
  fill(canvas, 0, 0, 14, 15, [35, 28, 29, 4]);
  diagonal(canvas, 0, 0, 14, 15, [183, 67, 16, 105], 4);
  fill(canvas, 16, 0, 15, 15, [58, 38, 20, 5]);
  border(canvas, 16, 0, 15, 15, [255, 213, 91, 95]);
  fill(canvas, 32, 0, 30, 15, [75, 28, 5, 15]);
  diagonal(canvas, 32, 0, 30, 15, [255, 146, 19, 205], 4);
  fill(canvas, 0, 16, 22, 39, [105, 24, 7, 40]);
  border(canvas, 0, 16, 22, 39, [255, 236, 131, 180]);
  diagonal(canvas, 0, 16, 22, 39, [255, 87, 7, 230], 5);
  fill(canvas, 24, 16, 14, 39, [187, 45, 4, 150]);
  diagonal(canvas, 24, 16, 14, 39, [255, 249, 154, 255], 3);
  fill(canvas, 40, 16, 22, 39, [31, 25, 30, 3]);
  border(canvas, 40, 16, 22, 39, [204, 126, 27, 80]);
  fill(canvas, 0, 56, 64, 8, [122, 42, 3, 125]);
  diagonal(canvas, 0, 56, 64, 8, [255, 242, 145, 255], 4);
  return canvas;
}

function stormSpear() {
  const canvas = createCanvas([2, 12, 24, 0]);
  fill(canvas, 0, 0, 14, 15, [10, 22, 37, 5]);
  diagonal(canvas, 0, 0, 14, 15, [10, 129, 202, 120], 4);
  fill(canvas, 16, 0, 15, 15, [25, 33, 48, 5]);
  border(canvas, 16, 0, 15, 15, [184, 228, 255, 100]);
  fill(canvas, 32, 0, 30, 15, [4, 43, 73, 18]);
  diagonal(canvas, 32, 0, 30, 15, [28, 180, 248, 210], 4);
  fill(canvas, 0, 16, 22, 39, [5, 53, 92, 38]);
  border(canvas, 0, 16, 22, 39, [199, 241, 255, 180]);
  diagonal(canvas, 0, 16, 22, 39, [31, 164, 255, 235], 5);
  fill(canvas, 24, 16, 14, 39, [5, 104, 160, 150]);
  diagonal(canvas, 24, 16, 14, 39, [141, 248, 255, 255], 3);
  fill(canvas, 40, 16, 22, 39, [7, 17, 31, 3]);
  border(canvas, 40, 16, 22, 39, [23, 123, 184, 95]);
  fill(canvas, 0, 56, 64, 8, [5, 75, 124, 125]);
  diagonal(canvas, 0, 56, 64, 8, [174, 250, 255, 255], 4);
  return canvas;
}

mkdirSync(outputDirectory, { recursive: true });
for (const [name, canvas] of [
  ["br_void_katana_3d.tga", voidKatana()],
  ["br_solar_greatblade_3d.tga", solarGreatblade()],
  ["br_storm_chain_spear_3d.tga", stormSpear()],
]) {
  const path = join(outputDirectory, name);
  writeTga(path, canvas);
  console.log(`generated ${path}`);
}
