// Adaptador de transporte para Criar Partida / Lobby / Criação de Personagem.
// - Modo LOCAL: localStorage + BroadcastChannel (sincronização instantânea entre abas).
// - Modo SUPABASE: opcional, ativado na UI com Project URL + chave pública (anon/publishable).
(function () {
  'use strict';

  const CORE = window.CDR_LOBBY_CORE;
  const ROOMS_KEY = 'cdr_rooms_v1';
  const CHANNEL_NAME = 'cdr_lobby_v1';
  const TAB_ID_KEY = 'cdr_tab_player_id';
  const TAB_NAME_KEY = 'cdr_tab_player_name';
  const ACTIVE_ROOM_KEY = 'cdr_active_room_code';
  const ACTIVE_SESSION_KEY = 'cdr_active_session';
  const SUPA_CFG_KEY = 'cdr_supabase_cfg_v1';

  function genUuid() {
    if (globalThis.crypto && globalThis.crypto.randomUUID) {
      return globalThis.crypto.randomUUID();
    }
    return 'p-' + Math.random().toString(36).slice(2) + Date.now().toString(36);
  }

  function getTabPlayerId() {
    try {
      let id = sessionStorage.getItem(TAB_ID_KEY);
      if (!id) {
        id = genUuid();
        sessionStorage.setItem(TAB_ID_KEY, id);
      }
      return id;
    } catch {
      return genUuid();
    }
  }

  function getSavedPlayerName() {
    try {
      return sessionStorage.getItem(TAB_NAME_KEY) || localStorage.getItem(TAB_NAME_KEY) || '';
    } catch {
      return '';
    }
  }

  function savePlayerName(name) {
    const clean = CORE.sanitizeName(name, 'Comandante');
    try { sessionStorage.setItem(TAB_NAME_KEY, clean); } catch {}
    try { localStorage.setItem(TAB_NAME_KEY, clean); } catch {}
    return clean;
  }

  function getActiveRoomCode() {
    try { return sessionStorage.getItem(ACTIVE_ROOM_KEY) || ''; } catch { return ''; }
  }

  function setActiveRoomCode(code) {
    try {
      if (code) sessionStorage.setItem(ACTIVE_ROOM_KEY, CORE.normalizeCode(code));
      else sessionStorage.removeItem(ACTIVE_ROOM_KEY);
    } catch {}
  }

  function saveActiveSession(session) {
    try { localStorage.setItem(ACTIVE_SESSION_KEY, JSON.stringify(session)); } catch {}
  }

  function loadActiveSession() {
    try {
      const raw = localStorage.getItem(ACTIVE_SESSION_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  function loadSupabaseConfig() {
    try {
      const raw = localStorage.getItem(SUPA_CFG_KEY);
      if (!raw) return { enabled: false, url: '', anonKey: '' };
      const parsed = JSON.parse(raw);
      return {
        enabled: Boolean(parsed && parsed.enabled && parsed.url && parsed.anonKey),
        url: String(parsed && parsed.url || '').trim().replace(/\/+$/, ''),
        anonKey: String(parsed && parsed.anonKey || '').trim(),
      };
    } catch {
      return { enabled: false, url: '', anonKey: '' };
    }
  }

  function saveSupabaseConfig(cfg) {
    localStorage.setItem(SUPA_CFG_KEY, JSON.stringify({
      enabled: Boolean(cfg.enabled && cfg.url && cfg.anonKey),
      url: String(cfg.url || '').trim().replace(/\/+$/, ''),
      anonKey: String(cfg.anonKey || '').trim(),
    }));
  }

  function clearSupabaseConfig() {
    try { localStorage.removeItem(SUPA_CFG_KEY); } catch {}
  }

  // ---- Adaptador LOCAL (Multi-aba instantâneo) ----
  function createLocalTransport() {
    const listeners = new Map();
    let channel = null;
    try {
      if (typeof BroadcastChannel !== 'undefined') {
        channel = new BroadcastChannel(CHANNEL_NAME);
        channel.onmessage = (ev) => {
          const msg = ev.data;
          if (msg && msg.type === 'ROOM_UPDATED' && msg.code) {
            emitLocal(msg.code, readAll()[msg.code] || null);
          }
        };
      }
    } catch {}

    window.addEventListener('storage', (ev) => {
      if (ev.key !== ROOMS_KEY) return;
      const all = readAll();
      listeners.forEach((_, code) => emitLocal(code, all[code] || null));
    });

    function readAll() {
      try {
        const raw = localStorage.getItem(ROOMS_KEY);
        return raw ? JSON.parse(raw) : {};
      } catch {
        throw new Error('localStorage indisponível. Verifique as permissões do navegador.');
      }
    }

    function writeAll(map) {
      try {
        localStorage.setItem(ROOMS_KEY, JSON.stringify(map));
      } catch {
        throw new Error('Não foi possível salvar a sala no navegador.');
      }
    }

    function emitLocal(code, room) {
      const set = listeners.get(code);
      if (!set) return;
      set.forEach((fn) => fn(room));
    }

    function broadcast(code) {
      emitLocal(code, readAll()[code] || null);
      if (channel) {
        try { channel.postMessage({ type: 'ROOM_UPDATED', code }); } catch {}
      }
    }

    return {
      mode: 'LOCAL',
      label: 'Local Multi-Aba',
      async getPlayerId() {
        return getTabPlayerId();
      },
      async createRoom({ hostName, seed }) {
        const all = readAll();
        let code = '';
        for (let i = 0; i < 12; i++) {
          const candidate = CORE.generateRoomCode();
          if (!all[candidate]) { code = candidate; break; }
        }
        if (!code) throw new Error('Não foi possível gerar um código único.');
        const room = CORE.createRoomState({ code, hostId: getTabPlayerId(), hostName, seed });
        all[code] = room;
        writeAll(all);
        setActiveRoomCode(code);
        broadcast(code);
        return room;
      },
      async joinRoom({ code, playerName }) {
        const norm = CORE.normalizeCode(code);
        if (!CORE.isValidCode(norm)) throw new Error('Código inválido. Use 6 letras/números (ex.: K7X9P2).');
        const all = readAll();
        const existing = all[norm];
        if (!existing) {
          throw new Error('Sala não encontrada neste navegador. No modo Local, abra o link em outra aba do mesmo navegador.');
        }
        const res = CORE.addPlayerToRoom(existing, { id: getTabPlayerId(), name: playerName, isBot: false });
        if (!res.ok) throw new Error(res.reason);
        all[norm] = res.room;
        writeAll(all);
        setActiveRoomCode(norm);
        broadcast(norm);
        return res.room;
      },
      async getRoom(code) {
        return readAll()[CORE.normalizeCode(code)] || null;
      },
      async mutateRoom(code, action) {
        const norm = CORE.normalizeCode(code);
        const all = readAll();
        const current = all[norm];
        if (!current) throw new Error('Sala não encontrada.');
        const playerId = getTabPlayerId();

        if (action.type === 'TOGGLE_READY') {
          const res = CORE.togglePlayerReady(current, playerId, action.value);
          if (!res.ok) throw new Error(res.reason);
          all[norm] = res.room;
        } else if (action.type === 'UPDATE_SEED') {
          const res = CORE.updateRoomSeed(current, playerId, action.seed);
          if (!res.ok) throw new Error(res.reason);
          all[norm] = res.room;
        } else if (action.type === 'ADD_BOT') {
          if (current.hostPlayerId !== playerId) throw new Error('Apenas o anfitrião pode adicionar IA.');
          const res = CORE.addPlayerToRoom(current, { id: 'bot-' + genUuid().slice(0, 8), isBot: true });
          if (!res.ok) throw new Error(res.reason);
          all[norm] = res.room;
        } else if (action.type === 'REMOVE_PLAYER') {
          if (action.playerId !== playerId && current.hostPlayerId !== playerId) {
            throw new Error('Sem permissão para remover este jogador.');
          }
          const res = CORE.removePlayerFromRoom(current, action.playerId);
          if (res.isEmpty) {
            delete all[norm];
            writeAll(all);
            broadcast(norm);
            return null;
          }
          all[norm] = res.room;
        } else if (action.type === 'START_MATCH') {
          const res = CORE.startMatchToCharacterCreation(current, playerId, { force: action.force });
          if (!res.ok) throw new Error(res.reason);
          all[norm] = res.room;
        } else if (action.type === 'SAVE_CHARACTER') {
          const res = CORE.savePlayerCharacter(current, playerId, action.character);
          if (!res.ok) throw new Error(res.errors.join(' '));
          all[norm] = res.room;
        } else if (action.type === 'EDIT_CHARACTER') {
          const res = CORE.reopenCharacterEdit(current, playerId);
          if (!res.ok) throw new Error(res.reason);
          all[norm] = res.room;
        } else {
          throw new Error(`Ação desconhecida: ${action.type}`);
        }

        writeAll(all);
        broadcast(norm);
        return all[norm];
      },
      async leaveRoom(code) {
        const norm = CORE.normalizeCode(code);
        const all = readAll();
        const current = all[norm];
        if (current) {
          const res = CORE.removePlayerFromRoom(current, getTabPlayerId());
          if (res.isEmpty) delete all[norm];
          else all[norm] = res.room;
          writeAll(all);
          broadcast(norm);
        }
        setActiveRoomCode('');
      },
      subscribe(code, onChange) {
        const norm = CORE.normalizeCode(code);
        if (!listeners.has(norm)) listeners.set(norm, new Set());
        listeners.get(norm).add(onChange);
        return () => {
          const set = listeners.get(norm);
          if (set) {
            set.delete(onChange);
            if (set.size === 0) listeners.delete(norm);
          }
        };
      },
    };
  }

  // ---- Adaptador SUPABASE (Online real, compatível com RLS do schema SQL) ----
  function createSupabaseTransport(cfg) {
    let clientPromise = null;
    let cachedUser = null;
    let roomMeta = { id: null, code: null };

    async function getClient() {
      if (!clientPromise) {
        clientPromise = import('https://esm.sh/@supabase/supabase-js@2').then((mod) =>
          mod.createClient(cfg.url, cfg.anonKey)
        );
      }
      return clientPromise;
    }

    async function ensureUser() {
      const sb = await getClient();
      if (cachedUser) return cachedUser;
      const { data } = await sb.auth.getSession();
      if (data && data.session && data.session.user) {
        cachedUser = data.session.user;
        return cachedUser;
      }
      const { data: anon, error } = await sb.auth.signInAnonymously();
      if (error) throw new Error('Falha no login anônimo do Supabase: ' + error.message);
      cachedUser = anon.user;
      return cachedUser;
    }

    function mapToRoomState(roomRow, playerRows) {
      const stateJson = roomRow.state_json || {};
      const bots = Array.isArray(stateJson.bots) ? stateJson.bots : [];
      const humans = (playerRows || []).map((pr) => {
        const charObj = pr.character_json && typeof pr.character_json === 'object' ? pr.character_json : null;
        return {
          id: pr.player_id,
          name: pr.name,
          isBot: false,
          ready: Boolean(pr.is_ready),
          characterReady: Boolean(charObj && charObj.ready),
          character: charObj,
          joinedAt: new Date(pr.joined_at).getTime(),
        };
      });
      const players = humans.concat(bots);
      let status = stateJson.phase || (roomRow.status === 'LOBBY' ? 'LOBBY' : 'CHARACTER_CREATION');
      if (status !== 'LOBBY' && players.length > 0 && players.every((p) => p.characterReady)) {
        status = 'READY_TO_PLAY';
      }
      return {
        id: roomRow.id,
        code: roomRow.code,
        status,
        seed: Number(roomRow.seed) || 20261223,
        maxPlayers: CORE.MAX_PLAYERS,
        hostPlayerId: roomRow.host_player_id,
        stateJson,
        players,
      };
    }

    async function fetchRoomById(roomId) {
      const sb = await getClient();
      const [rRes, pRes] = await Promise.all([
        sb.from('rooms').select('*').eq('id', roomId).single(),
        sb.from('room_players').select('*').eq('room_id', roomId).order('joined_at'),
      ]);
      if (rRes.error) throw new Error(rRes.error.message);
      if (pRes.error) throw new Error(pRes.error.message);
      const room = mapToRoomState(rRes.data, pRes.data);
      roomMeta = { id: room.id, code: room.code };
      return room;
    }

    async function fetchRoomByCode(code) {
      const sb = await getClient();
      await ensureUser();
      const norm = CORE.normalizeCode(code);
      if (roomMeta.code === norm && roomMeta.id) {
        return fetchRoomById(roomMeta.id);
      }
      const { data, error } = await sb.from('rooms').select('id').eq('code', norm).single();
      if (error || !data) return null;
      return fetchRoomById(data.id);
    }

    return {
      mode: 'SUPABASE',
      label: 'Online (Supabase)',
      async getPlayerId() {
        return (await ensureUser()).id;
      },
      async createRoom({ hostName, seed }) {
        const sb = await getClient();
        await ensureUser();
        const safeName = CORE.sanitizeName(hostName, 'Anfitrião');
        const safeSeed = (Number(seed) >>> 0) || 20261223;
        for (let attempt = 0; attempt < 5; attempt++) {
          const code = CORE.generateRoomCode();
          const { data, error } = await sb.rpc('create_room', {
            p_code: code,
            p_player_name: safeName,
            p_kingdom: 'norte',
            p_seed: safeSeed,
            p_initial_state: { phase: 'LOBBY', bots: [] },
          });
          if (!error && data) {
            setActiveRoomCode(data.code);
            return fetchRoomById(data.id);
          }
          if (error && error.code !== '23505') throw new Error(error.message);
        }
        throw new Error('Não foi possível gerar um código único no Supabase.');
      },
      async joinRoom({ code, playerName }) {
        const sb = await getClient();
        await ensureUser();
        const norm = CORE.normalizeCode(code);
        if (!CORE.isValidCode(norm)) throw new Error('Código inválido. Use 6 caracteres.');
        const { data, error } = await sb.rpc('join_room_by_code', {
          p_code: norm,
          p_player_name: CORE.sanitizeName(playerName, 'Comandante'),
          p_kingdom: 'norte',
        });
        if (error) throw new Error(error.message);
        setActiveRoomCode(data.code);
        return fetchRoomById(data.id);
      },
      async getRoom(code) {
        return fetchRoomByCode(code);
      },
      async mutateRoom(code, action) {
        const sb = await getClient();
        const user = await ensureUser();
        const current = await fetchRoomByCode(code);
        if (!current) throw new Error('Sala não encontrada.');

        if (action.type === 'TOGGLE_READY') {
          const me = current.players.find((p) => p.id === user.id);
          const nextReady = typeof action.value === 'boolean' ? action.value : !(me && me.ready);
          const { error } = await sb
            .from('room_players')
            .update({ is_ready: nextReady })
            .eq('room_id', current.id)
            .eq('player_id', user.id);
          if (error) throw new Error(error.message);
        } else if (action.type === 'UPDATE_SEED') {
          if (current.hostPlayerId !== user.id) throw new Error('Apenas o anfitrião altera a seed.');
          const { error } = await sb
            .from('rooms')
            .update({ seed: (Number(action.seed) >>> 0) || 20261223, updated_at: new Date().toISOString() })
            .eq('id', current.id);
          if (error) throw new Error(error.message);
        } else if (action.type === 'ADD_BOT') {
          if (current.hostPlayerId !== user.id) throw new Error('Apenas o anfitrião adiciona IA.');
          if (current.players.length >= CORE.MAX_PLAYERS) throw new Error('Sala cheia.');
          const bots = Array.isArray(current.stateJson.bots) ? current.stateJson.bots.slice() : [];
          bots.push({
            id: 'bot-' + genUuid().slice(0, 8),
            name: `Lorde IA ${bots.length + 1}`,
            isBot: true,
            ready: true,
            characterReady: false,
            character: null,
            joinedAt: Date.now(),
          });
          const { error } = await sb
            .from('rooms')
            .update({ state_json: Object.assign({}, current.stateJson, { bots }) })
            .eq('id', current.id);
          if (error) throw new Error(error.message);
        } else if (action.type === 'REMOVE_PLAYER') {
          if (String(action.playerId).startsWith('bot-')) {
            if (current.hostPlayerId !== user.id) throw new Error('Apenas o anfitrião remove IA.');
            const bots = (current.stateJson.bots || []).filter((b) => b.id !== action.playerId);
            const { error } = await sb
              .from('rooms')
              .update({ state_json: Object.assign({}, current.stateJson, { bots }) })
              .eq('id', current.id);
            if (error) throw new Error(error.message);
          } else {
            const { error } = await sb
              .from('room_players')
              .delete()
              .eq('room_id', current.id)
              .eq('player_id', user.id);
            if (error) throw new Error(error.message);
            return null;
          }
        } else if (action.type === 'START_MATCH') {
          const check = CORE.canStartMatch(current, user.id);
          if (!check.ok && !(action.force && current.hostPlayerId === user.id)) {
            throw new Error(check.reason);
          }
          const bots = (current.stateJson.bots || []).map((b, i) =>
            Object.assign({}, b, {
              character: CORE.createBotCharacter(b, current.seed + i * 131 + 17),
              characterReady: true,
            })
          );
          const nextState = Object.assign({}, current.stateJson, { phase: 'CHARACTER_CREATION', bots });
          const { error } = await sb
            .from('rooms')
            .update({ status: 'PLAYING', state_json: nextState, updated_at: new Date().toISOString() })
            .eq('id', current.id);
          if (error) throw new Error(error.message);
        } else if (action.type === 'SAVE_CHARACTER') {
          const val = CORE.validateCharacter(action.character);
          if (!val.ok) throw new Error(val.errors.join(' '));
          const charPayload = Object.assign({}, val.normalized, { derived: val.derived, ready: true });
          const { error } = await sb
            .from('room_players')
            .update({
              name: val.normalized.name,
              kingdom: val.normalized.kingdomId,
              character_json: charPayload,
            })
            .eq('room_id', current.id)
            .eq('player_id', user.id);
          if (error) {
            throw new Error('Erro ao salvar personagem (execute ALTER TABLE character_json no Supabase): ' + error.message);
          }
        } else if (action.type === 'EDIT_CHARACTER') {
          const me = current.players.find((p) => p.id === user.id);
          const preserved = me && me.character ? Object.assign({}, me.character, { ready: false }) : null;
          const { error } = await sb
            .from('room_players')
            .update({ character_json: preserved })
            .eq('room_id', current.id)
            .eq('player_id', user.id);
          if (error) throw new Error(error.message);
        }

        return fetchRoomById(current.id);
      },
      async leaveRoom(code) {
        const sb = await getClient();
        const user = await ensureUser();
        const current = await fetchRoomByCode(code);
        if (current) {
          await sb.from('room_players').delete().eq('room_id', current.id).eq('player_id', user.id);
        }
        setActiveRoomCode('');
        roomMeta = { id: null, code: null };
      },
      subscribe(code, onChange) {
        let active = true;
        let sbRef = null;
        let chan = null;
        (async () => {
          const sb = await getClient();
          sbRef = sb;
          const room = await fetchRoomByCode(code);
          if (!active || !room) return;
          const sync = async () => {
            try {
              const latest = await fetchRoomById(room.id);
              if (active) onChange(latest);
            } catch {}
          };
          chan = sb
            .channel(`cdr_room_${room.id}`)
            .on('postgres_changes', { event: '*', schema: 'public', table: 'rooms', filter: `id=eq.${room.id}` }, sync)
            .on('postgres_changes', { event: '*', schema: 'public', table: 'room_players', filter: `room_id=eq.${room.id}` }, sync)
            .subscribe((status) => { if (status === 'SUBSCRIBED') sync(); });
        })();
        return () => {
          active = false;
          if (sbRef && chan) sbRef.removeChannel(chan);
        };
      },
    };
  }

  function createTransport() {
    const cfg = loadSupabaseConfig();
    if (cfg.enabled) return createSupabaseTransport(cfg);
    return createLocalTransport();
  }

  window.CDR_LOBBY_TRANSPORT = {
    getTabPlayerId,
    getSavedPlayerName,
    savePlayerName,
    getActiveRoomCode,
    setActiveRoomCode,
    saveActiveSession,
    loadActiveSession,
    loadSupabaseConfig,
    saveSupabaseConfig,
    clearSupabaseConfig,
    createTransport,
  };
})();
