// =============================================================
// Tasks Calendar — view.js (optimized + DOM fix)
// =============================================================
// Главный фикс: dv.el() рендерит HTML асинхронно через MarkdownRenderer,
// поэтому кнопки не существуют в DOM, когда код их ищет.
// Решение: все структурные элементы создаём через createElement + innerHTML
// (синхронно), dv.el используется только для корневого контейнера.
// =============================================================

"use strict";

// ── 0. Входные параметры ──────────────────────────────────────
const {
	pages,
	view,
	firstDayOfWeek,
	globalTaskFilter,
	dailyNoteFolder,
	css,
	options,
} = input;

let { dailyNoteFormat, startPosition, upcomingDays } = input;

// ── 1. Валидация ──────────────────────────────────────────────
function showError(msg) {
	dv.span(`> [!ERROR] ${msg}`);
}

if (!pages && pages !== "") {
	showError(
		'Missing pages parameter\n> \n> Please set the pages parameter like\n> \n> `pages: ""`',
	);
	return false;
}
if (!options.includes("style")) {
	showError(
		'Missing style parameter\n> \n> Please set a style inside options parameter like\n> \n> `options: "style1"`',
	);
	return false;
}
if (!view) {
	showError(
		'Missing view parameter\n> \n> Please set a default view inside view parameter like\n> \n> `view: "month"`',
	);
	return false;
}
if (firstDayOfWeek) {
	if (firstDayOfWeek.match(/[|\\0123456]/g) == null) {
		showError(
			"Wrong value inside firstDayOfWeek parameter\n> \n> Please choose a number between 0 and 6",
		);
		return false;
	}
} else {
	showError(
		'Missing firstDayOfWeek parameter\n> \n> Please set the first day of the week inside firstDayOfWeek parameter like\n> \n> `firstDayOfWeek: "1"`',
	);
	return false;
}
if (startPosition && !startPosition.match(/\d{4}-\d{1,2}/gm)) {
	showError(
		"Wrong startPosition format\n> \n> Please set a startPosition with the following format\n> \n> Month: `YYYY-MM` | Week: `YYYY-ww`",
	);
	return false;
}
if (dailyNoteFormat) {
	const v = dailyNoteFormat.match(/[|\\YMDWwd.,-: \[\]]/g);
	if (!v || v.length !== dailyNoteFormat.length) {
		showError("The `dailyNoteFormat` contains invalid characters");
		return false;
	}
}

// ── 2. Константы ─────────────────────────────────────────────
if (!dailyNoteFormat) dailyNoteFormat = "YYYY-MM-DD";
if (!upcomingDays) upcomingDays = 7;

const LIGHTER = 25;
const DARKER = -40;
const WEEK_STYLES = 11;
const MAX_REM = 99;
const FDOW = parseInt(firstDayOfWeek, 10);

const tToday = moment().format("YYYY-MM-DD");
const tMonth = moment().format("M");
const tDay = moment().format("d");
const tYear = moment().format("YYYY");
const tid = Date.now();

let selectedDate;
if (startPosition) {
	if (view === "week")
		selectedDate = moment(startPosition, "YYYY-ww").startOf("week");
	else selectedDate = moment(startPosition, "YYYY-MM").date(1);
} else {
	if (view === "week") selectedDate = moment().startOf("week");
	else selectedDate = moment().date(1);
}

