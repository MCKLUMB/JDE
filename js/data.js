// Dados estáticos do jogo (edite facilmente reinos, unidades, equipamentos e o mapa).
// Quando tiver os sprites da Meta AI dentro de ./assets/units/, troque USE_EXTERNAL_SPRITES para true.
(function (global) {
  'use strict';

  const CONFIG = {
    USE_EXTERNAL_SPRITES: false,
    SAVE_KEY: 'cronicas_do_reino_simples_v1',
    GRID_W: 24,
    GRID_H: 16,
    TILE_SIZE: 40,
    MAX_SQUAD_CAPACITY: 20,
    SEED: 20261223,
  };

  const KINGDOMS = {
    norte: {
      id: 'norte',
      name: 'Reino do Norte',
      color: '#3b82f6',
      bonusText: '+2 Vigor, +1 Defesa',
      bonus: { vig: 2, def: 1 },
    },
    solar: {
      id: 'solar',
      name: 'Império Solar',
      color: '#d4a44d',
      bonusText: '+2 Carisma, +2 Limite de Guarda',
      bonus: { car: 2, guardCap: 2 },
    },
    costa: {
      id: 'costa',
      name: 'Liga Costeira',
      color: '#10b981',
      bonusText: '+2 Agilidade, +1 Velocidade',
      bonus: { agi: 2, spd: 1 },
    },
  };

  const TRAITS = {
    disciplined: {
      id: 'disciplined',
      name: 'Disciplinado',
      desc: '+2 Defesa em batalha',
      bonus: { def: 2 },
    },
    scout: {
      id: 'scout',
      name: 'Batedor',
      desc: '+1 Velocidade no grid',
      bonus: { spd: 1 },
    },
    commander: {
      id: 'commander',
      name: 'Comandante Nato',
      desc: '+3 Limite de Guarda e +10 Moral',
      bonus: { guardCap: 3, morale: 10 },
    },
    impulsive: {
      id: 'impulsive',
      name: 'Impulsivo',
      desc: '+3 Dano, -1 Defesa',
      bonus: { atk: 3, def: -1 },
    },
  };

  const EQUIPMENT = {
    weapon: [
      { id: 'short_sword', name: 'Espada Curta', atk: 3, def: 0, spd: 0 },
      { id: 'long_sword', name: 'Espada Longa', atk: 6, def: 0, spd: 0 },
      { id: 'war_axe', name: 'Machado de Guerra', atk: 9, def: -1, spd: 0 },
    ],
    armor: [
      { id: 'leather', name: 'Couro Batido', hp: 8, def: 2, spd: 0 },
      { id: 'chain', name: 'Cota de Malha', hp: 16, def: 5, spd: 0 },
      { id: 'plate', name: 'Placas de Aço', hp: 26, def: 8, spd: -1 },
    ],
    shield: [
      { id: 'none', name: 'Sem Escudo', def: 0 },
      { id: 'round', name: 'Escudo Redondo', def: 3 },
      { id: 'tower', name: 'Escudo de Torre', def: 5 },
    ],
    mount: [
      { id: 'foot', name: 'A Pé', spd: 0, atk: 0 },
      { id: 'horse', name: 'Cavalo de Guerra', spd: 2, atk: 2 },
    ],
  };

  const UNITS = {
    shieldbearer: {
      id: 'shieldbearer',
      name: 'Escudeiro',
      short: 'Esc.',
      icon: '🛡',
      role: 'FRONTLINE',
      maxHp: 22,
      meleeAtk: 6,
      rangedAtk: 0,
      def: 4,
      range: 1,
      speed: 4,
      sprite: './assets/units/unit_shieldbearer.webp',
    },
    swordsman: {
      id: 'swordsman',
      name: 'Espadachim',
      short: 'Esp.',
      icon: '⚔',
      role: 'MELEE',
      maxHp: 18,
      meleeAtk: 10,
      rangedAtk: 0,
      def: 2,
      range: 1,
      speed: 5,
      sprite: './assets/units/unit_swordsman.webp',
    },
    archer: {
      id: 'archer',
      name: 'Arqueiro',
      short: 'Arq.',
      icon: '🏹',
      role: 'RANGED',
      maxHp: 12,
      meleeAtk: 3,
      rangedAtk: 8,
      def: 1,
      range: 5,
      speed: 5,
      sprite: './assets/units/unit_archer.webp',
    },
    hero: {
      id: 'hero',
      name: 'Herói',
      short: 'Her.',
      icon: '👑',
      role: 'FRONTLINE',
      maxHp: 45,
      meleeAtk: 12,
      rangedAtk: 0,
      def: 5,
      range: 1,
      speed: 5,
      sprite: './assets/units/unit_hero.webp',
    },
    bandit: {
      id: 'bandit',
      name: 'Bandido',
      short: 'Ban.',
      icon: '🪓',
      role: 'MELEE',
      maxHp: 15,
      meleeAtk: 7,
      rangedAtk: 0,
      def: 1,
      range: 1,
      speed: 4,
      sprite: './assets/units/unit_bandit.webp',
    },
    enemy_archer: {
      id: 'enemy_archer',
      name: 'Arq. Inimigo',
      short: 'Arq.',
      icon: '🎯',
      role: 'RANGED',
      maxHp: 11,
      meleeAtk: 2,
      rangedAtk: 6,
      def: 1,
      range: 5,
      speed: 4,
      sprite: './assets/units/unit_archer.webp',
    },
  };

  // Legenda do mapa de cerco (24 x 16):
  // '.' = grama | 'R' = estrada | 'W' = muralha | 'G' = portão (2 tiles)
  // 'F' = fenda na muralha (1 tile) | 'C' = pátio/salão | 'P' = pilar interno
  const SIEGE_MAP_ROWS = [
    '..........WCCCCCCCCCCCCC',
    '..........WCCCCCCCCCCCCC',
    '..........WCCCCCCCCCCCCC',
    '..........WCCCPCCCCCPCCC',
    '..........WCCCCCCCCCCCCC',
    '..........WCCCCCCCCCCCCC',
    'RRRRRRRRRRGCCCCCCCCCCCCC',
    'RRRRRRRRRRGCCCCCCCCCCCCC',
    '..........WCCCCCCCCCCCCC',
    '..........WCCCPCCCCCPCCC',
    '..........WCCCCCCCCCCCCC',
    '..........WCCCCCCCCCCCCC',
    '..........FCCCCCCCCCCCCC',
    '..........WCCCCCCCCCCCCC',
    '..........WCCCCCCCCCCCCC',
    '..........WCCCCCCCCCCCCC',
  ];

  global.CDR_DATA = {
    CONFIG,
    KINGDOMS,
    TRAITS,
    EQUIPMENT,
    UNITS,
    SIEGE_MAP_ROWS,
  };
})(window);
