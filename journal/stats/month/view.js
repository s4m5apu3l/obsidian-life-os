const MONTH_NAMES = [
  "Январь", "Февраль", "Март", "Апрель", "Май", "Июнь",
  "Июль", "Август", "Сентябрь", "Октябрь", "Ноябрь", "Декабрь",
];
const MONTH_GENITIVE = [
  "января", "февраля", "марта", "апреля", "мая", "июня",
  "июля", "августа", "сентября", "октября", "ноября", "декабря",
];
const WEEKDAYS = ["вс", "пн", "вт", "ср", "чт", "пт", "сб"];

const node = (tag, cls) => {
  const element = document.createElement(tag);
  if (cls) element.className = cls;
  return element;
};
const textNode = (cls, value) => {
  const element = node("span", cls);
  element.textContent = String(value);
  return element;
};
const block = (cls, value) => {
  const element = node("div", cls);
  if (value != null) element.textContent = String(value);
  return element;
};

const currentPath = String(dv.currentFilePath || (dv.current() && dv.current().file && dv.current().file.path) || "");
const fileName = currentPath.split("/").pop().replace(/\.md$/, "");
const inputMonth = input && typeof input.month === "string" ? /^(\d{4})-(\d{2})$/.exec(input.month.trim()) : null;
const monthNumber = inputMonth ? Number(inputMonth[2]) : Number(fileName.slice(0, 2));
const yearNumber = inputMonth ? Number(inputMonth[1]) : Number(currentPath.split("/").slice(-2, -1)[0]);
const validMonth = monthNumber >= 1 && monthNumber <= 12 && yearNumber > 2000;

let msPages = 0;
let msRead = 0;
const t0 = (typeof performance !== "undefined" ? performance.now() : Date.now());
const root = node("div", "month-recall");

