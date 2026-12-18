// Worktime · a work-hours tracker for Scriptable (iOS)
//
// Shortcuts buttons run this script with a text parameter: in / break / out
//   (lunch, pause and the Spanish entrar / parada / comida / pincho / salir also work)
// Widget: shows when you can leave and your time balance. Tap it to open the edit menu.

// ===== SETTINGS =====
const CFG = {
  // minutes of actual work per day: [Sun, Mon, Tue, Wed, Thu, Fri, Sat]
  target: [0, 495, 495, 495, 495, 420, 0],   // 8h15 Mon–Thu, 7h on Friday
  // days with a lunch break
  lunchDays: [false, true, true, true, true, false, false],
  lunchMin: 30,                      // default (and minimum) lunch, in minutes
  lunchWindow: [13 * 60, 15 * 60],   // lunch window 13:00–15:00
  locale: "en-GB",                   // date format in the menus
};
const FILE = "worktime.json";        // stored in iCloud Drive › Scriptable
const LEGACY_FILE = "horas.json";    // older Spanish version, migrated on first run

// ===== DATA =====
const fm = FileManager.iCloud();
const PATH = fm.joinPath(fm.documentsDirectory(), FILE);
const OLD_KINDS = { entrada: "in", comida: "lunch", pausa: "break", salida: "out" };

async function readJSON(path) {
  if (!fm.fileExists(path)) return null;
  if (!fm.isFileDownloaded(path)) await fm.downloadFileFromiCloud(path);
  try { return JSON.parse(fm.readString(path)); } catch (e) { return null; }
}
async function load() {
  let d = await readJSON(PATH);
  if (!d) {
    const old = await readJSON(fm.joinPath(fm.documentsDirectory(), LEGACY_FILE));
    d = old ? migrate(old) : { days: {}, adjust: 0 };
  }
  d.days = d.days || {}; d.adjust = d.adjust || 0;
  return d;
}
function migrate(old) {
  const days = {};
  for (const k in old.days || {}) {
    const o = old.days[k];
    days[k] = { p: (o.p || []).map(x => ({ t: x.t, k: OLD_KINDS[x.k] || x.k })) };
    if (o.comida != null) days[k].lunch = o.comida;
  }
  return { days, adjust: old.ajuste || 0 };
}
const save = db => fm.writeString(PATH, JSON.stringify(db));

// ===== TIME =====
const pad = n => String(n).padStart(2, "0");
const keyOf = (d = new Date()) => d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
const today = () => keyOf();
const dateOf = k => { const [y, m, d] = k.split("-").map(Number); return new Date(y, m - 1, d); };
const toMin = t => { const [h, m] = t.split(":").map(Number); return h * 60 + m; };
const nowMin = () => { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); };
const clock = m => { m = Math.round(m); m = ((m % 1440) + 1440) % 1440; return pad(Math.floor(m / 60)) + ":" + pad(m % 60); };
const dur = m => { m = Math.round(m); const s = m < 0 ? "−" : ""; m = Math.abs(m); return s + Math.floor(m / 60) + "h " + pad(m % 60) + "m"; };
const bal = m => { m = Math.round(m); const a = Math.abs(m), s = m > 0 ? "+" : m < 0 ? "−" : "±"; return s + (a >= 60 ? Math.floor(a / 60) + "h " + pad(a % 60) + "m" : a + " min"); };
const mondayOf = k => { const d = dateOf(k); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return keyOf(d); };
const todayAt = m => { const d = new Date(); d.setHours(0, Math.round(m), 0, 0); return d; };
const parseClock = s => { const r = /^(\d{1,2})[:.,h ]?(\d{2})$/.exec((s || "").trim()); if (!r || +r[1] > 23 || +r[2] > 59) return null; return pad(+r[1]) + ":" + r[2]; };
const KIND = { in: "In / back", lunch: "Lunch", break: "Break", out: "Out" };

