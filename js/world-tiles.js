// Grid de 78.500 tiles (314x250) + conversão do mapa antigo + movimento por turnos.
(function (root, factory) {
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = factory();
  } else {
    root.CDR_WORLD_TILES = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : window, function () {
  'use strict';

  const WIDTH = 314;
  const HEIGHT = 250;
  const TOTAL_TILES = WIDTH * HEIGHT; // 78500

  const TERRAIN = {
    WATER: 0,
    GRASS: 1,
    ROAD: 2,
    FOREST: 3,
    HILL: 4,
    MOUNTAIN: 5,
  };

  const MOVE_COST = {
    0: Infinity,
    1: 2,
    2: 1,
    3: 3,
    4: 4,
    5: Infinity,
  };

  const TERRAIN_COLORS = {
    0: '#1d4ed8',
    1: '#3f6f43',
    2: '#b89b6a',
    3: '#244b2c',
    4: '#7c6f5b',
    5: '#4b5563',
  };

  function idx(x, y) {
    return y * WIDTH + x;
  }

  function inBounds(x, y) {
    return x >= 0 && x < WIDTH && y >= 0 && y < HEIGHT;
  }

  function mulberry32(seed) {
    let a = (Number(seed) >>> 0) || 20261223;
    return function () {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function hash2(x, y, seed) {
    let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed | 0, 1442695041);
    h = (h ^ (h >>> 13)) | 0;
    h = Math.imul(h, 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }

  function valueNoise(x, y, seed) {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const xf = x - xi;
    const yf = y - yi;
    const u = xf * xf * (3 - 2 * xf);
    const v = yf * yf * (3 - 2 * yf);
    const n00 = hash2(xi, yi, seed);
    const n10 = hash2(xi + 1, yi, seed);
    const n01 = hash2(xi, yi + 1, seed);
    const n11 = hash2(xi + 1, yi + 1, seed);
    const nx0 = n00 + (n10 - n00) * u;
    const nx1 = n01 + (n11 - n01) * u;
    return nx0 + (nx1 - nx0) * v;
  }

  function fbm(x, y, seed) {
    let sum = 0;
    let amp = 0.5;
    let freq = 1;
    for (let i = 0; i < 4; i++) {
      sum += valueNoise(x * freq, y * freq, seed + i * 97) * amp;
      freq *= 2.02;
      amp *= 0.5;
    }
    return sum;
  }

  /**
   * Converte o mapa antigo (se existir um sampler/settlements) ou gera o grid 314x250 (78.500 tiles).
   * legacyAdapter opcional: { sampleTerrain(nx, ny), settlements: [{ name, kingdomId, nx, ny }] }
   */
  function buildWorldTiles(seed, legacyAdapter) {
    const s = (Number(seed) >>> 0) || 20261223;
    const rng = mulberry32(s);
    const terrain = new Uint8Array(TOTAL_TILES);
    const owner = new Uint8Array(TOTAL_TILES);

    const kingdoms = [
      { id: 'norte', name: 'Reino do Norte', color: '#3b82f6', nx: 0.22, ny: 0.24 },
      { id: 'solar', name: 'Império Solar', color: '#d4a44d', nx: 0.74, ny: 0.30 },
      { id: 'costeira', name: 'Liga Costeira', color: '#10b981', nx: 0.80, ny: 0.72 },
      { id: 'ilhas', name: 'Clã das Ilhas', color: '#a855f7', nx: 0.16, ny: 0.78 },
      { id: 'ocidental', name: 'Marca Ocidental', color: '#ef4444', nx: 0.45, ny: 0.62 },
      { id: 'boreal', name: 'Ducado Boreal', color: '#06b6d4', nx: 0.52, ny: 0.20 },
    ];

    const settlements = (legacyAdapter && Array.isArray(legacyAdapter.settlements) && legacyAdapter.settlements.length)
      ? legacyAdapter.settlements.map((st, i) => ({
          id: `st-${i}`,
          name: st.name,
          kingdomId: st.kingdomId || kingdoms[i % kingdoms.length].id,
          x: Math.max(2, Math.min(WIDTH - 3, Math.round((st.nx ?? 0.5) * WIDTH))),
          y: Math.max(2, Math.min(HEIGHT - 3, Math.round((st.ny ?? 0.5) * HEIGHT))),
        }))
      : kingdoms.map((k, i) => ({
          id: `st-${i}`,
          name: k.name,
          kingdomId: k.id,
          x: Math.round(k.nx * WIDTH),
          y: Math.round(k.ny * HEIGHT),
        }));

    for (let y = 0; y < HEIGHT; y++) {
      const ny = y / HEIGHT;
      for (let x = 0; x < WIDTH; x++) {
        const nx = x / WIDTH;
        const i = idx(x, y);

        let t = TERRAIN.GRASS;
        if (legacyAdapter && typeof legacyAdapter.sampleTerrain === 'function') {
          t = legacyAdapter.sampleTerrain(nx, ny);
        } else {
          const dx = nx - 0.5;
          const dy = ny - 0.5;
          const falloff = Math.sqrt(dx * dx + dy * dy) * 1.45;
          const h = fbm(nx * 7.5, ny * 7.5, s) - falloff * 0.42;
          const m = fbm(nx * 14, ny * 14, s + 4099);

          if (h < 0.14) t = TERRAIN.WATER;
          else if (h > 0.63) t = TERRAIN.MOUNTAIN;
          else if (h > 0.54) t = TERRAIN.HILL;
          else if (m > 0.58) t = TERRAIN.FOREST;
          else t = TERRAIN.GRASS;
        }
        terrain[i] = t;

        // Dono territorial por assentamento mais próximo em terra
        if (t !== TERRAIN.WATER) {
          let bestIdx = 0;
          let bestDist = Infinity;
          for (let k = 0; k < settlements.length; k++) {
            const d = (settlements[k].x - x) ** 2 + (settlements[k].y - y) ** 2;
            if (d < bestDist) { bestDist = d; bestIdx = k; }
          }
          owner[i] = bestIdx + 1;
        }
      }
    }

    // Liga assentamentos com estradas (tile custo 1)
    for (let k = 0; k < settlements.length - 1; k++) {
      const a = settlements[k];
      const b = settlements[k + 1];
      let cx = a.x;
      let cy = a.y;
      while (cx !== b.x || cy !== b.y) {
        if (cx !== b.x) cx += Math.sign(b.x - cx);
        else if (cy !== b.y) cy += Math.sign(b.y - cy);
        const i = idx(cx, cy);
        if (terrain[i] === TERRAIN.WATER || terrain[i] === TERRAIN.MOUNTAIN) {
          terrain[i] = TERRAIN.ROAD; // ponte/passagem
        } else {
          terrain[i] = TERRAIN.ROAD;
        }
      }
    }

    // Garante que assentamentos fiquem em terra/estrada
    for (const st of settlements) {
      terrain[idx(st.x, st.y)] = TERRAIN.ROAD;
    }

    // Bandos posicionados em tiles transitáveis
    const enemies = [];
    for (let i = 0; i < 6; i++) {
      let ex = Math.floor(WIDTH * (0.25 + rng() * 0.6));
      let ey = Math.floor(HEIGHT * (0.2 + rng() * 0.6));
      for (let tries = 0; tries < 30; tries++) {
        const ti = terrain[idx(ex, ey)];
        if (ti !== TERRAIN.WATER && ti !== TERRAIN.MOUNTAIN) break;
        ex = Math.floor(rng() * WIDTH);
        ey = Math.floor(rng() * HEIGHT);
      }
      enemies.push({
        id: `band-${i + 1}`,
        name: `Bando de Saqueadores #${i + 1}`,
        x: ex,
        y: ey,
        troops: 10 + Math.floor(rng() * 14),
        tier: 1 + (i % 2),
      });
    }

    return {
      width: WIDTH,
      height: HEIGHT,
      totalTiles: TOTAL_TILES,
      seed: s,
      terrain,
      owner,
      kingdoms,
      settlements,
      enemies,
    };
  }

  /**
   * Calcula tiles alcançáveis no turno (Dijkstra por custo de PA) e o caminho até qualquer tile.
   */
  function computeReachable(world, startX, startY, maxAp) {
    const dist = new Float32Array(TOTAL_TILES);
    dist.fill(Infinity);
    const parent = new Int32Array(TOTAL_TILES);
    parent.fill(-1);

    const startIdx = idx(startX, startY);
    dist[startIdx] = 0;

    // Fila simples ordenada por custo (suficiente para raios curtos de PA por turno)
    const queue = [{ x: startX, y: startY, cost: 0 }];
    const dirs = [
      [1, 0], [-1, 0], [0, 1], [0, -1],
    ];

    while (queue.length > 0) {
      queue.sort((a, b) => a.cost - b.cost);
      const cur = queue.shift();
      const curIdx = idx(cur.x, cur.y);
      if (cur.cost > dist[curIdx]) continue;

      for (const [dx, dy] of dirs) {
        const nx = cur.x + dx;
        const ny = cur.y + dy;
        if (!inBounds(nx, ny)) continue;
        const nIdx = idx(nx, ny);
        const stepCost = MOVE_COST[world.terrain[nIdx]];
        if (!Number.isFinite(stepCost)) continue;
        const nextCost = cur.cost + stepCost;
        if (nextCost <= maxAp && nextCost < dist[nIdx]) {
          dist[nIdx] = nextCost;
          parent[nIdx] = curIdx;
          queue.push({ x: nx, y: ny, cost: nextCost });
        }
      }
    }

    function getPath(targetX, targetY) {
      if (!inBounds(targetX, targetY)) return null;
      const targetIdx = idx(targetX, targetY);
      if (!Number.isFinite(dist[targetIdx]) || targetIdx === startIdx) return null;
      const path = [];
      let cur = targetIdx;
      while (cur !== -1 && cur !== startIdx) {
        path.push({ x: cur % WIDTH, y: Math.floor(cur / WIDTH) });
        cur = parent[cur];
      }
      path.reverse();
      return { path, cost: dist[targetIdx] };
    }

    return { dist, getPath };
  }

  return {
    WIDTH,
    HEIGHT,
    TOTAL_TILES,
    TERRAIN,
    MOVE_COST,
    TERRAIN_COLORS,
    idx,
    inBounds,
    buildWorldTiles,
    computeReachable,
  };
});
