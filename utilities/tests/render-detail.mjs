// Рендер дашборда статистики в HTML для визуальной проверки без Obsidian.
// node utilities/tests/render-detail.mjs [out.html] [period]
// Данные берутся из реального хранилища, вывод пишется во временную папку.

import { readFileSync, writeFileSync, readdirSync, statSync, existsSync } from "node:fs";
import { join, dirname, relative } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const vault = join(here, "..", "..");
const outPath = process.argv[2] || join(vault, "..", "detail-preview.html");
const period = process.argv[3] || "last30";

const engineSource = readFileSync(join(vault, "journal/stats/engine.js"), "utf8");
const viewSource = readFileSync(join(vault, "journal/stats/detail/view.js"), "utf8");
const viewCss = readFileSync(join(vault, "journal/stats/detail/view.css"), "utf8");

function parseFrontmatter(text) {
  const match = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text);
  if (!match) return {};
  const meta = {};
  for (const line of match[1].split(/\r?\n/)) {
    const hit = /^([^:]+):\s*(.*)$/.exec(line);
    if (!hit) continue;
    const key = hit[1].trim();
    let raw = hit[2].trim();
    if (raw === "") {
      meta[key] = null;
      continue;
    }
    if (raw === "true") meta[key] = true;
    else if (raw === "false") meta[key] = false;
    else if (/^-?\d+(\.\d+)?$/.test(raw)) meta[key] = Number(raw);
    else if (raw.startsWith("[") && raw.endsWith("]")) {
      meta[key] = raw.slice(1, -1).split(",").map((item) => item.trim().replace(/^["']|["']$/g, "")).filter(Boolean);
    } else meta[key] = raw.replace(/^["']|["']$/g, "");
  }
  return meta;
}

function parseTasks(text) {
  const tasks = [];
  for (const line of text.split(/\r?\n/)) {
    const hit = /^\s*- \[( |x|X)\]\s+(.*)$/.exec(line);
    if (!hit) continue;
    tasks.push({ text: hit[2], completed: hit[1].toLowerCase() === "x" });
  }
  return tasks;
}

function walk(dir, filter, out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === ".git" || entry.name === ".obsidian") continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) walk(full, filter, out);
    else if (filter(full)) out.push(full);
  }
  return out;
}

function makePage(path, root) {
  const text = readFileSync(path, "utf8");
  const stat = statSync(path);
  const name = path.split(/[\\/]/).pop().replace(/\.md$/, "");
  return {
    file: {
      name,
      path: relative(root, path).replace(/\\/g, "/"),
      tasks: parseTasks(text),
      ctime: stat.birthtime,
      mtime: stat.mtime,
    },
    ...parseFrontmatter(text),
  };
}

const dailyFiles = walk(join(vault, "journal/daily"), (file) => file.endsWith(".md"));
const inboxFiles = existsSync(join(vault, "base/inbox"))
  ? walk(join(vault, "base/inbox"), (file) => file.endsWith(".md"))
  : [];
const pages = [...dailyFiles, ...inboxFiles].map((file) => makePage(file, vault));

const pomodoroText = existsSync(join(vault, "pomodoro-log.md"))
  ? readFileSync(join(vault, "pomodoro-log.md"), "utf8")
  : "";

function createElement(tag) {
  const element = {
    tagName: tag.toUpperCase(),
    nodeType: 1,
    children: [],
    attributes: {},
    style: {
      setProperty(name, value) {
        this[name] = String(value);
      },
      removeProperty(name) {
        delete this[name];
      },
    },
    listeners: {},
    _classes: [],
    _text: "",
    title: "",
    parentNode: null,
    get firstChild() {
      return this.children[0] || null;
    },
    get className() {
      return this._classes.join(" ");
    },
    set className(value) {
      this._classes = String(value || "").split(/\s+/).filter(Boolean);
    },
    classList: {
      add: (...names) => {
        for (const name of names) if (!element._classes.includes(name)) element._classes.push(name);
      },
      remove: (...names) => {
        element._classes = element._classes.filter((name) => !names.includes(name));
      },
      contains: (name) => element._classes.includes(name),
      toggle: (name, force) => {
        const has = element._classes.includes(name);
        const next = force === undefined ? !has : Boolean(force);
        if (next && !has) element._classes.push(name);
        if (!next && has) element._classes = element._classes.filter((item) => item !== name);
      },
    },
    appendChild(child) {
      this.children.push(child);
      child.parentNode = this;
      return child;
    },
    removeChild(child) {
      this.children = this.children.filter((item) => item !== child);
      return child;
    },
    setAttribute(name, value) {
      this.attributes[name] = String(value);
    },
    addEventListener() {},
    querySelectorAll() {
      return [];
    },
    get textContent() {
      if (this.children.length) return this.children.map((child) => child.textContent).join("");
      return this._text;
    },
    set textContent(value) {
      this.children = [];
      this._text = String(value);
    },
  };
  return element;
}

const documentShim = {
  createElement,
  createElementNS: (_ns, tag) => createElement(tag),
};

const container = createElement("div");
const dv = {
  pages: () => ({ array: () => pages }),
  io: { load: async (path) => (String(path).endsWith("engine.js") ? engineSource : pomodoroText) },
  el: (tag, text, options) => {
    const element = createElement(tag);
    if (options && options.cls) element.className = options.cls;
    if (text) element.textContent = text;
    container.appendChild(element);
    return element;
  },
  container,
};

const app = {
  workspace: {
    trigger() {},
    openLinkText() {},
  },
};

const windowShim = {};

const run = new Function(
  "dv",
  "input",
  "app",
  "window",
  "document",
  "console",
  `return ${viewSource};`,
);

async function main() {
  await run(dv, { period }, app, windowShim, documentShim, console);
  const root = container.children[0];
  if (!root) throw new Error("view.js ничего не отрисовал");

  const escape = (value) => String(value).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const kebab = (name) => name.replace(/[A-Z]/g, (char) => "-" + char.toLowerCase());
  const serialize = (element) => {
    const attrs = [];
    if (element._classes.length) attrs.push(`class="${escape(element._classes.join(" "))}"`);
    for (const [name, value] of Object.entries(element.attributes)) attrs.push(`${name}="${escape(value)}"`);
    const style = Object.entries(element.style);
    if (style.length) attrs.push(`style="${style.map(([name, value]) => `${kebab(name)}:${value}`).join(";")}"`);
    if (element.title) attrs.push(`title="${escape(element.title)}"`);
    const tag = element.tagName.toLowerCase();
    const children = element.children.map(serialize).join("");
    const text = element.children.length ? "" : escape(element._text);
    return `<${tag}${attrs.length ? " " + attrs.join(" ") : ""}>${text}${children}</${tag}>`;
  };

  const html = `<!doctype html>
<html lang="ru">
<head>
<meta charset="utf-8">
<title>detail preview</title>
<style>
  :root {
    --background-primary: #1e1e1e;
    --background-secondary: #262626;
    --background-secondary-alt: #2a2a2a;
    --text-normal: #dadada;
    --text-muted: #9a9a9a;
    --text-faint: #666666;
    --text-on-accent: #ffffff;
    --background-modifier-border: #333333;
    --background-modifier-border-hover: #4a4a4a;
    --background-modifier-hover: rgba(255, 255, 255, 0.08);
    --interactive-accent: #68baca;
    --interactive-accent-hover: #7fd0e0;
    --color-red: #e06c75;
    --color-orange: #e5a76b;
    --color-yellow: #e5c07b;
    --color-green: #7fd48a;
    --color-blue: #61afef;
    --font-text: "Inter", sans-serif;
    --font-interface: "Inter", sans-serif;
  }
  html, body { margin: 0; background: var(--background-primary); }
  body { min-height: 100vh; }
  ${viewCss}
</style>
</head>
<body>
${serialize(root)}
</body>
</html>`;

  writeFileSync(outPath, html, "utf8");
  console.log("written:", outPath);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
