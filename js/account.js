(function () {
  'use strict';

  const LOCAL_PROFILE_KEY = 'cdr_local_profile_v1';
  const CATALOG = [
    { id: 'primeiro_alistamento', name: 'Primeiro Alistamento', desc: 'Criou sua conta no Crônicas do Reino.', xp: 50, icon: '🛡️' },
    { id: 'primeiro_heroi', name: 'Nascido em Armas', desc: 'Confirmou seu primeiro personagem.', xp: 100, icon: '⚔️' },
    { id: 'anfitriao', name: 'Senhor da Taverna', desc: 'Criou uma partida e gerou o código.', xp: 75, icon: '🏰' },
    { id: 'esquadrao_cheio', name: 'Mesa Cheia', desc: 'Iniciou uma partida com 4 jogadores.', xp: 150, icon: '👑' },
    { id: 'primeira_vitoria', name: 'Primeira Vitória', desc: 'Venceu sua primeira batalha.', xp: 200, icon: '🔥' },
  ];

  function xpForNextLevel(level) {
    return level * 200;
  }

  function loadLocalProfile() {
    try {
      const raw = localStorage.getItem(LOCAL_PROFILE_KEY);
      if (raw) return JSON.parse(raw);
    } catch {}
    return {
      id: 'local-user',
      username: 'Comandante',
      email: '',
      level: 1,
      xp: 0,
      matches_played: 0,
      wins: 0,
      achievements: [],
      loggedIn: false,
    };
  }

  function saveLocalProfile(p) {
    try { localStorage.setItem(LOCAL_PROFILE_KEY, JSON.stringify(p)); } catch {}
  }

  async function getSupabaseClient() {
    const cfg = window.CDR_LOBBY_TRANSPORT?.loadSupabaseConfig?.();
    if (!cfg || !cfg.enabled) return null;
    const mod = await import('https://esm.sh/@supabase/supabase-js@2');
    return mod.createClient(cfg.url, cfg.anonKey);
  }

  async function getAccountState() {
    const sb = await getSupabaseClient();
    if (!sb) {
      const p = loadLocalProfile();
      return { mode: 'LOCAL', user: p.loggedIn ? p : null, profile: p, catalog: CATALOG };
    }

    const { data: sess } = await sb.auth.getSession();
    const user = sess?.session?.user || null;
    if (!user) {
      return { mode: 'SUPABASE', user: null, profile: null, catalog: CATALOG };
    }

    const [{ data: profile }, { data: unlocked }, { data: achList }] = await Promise.all([
      sb.from('profiles').select('*').eq('id', user.id).single(),
      sb.from('player_achievements').select('achievement_id').eq('player_id', user.id),
      sb.from('achievements').select('*'),
    ]);

    return {
      mode: 'SUPABASE',
      user,
      isAnonymous: Boolean(user.is_anonymous),
      profile: profile
        ? Object.assign({}, profile, {
            email: user.email || '',
            achievements: (unlocked || []).map((a) => a.achievement_id),
          })
        : null,
      catalog: (achList && achList.length ? achList : CATALOG).map((a) => ({
        id: a.id,
        name: a.name,
        desc: a.description || a.desc,
        xp: a.xp_reward || a.xp,
        icon: a.icon,
      })),
    };
  }

  async function signUp({ email, password, username }) {
    const cleanName = String(username || '').trim().slice(0, 24) || 'Comandante';
    const sb = await getSupabaseClient();
    if (!sb) {
      const p = loadLocalProfile();
      p.username = cleanName;
      p.email = email;
      p.loggedIn = true;
      saveLocalProfile(p);
      await unlockAchievement('primeiro_alistamento');
      return loadLocalProfile();
    }

    const { data: sess } = await sb.auth.getSession();
    // Se já estiver em sessão anônima, vincula o email/senha na mesma conta (não perde progresso!)
    if (sess?.session?.user?.is_anonymous) {
      const { error } = await sb.auth.updateUser({
        email,
        password,
        data: { username: cleanName },
      });
      if (error) throw new Error(error.message);
      await sb.from('profiles').update({ username: cleanName }).eq('id', sess.session.user.id);
    } else {
      const { error } = await sb.auth.signUp({
        email,
        password,
        options: { data: { username: cleanName } },
      });
      if (error) throw new Error(error.message);
    }
    try { await sb.rpc('unlock_achievement', { p_achievement_id: 'primeiro_alistamento' }); } catch {}
    return getAccountState();
  }

  async function signIn({ email, password }) {
    const sb = await getSupabaseClient();
    if (!sb) {
      const p = loadLocalProfile();
      p.email = email;
      p.loggedIn = true;
      saveLocalProfile(p);
      return getAccountState();
    }
    const { error } = await sb.auth.signInWithPassword({ email, password });
    if (error) throw new Error(error.message);
    return getAccountState();
  }

  async function signOut() {
    const sb = await getSupabaseClient();
    if (!sb) {
      const p = loadLocalProfile();
      p.loggedIn = false;
      saveLocalProfile(p);
      return;
    }
    await sb.auth.signOut();
  }

  async function unlockAchievement(id) {
    const sb = await getSupabaseClient();
    if (!sb) {
      const p = loadLocalProfile();
      if (!p.achievements.includes(id)) {
        const ach = CATALOG.find((c) => c.id === id);
        if (!ach) return p;
        p.achievements.push(id);
        p.xp += ach.xp;
        while (p.xp >= xpForNextLevel(p.level)) {
          p.xp -= xpForNextLevel(p.level);
          p.level += 1;
        }
        saveLocalProfile(p);
      }
      return p;
    }
    const { data, error } = await sb.rpc('unlock_achievement', { p_achievement_id: id });
    if (error) throw new Error(error.message);
    return data;
  }

  window.CDR_ACCOUNT = {
    xpForNextLevel,
    getAccountState,
    signUp,
    signIn,
    signOut,
    unlockAchievement,
  };
})();