// ===== ONE DAY =====
function calc(db, k) {
  const day = db.days[k] || { p: [] };
  const p = [...day.p].sort((a, b) => toMin(a.t) - toMin(b.t));
  const isToday = k === today(), now = nowMin(), dow = dateOf(k).getDay();
  let gross = 0, lunch = 0, brk = 0, inAt = null, away = null, first = null, last = null, lunchPunched = false;
  for (const x of p) {
    const m = toMin(x.t);
    if (x.k === "in") {
      if (away) { const d = m - away.m; if (away.k === "lunch") lunch += d; else brk += d; away = null; }
      if (inAt === null) { inAt = m; if (first === null) first = m; }
    } else {
      if (inAt !== null) { gross += m - inAt; inAt = null; }
      last = m;
      away = x.k === "out" ? null : { k: x.k, m };
      if (x.k === "lunch") lunchPunched = true;
    }
  }
  // state: none | working | lunch | break | done
  const state = inAt !== null ? "working" : away ? away.k : p.length ? "done" : "none";
  if (isToday && inAt !== null && now > inAt) gross += now - inAt;
  if (isToday && away && now > away.m) { const d = now - away.m; if (away.k === "lunch") lunch += d; else brk += d; }
  const end = state === "done" ? last : isToday ? now : (last ?? first);
  const hasLunch = CFG.lunchDays[dow];
  const lunchLen = day.lunch ?? CFG.lunchMin; // assumed lunch when not punched
  let deduct = 0;                              // lunch minutes taken off without a punch
  if (hasLunch && first !== null) {
    if (lunchPunched) { if (state !== "lunch" && lunch < CFG.lunchMin) deduct = CFG.lunchMin - lunch; }
    else if (first < CFG.lunchWindow[0] + lunchLen) deduct = Math.max(0, Math.min(lunchLen, (end ?? first) - Math.max(CFG.lunchWindow[0], first)));
  }
  const worked = gross - deduct, target = CFG.target[dow];
  return { k, p, state, worked, target, diff: worked - target,
    lunch: lunchPunched ? Math.max(lunch, state === "lunch" ? 0 : CFG.lunchMin) : deduct,
    brk, first, last, inAt, away, hasLunch, lunchPunched, lunchLen, deduct, day };
}

// Expected leaving time for today
function leaving(c) {
  const now = nowMin(), rem = c.target - c.worked;
  const base = c.state === "lunch" ? Math.max(now, c.away.m + CFG.lunchMin) : now;
  let pending = 0;
  if (c.hasLunch && !c.lunchPunched && c.state !== "lunch" && c.first !== null && c.first < CFG.lunchWindow[0] + c.lunchLen)
    pending = c.lunchLen - c.deduct;
  if (base + rem <= CFG.lunchWindow[0]) pending = 0;
  return { rem, pending, at: rem > 0 ? base + rem + pending : now + rem };
}

function totals(db) {
  const k0 = today(), mon = mondayOf(k0), month = k0.slice(0, 7);
  let total = db.adjust || 0, week = 0, m = 0;
  for (const k in db.days) {
    const c = calc(db, k); if (c.state !== "done") continue;
    total += c.diff; if (k >= mon && k <= k0) week += c.diff; if (k.slice(0, 7) === month) m += c.diff;
  }
  return { total, week, month: m };
}

// Short text with the leaving time (and the balance)
function leavingText(db, c) {
  const s = leaving(c), T = totals(db);
  if (s.rem <= 0) return "You can leave · " + bal(-s.rem) + " extra";
  let t = "Leave at " + clock(s.at);
  if (T.total) t += "\nBalance " + bal(T.total) + " → " + (T.total > 0 ? "you could leave at " : "to make it up: ") + clock(s.at - T.total);
  return t;
}

// ===== PUNCH =====
const ALIASES = { entrar: "in", parada: "break", comida: "lunch", pincho: "break", pausa: "break", pause: "break", salir: "out" };
const STOP = { lunch: "lunch", break: "break" };

