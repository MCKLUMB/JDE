// Núcleo puro de formações (SEM DOM, Canvas ou rede).
// Pode ser usado tanto no navegador (window.CDR_FORMATIONS) quanto em Node (module.exports).
(function (root, factory) {
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = factory();
  } else {
    root.CDR_FORMATIONS = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : window, function () {
  'use strict';

  const ROLE_PRIORITY = {
    FRONTLINE: 0,
    MELEE: 1,
    RANGED: 2,
  };

  const FORMATION_LABELS = {
    LINE: 'Fileira (20×1)',
    SINGLE_FILE: 'Fila Única (1×20)',
    COLUMN: 'Coluna (2×10)',
    DOUBLE_RANK: 'Duas Linhas (10×2)',
    BLOCK: 'Bloco (5×4)',
    WEDGE: 'Cunha (1-3-5-7-4)',
  };

  const DIR_LABELS = ['Norte', 'Leste', 'Sul', 'Oeste'];

  function normalizeZero(n) {
    return n === 0 ? 0 : n;
  }

  function centeredOrder(count) {
    const out = [];
    for (let i = 0; i < count; i++) {
      if (i === 0) out.push(0);
      else if (i % 2 === 1) out.push(-Math.ceil(i / 2));
      else out.push(i / 2);
    }
    return out;
  }

  // Todos os layouts são definidos olhando para o Norte (dy = 0 é a linha de frente).
  const FORMATION_SLOTS = {
    LINE: centeredOrder(20).map((dx) => ({ dx, dy: 0 })),
    SINGLE_FILE: Array.from({ length: 20 }, (_, dy) => ({ dx: 0, dy })),
    COLUMN: Array.from({ length: 10 }, (_, dy) => [
      { dx: 0, dy },
      { dx: 1, dy },
    ]).flat(),
    DOUBLE_RANK: centeredOrder(10).flatMap((dx) => [
      { dx, dy: 0 },
      { dx, dy: 1 },
    ]),
    BLOCK: Array.from({ length: 4 }, (_, dy) =>
      centeredOrder(5).map((dx) => ({ dx, dy }))
    ).flat(),
    WEDGE: [
      { dx: 0, dy: 0 },
      ...centeredOrder(3).map((dx) => ({ dx, dy: 1 })),
      ...centeredOrder(5).map((dx) => ({ dx, dy: 2 })),
      ...centeredOrder(7).map((dx) => ({ dx, dy: 3 })),
      ...[-1, 1, -2, 2].map((dx) => ({ dx, dy: 4 })),
    ],
  };

  // dir: 0=Norte, 1=Leste, 2=Sul, 3=Oeste
  function rotateOffset(slot, dir) {
    switch (dir) {
      case 0:
        return { x: normalizeZero(slot.dx), y: normalizeZero(slot.dy) };
      case 1:
        return { x: normalizeZero(-slot.dy), y: normalizeZero(slot.dx) };
      case 2:
        return { x: normalizeZero(-slot.dx), y: normalizeZero(-slot.dy) };
      case 3:
        return { x: normalizeZero(slot.dy), y: normalizeZero(-slot.dx) };
      default:
        return { x: normalizeZero(slot.dx), y: normalizeZero(slot.dy) };
    }
  }

  function resolveFormationPositions(members, anchor, facing, formation) {
    const alive = members
      .filter((m) => m.alive)
      .sort((a, b) => (ROLE_PRIORITY[a.role] ?? 9) - (ROLE_PRIORITY[b.role] ?? 9));

    const slots = (FORMATION_SLOTS[formation] || FORMATION_SLOTS.DOUBLE_RANK)
      .slice(0, alive.length)
      .sort((a, b) => a.dy - b.dy || Math.abs(a.dx) - Math.abs(b.dx) || a.dx - b.dx);

    return alive.map((member, idx) => {
      const rel = slots[idx];
      const rot = rotateOffset(rel, facing);
      return {
        member,
        relative: rel,
        worldPos: {
          x: anchor.x + rot.x,
          y: anchor.y + rot.y,
        },
      };
    });
  }

  function getEmptyFormationTiles(aliveCount, anchor, facing, formation) {
    const slots = FORMATION_SLOTS[formation] || FORMATION_SLOTS.DOUBLE_RANK;
    return slots.slice(aliveCount).map((slot) => {
      const rot = rotateOffset(slot, facing);
      return { x: anchor.x + rot.x, y: anchor.y + rot.y };
    });
  }

  function canPlaceFormation(members, anchor, facing, formation, isBlocked) {
    const assigned = resolveFormationPositions(members, anchor, facing, formation);
    return assigned.every((entry) => !isBlocked(entry.worldPos));
  }

  function findBestFittingFormation(members, anchor, facing, preferred, isBlocked) {
    const order = [preferred, 'BLOCK', 'COLUMN', 'SINGLE_FILE'];
    const tried = new Set();
    for (const candidate of order) {
      if (tried.has(candidate)) continue;
      tried.add(candidate);
      if (canPlaceFormation(members, anchor, facing, candidate, isBlocked)) {
        return candidate;
      }
    }
    return null;
  }

  function scatterSquad(squad) {
    if (squad.mode === 'SCATTERED') return squad;
    const assigned = resolveFormationPositions(
      squad.members,
      squad.anchor,
      squad.facing,
      squad.formation
    );
    for (const entry of assigned) {
      entry.member.worldPos = { x: entry.worldPos.x, y: entry.worldPos.y };
    }
    squad.mode = 'SCATTERED';
    return squad;
  }

  // Reagrupa ao redor do centro médio das unidades vivas dispersas (procurando o ponto livre mais próximo).
  function regroupSquad(squad, preferredFormation, isBlocked) {
    if (squad.mode === 'FORMED') return { ok: true, formation: squad.formation, anchor: squad.anchor };
    const alive = squad.members.filter((m) => m.alive);
    if (alive.length === 0) return { ok: false, reason: 'Sem soldados vivos.' };

    const avgX = Math.round(alive.reduce((s, m) => s + m.worldPos.x, 0) / alive.length);
    const avgY = Math.round(alive.reduce((s, m) => s + m.worldPos.y, 0) / alive.length);
    const targetForm = preferredFormation || squad.formation;

    const candidates = [{ x: avgX, y: avgY }];
    for (let r = 1; r <= 3; r++) {
      for (let dx = -r; dx <= r; dx++) {
        for (let dy = -r; dy <= r; dy++) {
          if (Math.abs(dx) === r || Math.abs(dy) === r) {
            candidates.push({ x: avgX + dx, y: avgY + dy });
          }
        }
      }
    }

    for (const anchor of candidates) {
      const fit = findBestFittingFormation(squad.members, anchor, squad.facing, targetForm, isBlocked);
      if (fit) {
        squad.anchor = anchor;
        squad.formation = fit;
        squad.mode = 'FORMED';
        syncMemberPositionsFromFormation(squad);
        return { ok: true, formation: fit, anchor };
      }
    }
    return { ok: false, reason: 'Sem espaço livre perto dos soldados para reagrupar.' };
  }

  function syncMemberPositionsFromFormation(squad) {
    if (squad.mode !== 'FORMED') return;
    const assigned = resolveFormationPositions(
      squad.members,
      squad.anchor,
      squad.facing,
      squad.formation
    );
    for (const entry of assigned) {
      entry.member.worldPos = { x: entry.worldPos.x, y: entry.worldPos.y };
    }
  }

  // Suíte curta de invariantes executável no navegador (sem Vitest/Node).
  function runSelfTests() {
    const results = [];
    function check(name, fn) {
      try {
        fn();
        results.push({ name, pass: true, detail: 'OK' });
      } catch (err) {
        results.push({ name, pass: false, detail: err.message || String(err) });
      }
    }
    function assertEq(actual, expected, msg) {
      const a = JSON.stringify(actual);
      const b = JSON.stringify(expected);
      if (a !== b) throw new Error(`${msg}: esperado ${b}, recebeu ${a}`);
    }

    const buildSample = () => {
      const list = [];
      for (let i = 0; i < 4; i++) list.push({ id: `f${i}`, role: 'FRONTLINE', alive: true, worldPos: { x: 0, y: 0 } });
      for (let i = 0; i < 3; i++) list.push({ id: `m${i}`, role: 'MELEE', alive: true, worldPos: { x: 0, y: 0 } });
      for (let i = 0; i < 5; i++) list.push({ id: `r${i}`, role: 'RANGED', alive: true, worldPos: { x: 0, y: 0 } });
      return list;
    };

    check('6 formações possuem exatamente 20 vagas únicas', () => {
      for (const key of Object.keys(FORMATION_SLOTS)) {
        const slots = FORMATION_SLOTS[key];
        assertEq(slots.length, 20, `${key} length`);
        const uniq = new Set(slots.map((s) => `${s.dx},${s.dy}`));
        assertEq(uniq.size, 20, `${key} unique`);
      }
    });

    check('Duas Linhas coloca escudeiros na frente e arqueiros atrás', () => {
      const out = resolveFormationPositions(buildSample(), { x: 5, y: 5 }, 0, 'DOUBLE_RANK');
      const front = out.filter((e) => e.member.role === 'FRONTLINE');
      const ranged = out.filter((e) => e.member.role === 'RANGED');
      if (!front.every((e) => e.relative.dy === 0)) throw new Error('Escudeiro fora da linha 0');
      if (!ranged.every((e) => e.relative.dy === 1)) throw new Error('Arqueiro fora da linha 1');
    });

    check('Rotação não gera -0', () => {
      for (const d of [0, 1, 2, 3]) {
        const p = rotateOffset({ dx: 0, dy: 0 }, d);
        if (Object.is(p.x, -0) || Object.is(p.y, -0)) throw new Error(`Gerou -0 na dir ${d}`);
      }
    });

    check('Compressão automática: portão (2 tiles) → COLUMN, fenda (1 tile) → SINGLE_FILE', () => {
      const sample = buildSample();
      const gate = findBestFittingFormation(sample, { x: 10, y: 6 }, 0, 'DOUBLE_RANK', (p) => p.x < 10 || p.x > 11);
      assertEq(gate, 'COLUMN', 'Portão 2 tiles');
      const gap = findBestFittingFormation(sample, { x: 10, y: 12 }, 0, 'DOUBLE_RANK', (p) => p.x !== 10);
      assertEq(gap, 'SINGLE_FILE', 'Fenda 1 tile');
      const blocked = findBestFittingFormation(sample, { x: 10, y: 12 }, 0, 'DOUBLE_RANK', () => true);
      assertEq(blocked, null, 'Totalmente bloqueado');
    });

    check('Dispersar fixa posições sem teleporte e é idempotente', () => {
      const sq = {
        id: 't1',
        mode: 'FORMED',
        formation: 'DOUBLE_RANK',
        anchor: { x: 7, y: 6 },
        facing: 1,
        members: buildSample(),
      };
      const expected = resolveFormationPositions(sq.members, sq.anchor, sq.facing, sq.formation);
      scatterSquad(sq);
      assertEq(sq.mode, 'SCATTERED', 'Modo SCATTERED');
      for (const e of expected) {
        assertEq(e.member.worldPos, e.worldPos, `Pos de ${e.member.id}`);
      }
      sq.members[0].worldPos = { x: 99, y: 99 };
      scatterSquad(sq);
      assertEq(sq.members[0].worldPos, { x: 99, y: 99 }, 'Não deve sobrescrever após dispersar');
    });

    return results;
  }

  return {
    FORMATION_SLOTS,
    FORMATION_LABELS,
    DIR_LABELS,
    rotateOffset,
    resolveFormationPositions,
    getEmptyFormationTiles,
    canPlaceFormation,
    findBestFittingFormation,
    scatterSquad,
    regroupSquad,
    syncMemberPositionsFromFormation,
    runSelfTests,
  };
});
