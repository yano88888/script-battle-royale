import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { deflateSync } from "node:zlib";

const here = dirname(fileURLToPath(import.meta.url));
const resourceRoot = resolve(here, "..", "BattleRoyale_RP", "textures");

function canvas(width, height, color = [0, 0, 0, 0]) {
  return Array.from({ length: height }, () => Array.from({ length: width }, () => [...color]));
}

function fill(image, x, y, width, height, color) {
  for (let py = Math.max(0, Math.floor(y)); py < Math.min(image.length, Math.ceil(y + height)); py += 1) {
    for (let px = Math.max(0, Math.floor(x)); px < Math.min(image[0].length, Math.ceil(x + width)); px += 1) {
      image[py][px] = [...color];
    }
  }
}

function border(image, x, y, width, height, color, thickness = 1) {
  fill(image, x, y, width, thickness, color);
  fill(image, x, y + height - thickness, width, thickness, color);
  fill(image, x, y, thickness, height, color);
  fill(image, x + width - thickness, y, thickness, height, color);
}

function diagonalPattern(image, x, y, width, height, color, spacing = 5) {
  for (let py = 0; py < height; py += 1) {
    for (let px = 0; px < width; px += 1) {
      if ((px + py) % spacing === 0) image[y + py][x + px] = [...color];
    }
  }
}

function line(image, x0, y0, x1, y1, thickness, color) {
  const dx = Math.abs(x1 - x0);
  const sx = x0 < x1 ? 1 : -1;
  const dy = -Math.abs(y1 - y0);
  const sy = y0 < y1 ? 1 : -1;
  let error = dx + dy;
  let x = x0;
  let y = y0;
  while (true) {
    fill(image, x - Math.floor(thickness / 2), y - Math.floor(thickness / 2), thickness, thickness, color);
    if (x === x1 && y === y1) break;
    const doubled = 2 * error;
    if (doubled >= dy) {
      error += dy;
      x += sx;
    }
    if (doubled <= dx) {
      error += dx;
      y += sy;
    }
  }
}

function writeTga(path, image) {
  const height = image.length;
  const width = image[0].length;
  const header = Buffer.alloc(18);
  header[2] = 2;
  header.writeUInt16LE(width, 12);
  header.writeUInt16LE(height, 14);
  header[16] = 32;
  header[17] = 0x28;
  const pixels = Buffer.alloc(width * height * 4);
  let offset = 0;
  for (const row of image) {
    for (const [red, green, blue, alpha] of row) {
      pixels[offset] = blue;
      pixels[offset + 1] = green;
      pixels[offset + 2] = red;
      pixels[offset + 3] = alpha;
      offset += 4;
    }
  }
  writeFileSync(path, Buffer.concat([header, pixels]));
}

const crcTable = Array.from({ length: 256 }, (_, index) => {
  let value = index;
  for (let bit = 0; bit < 8; bit += 1) value = (value & 1) ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
  return value >>> 0;
});

function crc32(buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) crc = crcTable[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const typeBuffer = Buffer.from(type, "ascii");
  const size = Buffer.alloc(4);
  size.writeUInt32BE(data.length);
  const checksum = Buffer.alloc(4);
  checksum.writeUInt32BE(crc32(Buffer.concat([typeBuffer, data])));
  return Buffer.concat([size, typeBuffer, data, checksum]);
}

function writePng(path, image) {
  const height = image.length;
  const width = image[0].length;
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 6;
  const scanlines = [];
  for (const row of image) scanlines.push(Buffer.from([0, ...row.flat()]));
  writeFileSync(path, Buffer.concat([
    Buffer.from("89504e470d0a1a0a", "hex"),
    pngChunk("IHDR", header),
    pngChunk("IDAT", deflateSync(Buffer.concat(scanlines), { level: 9 })),
    pngChunk("IEND", Buffer.alloc(0)),
  ]));
}

