import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const root = process.argv[2] ? process.argv[2] : process.cwd();
const SKIP_DIRS = new Set([".git", "node_modules", ".trash", "screenshots"]);
const SKIP_PREFIXES = [".obsidian/plugins/", ".obsidian/themes/"];
const SKIP_FILES = new Set(["check-privacy.mjs"]);
const TEXT_EXTENSIONS = new Set([
  ".md", ".js", ".mjs", ".json", ".css", ".yml", ".yaml", ".txt", ".html", ".canvas",
]);

const RULES = [
  { name: "windows user path", pattern: /C:\\Users\\/i },
  { name: "personal name", pattern: /\bslavk\b/i },
  { name: "personal name", pattern: /\bslava\b/i },
  { name: "personal name", pattern: /\bs4m5apu3l\b/i },
  { name: "email", pattern: /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i },
  { name: "telegram link", pattern: /t\.me\//i },
  { name: "client project", pattern: /\biindev\b/i },
  { name: "client project", pattern: /\bbaart\b/i },
  { name: "client project", pattern: /\bcothai\b/i },
  { name: "client registry path", pattern: /~\/\.iindev/i },
  { name: "author habit", pattern: /без mary|\bmary\b|дрочка|качка|вимхоф|сигарета|медитация|разминка/i },
  { name: "client logic", pattern: /base\/clients|00_clients|воронк/i },
  { name: "yakut word", pattern: /Санаалар|Sanaalar|сахалыы|кэпсээн/i },
  { name: "api token", pattern: /ghp_[a-z0-9]{10,}/i },
  { name: "api token", pattern: /\bsk-[a-z0-9]{20,}\b/i },
  { name: "secret", pattern: /api[_-]?key\s*[:=]\s*["'][^"']+/i },
  { name: "secret", pattern: /password\s*[:=]\s*["'][^"']+/i },
  { name: "phone", pattern: /(?:\+7|8)[\s(-]?\d{3}[\s)-]?\d{3}[\s-]?\d{2}[\s-]?\d{2}\b/ },
];

function walk(dir, files = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (SKIP_DIRS.has(entry.name)) continue;
      walk(join(dir, entry.name), files);
      continue;
    }
    const full = join(dir, entry.name);
    if (SKIP_FILES.has(entry.name)) continue;
    files.push(full);
  }
  return files;
}

const ALLOWED = [
  /https:\/\/github\.com\/s4m5apu3l\/obsidian-life-os(?:\.git)?/gi,
  /s4m5apu3l\/obsidian-life-os/gi,
];
const sanitize = (text) => ALLOWED.reduce((acc, pattern) => acc.replace(pattern, ""), text);

const hits = [];
for (const file of walk(root)) {
  const relativePath = relative(root, file).replace(/\\/g, "/");
  if (SKIP_PREFIXES.some((prefix) => relativePath.startsWith(prefix))) continue;
  const cleanPath = sanitize(relativePath);
  for (const rule of RULES) {
    if (rule.pattern.test(cleanPath)) {
      hits.push(`${relativePath}: имя файла (${rule.name})`);
    }
  }
  const dot = relativePath.lastIndexOf(".");
  const extension = dot >= 0 ? relativePath.slice(dot).toLowerCase() : "";
  if (!TEXT_EXTENSIONS.has(extension)) continue;
  const size = statSync(file).size;
  if (size > 5 * 1024 * 1024) continue;
  const lines = readFileSync(file, "utf8").split(/\r?\n/);
  lines.forEach((line, index) => {
    const cleanLine = sanitize(line);
    for (const rule of RULES) {
      if (rule.pattern.test(cleanLine)) {
        hits.push(`${relativePath}:${index + 1}: ${rule.name} -> ${line.trim().slice(0, 120)}`);
      }
    }
  });
}

if (hits.length) {
  console.error(`Найдено ${hits.length} подозрительных мест:`);
  for (const hit of hits) console.error(`  ${hit}`);
  process.exit(1);
}

console.log("Проверка приватности пройдена.");
