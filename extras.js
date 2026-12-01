/* Job Agent · "הדרך לעבודה" tabs (extras)
 * Adds tabs to the path view: courses (existing), learning wishes, reserve-duty benefits, interview prep.
 * Data (via window.Store):
 *   settings/learnWishes  {items:[{id,text,addedAt,status,lastSearched}], youtube:true}
 *   learnFinds            {wishId, wish, title, kind, provider, url, length, cost, why, addedAt}
 *   settings/reserve      {self:bool, spouse:bool, updatedAt}
 *   benefits              {title, provider, category, forWho, url, deadline, summary, checkedAt, addedAt}
 *   interviewPrep/<jobId> {status:'requested'|'ready', requestedAt, notes, company, roleFocus,
 *                          questions:[{q, why, tips, sample}], stories:[{title, text}], askThem:[...],
 *                          logistics, updatedAt}
 *   mailWatch/gm-<thread> {type:'reply'|'action'|'update', urgent, company, jobTitle, fromName, fromEmail,
 *                          lastFromThemAt, summary, gmailUrl, jobId, siteStatus, suggestedStage, checkedAt,
 *                          status:null|'done', doneAt, doneBy}   (Avital's board only)
 * Also: small profile switcher row (🧭 אביטל / 👤 נגה) right under the top nav.
 */
