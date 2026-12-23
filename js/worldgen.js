// Motor puro de geração e importação de mapa mundial (~78.500 tiles).
// Inspirado no estilo continental + fiordes + arquipélagos laterais + rios sinuosos.
(function (root, factory) {
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = factory();
  } else {
    root.CDR_WORLDGEN = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : window, function () {
  'use strict';

  const BIOMES = [
    { id: 0, key: 'DEEP_SEA', name: 'Oceano Profundo', walkable: false, cost: 99, atlas: [28, 62, 102], parch: [194, 180, 152] },
    { id: 1, key: 'SHALLOW_SEA', name: 'Mar Raso / Estreito', walkable: false, cost: 99, atlas: [54, 109, 152], parch: [210, 196, 168] },
    { id: 2, key: 'RIVER', name: 'Rio / Canal', walkable: true, cost: 3, atlas: [70, 134, 184], parch: [164, 178, 176] },
    { id: 3, key: 'COAST', name: 'Costa / Praia', walkable: true, cost: 1, atlas: [214, 195, 144], parch: [228, 212, 174] },
    { id: 4, key: 'PLAINS', name: 'Planície', walkable: true, cost: 1, atlas: [122, 156, 86], parch: [222, 206, 168] },
    { id: 5, key: 'FOREST', name: 'Floresta', walkable: true, cost: 2, atlas: [68, 112, 62], parch: [192, 182, 144] },
    { id: 6, key: 'HILLS', name: 'Colinas', walkable: true, cost: 2, atlas: [148, 131, 90], parch: [194, 175, 140] },
    { id: 7, key: 'MOUNTAIN', name: 'Montanha', walkable: false, cost: 99, atlas: [120, 112, 106], parch: [160, 144, 118] },
    { id: 8, key: 'SNOW', name: 'Pico Nevado', walkable: false, cost: 99, atlas: [232, 236, 240], parch: [238, 230, 212] },
  ];

  const KINGDOM_TEMPLATES = [
    { id: 1, name: 'Reino do Norte', color: [59, 130, 246], hex: '#3b82f6', target: [0.24, 0.42] },
    { id: 2, name: 'Império Solar', color: [212, 164, 77], hex: '#d4a44d', target: [0.50, 0.46] },
    { id: 3, name: 'Liga Costeira', color: [16, 185, 129], hex: '#10b981', target: [0.71, 0.50] },
    { id: 4, name: 'Clã das Ilhas', color: [168, 85, 247], hex: '#a855f7', target: [0.90, 0.68] },
    { id: 5, name: 'Marca Ocidental', color: [239, 68, 68], hex: '#ef4444', target: [0.09, 0.52] },
    { id: 6, name: 'Ducado Boreal', color: [6, 182, 212], hex: '#06b6d4', target: [0.43, 0.28] },
  ];

  const TOWN_SYLLABLES_A = ['Val', 'Mor', 'Cor', 'Ald', 'Bel', 'Tor', 'Ped', 'Aur', 'Mon', 'Fer', 'Sol', 'Riv', 'Cas', 'Dra', 'Oli', 'Bra'];
  const TOWN_SYLLABLES_B = ['en', 'ia', 'os', 'um', 'ar', 'im', 'or', 'al', 'es', 'an', 'ed', 'ov'];
  const TOWN_SUFFIX = ['burg', 'fort', 'mar', 'vale', 'monte', 'porto', 'gard', 'vau', 'alta', 'campo', 'pedra', 'coroa'];

  function createRng(seed) {
    let s = (Number(seed) >>> 0) || 20261223;
    return function rand() {
      s = (s + 0x6d2b79f5) >>> 0;
      let t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function hash2D(ix, iy, seed) {
    let h = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 1442695041);
    h = (h ^ (h >>> 13)) >>> 0;
    h = Math.imul(h, 1274126177) >>> 0;
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }

  function smoothstep(t) {
    return t * t * (3 - 2 * t);
  }

  function valueNoise2D(x, y, seed) {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const fx = smoothstep(x - ix);
    const fy = smoothstep(y - iy);
    const v00 = hash2D(ix, iy, seed);
    const v10 = hash2D(ix + 1, iy, seed);
    const v01 = hash2D(ix, iy + 1, seed);
    const v11 = hash2D(ix + 1, iy + 1, seed);
    const a = v00 + (v10 - v00) * fx;
    const b = v01 + (v11 - v01) * fx;
    return a + (b - a) * fy;
  }

  function fbm(x, y, seed, octaves) {
    let sum = 0;
    let amp = 0.5;
    let freq = 1;
    let norm = 0;
    for (let i = 0; i < octaves; i++) {
      sum += amp * valueNoise2D(x * freq, y * freq, seed + i * 97);
      norm += amp;
      amp *= 0.5;
      freq *= 2.03;
    }
    return sum / norm;
  }

  function ellipseField(nx, ny, cx, cy, rx, ry, rot) {
    let dx = nx - cx;
    let dy = ny - cy;
    if (rot) {
      const c = Math.cos(rot);
      const s = Math.sin(rot);
      const tx = dx * c - dy * s;
      const ty = dx * s + dy * c;
      dx = tx;
      dy = ty;
    }
    const q = Math.sqrt((dx / rx) * (dx / rx) + (dy / ry) * (dy / ry));
    return 1 - q;
  }

  function isWaterBiome(b) {
    return b === 0 || b === 1 || b === 2;
  }

  function isOceanBiome(b) {
    return b === 0 || b === 1;
  }

  function makeTownName(rand, type) {
    const a = TOWN_SYLLABLES_A[Math.floor(rand() * TOWN_SYLLABLES_A.length)];
    const b = TOWN_SYLLABLES_B[Math.floor(rand() * TOWN_SYLLABLES_B.length)];
    const c = TOWN_SUFFIX[Math.floor(rand() * TOWN_SUFFIX.length)];
    if (type === 'bandit') return `Refúgio de ${a}${b}`;
    if (type === 'port') return `Porto ${a}${b}`;
    if (type === 'capital') return `${a}${b}${c}`;
    return `${a}${c}`;
  }

  // BFS linear O(W*H) para calcular distância da água em qualquer direção.
  function computeDistFromOcean(biome, w, h, onlyOcean) {
    const total = w * h;
    const dist = new Int16Array(total);
    dist.fill(-1);
    const queue = new Int32Array(total);
    let head = 0;
    let tail = 0;

    for (let i = 0; i < total; i++) {
      const isSeed = onlyOcean ? isOceanBiome(biome[i]) : isWaterBiome(biome[i]);
      if (isSeed) {
        dist[i] = 0;
        queue[tail++] = i;
      }
    }

    while (head < tail) {
      const cur = queue[head++];
      const x = cur % w;
      const y = (cur - x) / w;
      const nd = dist[cur] + 1;

      if (x > 0 && dist[cur - 1] === -1) { dist[cur - 1] = nd; queue[tail++] = cur - 1; }
      if (x < w - 1 && dist[cur + 1] === -1) { dist[cur + 1] = nd; queue[tail++] = cur + 1; }
      if (y > 0 && dist[cur - w] === -1) { dist[cur - w] = nd; queue[tail++] = cur - w; }
      if (y < h - 1 && dist[cur + w] === -1) { dist[cur + w] = nd; queue[tail++] = cur + w; }
    }
    return dist;
  }

  // Carva um canal/rio sinuoso com largura afunilada usando ruído suave.
  function carveWindingCurve(target, w, h, x0, y0, x1, y1, rStart, rEnd, seed, valueToSet, wobbleAmp, onlyOnLand) {
    const steps = Math.max(24, Math.ceil(Math.hypot((x1 - x0) * w, (y1 - y0) * h) * 1.35));
    const dx = x1 - x0;
    const dy = y1 - y0;
    const len = Math.hypot(dx, dy) || 1;
    const px = -dy / len;
    const py = dx / len;

    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const env = Math.sin(t * Math.PI);
      const n1 = (valueNoise2D(t * 5.2, 1.3, seed) - 0.5) * 2;
      const n2 = (valueNoise2D(t * 11.7, 7.1, seed + 41) - 0.5) * 0.7;
      const off = (n1 + n2) * wobbleAmp * (0.35 + env * 0.65);

      const cx = (x0 + dx * t + px * off) * w;
      const cy = (y0 + dy * t + py * off) * h;
      const r = rStart + (rEnd - rStart) * t;
      const rCeil = Math.ceil(r);

      const minX = Math.max(0, Math.floor(cx - rCeil));
      const maxX = Math.min(w - 1, Math.ceil(cx + rCeil));
      const minY = Math.max(0, Math.floor(cy - rCeil));
      const maxY = Math.min(h - 1, Math.ceil(cy + rCeil));

      for (let iy = minY; iy <= maxY; iy++) {
        for (let ix = minX; ix <= maxX; ix++) {
          const d = Math.hypot(ix - cx, iy - cy);
          if (d <= r) {
            const idx = iy * w + ix;
            if (!onlyOnLand || target[idx] >= 3) {
              target[idx] = valueToSet;
            }
          }
        }
      }
    }
  }

  function assignKingdomsAndSettlements(world, opts) {
    const { width: w, height: h, biome, seed } = world;
    const rand = createRng(seed + 7771);
    const total = w * h;
    const kingdomCount = Math.max(3, Math.min(6, Number(opts.kingdoms) || 5));

    const distLand = computeDistFromOcean(biome, w, h, false);
    const kingdoms = [];
    const settlements = [];

    function findNearestWalkable(tx, ty, maxR, minOceanDist) {
      const sx = Math.max(2, Math.min(w - 3, Math.round(tx * w)));
      const sy = Math.max(2, Math.min(h - 3, Math.round(ty * h)));
      for (let r = 0; r <= maxR; r++) {
        for (let dy = -r; dy <= r; dy++) {
          for (let dx = -r; dx <= r; dx++) {
            if (Math.abs(dx) !== r && Math.abs(dy) !== r) continue;
            const x = sx + dx;
            const y = sy + dy;
            if (x < 2 || y < 2 || x >= w - 2 || y >= h - 2) continue;
            const idx = y * w + x;
            if (biome[idx] >= 3 && biome[idx] <= 6 && distLand[idx] >= minOceanDist) {
              return { x, y };
            }
          }
        }
      }
      return null;
    }

    for (let i = 0; i < kingdomCount; i++) {
      const tpl = KINGDOM_TEMPLATES[i];
      const pos =
        findNearestWalkable(tpl.target[0], tpl.target[1], 45, 2) ||
        findNearestWalkable(tpl.target[0], tpl.target[1], 90, 1);
      if (!pos) continue;

      const capName = makeTownName(rand, 'capital');
      kingdoms.push({
        id: tpl.id,
        name: tpl.name,
        hex: tpl.hex,
        color: tpl.color,
        capital: pos,
        capitalName: capName,
        tiles: 0,
      });
      settlements.push({
        id: `cap_${tpl.id}`,
        name: capName,
        type: 'capital',
        x: pos.x,
        y: pos.y,
        kingdomId: tpl.id,
      });
    }

    // Atribuição Voronoi com pequena perturbação de ruído para fronteiras orgânicas.
    const kingdom = new Uint8Array(total);
    for (let y = 0; y < h; y++) {
      const ny = y / h;
      for (let x = 0; x < w; x++) {
        const idx = y * w + x;
        if (biome[idx] < 2) continue;
        const nx = x / w;
        const jx = (valueNoise2D(nx * 14, ny * 9, seed + 303) - 0.5) * 16;
        const jy = (valueNoise2D(nx * 14, ny * 9, seed + 607) - 0.5) * 16;

        let bestId = 0;
        let bestD = Infinity;
        for (let k = 0; k < kingdoms.length; k++) {
          const cap = kingdoms[k].capital;
          const d = (x + jx - cap.x) * (x + jx - cap.x) + (y + jy - cap.y) * (y + jy - cap.y);
          if (d < bestD) {
            bestD = d;
            bestId = kingdoms[k].id;
          }
        }
        kingdom[idx] = bestId;
        const found = kingdoms.find((item) => item.id === bestId);
        if (found) found.tiles += 1;
      }
    }

    function farEnough(x, y, minDist, filterType) {
      const m2 = minDist * minDist;
      for (let i = 0; i < settlements.length; i++) {
        const s = settlements[i];
        if (filterType && s.type !== filterType) continue;
        const d2 = (s.x - x) * (s.x - x) + (s.y - y) * (y - s.y ? s.y - y : 0);
        if ((s.x - x) * (s.x - x) + (s.y - y) * (s.y - y) < m2 && d2 >= 0) return false;
      }
      return true;
    }

    // Portos nas costas
    const portCandidates = [];
    for (let y = 3; y < h - 3; y += 2) {
      for (let x = 3; x < w - 3; x += 2) {
        const idx = y * w + x;
        if (biome[idx] === 3) {
          const touchesSea =
            isOceanBiome(biome[idx - 1]) ||
            isOceanBiome(biome[idx + 1]) ||
            isOceanBiome(biome[idx - w]) ||
            isOceanBiome(biome[idx + w]);
          if (touchesSea) portCandidates.push(idx);
        }
      }
    }
    let portCount = 0;
    for (let tries = 0; tries < 220 && portCount < 14 && portCandidates.length > 0; tries++) {
      const idx = portCandidates[Math.floor(rand() * portCandidates.length)];
      const x = idx % w;
      const y = (idx - x) / w;
      if (farEnough(x, y, 24, null)) {
        portCount++;
        settlements.push({
          id: `port_${portCount}`,
          name: makeTownName(rand, 'port'),
          type: 'port',
          x,
          y,
          kingdomId: kingdom[idx],
        });
      }
    }

    // Vilas interiores
    let villageCount = 0;
    for (let tries = 0; tries < 600 && villageCount < 24; tries++) {
      const x = 4 + Math.floor(rand() * (w - 8));
      const y = 4 + Math.floor(rand() * (h - 8));
      const idx = y * w + x;
      if ((biome[idx] === 4 || biome[idx] === 5 || biome[idx] === 6) && farEnough(x, y, 18, null)) {
        villageCount++;
        settlements.push({
          id: `vil_${villageCount}`,
          name: makeTownName(rand, 'village'),
          type: 'village',
          x,
          y,
          kingdomId: kingdom[idx],
        });
      }
    }

    // Esconderijos de bandidos (longe das capitais, em floresta/colina)
    let banditCount = 0;
    for (let tries = 0; tries < 500 && banditCount < 10; tries++) {
      const x = 4 + Math.floor(rand() * (w - 8));
      const y = 4 + Math.floor(rand() * (h - 8));
      const idx = y * w + x;
      if (
        (biome[idx] === 5 || biome[idx] === 6) &&
        farEnough(x, y, 22, 'capital') &&
        farEnough(x, y, 20, 'bandit')
      ) {
        banditCount++;
        settlements.push({
          id: `ban_${banditCount}`,
          name: makeTownName(rand, 'bandit'),
          type: 'bandit',
          x,
          y,
          kingdomId: 0,
        });
      }
    }

    world.kingdom = kingdom;
    world.kingdoms = kingdoms;
    world.settlements = settlements;
  }

  function finalizeStats(world) {
    let land = 0;
    let water = 0;
    let river = 0;
    let walkable = 0;
    const total = world.width * world.height;
    for (let i = 0; i < total; i++) {
      const b = world.biome[i];
      if (b === 0 || b === 1) water++;
      else if (b === 2) { river++; walkable++; }
      else {
        land++;
        if (BIOMES[b].walkable) walkable++;
      }
    }
    world.stats = { total, land, water, river, walkable };
  }

  // Gera mundo procedural no estilo de mapa.jpg (continente central largo, estreitos a oeste, rios sinuosos e arquipélagos).
  function generateWorld(options) {
    const opts = options || {};
    const w = Number(opts.width) || 374;
    const h = Number(opts.height) || 210;
    const seed = (Number(opts.seed) >>> 0) || 20261223;
    const riverLevel = Math.max(0, Math.min(10, Number(opts.rivers ?? 7)));
    const rand = createRng(seed);
    const total = w * h;

    const jit = (amt) => (rand() - 0.5) * amt;

    // Lobos orgânicos inspirados na silhueta de mapa.jpg
    const lobes = [
      // Continente central e planalto leste
      { cx: 0.51 + jit(0.03), cy: 0.49 + jit(0.03), rx: 0.21 + jit(0.02), ry: 0.28 + jit(0.02), rot: jit(0.2) },
      { cx: 0.37 + jit(0.02), cy: 0.46 + jit(0.02), rx: 0.14 + jit(0.015), ry: 0.24 + jit(0.02), rot: jit(0.25) },
      { cx: 0.67 + jit(0.025), cy: 0.47 + jit(0.03), rx: 0.14 + jit(0.02), ry: 0.23 + jit(0.02), rot: jit(0.2) },
      { cx: 0.74 + jit(0.02), cy: 0.63 + jit(0.02), rx: 0.09, ry: 0.12, rot: -0.2 },
      { cx: 0.42 + jit(0.02), cy: 0.64 + jit(0.02), rx: 0.10, ry: 0.13, rot: 0.2 },

      // Asa oeste recortada por fiordes
      { cx: 0.24 + jit(0.02), cy: 0.31 + jit(0.02), rx: 0.105, ry: 0.075, rot: -0.1 },
      { cx: 0.23 + jit(0.02), cy: 0.49 + jit(0.02), rx: 0.115, ry: 0.115, rot: 0.1 },
      { cx: 0.26 + jit(0.02), cy: 0.62 + jit(0.02), rx: 0.085, ry: 0.075, rot: -0.2 },

      // Arquipélago Oeste
      { cx: 0.08 + jit(0.015), cy: 0.50 + jit(0.03), rx: 0.058, ry: 0.125, rot: 0.15 },
      { cx: 0.045 + jit(0.01), cy: 0.22 + jit(0.02), rx: 0.03, ry: 0.044, rot: 0.1 },
      { cx: 0.10 + jit(0.01), cy: 0.28 + jit(0.015), rx: 0.014, ry: 0.02, rot: 0 },
      { cx: 0.175 + jit(0.02), cy: 0.77 + jit(0.02), rx: 0.055, ry: 0.07, rot: -0.2 },
      { cx: 0.07 + jit(0.01), cy: 0.68 + jit(0.02), rx: 0.013, ry: 0.028, rot: 0 },
      { cx: 0.27 + jit(0.02), cy: 0.77 + jit(0.015), rx: 0.024, ry: 0.022, rot: 0 },

      // Arquipélago Leste (duas ilhas verticais + ilha sudeste + ilhotas)
      { cx: 0.90 + jit(0.02), cy: 0.71 + jit(0.025), rx: 0.072, ry: 0.155, rot: 0.08 },
      { cx: 0.945 + jit(0.01), cy: 0.27 + jit(0.025), rx: 0.03, ry: 0.14, rot: -0.05 },
      { cx: 0.905 + jit(0.01), cy: 0.30 + jit(0.02), rx: 0.016, ry: 0.095, rot: -0.1 },
      { cx: 0.87 + jit(0.015), cy: 0.22 + jit(0.02), rx: 0.014, ry: 0.022, rot: 0 },
      { cx: 0.855 + jit(0.015), cy: 0.29 + jit(0.02), rx: 0.016, ry: 0.025, rot: 0 },
      { cx: 0.88 + jit(0.015), cy: 0.36 + jit(0.02), rx: 0.012, ry: 0.02, rot: 0 },
      { cx: 0.785 + jit(0.015), cy: 0.83 + jit(0.015), rx: 0.016, ry: 0.024, rot: 0 },
    ];

    const elevation = new Float32Array(total);
    const moisture = new Float32Array(total);
    const biome = new Uint8Array(total);

    for (let y = 0; y < h; y++) {
      const ny = y / h;
      const edgeY = Math.min(ny, 1 - ny);
      for (let x = 0; x < w; x++) {
        const nx = x / w;
        const edgeX = Math.min(nx, 1 - nx);
        const idx = y * w + x;

        // Duas passadas de domain warping para curvas manuais e fiordes orgânicos
        const wx1 = (fbm(nx * 5.2, ny * 3.1, seed + 11, 3) - 0.5) * 0.075;
        const wy1 = (fbm(nx * 5.2, ny * 3.1, seed + 29, 3) - 0.5) * 0.09;
        const wx = nx + wx1 + (fbm(nx * 14, ny * 8.5, seed + 53, 2) - 0.5) * 0.026;
        const wy = ny + wy1 + (fbm(nx * 14, ny * 8.5, seed + 71, 2) - 0.5) * 0.032;

        let maxLobe = -2;
        for (let i = 0; i < lobes.length; i++) {
          const lb = lobes[i];
          const val = ellipseField(wx, wy, lb.cx, lb.cy, lb.rx, lb.ry, lb.rot);
          if (val > maxLobe) maxLobe = val;
        }

        const coastNoise =
          (fbm(nx * 13, ny * 7.5, seed + 101, 4) - 0.5) * 0.42 +
          (fbm(nx * 29, ny * 17, seed + 211, 2) - 0.5) * 0.16;

        let e = maxLobe + coastNoise;
        // Margem oceânica limpa nas bordas
        const borderFade = Math.min(1, Math.min(edgeX / 0.025, edgeY / 0.04));
        if (borderFade < 1) e -= (1 - borderFade) * 1.4;

        elevation[idx] = e;
        moisture[idx] = fbm(nx * 9.5, ny * 6.0, seed + 409, 4);

        biome[idx] = e > 0.14 ? 4 : 0; // classificação inicial: terra (4) ou mar (0)
      }
    }

    // Estreitos/Fiordes marcantes no lado oeste (dividindo a asa oeste como em mapa.jpg)
    carveWindingCurve(biome, w, h, 0.12, 0.36 + jit(0.03), 0.34, 0.34 + jit(0.03), 2.1, 1.3, seed + 501, 1, 0.038, false);
    carveWindingCurve(biome, w, h, 0.12, 0.54 + jit(0.03), 0.32, 0.57 + jit(0.03), 2.2, 1.2, seed + 521, 1, 0.04, false);
    carveWindingCurve(biome, w, h, 0.33 + jit(0.015), 0.20, 0.33 + jit(0.02), 0.72, 1.5, 1.7, seed + 541, 1, 0.03, true);

    // Rios / canais sinuosos interiores no continente central
    const riverSpecs = [
      [0.44, 0.28, 0.39, 0.44, 1.7, 0.9],
      [0.46, 0.28, 0.49, 0.50, 1.5, 0.8],
      [0.54, 0.44, 0.61, 0.69, 1.2, 1.9],
      [0.57, 0.48, 0.66, 0.53, 1.4, 0.8],
      [0.64, 0.43, 0.76, 0.62, 1.1, 1.8],
      [0.41, 0.56, 0.47, 0.70, 1.0, 1.5],
      [0.21, 0.48, 0.29, 0.47, 1.2, 0.8],
      [0.69, 0.35, 0.74, 0.40, 1.5, 1.1],
      [0.50, 0.33, 0.53, 0.42, 1.1, 0.7],
      [0.61, 0.31, 0.66, 0.28, 1.0, 0.9],
    ];
    for (let i = 0; i < Math.min(riverLevel, riverSpecs.length); i++) {
      const sp = riverSpecs[i];
      carveWindingCurve(
        biome, w, h,
        sp[0] + jit(0.03), sp[1] + jit(0.025),
        sp[2] + jit(0.03), sp[3] + jit(0.025),
        sp[4], sp[5],
        seed + 800 + i * 37,
        2, // RIO / CANAL
        0.032,
        true
      );
    }

    // Classificar mar raso / profundo e biomas terrestres por distância da água + ruído
    const distFromWater = computeDistFromOcean(biome, w, h, false);
    const distFromLand = new Int16Array(total);
    distFromLand.fill(-1);
    const q = new Int32Array(total);
    let qh = 0;
    let qt = 0;
    for (let i = 0; i < total; i++) {
      if (biome[i] >= 3) {
        distFromLand[i] = 0;
        q[qt++] = i;
      }
    }
    while (qh < qt) {
      const cur = q[qh++];
      const x = cur % w;
      const y = (cur - x) / w;
      const nd = distFromLand[cur] + 1;
      if (nd > 8) continue;
      if (x > 0 && distFromLand[cur - 1] === -1) { distFromLand[cur - 1] = nd; q[qt++] = cur - 1; }
      if (x < w - 1 && distFromLand[cur + 1] === -1) { distFromLand[cur + 1] = nd; q[qt++] = cur + 1; }
      if (y > 0 && distFromLand[cur - w] === -1) { distFromLand[cur - w] = nd; q[qt++] = cur - w; }
      if (y < h - 1 && distFromLand[cur + w] === -1) { distFromLand[cur + w] = nd; q[qt++] = cur + w; }
    }

    for (let y = 0; y < h; y++) {
      const ny = y / h;
      for (let x = 0; x < w; x++) {
        const idx = y * w + x;
        const b = biome[idx];
        if (b === 0 || b === 1) {
          biome[idx] = (distFromLand[idx] > 0 && distFromLand[idx] <= 3) ? 1 : 0;
          continue;
        }
        if (b === 2) continue;

        const d = distFromWater[idx];
        const m = moisture[idx];
        const ridge = fbm((x / w) * 18, (y / h) * 11, seed + 911, 3);
        const hVal = Math.min(1, d / 24) * 0.65 + ridge * 0.55;

        if (d <= 1) biome[idx] = 3; // Costa/Praia
        else if (hVal > 0.88 && d >= 6) biome[idx] = 8; // Pico Nevado
        else if (hVal > 0.72 && d >= 4) biome[idx] = 7; // Montanha
        else if (hVal > 0.56) biome[idx] = 6; // Colina
        else if (m > 0.52) biome[idx] = 5; // Floresta
        else biome[idx] = 4; // Planície

        // Ligeiro resfriamento no extremo norte
        if (ny < 0.14 && biome[idx] === 4 && ridge > 0.6) biome[idx] = 6;
      }
    }

    const world = {
      source: 'procedural',
      width: w,
      height: h,
      seed,
      biome,
      elevation,
      inkMask: null,
      kingdom: null,
      kingdoms: [],
      settlements: [],
      stats: null,
    };

    assignKingdomsAndSettlements(world, opts);
    finalizeStats(world);
    return world;
  }

  // Converte imagem de contorno preto/branco (ex.: mapa.jpg) em grade de ~78.500 tiles.
  // Usa amostragem do pixel mais escuro por bloco para evitar romper traços finos.
  function importContourImage(imgData, srcW, srcH, options) {
    const opts = options || {};
    const w = Number(opts.width) || 374;
    const h = Number(opts.height) || 210;
    const threshold = Number(opts.threshold ?? 215);
    const seed = (Number(opts.seed) >>> 0) || 20261223;
    const total = w * h;
    const src = imgData.data;

    const isInk = new Uint8Array(total);
    for (let y = 0; y < h; y++) {
      const sy0 = Math.floor((y * srcH) / h);
      const sy1 = Math.max(sy0 + 1, Math.floor(((y + 1) * srcH) / h));
      for (let x = 0; x < w; x++) {
        const sx0 = Math.floor((x * srcW) / w);
        const sx1 = Math.max(sx0 + 1, Math.floor(((x + 1) * srcW) / w));
        let minLum = 255;
        for (let sy = sy0; sy < sy1; sy++) {
          const rowOff = sy * srcW;
          for (let sx = sx0; sx < sx1; sx++) {
            const p = (rowOff + sx) * 4;
            const lum = 0.299 * src[p] + 0.587 * src[p + 1] + 0.114 * src[p + 2];
            if (lum < minLum) minLum = lum;
          }
        }
        isInk[y * w + x] = minLum < threshold ? 1 : 0;
      }
    }

    // Flood-fill BFS a partir das bordas: tudo alcançado sem cruzar traço preto vira OCEANO.
    const isOcean = new Uint8Array(total);
    const queue = new Int32Array(total);
    let head = 0;
    let tail = 0;

    function push(idx) {
      if (!isOcean[idx] && !isInk[idx]) {
        isOcean[idx] = 1;
        queue[tail++] = idx;
      }
    }
    for (let x = 0; x < w; x++) {
      push(x);
      push((h - 1) * w + x);
    }
    for (let y = 0; y < h; y++) {
      push(y * w);
      push(y * w + (w - 1));
    }

    while (head < tail) {
      const cur = queue[head++];
      const x = cur % w;
      const y = (cur - x) / w;
      if (x > 0) push(cur - 1);
      if (x < w - 1) push(cur + 1);
      if (y > 0) push(cur - w);
      if (y < h - 1) push(cur + w);
    }

    const biome = new Uint8Array(total);
    const elevation = new Float32Array(total);
    for (let i = 0; i < total; i++) {
      if (isOcean[i]) {
        biome[i] = 0;
      } else if (isInk[i]) {
        // Traço encostado no mar vira costa; traço interior representa rio/fenda
        const x = i % w;
        const y = (i - x) / w;
        const adjSea =
          (x > 0 && isOcean[i - 1]) ||
          (x < w - 1 && isOcean[i + 1]) ||
          (y > 0 && isOcean[i - w]) ||
          (y < h - 1 && isOcean[i + w]);
        biome[i] = adjSea ? 3 : 2;
      } else {
        biome[i] = 4;
      }
    }

    const distWater = computeDistFromOcean(biome, w, h, true);
    for (let y = 0; y < h; y++) {
      const ny = y / h;
      for (let x = 0; x < w; x++) {
        const idx = y * w + x;
        if (isOcean[idx]) {
          // Mar raso perto da costa (até 3 tiles)
          let near = false;
          for (let dy = -3; dy <= 3 && !near; dy++) {
            const yy = y + dy;
            if (yy < 0 || yy >= h) continue;
            for (let dx = -3; dx <= 3; dx++) {
              const xx = x + dx;
              if (xx < 0 || xx >= w) continue;
              if (!isOcean[yy * w + xx]) { near = true; break; }
            }
          }
          biome[idx] = near ? 1 : 0;
          elevation[idx] = near ? -0.1 : -0.5;
          continue;
        }
        if (biome[idx] === 2) { elevation[idx] = 0.0; continue; }
        const d = distWater[idx];
        const m = fbm((x / w) * 11, (y / h) * 7, seed + 409, 4);
        const ridge = fbm((x / w) * 18, (y / h) * 11, seed + 911, 3);
        const hVal = Math.min(1, d / 22) * 0.65 + ridge * 0.5;
        elevation[idx] = hVal;

        if (d <= 1) biome[idx] = 3;
        else if (hVal > 0.90 && d >= 6) biome[idx] = 8;
        else if (hVal > 0.74 && d >= 4) biome[idx] = 7;
        else if (hVal > 0.58) biome[idx] = 6;
        else if (m > 0.50) biome[idx] = 5;
        else biome[idx] = 4;

        if (ny < 0.12 && biome[idx] === 4 && ridge > 0.62) biome[idx] = 6;
      }
    }

    const world = {
      source: 'imported',
      width: w,
      height: h,
      seed,
      biome,
      elevation,
      inkMask: isInk,
      kingdom: null,
      kingdoms: [],
      settlements: [],
      stats: null,
    };

    assignKingdomsAndSettlements(world, opts);
    finalizeStats(world);
    return world;
  }

  // Renderiza o mapa num buffer 2× (748×420) para bordas de costa e rios finos e nítidos.
  function renderToImageData(ctx2d, world, options) {
    const opts = options || {};
    const style = opts.style || 'contour'; // contour | atlas | parchment
    const showBorders = Boolean(opts.showBorders);
    const { width: w, height: h, biome, kingdom, inkMask } = world;
    const rw = w * 2;
    const rh = h * 2;
    const img = ctx2d.createImageData(rw, rh);
    const data = img.data;

    const kColor = {};
    for (let i = 0; i < world.kingdoms.length; i++) {
      kColor[world.kingdoms[i].id] = world.kingdoms[i].color;
    }

    function setPx(px, py, r, g, b) {
      const p = (py * rw + px) * 4;
      data[p] = r;
      data[p + 1] = g;
      data[p + 2] = b;
      data[p + 3] = 255;
    }

    const ink = style === 'parchment' ? [68, 48, 28] : [18, 18, 18];

    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const idx = y * w + x;
        const b = biome[idx];
        const info = BIOMES[b];
        let r, g, bl;

        if (style === 'contour') {
          r = 255; g = 255; bl = 255;
        } else if (style === 'parchment') {
          r = info.parch[0]; g = info.parch[1]; bl = info.parch[2];
        } else {
          r = info.atlas[0]; g = info.atlas[1]; bl = info.atlas[2];
        }

        if (showBorders && b >= 3 && kingdom && kingdom[idx] > 0) {
          const kc = kColor[kingdom[idx]];
          if (kc) {
            const alpha = style === 'contour' ? 0.12 : 0.20;
            r = Math.round(r * (1 - alpha) + kc[0] * alpha);
            g = Math.round(g * (1 - alpha) + kc[1] * alpha);
            bl = Math.round(bl * (1 - alpha) + kc[2] * alpha);
          }
        }

        const px = x * 2;
        const py = y * 2;
        setPx(px, py, r, g, bl);
        setPx(px + 1, py, r, g, bl);
        setPx(px, py + 1, r, g, bl);
        setPx(px + 1, py + 1, r, g, bl);

        // No modo importado em contorno puro, preserva o traço original fielmente
        if (inkMask && inkMask[idx] && style === 'contour') {
          setPx(px, py, ink[0], ink[1], ink[2]);
          setPx(px + 1, py, ink[0], ink[1], ink[2]);
          setPx(px, py + 1, ink[0], ink[1], ink[2]);
          setPx(px + 1, py + 1, ink[0], ink[1], ink[2]);
          continue;
        }

        // Bordas finas 1px subpixel para costas e margens de rio
        const isLand = b >= 3;
        if (isLand) {
          const nW = y > 0 && isWaterBiome(biome[idx - w]);
          const sW = y < h - 1 && isWaterBiome(biome[idx + w]);
          const lW = x > 0 && isWaterBiome(biome[idx - 1]);
          const rW = x < w - 1 && isWaterBiome(biome[idx + 1]);

          if (nW) { setPx(px, py, ink[0], ink[1], ink[2]); setPx(px + 1, py, ink[0], ink[1], ink[2]); }
          if (sW) { setPx(px, py + 1, ink[0], ink[1], ink[2]); setPx(px + 1, py + 1, ink[0], ink[1], ink[2]); }
          if (lW) { setPx(px, py, ink[0], ink[1], ink[2]); setPx(px, py + 1, ink[0], ink[1], ink[2]); }
          if (rW) { setPx(px + 1, py, ink[0], ink[1], ink[2]); setPx(px + 1, py + 1, ink[0], ink[1], ink[2]); }

          // Fronteira entre reinos (quando ligada)
          if (showBorders && kingdom && kingdom[idx] > 0) {
            const myK = kingdom[idx];
            const kc = kColor[myK] || ink;
            const br = Math.round(kc[0] * 0.65);
            const bg = Math.round(kc[1] * 0.65);
            const bb = Math.round(kc[2] * 0.65);
            if (x < w - 1 && biome[idx + 1] >= 3 && kingdom[idx + 1] > 0 && kingdom[idx + 1] !== myK) {
              setPx(px + 1, py, br, bg, bb); setPx(px + 1, py + 1, br, bg, bb);
            }
            if (y < h - 1 && biome[idx + w] >= 3 && kingdom[idx + w] > 0 && kingdom[idx + w] !== myK) {
              setPx(px, py + 1, br, bg, bb); setPx(px + 1, py + 1, br, bg, bb);
            }
          }
        }
      }
    }
    return img;
  }

  // Exportação compacta em RLE (reduz 78.500 bytes para ~10 KB!)
  function encodeBiomeRle(biome) {
    if (!biome || biome.length === 0) return '';
    let out = '';
    let prev = biome[0];
    let count = 1;
    for (let i = 1; i < biome.length; i++) {
      if (biome[i] === prev) {
        count++;
      } else {
        out += (count > 1 ? String(count) : '') + String.fromCharCode(65 + prev);
        prev = biome[i];
        count = 1;
      }
    }
    out += (count > 1 ? String(count) : '') + String.fromCharCode(65 + prev);
    return out;
  }

  return {
    BIOMES,
    KINGDOM_TEMPLATES,
    generateWorld,
    importContourImage,
    renderToImageData,
    encodeBiomeRle,
  };
});
