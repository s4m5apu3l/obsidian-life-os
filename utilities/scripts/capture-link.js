// Захват ссылки: хоткей → URL → категория → карточка в base/inbox/.
// QuickAdd → UserScript (макрос «Захват ссылки»).
//
// Что делает:
//   1. берёт URL из буфера (или спрашивает),
//   2. спрашивает категорию (список ниже),
//   3. спрашивает «зачем мне» (Enter — пропустить),
//   4. тянет метаданные: GitHub — через API (описание, язык, звёзды),
//      обычные сайты — <title> и meta description,
//   5. создаёт заметку с frontmatter и открывает её.
//
// Категории и папку можно менять прямо здесь.

const CATEGORIES = ["код", "готовка", "лайфхак", "интересное", "купить"];
const INBOX = "base/inbox";

// Каждая категория — свой MOC-хаб в base/ (стиль 00_заметок хранилища).
// Карточка получает ссылку на хаб, и он сам показывает её в «Заметки, которые ссылаются сюда».
const MOC_BY_CATEGORY = {
  "код": "00_код",
  "готовка": "00_готовка",
  "лайфхак": "00_лайфхаки",
  "интересное": "00_интересное",
  "купить": "00_купить",
};

const mocTemplate = (name) => [
  "# " + name,
  "",
  "### zero-links",
  "- ",
  "",
  "____",
  "### links",
  "- ",
  "",
  "## Заметки, которые ссылаются сюда",
  "",
  "```dataview",
  "LIST",
  "WHERE contains(file.outlinks, this.file.link) AND !startswith(file.name, \"00_\")",
  "SORT file.mtime DESC",
  "```",
  "",
].join("\n");

const pad2 = (n) => String(n).padStart(2, "0");
const decodeEntities = (s) =>
  String(s)
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&nbsp;/g, " ")
    .replace(/&#(\d+);/g, (_m, d) => String.fromCharCode(Number(d)));

const cleanName = (s) =>
  String(s || "")
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, " ")
    .replace(/\s+/g, " ")
    .replace(/^[.\s]+|[.\s]+$/g, "")
    .slice(0, 80)
    .trim();

const slugFromUrl = (url) => {
  try {
    const u = new URL(url);
    const parts = u.pathname.split("/").filter(Boolean);
    const last = parts.length ? parts[parts.length - 1] : "";
    return cleanName(last.replace(/\.(html?|php|aspx?)$/i, "")) || cleanName(u.host.replace(/^www\./, ""));
  } catch (e) {
    return cleanName(url);
  }
};

const normalizeUrl = (raw) => {
  let s = String(raw || "").trim();
  if (!s) return "";
  s = s.replace(/^[<(\s]+|[>)\s]+$/g, "");
  if (!/^https?:\/\//i.test(s)) s = "https://" + s;
  try {
    const u = new URL(s);
    return u.host.includes(".") ? u.toString() : "";
  } catch (e) {
    return "";
  }
};

/* ---------- сеть: Obsidian requestUrl, иначе fetch ---------- */
const pickRequestUrl = () => {
  try {
    if (typeof window !== "undefined" && typeof window.require === "function") {
      return window.require("obsidian").requestUrl;
    }
  } catch (e) { /* нет доступа */ }
  try {
    if (typeof require === "function") return require("obsidian").requestUrl;
  } catch (e) { /* нет доступа */ }
  return null;
};

const requestUrl = pickRequestUrl();

const getText = async (url) => {
  try {
    if (requestUrl) {
      const res = await requestUrl({ url, throw: false });
      if (!res || (res.status && res.status >= 400)) return "";
      return String(res.text || "");
    }
    const res = await fetch(url);
    return res.ok ? await res.text() : "";
  } catch (e) {
    return "";
  }
};

const getJson = async (url) => {
  try {
    if (requestUrl) {
      const res = await requestUrl({ url, throw: false });
      if (!res || (res.status && res.status >= 400)) return null;
      try { return res.json; } catch (e) { try { return JSON.parse(res.text); } catch (e2) { return null; } }
    }
    const res = await fetch(url);
    return res.ok ? await res.json() : null;
  } catch (e) {
    return null;
  }
};

const extractTitle = (html) => {
  const m = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html);
  return m ? decodeEntities(m[1]).replace(/\s+/g, " ").trim() : "";
};