function punch(db, action) {
  action = ALIASES[action] || action;
  const k = today(); db.days[k] = db.days[k] || { p: [] };
  const c = calc(db, k), t = clock(nowMin()), e = c.state;
  const notIn = () => ({ title: e === "none" ? "You haven't clocked in yet" : "You're not working right now", body: "" });
  const back = () => "Back from " + e + " " + t + " (" + (nowMin() - c.away.m) + " min)";
  let kind = null, title = "";

  if (action === "in") {
    if (e === "working") return { title: "Already in since " + clock(c.inAt), body: leavingText(db, c) };
    kind = "in"; title = e === "none" ? "In " + t : "Back " + t;
  } else if (action === "lunch" || action === "break") {
    // "break" is the one-button mode: inside the lunch window, before lunch, it counts as lunch
    if (e === "lunch" || e === "break") { kind = "in"; title = back(); }
    else if (e === "working") {
      const m = nowMin(), inWindow = m >= CFG.lunchWindow[0] && m <= CFG.lunchWindow[1];
      kind = action === "lunch" || (c.hasLunch && !c.lunchPunched && inWindow) ? "lunch" : "break";
      title = (kind === "lunch" ? "Lunch " : "Break ") + t;
    } else return notIn();
  } else if (action === "out") {
    if (e === "none" || e === "done") return { title: e === "none" ? "You haven't clocked in yet" : "You already clocked out", body: "" };
    kind = "out"; title = "Out " + t;
  } else return { title: "Unknown action: " + action, body: "Use in, break, lunch or out" };

  db.days[k].p.push({ t, k: kind });
  const c2 = calc(db, k);
  if (kind === "out") return { title, body: "Today " + dur(c2.worked) + " (" + bal(c2.diff) + ") · balance " + bal(totals(db).total) };
  if (kind === "lunch") return { title, body: "Back at " + clock(nowMin() + CFG.lunchMin) + " → " + leavingText(db, c2).replace(/^Leave/, "leave") };
  if (kind === "break") return { title, body: "Tap the same button when you're back" };
  return { title, body: leavingText(db, c2) };
}

// ===== WIDGET =====
function widget(db) {
  const c = calc(db, today()), fam = config.widgetFamily || "small", T = totals(db);
  const w = new ListWidget();
  const ink = Color.dynamic(new Color("#0b1a2e"), new Color("#eaf5fd"));
  const soft = Color.dynamic(new Color("#0b1a2e", 0.7), new Color("#eaf5fd", 0.7));
  w.refreshAfterDate = new Date(Date.now() + 5 * 60000);
  const open = ["working", "lunch", "break"].includes(c.state);
  const s = open ? leaving(c) : null;
  const status = c.state === "working" ? "In since " + clock(c.inAt) : c.state === "lunch" ? "At lunch since " + clock(c.away.m)
    : c.state === "break" ? "On break since " + clock(c.away.m) : c.state === "done" ? "Out at " + clock(c.last) : "Not clocked in";

  if (fam === "accessoryInline") {
    w.addText(open ? (s.rem > 0 ? "Leave " + clock(s.at) : "You can leave") + " · " + bal(T.total) : "Balance " + bal(T.total));
    return w;
  }
  if (fam === "accessoryRectangular" || fam === "accessoryCircular") {
    const a = w.addText(open ? (s.rem > 0 ? "Leave " + clock(s.at) : "You can leave") : c.state === "done" ? "Today " + bal(c.diff) : "Not in");
    a.font = Font.boldSystemFont(fam === "accessoryCircular" ? 12 : 16);
    if (fam === "accessoryRectangular") {
      if (open && s.rem > 0) { const st = w.addStack(); st.addText("Left ").font = Font.systemFont(13); const d = st.addDate(todayAt(s.at)); d.applyTimerStyle(); d.font = Font.systemFont(13); }
      else w.addText(status).font = Font.systemFont(13);
      w.addText("Balance " + bal(T.total)).font = Font.systemFont(13);
    }
    return w;
  }

  const g = new LinearGradient();
  g.colors = [Color.dynamic(new Color("#6cc2ee"), new Color("#163f63")), Color.dynamic(new Color("#4fb3e8"), new Color("#0f2d48"))];
  g.locations = [0, 1]; w.backgroundGradient = g;
  w.setPadding(14, 14, 14, 14);
  const small = (txt, size = 12, col = soft) => { const t = w.addText(txt); t.font = Font.mediumSystemFont(size); t.textColor = col; t.lineLimit = 1; t.minimumScaleFactor = 0.7; return t; };
  const big = txt => { const t = w.addText(txt); t.font = Font.semiboldRoundedSystemFont(fam === "small" ? 40 : 46); t.textColor = ink; t.lineLimit = 1; t.minimumScaleFactor = 0.5; };

  if (open && s.rem > 0) {
    small("LEAVE AT"); big(clock(s.at));
    const st = w.addStack(); st.centerAlignContent();
    const q = st.addText("left "); q.font = Font.systemFont(13); q.textColor = soft;
    const d = st.addDate(todayAt(s.at)); d.applyTimerStyle(); d.font = Font.mediumSystemFont(13); d.textColor = ink;
  } else if (open) {
    small("YOU CAN LEAVE"); big(bal(-s.rem));
    small("done at " + clock(s.at), 13);
  } else if (c.state === "done") {
    small("TODAY"); big(bal(c.diff)); small("worked " + dur(c.worked), 13);
  } else {
    small("TODAY"); big(c.target ? dur(c.target).replace(" ", "") : "Free");
    small(c.target ? "tap In when you arrive" : "no work today", 13);
  }
  w.addSpacer();
  small(status, 12);
  small("Balance " + bal(T.total) + (fam !== "small" ? " · week " + bal(T.week) + " · month " + bal(T.month) : ""), 12, ink);
  return w;
}

