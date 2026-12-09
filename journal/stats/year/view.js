// YEAR — годовой дашборд. Месячные итоги: journal/stats/<год>/<NN>_<Месяц>.md
// Вызов: await dv.view("journal/stats/year", { year: 2026 })

const MONTHS = ["Январь", "Февраль", "Март", "Апрель", "Май", "Июнь", "Июль", "Август", "Сентябрь", "Октябрь", "Ноябрь", "Декабрь"];
const SHORT = ["янв", "фев", "мар", "апр", "май", "июн", "июл", "авг", "сен", "окт", "ноя", "дек"];
const year = Math.trunc(Number(input?.year)) || new Date().getFullYear();
const folderPath = `journal/stats/${year}`;
const summaryPath = `${folderPath}/00_Итог года.md`;
const root = dv.el("div", "", { cls: "year-dashboard" });

const node = (tag, cls, text) => {
  const item = document.createElement(tag);
  if (cls) item.className = cls;
  if (text != null) item.textContent = String(text);
  return item;
};
const add = (parent, child) => {
  parent.appendChild(child);
  return child;
};
const button = (text, onClick, cls = "") => {
  const item = node("button", `year-button ${cls}`.trim(), text);
  item.type = "button";
  item.addEventListener("click", onClick);
  return item;
};
const fmt = (value) => Number(value).toLocaleString("ru-RU");
const pad = (value) => String(value).padStart(2, "0");
const monthPath = (month) => {
  const index = MONTHS.indexOf(month);
  return `${folderPath}/${pad(index + 1)}_${month}.md`;
};
const openNote = (path) => app.workspace.openLinkText(path.replace(/\.md$/, ""), "", false);
const openMonth = (month) => openNote(month === "Итог года" ? summaryPath : monthPath(month));

