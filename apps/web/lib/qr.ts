/**
 * Minimal, zero-dependency ISO/IEC 18004 QR Code encoder (Byte mode, ECC Level L, Versions 1-8).
 * Generates a crisp SVG string for pairing URLs completely offline.
 */

const EXP = new Uint8Array(512);
const LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    EXP[i] = x;
    LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
})();

function gfMul(a: number, b: number): number {
  if (a === 0 || b === 0) return 0;
  return EXP[LOG[a] + LOG[b]];
}

function rsGenerator(degree: number): number[] {
  let poly = [1];
  for (let i = 0; i < degree; i++) {
    const next = new Array(poly.length + 1).fill(0);
    const factor = EXP[i];
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], factor);
    }
    poly = next;
  }
  return poly;
}

function rsEncode(data: number[], ecCount: number): number[] {
  const gen = rsGenerator(ecCount);
  const res = new Array(data.length + ecCount).fill(0);
  for (let i = 0; i < data.length; i++) res[i] = data[i];
  for (let i = 0; i < data.length; i++) {
    const coef = res[i];
    if (coef !== 0) {
      for (let j = 0; j < gen.length; j++) {
        res[i + j] ^= gfMul(gen[j], coef);
      }
    }
  }
  return res.slice(data.length);
}

// Version 1..8 ECC-L capacities (single block for 1-5, 2 blocks for 6-8)
const VERSIONS: {
  ver: number;
  size: number;
  dataCap: number;
  ecPerBlock: number;
  blocks: number;
  align: number[];
}[] = [
  { ver: 1, size: 21, dataCap: 19, ecPerBlock: 7, blocks: 1, align: [] },
  { ver: 2, size: 25, dataCap: 34, ecPerBlock: 10, blocks: 1, align: [6, 18] },
  { ver: 3, size: 29, dataCap: 55, ecPerBlock: 15, blocks: 1, align: [6, 22] },
  { ver: 4, size: 33, dataCap: 80, ecPerBlock: 20, blocks: 1, align: [6, 26] },
  { ver: 5, size: 37, dataCap: 108, ecPerBlock: 26, blocks: 1, align: [6, 30] },
  { ver: 6, size: 41, dataCap: 136, ecPerBlock: 18, blocks: 2, align: [6, 34] },
  { ver: 7, size: 45, dataCap: 156, ecPerBlock: 20, blocks: 2, align: [6, 22, 38] },
  { ver: 8, size: 49, dataCap: 194, ecPerBlock: 24, blocks: 2, align: [6, 24, 42] },
];

function placeFinder(grid: number[][], reserved: boolean[][], r0: number, c0: number) {
  for (let dr = -1; dr <= 7; dr++) {
    for (let dc = -1; dc <= 7; dc++) {
      const r = r0 + dr;
      const c = c0 + dc;
      if (r < 0 || c < 0 || r >= grid.length || c >= grid.length) continue;
      reserved[r][c] = true;
      if (dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6) {
        const on =
          dr === 0 ||
          dr === 6 ||
          dc === 0 ||
          dc === 6 ||
          (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4);
        grid[r][c] = on ? 1 : 0;
      } else {
        grid[r][c] = 0;
      }
    }
  }
}

function placeAlignment(grid: number[][], reserved: boolean[][], r0: number, c0: number) {
  for (let dr = -2; dr <= 2; dr++) {
    for (let dc = -2; dc <= 2; dc++) {
      const r = r0 + dr;
      const c = c0 + dc;
      reserved[r][c] = true;
      grid[r][c] =
        Math.abs(dr) === 2 || Math.abs(dc) === 2 || (dr === 0 && dc === 0) ? 1 : 0;
    }
  }
}

// Precomputed 15-bit format info for ECC-L (01) and masks 0..7 (with BCH + XOR 0x5412)
const FORMAT_L = [0x77c4, 0x72f3, 0x7daa, 0x789d, 0x662f, 0x6318, 0x6c41, 0x6976];
const VERSION_INFO: Record<number, number> = {
  7: 0x07c94,
  8: 0x085bc,
};