// ===== MENU (tap the widget or run the script in the app) =====
async function ask(title, message, value, keyboard) {
  const a = new Alert(); a.title = title; if (message) a.message = message;
  const f = a.addTextField("", value || ""); if (keyboard === "num") f.setNumbersAndPunctuationKeyboard();
  a.addAction("OK"); a.addCancelAction("Cancel");
  return (await a.presentAlert()) === -1 ? null : a.textFieldValue(0);
}
async function sheet(title, message, options, cancel = "Close") {
  const a = new Alert(); a.title = title; if (message) a.message = message;
  options.forEach(o => a.addAction(o)); a.addCancelAction(cancel);
  return a.presentSheet();
}
function summary(db, c) {
  const T = totals(db), l = [];
  if (["working", "lunch", "break"].includes(c.state)) l.push(leavingText(db, c).split("\n")[0]);
  if (c.state !== "none") l.push("Worked " + dur(c.worked) + " of " + dur(c.target) + " · lunch " + c.lunch + " min" + (c.brk ? " · breaks " + c.brk + " min" : ""));
  if (c.state === "done") l.push("Today " + bal(c.diff));
  l.push("Balance " + bal(T.total) + " · week " + bal(T.week) + " · month " + bal(T.month));
  return l.join("\n");
}

async function editDay(db, k) {
  while (true) {
    db.days[k] = db.days[k] || { p: [] };
    const c = calc(db, k), p = c.p;
    const ops = p.map(x => x.t + " · " + KIND[x.k]);
    ops.push("+ Add punch");
    if (c.hasLunch && !c.lunchPunched) ops.push("Unpunched lunch: " + c.lunchLen + " min (change)");
    const title = dateOf(k).toLocaleDateString(CFG.locale, { weekday: "long", day: "numeric", month: "long" });
    const i = await sheet(title, p.length ? "Worked " + dur(c.worked) + (c.state === "done" ? " · " + bal(c.diff) : "") : "No punches", ops, "Done");
    if (i === -1) break;
    if (i < p.length) {
      const x = p[i];
      const j = await sheet(x.t + " · " + KIND[x.k], "", ["Change time", "Change type", "Delete"], "Back");
      if (j === 0) { const v = parseClock(await ask("New time", "Format 14:35", x.t, "num")); if (v) x.t = v; }
      if (j === 1) { const kinds = Object.keys(KIND); const n = await sheet("Punch type", "", kinds.map(t => KIND[t]), "Back"); if (n >= 0) x.k = kinds[n]; }
      if (j === 2) p.splice(i, 1);
      db.days[k].p = p;
    } else if (i === p.length) {
      const kinds = Object.keys(KIND); const n = await sheet("Which punch?", "", kinds.map(t => KIND[t]), "Back");
      if (n >= 0) {
        const def = k === today() ? clock(nowMin()) : (p.length ? clock(toMin(p[p.length - 1].t) + 60) : "08:00");
        const v = parseClock(await ask("Time", "Format 08:05", def, "num"));
        if (v) { p.push({ t: v, k: kinds[n] }); db.days[k].p = p; }
      }
    } else {
      const v = await ask("How long was lunch?", "In minutes. Minimum " + CFG.lunchMin + ".", String(c.lunchLen), "num");
      const n = parseInt(v, 10); if (!isNaN(n)) db.days[k].lunch = Math.max(CFG.lunchMin, Math.min(240, n));
    }
    if (!db.days[k].p.length && db.days[k].lunch == null) delete db.days[k];
    save(db);
  }
}