const dateKey = (date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
const parseDateKey = (value) => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value || ""));
  if (!match) return null;
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  const date = new Date(y, m - 1, d);
  return date.getFullYear() === y && date.getMonth() === m - 1 && date.getDate() === d ? date : null;
};
const toDate = (value) => {
  if (!value) return null;
  if (typeof value.toJSDate === "function") return value.toJSDate();
  if (value instanceof Date) return value;
  return parseDateKey(value) ?? new Date(value);
};
const moodOf = (value) => {
  const raw = Array.isArray(value) ? value[0] : value;
  if (raw == null || String(raw).trim() === "") return null;
  const number = Number(raw);
  return Number.isFinite(number) && number >= 0 && number <= 100 ? number : null;
};
const noteBody = (text) => String(text || "")
  .replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, "")
  .replace(/<!--[\s\S]*?-->/g, "")
  .replace(/^#\s+.*(?:\r?\n|$)/, "")
  .trim();
const stripRecall = (text) => {
  const lines = String(text).split(/\r?\n/);
  const kept = [];
  for (let index = 0; index < lines.length; index += 1) {
    if (!/^##\s+Что было в этом месяце\s*$/.test(lines[index].trim())) {
      kept.push(lines[index]);
      continue;
    }
    let next = index + 1;
    while (next < lines.length && lines[next].trim() === "") next += 1;
    if (lines[next] && /^```dataviewjs/.test(lines[next].trim())) {
      next += 1;
      while (next < lines.length && !/^```\s*$/.test(lines[next].trim())) next += 1;
      index = next;
    }
  }
  return kept.join("\n").replace(/\n{3,}/g, "\n\n").trim();
};
const hasContent = (text) => String(text || "")
  .replace(/^#{1,6}\s+.*$/gm, "")
  .replace(/^\s*[-*+]\s*$/gm, "")
  .trim().length > 0;
const monthTemplate = (month, index) => `---\nмесяц: ${year}-${pad(index + 1)}\ncssclasses:\n  - wide\n---\n# ${month}\n\n## Что было в этом месяце\n\n\`\`\`dataviewjs\nawait dv.view("journal/stats/month");\n\`\`\`\n\n## Фокус\n\n- \n\n## Итоги\n\n- \n\n## Здоровье\n\n- \n`;
const summaryTemplate = `---\nгод: ${year}\n---\n# Итог ${year}\n\n## Главное\n\n## Выводы\n`;

try {
  let sourceError = "";
  let createdCount = 0;
  if (!app.vault.getAbstractFileByPath(folderPath)) {
    try {
      await app.vault.createFolder(folderPath);
    } catch (error) {
      sourceError = `Не удалось создать папку ${folderPath}: ${error.message}`;
    }
  }

  const ensureNote = async (path, template) => {
    const file = app.vault.getAbstractFileByPath(path);
    if (file) {
      try {
        return await app.vault.cachedRead(file);
      } catch (error) {
        sourceError = [sourceError, `Не удалось прочитать ${path}: ${error.message}`].filter(Boolean).join("\n");
        return "";
      }
    }
    try {
      await app.vault.create(path, template);
      createdCount += 1;
      return template;
    } catch (error) {
      sourceError = [sourceError, `Не удалось создать ${path}: ${error.message}`].filter(Boolean).join("\n");
      return "";
    }
  };

  const [monthTexts, summaryRaw] = await Promise.all([
    Promise.all(MONTHS.map((month, index) => ensureNote(monthPath(month), monthTemplate(month, index)))),
    ensureNote(summaryPath, summaryTemplate),
  ]);
  const sections = new Map();
  MONTHS.forEach((month, index) => {
    sections.set(month, stripRecall(noteBody(monthTexts[index])));
  });
  const summaryText = noteBody(summaryRaw);
  if (createdCount) new Notice(`Создано заметок итогов за ${year}: ${createdCount}`);

  const snapshot = window.__pagesSnapshot;
  const fresh = snapshot && Date.now() - snapshot.at < 2000;
  const allPages = fresh ? snapshot.pages : [...dv.pages()];
  if (!fresh) window.__pagesSnapshot = { at: Date.now(), pages: allPages };

  const monthly = MONTHS.map(() => ({ days: 0, moods: [], tasks: 0 }));
  let dailyNotes = 0;
  const completedDays = new Set();
  const tagCounts = new Map();
  let tasksDone = 0;
  for (const page of allPages) {
    if (page.file.path.startsWith("journal/daily/")) {
      const date = parseDateKey(page.file.name);
      if (date && date.getFullYear() === year) {
        dailyNotes += 1;
        const month = monthly[date.getMonth()];
        month.days += 1;
        const mood = moodOf(page["самоощущение"]);
        if (mood != null) month.moods.push(mood);
      }
    }
    for (const task of page.file.tasks ?? []) {
      if (!task.completed) continue;
      let done = toDate(task.completion);
      if (!done && page.file.path.startsWith("journal/daily/")) done = parseDateKey(page.file.name);
      if (!done || Number.isNaN(done.getTime()) || done.getFullYear() !== year) continue;

      tasksDone += 1;
      monthly[done.getMonth()].tasks += 1;
      completedDays.add(dateKey(done));
      for (const match of String(task.text || "").matchAll(/#([\p{L}\p{N}_/-]+)/gu)) {
        const tag = match[1];
        tagCounts.set(tag, (tagCounts.get(tag) || 0) + 1);
      }
    }
  }

  const allMoods = monthly.flatMap((month) => month.moods);
  const avgMood = allMoods.length ? Math.round(allMoods.reduce((sum, value) => sum + value, 0) / allMoods.length) : null;
  const monthAverages = monthly.map((month) => month.moods.length
    ? Math.round(month.moods.reduce((sum, value) => sum + value, 0) / month.moods.length)
    : null);
  const bestMonthIndex = monthAverages.reduce((best, value, index) => (
    value != null && (best < 0 || value > monthAverages[best]) ? index : best
  ), -1);

  let bestStreak = 0;
  let streak = 0;
  let previousDay = null;
  for (const key of [...completedDays].sort()) {
    const date = parseDateKey(key);
    const dayNumber = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000;
    streak = previousDay != null && dayNumber === previousDay + 1 ? streak + 1 : 1;
    bestStreak = Math.max(bestStreak, streak);
    previousDay = dayNumber;
  }

  const topTags = [...tagCounts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 6);
  const readyMonths = MONTHS.filter((month) => hasContent(sections.get(month))).length;

  const renderMarkdown = (markdown, host) => {
    host.replaceChildren();
    dv.el("div", markdown, { container: host });
  };
  const sectionHeading = (title, note) => {
    const head = node("div", "year-section-head");
    add(head, node("h2", "year-section-title", title));
    if (note) add(head, node("span", "year-section-note", note));
    return head;
  };
  const kpi = (label, value, note) => {
    const card = node("div", "year-kpi");
    add(card, node("div", "year-kpi-label", label));
    add(card, node("div", "year-kpi-value", value));
    if (note) add(card, node("div", "year-kpi-note", note));
    return card;
  };

  const header = node("header", "year-header");
  const title = node("div", "year-title");
  add(title, node("h1", "year-heading", `Итоги ${year}`));
  add(title, node("p", "year-source", `${folderPath}/`));
  header.appendChild(title);

  const actions = node("div", "year-actions");
  const now = new Date();
  const writeMonth = now.getFullYear() === year ? MONTHS[now.getMonth()] : "Итог года";
  actions.appendChild(button("Писать выводы", () => openMonth(writeMonth), "primary"));
  actions.appendChild(button("Подробная статистика", () => openNote("journal/stats/Детальная статистика")));
  header.appendChild(actions);
  root.appendChild(header);

  if (sourceError) root.appendChild(node("div", "year-error", sourceError));

  const kpis = node("div", "year-kpis");
  kpis.appendChild(kpi("Настроение отмечено", fmt(allMoods.length), `из ${fmt(dailyNotes)} дневников`));
  kpis.appendChild(kpi("Среднее настроение", avgMood == null ? "—" : fmt(avgMood), "шкала 0–100"));
  kpis.appendChild(kpi("Задач закрыто", fmt(tasksDone), "за год"));
  kpis.appendChild(kpi("Лучший стрик", fmt(bestStreak), "дней подряд"));
  kpis.appendChild(kpi("Лучший месяц", bestMonthIndex < 0 ? "—" : SHORT[bestMonthIndex], bestMonthIndex < 0 ? "нет данных" : `настроение ${monthAverages[bestMonthIndex]}`));
  root.appendChild(kpis);

  const lower = node("div", "year-lower");
  const tags = node("section", "year-panel");
  const tagsHead = node("div", "year-panel-head");
  add(tagsHead, node("h3", "year-panel-title", "Теги закрытых задач"));
  add(tagsHead, node("p", "year-panel-note", "Самые частые за год"));
  tags.appendChild(tagsHead);
  if (topTags.length) {
    const list = node("div", "year-tag-list");
    const maxTag = topTags[0][1];
    for (const [tag, count] of topTags) {
      const row = node("div", "year-tag-row");
      add(row, node("span", "year-tag-name", `#${tag}`));
      const track = node("div", "year-tag-track");
      const fill = node("div", "year-tag-fill");
      fill.style.width = `${Math.max(8, (count / maxTag) * 100)}%`;
      track.appendChild(fill);
      row.appendChild(track);
      add(row, node("span", "year-tag-count", fmt(count)));
      list.appendChild(row);
    }
    tags.appendChild(list);
  } else {
    tags.appendChild(node("div", "year-empty", "Нет закрытых задач с тегами."));
  }
  lower.appendChild(tags);

  const summary = node("section", "year-panel year-summary");
  add(summary, node("h3", "year-panel-title", "Итог года"));
  const summaryBody = node("div", "year-markdown");
  summary.appendChild(summaryBody);
  if (hasContent(summaryText)) {
    renderMarkdown(summaryText, summaryBody);
  } else {
    summaryBody.appendChild(node("p", "year-empty", "Пока пусто. Заполни в конце года — блок появится здесь."));
    summaryBody.appendChild(button("Открыть итог года", () => openMonth("Итог года")));
  }
  lower.appendChild(summary);
  root.appendChild(lower);

  root.appendChild(sectionHeading("Месяцы", `${readyMonths} из 12 с выводами`));
  const monthGrid = node("div", "year-months");
  for (let index = 0; index < MONTHS.length; index += 1) {
    const month = MONTHS[index];
    const markdown = sections.get(month) || "";
    const content = hasContent(markdown) ? markdown : "";
    const stats = monthly[index];
    const average = monthAverages[index];
    const card = node("article", `year-month ${content ? "has-content" : "is-empty"}`);
    const head = node("div", "year-month-head");
    add(head, node("h3", "year-month-title", month));
    add(head, node("span", "year-month-status", content ? "готово" : "пусто"));
    card.appendChild(head);

    const metrics = node("div", "year-month-metrics");
    metrics.appendChild(kpi("Настроение", average == null ? "—" : fmt(average), `${stats.moods.length} дн.`));
    metrics.appendChild(kpi("Задачи", fmt(stats.tasks), "закрыто"));
    card.appendChild(metrics);

    const body = node("div", "year-markdown year-month-body");
    card.appendChild(body);
    if (content) {
      renderMarkdown(content, body);
    } else {
      body.appendChild(node("p", "year-empty", "Пока нет выводов."));
      body.appendChild(button("Добавить", () => openMonth(month)));
    }

    const footer = node("div", "year-month-footer");
    footer.appendChild(button("Открыть месяц", () => openMonth(month)));
    card.appendChild(footer);
    monthGrid.appendChild(card);
  }
  root.appendChild(monthGrid);
} catch (error) {
  root.replaceChildren();
  const box = node("div", "year-error");
  box.appendChild(node("strong", null, "Дашборд года не отрисовался"));
  box.appendChild(node("p", null, error.message));
  root.appendChild(box);
}
