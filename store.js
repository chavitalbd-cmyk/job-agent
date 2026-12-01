/* Job Agent · storage layer
 * Gives the page the same small API it used inside Claude:
 *   db.collection(name).onSnapshot(cb, err) / .add(data)
 *   db.doc("collection/id").onSnapshot(cb, err) / .get() / .set(data) / .update(patch)
 * Backends:
 *   - Supabase (when config.js has supabaseUrl + supabaseAnonKey): data lives in your own Supabase project,
 *     each user sees only their own rows (Row Level Security).
 *   - local (no config): data lives in this browser only (localStorage). Good for trying the site.
 * Also exposes window.Store for the Claude agent (read/write from a logged-in browser tab) and for import/export.
 *
 * Profiles (boards): one login, several separate boards.
 *   - "avital" (default): collections keep their original names (jobs, settings, ...). Nothing moved.
 *   - "noga": every collection gets the prefix "noga/" (noga/jobs, noga/settings, ...).
 *   The prefix is added in ONE place: col() below. Everything (page + Store helpers) goes through it.
 *   Active profile: ?profile=<id> in the URL (this tab only, not remembered) > remembered choice > "avital".
 *   Store.raw.* skips the prefix (full collection names), for maintenance only.
 */
(function () {
  const CFG = window.JOB_AGENT_CONFIG || {};
  const listeners = new Set();           // {type:'col'|'doc', col, id, cb}
  let backend = null;

  /* ---------- profiles ---------- */
  const PROFILES = {
    avital: { id: "avital", label: "אביטל", icon: "🧭", prefix: "" },
    noga:   { id: "noga",   label: "נגה",   icon: "👤", prefix: "noga/" },
  };
  const PKEY = "jobAgentProfile";
  function pickProfile() {
    let p = null;
    try { p = new URLSearchParams(location.search).get("profile"); } catch (_) {}
    if (p && PROFILES[p]) return { id: p, fromUrl: true };
    try { p = localStorage.getItem(PKEY); } catch (_) { p = null; }
    return { id: PROFILES[p] ? p : "avital", fromUrl: false };
  }
  const ACTIVE = pickProfile();
  // password-recovery link (from the "forgot password" email) lands here with #...type=recovery
  let RECOVERY = false;
  try { RECOVERY = /type=recovery/.test(location.hash || ""); } catch (_) {}
  const prof = PROFILES[ACTIVE.id];
  const col = (c) => prof.prefix + c;   // the one place where the prefix is added

  const snapCol = (rows) => ({ metadata: { fromCache: false }, docs: rows.map(r => ({ id: r.id, exists: true, data: () => clone(r.data) })) });
  const snapDoc = (row) => ({ id: row ? row.id : undefined, exists: !!row, data: () => (row ? clone(row.data) : undefined) });
  const clone = (x) => (x == null ? x : JSON.parse(JSON.stringify(x)));
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const split = (path) => { const i = path.indexOf("/"); return [path.slice(0, i), path.slice(i + 1)]; };

  /* ---------- local backend ---------- */
  function localBackend() {
    const KEY = "jobAgentLocalDB";
    let mem = {};
    try { mem = JSON.parse(localStorage.getItem(KEY) || "{}"); } catch (_) { mem = {}; }
    const save = () => { try { localStorage.setItem(KEY, JSON.stringify(mem)); } catch (_) {} };
    const colm = (c) => (mem[c] = mem[c] || {});
    return {
      mode: "local",
      async list(c) { return Object.entries(colm(c)).map(([id, data]) => ({ id, data })); },
      async get(c, id) { const d = colm(c)[id]; return d ? { id, data: d } : null; },
      async set(c, id, data) { colm(c)[id] = clone(data); save(); changed(c, id); },
      async merge(c, id, patch) { colm(c)[id] = Object.assign({}, colm(c)[id] || {}, clone(patch)); save(); changed(c, id); },
      async remove(c, id) { delete colm(c)[id]; save(); changed(c, id); },
      async bulk(rows) { rows.forEach(r => { colm(r.collection)[r.id] = clone(r.data); }); save(); rows.forEach(r => changed(r.collection, r.id)); },
      async clearAll() { mem = {}; save(); },
    };
  }

  /* ---------- Supabase backend ---------- */
  function supaBackend(sb) {
    const T = "docs";
    const chk = ({ data, error }) => { if (error) throw error; return data; };
    const b = {
      mode: "supabase",
      async list(c) {
        const out = []; let from = 0;
        for (;;) {
          const rows = chk(await sb.from(T).select("id,data").eq("collection", c).range(from, from + 999));
          out.push(...rows); if (rows.length < 1000) break; from += 1000;
        }
        return out;
      },
      async get(c, id) { const rows = chk(await sb.from(T).select("id,data").eq("collection", c).eq("id", id).limit(1)); return rows[0] || null; },
      async set(c, id, data) { chk(await sb.from(T).upsert({ collection: c, id, data }, { onConflict: "owner,collection,id" })); changed(c, id); },
      async merge(c, id, patch) { chk(await sb.rpc("doc_merge", { p_collection: c, p_id: id, p_patch: patch })); changed(c, id); },
      async remove(c, id) { chk(await sb.from(T).delete().eq("collection", c).eq("id", id)); changed(c, id); },
      async bulk(rows) {
        for (let i = 0; i < rows.length; i += 200) {
          chk(await sb.from(T).upsert(rows.slice(i, i + 200).map(r => ({ collection: r.collection, id: r.id, data: r.data })), { onConflict: "owner,collection,id" }));
        }
        [...new Set(rows.map(r => r.collection))].forEach(c => changed(c, null));
      },
      async clearAll() { chk(await sb.from(T).delete().neq("collection", "")); },
    };
    // live updates (other tabs, the agent, the nightly collector)
    try {
      sb.channel("docs-live").on("postgres_changes", { event: "*", schema: "public", table: T }, (p) => {
        const r = p.new && p.new.collection ? p.new : p.old || {};
        if (r.collection) changed(r.collection, r.id || null); else refreshAll();
      }).subscribe();
    } catch (_) {}
    return b;
  }

  /* ---------- change fan-out (keys are full collection names) ---------- */
  const timers = {};
  function changed(c, id) {
    clearTimeout(timers[c]);
    timers[c] = setTimeout(() => fire(c), 120);
  }
  async function fire(c) {
    const ls = [...listeners].filter(l => l.col === c);
    if (!ls.length) return;
    let rows; try { rows = await backend.list(c); } catch (e) { ls.forEach(l => l.err && l.err(e)); return; }
    ls.forEach(l => {
      try {
        if (l.type === "col") l.cb(snapCol(rows));
        else l.cb(snapDoc(rows.find(r => r.id === l.id) || null));
      } catch (e) { console.error(e); }
    });
  }
  function refreshAll() { [...new Set([...listeners].map(l => l.col))].forEach(fire); }

  /* ---------- Firestore-like API for the page (profile-aware) ---------- */
  const db = {
    collection(name) {
      const c = col(name);
      return {
        onSnapshot(cb, err) { const l = { type: "col", col: c, cb, err }; listeners.add(l); fire(c); return () => listeners.delete(l); },
        async add(data) { const id = uid(); await backend.set(c, id, data); return { id }; },
        doc(id) { return db.doc(name + "/" + id); },
      };
    },
    doc(path) {
      const [name, id] = split(path);
      const c = col(name);
      return {
        id,
        onSnapshot(cb, err) { const l = { type: "doc", col: c, id, cb, err }; listeners.add(l); fire(c); return () => listeners.delete(l); },
        async get() { return snapDoc(await backend.get(c, id)); },
        async set(data) { await backend.set(c, id, data); },
        async update(patch) { await backend.merge(c, id, patch); },
        async delete() { await backend.remove(c, id); },
      };
    },
  };

  /* ---------- auth + init ---------- */
  let sb = null;
  async function init() {
    if (CFG.supabaseUrl && CFG.supabaseAnonKey && window.supabase) {
      sb = window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseAnonKey, { auth: { persistSession: true, autoRefreshToken: true } });
      const { data } = await sb.auth.getSession();
      if (!data.session) return null; // page shows the login screen
      backend = supaBackend(sb);
    } else {
      backend = localBackend();
    }
    return db;
  }
  async function signIn(email, password) {
    const { error } = await sb.auth.signInWithPassword({ email, password });
    if (error) throw error;
  }
  // "forgot password": email a reset link that brings the user back to this page
  async function resetPassword(email) {
    if (!sb) sb = window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseAnonKey, { auth: { persistSession: true, autoRefreshToken: true } });
    const redirectTo = location.origin + location.pathname;
    const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo });
    if (error) throw error;
  }
  // set a new password for the signed-in user (after opening the reset link)
  async function updatePassword(password) {
    const { error } = await sb.auth.updateUser({ password });
    if (error) throw error;
    RECOVERY = false;
    try { history.replaceState(null, "", location.pathname + location.search); } catch (_) {}
  }
  async function signOut() { if (sb) await sb.auth.signOut(); location.reload(); }
  async function user() { if (!sb) return null; const { data } = await sb.auth.getUser(); return data.user || null; }

  /* ---------- import / export (backup of the ACTIVE profile, all collections) ---------- */
  const COLS = ["jobs", "settings", "courses", "roles", "inbox", "sourceInbox", "mailWatch", "learnFinds", "benefits", "interviewPrep"];
  async function exportAll() {
    const out = { format: "job-agent-export", version: 1, profile: prof.id, exportedAt: new Date().toISOString(), collections: {} };
    for (const c of COLS) { out.collections[c] = {}; (await backend.list(col(c))).forEach(r => { out.collections[c][r.id] = r.data; }); }
    return out;
  }
  async function importAll(obj) {
    const cols = (obj && obj.collections) || obj || {};
    const rows = [];
    Object.entries(cols).forEach(([c, docs]) => { Object.entries(docs || {}).forEach(([id, data]) => rows.push({ collection: col(c), id, data })); });
    await backend.bulk(rows);
    return rows.length;
  }

  function setProfile(id) {
    if (!PROFILES[id]) return;
    try { localStorage.setItem(PKEY, id); } catch (_) {}
    // drop ?profile= from the address so the remembered choice applies, then reload
    let url = location.pathname + location.hash;
    try { const q = new URLSearchParams(location.search); q.delete("profile"); const s = q.toString(); url = location.pathname + (s ? "?" + s : "") + location.hash; } catch (_) {}
    location.href = url;
  }

  window.Store = {
    init, signIn, signOut, user, exportAll, importAll, setProfile, resetPassword, updatePassword,
    get recovery() { return RECOVERY; },
    get mode() { return backend ? backend.mode : (CFG.supabaseUrl ? "supabase" : "local"); },
    get configured() { return !!(CFG.supabaseUrl && CFG.supabaseAnonKey); },
    get profile() { return prof.id; },
    get profileInfo() { return Object.assign({ fromUrl: ACTIVE.fromUrl }, prof); },
    profiles: Object.values(PROFILES).map(p => Object.assign({}, p)),
    // simple helpers for the Claude agent working from a logged-in tab (profile-aware)
    list: (c) => backend.list(col(c)),
    get: (c, id) => backend.get(col(c), id),
    set: (c, id, data) => backend.set(col(c), id, data),
    merge: (c, id, patch) => backend.merge(col(c), id, patch),
    remove: (c, id) => backend.remove(col(c), id),
    bulk: (rows) => backend.bulk(rows.map(r => Object.assign({}, r, { collection: col(r.collection) }))),
    // full collection names, no prefix (maintenance only)
    raw: {
      list: (c) => backend.list(c),
      get: (c, id) => backend.get(c, id),
      set: (c, id, data) => backend.set(c, id, data),
      merge: (c, id, patch) => backend.merge(c, id, patch),
      remove: (c, id) => backend.remove(c, id),
    },
  };
})();