(function () {
  const $ = (s, r) => (r || document).querySelector(s);
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const today = () => { const d = new Date(); return d.getDate() + "." + (d.getMonth() + 1) + "." + d.getFullYear(); };
  const nowIso = () => new Date().toISOString();
  const safeUrl = (u) => (/^https?:\/\//i.test(u || "") ? u : "");
  const link = (u, t) => (safeUrl(u) ? `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(t || "לקישור")}</a>` : "");

  const css = `
  .ptabs{display:flex;flex-wrap:wrap;gap:6px;margin:4px 0 2px}
  .ptab{font:inherit;border:1px solid var(--line);background:transparent;color:var(--muted);border-radius:999px;padding:6px 14px;cursor:pointer}
  .ptab[aria-pressed="true"]{background:var(--ink);color:var(--bg);border-color:var(--ink)}
  .ppane[hidden]{display:none!important}
  .prow{display:flex;gap:8px;flex-wrap:wrap;align-items:center}
  .prow input[type=text],.prow select,.ppane textarea{flex:1 1 220px;min-width:0;box-sizing:border-box;font:inherit;border:1px solid var(--line);border-radius:8px;padding:8px 10px;background:var(--surface);color:var(--ink)}
  .ppane textarea{width:100%;min-height:70px}
  .chips{display:flex;flex-wrap:wrap;gap:6px}
  .pchip{display:inline-flex;align-items:center;gap:6px;border:1px solid var(--line);border-radius:999px;padding:4px 6px 4px 12px;background:var(--bg);font-size:14px}
  .pchip button{font:inherit;border:0;background:transparent;color:var(--muted);cursor:pointer;font-size:16px;line-height:1;padding:0 4px}
  .pchip .st{font-size:12px;color:var(--muted)}
  .pgroup{display:grid;gap:8px}
  .pgroup h4{margin:6px 0 0;font-size:15px}
  .pkind{font-size:12px;font-weight:700;border-radius:6px;padding:1px 8px;background:var(--accent-soft);color:var(--accent)}
  .pcheck{display:flex;gap:8px;align-items:center;font-size:15px}
  .pq{border:1px solid var(--line);border-radius:10px;padding:12px 14px;background:var(--bg);display:grid;gap:6px}
  .pq b.q{font-size:15.5px}
  .pq .lbl{font-size:13px;font-weight:700;color:var(--muted)}
  .pq p{margin:0}
  .pbadge{display:inline-block;font-size:13px;font-weight:700;border-radius:999px;padding:2px 10px;background:var(--warn-soft);color:var(--warn)}
  .pbadge.ok{background:var(--good-soft);color:var(--good)}
  .pbadge.bad{background:var(--bad-soft);color:var(--bad)}
  .mitem{border:1px solid var(--line);border-radius:10px;padding:12px 14px;background:var(--bg);display:grid;gap:6px}
  .mitem.urgent{border-inline-start:4px solid var(--bad)}
  .mitem p{margin:0}
  .mitem.done{opacity:.6}
  /* ---- profiles ---- */
  :root[data-profile="noga"]{--accent:#6B4FA0;--accent-soft:#ECE6F6}
  @media (prefers-color-scheme: dark){:root[data-profile="noga"]:not([data-theme="light"]){--accent:#B69BE8;--accent-soft:#2C2340}}
  :root[data-profile="noga"][data-theme="dark"]{--accent:#B69BE8;--accent-soft:#2C2340}
  :root[data-profile="noga"] .hero{background:linear-gradient(135deg,var(--accent) 0%,#8A6CC4 100%)}
  .profrow{display:flex;gap:6px;align-items:center;margin:-6px 0 -10px}
  .profrow button{font:inherit;font-weight:700;font-size:14px;border:1px solid var(--line);background:transparent;color:var(--muted);border-radius:999px;padding:3px 12px;cursor:pointer;display:inline-flex;gap:5px;align-items:center}
  .profrow button[aria-pressed="true"]{background:var(--accent-soft);border-color:var(--accent);color:var(--accent);cursor:default}
  `;

  const PROFILE = (window.Store && Store.profile) || "avital";
  const MAIL_ON = PROFILE === "avital";   // mail follow-up exists only on Avital's board
  const TABS = [
    { k: "courses", t: "🎓 קורסים שהסוכן מצא" },
    { k: "learn", t: "🔎 מה אני רוצה ללמוד" },
    { k: "reserve", t: "🎖️ הטבות למילואים" },
    { k: "interview", t: "💬 הכנה לריאיון" },
  ].concat(MAIL_ON ? [{ k: "mail", t: "📬 מעקב מיילים" }] : []);

  let built = false, cur = "courses";
  const loaded = {};

  function build() {
    const view = $("#viewPath");
    if (!view || built) return;
    built = true;
    ensureCss();
    const coursesCard = $("#courses") && $("#courses").closest(".card");
    const bar = document.createElement("div");
    bar.className = "ptabs"; bar.setAttribute("role", "tablist");
    bar.innerHTML = TABS.map((t) => `<button class="ptab" role="tab" data-pt="${t.k}" aria-pressed="false">${t.t}</button>`).join("");
    const hint = view.querySelector("p.hint");
    (hint || view.firstElementChild).insertAdjacentElement("afterend", bar);
    if (coursesCard) { coursesCard.classList.add("ppane"); coursesCard.dataset.pane = "courses"; }
    const panes = { learn: paneLearn(), reserve: paneReserve(), interview: paneInterview() };
    if (MAIL_ON) panes.mail = paneMail();
    let after = coursesCard || bar;
    Object.values(panes).forEach((p) => { after.insertAdjacentElement("afterend", p); after = p; });
    if (hint) hint.textContent = "דברים שמקדמים אותך מעבר לחיפוש משרות: קורסים, דברים שתרצי ללמוד, הטבות למילואים והכנה לריאיונות. הסוכן ממלא את הלשוניות האלה בכל סריקה.";
    bar.addEventListener("click", (e) => { const b = e.target.closest("[data-pt]"); if (b) show(b.dataset.pt); });
    let start = "courses";
    try { start = localStorage.getItem("pathTab") || "courses"; } catch (_) {}
    show(TABS.some((t) => t.k === start) ? start : "courses");
  }

  function show(k) {
    cur = k;
    document.querySelectorAll(".ptab").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.pt === k)));
    document.querySelectorAll("#viewPath .ppane").forEach((p) => (p.hidden = p.dataset.pane !== k));
    try { localStorage.setItem("pathTab", k); } catch (_) {}
    if (k === "learn") loadLearn();
    if (k === "reserve") loadReserve();
    if (k === "interview") loadInterview();
    if (k === "mail") loadMail();
  }

  function card(k, title, intro) {
    const c = document.createElement("div");
    c.className = "card ppane"; c.dataset.pane = k; c.hidden = true;
    c.innerHTML = `<h3>${title}</h3><p class="hint" style="margin:0">${intro}</p><div class="pbody"><p class="hint">טוען…</p></div>`;
    return c;
  }
  const ready = () => window.Store && Store.mode && (Store.mode !== "supabase" || (Store.user && Store.user()));
  async function safe(fn, el) {
    try { await fn(); } catch (e) { if (el) el.innerHTML = `<p class="hint">לא הצלחתי לטעון כרגע (${esc(e.message || e)}). נסי לרענן את הדף.</p>`; }
  }

  /* ---------- learning wishes ---------- */
  function paneLearn() {
    return card("learn", "מה אני רוצה ללמוד",
      "כתבי נושא שתרצי ללמוד (למשל: אקסל למתקדמים, ניהול זמן ויעילות בעבודה, Monday, Power BI). בכל סריקה הסוכן מחפש לכל נושא קורסים פתוחים, סדנאות וסרטוני יוטיוב טובים, ומוסיף אותם כאן מתחת לנושא.");
  }
  async function loadLearn(force) {
    const pane = $('#viewPath .ppane[data-pane="learn"]'); if (!pane) return;
    const body = $(".pbody", pane);
    if (!ready()) { body.innerHTML = '<p class="hint">צריך להיות מחוברת כדי לראות את זה.</p>'; return; }
    if (loaded.learn && !force) return; loaded.learn = true;
    await safe(async () => {
      const w = (await Store.get("settings", "learnWishes")) || { data: { items: [], youtube: true } };
      const data = Object.assign({ items: [], youtube: true }, w.data || {});
      const finds = (await Store.list("learnFinds")).map((r) => Object.assign({ id: r.id }, r.data));
      const items = data.items || [];
      body.innerHTML = `
        <div class="prow"><input type="text" id="lwText" placeholder="מה תרצי ללמוד? למשל: אקסל למתקדמים" maxlength="120"><button class="btn primary" id="lwAdd">הוספה לחיפוש</button></div>
        <label class="pcheck"><input type="checkbox" id="lwYt" ${data.youtube !== false ? "checked" : ""}> לחפש גם סרטונים ביוטיוב (חינם)</label>
        ${items.length ? `<div class="chips">${items.map((it) => `<span class="pchip">${esc(it.text)} <span class="st">${it.lastSearched ? "נבדק " + esc(it.lastSearched) : "ממתין לסריקה"}</span><button title="הסרה" data-lwdel="${esc(it.id)}">×</button></span>`).join("")}</div>` : '<p class="hint" style="margin:0">עוד לא הוספת נושאים.</p>'}
        <div class="pgroup">${items.map((it) => {
          const f = finds.filter((x) => x.wishId === it.id);
          return `<h4>${esc(it.text)}</h4>` + (f.length ? f.map(findCard).join("") : `<p class="hint" style="margin:0">${it.lastSearched ? "הסוכן לא מצא עדיין משהו טוב לנושא הזה. הוא ינסה שוב בסריקה הבאה." : "הסוכן יחפש בסריקה הבאה."}</p>`);
        }).join("")}</div>`;
      const save = async (patch) => { await Store.set("settings", "learnWishes", Object.assign({}, data, patch, { updatedAt: today() })); loadLearn(true); };
      $("#lwAdd", body).onclick = async () => {
        const v = $("#lwText", body).value.trim(); if (!v) return;
        const id = "w" + Date.now().toString(36);
        await save({ items: items.concat([{ id, text: v, addedAt: today(), status: "pending" }]) });
      };
      $("#lwText", body).onkeydown = (e) => { if (e.key === "Enter") $("#lwAdd", body).click(); };
      $("#lwYt", body).onchange = (e) => save({ youtube: e.target.checked });
      body.querySelectorAll("[data-lwdel]").forEach((b) => (b.onclick = () => save({ items: items.filter((x) => x.id !== b.dataset.lwdel) })));
    }, body);
  }
  function findCard(f) {
    const kv = [["מי מלמד", f.provider], ["אורך", f.length], ["עלות", f.cost], ["פורמט", f.format], ["פתיחה", f.start]].filter((x) => x[1]);
    return `<div class="course"><div class="prow" style="gap:6px"><span class="pkind">${esc(f.kind || "קורס")}</span><b>${esc(f.title)}</b></div>
      ${kv.length ? `<dl class="kv">${kv.map((x) => `<dt>${esc(x[0])}</dt><dd>${esc(x[1])}</dd>`).join("")}</dl>` : ""}
      ${f.why ? `<p class="why" style="margin:0"><b>למה זה טוב לך:</b> ${esc(f.why)}</p>` : ""}
      <p class="hint" style="margin:0">${link(f.url, "לפתיחה")}${f.addedAt ? " · נוסף " + esc(f.addedAt) : ""}</p></div>`;
  }

  /* ---------- reserve-duty benefits ---------- */
  function paneReserve() {
    return card("reserve", "הטבות למילואים",
      "סמני מה נכון לגבייך, והסוכן יחפש בכל סריקה הטבות שרלוונטיות לך: מענקי תעסוקה והכשרה, קורסים ולימודים במימון, תוכניות השמה, משרות שמעדיפות משרתי מילואים ובני/בנות זוג, וזכויות בעבודה.");
  }
  async function loadReserve(force) {
    const pane = $('#viewPath .ppane[data-pane="reserve"]'); if (!pane) return;
    const body = $(".pbody", pane);
    if (!ready()) { body.innerHTML = '<p class="hint">צריך להיות מחוברת כדי לראות את זה.</p>'; return; }
    if (loaded.reserve && !force) return; loaded.reserve = true;
    await safe(async () => {
      const r = ((await Store.get("settings", "reserve")) || {}).data || {};
      const ben = (await Store.list("benefits")).map((x) => Object.assign({ id: x.id }, x.data))
        .sort((a, b) => String(b.addedAt || "").localeCompare(String(a.addedAt || "")));
      const on = r.self || r.spouse;
      body.innerHTML = `
        <label class="pcheck"><input type="checkbox" id="rsSelf" ${r.self ? "checked" : ""}> אני משרתת במילואים</label>
        <label class="pcheck"><input type="checkbox" id="rsSpouse" ${r.spouse ? "checked" : ""}> בן/בת הזוג שלי משרת/ת במילואים</label>
        ${!on ? '<p class="hint" style="margin:0">כשתסמני אחת האפשרויות, הסוכן יתחיל לחפש הטבות בסריקה הבאה.</p>'
          : ben.length ? `<div class="pgroup">${ben.map(benCard).join("")}</div>`
          : '<p class="hint" style="margin:0">הסוכן יחפש הטבות בסריקה הבאה ויוסיף אותן כאן.</p>'}`;
      const save = async () => {
        await Store.set("settings", "reserve", { self: $("#rsSelf", body).checked, spouse: $("#rsSpouse", body).checked, updatedAt: today() });
        loadReserve(true);
      };
      $("#rsSelf", body).onchange = save; $("#rsSpouse", body).onchange = save;
    }, body);
  }
  function benCard(b) {
    const kv = [["מי מציע", b.provider], ["למי", b.forWho], ["תחום", b.category], ["עד מתי", b.deadline]].filter((x) => x[1]);
    return `<div class="course"><b>${esc(b.title)}</b>
      ${kv.length ? `<dl class="kv">${kv.map((x) => `<dt>${esc(x[0])}</dt><dd>${esc(x[1])}</dd>`).join("")}</dl>` : ""}
      ${b.summary ? `<p style="margin:0">${esc(b.summary)}</p>` : ""}
      <p class="hint" style="margin:0">${link(b.url, "לפרטים ולהגשה")}${b.checkedAt ? " · נבדק " + esc(b.checkedAt) : ""}</p></div>`;
  }

  /* ---------- interview prep ---------- */
  function paneInterview() {
    return card("interview", "הכנה לריאיון",
      "בחרי משרה שסימנת בה \"📅 נקבע ריאיון עבודה\" (בלשונית \"שלחתי קו״ח\"). הסוכן יחקור את הארגון והתפקיד, יכין שאלות שסביר שישאלו אותך, ויציע איך לענות עליהן מתוך הניסיון שלך.");
  }
  async function loadInterview(force, pick) {
    const pane = $('#viewPath .ppane[data-pane="interview"]'); if (!pane) return;
    const body = $(".pbody", pane);
    if (!ready()) { body.innerHTML = '<p class="hint">צריך להיות מחוברת כדי לראות את זה.</p>'; return; }
    if (loaded.interview && !force) return; loaded.interview = true;
    await safe(async () => {
      const jobs = (await Store.list("jobs")).map((r) => Object.assign({ id: r.id }, r.data));
      const preps = {}; (await Store.list("interviewPrep")).forEach((r) => (preps[r.id] = r.data));
      const iv = jobs.filter((j) => j.stage === "interview" || preps[j.id]);
      if (!iv.length) {
        body.innerHTML = '<p class="hint" style="margin:0">עדיין אין משרה שסימנת בה "📅 נקבע ריאיון עבודה". כשתסמני (בלשונית "שלחתי קו״ח" במשרות), היא תופיע כאן ותוכלי לבקש הכנה.</p>';
        return;
      }
      let sel = pick; try { sel = sel || localStorage.getItem("ivJob"); } catch (_) {}
      if (!iv.some((j) => j.id === sel)) sel = iv[0].id;
      const j = iv.find((x) => x.id === sel), p = preps[sel];
      body.innerHTML = `
        <div class="prow"><select id="ivSel">${iv.map((x) => `<option value="${esc(x.id)}" ${x.id === sel ? "selected" : ""}>${esc(x.title)} · ${esc(x.company || "")}</option>`).join("")}</select></div>
        ${prepView(j, p)}`;
      $("#ivSel", body).onchange = (e) => { try { localStorage.setItem("ivJob", e.target.value); } catch (_) {} loadInterview(true, e.target.value); };
      const req = $("#ivReq", body);
      if (req) req.onclick = async () => {
        const notes = ($("#ivNotes", body) || {}).value || "";
        await Store.merge("interviewPrep", sel, { status: "requested", requestedAt: nowIso(), notes: notes.trim(), jobTitle: j.title || "", company: j.company || "" });
        loadInterview(true, sel);
      };
    }, body);
  }
  function prepView(j, p) {
    const head = `<p class="hint" style="margin:0">${esc(j.location || "")}${j.url ? " · " + link(j.url, "המודעה") : ""}</p>`;
    if (!p || (!p.questions && p.status !== "requested")) {
      return head + `<label class="hint" for="ivNotes" style="margin:0">משהו שחשוב שהסוכן יידע? (מי מראיין/ת, מועד, סוג הריאיון) – לא חובה</label>
        <textarea id="ivNotes" placeholder="למשל: ריאיון ראשון בזום עם מנהלת הפרויקטים, ביום שלישי"></textarea>
        <div class="prow"><button class="btn primary" id="ivReq">הכנה לריאיון הזה</button></div>`;
    }
    if (p.status === "requested" && !(p.questions || []).length) {
      return head + `<p style="margin:0"><span class="pbadge">ההכנה בהכנה</span> ביקשת הכנה ב-${esc(fmt(p.requestedAt))}. הסוכן יכין אותה בסריקה הבאה, או מיד אם תבקשי ממנו בצ׳אט.</p>`;
    }
    const sec = (t, h) => (h ? `<h4 style="margin:8px 0 0">${t}</h4>${h}` : "");
    return head + `<p style="margin:0"><span class="pbadge ok">מוכן</span> ${p.updatedAt ? "עודכן " + esc(fmt(p.updatedAt)) : ""}</p>
      ${sec("מה חשוב לדעת על הארגון", p.company ? `<p style="margin:0">${esc(p.company)}</p>` : "")}
      ${sec("על מה התפקיד באמת", p.roleFocus ? `<p style="margin:0">${esc(p.roleFocus)}</p>` : "")}
      ${sec("שאלות שכדאי להתכונן אליהן", (p.questions || []).map((q) => `<div class="pq"><b class="q">${esc(q.q)}</b>
        ${q.why ? `<p><span class="lbl">למה ישאלו: </span>${esc(q.why)}</p>` : ""}
        ${q.tips ? `<p><span class="lbl">איך לגשת: </span>${esc(q.tips)}</p>` : ""}
        ${q.sample ? `<p><span class="lbl">דוגמה לתשובה: </span>${esc(q.sample)}</p>` : ""}</div>`).join(""))}
      ${sec("סיפורים מהניסיון שלך שכדאי להכין", (p.stories || []).map((s) => `<div class="pq"><b class="q">${esc(s.title)}</b><p>${esc(s.text)}</p></div>`).join(""))}
      ${sec("שאלות ששווה לשאול אותם", (p.askThem || []).length ? `<ul style="margin:0;padding-inline-start:20px">${p.askThem.map((a) => `<li>${esc(a)}</li>`).join("")}</ul>` : "")}
      ${sec("טיפים ולוגיסטיקה", p.logistics ? `<p style="margin:0">${esc(p.logistics)}</p>` : "")}
      <div class="prow"><button class="btn" id="ivReq">לבקש עדכון להכנה</button></div>`;
  }
  function fmt(iso) { const d = new Date(iso); return isNaN(d) ? String(iso || "") : d.getDate() + "." + (d.getMonth() + 1) + "." + d.getFullYear(); }

  /* ---------- mail follow-up (Avital only) ---------- */
  function paneMail() {
    return card("mail", "מעקב מיילים",
      "מי כתב לך על משרה ומחכה לתשובה, מה צריך לעשות (שאלון, טופס, תיאום), ואילו מיילים עוד לא מעודכנים באתר. הסוכן רק קורא את המיילים ולא שולח או משנה כלום. כשטיפלת – לחצי \"טופל\".");
  }
  const MTYPE = { reply: ["⏳ מחכים לתשובה ממך", "bad"], action: ["📝 צריך לעשות משהו", ""], update: ["ℹ️ עדכון", "ok"] };
  async function loadMail(force) {
    const pane = $('#viewPath .ppane[data-pane="mail"]'); if (!pane) return;
    const body = $(".pbody", pane);
    if (!ready()) { body.innerHTML = '<p class="hint">צריך להיות מחוברת כדי לראות את זה.</p>'; return; }
    if (loaded.mail && !force) return; loaded.mail = true;
    await safe(async () => {
      const all = (await Store.list("mailWatch")).map((r) => Object.assign({ id: r.id }, r.data));
      const rank = (m) => (m.type === "reply" ? (m.urgent ? 0 : 1) : m.type === "action" ? 2 : 3);
      const byTime = (a, b) => String(b.lastFromThemAt || b.checkedAt || "").localeCompare(String(a.lastFromThemAt || a.checkedAt || ""));
      const open = all.filter((m) => m.status !== "done" && (m.type !== "update" || m.siteStatus === "missing" || m.siteStatus === "stale"))
        .sort((a, b) => rank(a) - rank(b) || byTime(a, b));
      const done = all.filter((m) => m.status === "done").sort(byTime);
      const item = (m, isDone) => {
        const t = MTYPE[m.type] || ["✉️ מייל", ""];
        const who = [m.fromName, m.company, m.jobTitle].filter(Boolean).map(esc).join(" · ");
        const site = m.siteStatus === "missing" ? `⚠️ המשרה לא קיימת באתר${m.suggestedStage ? " – מוצע: " + esc(m.suggestedStage) : ""}`
          : m.siteStatus === "stale" ? `⚠️ לא מעודכן באתר${m.suggestedStage ? " – מוצע לסמן: " + esc(m.suggestedStage) : ""}` : "";
        return `<div class="mitem${m.urgent && !isDone ? " urgent" : ""}${isDone ? " done" : ""}">
          <div class="prow" style="gap:6px"><span class="pbadge ${t[1]}">${t[0]}${m.urgent && !isDone ? " · דחוף" : ""}</span><b>${who || "מייל על משרה"}</b></div>
          ${m.summary ? `<p>${esc(m.summary)}</p>` : ""}
          ${site ? `<p class="hint" style="margin:0">${site}</p>` : ""}
          <p class="hint" style="margin:0">${m.lastFromThemAt ? "התקבל " + esc(fmt(m.lastFromThemAt)) + " · " : ""}${link(m.gmailUrl, "פתיחה ב-Gmail")}${isDone && m.doneAt ? " · טופל " + esc(fmt(m.doneAt)) + (m.doneBy === "auto" ? " (ענית במייל)" : "") : ""}</p>
          <div class="prow">${isDone ? `<button class="btn" data-mundo="${esc(m.id)}">החזרה לרשימה</button>` : `<button class="btn primary" data-mdone="${esc(m.id)}">✓ טופל</button>`}</div>
        </div>`;
      };
      body.innerHTML = (open.length ? `<div class="pgroup">${open.map((m) => item(m, false)).join("")}</div>`
        : `<p class="hint" style="margin:0">אין כרגע מיילים שמחכים לך. ${all.length ? "" : "הסוכן בודק את המיילים בכל סריקה."}</p>`)
        + (done.length ? `<details><summary class="hint" style="cursor:pointer">טופלו (${done.length})</summary><div class="pgroup" style="margin-top:8px">${done.slice(0, 30).map((m) => item(m, true)).join("")}</div></details>` : "");
      body.querySelectorAll("[data-mdone]").forEach((b) => (b.onclick = async () => {
        b.disabled = true; await Store.merge("mailWatch", b.dataset.mdone, { status: "done", doneAt: nowIso(), doneBy: "user" }); loadMail(true);
      }));
      body.querySelectorAll("[data-mundo]").forEach((b) => (b.onclick = async () => {
        b.disabled = true; await Store.merge("mailWatch", b.dataset.mundo, { status: null, doneAt: null, doneBy: null }); loadMail(true);
      }));
    }, body);
  }

  /* ---------- profiles: picker on the home screen + badge in the nav ---------- */
  let cssOn = false;
  function ensureCss() {
    if (cssOn) return; cssOn = true;
    const st = document.createElement("style"); st.textContent = css; document.head.appendChild(st);
  }
  function profileUI() {
    if (!window.Store || !Store.profiles) return;
    ensureCss();
    document.documentElement.dataset.profile = PROFILE;
    const nav = $("nav.nav");
    if (!nav || $("#profRow")) return;
    const row = document.createElement("div");
    row.className = "profrow"; row.id = "profRow"; row.setAttribute("role", "group"); row.setAttribute("aria-label", "של מי הלוח");
    row.innerHTML = Store.profiles.map((p) =>
      `<button type="button" data-p="${p.id}" aria-pressed="${p.id === PROFILE}">${p.icon} ${esc(p.label)}</button>`).join("");
    nav.insertAdjacentElement("afterend", row);
    row.addEventListener("click", (e) => { const b = e.target.closest("[data-p]"); if (b && b.dataset.p !== PROFILE) Store.setProfile(b.dataset.p); });
  }

  /* ---------- forgot password (login screen) + set new password (after the reset link) ---------- */
  function passwordUI() {
    const form = $("#loginForm");
    if (form && !$("#fpLink") && window.Store && Store.resetPassword) {
      const box = document.createElement("div");
      box.style.cssText = "display:grid;gap:6px";
      box.innerHTML = `<button type="button" class="btn" id="fpLink" style="justify-self:start;border:0;background:none;color:var(--accent);padding:0;text-decoration:underline">שכחתי סיסמה</button>
        <p class="hint" id="fpMsg" aria-live="polite" style="margin:0"></p>`;
      form.appendChild(box);
      $("#fpLink").onclick = async () => {
        const email = ($("#loginEmail") || {}).value ? $("#loginEmail").value.trim() : "";
        const msg = $("#fpMsg");
        if (!email) { msg.textContent = "כתבי קודם את המייל בשדה למעלה, ואז לחצי שוב על \"שכחתי סיסמה\"."; return; }
        msg.textContent = "שולחת…";
        try { await Store.resetPassword(email); msg.textContent = "נשלח מייל עם קישור לקביעת סיסמה חדשה. פתחי אותו מהמכשיר הזה (כדאי לבדוק גם בספאם)."; }
        catch (e) { msg.textContent = "לא הצלחתי לשלוח: " + (e.message || e); }
      };
    }
    if (window.Store && Store.recovery && !$("#npBox")) {
      ensureCss();
      const ov = document.createElement("div");
      ov.id = "npBox";
      ov.style.cssText = "position:fixed;inset:0;z-index:60;background:rgba(0,0,0,.45);display:grid;place-items:center;padding:16px";
      ov.innerHTML = `<form class="loginbox" id="npForm" style="width:min(360px,100%)">
        <h1 style="margin:0;font-size:22px">קביעת סיסמה חדשה</h1>
        <label>סיסמה חדשה (לפחות 8 תווים)<input type="password" id="npPass" autocomplete="new-password" minlength="8" required></label>
        <label>שוב, לאימות<input type="password" id="npPass2" autocomplete="new-password" minlength="8" required></label>
        <button class="btn primary" type="submit">שמירה</button>
        <p class="hint" id="npMsg" aria-live="polite"></p></form>`;
      document.body.appendChild(ov);
      $("#npForm").onsubmit = async (e) => {
        e.preventDefault();
        const a = $("#npPass").value, b = $("#npPass2").value, msg = $("#npMsg");
        if (a.length < 8) { msg.textContent = "הסיסמה קצרה מדי."; return; }
        if (a !== b) { msg.textContent = "שתי הסיסמאות לא זהות."; return; }
        msg.textContent = "שומרת…";
        try { await Store.updatePassword(a); msg.textContent = "✓ הסיסמה עודכנה."; setTimeout(() => ov.remove(), 1200); }
        catch (err) { msg.textContent = "לא הצלחתי לשמור: " + (err.message || err); }
      };
    }
  }

  /* ---------- boot ---------- */
  function boot() {
    const view = $("#viewPath"); if (!view) return setTimeout(boot, 300);
    profileUI();
    passwordUI();
    build();
    // re-render the visible pane when the path view opens or after login
    new MutationObserver(() => { if (!view.hidden) { Object.keys(loaded).forEach((k) => delete loaded[k]); show(cur); } })
      .observe(view, { attributes: true, attributeFilter: ["hidden"] });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot); else boot();
})();
