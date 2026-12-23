// Camada isolada de persistência local (save/load) e ponto futuro para Supabase (1-4 jogadores).
// Nenhuma regra de jogo fica aqui — apenas transporte e armazenamento.
(function (global) {
  'use strict';

  function saveLocal(key, state) {
    try {
      localStorage.setItem(key, JSON.stringify(state));
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err.message || 'Falha ao salvar.' };
    }
  }

  function loadLocal(key) {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return null;
      return JSON.parse(raw);
    } catch (_err) {
      return null;
    }
  }

  // Contrato mínimo reservado para quando plugar o Supabase Realtime depois.
  const localTransport = {
    mode: 'local',
    async submitTurn(_roomId, _turn, commands) {
      return { accepted: true, commands };
    },
  };

  global.CDR_NET = {
    saveLocal,
    loadLocal,
    localTransport,
  };
})(window);
