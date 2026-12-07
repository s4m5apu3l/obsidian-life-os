import { existsSync, mkdirSync, readdirSync, renameSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const pad = (value) => String(value).padStart(2, "0");

const args = process.argv.slice(2);
const getArg = (name) => {
  const index = args.indexOf(name);
  return index >= 0 ? args[index + 1] : null;
};
const hasFlag = (name) => args.includes(name);

const scriptDir = dirname(fileURLToPath(import.meta.url));
const vault = resolve(getArg("--vault") || join(scriptDir, "..", ".."));
const dailyDir = join(vault, "journal", "daily");

const now = new Date();
const fallback = new Date(now.getFullYear(), now.getMonth() - 1, 1);
const monthArg = getArg("--month");
const target = monthArg
  ? new Date(Number(monthArg.slice(0, 4)), Number(monthArg.slice(5, 7)) - 1, 1)
  : fallback;

if (Number.isNaN(target.getTime())) {
  console.error("Не понял месяц. Формат: --month 2026-11");
  process.exit(1);
}

const year = target.getFullYear();
const month = target.getMonth();
const monthKey = `${year}-${pad(month + 1)}`;
const currentKey = `${now.getFullYear()}-${pad(now.getMonth() + 1)}`;

if (monthKey >= currentKey && !hasFlag("--force")) {
  console.log(`${monthKey} ещё не закончился, ничего не двигаю. Для принудительного переноса добавь --force.`);
  process.exit(0);
}
if (!existsSync(dailyDir)) {
  console.error(`Нет папки ${dailyDir}`);
  process.exit(1);
}

const targetDir = join(dailyDir, String(year), `${pad(month + 1)}_${MONTHS[month]}`);
const dryRun = hasFlag("--dry-run");
const moved = [];
const skipped = [];

for (const entry of readdirSync(dailyDir, { withFileTypes: true })) {
  if (!entry.isFile() || !entry.name.endsWith(".md")) continue;
  if (!entry.name.startsWith(monthKey)) continue;
  const from = join(dailyDir, entry.name);
  const to = join(targetDir, entry.name);
  if (existsSync(to)) {
    skipped.push(entry.name);
    continue;
  }
  if (!dryRun) {
    mkdirSync(targetDir, { recursive: true });
    renameSync(from, to);
  }
  moved.push(entry.name);
}

console.log(dryRun ? "Пробный прогон, файлы не трогаю." : "Перенос готов.");
console.log(`Месяц: ${monthKey}`);
console.log(`Папка: ${targetDir.slice(vault.length + 1).replace(/\\/g, "/")}`);
console.log(`Перенесено: ${moved.length}`);
if (moved.length) console.log(moved.join("\n"));
if (skipped.length) console.log(`Уже были в папке: ${skipped.length}`);