// ── 3. Иконки ─────────────────────────────────────────────────
const ICONS = {
	arrowLeft: `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="19" y1="12" x2="5" y2="12"></line><polyline points="12 19 5 12 12 5"></polyline></svg>`,
	arrowRight: `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="5" y1="12" x2="19" y2="12"></line><polyline points="12 5 19 12 12 19"></polyline></svg>`,
	filter: `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3"></polygon></svg>`,
	month: `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect><line x1="16" y1="2" x2="16" y2="6"></line><line x1="8" y1="2" x2="8" y2="6"></line><line x1="3" y1="10" x2="21" y2="10"></line><path d="M8 14h.01"></path><path d="M12 14h.01"></path><path d="M16 14h.01"></path><path d="M8 18h.01"></path><path d="M12 18h.01"></path><path d="M16 18h.01"></path></svg>`,
	week: `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect><line x1="16" y1="2" x2="16" y2="6"></line><line x1="8" y1="2" x2="8" y2="6"></line><line x1="3" y1="10" x2="21" y2="10"></line><path d="M17 14h-6"></path><path d="M13 18H7"></path><path d="M7 14h.01"></path><path d="M17 18h.01"></path></svg>`,
	list: `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="8" y1="6" x2="21" y2="6"></line><line x1="8" y1="12" x2="21" y2="12"></line><line x1="8" y1="18" x2="21" y2="18"></line><line x1="3" y1="6" x2="3.01" y2="6"></line><line x1="3" y1="12" x2="3.01" y2="12"></line><line x1="3" y1="18" x2="3.01" y2="18"></line></svg>`,
	calendarClock: `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 7.5V6a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h3.5"></path><path d="M16 2v4"></path><path d="M8 2v4"></path><path d="M3 10h5"></path><path d="M17.5 17.5 16 16.25V14"></path><path d="M22 16a6 6 0 1 1-12 0 6 6 0 0 1 12 0Z"></path></svg>`,
	calendarCheck: `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect><line x1="16" y1="2" x2="16" y2="6"></line><line x1="8" y1="2" x2="8" y2="6"></line><line x1="3" y1="10" x2="21" y2="10"></line><path d="m9 16 2 2 4-4"></path></svg>`,
	calendarHeart: `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 10V6a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v14c0 1.1.9 2 2 2h7"></path><path d="M16 2v4"></path><path d="M8 2v4"></path><path d="M3 10h18"></path><path d="M21.29 14.7a2.43 2.43 0 0 0-2.65-.52c-.3.12-.57.3-.8.53l-.34.34-.35-.34a2.43 2.43 0 0 0-2.65-.53c-.3.12-.56.3-.79.53-.95.94-1 2.53.2 3.74L17.5 22l3.6-3.55c1.2-1.21 1.14-2.8.19-3.74Z"></path></svg>`,
};

const TASK_ICONS = {
	done: "✅",
	due: "📅",
	scheduled: "⏳",
	recurrence: "🔁",
	overdue: "⚠️",
	process: "⏺️",
	cancelled: "🚫",
	start: "🛫",
	dailyNote: "📄",
};

// ── 4. DOM-хелпер (синхронный!) ───────────────────────────────
// КЛЮЧЕВОЙ ФИК: создаём элементы через нативный DOM API,
// а не через dv.el() который рендерит контент асинхронно.
// После mkEl() элемент и все его дочерние узлы сразу доступны.
function mkEl(tag, innerHTML, cls, attrs) {
	const el = document.createElement(tag);
	if (cls) el.className = cls;
	if (innerHTML) el.innerHTML = innerHTML;
	if (attrs) Object.entries(attrs).forEach(([k, v]) => el.setAttribute(k, v));
	return el;
}

// Корневой контейнер через dv.el (нужен для биндинга Dataview)
const rootNode = dv.el("div", "", {
	cls: `tasksCalendar ${options}`,
	attr: {
		id: `tasksCalendar${tid}`,
		view,
		style: "position:relative;-webkit-user-select:none!important",
	},
});

// Dataview оборачивает пустой контент в <span>, добавляем к нему.
// Если span нет — добавляем прямо в rootNode.
function getContainer() {
	return rootNode.querySelector("span") || rootNode;
}

if (css) {
	rootNode.appendChild(mkEl("style", css));
}

// ── 5. Утилиты ────────────────────────────────────────────────
function capitalize(str) {
	return str[0].toUpperCase() + str.slice(1);
}