export function encodeQrMatrix(text: string): number[][] {
  const bytes = new TextEncoder().encode(text);
  const spec = VERSIONS.find((v) => bytes.length + 2 <= v.dataCap) ?? VERSIONS[VERSIONS.length - 1];
  const n = spec.size;

  // Build bit stream (Byte mode 0100 + 8-bit length + payload + terminator + padding)
  const bits: number[] = [];
  const pushBits = (val: number, len: number) => {
    for (let i = len - 1; i >= 0; i--) bits.push((val >> i) & 1);
  };
  pushBits(0b0100, 4);
  pushBits(Math.min(bytes.length, spec.dataCap - 2), 8);
  for (let i = 0; i < Math.min(bytes.length, spec.dataCap - 2); i++) {
    pushBits(bytes[i], 8);
  }
  pushBits(0, Math.min(4, spec.dataCap * 8 - bits.length));
  while (bits.length % 8 !== 0) bits.push(0);

  const codewords: number[] = [];
  for (let i = 0; i < bits.length; i += 8) {
    let b = 0;
    for (let j = 0; j < 8; j++) b = (b << 1) | bits[i + j];
    codewords.push(b);
  }
  let padIdx = 0;
  while (codewords.length < spec.dataCap) {
    codewords.push(padIdx % 2 === 0 ? 0xec : 0x11);
    padIdx++;
  }

  // Split into blocks & compute EC
  const blockLen = Math.floor(spec.dataCap / spec.blocks);
  const dataBlocks: number[][] = [];
  const ecBlocks: number[][] = [];
  for (let b = 0; b < spec.blocks; b++) {
    const slice = codewords.slice(b * blockLen, (b + 1) * blockLen);
    dataBlocks.push(slice);
    ecBlocks.push(rsEncode(slice, spec.ecPerBlock));
  }

  const finalBytes: number[] = [];
  for (let i = 0; i < blockLen; i++) {
    for (let b = 0; b < spec.blocks; b++) finalBytes.push(dataBlocks[b][i]);
  }
  for (let i = 0; i < spec.ecPerBlock; i++) {
    for (let b = 0; b < spec.blocks; b++) finalBytes.push(ecBlocks[b][i]);
  }

  const finalBits: number[] = [];
  for (const byte of finalBytes) {
    for (let i = 7; i >= 0; i--) finalBits.push((byte >> i) & 1);
  }

  const grid = Array.from({ length: n }, () => Array(n).fill(0));
  const reserved = Array.from({ length: n }, () => Array(n).fill(false));

  placeFinder(grid, reserved, 0, 0);
  placeFinder(grid, reserved, 0, n - 7);
  placeFinder(grid, reserved, n - 7, 0);

  // Timing patterns
  for (let i = 8; i < n - 8; i++) {
    reserved[6][i] = true;
    reserved[i][6] = true;
    grid[6][i] = i % 2 === 0 ? 1 : 0;
    grid[i][6] = i % 2 === 0 ? 1 : 0;
  }

  // Alignment patterns
  for (const r of spec.align) {
    for (const c of spec.align) {
      if (!reserved[r][c]) placeAlignment(grid, reserved, r, c);
    }
  }

  // Dark module & reserve format strips
  reserved[n - 8][8] = true;
  grid[n - 8][8] = 1;
  for (let i = 0; i < 9; i++) {
    if (i < n) {
      reserved[8][i] = true;
      reserved[i][8] = true;
    }
  }
  for (let i = 0; i < 8; i++) {
    reserved[8][n - 1 - i] = true;
    reserved[n - 1 - i][8] = true;
  }

  // Version info for >= 7
  if (VERSION_INFO[spec.ver]) {
    const vInfo = VERSION_INFO[spec.ver];
    for (let i = 0; i < 18; i++) {
      const bit = (vInfo >> i) & 1;
      const r = Math.floor(i / 3);
      const c = n - 11 + (i % 3);
      reserved[r][c] = true;
      reserved[c][r] = true;
      grid[r][c] = bit;
      grid[c][r] = bit;
    }
  }

  // Place data bits in zig-zag columns
  let bitIdx = 0;
  let up = true;
  for (let col = n - 1; col > 0; col -= 2) {
    if (col === 6) col--;
    for (let step = 0; step < n; step++) {
      const r = up ? n - 1 - step : step;
      for (const dc of [0, -1]) {
        const c = col + dc;
        if (!reserved[r][c]) {
          const bit = bitIdx < finalBits.length ? finalBits[bitIdx++] : 0;
          grid[r][c] = bit;
        }
      }
    }
    up = !up;
  }

  // Apply Mask 0 ((r + c) % 2 === 0)
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (!reserved[r][c] && (r + c) % 2 === 0) {
        grid[r][c] ^= 1;
      }
    }
  }

  // Write format info for mask 0 (ISO/IEC 18004: bit 14 is MSB at (8,0) & (n-1,8), bit 0 is LSB at (0,8) & (8,n-1))
  const fmt = FORMAT_L[0];
  for (let i = 0; i < 15; i++) {
    const bit = (fmt >> i) & 1;
    // Copy 1: around top-left finder
    if (i <= 5) grid[i][8] = bit;
    else if (i === 6) grid[7][8] = bit;
    else if (i === 7) grid[8][8] = bit;
    else if (i === 8) grid[8][7] = bit;
    else grid[8][14 - i] = bit;

    // Copy 2: bottom-left vertical (bits 14..8) + top-right horizontal (bits 7..0)
    if (i <= 7) grid[8][n - 1 - i] = bit;
    else grid[n - 1 - (14 - i)][8] = bit;
  }

  return grid;
}

export function qrToSvgDataUrl(text: string): string {
  const matrix = encodeQrMatrix(text);
  const n = matrix.length;
  const quiet = 4;
  const total = n + quiet * 2;
  let rects = "";
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (matrix[r][c]) {
        rects += `<rect x="${c + quiet}" y="${r + quiet}" width="1" height="1" fill="#111536"/>`;
      }
    }
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${total}" shape-rendering="crispEdges"><rect width="${total}" height="${total}" fill="#ffffff"/>${rects}</svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}