async function showWeek(db) {
  const T = totals(db), lines = [], base = dateOf(mondayOf(today()));
  for (let i = -7; i < 7; i++) {
    const d = new Date(base); d.setDate(d.getDate() + i); const k = keyOf(d); if (k > today()) break;
    const c = calc(db, k); if (c.state === "none") continue;
    if (i === 0) lines.push("— this week —");
    const label = d.toLocaleDateString(CFG.locale, { weekday: "short", day: "numeric" });
    lines.push(label + "  " + clock(c.first ?? 0) + "–" + (c.state === "done" ? clock(c.last) : "…") + "  " + dur(c.worked) + "  " + (c.state === "done" ? bal(c.diff) : k === today() ? "ongoing" : "no out"));
  }
  const a = new Alert(); a.title = "Balance " + bal(T.total);
  a.message = "Week " + bal(T.week) + " · month " + bal(T.month) + "\n\n" + (lines.join("\n") || "No days logged");
  a.addCancelAction("Close"); await a.presentAlert();
}

async function menu(db) {
  let note = "";
  while (true) {
    const c = calc(db, today()), e = c.state, ops = [], fn = [];
    const add = (t, f) => { ops.push(t); fn.push(f); };
    const go = act => () => { const r = punch(db, act); save(db); note = r.title; };
    if (e === "none" || e === "done") add(e === "none" ? "Clock in" : "Clock in again", go("in"));
    if (e === "working") { if (!c.lunchPunched && c.hasLunch) add("Go to lunch", go("lunch")); add("Take a break", go("break")); add("Clock out", go("out")); }
    if (e === "lunch") add("Back from lunch", go("lunch"));
    if (e === "break") add("Back from break", go("break"));
    if (c.hasLunch && !c.lunchPunched && e !== "none") add("Longer lunch (now " + c.lunchLen + " min)", async () => {
      const n = parseInt(await ask("How long was lunch?", "In minutes.", String(c.lunchLen), "num"), 10);
      if (!isNaN(n)) { db.days[today()].lunch = Math.max(CFG.lunchMin, Math.min(240, n)); save(db); note = "Lunch: " + db.days[today()].lunch + " min"; } });
    add("Edit today", () => editDay(db, today()));
    add("Edit another day", async () => {
      const y = new Date(); y.setDate(y.getDate() - 1);
      const v = await ask("Which day?", "Format YYYY-MM-DD", keyOf(y));
      if (v && /^\d{4}-\d\d-\d\d$/.test(v.trim())) await editDay(db, v.trim()); });
    add("Week and balance", () => showWeek(db));
    add("Adjust balance", async () => {
      const T = totals(db);
      const j = await sheet("Balance " + bal(T.total), "", ["Add or subtract minutes", "Reset balance to zero"], "Back");
      if (j === 0) { const n = parseInt(await ask("Minutes", "Positive adds, negative subtracts (e.g. -20)", "", "num"), 10); if (!isNaN(n)) db.adjust = (db.adjust || 0) + n; }
      if (j === 1) db.adjust = (db.adjust || 0) - T.total;
      save(db); });
    const title = note || ({ none: "Not clocked in", done: "Day closed", working: "Working", lunch: "At lunch", break: "On a break" })[e];
    note = "";
    const i = await sheet(title, summary(db, c), ops);
    if (i === -1) break;
    await fn[i]();
  }
}

// ===== MAIN =====
const db = await load();
const param = String(args.shortcutParameter || (args.plainTexts || [])[0] || (args.queryParameters || {}).action || "").trim().toLowerCase();
if (config.runsInWidget) {
  Script.setWidget(widget(db));
} else if (param) {
  const r = punch(db, param); save(db);
  const n = new Notification(); n.title = r.title; n.body = r.body; await n.schedule();
  Script.setShortcutOutput(r.title + (r.body ? "\n" + r.body : ""));
} else if (config.runsInApp) {
  await menu(db);
} else {
  Script.setShortcutOutput(summary(db, calc(db, today())));
}
Script.complete();
