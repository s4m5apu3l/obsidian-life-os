const MONTH_NAMES = [
  "january", "february", "march", "april", "may", "june",
  "july", "august", "september", "october", "november", "december",
];

async function ensureFolder(app, folder) {
  const parts = String(folder).split("/").filter(Boolean);
  let current = "";
  for (const part of parts) {
    current = current ? `${current}/${part}` : part;
    if (!app.vault.getAbstractFileByPath(current)) {
      await app.vault.createFolder(current);
    }
  }
}

function resolveDailyFolder(app, dateStr, now) {
  const root = "journal/daily";
  const noteDate = window.moment(dateStr, "YYYY-MM-DD");
  if (!noteDate.isValid()) return root;
  // Текущий и все будущие месяцы — плоско. Вложенные папки — только
  // для завершённых месяцев, иначе на границе месяца получится дубль:
  // «задача на завтра» уйдёт в YYYY/MM_month, а core daily notes создаст
  // плоский journal/daily/YYYY-MM-DD.md.
  const startOfCurrentMonth = new Date(now.year(), now.month(), 1);
  const startOfNoteMonth = new Date(noteDate.year(), noteDate.month(), 1);
  if (startOfNoteMonth >= startOfCurrentMonth) return root;

  const monthKey = dateStr.slice(0, 7);
  const existing = app.vault.getMarkdownFiles().find((f) =>
    f.path.startsWith(root + "/") &&
    /^\d{4}-\d{2}-\d{2}$/.test(f.basename) &&
    f.basename.slice(0, 7) === monthKey
  );
  if (existing) {
    const slash = existing.path.lastIndexOf("/");
    return slash > 0 ? existing.path.slice(0, slash) : root;
  }

  return `${root}/${dateStr.slice(0, 4)}/${noteDate.format("MM")}_${MONTH_NAMES[noteDate.month()]}`;
}

module.exports = async (params, settings) => {
  const { app, quickAddApi } = params;
  const moment = window.moment;

  // ===== НАСТРОЙКИ =====
  const INSERT_AT_TOP = false;     // false = в конец секции задач (новая задача ниже старых)
  const CLEAN_EMPTY_TASKS = true;  // убирать пустые заглушки "- [ ] " из секции задач
  const DEFAULT_TAG = "быт";
  const TAGS = ["работа", "быт", "здоровье", "учёба", "напоминание", "день_рождения"];
  const HEADING = "## Задачи на день";
  // =====================

  let text = "";
  try { text = await quickAddApi.inputPrompt("Задача:", "что сделать?"); } catch (e) { return; }
  if (!text || !text.trim()) return;

  let dateStr = moment().format("YYYY-MM-DD");
  const fixedDate = settings && settings.date;
  if (fixedDate === "tomorrow") {
    dateStr = moment().add(1, "day").format("YYYY-MM-DD");
  } else if (fixedDate === "today") {
    dateStr = moment().format("YYYY-MM-DD");
  } else {
    try {
      const picked = quickAddApi.datePrompt
        ? await quickAddApi.datePrompt("Дата", {
            placeholder: "YYYY-MM-DD",
            defaultValue: dateStr,
            dateFormat: "YYYY-MM-DD"
          })
        : await quickAddApi.inputPrompt(
            "Дата (Enter = сегодня, t = сегодня, tm = завтра):",
            "YYYY-MM-DD / t / tm",
            dateStr
          );
      const v = String(picked || "").trim();
      if (v === "t" || v === "") dateStr = moment().format("YYYY-MM-DD");
      else if (v === "tm") dateStr = moment().add(1, "day").format("YYYY-MM-DD");
      else if (/^\d{4}-\d{2}-\d{2}$/.test(v)) dateStr = v;
    } catch (e) { /* остаётся сегодня */ }
  }

  let tag = DEFAULT_TAG;
  try {
    const pick = await quickAddApi.suggester(
      TAGS.map((t) => "#задача/" + t + (t === DEFAULT_TAG ? "  <- Enter = по умолчанию" : "")),
      TAGS
    );
    if (pick) tag = pick;
  } catch (e) { /* остаётся дефолт */ }

  const dailyFolder = "journal/daily";
  const path = dailyFolder + "/" + dateStr + ".md";
  let af = app.vault.getMarkdownFiles().find(
    (f) => f.basename === dateStr && f.path.startsWith(dailyFolder + "/")
  ) || app.vault.getAbstractFileByPath(path);
  if (!af) {
    const tpl = app.vault.getAbstractFileByPath("utilities/templates/daily-note.md");
    let content = tpl ? await app.vault.read(tpl) : "# Рассуждения\n\n" + HEADING + "\n";
    const noteDate = moment(dateStr, "YYYY-MM-DD");
    content = content
      .replace(/\{\{\s*date(?::\s*([^}]+))?\s*\}\}/g, (_m, f) => noteDate.format((f || "YYYY-MM-DD").trim()))
      .replace(/\{\{\s*time(?::\s*([^}]+))?\s*\}\}/g, (_m, f) => moment().format((f || "HH:mm").trim()));
    const targetFolder = resolveDailyFolder(app, dateStr, moment());
    await ensureFolder(app, targetFolder);
    const targetPath = targetFolder + "/" + dateStr + ".md";
    try { af = await app.vault.create(targetPath, content); }
    catch (e) { new Notice("Не смог создать " + targetPath + ": " + e.message); return; }
  }

  const raw = await app.vault.read(af);
  const lines = raw.split(/\r?\n/);
  const taskLine = "- [ ] " + text.trim() + " #задача/" + tag + " 📅 " + dateStr;
  const idx = lines.findIndex((l) => l.trim() === HEADING);

  if (idx >= 0) {
    let end = idx + 1;
    while (end < lines.length && !(/^#{1,6}\s/.test(lines[end]) || lines[end].trim() === "---")) end++;
    if (CLEAN_EMPTY_TASKS) {
      for (let i = end - 1; i > idx; i--) {
        if (/^- \[ \]\s*$/.test(lines[i])) lines.splice(i, 1);
      }
      end = idx + 1;
      while (end < lines.length && !(/^#{1,6}\s/.test(lines[end]) || lines[end].trim() === "---")) end++;
    }
    let pos = idx + 1;
    if (INSERT_AT_TOP) {
      if (pos < end && lines[pos].trim() === "") pos++;
    } else {
      pos = end;
      while (pos > idx + 1 && lines[pos - 1].trim() === "") pos--;
    }
    lines.splice(pos, 0, taskLine);
  } else {
    lines.push("", HEADING, taskLine);
  }

  await app.vault.modify(af, lines.join("\n"));
  new Notice("Задача добавлена: " + dateStr + " #" + tag);
};