module.exports = async (params) => {
  const { app, quickAddApi } = params;
  const moment = window.moment;

  // ===== НАСТРОЙКИ =====
  const INSERT_AT_TOP = true;      // true = карточка вверху колонки
  const CLEAN_EMPTY_TASKS = true;  // убирать пустые заглушки
  const SKIP_LANES = ["Sort", "Archive"]; // служебные колонки не предлагать
  const TAGS = ["работа", "быт", "здоровье", "учёба", "напоминание", "день_рождения"];
  const BOARDS = [
    { name: "Dated (На дату)", path: "journal/tasks/kanban/Dated.md",  tagDefault: "напоминание" },
    { name: "Work",            path: "journal/tasks/kanban/Work.md",   tagDefault: "работа" },
    { name: "Life",            path: "journal/tasks/kanban/Life.md",   tagDefault: "быт" },
  ];
  // =====================

  let text = "";
  try { text = await quickAddApi.inputPrompt("Задача:", "что сделать?"); } catch (e) { return; }
  if (!text || !text.trim()) return;

  // 1. Доска (Enter = первая в списке, Dated)
  let board = BOARDS[0];
  try {
    const picked = await quickAddApi.suggester(BOARDS.map(b => b.name), BOARDS.map(b => b.name));
    if (picked) board = BOARDS.find(b => b.name === picked) || board;
  } catch (e) { /* остаётся Dated */ }

  // 2. Тег (дефолт зависит от доски, Enter = принять)
  let tag = board.tagDefault;
  try {
    const ordered = [tag].concat(TAGS.filter(t => t !== tag));
    const picked = await quickAddApi.suggester(
      ordered.map(t => "#задача/" + t + (t === tag ? "  <- Enter = по умолчанию" : "")),
      ordered
    );
    if (picked) tag = picked;
  } catch (e) { /* остаётся дефолт */ }

  // 3. Дата: Enter = без даты; t = сегодня; tm = завтра
  let dateStr = "";
  try {
    const d = await quickAddApi.inputPrompt("Дата (Enter = без даты):", "YYYY-MM-DD или t/tm", "");
    const v = (d || "").trim();
    if (v === "t") dateStr = moment().format("YYYY-MM-DD");
    else if (v === "tm") dateStr = moment().add(1, "day").format("YYYY-MM-DD");
    else if (/^\d{4}-\d{2}-\d{2}$/.test(v)) dateStr = v;
  } catch (e) { /* без даты */ }

  const taskLine = "- [ ] " + text.trim() + " #задача/" + tag + (dateStr ? " 📅 " + dateStr : "");

  const af = app.vault.getAbstractFileByPath(board.path);
  if (!af) { new Notice("Доска не найдена: " + board.path); return; }
  const raw = await app.vault.read(af);
  const lines = raw.split(/\r?\n/);
  const lanes = [];
  for (const l of lines) {
    const m = l.match(/^## (.+)$/);
    if (m) { const name = m[1].trim(); if (!SKIP_LANES.includes(name)) lanes.push(name); }
  }
  if (!lanes.length) { new Notice("На доске нет колонок"); return; }

  // 4. Колонка (Enter = первая не-служебная)
  let lane = lanes[0];
  try {
    const picked = await quickAddApi.suggester(lanes.map((l, i) => l + (i === 0 ? "  <- Enter" : "")), lanes);
    if (picked) lane = picked;
  } catch (e) { /* первая колонка */ }

  const idx = lines.findIndex(l => l.trim() === "## " + lane);
  const isLaneEnd = (l) => l.startsWith("## ") || l.trim().startsWith("%% kanban:settings");
  if (idx >= 0) {
    let end = idx + 1;
    while (end < lines.length && !isLaneEnd(lines[end])) end++;
    if (CLEAN_EMPTY_TASKS) {
      for (let i = end - 1; i > idx; i--) if (/^- \[ \]\s*$/.test(lines[i])) lines.splice(i, 1);
      end = idx + 1;
      while (end < lines.length && !isLaneEnd(lines[end])) end++;
    }
    let pos;
    if (INSERT_AT_TOP) { pos = idx + 1; if (pos < end && lines[pos].trim() === "") pos++; }
    else pos = end;
    lines.splice(pos, 0, taskLine);
  } else {
    const sIdx = lines.findIndex(l => l.trim().startsWith("%% kanban:settings"));
    const block = ["", "## " + lane, "", taskLine];
    if (sIdx >= 0) lines.splice(sIdx, 0, ...block); else lines.push(...block);
  }
  await app.vault.modify(af, lines.join("\n"));
  new Notice(board.name + " → " + lane + (dateStr ? " 📅 " + dateStr : ""));
};