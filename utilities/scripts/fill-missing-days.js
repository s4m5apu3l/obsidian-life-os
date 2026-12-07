/*
 * fill-missing-days.js
 *
 * Дозаполняет пропущенные ежедневные заметки, чтобы не создавать их руками.
 *
 * Режимы:
 *   mode: "auto"  — тихо проверяет последние autoDays дней (по умолчанию 14)
 *                   и создаёт пропуски от первой недавней заметки до вчера.
 *                   Опция fillLeading=true заполняет и дни до первой заметки
 *                   в окне (кнопка «Дозаполнить» на панели). Если в окне
 *                   вообще нет заметок — ничего не создаёт.
 *   mode: "ask"   — спрашивает дату начала и заполняет до вчера
 *                   (не больше manualDays дней за запуск; если диапазон
 *                   длиннее, сообщает, с какого дня продолжить).
 *
 * Подключение в QuickAdd: одноимённый UserScript в макросе.
 * Запуск на старте: у макроса включён "Run on startup".
 */

const DEFAULTS = {
    mode: "auto",
    folder: "journal/daily",
    template: "utilities/templates/daily-note.md",
    autoDays: 14,
    manualDays: 31,
    createToday: false,
    fillLeading: false,
};

const FALLBACK_TEMPLATE = [
    "---",
    "самоощущение:",
    "желание действовать:",
    "date: {{date:YYYY-MM-DD}}",
    "---",
    "## Задачи на день",
    "",
    "# Санаалар",
    "",
    "---",
    "## 🎞️ Дневник памяти",
    "**Слово дня:**",
    "**Яркие события:**",
    "-",
    "## Сон",
    "",
].join("\n");

const pad2 = (n) => String(n).padStart(2, "0");
const dateKey = (d) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const normalizeDate = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const MONTH_NAMES = [
    "january",
    "february",
    "march",
    "april",
    "may",
    "june",
    "july",
    "august",
    "september",
    "october",
    "november",
    "december",
];

function parseKey(value) {
    const m = String(value || "").match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!m) return null;
    const year = Number(m[1]);
    const month = Number(m[2]);
    const day = Number(m[3]);
    const d = new Date(year, month - 1, day);
    if (
        Number.isNaN(d.getTime()) ||
        d.getFullYear() !== year ||
        d.getMonth() + 1 !== month ||
        d.getDate() !== day
    ) {
        return null;
    }
    return d;
}

function todayLocal() {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), now.getDate());
}

function renderTemplate(template, date) {
    const momentFn = typeof window !== "undefined" ? window.moment : null;
    const m = momentFn ? momentFn(date) : null;
    const fallback = {
        "YYYY-MM-DD": dateKey(date),
        "DD-MM-YYYY": `${pad2(date.getDate())}-${pad2(date.getMonth() + 1)}-${date.getFullYear()}`,
        "HH:mm": `${pad2(date.getHours())}:${pad2(date.getMinutes())}`,
    };

    return String(template).replace(
        /\{\{\s*(date|time)\s*(?::\s*([^}]+?))?\s*\}\}/g,
        (_match, kind, format) => {
            const fmt = String(format || (kind === "date" ? "YYYY-MM-DD" : "HH:mm")).trim();
            if (m && m.isValid()) return m.format(fmt);
            return fallback[fmt] ?? "";
        }
    );
}

function collectExisting(app, folder) {
    const notes = new Map();
    const foldersByMonth = new Map();
    const prefix = String(folder).replace(/\/+$/, "") + "/";

    for (const file of app.vault.getMarkdownFiles()) {
        if (!file.path.startsWith(prefix)) continue;
        const match = file.basename.match(/^(\d{4})-(\d{2})-(\d{2})$/);
        if (!match) continue;

        notes.set(file.basename, file.path);
        const monthKey = `${match[1]}-${match[2]}`;
        const dir = file.path.slice(0, file.path.lastIndexOf("/"));
        if (!foldersByMonth.has(monthKey)) foldersByMonth.set(monthKey, dir);
    }

    return { notes, foldersByMonth };
}

function folderForDate(date, today, rootFolder, foldersByMonth) {
    // Конвенция vault: текущий месяц — плоско в journal/daily,
    // завершённые месяцы — в journal/daily/YYYY/MM_month. Если у месяца
    // уже есть папка (например, 10_october), берём её.
    const isCurrentMonth =
        date.getFullYear() === today.getFullYear() && date.getMonth() === today.getMonth();
    if (isCurrentMonth) return rootFolder;

    const monthKey = `${date.getFullYear()}-${pad2(date.getMonth() + 1)}`;
    if (foldersByMonth.has(monthKey)) return foldersByMonth.get(monthKey);

    return `${rootFolder}/${date.getFullYear()}/${pad2(date.getMonth() + 1)}_${MONTH_NAMES[date.getMonth()]}`;
}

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

