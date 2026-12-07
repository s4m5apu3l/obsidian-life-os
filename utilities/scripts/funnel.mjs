#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const VAULT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const CLIENTS = path.join(VAULT, "base", "clients");
const OUT = path.join(CLIENTS, "00_funnel.md");

const STAGES = ["лид", "в работе", "оффер", "сделка", "сдан"];
const CLOSED = ["пауза"];
const OPEN = ["лид", "в работе", "оффер", "сделка"];

const TONE = {
  лид: "muted",
  "в работе": "blue",
  оффер: "yellow",
  сделка: "green",
  сдан: "green",
  пауза: "orange",
};

const readFrontmatter = (file) => {
  const text = fs.readFileSync(file, "utf8");
  const match = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text);
  if (!match) return {};
  const data = {};
  for (const line of match[1].split(/\r?\n/)) {
    const index = line.indexOf(":");
    if (index < 0) continue;
    const key = line.slice(0, index).trim();
    let value = line.slice(index + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    data[key] = value === "" ? null : value;
  }
  return data;
};

const listNotes = (dir) => {
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith(".md"))
    .map((entry) => {
      const file = path.join(dir, entry.name);
      return { file, slug: path.basename(entry.name, ".md"), data: readFrontmatter(file) };
    })
    .filter((note) => note.data.type === "client" || note.data.type === "lead");
};

const todayISO = () => {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
};

const dayDiff = (from, to) => {
  const a = Date.parse(from + "T00:00:00");
  const b = Date.parse(to + "T00:00:00");
  if (Number.isNaN(a) || Number.isNaN(b)) return null;
  return Math.round((a - b) / 86400000);
};

const short = (text, limit = 80) => {
  if (!text) return "";
  const clean = String(text).replace(/\s+/g, " ").trim();
  return clean.length <= limit ? clean : clean.slice(0, limit - 1) + "…";
};

const when = (date, today) => {
  if (!date) return "без даты";
  const diff = dayDiff(date, today);
  if (diff === null) return date;
  if (diff < 0) return `просрочено ${Math.abs(diff)} дн`;
  if (diff === 0) return "сегодня";
  if (diff === 1) return "завтра";
  return `через ${diff} дн`;
};

const today = todayISO();
const notes = [...listNotes(CLIENTS), ...listNotes(path.join(CLIENTS, "leads"))].filter((note) => note.data.status);

const byStage = new Map(STAGES.concat(CLOSED).map((stage) => [stage, []]));
for (const note of notes) {
  if (!byStage.has(note.data.status)) byStage.set(note.data.status, []);
  byStage.get(note.data.status).push(note);
}

const priority = (note) => {
  const date = note.data.next_step_date;
  if (!date) return 999999;
  const diff = dayDiff(date, today);
  return diff === null ? 999998 : diff;
};

const open = notes
  .filter((note) => OPEN.includes(note.data.status))
  .sort((a, b) => priority(a) - priority(b) || STAGES.indexOf(b.data.status) - STAGES.indexOf(a.data.status));

const overdue = open.filter((note) => note.data.next_step_date && priority(note) < 0);
const dueToday = open.filter((note) => note.data.next_step_date && priority(note) === 0);
const week = open.filter((note) => note.data.next_step_date && priority(note) > 0 && priority(note) <= 7);

const label = (note) => note.data.client || note.data.project || note.slug;
const title = (note) => (note.data.project ? `${label(note)} · ${note.data.project}` : label(note));

const line = (note, index) =>
  `${index}. [${note.data.status}] ${label(note)} (${note.slug}) — ${short(note.data.next_step, 70) || "шага нет"} | ${when(note.data.next_step_date, today)}`;

const table = (list) => {
  if (!list.length) return "_пусто_\n";
  const rows = list.map((note, index) => `| ${index + 1} | [[${note.slug}\\|${label(note)}]] | ${note.data.status} | ${short(note.data.next_step, 60) || "шага нет"} | ${when(note.data.next_step_date, today)} |`);
  return ["| # | Клиент | Стадия | Действие | Когда |", "|---|---|---|---|---|", ...rows].join("\n") + "\n";
};

const stageTable = STAGES.concat(CLOSED)
  .map((stage) => {
    const list = byStage.get(stage) ?? [];
    if (!list.length) return null;
    const names = list.map((note) => `[[${note.slug}\\|${label(note)}]]`).join(", ");
    return `| ${stage} | ${list.length} | ${names} |`;
  })
  .filter(Boolean);

const total = notes.length;
const closedCount = CLOSED.reduce((sum, stage) => sum + (byStage.get(stage) ?? []).length, 0);

const infraPath = path.join(CLIENTS, "_infra.md");
const renewals = [];
if (fs.existsSync(infraPath)) {
  for (const row of fs.readFileSync(infraPath, "utf8").split(/\r?\n/)) {
    const m = /^\|\s*([^|]+?)\s*\|\s*([^|]+?)\s*\|\s*(\d{4}-\d{2}-\d{2})\s*\|\s*([^|]*?)\s*\|/.exec(row);
    if (m) renewals.push({ what: m[1], provider: m[2], date: m[3], sum: m[4].trim() });
  }
}
const renewalsSorted = renewals.slice().sort((a, b) => (a.date < b.date ? -1 : 1));
const renewalTable = renewalsSorted.length
  ? ["| Что | Провайдер | Дата | Когда | Сумма |", "|---|---|---|---|---|", ...renewalsSorted.map((r) => `| ${r.what} | ${r.provider} | ${r.date} | ${when(r.date, today)} | ${r.sum || "-"} |`)].join("\n")
  : "_пусто_";

const document = `---
type: funnel
---

# Воронка

Обновлено ${today}. Файл собирает \`utilities/scripts/funnel.mjs\`, руками не править.
Клиентов всего ${total}, открытых ${open.length}, закрытых ${closedCount}.

## Просрочено (${overdue.length})

${table(overdue)}
## Сегодня (${dueToday.length})

${table(dueToday)}
## Ближайшая неделя (${week.length})

${table(week)}
## Без даты

${table(open.filter((note) => !note.data.next_step_date))}
## По стадиям

| Стадия | Клиентов | Кто |
|---|---|---|
${stageTable.join("\n")}

## Продления

${renewalTable}

___
[[00_clients]]
`;

fs.writeFileSync(OUT, document, "utf8");

console.log(`Воронка на ${today}: открытых ${open.length}, закрытых ${closedCount}`);
console.log(`просрочено ${overdue.length}, сегодня ${dueToday.length}, неделя ${week.length}`);
console.log("");
for (const [index, note] of open.slice(0, 5).entries()) console.log(line(note, index + 1));
if (renewalsSorted.length) {
  console.log("");
  console.log("продления:");
  for (const r of renewalsSorted.slice(0, 4)) console.log(`  ${r.date} ${when(r.date, today)} - ${r.what} (${r.provider})`);
}
console.log("");
console.log(`записан ${path.relative(VAULT, OUT)}`);