function escapeHtml(str) {
	return String(str ?? "")
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
		.replace(/"/g, "&quot;")
		.replace(/'/g, "&#39;");
}

function getFilename(path) {
	return (
		(path.match(/^(?:.*\/)?([^\/]+?|)(?=(?:\.[^\/.]*)?$)/) || [])[1] || path
	);
}

function transColor(color, percent) {
	const num = parseInt(color.replace("#", ""), 16);
	const amt = Math.round(2.55 * percent);
	const R = Math.min(255, Math.max(0, (num >> 16) + amt));
	const G = Math.min(255, Math.max(0, ((num >> 8) & 0xff) + amt));
	const B = Math.min(255, Math.max(0, (num & 0xff) + amt));
	return "#" + ((1 << 24) | (R << 16) | (G << 8) | B).toString(16).slice(1);
}

function momentToRegex(fmt) {
	return new RegExp(
		"^(" +
			fmt
				.replace(/\./g, "\\.")
				.replace(/,/g, "\\,")
				.replace(/-/g, "\\-")
				.replace(/:/g, "\\:")
				.replace(/ /g, "\\s")
				.replace("dddd", "\\w{1,}")
				.replace("ddd", "\\w{1,3}")
				.replace("dd", "\\w{2}")
				.replace("d", "\\d{1}")
				.replace("YYYY", "\\d{4}")
				.replace("YY", "\\d{2}")
				.replace("MMMM", "\\w{1,}")
				.replace("MMM", "\\w{3}")
				.replace("MM", "\\d{2}")
				.replace("DDDD", "\\d{3}")
				.replace("DDD", "\\d{1,3}")
				.replace("DD", "\\d{2}")
				.replace("D", "\\d{1,2}")
				.replace("ww", "\\d{1,2}") +
			")$",
	);
}

const dailyNoteRegEx = momentToRegex(dailyNoteFormat);

// Существующие daily-заметки: ссылка из календаря должна вести на реальный путь
// (включая месячные подпапки), а не на плоский journal/daily/YYYY-MM-DD.
const dailyNotePathByDate = new Map();
for (const file of app.vault.getMarkdownFiles()) {
	if (!file.path.startsWith("journal/daily/")) continue;
	const m = file.basename.match(/^(\d{4}-\d{2}-\d{2})$/);
	if (m) dailyNotePathByDate.set(m[1], file.path.replace(/\.md$/, ""));
}

// ── 6. Загрузка задач ─────────────────────────────────────────
let rawTasks;
if (pages === "") {
	rawTasks = dv.pages().file.tasks;
} else if (typeof pages === "string" && pages.startsWith("dv.pages")) {
	const m = pages.match(/dv\.pages\((.+)\)/);
	rawTasks = m ? dv.pages(JSON.parse(m[1])).file.tasks : dv.pages().file.tasks;
} else if (Array.isArray(pages) && pages.every((p) => p.task)) {
	rawTasks = pages;
} else {
	rawTasks = dv.pages(pages).file.tasks;
}

// ── 7. Парсинг метаданных (без мутации) ───────────────────────
function parseTasks(raw) {
	const result = [];
	for (let i = 0; i < raw.length; i++) {
		const src = raw[i];
		let text = src.text;
		const t = Object.assign({}, src);

		const fname = getFilename(src.path);
		const dnMatch = fname.match(dailyNoteRegEx);
		if (dnMatch && !text.match(/\d{4}-\d{2}-\d{2}/)) {
			t.dailyNote = moment(dnMatch[1], dailyNoteFormat).format("YYYY-MM-DD");
		}

		const due = text.match(/📅\W(\d{4}-\d{2}-\d{2})/);
		if (due) {
			t.due = due[1];
			text = text.replace(due[0], "");
		}
		const st = text.match(/🛫\W(\d{4}-\d{2}-\d{2})/);
		if (st) {
			t.start = st[1];
			text = text.replace(st[0], "");
		}
		const sc = text.match(/⏳\W(\d{4}-\d{2}-\d{2})/);
		if (sc) {
			t.scheduled = sc[1];
			text = text.replace(sc[0], "");
		}
		const comp = text.match(/✅\W(\d{4}-\d{2}-\d{2})/);
		if (comp) {
			t.completion = comp[1];
			text = text.replace(comp[0], "");
		}

		if (text.includes("🔁")) {
			t.recurrence = true;
			text = text.substring(0, text.indexOf("🔁"));
		}

		t.priority = text.includes("🔽")
			? "D"
			: text.includes("🔼")
				? "B"
				: text.includes("⏫")
					? "A"
					: "C";

		const filterTag = globalTaskFilter || "#task";
		t.text = text
			.replaceAll(filterTag, "")
			.replaceAll("[[", "")
			.replaceAll("]]", "")
			.replace(/\[.*?\]/gm, "")
			.trim();
		result.push(t);
	}
	return result;
}

const tasks = parseTasks(rawTasks);

// КЕШ МЕТАДАННЫХ: Собираем всё один раз, чтобы не дергать dv.pages в цикле
const metaCache = new Map();
const uniquePaths = [...new Set(tasks.map(t => t.link.path))];
uniquePaths.forEach(path => {
	try {
		const page = dv.page(path);
		if (page) {
			metaCache.set(path, {
				color: page.color || "",
				textColor: page.textColor || "",
				icon: page.icon || ""
			});
		}
	} catch (e) {}
});

// ── 8. Индексирование — O(n) один раз, O(1) на ячейку ────────
function buildIndex() {
	const idx = {
		done: new Map(),
		doneNoDates: new Map(),
		due: new Map(),
		recurrence: new Map(),
		start: new Map(),
		scheduled: new Map(),
		dailyNote: new Map(),
		cancelled: new Map(),
		overduePool: [],
		processPool: [],
	};

	function push(map, key, val) {
		if (!key) return;
		const arr = map.get(key);
		if (arr) arr.push(val);
		else map.set(key, [val]);
	}

	for (const t of tasks) {
		const done = t.completed && t.checked;
		if (done) {
			if (t.completion) push(idx.done, t.completion, t);
			else if (t.due) push(idx.doneNoDates, t.due, t);
			if (t.due) push(idx.cancelled, t.due, t);
		} else {
			if (t.due && !t.recurrence) push(idx.due, t.due, t);
			if (t.due && t.recurrence) push(idx.recurrence, t.due, t);
			if (t.start) push(idx.start, t.start, t);
			if (t.scheduled) push(idx.scheduled, t.scheduled, t);
			if (t.dailyNote) push(idx.dailyNote, t.dailyNote, t);
			if (t.due && !t.recurrence) idx.overduePool.push(t);
			if (t.start && t.due) idx.processPool.push(t);
		}
	}

	// Сортируем пулы для быстрой фильтрации
	idx.overduePool.sort((a, b) => a.due.localeCompare(b.due));
	idx.processPool.sort((a, b) => a.start.localeCompare(b.start));

	return idx;
}

const idx = buildIndex();

function getTasks(date) {
	// Оптимизация overdue: так как overduePool отсортирован по due,
	// мы можем просто отсечь всё, что позже даты.
	const overdue = [];
	for (const t of idx.overduePool) {
		if (t.due < date) overdue.push(t);
		else break;
	}

	// Оптимизация process: фильтруем только те, что уже начались.
	const process = [];
	for (const t of idx.processPool) {
		if (t.start < date) {
			if (t.due > date) process.push(t);
		} else break;
	}

	return {
		done: [...(idx.done.get(date) || []), ...(idx.doneNoDates.get(date) || [])],
		due: idx.due.get(date) || [],
		recurrence: idx.recurrence.get(date) || [],
		start: idx.start.get(date) || [],
		scheduled: idx.scheduled.get(date) || [],
		dailyNote: idx.dailyNote.get(date) || [],
		cancelled: idx.cancelled.get(date) || [],
		overdue,
		process,
	};
}

// ── 9. Рендеринг задач ────────────────────────────────────────
function getMetaFromNote(task, key) {
	const meta = metaCache.get(task.link.path);
	return meta ? meta[key] : "";
}

function buildTaskStyle(nc, tc) {
	if (nc && tc)
		return `--task-background:${nc}33;--task-color:${nc};--dark-task-text-color:${tc};--light-task-text-color:${tc}`;
	if (nc)
		return `--task-background:${nc}33;--task-color:${nc};--dark-task-text-color:${transColor(nc, DARKER)};--light-task-text-color:${transColor(nc, LIGHTER)}`;
	if (tc)
		return `--task-background:#7D7D7D33;--task-color:#7D7D7D;--dark-task-text-color:${transColor(tc, DARKER)};--light-task-text-color:${transColor(tc, LIGHTER)}`;
	return `--task-background:#7D7D7D33;--task-color:#7D7D7D;--dark-task-text-color:${transColor("#7D7D7D", DARKER)};--light-task-text-color:${transColor("#7D7D7D", LIGHTER)}`;
}

function renderTask(obj, cls) {
	const nc = getMetaFromNote(obj, "color");
	const tc = getMetaFromNote(obj, "textColor");
	const ni = getMetaFromNote(obj, "icon");
	const text = escapeHtml(obj.text);
	const icon = TASK_ICONS[cls] || "";
	const file = escapeHtml(getFilename(obj.link.path));
	const sub = obj.header?.subpath;
	const href = escapeHtml(sub ? `${obj.link.path}#${sub}` : obj.link.path);
	const style = buildTaskStyle(nc, tc);
	const relative = obj.due ? moment(obj.due).fromNow() : "";
	const noteName = ni ? `${ni}&nbsp;${file}` : `${icon}&nbsp;${file}`;
	const extraCls = ni ? cls : `${cls} noNoteIcon`;
	return `<a class="internal-link" href="${href}"><div class="task ${extraCls}" style="${style}" title="${noteName}: ${text}"><div class="inner"><div class="note">${noteName}</div><div class="icon">${icon}</div><div class="description" data-relative="${relative}">${text}</div></div></div></a>`;
}

function sortTasks(arr) {
	return [...arr].sort((a, b) =>
		a.priority < b.priority
			? -1
			: a.priority > b.priority
				? 1
				: a.text < b.text
					? -1
					: a.text > b.text
						? 1
						: 0,
	);
}

function renderGroup(list, cls, parts) {
	for (const t of sortTasks(list)) parts.push(renderTask(t, cls));
}

function renderCellContent(date, td, isToday) {
	const parts = [];
	if (isToday) renderGroup(td.overdue, "overdue", parts);
	renderGroup(td.due, "due", parts);
	renderGroup(td.recurrence, "recurrence", parts);
	renderGroup(td.start, "start", parts);
	renderGroup(td.scheduled, "scheduled", parts);
	renderGroup(td.process, "process", parts);
	renderGroup(td.dailyNote, "dailyNote", parts);
	renderGroup(td.done, "done", parts);
	renderGroup(td.cancelled, "cancelled", parts);
	return parts.join("");
}

// ── 10. Статистика ────────────────────────────────────────────
function updateStatistic(c) {
	const total = c.due + c.done + c.overdue;
	const rem = total - c.done;
	const pct = total === 0 ? 100 : Math.round((100 / total) * c.done);
	const btn = rootNode.querySelector("button.statistic");
	if (!btn) return;

	btn.innerHTML =
		c.due === 0 && c.done === 0
			? ICONS.calendarHeart
			: rem > 0
				? ICONS.calendarClock
				: ICONS.calendarCheck;
	btn.setAttribute("data-percentage", pct);
	btn.setAttribute("data-remaining", rem > MAX_REM ? "⚠️" : rem);

	const set = (sel, txt) => {
		const el = rootNode.querySelector(sel);
		if (el) el.innerText = txt;
	};
	set("#statisticDone", `✅ Done: ${c.done}/${total}`);
	set("#statisticDue", `📅 Due: ${c.due}`);
	set("#statisticOverdue", `⚠️ Overdue: ${c.overdue}`);
	set("#statisticStart", `🛫 Start: ${c.start}`);
	set("#statisticScheduled", `⏳ Scheduled: ${c.scheduled}`);
	set("#statisticRecurrence", `🔁 Recurrence: ${c.recurrence}`);
	set("#statisticDailyNote", `📄 Daily Notes: ${c.dailyNote}`);
}

// ── 11. Кнопки ────────────────────────────────────────────────
function setButtons() {
	const html = [
		`<button class="filter">${ICONS.filter}</button>`,
		`<button class="listView" title="List">${ICONS.list}</button>`,
		`<button class="monthView" title="Month">${ICONS.month}</button>`,
		`<button class="weekView" title="Week">${ICONS.week}</button>`,
		`<button class="current"></button>`,
		`<button class="previous">${ICONS.arrowLeft}</button>`,
		`<button class="next">${ICONS.arrowRight}</button>`,
		`<button class="statistic" data-percentage="" data-remaining=""></button>`,
	].join("");
	getContainer().appendChild(mkEl("div", html, "buttons"));
	bindButtonEvents();
}

function bindButtonEvents() {
	rootNode.querySelectorAll("button").forEach((btn) => {
		btn.addEventListener("click", () => {
			const av = rootNode.getAttribute("view");
			const cls = btn.className;

			if (cls === "previous") {
				if (av === "month") {
					selectedDate = moment(selectedDate).subtract(1, "months");
					getMonth(selectedDate);
				} else if (av === "week") {
					selectedDate = moment(selectedDate)
						.subtract(7, "days")
						.startOf("week");
					getWeek(selectedDate);
				} else {
					selectedDate = moment(selectedDate).subtract(1, "months");
					getList(selectedDate);
				}
			} else if (cls === "next") {
				if (av === "month") {
					selectedDate = moment(selectedDate).add(1, "months");
					getMonth(selectedDate);
				} else if (av === "week") {
					selectedDate = moment(selectedDate).add(7, "days").startOf("week");
					getWeek(selectedDate);
				} else {
					selectedDate = moment(selectedDate).add(1, "months");
					getList(selectedDate);
				}
			} else if (cls === "current") {
				if (av === "month") {
					selectedDate = moment().date(1);
					getMonth(selectedDate);
				} else if (av === "week") {
					selectedDate = moment().startOf("week");
					getWeek(selectedDate);
				} else {
					selectedDate = moment().date(1);
					getList(selectedDate);
				}
			} else if (cls === "filter") {
				rootNode.classList.toggle("filter");
				rootNode.querySelector("#statisticDone")?.classList.remove("active");
				rootNode.classList.remove("focusDone");
			} else if (cls === "monthView") {
				selectedDate =
					moment().format("MM-YYYY") !== moment(selectedDate).format("MM-YYYY")
						? moment(selectedDate).date(1)
						: moment().date(1);
				getMonth(selectedDate);
			} else if (cls === "listView") {
				selectedDate =
					moment().format("MM-YYYY") !== moment(selectedDate).format("MM-YYYY")
						? moment(selectedDate).date(1)
						: moment().date(1);
				getList(selectedDate);
			} else if (cls === "weekView") {
				if (av === "week") {
					const ctx = rootNode.querySelector(".weekViewContext");
					if (ctx) {
						ctx.style.left = btn.offsetLeft + "px";
						ctx.classList.toggle("active");
						if (ctx.classList.contains("active")) {
							const close = () => {
								ctx.classList.remove("active");
								rootNode.removeEventListener("click", close);
							};
							setTimeout(() => rootNode.addEventListener("click", close), 100);
						}
					}
				} else {
					selectedDate =
						moment().format("MM-YYYY") !==
						moment(selectedDate).format("MM-YYYY")
							? moment(selectedDate).startOf("month").startOf("week")
							: moment().startOf("week");
					getWeek(selectedDate);
				}
			} else if (cls === "statistic") {
				rootNode.querySelector(".statisticPopup")?.classList.toggle("active");
			}
			btn.blur();
		});
	});
	rootNode.addEventListener("contextmenu", (e) => e.preventDefault());
}

// ── 12. Popup статистики ──────────────────────────────────────
function setStatisticPopUp() {
	const html = [
		`<li id="statisticDone"       data-group="done"></li>`,
		`<li id="statisticDue"        data-group="due"></li>`,
		`<li id="statisticOverdue"    data-group="overdue"></li>`,
		`<li class="break"></li>`,
		`<li id="statisticStart"      data-group="start"></li>`,
		`<li id="statisticScheduled"  data-group="scheduled"></li>`,
		`<li id="statisticRecurrence" data-group="recurrence"></li>`,
		`<li class="break"></li>`,
		`<li id="statisticDailyNote"  data-group="dailyNote"></li>`,
	].join("");
	getContainer().appendChild(mkEl("ul", html, "statisticPopup"));

	rootNode.querySelectorAll(".statisticPopup li").forEach((li) => {
		li.addEventListener("click", () => {
			const group = li.getAttribute("data-group");
			const isActive = li.classList.contains("active");
			rootNode
				.querySelectorAll(".statisticPopup li")
				.forEach((el) => el.classList.remove("active"));
			rootNode.classList.remove(
				...[...rootNode.classList].filter((c) => c.startsWith("focus")),
			);
			if (!isActive) {
				li.classList.add("active");
				rootNode.classList.add(`focus${capitalize(group)}`);
			}
		});
	});
}

// ── 13. Выбор стиля недели ────────────────────────────────────
function setWeekViewContext() {
	const activeStyle =
		[...rootNode.classList].find((c) => c.startsWith("style")) || "style1";
	const boxes = "<div class='box'></div>".repeat(7);
	let items = "";
	for (let i = 1; i <= WEEK_STYLES; i++) {
		items += `<li data-style="style${i}"><div class="liIcon iconStyle${i}">${boxes}</div>Style ${i}</li>`;
	}
	getContainer().appendChild(mkEl("ul", items, "weekViewContext"));
	rootNode
		.querySelector(`.weekViewContext li[data-style="${activeStyle}"]`)
		?.classList.add("active");

	rootNode.querySelectorAll(".weekViewContext li").forEach((li) => {
		li.addEventListener("click", () => {
			const style = li.getAttribute("data-style");
			rootNode
				.querySelectorAll(".weekViewContext li")
				.forEach((el) => el.classList.remove("active"));
			li.classList.add("active");
			rootNode.classList.remove(
				...[...rootNode.classList].filter((c) => c.startsWith("style")),
			);
			rootNode.classList.add(style);
			rootNode.querySelector(".weekViewContext")?.classList.remove("active");
		});
	});
}

// ── 14. Общие хелперы видов ───────────────────────────────────
function removeExistingView() {
	rootNode.querySelector(".grid")?.remove();
	rootNode.querySelector(".list")?.remove();
}

function setCurrentTitle(html) {
	const btn = rootNode.querySelector("button.current");
	if (btn) btn.innerHTML = html;
}

function dnPath(date) {
	if (dailyNotePathByDate.has(date)) return dailyNotePathByDate.get(date);
	return dailyNoteFolder ? `${dailyNoteFolder}/${date}` : date;
}

// ── 15. МЕСЯЧНЫЙ ВИД ─────────────────────────────────────────
function getMonth(month) {
	removeExistingView();
	setCurrentTitle(
		`<span>${moment(month).format("MMMM")}</span><span> ${moment(month).format("YYYY")}</span>`,
	);

	const fdm = parseInt(moment(month).format("d"), 10) || 7;
	const lastDate = parseInt(moment(month).endOf("month").format("D"), 10);
	const curMM = moment(month).format("MM");
	const monthName = moment(month)
		.format("MMM")
		.replace(".", "")
		.substring(0, 3);
	const c = {
		due: 0,
		done: 0,
		overdue: 0,
		start: 0,
		scheduled: 0,
		recurrence: 0,
		dailyNote: 0,
	};

	let heads = "<div class='gridHead'></div>";
	for (let h = 0 - fdm + FDOW; h < 7 - fdm + FDOW; h++) {
		const m = moment(month).add(h, "days");
		const wd = m.format("d");
		const name = m.format("ddd");
		const now =
			tDay === wd &&
			tMonth === moment(month).format("M") &&
			tYear === moment(month).format("YYYY");
		heads += `<div class="gridHead${now ? " today" : ""}" data-weekday="${wd}">${name}</div>`;
	}

	let wrappers = "";
	let starts = 0 - fdm + FDOW;

	for (let w = 1; w < 7; w++) {
		let inner = "";
		let weekNr = "";
		let yearNr = "";

		for (let i = starts; i < starts + 7; i++) {
			const m = moment(month).add(i, "days");
			const date = m.format("YYYY-MM-DD");
			const wd = m.format("d");
			const dayN = m.format("D");
			const isNM = dayN === "1";
			const isT = date === tToday;
			const isCM = m.format("MM") === curMM;

			if (i === starts) {
				weekNr = m.format("w");
				yearNr = m.format("YYYY");
			}

			const td = getTasks(date);
			const label = isNM ? m.format("D. MMM") : dayN;
			const content = renderCellContent(date, td, isT);

			if (isCM) {
				c.due +=
					td.due.length +
					td.recurrence.length +
					td.scheduled.length +
					td.dailyNote.length;
				c.done += td.done.length;
				c.start += td.start.length;
				c.scheduled += td.scheduled.length;
				c.recurrence += td.recurrence.length;
				c.dailyNote += td.dailyNote.length;
				if (isT) c.overdue = td.overdue.length;
			}

			let cls =
				i < 0
					? "prevMonth"
					: i >= lastDate
						? "nextMonth"
						: isT
							? "currentMonth today"
							: "currentMonth";
			if (isNM) cls += " newMonth";

			inner += `<div class="cell ${cls}" data-weekday="${wd}"><a class="internal-link cellName" href="${escapeHtml(dnPath(date))}">${label}</a><div class="cellContent">${content}</div></div>`;
		}
		wrappers += `<div class="wrapper"><div class="wrapperButton" data-week="${weekNr}" data-year="${yearNr}">W${weekNr}</div>${inner}</div>`;
		starts += 7;
	}

	const gridEl = mkEl(
		"div",
		`<div class="gridHeads">${heads}</div><div class="wrappers" data-month="${monthName}">${wrappers}</div>`,
		"grid",
	);
	getContainer().appendChild(gridEl);

	rootNode.querySelectorAll(".wrapperButton").forEach((btn) => {
		btn.addEventListener("click", () => {
			selectedDate = moment(btn.getAttribute("data-year"))
				.add(btn.getAttribute("data-week"), "weeks")
				.startOf("week");
			getWeek(selectedDate);
		});
	});

	updateStatistic(c);
	rootNode.setAttribute("view", "month");
}

// ── 16. НЕДЕЛЬНЫЙ ВИД ────────────────────────────────────────
function getWeek(week) {
	removeExistingView();
	const weekNr = moment(week).format("[W]w");
	setCurrentTitle(
		`<span>${moment(week).format("YYYY")}</span><span> ${weekNr}</span>`,
	);

	const cwd = parseInt(moment(week).format("d"), 10);
	const c = {
		due: 0,
		done: 0,
		overdue: 0,
		start: 0,
		scheduled: 0,
		recurrence: 0,
		dailyNote: 0,
	};
	let html = "";

	for (let i = 0 - cwd + FDOW; i < 7 - cwd + FDOW; i++) {
		const m = moment(week).add(i, "days");
		const date = m.format("YYYY-MM-DD");
		const wd = m.format("d");
		const isNM = m.format("D") === "1";
		const isT = date === tToday;
		const lbl = isNM ? m.format("ddd, D. MMM") : m.format("ddd D.");
		const td = getTasks(date);

		c.due +=
			td.due.length +
			td.recurrence.length +
			td.scheduled.length +
			td.dailyNote.length;
		c.done += td.done.length;
		c.start += td.start.length;
		c.scheduled += td.scheduled.length;
		c.recurrence += td.recurrence.length;
		c.dailyNote += td.dailyNote.length;
		if (isT) c.overdue = td.overdue.length;

		const cls = date < tToday ? "beforeToday" : isT ? "today" : "afterToday";
		html += `<div class="cell ${cls}" data-weekday="${wd}"><a class="internal-link cellName" href="${escapeHtml(dnPath(date))}">${lbl}</a><div class="cellContent">${renderCellContent(date, td, isT)}</div></div>`;
	}

	const gridEl = mkEl("div", html, "grid");
	gridEl.setAttribute("data-week", weekNr);
	getContainer().appendChild(gridEl);

	updateStatistic(c);
	rootNode.setAttribute("view", "week");
}

// ── 17. СПИСОЧНЫЙ ВИД ────────────────────────────────────────
function getList(month) {
	removeExistingView();
	const monthName = moment(month)
		.format("MMM")
		.replace(".", "")
		.substring(0, 3);
	const daysInMonth = parseInt(moment(month).endOf("month").format("D"), 10);
	const c = {
		due: 0,
		done: 0,
		overdue: 0,
		start: 0,
		scheduled: 0,
		recurrence: 0,
		dailyNote: 0,
	};
	setCurrentTitle(
		`<span>${moment(month).format("MMMM")}</span><span> ${moment(month).format("YYYY")}</span>`,
	);

	let html = "";

	for (let i = 0; i < daysInMonth; i++) {
		const m = moment(month).startOf("month").add(i, "days");
		const date = m.format("YYYY-MM-DD");
		const isT = date === tToday;
		const dlbl = `<span>${m.format("dddd, D")}</span><span class="weekNr"> ${m.format("[W]w")}</span>`;
		const td = getTasks(date);

		c.due +=
			td.due.length +
			td.recurrence.length +
			td.scheduled.length +
			td.dailyNote.length;
		c.done += td.done.length;
		c.start += td.start.length;
		c.scheduled += td.scheduled.length;
		c.recurrence += td.recurrence.length;
		c.dailyNote += td.dailyNote.length;

		if (isT) {
			c.overdue = td.overdue.length;
			const ovOnly = {
				...td,
				due: [],
				recurrence: [],
				start: [],
				scheduled: [],
				process: [],
				dailyNote: [],
				done: [],
				cancelled: [],
			};
			const tdOnly = { ...td, overdue: [] };

			let upHtml = "";
			for (let u = 1; u <= parseInt(upcomingDays, 10); u++) {
				const nd = moment(date).add(u, "days").format("YYYY-MM-DD");
				upHtml += renderCellContent(nd, getTasks(nd), false);
			}

			html += `<details open class="today"><summary>${dlbl}</summary><div class="content">
        <details open class="overdue"><summary>Overdue</summary>${renderCellContent(date, ovOnly, true)}</details>
        <details open class="today"><summary>Today</summary>${renderCellContent(date, tdOnly, false)}</details>
        <details open class="upcoming"><summary>Upcoming</summary>${upHtml}</details>
      </div></details>`;
		} else {
			html += `<details open><summary>${dlbl}</summary><div class="content">${renderCellContent(date, td, false)}</div></details>`;
		}
	}

	const listEl = mkEl("div", html, "list");
	listEl.setAttribute("data-month", monthName);
	getContainer().appendChild(listEl);

	updateStatistic(c);
	rootNode.setAttribute("view", "list");

	if (moment().format("YYYY-MM") === moment(month).format("YYYY-MM")) {
		const le = rootNode.querySelector(".list");
		const te = rootNode.querySelector(".today");
		if (le && te) le.scrollTo(0, te.offsetTop - te.offsetHeight + 85);
	}
}

// ── 18. Инициализация ─────────────────────────────────────────
setButtons();
setStatisticPopUp();
setWeekViewContext();

const VIEW_FNS = { month: getMonth, week: getWeek, list: getList };
const startFn = VIEW_FNS[view];
if (startFn) startFn(selectedDate);
else showError(`Unknown view: "${view}". Valid values: month, week, list`);
