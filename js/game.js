// Motor de batalha tática (zero-build) conectado ao CDR_BRIDGE / cdr_active_session.
(function () {
  'use strict';

  window.addEventListener('DOMContentLoaded', () => {
    const BRIDGE = window.CDR_BRIDGE;
    const canvas = document.getElementById('battleCanvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');

    const battleCtx = BRIDGE ? BRIDGE.consumePendingBattle() : null;
    const hero = (battleCtx && battleCtx.hero) || (BRIDGE ? BRIDGE.getActiveHero() : {
      name: 'Comandante',
      kingdomId: 'norte',
      colorHex: '#3b82f6',
      level: 1,
      derived: { maxHp: 160, defense: 15, damage: 30, speed: 4.8, morale: 80, troopLimit: 45 },
      equipment: { arma: 'Espada Curta', secundaria: 'Escudo Redondo' },
      fromLobby: false,
      roomCode: null,
    });
    const enemyInfo = (battleCtx && battleCtx.enemy) || { name: 'Bando da Estrada', troops: 14, tier: 1 };

    window.CDR_ACTIVE_HERO = hero;
    window.CDR_ACTIVE_ENEMY = enemyInfo;

    const COLS = 21;
    const ROWS = 11;
    const TILE_W = canvas.width / COLS;
    const TILE_H = canvas.height / ROWS;

    const state = {
      turn: 1,
      selectedId: 'ally-hero',
      squads: [
        {
          id: 'ally-hero',
          name: `${hero.name} (Guarda)`,
          side: 'ALLY',
          color: hero.colorHex,
          x: 3,
          y: 5,
          hp: hero.derived.maxHp,
          maxHp: hero.derived.maxHp,
          defense: hero.derived.defense,
          damage: hero.derived.damage,
          troops: Math.min(20, Math.max(5, Math.round(hero.derived.troopLimit * 0.4))),
          formation: 'LINE',
          scattered: false,
          acted: false,
        },
        {
          id: 'ally-sgt',
          name: 'Sgt. Rodrigo',
          side: 'ALLY',
          color: hero.colorHex,
          x: 3,
          y: 2,
          hp: 140,
          maxHp: 140,
          defense: Math.max(6, Math.round(hero.derived.defense * 0.7)),
          damage: Math.max(12, Math.round(hero.derived.damage * 0.65)),
          troops: 12,
          formation: 'BLOCK',
          scattered: false,
          acted: false,
        },
        {
          id: 'enemy-1',
          name: enemyInfo.name,
          side: 'ENEMY',
          color: '#dc2626',
          x: 16,
          y: 5,
          hp: 120 + (enemyInfo.tier || 1) * 30,
          maxHp: 120 + (enemyInfo.tier || 1) * 30,
          defense: 8 + (enemyInfo.tier || 1) * 2,
          damage: 16 + (enemyInfo.tier || 1) * 4,
          troops: enemyInfo.troops || 14,
          formation: 'LINE',
          scattered: false,
          acted: false,
        },
      ],
      logs: [],
    };

    function log(msg) {
      state.logs.unshift(`[T${state.turn}] ${msg}`);
      const box = document.getElementById('battleLog');
      if (box) {
        box.innerHTML = state.logs.slice(0, 25).map((line) => `<div>${line}</div>`).join('');
      }
    }

    function syncSidebar() {
      const heroSq = state.squads.find((s) => s.id === 'ally-hero');
      const nameEl = document.getElementById('heroName');
      const metaEl = document.getElementById('heroMeta');
      const enemyEl = document.getElementById('enemyBox');
      const subEl = document.getElementById('battleSubtitle');

      if (nameEl) nameEl.textContent = hero.name;
      if (metaEl) {
        const eq = hero.equipment?.arma ? ` • ⚔️ ${hero.equipment.arma}` : '';
        metaEl.textContent = `${hero.kingdomId.toUpperCase()} • Nv.${hero.level}${eq}`;
      }
      if (document.getElementById('statHp')) document.getElementById('statHp').textContent = String(heroSq ? heroSq.hp : 0);
      if (document.getElementById('statDef')) document.getElementById('statDef').textContent = String(hero.derived.defense);
      if (document.getElementById('statDmg')) document.getElementById('statDmg').textContent = String(hero.derived.damage);
      if (document.getElementById('statTroops')) document.getElementById('statTroops').textContent = String(hero.derived.troopLimit);
      if (enemyEl) enemyEl.textContent = `Alvo: ${enemyInfo.name} (${enemyInfo.troops} tropas)`;
      if (subEl) subEl.textContent = `Turno ${state.turn} • ${hero.fromLobby ? `Sala ${hero.roomCode || '-'}` : 'Modo livre'}`;
    }

    function getFormationOffsets(formation, scattered) {
      if (scattered) return [{ dx: 0, dy: 0 }, { dx: -1, dy: -1 }, { dx: 1, dy: 1 }];
      if (formation === 'COLUMN') return [{ dx: 0, dy: -1 }, { dx: 0, dy: 0 }, { dx: 0, dy: 1 }];
      if (formation === 'BLOCK') return [{ dx: 0, dy: 0 }, { dx: 1, dy: 0 }, { dx: 0, dy: 1 }, { dx: 1, dy: 1 }];
      return [{ dx: -1, dy: 0 }, { dx: 0, dy: 0 }, { dx: 1, dy: 0 }];
    }

    function draw() {
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      for (let r = 0; r < ROWS; r++) {
        for (let c = 0; c < COLS; c++) {
          ctx.fillStyle = (r + c) % 2 === 0 ? '#211d18' : '#1b1814';
          ctx.fillRect(c * TILE_W, r * TILE_H, TILE_W, TILE_H);
          ctx.strokeStyle = '#2d261f';
          ctx.strokeRect(c * TILE_W, r * TILE_H, TILE_W, TILE_H);
        }
      }

      for (const sq of state.squads) {
        if (sq.hp <= 0) continue;
        const offsets = getFormationOffsets(sq.formation, sq.scattered);
        const visibleCount = Math.min(offsets.length, Math.max(1, Math.ceil(sq.troops / 5)));

        for (let i = 0; i < visibleCount; i++) {
          const cx = (sq.x + offsets[i].dx + 0.5) * TILE_W;
          const cy = (sq.y + offsets[i].dy + 0.5) * TILE_H;
          ctx.fillStyle = sq.color;
          ctx.beginPath();
          ctx.arc(cx, cy, Math.min(TILE_W, TILE_H) * 0.28, 0, Math.PI * 2);
          ctx.fill();
          if (sq.id === state.selectedId) {
            ctx.strokeStyle = '#fde68a';
            ctx.lineWidth = 2.5;
            ctx.stroke();
          }
        }

        ctx.fillStyle = '#efe6d5';
        ctx.font = 'bold 11px sans-serif';
        ctx.fillText(`${sq.name} (${sq.hp} HP)`, sq.x * TILE_W + 4, sq.y * TILE_H + 12);
      }
    }

    function attackSquad(attacker, defender) {
      const raw = Math.max(5, attacker.damage - Math.round(defender.defense * 0.35));
      defender.hp = Math.max(0, defender.hp - raw);
      defender.troops = Math.max(0, defender.troops - Math.max(1, Math.round(raw / 12)));
      attacker.acted = true;
      log(`${attacker.name} causou ${raw} de dano em ${defender.name}.`);
    }

    canvas.addEventListener('click', (ev) => {
      const rect = canvas.getBoundingClientRect();
      const gx = Math.floor(((ev.clientX - rect.left) / rect.width) * COLS);
      const gy = Math.floor(((ev.clientY - rect.top) / rect.height) * ROWS);

      const clicked = state.squads.find((s) => s.hp > 0 && s.x === gx && s.y === gy);
      if (clicked && clicked.side === 'ALLY') {
        state.selectedId = clicked.id;
        draw();
        return;
      }

      const sel = state.squads.find((s) => s.id === state.selectedId && s.side === 'ALLY' && s.hp > 0);
      if (!sel || sel.acted) return;

      if (clicked && clicked.side === 'ENEMY') {
        attackSquad(sel, clicked);
      } else {
        sel.x = Math.max(0, Math.min(COLS - 1, gx));
        sel.y = Math.max(0, Math.min(ROWS - 1, gy));
        sel.acted = true;
        log(`${sel.name} avançou para (${sel.x}, ${sel.y}).`);
      }

      syncSidebar();
      draw();
    });

    function setFormation(name) {
      const sel = state.squads.find((s) => s.id === state.selectedId);
      if (!sel) return;
      sel.formation = name;
      sel.scattered = false;
      log(`${sel.name} mudou para formação ${name}.`);
      draw();
    }

    function toggleScatter() {
      const sel = state.squads.find((s) => s.id === state.selectedId);
      if (!sel) return;
      sel.scattered = !sel.scattered;
      log(`${sel.name} ${sel.scattered ? 'DISPERSOU' : 'REAGRUPOU'}.`);
      draw();
    }

    document.getElementById('btnFormLine').addEventListener('click', () => setFormation('LINE'));
    document.getElementById('btnFormColumn').addEventListener('click', () => setFormation('COLUMN'));
    document.getElementById('btnFormBlock').addEventListener('click', () => setFormation('BLOCK'));
    document.getElementById('btnScatter').addEventListener('click', toggleScatter);

    window.addEventListener('keydown', (ev) => {
      if (ev.key.toLowerCase() === 'd') toggleScatter();
    });

    document.getElementById('btnEndTurn').addEventListener('click', () => {
      const enemies = state.squads.filter((s) => s.side === 'ENEMY' && s.hp > 0);
      const allies = state.squads.filter((s) => s.side === 'ALLY' && s.hp > 0);

      for (const en of enemies) {
        const target = allies[0];
        if (!target) break;
        const dist = Math.hypot(en.x - target.x, en.y - target.y);
        if (dist <= 2.2) {
          attackSquad(en, target);
        } else {
          en.x += Math.sign(target.x - en.x);
          en.y += Math.sign(target.y - en.y);
          log(`${en.name} marchou em direção a ${target.name}.`);
        }
      }

      for (const sq of state.squads) sq.acted = false;
      state.turn += 1;

      if (enemies.every((e) => e.hp <= 0)) {
        log('Vitória! Todos os inimigos foram derrotados.');
        if (BRIDGE) BRIDGE.clearPendingBattle();
        window.CDR_ACCOUNT?.unlockAchievement?.('primeira_vitoria');
      } else if (allies.every((a) => a.hp <= 0)) {
        log('Derrota! Sua guarda foi abatida.');
      }

      syncSidebar();
      draw();
    });

    log(`Batalha iniciada com ${hero.name} (Nv.${hero.level}) contra ${enemyInfo.name}.`);
    syncSidebar();
    draw();
  });
})();
