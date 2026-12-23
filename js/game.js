// Motor visual + loop de turnos + UI (Inventário 4×5 e Ficha RPG).
(function (global) {
  'use strict';

  const DATA = global.CDR_DATA;
  const FM = global.CDR_FORMATIONS;
  const NET = global.CDR_NET;
  const { CONFIG, KINGDOMS, TRAITS, EQUIPMENT, UNITS, SIEGE_MAP_ROWS } = DATA;

  const canvas = document.getElementById('battleCanvas');
  const ctx = canvas.getContext('2d');
  const TS = CONFIG.TILE_SIZE;

  const stateRef = {
    state: null,
    selectedSquadId: null,
    selectedMemberId: null,
    invSquadId: null,
    hoverTile: null,
    projectiles: [],
    floatTexts: [],
    sprites: {},
    dirty: true,
    busy: false,
  };

  // RNG determinístico simples (mulberry32) para evitar aleatoriedade solta
  function nextRand(s) {
    s.rngState = (s.rngState + 0x6d2b79f5) >>> 0;
    let t = s.rngState;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  function esc(str) {
    return String(str).replace(/[&<>"']/g, (ch) => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    }[ch]));
  }

  function makeMember(typeId, seq, pos) {
    const def = UNITS[typeId];
    return {
      id: `${typeId}_${seq}`,
      unitTypeId: typeId,
      role: def.role,
      hp: def.maxHp,
      maxHp: def.maxHp,
      worldPos: pos ? { x: pos.x, y: pos.y } : { x: 0, y: 0 },
      alive: true,
      acted: false,
    };
  }

  function createInitialState() {
    let seq = 1;
    const mk = (typeId, pos) => makeMember(typeId, seq++, pos);

    const rodrigoMembers = [
      ...Array.from({ length: 4 }, () => mk('shieldbearer')),
      ...Array.from({ length: 3 }, () => mk('swordsman')),
      ...Array.from({ length: 5 }, () => mk('archer')),
    ];
    const helenaMembers = [
      ...Array.from({ length: 5 }, () => mk('shieldbearer')),
      ...Array.from({ length: 3 }, () => mk('swordsman')),
      ...Array.from({ length: 2 }, () => mk('archer')),
    ];
    const guardMembers = [
      mk('hero'),
      mk('shieldbearer'),
      mk('shieldbearer'),
      mk('swordsman'),
      mk('archer'),
    ];

    const enemyMembers = [
      mk('bandit', { x: 13, y: 6 }),
      mk('bandit', { x: 13, y: 7 }),
      mk('bandit', { x: 14, y: 5 }),
      mk('bandit', { x: 14, y: 8 }),
      mk('bandit', { x: 15, y: 12 }),
      mk('bandit', { x: 17, y: 6 }),
      mk('bandit', { x: 17, y: 7 }),
      mk('enemy_archer', { x: 18, y: 4 }),
      mk('enemy_archer', { x: 18, y: 9 }),
      mk('enemy_archer', { x: 19, y: 7 }),
    ];

    const squads = [
      {
        id: 'sq_rodrigo',
        owner: 'player',
        name: 'Sgt. Rodrigo',
        isHeroGuard: false,
        maxCapacity: 20,
        mode: 'FORMED',
        formation: 'DOUBLE_RANK',
        anchor: { x: 7, y: 6 },
        facing: 1, // Leste (olhando para o portão)
        moved: false,
        members: rodrigoMembers,
      },
      {
        id: 'sq_helena',
        owner: 'player',
        name: 'Sgt. Helena',
        isHeroGuard: false,
        maxCapacity: 20,
        mode: 'FORMED',
        formation: 'COLUMN',
        anchor: { x: 5, y: 11 },
        facing: 1,
        moved: false,
        members: helenaMembers,
      },
      {
        id: 'sq_guard',
        owner: 'player',
        name: 'Guarda Pessoal',
        isHeroGuard: true,
        maxCapacity: 8,
        mode: 'FORMED',
        formation: 'BLOCK',
        anchor: { x: 3, y: 6 },
        facing: 1,
        moved: false,
        members: guardMembers,
      },
    ];

    squads.forEach((sq) => FM.syncMemberPositionsFromFormation(sq));

    return {
      turn: 1,
      rngState: CONFIG.SEED,
      status: 'PLAYING', // PLAYING | VICTORY | DEFEAT
      hero: {
        name: 'Matheus',
        kingdomId: 'norte',
        traitId: 'disciplined',
        level: 1,
        xp: 0,
        points: 4,
        attrs: { for: 5, agi: 4, vig: 5, int: 3, car: 4 },
        equip: {
          weapon: 'long_sword',
          armor: 'chain',
          shield: 'round',
          mount: 'foot',
        },
      },
      reserve: {
        shieldbearer: 6,
        swordsman: 5,
        archer: 5,
      },
      nextSeq: seq,
      squads,
      enemies: enemyMembers,
      logs: [
        { text: 'Cerco pronto: passe o mouse no Portão (2 tiles) ou na Fenda (1 tile) para ver a compressão automática.', tone: 'normal' },
      ],
    };
  }

  function findEquip(slot, id) {
    return EQUIPMENT[slot].find((item) => item.id === id) || EQUIPMENT[slot][0];
  }

  function computeHeroDerived(hero) {
    const k = KINGDOMS[hero.kingdomId] || KINGDOMS.norte;
    const t = TRAITS[hero.traitId] || TRAITS.disciplined;
    const w = findEquip('weapon', hero.equip.weapon);
    const a = findEquip('armor', hero.equip.armor);
    const s = findEquip('shield', hero.equip.shield);
    const m = findEquip('mount', hero.equip.mount);

    const vig = hero.attrs.vig + (k.bonus.vig || 0);
    const agi = hero.attrs.agi + (k.bonus.agi || 0);
    const car = hero.attrs.car + (k.bonus.car || 0);

    return {
      hp: 30 + vig * 4 + (a.hp || 0),
      atk: 4 + hero.attrs.for * 2 + (w.atk || 0) + (m.atk || 0) + (t.bonus.atk || 0),
      def: 1 + Math.floor(vig / 2) + (k.bonus.def || 0) + (t.bonus.def || 0) + (w.def || 0) + (a.def || 0) + (s.def || 0),
      spd: Math.max(3, 3 + Math.floor(agi / 3) + (k.bonus.spd || 0) + (t.bonus.spd || 0) + (a.spd || 0) + (m.spd || 0)),
      morale: Math.min(100, 70 + car * 2 + (t.bonus.morale || 0)),
      guardCap: Math.min(20, 4 + Math.floor(car / 2) + (k.bonus.guardCap || 0) + (t.bonus.guardCap || 0)),
    };
  }

  function applyHeroStatsToGuard() {
    const s = stateRef.state;
    const d = computeHeroDerived(s.hero);
    const guard = s.squads.find((sq) => sq.isHeroGuard);
    if (!guard) return;
    guard.maxCapacity = d.guardCap;
    const heroUnit = guard.members.find((m) => m.unitTypeId === 'hero');
    if (heroUnit) {
      const ratio = heroUnit.maxHp > 0 ? heroUnit.hp / heroUnit.maxHp : 1;
      heroUnit.maxHp = d.hp;
      heroUnit.hp = heroUnit.alive ? Math.max(1, Math.round(d.hp * ratio)) : 0;
    }
  }

  function addLog(text, tone) {
    const s = stateRef.state;
    s.logs.unshift({ text: `T${s.turn}: ${text}`, tone: tone || 'normal' });
    if (s.logs.length > 40) s.logs.pop();
    renderLog();
  }

  function tileChar(x, y) {
    if (x < 0 || y < 0 || x >= CONFIG.GRID_W || y >= CONFIG.GRID_H) return 'W';
    return SIEGE_MAP_ROWS[y][x];
  }

  function isWall(x, y) {
    const ch = tileChar(x, y);
    return ch === 'W' || ch === 'P';
  }

  function allLivingUnits(exceptSquadId, exceptMemberId) {
    const s = stateRef.state;
    const out = [];
    for (const sq of s.squads) {
      if (sq.id === exceptSquadId) continue;
      for (const m of sq.members) {
        if (!m.alive || m.id === exceptMemberId) continue;
        out.push({ unit: m, owner: 'player', squad: sq });
      }
    }
    for (const e of s.enemies) {
      if (!e.alive || e.id === exceptMemberId) continue;
      out.push({ unit: e, owner: 'enemy', squad: null });
    }
    return out;
  }

  function buildBlockedFn(exceptSquadId, exceptMemberId) {
    const occupied = new Set(
      allLivingUnits(exceptSquadId, exceptMemberId).map((o) => `${o.unit.worldPos.x},${o.unit.worldPos.y}`)
    );
    return (pos) => isWall(pos.x, pos.y) || occupied.has(`${pos.x},${pos.y}`);
  }

  function getSelectedSquad() {
    return stateRef.state.squads.find((sq) => sq.id === stateRef.selectedSquadId) || null;
  }

  function getSelectedMember() {
    const sq = getSelectedSquad();
    if (!sq || !stateRef.selectedMemberId) return null;
    return sq.members.find((m) => m.id === stateRef.selectedMemberId && m.alive) || null;
  }

  function getSquadStats(sq) {
    const alive = sq.members.filter((m) => m.alive);
    if (alive.length === 0) {
      return { alive: 0, hp: 0, melee: 0, ranged: 0, def: 0, spd: 0 };
    }
    const heroDerived = computeHeroDerived(stateRef.state.hero);
    let hp = 0;
    let melee = 0;
    let ranged = 0;
    let defSum = 0;
    let minSpd = 99;
    for (const m of alive) {
      const def = UNITS[m.unitTypeId];
      hp += m.hp;
      if (m.unitTypeId === 'hero') {
        melee += heroDerived.atk;
        defSum += heroDerived.def;
        minSpd = Math.min(minSpd, heroDerived.spd);
      } else {
        melee += def.meleeAtk;
        ranged += def.rangedAtk;
        defSum += def.def;
        minSpd = Math.min(minSpd, def.speed);
      }
    }
    return {
      alive: alive.length,
      hp,
      melee,
      ranged,
      def: Math.round(defSum / alive.length),
      spd: minSpd === 99 ? 0 : minSpd,
    };
  }

  function manhattan(a, b) {
    return Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
  }

  function spawnFloat(tx, ty, text, color) {
    stateRef.floatTexts.push({
      x: tx * TS + TS / 2,
      y: ty * TS + TS / 2,
      text,
      color,
      life: 1.0,
    });
  }

  function spawnProjectile(from, to, color) {
    stateRef.projectiles.push({
      x0: from.x * TS + TS / 2,
      y0: from.y * TS + TS / 2,
      x1: to.x * TS + TS / 2,
      y1: to.y * TS + TS / 2,
      t: 0,
      color,
    });
  }

  function findUnitAt(x, y) {
    const s = stateRef.state;
    for (const e of s.enemies) {
      if (e.alive && e.worldPos.x === x && e.worldPos.y === y) {
        return { owner: 'enemy', unit: e, squad: null };
      }
    }
    for (const sq of s.squads) {
      for (const m of sq.members) {
        if (m.alive && m.worldPos.x === x && m.worldPos.y === y) {
          return { owner: 'player', unit: m, squad: sq };
        }
      }
    }
    return null;
  }

  function checkVictoryState() {
    const s = stateRef.state;
    const enemiesAlive = s.enemies.filter((e) => e.alive).length;
    const playersAlive = s.squads.reduce((acc, sq) => acc + sq.members.filter((m) => m.alive).length, 0);
    const banner = document.getElementById('endBanner');
    if (enemiesAlive === 0) {
      s.status = 'VICTORY';
      document.getElementById('endTitle').textContent = 'Vitória no Cerco!';
      document.getElementById('endText').textContent = `Você derrotou a guarnição em ${s.turn} turno(s) com ${playersAlive} soldado(s) vivos.`;
      banner.classList.remove('hidden');
    } else if (playersAlive === 0) {
      s.status = 'DEFEAT';
      document.getElementById('endTitle').textContent = 'Derrota';
      document.getElementById('endText').textContent = `Seu exército caiu no turno ${s.turn}. Clique para tentar novamente.`;
      banner.classList.remove('hidden');
    } else {
      s.status = 'PLAYING';
      banner.classList.add('hidden');
    }
  }

  function applyDamageToUnit(targetUnit, rawDmg, ownerLabel, isFlank) {
    const s = stateRef.state;
    const def = UNITS[targetUnit.unitTypeId];
    const armor = targetUnit.unitTypeId === 'hero'
      ? computeHeroDerived(s.hero).def
      : def.def;
    const mult = isFlank ? 1.35 : 1.0;
    const dmg = Math.max(2, Math.round(rawDmg * mult - armor * 0.5));
    targetUnit.hp = Math.max(0, targetUnit.hp - dmg);
    spawnFloat(targetUnit.worldPos.x, targetUnit.worldPos.y, `-${dmg}${isFlank ? '!' : ''}`, '#f87171');
    if (targetUnit.hp <= 0) {
      targetUnit.alive = false;
      if (ownerLabel === 'enemy') {
        s.hero.xp += 25;
        if (s.hero.xp >= s.hero.level * 100) {
          s.hero.xp -= s.hero.level * 100;
          s.hero.level += 1;
          s.hero.points += 2;
          addLog(`${s.hero.name} subiu para o Nível ${s.hero.level}! (+2 pontos de atributo)`, 'good');
        }
      }
      return { dmg, killed: true };
    }
    return { dmg, killed: false };
  }

  function tryAttackEnemyFromSquad(sq, enemyUnit) {
    const stats = getSquadStats(sq);
    const alive = sq.members.filter((m) => m.alive);
    if (alive.length === 0) return false;
    const heroD = computeHeroDerived(stateRef.state.hero);

    // 1. Checar se algum soldado vivo está adjacente para corpo a corpo
    const adj = alive.find((m) => manhattan(m.worldPos, enemyUnit.worldPos) === 1);
    if (adj) {
      const dmg = Math.min(36, Math.round(stats.melee * 0.55));
      const res = applyDamageToUnit(enemyUnit, dmg, 'enemy', false);
      addLog(`${sq.name} golpeou ${UNITS[enemyUnit.unitTypeId].name} (${res.dmg} dano${res.killed ? ', eliminado!' : ''}).`, 'good');
      sq.moved = true;
      checkVictoryState();
      return true;
    }

    // 2. Senão, se houver arqueiros no alcance, dispara rajada!
    const archers = alive.filter((m) => UNITS[m.unitTypeId].rangedAtk > 0 && manhattan(m.worldPos, enemyUnit.worldPos) <= UNITS[m.unitTypeId].range);
    if (archers.length > 0) {
      const dmg = Math.min(32, archers.length * 6 + Math.round(heroD.morale / 25));
      archers.slice(0, 3).forEach((a) => spawnProjectile(a.worldPos, enemyUnit.worldPos, '#facc15'));
      const res = applyDamageToUnit(enemyUnit, dmg, 'enemy', true);
      addLog(`${sq.name} disparou ${archers.length} flecha(s) em ${UNITS[enemyUnit.unitTypeId].name} (${res.dmg} dano${res.killed ? ', eliminado!' : ''}).`, 'good');
      sq.moved = true;
      checkVictoryState();
      return true;
    }

    addLog(`${UNITS[enemyUnit.unitTypeId].name} está fora do alcance de ${sq.name}.`, 'warn');
    return false;
  }

  function tryAttackEnemyFromMember(sq, member, enemyUnit) {
    const def = UNITS[member.unitTypeId];
    const dist = manhattan(member.worldPos, enemyUnit.worldPos);
    const heroD = computeHeroDerived(stateRef.state.hero);

    if (dist === 1) {
      const raw = member.unitTypeId === 'hero' ? heroD.atk : def.meleeAtk + 2;
      const res = applyDamageToUnit(enemyUnit, raw, 'enemy', false);
      addLog(`${def.name} atacou ${UNITS[enemyUnit.unitTypeId].name} (${res.dmg} dano${res.killed ? ', eliminado!' : ''}).`, 'good');
      member.acted = true;
      checkVictoryState();
      return true;
    }
    if (def.rangedAtk > 0 && dist <= def.range) {
      spawnProjectile(member.worldPos, enemyUnit.worldPos, '#facc15');
      const res = applyDamageToUnit(enemyUnit, def.rangedAtk + 2, 'enemy', true);
      addLog(`${def.name} atirou em ${UNITS[enemyUnit.unitTypeId].name} (${res.dmg} dano${res.killed ? ', eliminado!' : ''}).`, 'good');
      member.acted = true;
      checkVictoryState();
      return true;
    }
    addLog(`${def.name} está fora do alcance (dist. ${dist}).`, 'warn');
    return false;
  }

  function handleCanvasClick(tx, ty) {
    const s = stateRef.state;
    if (s.status !== 'PLAYING' || stateRef.busy) return;
    if (tx < 0 || ty < 0 || tx >= CONFIG.GRID_W || ty >= CONFIG.GRID_H) return;

    const hit = findUnitAt(tx, ty);
    const sq = getSelectedSquad();

    // Selecionar outro esquadrão/soldado aliado ao clicar nele
    if (hit && hit.owner === 'player') {
      stateRef.selectedSquadId = hit.squad.id;
      if (hit.squad.mode === 'SCATTERED') {
        stateRef.selectedMemberId = hit.unit.id;
      } else {
        stateRef.selectedMemberId = null;
      }
      renderUI();
      return;
    }

    if (!sq) return;

    // Clicou em inimigo -> atacar
    if (hit && hit.owner === 'enemy') {
      if (sq.mode === 'FORMED') {
        if (sq.moved) {
          addLog(`${sq.name} já agiu neste turno.`, 'warn');
          return;
        }
        tryAttackEnemyFromSquad(sq, hit.unit);
      } else {
        const mem = getSelectedMember();
        if (!mem) {
          addLog('Selecione um soldado disperso para atacar.', 'warn');
          return;
        }
        if (mem.acted) {
          addLog(`${UNITS[mem.unitTypeId].name} já agiu neste turno.`, 'warn');
          return;
        }
        tryAttackEnemyFromMember(sq, mem, hit.unit);
      }
      renderUI();
      return;
    }

    // Clicou em tile livre -> mover
    if (isWall(tx, ty)) return;

    if (sq.mode === 'FORMED') {
      if (sq.moved) {
        addLog(`${sq.name} já agiu neste turno.`, 'warn');
        return;
      }
      const stats = getSquadStats(sq);
      const dist = manhattan(sq.anchor, { x: tx, y: ty });
      if (dist > stats.spd) {
        addLog(`Muito longe para ${sq.name} (máx. ${stats.spd} tiles neste turno).`, 'warn');
        return;
      }
      const isBlocked = buildBlockedFn(sq.id, null);
      const fit = FM.findBestFittingFormation(sq.members, { x: tx, y: ty }, sq.facing, sq.formation, isBlocked);
      if (!fit) {
        addLog('Nem Fila Única coube aqui — clique em Dispersar (D) para atravessar.', 'warn');
        return;
      }
      const autoChanged = fit !== sq.formation;
      sq.anchor = { x: tx, y: ty };
      sq.formation = fit;
      FM.syncMemberPositionsFromFormation(sq);
      sq.moved = true;
      if (autoChanged) {
        addLog(`${sq.name} comprimiu automaticamente para ${FM.FORMATION_LABELS[fit]}.`, 'warn');
      } else {
        addLog(`${sq.name} avançou em ${FM.FORMATION_LABELS[fit]}.`, 'normal');
      }
      renderUI();
    } else {
      const mem = getSelectedMember();
      if (!mem) {
        addLog('Clique primeiro em um soldado disperso.', 'warn');
        return;
      }
      if (mem.acted) {
        addLog(`${UNITS[mem.unitTypeId].name} já agiu neste turno.`, 'warn');
        return;
      }
      const def = UNITS[mem.unitTypeId];
      const maxSpd = mem.unitTypeId === 'hero' ? computeHeroDerived(s.hero).spd : def.speed;
      if (manhattan(mem.worldPos, { x: tx, y: ty }) > maxSpd) {
        addLog(`Muito longe para ${def.name} (máx. ${maxSpd} tiles).`, 'warn');
        return;
      }
      const isBlocked = buildBlockedFn(null, mem.id);
      if (isBlocked({ x: tx, y: ty })) return;
      mem.worldPos = { x: tx, y: ty };
      mem.acted = true;
      addLog(`${def.name} moveu para (${tx}, ${ty}).`, 'normal');
      renderUI();
    }
  }

  function resolveEnemyTurn() {
    const s = stateRef.state;
    if (s.status !== 'PLAYING' || stateRef.busy) return;
    stateRef.busy = true;

    const aliveEnemies = s.enemies.filter((e) => e.alive);
    for (const enemy of aliveEnemies) {
      const players = allLivingUnits(null, null).filter((o) => o.owner === 'player');
      if (players.length === 0) break;

      players.sort((a, b) => manhattan(enemy.worldPos, a.unit.worldPos) - manhattan(enemy.worldPos, b.unit.worldPos));
      const nearest = players[0].unit;
      const dist = manhattan(enemy.worldPos, nearest.worldPos);
      const eDef = UNITS[enemy.unitTypeId];

      // Atira se arqueiro em alcance
      if (eDef.rangedAtk > 0 && dist <= eDef.range && dist > 1) {
        spawnProjectile(enemy.worldPos, nearest.worldPos, '#f87171');
        const res = applyDamageToUnit(nearest, eDef.rangedAtk + Math.round(nextRand(s) * 2), 'player', false);
        addLog(`${eDef.name} flechou ${UNITS[nearest.unitTypeId].name} (${res.dmg}${res.killed ? ', caiu!' : ''}).`, 'bad');
        continue;
      }

      // Se não estiver adjacente, aproxima passo a passo
      if (dist > 1) {
        const isBlocked = buildBlockedFn(null, enemy.id);
        let steps = Math.min(2, eDef.speed);
        while (steps-- > 0) {
          const curDist = manhattan(enemy.worldPos, nearest.worldPos);
          if (curDist <= 1) break;
          const dirs = [
            { x: enemy.worldPos.x - 1, y: enemy.worldPos.y },
            { x: enemy.worldPos.x + 1, y: enemy.worldPos.y },
            { x: enemy.worldPos.x, y: enemy.worldPos.y - 1 },
            { x: enemy.worldPos.x, y: enemy.worldPos.y + 1 },
          ].filter((p) => !isBlocked(p));
          if (dirs.length === 0) break;
          dirs.sort((a, b) => manhattan(a, nearest.worldPos) - manhattan(b, nearest.worldPos));
          if (manhattan(dirs[0], nearest.worldPos) < curDist) {
            enemy.worldPos = dirs[0];
          } else {
            break;
          }
        }
      }

      // Ataca se alcançou corpo a corpo
      if (manhattan(enemy.worldPos, nearest.worldPos) === 1) {
        const res = applyDamageToUnit(nearest, eDef.meleeAtk + Math.round(nextRand(s) * 2), 'player', false);
        addLog(`${eDef.name} atingiu ${UNITS[nearest.unitTypeId].name} (${res.dmg}${res.killed ? ', caiu!' : ''}).`, 'bad');
      }
    }

    // Avançar turno e liberar ações
    s.turn += 1;
    for (const sq of s.squads) {
      sq.moved = false;
      for (const m of sq.members) m.acted = false;
    }

    stateRef.busy = false;
    checkVictoryState();
    renderUI();
  }

  function tryLoadOptionalSprites() {
    if (!CONFIG.USE_EXTERNAL_SPRITES) return;
    for (const key of Object.keys(UNITS)) {
      const def = UNITS[key];
      const img = new Image();
      img.onload = () => {
        stateRef.sprites[key] = img;
      };
      img.src = def.sprite;
    }
  }

  // --- Renderização Canvas ---
  function drawMap() {
    for (let y = 0; y < CONFIG.GRID_H; y++) {
      for (let x = 0; x < CONFIG.GRID_W; x++) {
        const ch = SIEGE_MAP_ROWS[y][x];
        const px = x * TS;
        const py = y * TS;

        if (ch === '.') ctx.fillStyle = (x + y) % 2 === 0 ? '#31442c' : '#2d3f28';
        else if (ch === 'R') ctx.fillStyle = '#6c5a44';
        else if (ch === 'C') ctx.fillStyle = (x + y) % 2 === 0 ? '#4e473f' : '#48413a';
        else if (ch === 'G' || ch === 'F') ctx.fillStyle = '#7b6851';
        else if (ch === 'W' || ch === 'P') ctx.fillStyle = '#332f2b';

        ctx.fillRect(px, py, TS, TS);

        if (ch === 'W' || ch === 'P') {
          ctx.fillStyle = '#5c554d';
          ctx.fillRect(px + 2, py + 2, TS - 4, TS - 8);
          ctx.strokeStyle = '#1f1b18';
          ctx.lineWidth = 1;
          ctx.strokeRect(px + 0.5, py + 0.5, TS - 1, TS - 1);
        } else {
          ctx.strokeStyle = 'rgba(0,0,0,0.16)';
          ctx.lineWidth = 1;
          ctx.strokeRect(px + 0.5, py + 0.5, TS - 1, TS - 1);
        }
      }
    }

    // Rótulos sutis para guiar o teste no portão e na fenda
    ctx.font = 'bold 10px sans-serif';
    ctx.fillStyle = 'rgba(255,235,190,0.75)';
    ctx.fillText('PORTÃO (2)', 10 * TS - 24, 6 * TS - 5);
    ctx.fillText('FENDA (1)', 10 * TS - 20, 12 * TS - 5);
    ctx.fillText('PÁTIO DO CASTELO', 15 * TS, 1 * TS + 14);
  }

  function drawToken(tx, ty, unit, isPlayer, isSelected, colorHex) {
    const cx = tx * TS + TS / 2;
    const cy = ty * TS + TS / 2;
    const def = UNITS[unit.unitTypeId];
    const sprite = stateRef.sprites[unit.unitTypeId];

    // Sombra base
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath();
    ctx.ellipse(cx, cy + 12, 13, 5, 0, 0, Math.PI * 2);
    ctx.fill();

    // Token com cor do reino (ou vermelho para inimigo)
    ctx.beginPath();
    ctx.arc(cx, cy, 14, 0, Math.PI * 2);
    ctx.fillStyle = isPlayer
      ? (unit.unitTypeId === 'hero' ? '#d4a44d' : colorHex)
      : '#b91c1c';
    ctx.fill();
    ctx.lineWidth = isSelected ? 3 : 2;
    ctx.strokeStyle = isSelected ? '#fef08a' : '#120f0c';
    ctx.stroke();

    if (sprite && sprite.complete && sprite.naturalWidth > 0) {
      ctx.drawImage(sprite, cx - 13, cy - 13, 26, 26);
    } else {
      ctx.font = unit.unitTypeId === 'hero' ? '15px sans-serif' : '14px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#fff';
      ctx.fillText(def.icon, cx, cy + 1);
    }

    // Mini barra de HP
    const ratio = Math.max(0, Math.min(1, unit.hp / unit.maxHp));
    ctx.fillStyle = '#111';
    ctx.fillRect(cx - 12, cy - 19, 24, 4);
    ctx.fillStyle = isPlayer ? '#4ade80' : '#f87171';
    ctx.fillRect(cx - 12, cy - 19, Math.round(24 * ratio), 4);
  }

  function drawHoverPreview() {
    const hover = stateRef.hoverTile;
    const sq = getSelectedSquad();
    const badge = document.getElementById('hoverBadge');
    if (!hover || !sq || stateRef.state.status !== 'PLAYING') {
      badge.textContent = 'Passe o mouse no mapa';
      return;
    }

    if (isWall(hover.x, hover.y)) {
      badge.textContent = `(${hover.x}, ${hover.y}) Muralha / Pilar`;
      return;
    }

    const hit = findUnitAt(hover.x, hover.y);
    if (hit && hit.owner === 'enemy') {
      ctx.strokeStyle = '#ef4444';
      ctx.lineWidth = 2.5;
      ctx.strokeRect(hover.x * TS + 2, hover.y * TS + 2, TS - 4, TS - 4);
      badge.textContent = `${UNITS[hit.unit.unitTypeId].name} • HP ${hit.unit.hp}/${hit.unit.maxHp} — Clique para atacar`;
      return;
    }

    if (sq.mode === 'FORMED') {
      const stats = getSquadStats(sq);
      const dist = manhattan(sq.anchor, hover);
      const isBlocked = buildBlockedFn(sq.id, null);
      const fit = FM.findBestFittingFormation(sq.members, hover, sq.facing, sq.formation, isBlocked);

      let color = '#3ea86b';
      let label = FM.FORMATION_LABELS[fit || sq.formation];
      if (!fit) {
        color = '#c94e45';
        label = 'Sem espaço — use Dispersar (D)';
      } else if (dist > stats.spd || sq.moved) {
        color = '#9ca3af';
        label = sq.moved ? 'Já agiu neste turno' : `Fora do alcance (${dist}/${stats.spd})`;
      } else if (fit !== sq.formation) {
        color = '#d89b2b';
        label = `Auto-comprime → ${FM.FORMATION_LABELS[fit]}`;
      }

      const drawForm = fit || sq.formation;
      const preview = FM.resolveFormationPositions(sq.members, hover, sq.facing, drawForm);
      const empties = FM.getEmptyFormationTiles(preview.length, hover, sq.facing, drawForm);

      for (const p of preview) {
        ctx.fillStyle = `${color}44`;
        ctx.strokeStyle = color;
        ctx.lineWidth = 2;
        ctx.fillRect(p.worldPos.x * TS + 3, p.worldPos.y * TS + 3, TS - 6, TS - 6);
        ctx.strokeRect(p.worldPos.x * TS + 3, p.worldPos.y * TS + 3, TS - 6, TS - 6);
      }

      // Contorno tracejado das vagas vazias (20 vagas do sargento)
      ctx.save();
      ctx.setLineDash([4, 3]);
      ctx.strokeStyle = 'rgba(255,255,255,0.28)';
      ctx.lineWidth = 1;
      for (const e of empties) {
        if (e.x >= 0 && e.y >= 0 && e.x < CONFIG.GRID_W && e.y < CONFIG.GRID_H) {
          ctx.strokeRect(e.x * TS + 5, e.y * TS + 5, TS - 10, TS - 10);
        }
      }
      ctx.restore();

      badge.textContent = `(${hover.x}, ${hover.y}) • ${label}`;
    } else {
      const mem = getSelectedMember();
      if (!mem) {
        badge.textContent = 'Modo Disperso: clique em um soldado seu.';
        return;
      }
      const def = UNITS[mem.unitTypeId];
      const maxSpd = mem.unitTypeId === 'hero' ? computeHeroDerived(stateRef.state.hero).spd : def.speed;
      const dist = manhattan(mem.worldPos, hover);
      const blocked = buildBlockedFn(null, mem.id)(hover);
      const ok = !blocked && !mem.acted && dist <= maxSpd;
      ctx.fillStyle = ok ? 'rgba(62,168,107,0.3)' : 'rgba(201,78,69,0.25)';
      ctx.strokeStyle = ok ? '#3ea86b' : '#c94e45';
      ctx.lineWidth = 2;
      ctx.fillRect(hover.x * TS + 3, hover.y * TS + 3, TS - 6, TS - 6);
      ctx.strokeRect(hover.x * TS + 3, hover.y * TS + 3, TS - 6, TS - 6);
      badge.textContent = `${def.name} • (${hover.x}, ${hover.y}) • Dist. ${dist}/${maxSpd}`;
    }
  }

  function renderFrame() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    drawMap();
    drawHoverPreview();

    const s = stateRef.state;
    const kingdomColor = (KINGDOMS[s.hero.kingdomId] || KINGDOMS.norte).color;

    // Esquadrões do jogador
    for (const sq of s.squads) {
      const isSqSel = sq.id === stateRef.selectedSquadId;
      for (const m of sq.members) {
        if (!m.alive) continue;
        const isSel = sq.mode === 'FORMED' ? isSqSel : (isSqSel && m.id === stateRef.selectedMemberId);
        drawToken(m.worldPos.x, m.worldPos.y, m, true, isSel, kingdomColor);
      }
    }

    // Inimigos
    for (const e of s.enemies) {
      if (!e.alive) continue;
      drawToken(e.worldPos.x, e.worldPos.y, e, false, false, '#b91c1c');
    }

    // Projéteis animados
    for (let i = stateRef.projectiles.length - 1; i >= 0; i--) {
      const p = stateRef.projectiles[i];
      p.t += 0.08;
      if (p.t >= 1) {
        stateRef.projectiles.splice(i, 1);
        continue;
      }
      const x = p.x0 + (p.x1 - p.x0) * p.t;
      const y = p.y0 + (p.y1 - p.y0) * p.t - Math.sin(p.t * Math.PI) * 32;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(x, y, 4, 0, Math.PI * 2);
      ctx.fill();
    }

    // Textos de dano flutuantes
    for (let i = stateRef.floatTexts.length - 1; i >= 0; i--) {
      const ft = stateRef.floatTexts[i];
      ft.life -= 0.025;
      ft.y -= 0.7;
      if (ft.life <= 0) {
        stateRef.floatTexts.splice(i, 1);
        continue;
      }
      ctx.save();
      ctx.globalAlpha = Math.max(0, ft.life);
      ctx.font = 'bold 14px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, ft.x, ft.y);
      ctx.restore();
    }

    requestAnimationFrame(renderFrame);
  }

  // --- UI HTML ---
  function renderSquadList() {
    const el = document.getElementById('squadList');
    const s = stateRef.state;
    el.innerHTML = s.squads.map((sq) => {
      const alive = sq.members.filter((m) => m.alive).length;
      const active = sq.id === stateRef.selectedSquadId ? 'active' : '';
      const modeText = sq.mode === 'FORMED' ? FM.FORMATION_LABELS[sq.formation] : 'Disperso (1×1)';
      return `
        <button class="squad-item ${active}" data-select-squad="${sq.id}" type="button">
          <div>
            <strong>${esc(sq.name)}</strong>
            <small>${esc(modeText)} • ${FM.DIR_LABELS[sq.facing]}${sq.moved ? ' • Agiu' : ''}</small>
          </div>
          <span class="squad-count">${alive}/${sq.maxCapacity}</span>
        </button>
      `;
    }).join('');
    el.querySelectorAll('[data-select-squad]').forEach((btn) => {
      btn.addEventListener('click', () => {
        stateRef.selectedSquadId = btn.getAttribute('data-select-squad');
        const sq = getSelectedSquad();
        stateRef.selectedMemberId = sq && sq.mode === 'SCATTERED'
          ? (sq.members.find((m) => m.alive) || {}).id || null
          : null;
        renderUI();
      });
    });
  }

  function renderSelectedPanel() {
    const sq = getSelectedSquad();
    const badge = document.getElementById('selectedBadge');
    const statsEl = document.getElementById('selectedStats');
    const toggleBtn = document.getElementById('btnToggleScatter');
    const formBtns = document.querySelectorAll('#formationButtons .btn-chip');

    if (!sq) return;
    const st = getSquadStats(sq);
    badge.textContent = sq.mode === 'FORMED' ? FM.DIR_LABELS[sq.facing] : 'Disperso';
    statsEl.innerHTML = `
      <div class="stat-cell"><span class="k">Vivos</span><span class="v">${st.alive}/${sq.maxCapacity}</span></div>
      <div class="stat-cell"><span class="k">HP Total</span><span class="v">${st.hp}</span></div>
      <div class="stat-cell"><span class="k">Vel.</span><span class="v">${st.spd}</span></div>
      <div class="stat-cell"><span class="k">Corpo</span><span class="v">${st.melee}</span></div>
      <div class="stat-cell"><span class="k">Distância</span><span class="v">${st.ranged}</span></div>
      <div class="stat-cell"><span class="k">Defesa</span><span class="v">${st.def}</span></div>
    `;

    formBtns.forEach((btn) => {
      const f = btn.getAttribute('data-form');
      btn.classList.toggle('active', sq.mode === 'FORMED' && sq.formation === f);
      btn.disabled = sq.mode === 'SCATTERED';
    });

    document.getElementById('btnRotate').disabled = sq.mode === 'SCATTERED';
    toggleBtn.textContent = sq.mode === 'FORMED' ? 'Dispersar (D)' : 'Reagrupar (D)';
  }

  function renderLog() {
    const el = document.getElementById('battleLog');
    el.innerHTML = stateRef.state.logs
      .map((l) => `<div class="log-entry ${l.tone}">${esc(l.text)}</div>`)
      .join('');
  }

  function renderInventoryModal() {
    const s = stateRef.state;
    if (!stateRef.invSquadId) stateRef.invSquadId = s.squads[0].id;
    const sq = s.squads.find((q) => q.id === stateRef.invSquadId) || s.squads[0];

    const tabsEl = document.getElementById('invSquadTabs');
    tabsEl.innerHTML = s.squads.map((q) => `
      <button class="btn-chip ${q.id === sq.id ? 'active' : ''}" data-inv-sq="${q.id}" type="button">
        ${esc(q.name)} (${q.members.filter((m) => m.alive).length}/${q.maxCapacity})
      </button>
    `).join('');
    tabsEl.querySelectorAll('[data-inv-sq]').forEach((b) => {
      b.addEventListener('click', () => {
        stateRef.invSquadId = b.getAttribute('data-inv-sq');
        renderInventoryModal();
      });
    });

    const alive = sq.members.filter((m) => m.alive);
    const st = getSquadStats(sq);
    document.getElementById('invSummary').textContent =
      `Capacidade: ${alive.length}/${sq.maxCapacity} • Corpo a corpo: ${st.melee} • À distância: ${st.ranged} • Defesa média: ${st.def} • Velocidade: ${st.spd}`;

    const grid = document.getElementById('invGrid20');
    const ordered = [...alive].sort((a, b) => {
      const rank = { FRONTLINE: 0, MELEE: 1, RANGED: 2 };
      return rank[a.role] - rank[b.role];
    });
    const cells = [];
    for (let i = 0; i < 20; i++) {
      if (i < ordered.length) {
        const m = ordered[i];
        const u = UNITS[m.unitTypeId];
        cells.push(`
          <div class="slot-20 filled role-${m.role}">
            <span class="slot-icon">${u.icon}</span>
            <span>${esc(u.short)}</span>
            <small>${m.hp}HP</small>
          </div>
        `);
      } else {
        cells.push(`<div class="slot-20">${i < sq.maxCapacity ? 'Vazio' : '—'}</div>`);
      }
    }
    grid.innerHTML = cells.join('');

    const reserveTypes = ['shieldbearer', 'swordsman', 'archer'];
    const resEl = document.getElementById('invReserveList');
    resEl.innerHTML = reserveTypes.map((typeId) => {
      const u = UNITS[typeId];
      const inSq = alive.filter((m) => m.unitTypeId === typeId).length;
      const inRes = s.reserve[typeId] || 0;
      return `
        <div class="reserve-row">
          <div>
            <strong>${u.icon} ${esc(u.name)}</strong>
            <small>No esquadrão: ${inSq} • Reserva: ${inRes}</small>
          </div>
          <div class="reserve-btns">
            <button class="btn" data-tr="remove" data-type="${typeId}" type="button" ${inSq === 0 ? 'disabled' : ''}>-1</button>
            <button class="btn btn-primary" data-tr="add" data-type="${typeId}" type="button" ${inRes === 0 || alive.length >= sq.maxCapacity ? 'disabled' : ''}>+1</button>
          </div>
        </div>
      `;
    }).join('');

    resEl.querySelectorAll('[data-tr]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const action = btn.getAttribute('data-tr');
        const typeId = btn.getAttribute('data-type');
        const curAlive = sq.members.filter((m) => m.alive);
        if (action === 'add' && (s.reserve[typeId] || 0) > 0 && curAlive.length < sq.maxCapacity) {
          s.reserve[typeId] -= 1;
          sq.members.push(makeMember(typeId, s.nextSeq++, sq.anchor));
          if (sq.mode === 'FORMED') FM.syncMemberPositionsFromFormation(sq);
          else {
            const isBlocked = buildBlockedFn(null, null);
            const pos = [sq.anchor, { x: sq.anchor.x - 1, y: sq.anchor.y }, { x: sq.anchor.x + 1, y: sq.anchor.y }].find((p) => !isBlocked(p)) || sq.anchor;
            sq.members[sq.members.length - 1].worldPos = { ...pos };
          }
          addLog(`+1 ${UNITS[typeId].name} transferido para ${sq.name}.`, 'good');
        } else if (action === 'remove') {
          const idx = sq.members.findIndex((m) => m.alive && m.unitTypeId === typeId);
          if (idx !== -1) {
            sq.members.splice(idx, 1);
            s.reserve[typeId] = (s.reserve[typeId] || 0) + 1;
            if (sq.mode === 'FORMED') FM.syncMemberPositionsFromFormation(sq);
            addLog(`1 ${UNITS[typeId].name} movido de ${sq.name} para a Reserva.`, 'normal');
          }
        }
        renderInventoryModal();
        renderUI();
      });
    });
  }

  function renderCharacterModal() {
    const hero = stateRef.state.hero;
    const nameEl = document.getElementById('charName');
    const kEl = document.getElementById('charKingdom');
    const tEl = document.getElementById('charTrait');
    nameEl.value = hero.name;

    kEl.innerHTML = Object.values(KINGDOMS).map((k) => `<option value="${k.id}">${esc(k.name)} (${esc(k.bonusText)})</option>`).join('');
    kEl.value = hero.kingdomId;

    tEl.innerHTML = Object.values(TRAITS).map((t) => `<option value="${t.id}">${esc(t.name)} — ${esc(t.desc)}</option>`).join('');
    tEl.value = hero.traitId;

    ['weapon', 'armor', 'shield', 'mount'].forEach((slot) => {
      const sel = document.getElementById(`eq${slot[0].toUpperCase()}${slot.slice(1)}`);
      sel.innerHTML = EQUIPMENT[slot].map((it) => `<option value="${it.id}">${esc(it.name)}</option>`).join('');
      sel.value = hero.equip[slot];
    });

    const attrLabels = { for: 'Força', agi: 'Agilidade', vig: 'Vigor', int: 'Inteligência', car: 'Carisma' };
    document.getElementById('attrPointsBadge').textContent = `Pontos livres: ${hero.points}`;
    const attrEl = document.getElementById('attrList');
    attrEl.innerHTML = Object.keys(attrLabels).map((key) => `
      <div class="attr-row">
        <span>${attrLabels[key]}</span>
        <div class="attr-ctrl">
          <button type="button" data-attr-dec="${key}" ${hero.attrs[key] <= 1 ? 'disabled' : ''}>−</button>
          <strong>${hero.attrs[key]}</strong>
          <button type="button" data-attr-inc="${key}" ${hero.points <= 0 ? 'disabled' : ''}>+</button>
        </div>
      </div>
    `).join('');

    attrEl.querySelectorAll('[data-attr-inc]').forEach((b) => b.addEventListener('click', () => {
      const k = b.getAttribute('data-attr-inc');
      if (hero.points > 0) {
        hero.attrs[k] += 1;
        hero.points -= 1;
        applyHeroStatsToGuard();
        renderCharacterModal();
        renderUI();
      }
    }));
    attrEl.querySelectorAll('[data-attr-dec]').forEach((b) => b.addEventListener('click', () => {
      const k = b.getAttribute('data-attr-dec');
      if (hero.attrs[k] > 1) {
        hero.attrs[k] -= 1;
        hero.points += 1;
        applyHeroStatsToGuard();
        renderCharacterModal();
        renderUI();
      }
    }));

    const d = computeHeroDerived(hero);
    document.getElementById('derivedStats').innerHTML = `
      <div class="stat-cell"><span class="k">HP Herói</span><span class="v">${d.hp}</span></div>
      <div class="stat-cell"><span class="k">Dano</span><span class="v">${d.atk}</span></div>
      <div class="stat-cell"><span class="k">Defesa</span><span class="v">${d.def}</span></div>
      <div class="stat-cell"><span class="k">Vel.</span><span class="v">${d.spd}</span></div>
      <div class="stat-cell"><span class="k">Moral</span><span class="v">${d.morale}</span></div>
      <div class="stat-cell"><span class="k">Guarda</span><span class="v">${d.guardCap}</span></div>
    `;
  }

  function renderTestsModal() {
    const results = FM.runSelfTests();
    const out = document.getElementById('testsOutput');
    out.innerHTML = results.map((r) => `
      <div class="test-row ${r.pass ? 'pass' : 'fail'}">
        <span>${esc(r.name)}</span>
        <strong>${r.pass ? 'PASS' : 'FAIL'}</strong>
      </div>
    `).join('');
  }

  function renderUI() {
    const s = stateRef.state;
    const aliveEnemies = s.enemies.filter((e) => e.alive).length;
    document.getElementById('turnIndicator').textContent = `Turno ${s.turn} • ${aliveEnemies} inimigo(s)`;
    renderSquadList();
    renderSelectedPanel();
    renderLog();
  }

  // --- Eventos ---
  function rotateSelected() {
    const sq = getSelectedSquad();
    if (!sq || sq.mode !== 'FORMED') return;
    const nextDir = (sq.facing + 1) % 4;
    const isBlocked = buildBlockedFn(sq.id, null);
    const fit = FM.findBestFittingFormation(sq.members, sq.anchor, nextDir, sq.formation, isBlocked);
    if (!fit) {
      addLog('Sem espaço para girar aqui.', 'warn');
      return;
    }
    sq.facing = nextDir;
    sq.formation = fit;
    FM.syncMemberPositionsFromFormation(sq);
    addLog(`${sq.name} girou para ${FM.DIR_LABELS[nextDir]}.`, 'normal');
    renderUI();
  }

  function toggleScatterSelected() {
    const sq = getSelectedSquad();
    if (!sq) return;
    if (sq.mode === 'FORMED') {
      FM.scatterSquad(sq);
      const first = sq.members.find((m) => m.alive);
      stateRef.selectedMemberId = first ? first.id : null;
      addLog(`${sq.name} DISPERSOU! Cada soldado agora se move 1×1.`, 'warn');
    } else {
      const res = FM.regroupSquad(sq, sq.formation, buildBlockedFn(sq.id, null));
      if (!res.ok) {
        addLog(res.reason, 'bad');
        return;
      }
      stateRef.selectedMemberId = null;
      addLog(`${sq.name} reagrupou em ${FM.FORMATION_LABELS[res.formation]}.`, 'good');
    }
    renderUI();
  }

  function getCanvasTile(ev) {
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    const px = (ev.clientX - rect.left) * scaleX;
    const py = (ev.clientY - rect.top) * scaleY;
    return { x: Math.floor(px / TS), y: Math.floor(py / TS) };
  }

  function bindEvents() {
    canvas.addEventListener('mousemove', (ev) => {
      stateRef.hoverTile = getCanvasTile(ev);
    });
    canvas.addEventListener('mouseleave', () => {
      stateRef.hoverTile = null;
    });
    canvas.addEventListener('click', (ev) => {
      const t = getCanvasTile(ev);
      handleCanvasClick(t.x, t.y);
    });

    document.querySelectorAll('#formationButtons .btn-chip').forEach((btn) => {
      btn.addEventListener('click', () => {
        const sq = getSelectedSquad();
        if (!sq || sq.mode !== 'FORMED') return;
        const desired = btn.getAttribute('data-form');
        const fit = FM.findBestFittingFormation(sq.members, sq.anchor, sq.facing, desired, buildBlockedFn(sq.id, null));
        if (!fit) {
          addLog('Sem espaço para essa formação aqui.', 'warn');
          return;
        }
        sq.formation = fit;
        FM.syncMemberPositionsFromFormation(sq);
        addLog(`${sq.name} assumiu ${FM.FORMATION_LABELS[fit]}.`, fit === desired ? 'normal' : 'warn');
        renderUI();
      });
    });

    document.getElementById('btnRotate').addEventListener('click', rotateSelected);
    document.getElementById('btnToggleScatter').addEventListener('click', toggleScatterSelected);
    document.getElementById('btnEndTurn').addEventListener('click', resolveEnemyTurn);

    document.getElementById('btnInventory').addEventListener('click', () => {
      renderInventoryModal();
      document.getElementById('inventoryModal').classList.remove('hidden');
    });
    document.getElementById('btnCharacter').addEventListener('click', () => {
      renderCharacterModal();
      document.getElementById('characterModal').classList.remove('hidden');
    });
    document.getElementById('btnTests').addEventListener('click', () => {
      renderTestsModal();
      document.getElementById('testsModal').classList.remove('hidden');
    });
    document.getElementById('btnRunTestsAgain').addEventListener('click', renderTestsModal);

    document.getElementById('btnSave').addEventListener('click', () => {
      const res = NET.saveLocal(CONFIG.SAVE_KEY, stateRef.state);
      addLog(res.ok ? 'Partida salva no navegador.' : `Erro ao salvar: ${res.error}`, res.ok ? 'good' : 'bad');
    });
    document.getElementById('btnLoad').addEventListener('click', () => {
      const loaded = NET.loadLocal(CONFIG.SAVE_KEY);
      if (!loaded) {
        addLog('Nenhum save encontrado neste navegador.', 'warn');
        return;
      }
      stateRef.state = loaded;
      stateRef.selectedSquadId = loaded.squads[0].id;
      stateRef.selectedMemberId = null;
      applyHeroStatsToGuard();
      checkVictoryState();
      addLog('Save carregado!', 'good');
      renderUI();
    });

    const resetFn = () => {
      stateRef.state = createInitialState();
      stateRef.selectedSquadId = stateRef.state.squads[0].id;
      stateRef.selectedMemberId = null;
      stateRef.invSquadId = stateRef.state.squads[0].id;
      applyHeroStatsToGuard();
      checkVictoryState();
      renderUI();
    };
    document.getElementById('btnReset').addEventListener('click', resetFn);
    document.getElementById('btnBannerReset').addEventListener('click', resetFn);

    document.querySelectorAll('[data-close]').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.getElementById(btn.getAttribute('data-close')).classList.add('hidden');
      });
    });

    // Inputs da ficha RPG
    document.getElementById('charName').addEventListener('input', (ev) => {
      stateRef.state.hero.name = ev.target.value.trim() || 'Comandante';
    });
    document.getElementById('charKingdom').addEventListener('change', (ev) => {
      stateRef.state.hero.kingdomId = ev.target.value;
      applyHeroStatsToGuard();
      renderCharacterModal();
      renderUI();
    });
    document.getElementById('charTrait').addEventListener('change', (ev) => {
      stateRef.state.hero.traitId = ev.target.value;
      applyHeroStatsToGuard();
      renderCharacterModal();
      renderUI();
    });
    ['weapon', 'armor', 'shield', 'mount'].forEach((slot) => {
      const sel = document.getElementById(`eq${slot[0].toUpperCase()}${slot.slice(1)}`);
      sel.addEventListener('change', (ev) => {
        stateRef.state.hero.equip[slot] = ev.target.value;
        applyHeroStatsToGuard();
        renderCharacterModal();
        renderUI();
      });
    });

    // Atalhos de teclado
    window.addEventListener('keydown', (ev) => {
      if (ev.target.tagName === 'INPUT' || ev.target.tagName === 'SELECT') return;
      const k = ev.key.toLowerCase();
      if (k === 'r') rotateSelected();
      else if (k === 'd') toggleScatterSelected();
      else if (k === 'escape') {
        document.querySelectorAll('.modal-backdrop').forEach((m) => m.classList.add('hidden'));
      }
    });
  }

  function init() {
    stateRef.state = createInitialState();
    stateRef.selectedSquadId = stateRef.state.squads[0].id;
    applyHeroStatsToGuard();
    tryLoadOptionalSprites();
    bindEvents();
    renderUI();
    requestAnimationFrame(renderFrame);
  }

  init();
})(window);