if (!validMonth) {
  root.appendChild(block("month-recall-empty", "Не понял месяц из пути заметки: нужно journal/stats/<год>/NN_Месяц.md."));
} else {
  const monthKey = `${yearNumber}-${String(monthNumber).padStart(2, "0")}`;
  const monthName = MONTH_NAMES[monthNumber - 1];
  const monthGenitive = MONTH_GENITIVE[monthNumber - 1];
  const dayCount = new Date(yearNumber, monthNumber, 0).getDate();
  const today = new Date();
  const isCurrentMonth = today.getFullYear() === yearNumber && today.getMonth() + 1 === monthNumber;
  const lastDay = isCurrentMonth ? today.getDate() : dayCount;

  const now = () => (typeof performance !== "undefined" ? performance.now() : Date.now());
  const cachedPages = window.__pagesSnapshot;
  const fresh = cachedPages && Date.now() - cachedPages.at < 2000;
  const allPages = fresh ? cachedPages.pages : [...dv.pages()];
  if (!fresh) window.__pagesSnapshot = { at: Date.now(), pages: allPages };
  msPages = now();
  const dailyPages = allPages
    .filter((page) => String(page.file.path).startsWith("journal/daily/") && String(page.file.name).startsWith(monthKey + "-"))
    .sort((a, b) => (a.file.name < b.file.name ? -1 : 1));
  const pageByDay = new Map(dailyPages.map((page) => [Number(page.file.name.slice(8, 10)), page]));

  const dayLink = (dayNumber) => {
    const date = new Date(`${monthKey}-${String(dayNumber).padStart(2, "0")}T12:00:00`);
    const label = `${dayNumber} ${WEEKDAYS[date.getDay()]}`;
    const page = pageByDay.get(dayNumber);
    if (!page) return textNode("month-recall-day", label);
    const link = node("a", "month-recall-day internal-link");
    link.textContent = label;
    link.setAttribute("data-href", page.file.path);
    link.setAttribute("href", page.file.path);
    return link;
  };

  const noteLink = (cls, page) => {
    const link = node("a", `${cls} internal-link`);
    link.textContent = page.file.name;
    link.setAttribute("data-href", page.file.path);
    link.setAttribute("href", page.file.path);
    return link;
  };

  const parseDaily = (content) => {
    const lines = String(content).split(/\r?\n/);
    const events = [];
    let word = "";
    for (let index = 0; index < lines.length; index += 1) {
      const line = lines[index];
      const wordMatch = /^\*\*Слово дня:\*\*\s*(.+)$/.exec(line.trim());
      if (wordMatch) word = wordMatch[1].trim();
      if (!/^\*\*Яркие события:\*\*/.test(line.trim())) continue;
      for (let next = index + 1; next < lines.length; next += 1) {
        const inside = lines[next];
        if (inside.trim() === "") break;
        if (/^#{1,6}\s/.test(inside)) break;
        if (/^\*\*/.test(inside.trim())) break;
        const hit = /^\s*[-*+]\s+(.+)$/.exec(inside);
        if (hit) events.push(hit[1].trim());
      }
    }
    return { events, word };
  };

  const days = [];
  for (const page of dailyPages) {
    let content = "";
    try {
      const file = app.vault.getAbstractFileByPath(page.file.path);
      content = String(file ? await app.vault.cachedRead(file) : await dv.io.load(page.file.path));
    } catch (error) {
      content = "";
    }
    const parsed = parseDaily(content);
    const mood = Number(page.самоощущение);
    const closed = (page.file.tasks ?? []).filter((task) => {
      const stamp = /✅\s*(\d{4}-\d{2}-\d{2})/.exec(String(task.text ?? ""));
      if (stamp) return stamp[1].startsWith(monthKey);
      return task.completed && String(page.file.name).startsWith(monthKey);
    });
    days.push({
      number: Number(page.file.name.slice(8, 10)),
      mood: Number.isFinite(mood) && mood > 0 ? mood : null,
      events: parsed.events,
      word: parsed.word,
      tasks: closed,
    });
  }

  msRead = now();

  const eventsByDay = [];
  const words = [];
  const taskTags = new Map();
  const latestTasks = [];
  let activeDays = 0;
  let taskCount = 0;

  for (const day of days) {
    if (day.events.length || day.tasks.length || day.mood != null) activeDays += 1;
    if (day.events.length) eventsByDay.push({ day: day.number, events: day.events });
    if (day.word) words.push({ day: day.number, word: day.word });
    for (const task of day.tasks) {
      taskCount += 1;
      const raw = String(task.text ?? "");
      (raw.match(/#([^\s#]+)/gu) ?? [])
        .filter((tag) => tag.startsWith("#задача/"))
        .forEach((tag) => taskTags.set(tag, (taskTags.get(tag) ?? 0) + 1));
      latestTasks.push({
        day: day.number,
        text: raw
          .replace(/[📅✅]\s*\d{4}-\d{2}-\d{2}/gu, " ")
          .replace(/#[^\s]+/gu, " ")
          .replace(/\s+/g, " ")
          .trim(),
      });
    }
  }

  const newNotes = allPages.slice()
    .filter((page) => {
      const filePath = String(page.file.path);
      if (!filePath.startsWith("base/")) return false;
      if (filePath.startsWith("base/inbox/")) return false;
      if (String(page.file.name).startsWith("00_")) return false;
      const created = page.file.ctime;
      if (!created) return false;
      const iso = created.toISO ? created.toISO() : created.format?.("YYYY-MM-DD");
      return String(iso || "").startsWith(monthKey);
    })
    .sort((a, b) => (a.file.name < b.file.name ? -1 : 1));

  const capturedLinks = allPages.filter((page) => String(page.file.path).startsWith("base/inbox/"))
    .filter((page) => String(page.дата ?? "").startsWith(monthKey))
    .sort((a, b) => (a.file.name < b.file.name ? -1 : 1));

  const eventCount = eventsByDay.reduce((sum, day) => sum + day.events.length, 0);

  const kpi = node("div", "month-recall-kpi");
  const kpiItem = (label, value) => {
    const item = node("span", "month-recall-kpi-item");
    item.appendChild(textNode("month-recall-kpi-value", value));
    item.appendChild(textNode("month-recall-kpi-label", label));
    kpi.appendChild(item);
  };
  kpiItem("дней", `${activeDays}/${lastDay}`);
  kpiItem("событий", eventCount);
  kpiItem("задач", taskCount);
  root.appendChild(kpi);

  if (!days.length) {
    root.appendChild(block("month-recall-empty", `За ${monthName.toLowerCase()} ${yearNumber} дневников нет: яркие события и задачи собирать не из чего.`));
  } else {
    const grid = node("div", "month-recall-grid");
    const left = node("div", "month-recall-col");
    const right = node("div", "month-recall-col");
    grid.appendChild(left);
    grid.appendChild(right);
    root.appendChild(grid);

    const head = (parent, title, count) => {
      const row = node("div", "month-recall-head");
      row.appendChild(textNode("month-recall-title", title));
      if (count != null) row.appendChild(textNode("month-recall-count", count));
      parent.appendChild(row);
    };
    const weekHead = (parent, from, to) => {
      const row = node("div", "month-recall-week");
      row.appendChild(textNode("month-recall-week-label", `${from}–${to} ${monthGenitive}`));
      parent.appendChild(row);
    };
    const flow = (parent, items) => {
      const wrap = node("div", "month-recall-flow");
      items.forEach(({ day, value }) => {
        const item = node("span", "month-recall-flow-item");
        item.appendChild(dayLink(day));
        item.appendChild(textNode("month-recall-flow-text", value));
        wrap.appendChild(item);
      });
      parent.appendChild(wrap);
    };
    const lineList = (parent, rows) => {
      const wrap = node("div", "month-recall-lines");
      rows.forEach(({ day, value }) => {
        const row = node("div", "month-recall-line");
        row.appendChild(dayLink(day));
        row.appendChild(textNode("month-recall-line-text", value));
        wrap.appendChild(row);
      });
      parent.appendChild(wrap);
    };
    const inline = (parent, values) => parent.appendChild(block("month-recall-inline", values.join(" · ")));
    const chips = (parent, pages, cls) => {
      const wrap = node("div", "month-recall-chips");
      pages.forEach((page) => wrap.appendChild(noteLink(cls, page)));
      parent.appendChild(wrap);
    };

    head(left, "Яркие события", eventCount);
    if (!eventsByDay.length) {
      left.appendChild(block("month-recall-empty", "Событий не записано. Пиши их кнопкой «+ событие» на home."));
    } else {
      for (let from = 1; from <= lastDay; from += 7) {
        const to = Math.min(from + 6, lastDay);
        const week = eventsByDay.filter((day) => day.day >= from && day.day <= to);
        if (!week.length) continue;
        weekHead(left, from, to);
        flow(left, week.flatMap((day) => day.events.map((value) => ({ day: day.day, value }))));
      }
    }

    if (words.length) {
      head(left, "Слова дня", words.length);
      flow(left, words.map((word) => ({ day: word.day, value: word.word })));
    }

    head(right, "Задачи", taskCount);
    if (!taskCount) {
      right.appendChild(block("month-recall-empty", "Закрытых задач нет."));
    } else {
      const byTag = [...taskTags.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6);
      if (byTag.length) inline(right, byTag.map(([tag, count]) => `${tag} ${count}`));
      lineList(right, latestTasks.slice(-8).map((task) => ({ day: task.day, value: task.text })));
    }

    if (newNotes.length) {
      head(right, "Новые заметки", newNotes.length);
      chips(right, newNotes, "month-recall-chip");
    }
    if (capturedLinks.length) {
      head(right, "Ссылки", capturedLinks.length);
      chips(right, capturedLinks, "month-recall-chip month-recall-chip-link");
    }
  }
}

dv.container.appendChild(root);

if (window.localStorage && window.localStorage.getItem("home-debug") === "1") {
  const ms = Math.round((typeof performance !== "undefined" ? performance.now() : Date.now()) - t0);
  const msEnd = (typeof performance !== "undefined" ? performance.now() : Date.now());
  console.log("[month] render " + ms + " ms (pages " + Math.round(msPages - t0) + ", чтение " + Math.round(msRead - msPages) + ", рендер " + Math.round(msEnd - msRead) + ")");
}