const extractDescription = (html) => {
  const m =
    /<meta[^>]+(?:name|property)=["'](?:description|og:description)["'][^>]*content=["']([^"']*)["']/i.exec(html) ||
    /<meta[^>]+content=["']([^"']*)["'][^>]*(?:name|property)=["'](?:description|og:description)["']/i.exec(html);
  return m ? decodeEntities(m[1]).replace(/\s+/g, " ").trim() : "";
};

const fetchMeta = async (url) => {
  const gh = /^https?:\/\/(?:www\.)?github\.com\/([^/?#]+)\/([^/?#]+)/i.exec(url);
  if (gh) {
    const data = await getJson(`https://api.github.com/repos/${gh[1]}/${gh[2].replace(/\.git$/, "")}`);
    if (data && data.full_name) {
      const details = [
        data.language,
        typeof data.stargazers_count === "number" ? `★ ${data.stargazers_count}` : "",
        data.license && data.license.spdx_id ? data.license.spdx_id : "",
        data.updated_at ? "обновлён " + String(data.updated_at).slice(0, 10) : "",
      ].filter(Boolean).join(" · ");
      return {
        source: "github",
        title: data.full_name,
        what: String(data.description || "").trim(),
        details,
        slug: cleanName(data.name || gh[2]),
      };
    }
    return { source: "github", title: `${gh[1]}/${gh[2]}`, what: "", details: "", slug: cleanName(gh[2]) };
  }

  const html = await getText(url);
  const title = extractTitle(html);
  const what = extractDescription(html);
  let host = "";
  try { host = new URL(url).host.replace(/^www\./, ""); } catch (e) { host = ""; }
  return {
    source: host || "web",
    title: title || slugFromUrl(url) || host,
    what,
    details: "",
    slug: slugFromUrl(url) || host,
  };
};

module.exports = async (params, settings) => {
  const { app, quickAddApi } = params;
  const moment = window.moment;
  const day = moment().format("YYYY-MM-DD");

  // 1. ссылка: подсказываем то, что в буфере
  let clip = "";
  try {
    clip = String(await navigator.clipboard.readText()).trim();
  } catch (e) { clip = ""; }
  const prefilled = /^https?:\/\//i.test(clip) ? clip : "";

  let raw = "";
  try {
    raw = await quickAddApi.inputPrompt("Ссылка", "URL (Enter — взять из буфера)", prefilled);
  } catch (e) {
    return;
  }
  const url = normalizeUrl(raw || prefilled);
  if (!url) {
    new Notice("Не похоже на ссылку: " + String(raw || "").slice(0, 60));
    return;
  }

  // 2. категория
  let category = CATEGORIES[0];
  try {
    const labels = CATEGORIES.map((c) => c + (c === CATEGORIES[0] ? "  ← Enter" : ""));
    const picked = await quickAddApi.suggester(labels, CATEGORIES);
    if (picked) category = picked;
  } catch (e) { /* остаётся первая */ }

  // 3. зачем
  let why = "";
  try {
    why = String((await quickAddApi.inputPrompt("Зачем мне это?", "одна строка, Enter — пропустить", "")) || "").trim();
  } catch (e) { why = ""; }

  // 4. метаданные
  const meta = await fetchMeta(url);

  // 5. заметка
  const folder = INBOX.replace(/\/+$/, "");
  const parts = folder.split("/").filter(Boolean);
  let current = "";
  for (const part of parts) {
    current = current ? current + "/" + part : part;
    if (!app.vault.getAbstractFileByPath(current)) {
      try { await app.vault.createFolder(current); } catch (e) { /* уже есть */ }
    }
  }

  // Хаб-категория: заметка 00_категория создаётся при первом захвате,
  // чтобы не заводить пустые MOC заранее.
  let mocName = "";
  const wantedMoc = MOC_BY_CATEGORY[category];
  if (wantedMoc) {
    const mocPath = "base/" + wantedMoc + ".md";
    if (!app.vault.getAbstractFileByPath(mocPath)) {
      try { await app.vault.create(mocPath, mocTemplate(wantedMoc)); } catch (e) { /* уже создан */ }
    }
    mocName = wantedMoc;
  }

  const baseName = cleanName(meta.slug) || "ссылка";
  let path = `${folder}/${baseName}.md`;
  let n = 2;
  while (app.vault.getAbstractFileByPath(path)) {
    path = `${folder}/${baseName} ${n}.md`;
    n += 1;
  }

  const lines = [
    "---",
    `тип: ${category}`,
    `url: ${url}`,
    `источник: ${meta.source || "web"}`,
    `дата: ${day}`,
    "---",
    "",
    `# ${meta.title || baseName}`,
    "",
  ];
  if (meta.what) lines.push(`**Что:** ${meta.what}`, "");
  if (meta.details) lines.push(`**Детали:** ${meta.details}`, "");
  if (why) lines.push(`**Зачем мне:** ${why}`, "");
  lines.push(`[Открыть источник](${url})`, "");
  if (mocName) lines.push(`Связи: [[${mocName}]]`, "");

  try {
    await app.vault.create(path, lines.join("\n"));
  } catch (e) {
    new Notice("Не смог создать заметку: " + e.message);
    return;
  }

  new Notice(`✓ ${category}: ${meta.title || baseName}`, 4000);
  try {
    await app.workspace.openLinkText(path.replace(/\.md$/, ""), "", false);
  } catch (e) { /* не критично */ }
};
