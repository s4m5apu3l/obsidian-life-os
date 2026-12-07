// Быстрый захват: один prompt — и строка в сегодняшнем дневнике.
// QuickAdd → UserScript. Режим задаётся в settings.mode:
//   "task"    — задача в «## Задачи на день» (дата сегодня, тег #задача/быт, если свой не указан)
//   "thought" — мысль в «# Санаалар» / «## Sanaalar»
//
// Свои тег и дату можно написать прямо в тексте: «позвонить маме #задача/быт 📅 2026-11-20»

module.exports = async (params, settings) => {
  const { app, quickAddApi } = params;
  const moment = window.moment;
  const isThought = settings && settings.mode === "thought";
  const day = moment().format("YYYY-MM-DD");

  let raw = "";
  try {
    raw = await quickAddApi.inputPrompt(
      isThought ? "Мысль" : "Задача",
      isThought ? "что подумал?" : "что сделать? (Enter — в сегодня)"
    );
  } catch (e) {
    return;
  }
  const text = String(raw || "").trim();
  if (!text) return;

  const DUE = /📅\s*\d{4}-\d{2}-\d{2}/;
  const TAG = /#[\wа-яёА-ЯЁ/_-]+/;

  let line;
  if (isThought) {
    line = "- " + text.replace(DUE, "").replace(/\s+/g, " ").trim();
  } else {
    const dueHit = text.match(DUE);
    let body = text.replace(DUE, "").replace(/\s+/g, " ").trim();
    if (!TAG.test(body)) body += " #задача/быт";
    body += " 📅 " + (dueHit ? dueHit[0].replace(/[^\d-]/g, "") : day);
    line = "- [ ] " + body;
  }

  let file = app.vault
    .getMarkdownFiles()
    .find((f) => f.basename === day && f.path.startsWith("journal/daily/"));

  if (!file) {
    try {
      const tpl = app.vault.getAbstractFileByPath("utilities/templates/daily-note.md");
      let content = tpl
        ? await app.vault.read(tpl)
        : "---\ndate: {{date:YYYY-MM-DD}}\n---\n## Задачи на день\n\n# Санаалар\n";
      content = content
        .replace(/\{\{\s*date(?::\s*[^}]*)?\s*\}\}/g, day)
        .replace(/\{\{\s*time(?::\s*[^}]*)?\s*\}\}/g, moment().format("HH:mm"));
      file = await app.vault.create("journal/daily/" + day + ".md", content);
    } catch (e) {
      new Notice("Не смог создать дневник: " + e.message);
      return;
    }
  }

  const heading = isThought
    ? (l) => /^#{1,3}\s+(Санаалар|Sanaalar)\s*$/i.test(l)
    : (l) => /^##\s+Задачи на день\s*$/.test(l);
  const fallback = isThought ? "# Санаалар" : "## Задачи на день";

  const apply = (data) => {
    const eol = data.includes("\r\n") ? "\r\n" : "\n";
    const lines = data.split(/\r?\n/);
    const at = lines.findIndex(heading);
    if (at < 0) {
      lines.push("", fallback, line);
      return lines.join(eol);
    }
    let end = at + 1;
    while (end < lines.length && !(/^#{1,6}\s/.test(lines[end]) || lines[end].trim() === "---")) end += 1;
    let pos = end;
    while (pos > at + 1 && lines[pos - 1].trim() === "") pos -= 1;
    lines.splice(pos, 0, line);
    return lines.join(eol);
  };

  try {
    if (typeof app.vault.process === "function") await app.vault.process(file, apply);
    else await app.vault.modify(file, apply(await app.vault.read(file)));
  } catch (e) {
    new Notice("Не смог записать: " + e.message);
    return;
  }

  const shown = line.replace(/^- (\[ \] )?/, "");
  new Notice((isThought ? "Мысль: " : "Задача: ") + (shown.length > 60 ? shown.slice(0, 60) + "…" : shown), 2500);
};
