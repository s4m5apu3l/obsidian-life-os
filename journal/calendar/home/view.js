// ============================================================
//  HOME — карточки, графики, быстрый захват.
//  Вызов: 00_home.md → await dv.view("journal/calendar/home")
//  Стили: view.css рядом. Всё одним проходом по хранилищу.
//
//  Правило: есть 📅 — задача (панель её видит).
//           нет 📅 — пункт чек-листа в своей заметке.
// ============================================================

const m = window.moment;

/* ---------- помощники ---------- */
const el = (tag, cls, text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
};
const open = (path) => {
  const target = String(path).replace(/\.md$/, "");
  const file = app.vault.getAbstractFileByPath(target + ".md") ?? app.vault.getAbstractFileByPath(target);
  if (!file) {
    new Notice("Не найдено: " + target);
    return;
  }
  app.workspace.openLinkText(target, "", false);
};
const button = (text, fn) => {
  const b = el("button", "home-btn", text);
  b.addEventListener("click", fn);
  return b;
};
const textLink = (text, cls, fn) => {
  const b = el("button", cls, text);
  b.type = "button";
  b.addEventListener("click", fn);
  return b;
};

const root = dv.el("div", "", { cls: "home-grid home-atlas" });

/* ---------- ширина дашборда ----------
   Ставится плагином Home Width: хоткей Alt+Shift+W, команды в палитре, иконка на ленте.
   Atlas читается лучше в узкой колонке, поэтому ширину ограничиваем 1120px. */
const savedWidth = window.localStorage.getItem("home-width");
if (savedWidth) root.style.maxWidth = savedWidth === "100%" ? "100%" : `min(${savedWidth}, 1120px)`;