function injectMissedCallout(content, key, eol) {
    const callout = [
        "> [!warning]- Пропущенный день",
        `> Заметка создана автоматически ${key}. Заполни задним числом: самоощущение, привычки, сон и записи.`,
        "",
        "",
    ].join(eol);

    const frontmatter = content.match(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/);
    if (!frontmatter) return callout + content;

    let head = content.slice(0, frontmatter[0].length);
    if (!/[\r\n]$/.test(head)) head += eol;
    return head + eol + callout + content.slice(frontmatter[0].length);
}

async function fillMissingDays(params, settings) {
    const app = params && params.app;
    const api = params && params.quickAddApi;
    if (!app) throw new Error("fill-missing-days: не передан app");

    if (typeof window !== "undefined") {
        window.ompFillMissingDays = (options = {}) =>
            fillMissingDays({ app }, { ...DEFAULTS, ...options });
    }

    const cfg = { ...DEFAULTS, ...(settings || {}) };

    if (app.workspace && typeof app.workspace.onLayoutReady === "function") {
        await new Promise((resolve) => app.workspace.onLayoutReady(resolve));
    }

    const today = todayLocal();
    const end = cfg.createToday ? today : addDays(today, -1);
    const maxDays = Math.max(1, Number(cfg.mode === "ask" ? cfg.manualDays : cfg.autoDays) || 1);
    const windowStart = addDays(today, -(maxDays - 1));

    let start = null;
    let rangeEnd = end;

    if (cfg.mode === "ask") {
        let input = "";
        try {
            input = await api.inputPrompt(
                `С какого дня дозаполнить? (YYYY-MM-DD, Enter = авто, до ${maxDays} дн. за запуск)`,
                "YYYY-MM-DD",
                ""
            );
        } catch (error) {
            return [];
        }

        input = String(input || "").trim();
        if (input) {
            start = parseKey(input);
            if (!start) {
                new Notice("Не понял дату. Нужен формат YYYY-MM-DD.");
                return [];
            }
            rangeEnd = addDays(start, maxDays - 1);
            if (rangeEnd > end) rangeEnd = end;
        }
    }

    const { notes: existing, foldersByMonth } = collectExisting(app, cfg.folder);

    if (!start) {
        // Авто: заполняем пропуски от первой недавней заметки до вчера.
        // fillLeading=true дополнительно заполняет дни до первой заметки
        // в окне (используется кнопкой «Дозаполнить» на панели).
        let firstRecent = null;
        for (const key of existing) {
            const d = parseKey(key);
            if (!d || d < windowStart || d > today) continue;
            if (!firstRecent || d < firstRecent) firstRecent = d;
        }
        if (!firstRecent) return [];
        start = cfg.fillLeading ? windowStart : firstRecent;
    }

    start = normalizeDate(start);
    if (start > end) return [];

    const templateFile = app.vault.getAbstractFileByPath(cfg.template);
    let template;
    if (templateFile) {
        template = await app.vault.read(templateFile);
    } else {
        new Notice(`Шаблон не найден: ${cfg.template}. Использую минимальный.`);
        template = FALLBACK_TEMPLATE;
    }

    const eol = template.includes("\r\n") ? "\r\n" : "\n";
    const rootFolder = String(cfg.folder).replace(/\/+$/, "");
    const ensuredFolders = new Set();

    const created = [];
    for (let d = start; d <= rangeEnd; d = addDays(d, 1)) {
        const key = dateKey(d);
        if (existing.has(key)) continue;

        const targetFolder = folderForDate(d, today, rootFolder, foldersByMonth);
        if (!ensuredFolders.has(targetFolder)) {
            await ensureFolder(app, targetFolder);
            ensuredFolders.add(targetFolder);
        }

        const path = `${targetFolder}/${key}.md`;
        if (app.vault.getAbstractFileByPath(path)) continue;

        try {
            const content = injectMissedCallout(renderTemplate(template, d), key, eol);
            await app.vault.create(path, content);
            created.push(key);
        } catch (error) {
            console.error(`[fill-missing-days] ${key}:`, error);
        }
    }

    if (created.length) {
        const shown = created.slice(0, 5).join(", ") + (created.length > 5 ? "…" : "");
        new Notice(`Дозаполнено ${created.length} дн.: ${shown}`, 8000);
    }

    if (rangeEnd < end) {
        new Notice(`Дошёл до ${dateKey(rangeEnd)}. Продолжить с ${dateKey(addDays(rangeEnd, 1))}.`, 8000);
    }

    return created;
}

module.exports = async (params, settings) => fillMissingDays(params, settings);
module.exports.fillMissingDays = fillMissingDays;
module.exports.renderTemplate = renderTemplate;
module.exports.dateKey = dateKey;

