/*
 * new-birthday.js
 *
 * Добавляет день рождения в канбан «Днюхи» в колонку нужного месяца.
 *
 * Зачем: раньше было 12 отдельных Capture-команд «ДР январь … ДР декабрь»,
 * каждая со своим insertAfter. Одна команда проще: месяц считается из даты.
 *
 * Формат карточки:
 *   - [ ] др у [[Имя]] #задача/день_рождения 🔁 every year 📅 YYYY-MM-DD
 *
 * Подключение: QuickAdd → Macro «ДР» → UserScript utilities/scripts/new-birthday.js.
 */

const BOARD = "journal/tasks/kanban/Днюхи.md";

const MONTHS = [
    "январь",
    "февраль",
    "март",
    "апрель",
    "май",
    "июнь",
    "июль",
    "август",
    "сентябрь",
    "октябрь",
    "ноябрь",
    "декабрь",
];

const pad2 = n => String(n).padStart(2, "0");

// «12.03», «12,03», «12-03», «1.3.1990», «1990-03-12» → { month, day }
function parseBirthday(input) {
    const s = String(input || "").trim().replace(/,/g, ".");
    if (!s) return null;

    const iso = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
    if (iso) {
        const month = Number(iso[2]);
        const day = Number(iso[3]);
        return isValid(month, day) ? { month, day } : null;
    }

    const dotted = s.match(/^(\d{1,2})[.\-/](\d{1,2})(?:[.\-/](\d{2,4}))?$/);
    if (dotted) {
        const day = Number(dotted[1]);
        const month = Number(dotted[2]);
        return isValid(month, day) ? { month, day } : null;
    }

    return null;
}

function isValid(month, day) {
    if (!(month >= 1 && month <= 12)) return false;
    if (!(day >= 1 && day <= 31)) return false;
    const probe = new Date(2024, month - 1, day); // 2024 — високосный, 29.02 пройдёт
    return probe.getMonth() === month - 1 && probe.getDate() === day;
}

// Ближайшее наступление дня рождения: этот год, если дата ещё не прошла, иначе следующий.
// 29.02 в невисокосный год прижимается к последнему дню месяца (28.02).
function nextOccurrence(month, day, today) {
    const make = year => {
        const lastDay = new Date(year, month, 0).getDate();
        return new Date(year, month - 1, Math.min(day, lastDay));
    };
    const thisYear = make(today.getFullYear());
    const cutoff = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    if (thisYear >= cutoff) return thisYear;
    return make(today.getFullYear() + 1);
}

function cardLine(name, when) {
    return `- [ ] др у [[${name}]] #задача/день_рождения 🔁 every year 📅 ${when.getFullYear()}-${pad2(when.getMonth() + 1)}-${pad2(when.getDate())}`;
}

// Вставляет строку сразу после заголовка колонки, пропуская пустые строки под ним.
function insertUnderHeading(text, heading, line) {
    const lines = text.split("\n");
    const idx = lines.findIndex(l => l.trim() === heading);
    if (idx === -1) return null;

    let at = idx + 1;
    while (at < lines.length && lines[at].trim() === "") at++;
    lines.splice(at, 0, line);
    return lines.join("\n");
}

function hasSameCard(text, heading, name) {
    const lines = text.split("\n");
    const start = lines.findIndex(l => l.trim() === heading);
    if (start === -1) return false;

    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const re = new RegExp(`др у \\[\\[${escaped}\\]\\]`, "i");
    for (let i = start + 1; i < lines.length; i++) {
        if (lines[i].startsWith("## ")) break;
        if (re.test(lines[i])) return true;
    }
    return false;
}

module.exports = async (params, settings) => {
    const { app, quickAddApi } = params;
    const openAfter = !settings || settings.openFile !== false;

    let name = "";
    try {
        name = await quickAddApi.inputPrompt("Имя:", "как зовут?");
    } catch (e) {
        return;
    }
    name = String(name || "").trim();
    if (!name) return;

    let rawDate = "";
    try {
        rawDate = await quickAddApi.inputPrompt("Дата рождения:", "ДД.ММ или ГГГГ-ММ-ДД");
    } catch (e) {
        return;
    }

    const parsed = parseBirthday(rawDate);
    if (!parsed) {
        new Notice("Не понял дату. Нужно 12.03, 12.03.1990 или 1990-03-12.");
        return;
    }

    const when = nextOccurrence(parsed.month, parsed.day, new Date());
    const heading = `## ${MONTHS[parsed.month - 1]}`;
    const line = cardLine(name, when);

    const file = app.vault.getAbstractFileByPath(BOARD);
    if (!file) {
        new Notice(`Нет файла ${BOARD}`);
        return;
    }

    const text = await app.vault.read(file);

    if (hasSameCard(text, heading, name)) {
        new Notice(`${name} уже есть в колонке «${heading.slice(3)}»`);
        if (openAfter) await app.workspace.getLeaf(false).openFile(file);
        return;
    }

    const updated = insertUnderHeading(text, heading, line);
    if (updated === null) {
        new Notice(`В ${BOARD} нет колонки «${heading}»`);
        return;
    }

    await app.vault.modify(file, updated);
    new Notice(`ДР: ${name} → ${heading.slice(3)}, ${when.getFullYear()}`);
    if (openAfter) await app.workspace.getLeaf(false).openFile(file);
};

module.exports._test = { parseBirthday, nextOccurrence, insertUnderHeading, hasSameCard, MONTHS };