function materialTexture(base, accent, glow) {
  const image = canvas(64, 64);
  fill(image, 0, 0, 64, 64, base);
  fill(image, 0, 0, 16, 16, accent);
  diagonalPattern(image, 0, 0, 16, 16, glow, 5);
  fill(image, 16, 0, 16, 16, [accent[0] + 18, accent[1] + 18, accent[2] + 18, 235]);
  border(image, 16, 0, 16, 16, glow, 2);
  fill(image, 32, 0, 32, 16, accent);
  diagonalPattern(image, 32, 0, 32, 16, glow, 6);
  fill(image, 0, 16, 24, 32, base);
  border(image, 0, 16, 24, 32, accent, 2);
  diagonalPattern(image, 0, 16, 24, 32, glow, 7);
  fill(image, 24, 16, 24, 32, accent);
  diagonalPattern(image, 24, 16, 24, 32, glow, 4);
  fill(image, 48, 16, 16, 32, base);
  border(image, 48, 16, 16, 32, glow, 1);
  fill(image, 0, 48, 64, 16, accent);
  diagonalPattern(image, 0, 48, 64, 16, glow, 5);
  return image;
}

function repeaterIcon() {
  const image = canvas(128, 128);
  line(image, 30, 104, 82, 42, 13, [8, 28, 48, 255]);
  line(image, 31, 102, 81, 43, 5, [33, 200, 255, 255]);
  line(image, 52, 62, 105, 42, 10, [13, 44, 71, 255]);
  line(image, 53, 61, 104, 42, 3, [111, 244, 255, 255]);
  line(image, 70, 29, 108, 55, 8, [26, 91, 134, 255]);
  line(image, 70, 29, 108, 55, 2, [190, 252, 255, 255]);
  fill(image, 22, 93, 20, 18, [16, 20, 33, 255]);
  border(image, 22, 93, 20, 18, [96, 226, 255, 255], 3);
  return image;
}

function cannonIcon() {
  const image = canvas(128, 128);
  line(image, 30, 105, 82, 42, 19, [61, 20, 7, 255]);
  line(image, 31, 103, 81, 43, 7, [240, 75, 9, 255]);
  line(image, 44, 86, 91, 30, 22, [96, 32, 7, 255]);
  line(image, 46, 84, 92, 31, 8, [255, 133, 19, 255]);
  fill(image, 76, 20, 31, 27, [80, 25, 8, 255]);
  border(image, 76, 20, 31, 27, [255, 217, 83, 255], 5);
  fill(image, 18, 91, 24, 24, [39, 23, 22, 255]);
  border(image, 18, 91, 24, 24, [212, 79, 16, 255], 3);
  return image;
}

function wandIcon() {
  const image = canvas(128, 128);
  line(image, 29, 108, 83, 43, 12, [8, 39, 61, 255]);
  line(image, 30, 106, 82, 44, 4, [84, 218, 255, 255]);
  line(image, 41, 93, 55, 106, 6, [204, 251, 255, 255]);
  fill(image, 70, 24, 29, 29, [51, 169, 224, 255]);
  border(image, 70, 24, 29, 29, [211, 252, 255, 255], 4);
  fill(image, 78, 15, 13, 46, [112, 230, 255, 230]);
  fill(image, 62, 32, 45, 13, [112, 230, 255, 230]);
  fill(image, 78, 31, 13, 13, [236, 255, 255, 255]);
  return image;
}

const entityDirectory = join(resourceRoot, "entity");
const itemDirectory = join(resourceRoot, "items");
mkdirSync(entityDirectory, { recursive: true });
mkdirSync(itemDirectory, { recursive: true });

const definitions = [
  {
    stem: "br_storm_repeater",
    texture: materialTexture([5, 18, 31, 5], [9, 91, 139, 105], [101, 238, 255, 255]),
    icon: repeaterIcon(),
  },
  {
    stem: "br_ember_cannon",
    texture: materialTexture([39, 13, 5, 5], [149, 39, 6, 110], [255, 207, 73, 255]),
    icon: cannonIcon(),
  },
  {
    stem: "br_frost_wand",
    texture: materialTexture([5, 31, 48, 5], [31, 138, 188, 105], [213, 252, 255, 255]),
    icon: wandIcon(),
  },
];

for (const definition of definitions) {
  writeTga(join(entityDirectory, `${definition.stem}_3d.tga`), definition.texture);
  writePng(join(itemDirectory, `${definition.stem}.png`), definition.icon);
  console.log(`generated ${definition.stem} texture and icon`);
}
