// Núcleo puro: Criar Partida -> Código -> Lobby -> Criação de Personagem.
// Sem DOM, sem storage e sem rede. Compatível com navegador (window.CDR_LOBBY_CORE) e Node.
(function (root, factory) {
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = factory();
  } else {
    root.CDR_LOBBY_CORE = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : window, function () {
  'use strict';

  const MAX_PLAYERS = 4;
  const BASE_ATTR = 5;
  const ATTR_POINTS = 15;
  const MIN_ATTR = 3;
  const MAX_ATTR = 15;
  const MAX_TRAITS = 2;
  const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const CODE_LENGTH = 6;

  const ATTRIBUTES = [
    { key: 'forca', label: 'Força', desc: 'Dano corpo a corpo e vigor bruto' },
    { key: 'agilidade', label: 'Agilidade', desc: 'Velocidade no mapa e defesa leve' },
    { key: 'vigor', label: 'Vigor', desc: 'HP máximo e resistência' },
    { key: 'inteligencia', label: 'Inteligência', desc: 'Tática e moral do grupo' },
    { key: 'carisma', label: 'Carisma', desc: 'Limite de tropas, moral e diplomacia' },
  ];

  const EQUIPMENT_SLOTS = [
    { key: 'elmo', label: 'Elmo' },
    { key: 'peitoral', label: 'Peitoral' },
    { key: 'pernas', label: 'Pernas' },
    { key: 'luvas', label: 'Luvas' },
    { key: 'arma', label: 'Arma Principal' },
    { key: 'secundaria', label: 'Secundária / Escudo' },
    { key: 'montaria', label: 'Montaria' },
  ];

  // Alinhados aos reinos e cores hex de js/worldgen.js
  const KINGDOMS = [
    {
      id: 'norte',
      name: 'Reino do Norte',
      hex: '#3b82f6',
      summary: '+1 Vigor, +4 Moral',
      desc: 'Infantaria resistente e fortalezas de inverno.',
      bonuses: { vigor: 1, morale: 4 },
    },
    {
      id: 'solar',
      name: 'Império Solar',
      hex: '#d4a44d',
      summary: '+1 Carisma, +6 Limite de Tropas, +2 Moral',
      desc: 'Grandes exércitos sob estandarte imperial.',
      bonuses: { carisma: 1, troopLimit: 6, morale: 2 },
    },
    {
      id: 'costeira',
      name: 'Liga Costeira',
      hex: '#10b981',
      summary: '+1 Agilidade, +0.4 Velocidade, +2 Limite',
      desc: 'Rotas comerciais velozes e portos fortificados.',
      bonuses: { agilidade: 1, speed: 0.4, troopLimit: 2 },
    },
    {
      id: 'ilhas',
      name: 'Clã das Ilhas',
      hex: '#a855f7',
      summary: '+1 Força, +2 Dano, +2 Moral',
      desc: 'Guerreiros ferozes habituados a cercos e saques.',
      bonuses: { forca: 1, damage: 2, morale: 2 },
    },
    {
      id: 'ocidental',
      name: 'Marca Ocidental',
      hex: '#ef4444',
      summary: '+1 Vigor, +2 Defesa, +2 Limite',
      desc: 'Fronteira militar habituada a defender vales e estreitos.',
      bonuses: { vigor: 1, defense: 2, troopLimit: 2 },
    },
    {
      id: 'boreal',
      name: 'Ducado Boreal',
      hex: '#06b6d4',
      summary: '+1 Inteligência, +4 Moral, +2 Limite',
      desc: 'Estrategistas metódicos e oficiais disciplinados.',
      bonuses: { inteligencia: 1, morale: 4, troopLimit: 2 },
    },
  ];

  const TRAITS = [
    {
      id: 'lider_nato',
      name: 'Líder Nato',
      pro: '+2 Carisma, +6 Limite de Tropas',
      con: '-1 Dano pessoal',
      mods: { carisma: 2, troopLimit: 6, damage: -1 },
    },
    {
      id: 'veterano',
      name: 'Veterano de Cerco',
      pro: '+1 Força, +1 Vigor, +12 HP',
      con: '-1 Carisma',
      mods: { forca: 1, vigor: 1, maxHp: 12, carisma: -1 },
    },
    {
      id: 'batedor',
      name: 'Batedor',
      pro: '+2 Agilidade, +0.6 Velocidade',
      con: '-2 Defesa',
      mods: { agilidade: 2, speed: 0.6, defense: -2 },
    },
    {
      id: 'estrategista',
      name: 'Estrategista',
      pro: '+2 Inteligência, +6 Moral',
      con: '-8 HP máximo',
      mods: { inteligencia: 2, morale: 6, maxHp: -8 },
    },
    {
      id: 'implacavel',
      name: 'Implacável',
      pro: '+4 Dano base',
      con: '-6 Moral',
      mods: { damage: 4, morale: -6 },
    },
    {
      id: 'diplomata',
      name: 'Diplomata',
      pro: '+1 Carisma, +5 Moral, +4 Limite',
      con: '-1 Força',
      mods: { carisma: 1, morale: 5, troopLimit: 4, forca: -1 },
    },
  ];

  const STARTER_KITS = [
    {
      id: 'guarda',
      name: 'Guarda de Escudo',
      summary: '+10 HP, +8 Def, +5 Dano',
      mods: { maxHp: 10, defense: 8, damage: 5, speed: 0 },
      slots: {
        elmo: 'Capuz de Ferro',
        peitoral: 'Gibão Acolchoado',
        pernas: 'Grevas de Couro',
        luvas: 'Manoplas Simples',
        arma: 'Espada Curta',
        secundaria: 'Escudo Redondo',
        montaria: 'A pé',
      },
    },
    {
      id: 'explorador',
      name: 'Explorador',
      summary: '+4 Def, +6 Dano, +0.6 Vel',
      mods: { maxHp: 0, defense: 4, damage: 6, speed: 0.6 },
      slots: {
        elmo: 'Capuz de Viagem',
        peitoral: 'Colete de Couro',
        pernas: 'Botas Leves',
        luvas: 'Luvas de Arqueiro',
        arma: 'Arco Longo',
        secundaria: 'Adaga de Caça',
        montaria: 'Mula de Carga',
      },
    },
    {
      id: 'cavaleiro',
      name: 'Cavaleiro Errante',
      summary: '+6 HP, +7 Def, +7 Dano, +1.1 Vel',
      mods: { maxHp: 6, defense: 7, damage: 7, speed: 1.1 },
      slots: {
        elmo: 'Elmo Cônico',
        peitoral: 'Cota de Malha Curta',
        pernas: 'Botas de Montaria',
        luvas: 'Luvas de Couro Grosso',
        arma: 'Espada Longa',
        secundaria: 'Broquel de Madeira',
        montaria: 'Rocim',
      },
    },
  ];

  const BOT_NAMES = ['Lorde Aldric', 'Lady Isolde', 'Barão Torin', 'Capitã Vespera'];
  const RANDOM_NAMES = ['Sor Valen', 'Lady Rowena', 'Capitão Darek', 'Freira Lyra', 'Barão Orin', 'Sargenta Talia'];

  function clone(value) {
    return JSON.parse(JSON.stringify(value));
  }

  function sanitizeName(raw, fallback) {
    const clean = String(raw ?? '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 24);
    return clean || String(fallback || 'Comandante');
  }

  function normalizeCode(raw) {
    return String(raw ?? '')
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '')
      .slice(0, CODE_LENGTH);
  }

  function isValidCode(raw) {
    const code = normalizeCode(raw);
    if (code.length !== CODE_LENGTH) return false;
    for (let i = 0; i < code.length; i++) {
      if (CODE_ALPHABET.indexOf(code[i]) === -1) return false;
    }
    return true;
  }

  function generateRoomCode(rngFn) {
    const n = CODE_ALPHABET.length;
    let out = '';
    if (!rngFn && typeof globalThis !== 'undefined' && globalThis.crypto && globalThis.crypto.getRandomValues) {
      const bytes = new Uint8Array(CODE_LENGTH);
      globalThis.crypto.getRandomValues(bytes);
      for (let i = 0; i < CODE_LENGTH; i++) out += CODE_ALPHABET[bytes[i] % n];
      return out;
    }
    const rand = typeof rngFn === 'function' ? rngFn : Math.random;
    for (let i = 0; i < CODE_LENGTH; i++) {
      out += CODE_ALPHABET[Math.floor(rand() * n) % n];
    }
    return out;
  }

  function defaultAttrs() {
    return {
      forca: BASE_ATTR,
      agilidade: BASE_ATTR,
      vigor: BASE_ATTR,
      inteligencia: BASE_ATTR,
      carisma: BASE_ATTR,
    };
  }

  function getRemainingPoints(attrs) {
    let spent = 0;
    for (let i = 0; i < ATTRIBUTES.length; i++) {
      const k = ATTRIBUTES[i].key;
      const val = Number(attrs && attrs[k] != null ? attrs[k] : BASE_ATTR);
      spent += val - BASE_ATTR;
    }
    return ATTR_POINTS - spent;
  }

  function getKingdom(id) {
    return KINGDOMS.find((k) => k.id === id) || KINGDOMS[0];
  }

  function getKit(id) {
    return STARTER_KITS.find((k) => k.id === id) || STARTER_KITS[0];
  }

  function createRandomDraft(currentName, rngFn) {
    const rand = typeof rngFn === 'function' ? rngFn : Math.random;
    const kingdom = KINGDOMS[Math.floor(rand() * KINGDOMS.length)];
    const kit = STARTER_KITS[Math.floor(rand() * STARTER_KITS.length)];

    const pool = TRAITS.map((t) => t.id);
    const traitCount = rand() < 0.2 ? 1 : MAX_TRAITS;
    const traitIds = [];
    while (traitIds.length < traitCount && pool.length > 0) {
      const pickIdx = Math.floor(rand() * pool.length);
      traitIds.push(pool.splice(pickIdx, 1)[0]);
    }

    const attrs = defaultAttrs();
    let pts = ATTR_POINTS;
    while (pts > 0) {
      const key = ATTRIBUTES[Math.floor(rand() * ATTRIBUTES.length)].key;
      if (attrs[key] < MAX_ATTR) {
        attrs[key] += 1;
        pts -= 1;
      }
    }

    const fallbackName = RANDOM_NAMES[Math.floor(rand() * RANDOM_NAMES.length)];
    return {
      name: sanitizeName(currentName, fallbackName),
      kingdomId: kingdom.id,
      traitIds,
      attrs,
      kitId: kit.id,
    };
  }

  function computeDerivedStats(params) {
    const p = params || {};
    const kingdom = getKingdom(p.kingdomId);
    const kit = getKit(p.kitId);
    const traitIds = Array.isArray(p.traitIds) ? p.traitIds : [];
    const base = p.attrs || defaultAttrs();

    const effective = {};
    for (let i = 0; i < ATTRIBUTES.length; i++) {
      const k = ATTRIBUTES[i].key;
      effective[k] = Number(base[k] != null ? base[k] : BASE_ATTR);
    }

    const mods = {
      maxHp: Number(kit.mods.maxHp || 0),
      defense: Number(kit.mods.defense || 0),
      damage: Number(kit.mods.damage || 0),
      speed: Number(kit.mods.speed || 0),
      morale: 0,
      troopLimit: 0,
    };

    const kb = kingdom.bonuses || {};
    for (const key in kb) {
      if (Object.prototype.hasOwnProperty.call(effective, key)) effective[key] += kb[key];
      else if (Object.prototype.hasOwnProperty.call(mods, key)) mods[key] += kb[key];
    }

    for (let i = 0; i < traitIds.length; i++) {
      const tr = TRAITS.find((t) => t.id === traitIds[i]);
      if (!tr) continue;
      for (const key in tr.mods) {
        if (Object.prototype.hasOwnProperty.call(effective, key)) effective[key] += tr.mods[key];
        else if (Object.prototype.hasOwnProperty.call(mods, key)) mods[key] += tr.mods[key];
      }
    }

    for (const key in effective) {
      if (effective[key] < 1) effective[key] = 1;
    }

    return {
      effective,
      maxHp: Math.max(30, Math.round(60 + effective.vigor * 10 + effective.forca * 3 + mods.maxHp)),
      defense: Math.max(0, Math.round(effective.vigor * 0.8 + effective.agilidade * 0.4 + mods.defense)),
      damage: Math.max(1, Math.round(8 + effective.forca * 1.8 + effective.agilidade * 0.6 + mods.damage)),
      speed: Number(Math.max(1.5, 3.6 + effective.agilidade * 0.18 + mods.speed).toFixed(1)),
      morale: Math.max(10, Math.min(100, Math.round(50 + effective.carisma * 3 + effective.inteligencia * 1.5 + mods.morale))),
      troopLimit: Math.max(10, Math.round(12 + effective.carisma * 4 + effective.inteligencia * 1 + mods.troopLimit)),
    };
  }

  function validateCharacter(charData) {
    const errors = [];
    const d = charData || {};
    const name = String(d.name ?? '').replace(/\s+/g, ' ').trim().slice(0, 24);
    if (name.length < 2) errors.push('O nome do personagem precisa ter pelo menos 2 caracteres.');

    const kingdom = KINGDOMS.find((k) => k.id === d.kingdomId);
    if (!kingdom) errors.push('Escolha um reino / nacionalidade válido.');

    const kit = STARTER_KITS.find((k) => k.id === d.kitId);
    if (!kit) errors.push('Escolha um equipamento inicial válido.');

    const rawTraits = Array.isArray(d.traitIds) ? d.traitIds : [];
    const uniqueTraits = [];
    for (let i = 0; i < rawTraits.length; i++) {
      const id = rawTraits[i];
      if (!TRAITS.find((t) => t.id === id)) {
        errors.push(`Traço inválido: ${id}`);
      } else if (uniqueTraits.indexOf(id) === -1) {
        uniqueTraits.push(id);
      }
    }
    if (uniqueTraits.length > MAX_TRAITS) {
      errors.push(`Você pode escolher no máximo ${MAX_TRAITS} traços.`);
    }

    const attrs = {};
    for (let i = 0; i < ATTRIBUTES.length; i++) {
      const k = ATTRIBUTES[i].key;
      const val = Number(d.attrs && d.attrs[k]);
      if (!Number.isInteger(val) || val < MIN_ATTR || val > MAX_ATTR) {
        errors.push(`Atributo "${ATTRIBUTES[i].label}" deve ser inteiro entre ${MIN_ATTR} e ${MAX_ATTR}.`);
      }
      attrs[k] = val;
    }

    const remaining = getRemainingPoints(attrs);
    if (remaining < 0) {
      errors.push(`Você gastou ${Math.abs(remaining)} ponto(s) acima do limite de ${ATTR_POINTS}.`);
    }

    const normalized = {
      name,
      kingdomId: kingdom ? kingdom.id : KINGDOMS[0].id,
      traitIds: uniqueTraits.slice(0, MAX_TRAITS),
      attrs,
      kitId: kit ? kit.id : STARTER_KITS[0].id,
      equipment: kit ? clone(kit.slots) : clone(STARTER_KITS[0].slots),
      level: 1,
      xp: 0,
    };

    const derived = computeDerivedStats(normalized);
    return { ok: errors.length === 0, errors, normalized, derived, remainingPoints: remaining };
  }

  function createBotCharacter(botPlayer, seed) {
    const s = Math.abs(Number(seed) || 1);
    const kingdom = KINGDOMS[s % KINGDOMS.length];
    const kit = STARTER_KITS[(s + 1) % STARTER_KITS.length];
    const tr = TRAITS[(s + 2) % TRAITS.length];
    const attrs = { forca: 8, agilidade: 8, vigor: 8, inteligencia: 8, carisma: 8 };
    const res = validateCharacter({
      name: botPlayer.name,
      kingdomId: kingdom.id,
      traitIds: [tr.id],
      attrs,
      kitId: kit.id,
    });
    return Object.assign({}, res.normalized, { derived: res.derived, ready: true });
  }

  function createRoomState(params) {
    const p = params || {};
    const code = normalizeCode(p.code || generateRoomCode());
    const hostId = String(p.hostId || '');
    if (!hostId) throw new Error('hostId obrigatório.');
    const hostName = sanitizeName(p.hostName, 'Anfitrião');
    const seed = (Number(p.seed) >>> 0) || 20261223;
    const now = Date.now();

    return {
      code,
      status: 'LOBBY', // LOBBY | CHARACTER_CREATION | READY_TO_PLAY
      seed,
      maxPlayers: MAX_PLAYERS,
      hostPlayerId: hostId,
      createdAt: now,
      updatedAt: now,
      players: [
        {
          id: hostId,
          name: hostName,
          isBot: false,
          ready: true,
          characterReady: false,
          character: null,
          joinedAt: now,
        },
      ],
    };
  }

  function addPlayerToRoom(room, player) {
    const next = clone(room);
    const id = String(player && player.id || '');
    if (!id) return { ok: false, reason: 'ID de jogador inválido.', room: next };

    const existing = next.players.find((p) => p.id === id);
    if (existing) {
      if (!existing.isBot && player.name) {
        existing.name = sanitizeName(player.name, existing.name);
      }
      next.updatedAt = Date.now();
      return { ok: true, reconnected: true, room: next };
    }

    if (next.status !== 'LOBBY') {
      return { ok: false, reason: 'Esta partida já iniciou e está fechada para novos jogadores.', room: next };
    }
    if (next.players.length >= next.maxPlayers) {
      return { ok: false, reason: `Sala cheia (máximo de ${next.maxPlayers} jogadores).`, room: next };
    }

    const isBot = Boolean(player.isBot);
    const defaultName = isBot
      ? BOT_NAMES[next.players.filter((p) => p.isBot).length % BOT_NAMES.length]
      : `Jogador ${next.players.length + 1}`;

    next.players.push({
      id,
      name: sanitizeName(player.name, defaultName),
      isBot,
      ready: isBot,
      characterReady: false,
      character: null,
      joinedAt: Date.now(),
    });
    next.updatedAt = Date.now();
    return { ok: true, reconnected: false, room: next };
  }

  function removePlayerFromRoom(room, playerId) {
    const next = clone(room);
    const idx = next.players.findIndex((p) => p.id === playerId);
    if (idx === -1) return { ok: true, isEmpty: next.players.length === 0, room: next };

    next.players.splice(idx, 1);
    const humans = next.players.filter((p) => !p.isBot);
    if (humans.length === 0) {
      return { ok: true, isEmpty: true, room: next };
    }

    if (next.hostPlayerId === playerId) {
      next.hostPlayerId = humans[0].id;
    }
    next.updatedAt = Date.now();
    return { ok: true, isEmpty: false, room: next };
  }

  function togglePlayerReady(room, playerId, forceValue) {
    const next = clone(room);
    if (next.status !== 'LOBBY') {
      return { ok: false, reason: 'Não é possível alterar pronto fora do lobby.', room: next };
    }
    const player = next.players.find((p) => p.id === playerId);
    if (!player) return { ok: false, reason: 'Jogador não encontrado na sala.', room: next };
    player.ready = typeof forceValue === 'boolean' ? forceValue : !player.ready;
    next.updatedAt = Date.now();
    return { ok: true, room: next };
  }

  function updateRoomSeed(room, actorId, seed) {
    const next = clone(room);
    if (next.hostPlayerId !== actorId) {
      return { ok: false, reason: 'Apenas o anfitrião pode alterar a seed.', room: next };
    }
    if (next.status !== 'LOBBY') {
      return { ok: false, reason: 'A seed só pode ser alterada no lobby.', room: next };
    }
    next.seed = (Number(seed) >>> 0) || 20261223;
    next.updatedAt = Date.now();
    return { ok: true, room: next };
  }

  function canStartMatch(room, actorId) {
    if (!room) return { ok: false, reason: 'Sala inexistente.', unreadyNames: [] };
    if (room.hostPlayerId !== actorId) {
      return { ok: false, reason: 'Aguardando o anfitrião iniciar a partida.', unreadyNames: [] };
    }
    if (room.status !== 'LOBBY') {
      return { ok: false, reason: 'A partida já foi iniciada.', unreadyNames: [] };
    }
    const humans = room.players.filter((p) => !p.isBot);
    if (humans.length === 0) {
      return { ok: false, reason: 'É necessário pelo menos 1 jogador humano.', unreadyNames: [] };
    }
    const unready = humans.filter((p) => p.id !== room.hostPlayerId && !p.ready);
    if (unready.length > 0) {
      return {
        ok: false,
        reason: `Aguardando ficar pronto: ${unready.map((p) => p.name).join(', ')}.`,
        unreadyNames: unready.map((p) => p.name),
      };
    }
    return { ok: true, reason: '', unreadyNames: [] };
  }

  function startMatchToCharacterCreation(room, actorId, options) {
    const opts = options || {};
    const check = canStartMatch(room, actorId);
    const canForce =
      opts.force &&
      room &&
      room.hostPlayerId === actorId &&
      room.status === 'LOBBY';

    if (!check.ok && !canForce) {
      return { ok: false, reason: check.reason, room: clone(room) };
    }

    const next = clone(room);
    next.status = 'CHARACTER_CREATION';
    next.players.forEach((p, idx) => {
      if (p.isBot) {
        p.character = createBotCharacter(p, next.seed + idx * 131 + 17);
        p.characterReady = true;
      }
    });
    next.updatedAt = Date.now();
    return { ok: true, room: next };
  }

  function savePlayerCharacter(room, playerId, charData) {
    const next = clone(room);
    if (next.status !== 'CHARACTER_CREATION' && next.status !== 'READY_TO_PLAY') {
      return { ok: false, errors: ['A sala ainda não está na fase de criação de personagem.'], room: next };
    }
    const player = next.players.find((p) => p.id === playerId);
    if (!player) {
      return { ok: false, errors: ['Jogador não encontrado nesta sala.'], room: next };
    }
    const validation = validateCharacter(charData);
    if (!validation.ok) {
      return { ok: false, errors: validation.errors, room: next };
    }
    player.character = Object.assign({}, validation.normalized, {
      derived: validation.derived,
      ready: true,
    });
    player.characterReady = true;
    const allReady = next.players.every((p) => p.characterReady);
    next.status = allReady ? 'READY_TO_PLAY' : 'CHARACTER_CREATION';
    next.updatedAt = Date.now();
    return { ok: true, errors: [], room: next, allReady };
  }

  function reopenCharacterEdit(room, playerId) {
    const next = clone(room);
    const player = next.players.find((p) => p.id === playerId);
    if (!player) return { ok: false, reason: 'Jogador não encontrado.', room: next };
    player.characterReady = false;
    if (player.character) player.character.ready = false;
    next.status = 'CHARACTER_CREATION';
    next.updatedAt = Date.now();
    return { ok: true, room: next };
  }

  return {
    MAX_PLAYERS,
    BASE_ATTR,
    ATTR_POINTS,
    MIN_ATTR,
    MAX_ATTR,
    MAX_TRAITS,
    CODE_ALPHABET,
    CODE_LENGTH,
    ATTRIBUTES,
    EQUIPMENT_SLOTS,
    KINGDOMS,
    TRAITS,
    STARTER_KITS,
    defaultAttrs,
    sanitizeName,
    normalizeCode,
    isValidCode,
    generateRoomCode,
    getRemainingPoints,
    getKingdom,
    getKit,
    createRandomDraft,
    computeDerivedStats,
    validateCharacter,
    createBotCharacter,
    createRoomState,
    addPlayerToRoom,
    removePlayerFromRoom,
    togglePlayerReady,
    updateRoomSeed,
    canStartMatch,
    startMatchToCharacterCreation,
    savePlayerCharacter,
    reopenCharacterEdit,
  };
});
