// Ponte entre partida.html (Lobby/Personagem) -> mapa.html (Mapa Mundial) -> index.html (Batalha Tática).
(function () {
  'use strict';

  const SESSION_KEY = 'cdr_active_session';
  const PENDING_BATTLE_KEY = 'cdr_pending_battle';

  const KINGDOM_COLORS = {
    norte: '#3b82f6',
    solar: '#d4a44d',
    costeira: '#10b981',
    ilhas: '#a855f7',
    ocidental: '#ef4444',
    boreal: '#06b6d4',
  };

  function safeParse(raw) {
    try { return raw ? JSON.parse(raw) : null; } catch { return null; }
  }

  function loadSession() {
    return safeParse(localStorage.getItem(SESSION_KEY));
  }

  function getActiveHero() {
    const session = loadSession();
    const c = session && session.myCharacter;
    if (!c) {
      return {
        fromLobby: false,
        roomCode: null,
        seed: 20261223,
        name: 'Comandante',
        kingdomId: 'norte',
        colorHex: KINGDOM_COLORS.norte,
        level: 1,
        attrs: { forca: 8, agilidade: 8, vigor: 8, inteligencia: 8, carisma: 8 },
        derived: { maxHp: 164, defense: 18, damage: 32, speed: 5.0, morale: 86, troopLimit: 52 },
        equipment: { arma: 'Espada Curta', secundaria: 'Escudo Redondo', peitoral: 'Gibão Acolchoado' },
      };
    }

    const derived = c.derived || { maxHp: 160, defense: 15, damage: 30, speed: 4.8, morale: 80, troopLimit: 45 };
    return {
      fromLobby: true,
      roomCode: session.roomCode || null,
      seed: Number(session.seed) || 20261223,
      name: c.name || 'Comandante',
      kingdomId: c.kingdomId || 'norte',
      colorHex: KINGDOM_COLORS[c.kingdomId] || '#d4a44d',
      level: c.level || 1,
      attrs: c.attrs || {},
      derived,
      equipment: c.equipment || {},
    };
  }

  function startBattleFromMap(enemyInfo) {
  const hero = getActiveHero();
  const baseSeed = (Number(hero.seed) >>> 0) || 20261223;
  const encounterId = (enemyInfo && enemyInfo.id) || 'band-1';
  const battleSeed = ((baseSeed ^ (encounterId.split('').reduce((a, c) => ((a << 5) - a + c.charCodeAt(0)) | 0, 0) >>> 0)) >>> 0) || 1;

  const payload = {
    roomCode: hero.roomCode || null,
    encounterId,
    hero,
    enemy: enemyInfo || { id: encounterId, name: 'Bando de Saqueadores', troops: 14, tier: 1 },
    seed: battleSeed,
    worldSeed: baseSeed,
    startedAt: new Date().toISOString(),
  };

  try {
    localStorage.setItem(PENDING_BATTLE_KEY, JSON.stringify(payload));
  } catch {}

  const qs = new URLSearchParams({ seed: String(battleSeed) });
  if (hero.roomCode) qs.set('sala', hero.roomCode);
  window.location.href = `./index.html?${qs.toString()}`;
}
  
  function consumePendingBattle() {
    const data = safeParse(localStorage.getItem(PENDING_BATTLE_KEY));
    return data || null;
  }

  function clearPendingBattle() {
    try { localStorage.removeItem(PENDING_BATTLE_KEY); } catch {}
  }

  window.CDR_BRIDGE = {
    loadSession,
    getActiveHero,
    startBattleFromMap,
    consumePendingBattle,
    clearPendingBattle,
  };
})();