try {
  const WD = ["пн", "вт", "ср", "чт", "пт", "сб", "вс"];
  const MON = ["янв", "фев", "мар", "апр", "мая", "июн", "июл", "авг", "сен", "окт", "ноя", "дек"];
  const MONTH_NAMES = ["Январь", "Февраль", "Март", "Апрель", "Май", "Июнь", "Июль", "Август", "Сентябрь", "Октябрь", "Ноябрь", "Декабрь"];

  const today = m().startOf("day");
  const tomorrow = today.clone().add(1, "day");
  const weekStart = today.clone().startOf("isoWeek");
  const weekEnd = today.clone().endOf("isoWeek");
  const from120 = today.clone().subtract(119, "days");
  const todayKey = today.format("YYYY-MM-DD");

  const dueLabel = (due) => {
    const diff = Math.round((due.valueOf() - today.valueOf()) / 86400000);
    if (diff === 0) return "сегодня";
    if (diff === 1) return "завтра";
    if (diff === -1) return "вчера";
    if (diff > 1 && diff <= 6) return WD[due.isoWeekday() - 1];
    return `${due.date()} ${MON[due.month()]}`;
  };

  /* ---------- текст задачи: ссылки, теги, markdown-ссылки ---------- */
  const rich = (text) => {
    const frag = document.createDocumentFragment();
    const re = /\[\[([^\]]+)\]\]|\[([^\]]+)\]\((https?:[^)]+)\)|(#[^\s#]+)/g;
    let last = 0;
    let hit;
    while ((hit = re.exec(text))) {
      if (hit.index > last) frag.appendChild(document.createTextNode(text.slice(last, hit.index)));
      if (hit[1] != null) {
        const [target, alias] = hit[1].split("|");
        const a = el("span", "home-link", alias || target.split("/").pop());
        a.addEventListener("click", () => open(target));
        frag.appendChild(a);
      } else if (hit[2] != null) {
        const a = el("a", "home-link", hit[2]);
        a.href = hit[3];
        frag.appendChild(a);
      } else {
        // #задача/напоминание → #напоминание: короче и понятнее на карточке
        const tag = hit[4].startsWith("#задача/") ? "#" + hit[4].slice(8) : hit[4];
        frag.appendChild(el("span", "home-tag", tag));
      }
      last = hit.index + hit[0].length;
    }
    if (last < text.length) frag.appendChild(document.createTextNode(text.slice(last)));
    return frag;
  };

  const t0 = (typeof performance !== "undefined" ? performance.now() : Date.now());

  /* ---------- один снимок данных на рендер ----------
     dv.pages() в Dataview строит DataArray, это дорого: раньше вызывался 4 раза.
     Теперь один раз, дальше фильтруем массив. */
  const pagesCache = window.__pagesSnapshot;
  const pagesFresh = pagesCache && Date.now() - pagesCache.at < 2000;
  const allPages = pagesFresh ? pagesCache.pages : [...dv.pages()];
  if (!pagesFresh) window.__pagesSnapshot = { at: Date.now(), pages: allPages };

  /* На холодном старте Dataview отдаёт 0 страниц: индекс ещё грузится.
     Ждём событие готовности и перерисовываем блок, иначе экран остаётся пустым. */
  if (allPages.length === 0 && app.vault.getMarkdownFiles().length > 0 && !window.__homeAwaitIndex) {
    window.__homeAwaitIndex = true;
    let finished = false;
    const wake = () => {
      if (finished) return;
      finished = true;
      window.__homeAwaitIndex = false;
      window.__pagesSnapshot = null;
      app.workspace.trigger("dataview:refresh-views");
    };
    const ref = app.metadataCache.on("dataview:index-ready", () => {
      stop();
      wake();
    });
    const poll = window.setInterval(() => {
      if (dv.pages().length > 0) {
        stop();
        wake();
      }
    }, 500);
    const stop = () => {
      window.clearInterval(poll);
      app.metadataCache.offref(ref);
    };
    window.setTimeout(() => {
      stop();
      wake();
    }, 15000);
  }

  const allFiles = app.vault.getMarkdownFiles();
  const basePages = allPages.filter((p) => String(p.file?.path || "").startsWith("base/"));
  /* ---------- дневники за 14 дней: настроение и привычки ---------- */
  const NOT_HABIT = new Set(["самоощущение", "желание действовать", "date", "сон", "здоровье"]);
  const BAD_WHEN_TRUE = new Set(["сигарета"]);

  const dailyFiles = new Map();
  for (const f of allFiles) {
    if (!f.path.startsWith("journal/daily/")) continue;
    const hit = /^(\d{4})-(\d{2})-(\d{2})$/.exec(f.basename);
    if (!hit) continue;
    const day = m(`${hit[1]}-${hit[2]}-${hit[3]}`, "YYYY-MM-DD", true);
    if (!day.isValid() || day.isBefore(from120) || day.isAfter(today)) continue;
    dailyFiles.set(f.basename, f);
  }

  const metaOf = (file) => (file ? app.metadataCache.getFileCache(file)?.frontmatter ?? {} : {});

  const dayInfo = (key) => {
    const day = m(key, "YYYY-MM-DD", true);
    const file = dailyFiles.get(key);
    const meta = metaOf(file);
    let mood = meta["самоощущение"];
    if (Array.isArray(mood)) mood = mood[0];
    const num = String(mood ?? "").trim() === "" ? NaN : Number(mood);
    return { key, day, file, meta, mood: Number.isFinite(num) ? num : null };
  };

  const lastDays = (n) => {
    const out = [];
    for (let i = n - 1; i >= 0; i--) out.push(dayInfo(today.clone().subtract(i, "days").format("YYYY-MM-DD")));
    return out;
  };

  const days = lastDays(14);
  const last7 = days.slice(7);

  /* ---------- общий движок статистики (journal/stats/engine.js) ---------- */
  let engineApi = null;
  let engineStats = null;
  try {
    const engineSource = await dv.io.load("journal/stats/engine.js");
    engineApi = new Function(engineSource)();
    engineStats = engineApi.collectSync(dv, { today: todayKey, pages: allPages });
    window.__homeEngine = engineApi;
  } catch (error) {
    console.warn("[home] статистический движок не загрузился", error);
  }

  // Пропущенные дневники за последние 14 дней (сегодня не считаем — его создаст daily-notes)
  const missingDays = [];
  for (let i = 1; i <= 14; i += 1) {
    const key = today.clone().subtract(i, "days").format("YYYY-MM-DD");
    if (!dailyFiles.has(key)) missingDays.push(key);
  }

  /* ---------- заполнение пропущенных дней ---------- */
  const MONTH_FOLDER = ["january", "february", "march", "april", "may", "june",
    "july", "august", "september", "october", "november", "december"];

  const notify = (msg, ms) => {
    try { new Notice(msg, ms); } catch (e) { console.log("[home]", msg); }
  };

  // Dataview обновляет блоки по debounce = refreshInterval (10 c). После своих
  // действий дёргаем его событие сразу, чтобы не ждать.
  // Dataview перерисовывает блок, только если его индекс уже увидел изменение,
  // поэтому стучимся несколько раз: сразу и с задержкой (лишние вызовы он игнорирует).
  const refreshHome = () => {
    if (window.__pagesSnapshot) window.__pagesSnapshot.at = 0;
    const ping = () => {
      try { app.workspace.trigger("dataview:refresh-views"); } catch (e) { /* нет Dataview */ }
    };
    ping();
    [400, 1200, 3000].forEach((ms) => setTimeout(() => {
      if (window.__pagesSnapshot) window.__pagesSnapshot.at = 0;
      ping();
    }, ms));
  };

  const ensureFolder = async (folder) => {
    const parts = String(folder).split("/").filter(Boolean);
    let current = "";
    for (const part of parts) {
      current = current ? current + "/" + part : part;
      if (!app.vault.getAbstractFileByPath(current)) await app.vault.createFolder(current);
    }
  };

  const injectMissed = (content, key) => {
    const eol = content.includes("\r\n") ? "\r\n" : "\n";
    const callout = [
      "> [!warning]- Пропущенный день",
      `> Заметка создана автоматически ${key}. Заполни задним числом: самоощущение, привычки, сон и записи.`,
      "",
      "",
    ].join(eol);
    const fm = content.match(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/);
    if (!fm) return callout + content;
    let head = content.slice(0, fm[0].length);
    if (!/[\r\n]$/.test(head)) head += eol;
    return head + eol + callout + content.slice(fm[0].length);
  };

  const createMissingNotes = async () => {
    const tplFile = app.vault.getAbstractFileByPath("utilities/templates/daily-note.md");
    const tpl = tplFile
      ? await app.vault.read(tplFile)
      : "---\ndate: {{date:YYYY-MM-DD}}\n---\n## Задачи на день\n\n# Санаалар\n";
    const created = [];
    for (const key of missingDays) {
      const d = m(key, "YYYY-MM-DD", true);
      const monthKey = key.slice(0, 7);
      let folder = "journal/daily";
      if (monthKey !== todayKey.slice(0, 7)) {
        const sibling = allFiles.find(
          (f) => f.basename.slice(0, 7) === monthKey && f.path.startsWith("journal/daily/")
        );
        folder = sibling
          ? sibling.path.slice(0, sibling.path.lastIndexOf("/"))
          : `journal/daily/${key.slice(0, 4)}/${String(d.month() + 1).padStart(2, "0")}_${MONTH_FOLDER[d.month()]}`;
        await ensureFolder(folder);
      }
      const path = folder + "/" + key + ".md";
      if (app.vault.getAbstractFileByPath(path)) continue;
      let content = tpl
        .replace(/\{\{\s*date(?::\s*([^}]+))?\s*\}\}/g, (_mt, f) => d.format((f || "YYYY-MM-DD").trim()))
        .replace(/\{\{\s*time(?::\s*([^}]+))?\s*\}\}/g, () => m().format("HH:mm"));
      content = injectMissed(content, key);
      await app.vault.create(path, content);
      created.push(key);
    }
    return created;
  };

  const fillGaps = async () => {
    try {
      if (typeof window.ompFillMissingDays === "function") {
        const created = await window.ompFillMissingDays({ mode: "auto", fillLeading: true });
        if (created && created.length) {
          notify(`Дозаполнено: ${created.join(", ")}`, 6000);
          return;
        }
        // скрипт ничего не создал — но по нашим данным пропуски есть, делаем сами
      }
    } catch (e) {
      console.error("[home] fill via script failed:", e);
    }
    try {
      const created = await createMissingNotes();
      notify(created.length ? `Создано: ${created.join(", ")}` : "Пропусков нет", 6000);
      if (created.length) refreshHome();
    } catch (e) {
      console.error("[home] createMissingNotes failed:", e);
      notify("Не смог создать: " + (e && e.message ? e.message : e));
    }
  };

  const habitFreq = new Map();
  for (const d of last7) {
    for (const [k, v] of Object.entries(d.meta)) {
      if (NOT_HABIT.has(k) || typeof v !== "boolean") continue;
      habitFreq.set(k, (habitFreq.get(k) ?? 0) + 1);
    }
  }
  const habitsFromMeta = [...habitFreq.entries()].sort((a, b) => b[1] - a[1]).map((x) => x[0]).slice(0, 6);
  const habits = (() => {
    if (!engineApi || !engineStats) return habitsFromMeta;
    const range = { from: today.clone().subtract(6, "days").format("YYYY-MM-DD"), to: todayKey };
    return engineApi
      .slice(engineStats, range)
      .habits.slice()
      .sort((a, b) => b.currentStreak - a.currentStreak || b.recorded - a.recorded)
      .slice(0, 6)
      .map((row) => row.name);
  })();

  /* ---------- задачи ---------- */
  const DUE = /📅\s*(\d{4}-\d{2}-\d{2})/;
  const SKIP = ["journal/stats/", "journal/calendar/", "utilities/", ".trash/"];
  const buckets = { overdue: [], today: [], tomorrow: [], week: [], later: [], bday: [] };
  let doneToday = 0;
  let doneWeek = 0;
  let plannedWeek = 0;
  const weekDone = new Array(7).fill(0); // закрыто по дням пн..вс
  const doneTodayItems = []; // что уже закрыто сегодня

  const cleanTask = (raw) => raw
    .replace(/🔁.*?(?=📅|✅|$)/u, " ")
    .replace(DUE, " ")
    .replace(/✅\s*\d{4}-\d{2}-\d{2}/u, " ")
    .replace(/[⏫🔼🔽⏬🔺]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();

  for (const page of allPages) {
    const path = page.file.path;
    if (SKIP.some((s) => path.startsWith(s))) continue;
    if (!path.includes("/")) continue;
    if (path.startsWith("journal/daily/2025")) continue;

    let i = -1;
    for (const t of page.file.tasks ?? []) {
      i += 1;
      const raw = String(t.text ?? "");
      const hit = DUE.exec(raw);
      const due = hit ? m(hit[1], "YYYY-MM-DD", true) : null;
      const dueOk = Boolean(due && due.isValid());
      const inWeek = dueOk && !due.isBefore(weekStart) && !due.isAfter(weekEnd);

      if (t.completed) {
        const iso = t.completion && typeof t.completion.toISODate === "function" ? t.completion.toISODate() : "";
        if (iso === todayKey) {
          doneToday += 1;
          const cleaned = cleanTask(raw);
          if (doneTodayItems.length < 8 && !doneTodayItems.some((x) => x.text === cleaned)) {
            doneTodayItems.push({ text: cleaned, path });
          }
        }
        if (inWeek) {
          doneWeek += 1;
          const at = Math.round((due.valueOf() - weekStart.valueOf()) / 86400000);
          if (at >= 0 && at < 7) weekDone[at] += 1;
        }
        continue;
      }
      if (t.status === "-") continue;
      if (!dueOk) continue;
      if (inWeek) plannedWeek += 1;

      const text = cleanTask(raw);

      const key = due.isBefore(today) ? "overdue"
        : due.isSame(today) ? "today"
        : due.isSame(tomorrow) ? "tomorrow"
        : !due.isAfter(weekEnd) ? "week"
        : /#задача\/день_рождения/.test(raw) ? "bday" : "later";
      if (key) buckets[key].push({ text, due, path, line: t.line ?? i });
    }
  }
  Object.values(buckets).forEach((list) => list.sort((a, b) => a.due.valueOf() - b.due.valueOf()));

  /* ---------- отметка выполнения ---------- */
  const toggle = async (item) => {
    const file = app.vault.getAbstractFileByPath(item.path);
    if (!file || item.line < 0) return false;
    const edit = (data) => {
      const eol = data.includes("\r\n") ? "\r\n" : "\n";
      const lines = data.split(/\r?\n/);
      const line = lines[item.line];
      if (typeof line !== "string" || !/^(\s*[-*+]\s+)\[ \]/.test(line)) return data;
      const done = line.replace(/^(\s*[-*+]\s+)\[ \]/, "$1[x]");
      lines[item.line] = /✅\s*\d{4}-\d{2}-\d{2}/.test(done) ? done : done + " ✅ " + todayKey;
      return lines.join(eol);
    };
    if (typeof app.vault.process === "function") await app.vault.process(file, edit);
    else await app.vault.modify(file, edit(await app.vault.read(file)));
    refreshHome();
    return true;
  };

  /* ---------- перенос просроченных ---------- */
  const reschedule = async (item, newKey) => {
    const file = app.vault.getAbstractFileByPath(item.path);
    if (!file || item.line < 0) return false;
    let ok = false;
    const apply = (data) => {
      const eol = data.includes("\r\n") ? "\r\n" : "\n";
      const lines = data.split(/\r?\n/);
      const line = lines[item.line];
      if (typeof line !== "string" || !/\u{1F4C5}\s*\d{4}-\d{2}-\d{2}/u.test(line)) return data;
      lines[item.line] = line.replace(/\u{1F4C5}\s*\d{4}-\d{2}-\d{2}/u, "\u{1F4C5} " + newKey);
      ok = true;
      return lines.join(eol);
    };
    if (typeof app.vault.process === "function") await app.vault.process(file, apply);
    else await app.vault.modify(file, apply(await app.vault.read(file)));
    return ok;
  };

  const moveOne = async (item, newKey, label, onMoved) => {
    const ok = await reschedule(item, newKey);
    notify(ok ? `Перенесено на ${label}` : "Не смог перенести: " + String(item.text).slice(0, 40), 2500);
    if (ok) { if (onMoved) onMoved(); refreshHome(); }
    return ok;
  };

  const moveAll = async (newKey, label) => {
    let n = 0;
    for (const item of buckets.overdue) {
      if (await reschedule(item, newKey)) n += 1;
    }
    notify(n ? `Перенесено на ${label}: ${n}` : "Просроченных нет", 4000);
    if (n) refreshHome();
    return n;
  };

  /* ---------- строки и карточки ---------- */
  const row = (item, showDue, showSource, acts, detail) => {
    const r = el("div", "home-row");
    const box = el("input");
    box.type = "checkbox";
    box.addEventListener("click", async () => {
      box.disabled = true;
      r.style.opacity = "0.45";
      const done = await toggle(item);
      if (!done) {
        box.disabled = false;
        box.checked = false;
        r.style.opacity = "";
        return;
      }
      r.style.display = "none";
      const card = r.closest ? r.closest(".home-card") : null;
      const chip = card && card.querySelector ? card.querySelector(".home-count") : null;
      if (chip) {
        const count = Number(chip.textContent);
        if (Number.isFinite(count)) chip.textContent = String(Math.max(0, count - 1));
      }
      const metaSpan = card && card.querySelector ? card.querySelector(".home-meta span") : null;
      const metaMatch = metaSpan ? /закрыто (\d+) из (\d+)/.exec(metaSpan.textContent) : null;
      if (metaMatch) {
        metaSpan.textContent = "закрыто " + (Number(metaMatch[1]) + 1) + " из " + metaMatch[2];
      }
    });
    r.appendChild(box);
    const txt = el("div", "txt");
    txt.appendChild(rich(item.text));
    if (showDue && item.due) txt.appendChild(el("span", "home-due", dueLabel(item.due)));
    if (showSource && item.path && (!todayFile || item.path !== todayFile.path)) {
      const src = el("span", "home-src", String(item.path).split("/").pop().replace(/\.md$/, ""));
      src.addEventListener("click", (ev) => {
        if (ev && ev.stopPropagation) ev.stopPropagation();
        open(item.path);
      });
      txt.appendChild(src);
    }
    r.appendChild(txt);
    if (detail) {
      r.classList.add("home-row-clickable");
      r.addEventListener("click", (ev) => {
        const target = ev.target;
        if (target && target.closest && target.closest("input, button, .home-src, .home-row-acts")) return;
        showTaskDetail(item, r);
      });
    }
    if (acts && acts.length) {
      const wrap = el("div", "home-row-acts");
      acts.forEach((a) => {
        const b = el("button", "home-row-act", a.label);
        if (a.title) b.title = a.title;
        b.addEventListener("click", async (ev) => {
          if (ev && ev.stopPropagation) ev.stopPropagation();
          b.disabled = true;
          let ok = false;
          try { ok = await a.fn(item, r); } catch (err) { console.error("[home]", err); }
          if (ok) r.style.display = "none";
          else b.disabled = false;
        });
        wrap.appendChild(b);
      });
      r.appendChild(wrap);
    }
    return r;
  };

  const INTERACTIVE_SELECTOR =
    "button, input, textarea, select, a, ".concat(
      ".home-row, .home-row-clickable, .home-recent-row, .home-stat-row, ",
      ".home-stat-link, .home-focus-chip, .home-focus-add, .home-focus-x, ",
      ".home-detail-row, .home-more, .home-src, .home-link"
    );

  const card = (title, opts = {}) => {
    const c = el("div", "home-card" + (opts.className ? " " + opts.className : ""));
    const head = el("div", "home-title");
    const name = el("b", null, title);
    head.appendChild(name);
    const right = el("span");
    if (opts.count != null) {
      const cnt = el("span", "home-count", String(opts.count));
      right.appendChild(cnt);
      c.countEl = cnt;
    }
    if (opts.action) right.appendChild(button(opts.action.label, opts.action.fn));
    if (opts.onOpen) {
      c.classList.add("clickable");
      name.title = "Открыть подробнее";
      const chev = el("span", "home-chev", "›");
      right.appendChild(chev);
      c.addEventListener("click", (ev) => {
        const target = ev.target;
        if (target && target.closest && target.closest(INTERACTIVE_SELECTOR)) return;
        opts.onOpen();
      });
    }
    head.appendChild(right);
    c.appendChild(head);
    return c;
  };

  const fill = (c, items, showDue, limit, emptyText, actsFor, detail) => {
    if (!items.length) return c.appendChild(el("div", "home-empty", emptyText));
    items.slice(0, limit).forEach((it) => c.appendChild(row(it, showDue, false, actsFor ? actsFor(it) : null, detail)));
    if (items.length > limit) {
      const more = el("div", "home-more", `…и ещё ${items.length - limit} — в панели`);
      more.addEventListener("click", () => open("journal/calendar/Панель задач"));
      c.appendChild(more);
    }
  };

  /* ---------- сегодняшний daily ---------- */
  const todayFile = dailyFiles.get(todayKey) ?? app.vault.getMarkdownFiles().find(
    (f) => f.basename === todayKey && f.path.startsWith("journal/daily/")
  );

  /* ---------- фокусы: неделя в Focus.md, месяц — в заметке месяца ---------- */
  const FOCUS_PATH = "journal/calendar/Focus.md";
  const FOCUS_WEEK = "## Фокус на неделю";
  const FOCUS_MONTH = "## Фокус";
  const currentMonthName = MONTH_NAMES[today.month()];
  const currentMonthPath = `journal/stats/${today.year()}/${String(today.month() + 1).padStart(2, "0")}_${currentMonthName}.md`;

  const readSection = async (path, heading) => {
    try {
      const lines = String(await dv.io.load(path)).split(/\r?\n/);
      const at = lines.findIndex((l) => l.trim() === heading);
      if (at < 0) return [];
      const items = [];
      for (let i = at + 1; i < lines.length && !/^#{1,6}\s/.test(lines[i]); i++) {
        const hit = /^\s*[-*+]\s+(.+)$/.exec(lines[i]);
        if (hit) items.push(hit[1].trim());
      }
      return items;
    } catch (e) { return []; }
  };

  const readFocus = async () => ({
    week: await readSection(FOCUS_PATH, FOCUS_WEEK),
    month: await readSection(currentMonthPath, FOCUS_MONTH),
  });

  const editFocus = async (path, heading, mutate) => {
    const file = app.vault.getAbstractFileByPath(path);
    if (!file) {
      new Notice("Нет файла " + path);
      return;
    }
    const apply = (data) => {
      const eol = data.includes("\r\n") ? "\r\n" : "\n";
      const lines = data.split(/\r?\n/);
      const at = lines.findIndex((l) => l.trim() === heading);
      if (at < 0) return data;
      let end = lines.length;
      for (let i = at + 1; i < lines.length; i++) {
        if (/^#{1,6}\s/.test(lines[i])) { end = i; break; }
      }
      const next = mutate(lines.slice(at + 1, end));
      lines.splice(at + 1, end - at - 1, ...next);
      return lines.join(eol);
    };
    if (typeof app.vault.process === "function") await app.vault.process(file, apply);
    else await app.vault.modify(file, apply(await app.vault.read(file)));
    refreshHome();
  };

  /* ---------- графики ---------- */
  const sparkline = (points) => {
    const known = points.filter((p) => p != null);
    if (!known.length) return null;
    const W = 300;
    const H = 54;
    const PX = 3;
    const PY = 5;
    const lo = 0;
    const hi = 100;
    const span = Math.max(1, hi - lo);
    const x = (i) => PX + (i * (W - 2 * PX)) / Math.max(1, points.length - 1);
    const y = (v) => H - PY - ((v - lo) / span) * (H - 2 * PY);
    const pts = [];
    points.forEach((v, i) => { if (v != null) pts.push([x(i), y(v)]); });
    const line = pts.map((p) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(" ");
    const area = [[pts[0][0], H - PY], ...pts, [pts[pts.length - 1][0], H - PY]]
      .map((p) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(" ");
    const last = pts[pts.length - 1];
    // Горизонтальные линии на уровне max / середины / min — чтобы читалась шкала
    const grid = [hi, Math.round((hi + lo) / 2), lo]
      .map((v) => `<line x1="0" y1="${y(v).toFixed(1)}" x2="${W}" y2="${y(v).toFixed(1)}" stroke="currentColor" stroke-width="1" vector-effect="non-scaling-stroke" opacity="0.14"/>`)
      .join("");
    // Точки не рисуем: график растягивается по ширине, круги стали бы эллипсами.
    const guide = `<line x1="${last[0].toFixed(1)}" y1="${last[1].toFixed(1)}" x2="${last[0].toFixed(1)}" y2="${H - PY}" stroke="var(--text-accent)" stroke-width="1" stroke-dasharray="2 3" opacity="0.45" vector-effect="non-scaling-stroke"/>`;
    return {
      lo,
      hi,
      html: `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">
      ${grid}
      <polygon points="${area}" fill="var(--text-accent)" opacity="0.13"/>
      <polyline points="${line}" fill="none" stroke="var(--text-accent)" stroke-width="1.6" vector-effect="non-scaling-stroke" stroke-linejoin="round" stroke-linecap="round"/>
      ${guide}
    </svg>`,
    };
  };

  /* ---------- окно подробностей ---------- */
  const clearNode = (node) => {
    while (node.firstChild) node.removeChild(node.firstChild);
  };

  const overlayOpen = (title, build) => {
    if (document.querySelector) {
      const old = document.querySelector(".home-overlay");
      if (old) old.remove();
    }
    const overlay = el("div", "home-overlay");
    const panel = el("div", "home-overlay-panel");
    const head = el("div", "home-overlay-head");
    head.appendChild(el("b", null, title));
    const closeBtn = el("span", "home-overlay-close", "×");
    head.appendChild(closeBtn);
    panel.appendChild(head);
    const body = el("div", "home-overlay-body");
    panel.appendChild(body);
    overlay.appendChild(panel);
    document.body.appendChild(overlay);

    const onKey = (ev) => { if (ev.key === "Escape") close(); };
    const close = () => {
      document.removeEventListener("keydown", onKey);
      overlay.remove();
    };
    closeBtn.addEventListener("click", close);
    overlay.addEventListener("click", (ev) => { if (ev.target === overlay) close(); });
    document.addEventListener("keydown", onKey);
    build(body, close);
    return close;
  };

  const showTaskDetail = (item, rowEl) => {
    overlayOpen("Задача", (body, close) => {
      const text = el("div", "home-detail-task");
      text.appendChild(rich(item.text));
      body.appendChild(text);

      const meta = el("div", "home-detail-meta");
      meta.appendChild(
        el("span", null, item.due ? dueLabel(item.due) + " · " + item.due.format("YYYY-MM-DD") : "без даты")
      );
      if (item.path) {
        const src = el("span", "home-detail-src", String(item.path));
        src.addEventListener("click", () => {
          close();
          open(item.path);
        });
        meta.appendChild(src);
      }
      body.appendChild(meta);

      const acts = el("div", "home-detail-acts");
      const act = (label, fn) => {
        const b = el("button", "home-btn", label);
        b.addEventListener("click", async () => {
          b.disabled = true;
          try {
            await fn();
          } catch (err) {
            console.error("[home]", err);
            b.disabled = false;
          }
        });
        acts.appendChild(b);
      };
      act("открыть заметку", () => {
        close();
        open(item.path);
      });
      act("сегодня", async () => {
        const moved = await reschedule(item, todayKey);
        if (!moved) return;
        close();
        if (rowEl) rowEl.style.display = "none";
        refreshHome();
      });
      act("завтра", async () => {
        const moved = await reschedule(item, tomorrow.format("YYYY-MM-DD"));
        if (!moved) return;
        close();
        if (rowEl) rowEl.style.display = "none";
        refreshHome();
      });
      act("готово", async () => {
        close();
        if (rowEl) rowEl.style.display = "none";
        await toggle(item);
      });
      body.appendChild(acts);
    });
  };

  const promptText = (title, placeholder, onSubmit) => {
    overlayOpen(title, (body, close) => {
      const input = el("input", "home-prompt-input");
      input.type = "text";
      input.placeholder = placeholder || "";
      const submit = el("button", "home-btn", "добавить");
      const row = el("div", "home-prompt-actions");
      row.appendChild(submit);
      body.appendChild(input);
      body.appendChild(row);
      const send = async () => {
        const text = String(input.value || "").trim();
        if (!text) return;
        submit.disabled = true;
        try {
          await onSubmit(text);
          close();
        } catch (err) {
          console.error("[home]", err);
          submit.disabled = false;
        }
      };
      submit.addEventListener("click", send);
      input.addEventListener("keydown", (ev) => {
        if (ev.key === "Enter") send();
        if (ev.key === "Escape") close();
      });
      input.focus?.();
    });
  };

  const ensureTodayDaily = async () => {
    if (todayFile) return todayFile;
    const tplFile = app.vault.getAbstractFileByPath("utilities/templates/daily-note.md");
    const tpl = tplFile
      ? await app.vault.read(tplFile)
      : "---\ndate: {{date:YYYY-MM-DD}}\n---\n## Задачи на день\n\n# Санаалар\n";
    const monthKey = todayKey.slice(0, 7);
    let folder = "journal/daily";
    const sibling = allFiles.find(
      (f) => f.basename.slice(0, 7) === monthKey && f.path.startsWith("journal/daily/")
    );
    if (sibling) {
      folder = sibling.path.slice(0, sibling.path.lastIndexOf("/"));
    } else if (monthKey !== todayKey.slice(0, 7) || !app.vault.getAbstractFileByPath(folder)) {
      folder = "journal/daily";
    }
    const path = folder + "/" + todayKey + ".md";
    const content = tpl
      .replace(/\{\{\s*date(?::\s*([^}]+))?\s*\}\}/g, (_mt, f) => today.format((f || "YYYY-MM-DD").trim()))
      .replace(/\{\{\s*time(?::\s*([^}]+))?\s*\}\}/g, () => m().format("HH:mm"));
    await ensureFolder(folder);
    return await app.vault.create(path, content);
  };

  const addMemoryEvent = async (text) => {
    const file = await ensureTodayDaily();
    const edit = (data) => {
      const eol = data.includes("\r\n") ? "\r\n" : "\n";
      const lines = data.split(/\r?\n/);
      const bullet = "- " + text;
      const labelIdx = lines.findIndex((l) => /^\*\*Яркие события:\*\*/.test(String(l).trim()));
      if (labelIdx < 0) {
        lines.push("", "**Яркие события:**", bullet);
        return lines.join(eol);
      }
      let end = labelIdx + 1;
      while (end < lines.length) {
        const line = lines[end];
        if (line.trim() === "") break;
        if (/^#{1,6}\s/.test(line)) break;
        if (/^\*\*/.test(line.trim())) break;
        end += 1;
      }
      for (let i = labelIdx + 1; i < end; i += 1) {
        if (/^\s*[-*+]\s*$/.test(lines[i])) {
          lines[i] = bullet;
          return lines.join(eol);
        }
      }
      let pos = end;
      while (pos > labelIdx + 1 && lines[pos - 1].trim() === "") pos -= 1;
      lines.splice(pos, 0, bullet);
      return lines.join(eol);
    };
    if (typeof app.vault.process === "function") await app.vault.process(file, edit);
    else await app.vault.modify(file, edit(await app.vault.read(file)));
    refreshHome();
  };

  const moodColor = (v) =>
    v == null ? "var(--text-faint)" : v < 30 ? "var(--color-red)" : v < 60 ? "var(--text-accent)" : "var(--color-green)";

  const showMoodDetail = () => {
    overlayOpen("Настроение", (body, close) => {
      const tabs = el("div", "home-overlay-tabs");
      const area = el("div");
      body.appendChild(tabs);
      body.appendChild(area);

      const draw = (n) => {
        clearNode(area);
        const info = lastDays(n);
        const vals = info.map((d) => d.mood);
        const known = vals.filter((v) => v != null);
        const chart = sparkline(vals);

        const chartBox = el("div", "home-detail-chart");
        const yCol = el("div", "home-chart-y");
        if (chart) [chart.hi, Math.round((chart.hi + chart.lo) / 2), chart.lo].forEach((v) => yCol.appendChild(el("span", null, `${v}%`)));
        const spark = el("div", "home-spark");
        if (chart) spark.innerHTML = chart.html;
        else spark.appendChild(el("div", "home-empty", "нет данных за период"));
        chartBox.appendChild(yCol);
        chartBox.appendChild(spark);
        area.appendChild(chartBox);

        const stats = el("div", "home-stats");
        if (known.length) {
          const avg = Math.round(known.reduce((a, b) => a + b, 0) / known.length);
          stats.appendChild(el("span", null, `среднее ${avg}%`));
          stats.appendChild(el("span", null, `мин ${Math.min(...known)}%`));
          stats.appendChild(el("span", null, `макс ${Math.max(...known)}%`));
          stats.appendChild(el("span", null, `записей ${known.length} из ${n}`));
        } else {
          stats.appendChild(el("span", null, "нет отметок"));
        }
        area.appendChild(stats);

        const list = el("div", "home-detail-list");
        info.slice(-14).reverse().forEach((d) => {
          const row = el("div", "home-detail-row" + (d.file ? " clickable" : ""));
          row.appendChild(el("span", "home-detail-date", `${d.day.date()} ${MON[d.day.month()]}`));
          const bar = el("div", "home-detail-bar");
          const fill = el("div");
          fill.style.width = `${Math.max(2, d.mood ?? 0)}%`;
          fill.style.background = moodColor(d.mood);
          bar.appendChild(fill);
          row.appendChild(bar);
          row.appendChild(el("span", "home-detail-val", d.mood == null ? "—" : `${d.mood}%`));
          if (d.file) row.addEventListener("click", () => { close(); open(d.file.path); });
          list.appendChild(row);
        });
        area.appendChild(list);
      };

      [[14, "14 дней"], [30, "30 дней"], [90, "90 дней"]].forEach(([n, label]) => {
        const b = el("span", "home-overlay-tab" + (n === 30 ? " active" : ""), label);
        b.addEventListener("click", () => {
          Array.prototype.forEach.call(tabs.childNodes, (x) => { if (x.classList) x.classList.remove("active"); });
          if (b.classList) b.classList.add("active");
          draw(n);
        });
        tabs.appendChild(b);
      });
      draw(30);
    });
  };

  const showHabitsDetail = () => {
    overlayOpen("Привычки · 30 дней", (body) => {
      const info = lastDays(30);
      const names = [];
      for (const d of info) {
        for (const [k, v] of Object.entries(d.meta)) {
          if (NOT_HABIT.has(k) || typeof v !== "boolean") continue;
          if (!names.includes(k)) names.push(k);
        }
      }
      if (!names.length) {
        body.appendChild(el("div", "home-empty", "нет данных за 30 дней"));
        return;
      }
      const grid = el("div", "home-detail-habits");
      const cols = `96px repeat(${info.length}, minmax(0, 1fr)) 40px`;
      if (grid.style) grid.style.gridTemplateColumns = cols;

      grid.appendChild(el("span", "home-detail-hname", ""));
      info.forEach((d, i) => grid.appendChild(el("span", "home-detail-day", i % 5 === 0 ? String(d.day.date()) : "")));
      grid.appendChild(el("span", "home-detail-hval", ""));

      names.forEach((name) => {
        grid.appendChild(el("span", "home-detail-hname", name));
        let good = 0;
        let rec = 0;
        info.forEach((d) => {
          const v = d.meta[name];
          const cell = el("span", "home-cell");
          if (typeof v === "boolean") {
            rec += 1;
            const isGood = BAD_WHEN_TRUE.has(name) ? !v : v;
            if (isGood) good += 1;
            if (cell.classList) cell.classList.add(isGood ? "ok" : "bad");
          } else if (cell.classList) {
            cell.classList.add("unk");
          }
          if (d.file) {
            if (cell.classList) cell.classList.add("clickable");
            cell.addEventListener("click", () => open(d.file.path));
          }
          grid.appendChild(cell);
        });
        grid.appendChild(el("span", "home-detail-hval", rec ? `${Math.round((good / rec) * 100)}%` : "—"));
      });
      body.appendChild(grid);
      body.appendChild(el("div", "home-meta", "процент — доля хороших дней среди записанных · клик по клетке открывает день"));
    });
  };

  /* ================= КАРТОЧКИ ================= */

  const addTomorrowTask = () => {
    if (!app.commands.executeCommandById("quickadd:choice:qa-new-task-tomorrow-0001")) {
      new Notice("QuickAdd не нашёл «Задача на завтра».");
    }
  };

  const icon = (name) => {
    const span = el("span", "home-icon");
    try { require("obsidian").setIcon(span, name); } catch (e) { /* тема без иконки */ }
    return span;
  };

  /* ---------- темы дашборда ---------- */
  const THEMES = [
    ["atlas", "Atlas", "как сейчас: тёмная, с фото на входе"],
    ["nocturne", "Nocturne", "тёмно-синяя, мягкие скругления, синий акцент"],
    ["light", "Light", "светлая: белые карточки, тонкие границы"],
    ["neon", "Terminal", "чёрная с неоном, моноширинный шрифт"],
    ["strait", "Strait", "графит с оранжевым, острые углы"],
    ["overseer", "Overseer", "светлая, тонкие линии, чёрный акцент"],
    ["overseer-dark", "Overseer Dark", "тёмная версия того же стиля: графит, тонкие линии"],
    ["mercury", "Mercury", "светлая премиум: белые карточки, синий акцент, воздух"],
    ["emerald", "Emerald", "тёмная стеклянная: графит и изумрудное свечение"],
  ];
  let currentTheme = "atlas";
  try { currentTheme = window.localStorage.getItem("home-theme") || "atlas"; } catch (e) { /* без хранилища */ }
  const applyTheme = (key) => {
    currentTheme = key;
    try { window.localStorage.setItem("home-theme", key); } catch (e) { /* без хранилища */ }
    try { if (document.body && document.body.setAttribute) document.body.setAttribute("data-home-theme", key); } catch (e) { /* без body */ }
  };
  applyTheme(currentTheme);

  const showThemePicker = () => {
    overlayOpen("Тема дашборда", (body, close) => {
      const list = el("div", "home-theme-list");
      THEMES.forEach(([key, name, desc]) => {
        const row = el("div", "home-theme-row" + (key === currentTheme ? " active" : ""));
        row.appendChild(el("div", "home-theme-swatch theme-" + key));
        const meta = el("div", "home-theme-meta");
        meta.appendChild(el("b", null, name));
        meta.appendChild(el("div", "home-theme-desc", desc));
        row.appendChild(meta);
        row.addEventListener("click", () => {
          applyTheme(key);
          Array.prototype.forEach.call(list.childNodes, (x) => { if (x.classList) x.classList.remove("active"); });
          if (row.classList) row.classList.add("active");
        });
        list.appendChild(row);
      });
      body.appendChild(list);
      body.appendChild(el("div", "home-theme-hint", "Выбор запоминается и применяется сразу. Вернуть как в Obsidian — тема Atlas."));
    });
  };

  const nowHour = new Date().getHours();
  const greeting = nowHour < 5 ? "Доброй ночи" : nowHour < 12 ? "Доброе утро" : nowHour < 18 ? "Добрый день" : "Добрый вечер";
  const dateLine = new Date().toLocaleDateString("ru-RU", { weekday: "long", month: "long", day: "numeric" });

  const hero = el("header", "home-hero");
  const heroImage = app.vault.getAbstractFileByPath("files/home-atlas-hero.webp");
  if (heroImage) {
    hero.classList.add("has-bg");
    try {
      hero.style.backgroundImage = `url("${app.vault.adapter.getResourcePath(heroImage.path)}")`;
    } catch (e) { /* без картинки остаётся обычный hero */ }
  }
  hero.appendChild(el("div", "home-eyebrow", dateLine));
  hero.appendChild(el("h1", "home-greet", greeting + "."));
  const heroSub = el("div", "home-hero-sub");
  const plural = (n, one, few, many) => {
    const mod10 = n % 10;
    const mod100 = n % 100;
    if (mod10 === 1 && mod100 !== 11) return one;
    if (mod10 >= 2 && mod10 <= 4 && !(mod100 >= 12 && mod100 <= 14)) return few;
    return many;
  };
  const taskWord = (n) => plural(n, "задача", "задачи", "задач");
  const todayCount = buckets.today.length;
  heroSub.appendChild(el("span", null, `${todayCount} ${taskWord(todayCount)} сегодня`));
  const currentMood = days[days.length - 1].mood;
  if (currentMood != null) heroSub.appendChild(el("span", null, `настроение ${currentMood}`));
  if (buckets.overdue.length) heroSub.appendChild(el("span", "home-warn", `просрочено ${buckets.overdue.length}`));
  hero.appendChild(heroSub);
  root.appendChild(hero);

  const capture = el("div", "home-capture");
  capture.appendChild(button("+ задача", () => {
    if (!app.commands.executeCommandById("quickadd:choice:qa-quick-task-0001")) {
      new Notice("QuickAdd не нашёл «Быстрая задача».");
    }
  }));
  capture.appendChild(button("+ событие", () => {
    promptText("Яркое событие", "что запомнилось?", async (text) => {
      await addMemoryEvent(text);
      notify("Событие добавлено", 2000);
    });
  }));
  capture.appendChild(button(todayFile ? "→ daily" : "+ daily", () => {
    if (todayFile) open(todayFile.path);
    else app.commands.executeCommandById("daily-notes");
  }));
  capture.appendChild(button("🎨 тема", showThemePicker));
  hero.appendChild(capture);

  const main = el("div", "home-main");
  const colL = el("div", "home-col home-col-main");
  const colR = el("div", "home-col home-col-side");
  main.appendChild(colL);
  main.appendChild(colR);
  root.appendChild(main);

  const overview = card("Обзор", { className: "home-overview" });
  const overviewStats = el("div", "home-overview-stats");
  // Считаем всё хранилище, а не только base: раньше в «Обзоре» стояло 146,
  // хотя заметок 669 — цифра читалась как «мало».
  const allNoteCount = allPages.length;
  const dailyNoteCount = allPages.filter((p) => String(p.file?.path || "").startsWith("journal/daily/")).length;
  const openTaskCount = Object.values(buckets).reduce((n, list) => n + list.length, 0);
  [
    [allNoteCount, plural(allNoteCount, "заметка в хранилище", "заметки в хранилище", "заметок в хранилище")],
    [dailyNoteCount, plural(dailyNoteCount, "день в дневнике", "дня в дневнике", "дней в дневнике")],
    [openTaskCount, plural(openTaskCount, "задача с датой", "задачи с датой", "задач с датой")],
    [habitFreq.size, plural(habitFreq.size, "привычка за 7 дней", "привычки за 7 дней", "привычек за 7 дней")],
  ].forEach(([num, label]) => {
    const s = el("div", "home-overview-stat");
    s.appendChild(el("div", "home-overview-num", String(num)));
    s.appendChild(el("div", "home-overview-label", label));
    overviewStats.appendChild(s);
  });
  overview.appendChild(overviewStats);
  colR.appendChild(overview);

  const isRecentNote = (path) => path.endsWith(".md")
    && path.startsWith("base/")
    && !path.startsWith("base/inbox/")
    && !path.split("/").pop().startsWith("00_");
  let recentPaths = (app.workspace.getLastOpenFiles?.() || [])
    .filter(isRecentNote)
    .slice(0, 5);
  const seenRecent = new Set(recentPaths);
  const fallbackRecent = basePages
    .filter((p) => p.file?.path && isRecentNote(p.file.path) && !seenRecent.has(p.file.path))
    .sort((a, b) => (b.file.mtime?.toMillis?.() ?? 0) - (a.file.mtime?.toMillis?.() ?? 0))
    .map((p) => p.file.path);
  recentPaths = [...recentPaths, ...fallbackRecent].slice(0, 5);
  if (recentPaths.length) {
    const recent = card("Вернуться к", { className: "home-recent" });
    const recentList = el("div", "home-recent-list");
    recentPaths.forEach((path) => {
      const row = el("div", "home-recent-row");
      row.appendChild(icon("corner-up-left"));
      const body = el("div", "home-recent-body");
      body.appendChild(el("div", "home-recent-title", path.split("/").pop().replace(/\.md$/, "")));
      body.appendChild(el("div", "home-recent-meta", path.split("/").slice(0, -1).join("/") || "vault"));
      row.appendChild(body);
      const arrow = icon("arrow-up-right");
      arrow.classList.add("home-recent-arrow");
      row.appendChild(arrow);
      row.addEventListener("click", () => open(path));
      recentList.appendChild(row);
    });
    recent.appendChild(recentList);
    colR.appendChild(recent);
  }

  // Просрочено — отдельная сигнальная полоса, только когда есть задачи
  if (buckets.overdue.length) {
    let left = buckets.overdue.length;
    const onMoved = () => {
      left -= 1;
      if (over.countEl) over.countEl.textContent = String(Math.max(0, left));
      if (left <= 0) over.style.display = "none";
    };
    const over = card("Просрочено", {
      className: "home-overdue",
      count: buckets.overdue.length,
      onOpen: () => open("journal/calendar/Панель задач"),
      action: {
        label: "все → сегодня",
        fn: async () => {
          const n = await moveAll(today.format("YYYY-MM-DD"), "сегодня");
          if (n) {
            if (over.countEl) over.countEl.textContent = "0";
            over.style.display = "none";
          }
        },
      },
    });
    fill(over, buckets.overdue, true, 6, "чисто", (it) => [
      { label: "сегодня", title: "перенести на сегодня", fn: (_item, rowEl) => moveOne(it, today.format("YYYY-MM-DD"), "сегодня", () => { if (rowEl) rowEl.style.display = "none"; onMoved(); }) },
      { label: "завтра", title: "перенести на завтра", fn: (_item, rowEl) => moveOne(it, tomorrow.format("YYYY-MM-DD"), "завтра", () => { if (rowEl) rowEl.style.display = "none"; onMoved(); }) },
    ]);
    colL.appendChild(over);
  }

  // Сегодня — главный блок: контекст и фокусы слева, задачи справа
  const todayCard = card("Сегодня", {
    className: "home-today",
    action: {
      label: todayFile ? "→ daily" : "+ daily",
      fn: () => {
        if (todayFile) open(todayFile.path);
        else app.commands.executeCommandById("daily-notes");
      },
    },
  });
  const todayBody = el("div", "home-today-body");
  const todayMain = el("div", "home-today-main");
  const todayTasks = el("div", "home-today-tasks");
  todayBody.appendChild(todayTasks);
  todayBody.appendChild(todayMain);
  todayCard.appendChild(todayBody);

  const totalToday = doneToday + buckets.today.length;
  const meta = el("div", "home-meta");
  if (totalToday) meta.appendChild(el("span", null, `закрыто ${doneToday} из ${totalToday}`));
  todayTasks.appendChild(meta);

  if (missingDays.length) {
    const warn = el("div", "home-missing");
    const names = missingDays
      .slice(0, 4)
      .map((k) => {
        const parts = k.split("-");
        return `${Number(parts[2])} ${MON[Number(parts[1]) - 1]}`;
      })
      .join(", ");
    warn.appendChild(el("span", null, `пропущено ${missingDays.length}: ${names}${missingDays.length > 4 ? "…" : ""}`));
    warn.appendChild(button("заполнить", fillGaps));
    todayTasks.appendChild(warn);
  }

  const focuses = await readFocus();
  const focusBlock = (title, path, heading, items) => {
    const wrap = el("div", "home-focus");
    const head = el("div", "home-focus-head");
    head.appendChild(el("span", "home-focus-title", title));
    const add = el("span", "home-focus-add", "+ фокус");
    head.appendChild(add);
    wrap.appendChild(head);

    const chips = el("div", "home-chips");
    if (!items.length) chips.appendChild(el("span", "home-empty", "пока пусто"));
    items.forEach((text) => {
      const chip = el("span", "home-focus-chip", text);
      const x = el("span", "home-focus-x", "×");
      x.setAttribute?.("title", "Убрать фокус");
      x.addEventListener("click", async (ev) => {
        ev.stopPropagation();
        chip.style.opacity = "0.4";
        await editFocus(path, heading, (sec) => sec.filter((line) => line.trim() !== `- ${text}`));
        new Notice("Фокус убран: " + text, 1500);
      });
      chip.appendChild(x);
      chips.appendChild(chip);
    });
    wrap.appendChild(chips);

    add.addEventListener("click", () => {
      const existing = wrap.querySelector ? wrap.querySelector(".home-focus-input") : null;
      if (existing) { existing.focus?.(); return; }
      const input = el("input", "home-focus-input");
      input.type = "text";
      input.placeholder = "новый фокус… Enter";
      input.addEventListener("keydown", async (ev) => {
        if (ev.key === "Escape") { input.remove?.(); return; }
        if (ev.key !== "Enter") return;
        const text = input.value.trim();
        if (!text) return;
        await editFocus(path, heading, (sec) => {
          const next = [...sec];
          while (next.length && next[next.length - 1].trim() === "") next.pop();
          return [...next, `- ${text}`];
        });
        new Notice("Фокус добавлен: " + text, 1500);
        input.value = "";
      });
      wrap.appendChild(input);
      input.focus?.();
    });

    return wrap;
  };

  todayMain.appendChild(focusBlock("фокус недели", FOCUS_PATH, FOCUS_WEEK, focuses.week));
  todayMain.appendChild(focusBlock("фокус месяца", currentMonthPath, FOCUS_MONTH, focuses.month));
  const monthReview = el("div", "home-meta home-month-review");
  monthReview.appendChild(el("span", null, "итоги месяца:"));
  monthReview.appendChild(textLink(currentMonthName.toLowerCase(), "home-stat-link", () => {
    open(app.vault.getAbstractFileByPath(currentMonthPath) ? currentMonthPath : "journal/stats/00_Итоги года");
  }));
  todayMain.appendChild(monthReview);

  if (!buckets.today.length) {
    todayTasks.appendChild(el("div", "home-empty", "на сегодня задач нет"));
  } else {
    buckets.today.forEach((it) => todayTasks.appendChild(row(it, false, true, null, true)));
  }

  if (doneTodayItems.length) {
    const doneWrap = el("div", "home-done");
    doneWrap.appendChild(el("div", "home-done-title", `сделано сегодня · ${doneTodayItems.length}`));
    doneTodayItems.slice(0, 6).forEach((it) => {
      const r = el("div", "home-row home-row-done");
      const txt = el("div", "txt");
      txt.appendChild(rich(it.text));
      r.appendChild(txt);
      doneWrap.appendChild(r);
    });
    if (doneTodayItems.length > 6) {
      doneWrap.appendChild(el("div", "home-more", `…и ещё ${doneTodayItems.length - 6}`));
    }
    todayTasks.appendChild(doneWrap);
  }
  colL.appendChild(todayCard);

  // Прогресс недели — компаньон главного блока
  const totalWeek = doneWeek + plannedWeek;
  const pct = totalWeek ? Math.round((doneWeek / totalWeek) * 100) : 0;
  const prog = card("Прогресс недели", { className: "home-progress", count: totalWeek ? `${pct}%` : null, onOpen: () => open("journal/calendar/Панель задач") });
  const bar = el("div", "home-bar");
  const barFill = el("div");
  barFill.style.width = `${pct}%`;
  bar.appendChild(barFill);
  prog.appendChild(bar);
  const progStats = el("div", "home-stats");
  progStats.appendChild(el("span", null, `закрыто ${doneWeek} из ${totalWeek}`));
  progStats.appendChild(el("span", null, `осталось ${plannedWeek}`));
  if (doneToday) progStats.appendChild(el("span", null, `сегодня ${doneToday}`));
  prog.appendChild(progStats);

  const maxDay = Math.max(1, ...weekDone);
  const mini = el("div", "home-mini");
  for (let i = 0; i < 7; i++) {
    const day = weekStart.clone().add(i, "day");
    const col = el("div", "home-mini-col" + (day.isSame(today) ? " today" : ""));
    col.appendChild(el("span", "home-mini-n", weekDone[i] ? String(weekDone[i]) : ""));
    const bar = el("div", "home-mini-b");
    bar.style.height = `${Math.round((weekDone[i] / maxDay) * 32) + 2}px`;
    col.appendChild(bar);
    col.appendChild(el("span", "home-mini-d", WD[day.isoWeekday() - 1]));
    mini.appendChild(col);
  }
  prog.appendChild(mini);
  prog.appendChild(el("div", "home-meta", `неделя ${weekStart.date()}–${weekEnd.date()} ${MON[weekEnd.month()]}`));
  colR.appendChild(prog);

  // Ближайшие задачи: пустые карточки не создают лишние ячейки
  const upcoming = el("div", "home-upcoming");
  if (buckets.tomorrow.length) {
    const tom = card("Завтра", {
      className: "home-tomorrow",
      count: buckets.tomorrow.length,
      onOpen: () => open("journal/calendar/Панель задач"),
      action: { label: "+", fn: addTomorrowTask },
    });
    fill(tom, buckets.tomorrow, true, 5, "свободно", null, true);
    upcoming.appendChild(tom);
  }
  const laterUpcoming = buckets.week
    .concat(buckets.later)
    .sort((a, b) => a.due.valueOf() - b.due.valueOf());
  if (laterUpcoming.length) {
    const laterCard = card("Позже", { className: "home-later", count: laterUpcoming.length, onOpen: () => open("journal/calendar/Панель задач") });
    fill(laterCard, laterUpcoming, true, 5, "ничего не запланировано", null, true);
    upcoming.appendChild(laterCard);
  }
  if (buckets.bday.length) {
    const bday = card("Днюхи", { className: "home-bday", count: buckets.bday.length, onOpen: () => open("journal/tasks/kanban/Днюхи") });
    fill(bday, buckets.bday, true, 3, "нет");
    upcoming.appendChild(bday);
  }
  if (upcoming.children.length) colL.appendChild(upcoming);

  // Настроение
  const moodCard = card("Настроение · 14 дней", { className: "home-mood", onOpen: showMoodDetail });
  const moods = (() => {
    if (!engineStats) return days.map((d) => d.mood);
    return days.map((d) => {
      const engineDay = engineStats.dayIndex.get(d.key);
      return engineDay ? engineDay.mood : null;
    });
  })();
  const knownMood = moods.filter((v) => v != null);
  const chart = sparkline(moods);

  const moodChart = el("div", "home-chart");
  const yAxis = el("div", "home-chart-y");
  if (chart) {
    [chart.hi, Math.round((chart.hi + chart.lo) / 2), chart.lo].forEach((v) => {
      yAxis.appendChild(el("span", null, `${v}%`));
    });
  }
  const sparkHost = el("div", "home-spark");
  if (chart) sparkHost.innerHTML = chart.html;
  else sparkHost.appendChild(el("div", "home-empty", "нет данных за 14 дней"));
  moodChart.appendChild(yAxis);
  moodChart.appendChild(sparkHost);
  moodCard.appendChild(moodChart);

  const axis = el("div", "home-axis");
  axis.appendChild(el("span", null, `${days[0].day.date()} ${MON[days[0].day.month()]}`));
  axis.appendChild(el("span", null, `${today.date()} ${MON[today.month()]}`));
  moodCard.appendChild(axis);
  const moodStats = el("div", "home-stats");
  if (knownMood.length) {
    const avg = Math.round(knownMood.reduce((a, b) => a + b, 0) / knownMood.length);
    moodStats.appendChild(el("span", null, `среднее ${avg}`));
    moodStats.appendChild(el("span", null, `мин ${Math.min(...knownMood)}`));
    moodStats.appendChild(el("span", null, `макс ${Math.max(...knownMood)}`));
    const prev = days.slice(0, 7).map((d) => d.mood).filter((v) => v != null);
    const cur = last7.map((d) => d.mood).filter((v) => v != null);
    if (prev.length && cur.length) {
      const a = prev.reduce((x, y) => x + y, 0) / prev.length;
      const b = cur.reduce((x, y) => x + y, 0) / cur.length;
      const delta = Math.round(b - a);
      if (delta !== 0) moodStats.appendChild(el("span", null, `${delta > 0 ? "↑" : "↓"} ${Math.abs(delta)} за неделю`));
    }
  } else {
    moodStats.appendChild(el("span", null, "нет отметок"));
  }
  moodCard.appendChild(moodStats);
  colL.appendChild(moodCard);

  // Привычки
  const hab = card("Привычки · 7 дней", { className: "home-habits-card", onOpen: showHabitsDetail });
  if (!habits.length) {
    hab.appendChild(el("div", "home-empty", "в дневниках нет привычек за неделю"));
  } else {
    const grid = el("div", "home-habits");
    const head = el("div", "home-habit home-habit-head");
    head.appendChild(el("span", "home-habit-name", ""));
    const headDays = el("div", "home-habit-days");
    last7.forEach((d) => headDays.appendChild(el("span", "home-cell", WD[d.day.isoWeekday() - 1])));
    head.appendChild(headDays);
    grid.appendChild(head);
    habits.forEach((name) => {
      const r = el("div", "home-habit");
      r.appendChild(el("span", "home-habit-name", name));
      const daysWrap = el("div", "home-habit-days");
      last7.forEach((d) => {
        const v = d.meta[name];
        let cls = "home-cell";
        if (typeof v === "boolean") {
          const good = BAD_WHEN_TRUE.has(name) ? !v : v;
          cls += good ? " ok" : " bad";
        } else {
          cls += " unk";
        }
        daysWrap.appendChild(el("span", cls));
      });
      r.appendChild(daysWrap);
      grid.appendChild(r);
    });
    hab.appendChild(grid);
  }
  colL.appendChild(hab);

  // Быстрый доступ: учёба и входящие в одном блоке
  const extra = card("Быстрый доступ", { className: "home-extra" });
  const extraGrid = el("div", "home-extra-grid");
  const studyBlock = el("div", "home-extra-block");
  studyBlock.appendChild(el("div", "home-extra-title", "Учёба"));
  const studyRow = el("div", "home-row");
  const studyTxt = el("div", "txt");
  studyTxt.appendChild(rich("10–15 минут · [[base/Вьетнамский|колода]]"));
  studyRow.appendChild(studyTxt);
  studyBlock.appendChild(studyRow);
  const studyAct = el("div", "home-actions");
  studyAct.appendChild(button("Повторить (Alt+R)", () => {
    if (!app.commands.executeCommandById("obsidian-spaced-repetition:srs-review-flashcards")) {
      new Notice("Spaced Repetition не активен.");
    }
  }));
  studyAct.appendChild(button("Задача на завтра", addTomorrowTask));
  studyBlock.appendChild(studyAct);

  const inboxBlock = el("div", "home-extra-block");
  inboxBlock.appendChild(textLink("Входящие", "home-extra-title", () => open("base/inbox/00_inbox")));
  const orphans = basePages
    .filter((p) => p.file.inlinks.length === 0 && p.file.outlinks.length === 0 && !p.file.name.startsWith("00_"))
    .slice(0, 4);
  if (!orphans.length) inboxBlock.appendChild(el("div", "home-empty", "нет сирот"));
  orphans.forEach((p) => {
    const r = el("div", "home-row");
    const a = el("span", "home-link", p.file.name);
    a.addEventListener("click", () => open(p.file.path));
    r.appendChild(a);
    inboxBlock.appendChild(r);
  });
  extraGrid.appendChild(studyBlock);
  extraGrid.appendChild(inboxBlock);
  extra.appendChild(extraGrid);
  colR.appendChild(extra);

  // Итоги и статистика — компактная ссылочная карточка
  const statsCard = card("Итоги и статистика", { className: "home-stats-card" });
  const openStages = ["лид", "касание", "ответ", "демо", "оффер", "сделка"];
  const openClients = allPages.filter((page) => openStages.includes(page.status)).length;
  const statLinks = [
    ["Детальная статистика", "journal/stats/Детальная статистика.md"],
    ["Клиенты · " + openClients + " в работе", "base/00_clients.md"],
    ["Воронка", "base/clients/00_funnel.md"],
    ["Итоги года", "journal/stats/00_Итоги года.md"],
    ["Задачи", "journal/calendar/Панель задач.md"],
    ["Здоровье за год", "journal/stats/Здоровье за год.md"],
  ];
  const statLinksWrap = el("div", "home-stat-links");
  statLinks.forEach(([label, path]) => {
    const r = el("div", "home-row home-stat-row");
    const goStats = () => {
      const target = app.vault.getAbstractFileByPath(path) ? path : (statLinks.find((entry) => app.vault.getAbstractFileByPath(entry[1])) || [])[1];
      if (target) open(target);
    };
    r.appendChild(textLink(label, "home-stat-link", goStats));
    r.addEventListener("click", (ev) => {
      const target = ev.target;
      if (target && target.closest && target.closest(".home-stat-link")) return;
      goStats();
    });
    r.appendChild(el("span", "home-stat-arrow", "›"));
    statLinksWrap.appendChild(r);
  });
  statsCard.appendChild(statLinksWrap);
  colR.appendChild(statsCard);


  if (window.localStorage && window.localStorage.getItem("home-debug") === "1") {
    const ms = Math.round(((typeof performance !== "undefined" ? performance.now() : Date.now()) - t0));
    console.log("[home] render " + ms + " ms, pages=" + allPages.length);
  }
} catch (e) {
  root.appendChild(el("div", "home-empty", "Home не отрисовался: " + e.message));
}
