// Движок статистики. Загружается в dataviewjs через dv.io.load + new Function,
// поэтому файл заканчивается return и не использует import/export.

const habitKey = (name) => String(name).trim().toLowerCase().replace(/[_\-\s]+/g, " ").trim();
const NOT_HABIT = new Set(["самоощущение", "желание действовать", "date", "сон", "здоровье"].map(habitKey));
const BAD_WHEN_TRUE = new Set(["сигарета"]);
const HEALTHY_VALUES = new Set(["", "нет", "да", "—", "-", "здоров", "здорова"]);
const TASK_SKIP = [
  "journal/stats/",
  "journal/calendar/",
  "utilities/",
  ".trash/",
  "base/inbox/",
];
const DUE_RE = /📅\s*(\d{4}-\d{2}-\d{2})/u;
const DONE_RE = /✅\s*(\d{4}-\d{2}-\d{2})/u;
const TAG_RE = /#задача\/([^\s#]+)/u;
const WEEKDAYS = ["вс", "пн", "вт", "ср", "чт", "пт", "сб"];
const WEEKDAY_FULL = ["воскресенье", "понедельник", "вторник", "среда", "четверг", "пятница", "суббота"];
const MOOD_BUCKETS = [
  { from: 0, to: 20, label: "тяжело" },
  { from: 21, to: 40, label: "плохо" },
  { from: 41, to: 60, label: "нормально" },
  { from: 61, to: 80, label: "хорошо" },
  { from: 81, to: 100, label: "отлично" },
];

const pad = (value) => String(value).padStart(2, "0");
const isoFromDate = (date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
const dateFromKey = (key) => new Date(`${key}T12:00:00`);
const dayKey = (key) => key.slice(0, 10);
const addDays = (key, delta) => {
  const date = dateFromKey(key);
  date.setDate(date.getDate() + delta);
  return isoFromDate(date);
};
const weekdayShort = (key) => WEEKDAYS[dateFromKey(key).getDay()];
const weekdayLong = (key) => WEEKDAY_FULL[dateFromKey(key).getDay()];
const isDateKey = (value) => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value);
const toNumber = (value) => {
  const raw = Array.isArray(value) ? value[0] : value;
  if (raw === null || raw === undefined || String(raw).trim() === "") return null;
  const number = Number(raw);
  return Number.isFinite(number) ? number : null;
};
const toText = (value) => {
  if (value === null || value === undefined) return "";
  if (Array.isArray(value)) return value.map((item) => String(item).trim()).filter(Boolean).join(", ");
  return String(value).trim();
};
const isHealthy = (value) => HEALTHY_VALUES.has(toText(value).toLowerCase());
const average = (values) => (values.length ? values.reduce((sum, item) => sum + item, 0) / values.length : 0);
const round = (value, digits = 0) => {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
};

function pageField(page, name) {
  if (!page) return undefined;
  if (page[name] !== undefined) return page[name];
  const frontmatter = page.file && page.file.frontmatter;
  return frontmatter ? frontmatter[name] : undefined;
}

function pagePath(page) {
  return String((page && page.file && page.file.path) || "");
}

function pageName(page) {
  return String((page && page.file && page.file.name) || "");
}

function pageTasks(page) {
  const tasks = page && page.file && page.file.tasks;
  return Array.isArray(tasks) ? tasks : [];
}

function pageCreatedKey(page) {
  const created = page && page.file && page.file.ctime;
  if (!created) return null;
  const date = created instanceof Date ? created : new Date(created);
  return Number.isNaN(date.getTime()) ? null : isoFromDate(date);
}

function readTaskMeta(text) {
  const raw = String(text || "");
  const due = DUE_RE.exec(raw);
  const done = DONE_RE.exec(raw);
  const tag = TAG_RE.exec(raw);
  return {
    due: due ? due[1] : null,
    done: done ? done[1] : null,
    tag: tag ? tag[1] : null,
  };
}

function normalizeHabit(name, value) {
  if (typeof value !== "boolean") return null;
  if (BAD_WHEN_TRUE.has(name)) return !value;
  return value;
}

function readHabitNames(days) {
  const names = new Set();
  for (const day of days) {
    for (const name of Object.keys(day.habits)) names.add(name);
  }
  return [...names].sort((a, b) => a.localeCompare(b, "ru"));
}

function buildDays(pages, todayKey) {
  const byKey = new Map();
  const days = [];

  for (const page of pages) {
    const path = pagePath(page);
    if (!path.startsWith("journal/daily/")) continue;
    const name = pageName(page);
    if (!isDateKey(name)) continue;
    byKey.set(name, page);
  }

  const keys = [...byKey.keys()].sort();
  const firstKey = keys.length ? keys[0] : todayKey;
  const lastKey = keys.length && keys[keys.length - 1] > todayKey ? keys[keys.length - 1] : todayKey;
  const startKey = firstKey < todayKey ? firstKey : todayKey;

  for (let key = startKey; key <= lastKey; key = addDays(key, 1)) {
    const page = byKey.get(key) || null;
    const habits = {};
    const habitGood = {};

    if (page) {
      for (const name of Object.keys(page)) {
        const canonical = habitKey(name);
        if (NOT_HABIT.has(canonical) || typeof page[name] !== "boolean") continue;
        habits[canonical] = page[name];
        habitGood[canonical] = normalizeHabit(canonical, page[name]);
      }
    }

    days.push({
      key,
      weekday: weekdayShort(key),
      weekdayLong: weekdayLong(key),
      recorded: Boolean(page),
      page,
      mood: page ? toNumber(pageField(page, "самоощущение")) : null,
      sleep: page ? toNumber(pageField(page, "сон")) : null,
      health: page ? toText(pageField(page, "здоровье")) : "",
      desire: page ? pageField(page, "желание действовать") === true : null,
      habits,
      habitGood,
      tasksPlanned: 0,
      tasksDone: 0,
      tasksOverdue: 0,
      doneByTag: {},
      focusMinutes: 0,
      focusSessions: 0,
      captures: 0,
      capturesByCategory: {},
      notesCreated: 0,
    });
  }

  return { days, byKey };
}

function attachTasks(days, pages, todayKey) {
  const dayIndex = new Map(days.map((day) => [day.key, day]));
  const overdue = new Map();
  const tags = new Map();

  for (const page of pages) {
    const path = pagePath(page);
    if (TASK_SKIP.some((prefix) => path.startsWith(prefix))) continue;
    if (!path.includes("/")) continue;

    for (const task of pageTasks(page)) {
      const meta = readTaskMeta(task && task.text);
      const completed = Boolean(task && task.completed);
      if (meta.due) {
        const day = dayIndex.get(meta.due);
        if (day) day.tasksPlanned += 1;
        if (!completed && meta.due < todayKey) {
          overdue.set(meta.due, (overdue.get(meta.due) || 0) + 1);
        }
      }

      if (!completed) continue;
      const doneKey = meta.done || meta.due;
      if (!doneKey) continue;
      const day = dayIndex.get(doneKey);
      if (day) {
        day.tasksDone += 1;
        if (meta.tag) day.doneByTag[meta.tag] = (day.doneByTag[meta.tag] || 0) + 1;
      }
      if (meta.tag) tags.set(meta.tag, (tags.get(meta.tag) || 0) + 1);
    }
  }

  for (const [key, count] of overdue) {
    const day = dayIndex.get(key);
    if (day) day.tasksOverdue = count;
  }

  return { tags: [...tags.entries()].sort((a, b) => b[1] - a[1]) };
}

function attachFocus(days, logText) {
  const dayIndex = new Map(days.map((day) => [day.key, day]));
  const lines = String(logText || "").split(/\r?\n/);

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed.startsWith("|") || !trimmed.endsWith("|")) continue;
    const cells = trimmed.slice(1, -1).split("|").map((cell) => cell.trim());
    if (cells.length < 6) continue;
    const [date, , , durationRaw, , status, type] = cells;
    if (!isDateKey(date) || status !== "completed") continue;
    if (type && type !== "work") continue;
    const minutes = Number(durationRaw);
    if (!Number.isFinite(minutes) || minutes <= 0) continue;
    const day = dayIndex.get(date);
    if (!day) continue;
    day.focusMinutes += minutes;
    day.focusSessions += 1;
  }
}

function attachCaptures(days, pages) {
  const dayIndex = new Map(days.map((day) => [day.key, day]));

  for (const page of pages) {
    const path = pagePath(page);
    if (!path.startsWith("base/inbox/")) continue;
    if (pageName(page) === "00_inbox") continue;
    const rawDate = pageField(page, "дата");
    const key = rawDate instanceof Date ? isoFromDate(rawDate) : dayKey(toText(rawDate));
    const day = dayIndex.get(key);
    if (!day) continue;
    const category = toText(pageField(page, "тип")) || "без категории";
    day.captures += 1;
    day.capturesByCategory[category] = (day.capturesByCategory[category] || 0) + 1;
  }
}

function attachNotes(days, pages) {
  const dayIndex = new Map(days.map((day) => [day.key, day]));
  for (const page of pages) {
    const key = pageCreatedKey(page);
    if (!key) continue;
    const day = dayIndex.get(key);
    if (day) day.notesCreated += 1;
  }
}

function habitStats(days, names) {
  const result = {};
  for (const name of names) {
    let recorded = 0;
    let good = 0;
    let current = 0;
    let best = 0;
    let run = 0;

    for (const day of days) {
      const value = day.habitGood[name];
      if (value === null || value === undefined) continue;
      recorded += 1;
      if (value) {
        good += 1;
        run += 1;
        if (run > best) best = run;
      } else {
        run = 0;
      }
    }

    for (let index = days.length - 1; index >= 0; index -= 1) {
      const value = days[index].habitGood[name];
      if (value === null || value === undefined) continue;
      if (!value) break;
      current += 1;
    }

    result[name] = {
      name,
      recorded,
      good,
      rate: recorded ? good / recorded : 0,
      currentStreak: current,
      bestStreak: best,
    };
  }
  return result;
}

function moodStats(days) {
  const series = days.filter((day) => day.mood !== null).map((day) => ({ key: day.key, value: day.mood }));
  if (!series.length) {
    return { count: 0, average: 0, min: null, max: null, series, buckets: MOOD_BUCKETS.map((bucket) => ({ ...bucket, days: 0 })) };
  }

  let min = series[0];
  let max = series[0];
  for (const point of series) {
    if (point.value < min.value) min = point;
    if (point.value > max.value) max = point;
  }

  const buckets = MOOD_BUCKETS.map((bucket) => ({
    ...bucket,
    days: series.filter((point) => point.value >= bucket.from && point.value <= bucket.to).length,
  }));

  return {
    count: series.length,
    average: round(average(series.map((point) => point.value)), 1),
    min,
    max,
    series,
    buckets,
  };
}

function sleepStats(days) {
  const series = days.filter((day) => day.sleep !== null).map((day) => ({ key: day.key, value: day.sleep }));
  return {
    count: series.length,
    average: round(average(series.map((point) => point.value)), 1),
    min: series.length ? Math.min(...series.map((point) => point.value)) : null,
    max: series.length ? Math.max(...series.map((point) => point.value)) : null,
    series,
  };
}

function collectSync(dv, options) {
  const opts = options || {};
  const todayKey = opts.today || isoFromDate(new Date());
  const pages = Array.isArray(opts.pages)
    ? opts.pages
    : dv && typeof dv.pages === "function"
      ? (dv.pages().array ? dv.pages().array() : Array.from(dv.pages()))
      : [];

  const { days } = buildDays(pages, todayKey);
  const tags = attachTasks(days, pages, todayKey);
  attachFocus(days, opts.pomodoroText || "");
  attachCaptures(days, pages);
  attachNotes(days, pages);

  const names = readHabitNames(days);
  const stats = {
    version: 1,
    today: todayKey,
    days,
    habitNames: names,
    habits: habitStats(days, names),
    mood: moodStats(days),
    sleep: sleepStats(days),
    tags: tags.tags,
  };

  stats.dayIndex = new Map(days.map((day) => [day.key, day]));
  return stats;
}

async function collect(dv, options) {
  const opts = options || {};
  let pomodoroText = opts.pomodoroText;
  if (pomodoroText === undefined && dv && dv.io && typeof dv.io.load === "function") {
    try {
      pomodoroText = await dv.io.load(opts.pomodoroPath || "pomodoro-log.md");
    } catch (error) {
      pomodoroText = "";
    }
  }
  return collectSync(dv, { ...opts, pomodoroText: pomodoroText || "" });
}

function rangeFor(period, todayKey) {
  if (period === "month") {
    const date = dateFromKey(todayKey);
    const first = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-01`;
    return { from: first, to: todayKey, period };
  }
  if (period === "year") {
    const year = dateFromKey(todayKey).getFullYear();
    return { from: `${year}-01-01`, to: todayKey, period };
  }
  if (period === "week") {
    const date = dateFromKey(todayKey);
    const weekday = date.getDay();
    const delta = weekday === 0 ? 6 : weekday - 1;
    return { from: addDays(todayKey, -delta), to: todayKey, period };
  }
  return { from: addDays(todayKey, -29), to: todayKey, period: "last30" };
}

function previousRange(range) {
  const from = dateFromKey(range.from);
  const to = dateFromKey(range.to);
  const length = Math.round((to - from) / 86400000) + 1;
  const prevTo = addDays(range.from, -1);
  const prevFrom = addDays(prevTo, -(length - 1));
  return { from: prevFrom, to: prevTo, period: "previous" };
}

function rangeKeys(range) {
  const keys = [];
  for (let key = range.from; key <= range.to; key = addDays(key, 1)) keys.push(key);
  return keys;
}

function daysInRange(stats, range) {
  return rangeKeys(range).map((key) => stats.dayIndex.get(key)).filter(Boolean);
}

function slice(stats, range) {
  const days = daysInRange(stats, range);
  const recorded = days.filter((day) => day.recorded);
  const names = stats.habitNames;

  const habitRows = names
    .map((name) => {
      const local = habitStats(days, [name])[name];
      const global = stats.habits[name];
      return {
        name,
        good: local.good,
        recorded: local.recorded,
        rate: local.rate,
        currentStreak: global ? global.currentStreak : 0,
        bestStreak: Math.max(local.bestStreak, global ? global.bestStreak : 0),
      };
    })
    .filter((row) => row.recorded > 0)
    .sort((a, b) => b.recorded - a.recorded);

  const doneByDay = days.map((day) => ({ key: day.key, value: day.tasksDone }));
  const plannedByDay = days.map((day) => ({ key: day.key, value: day.tasksPlanned }));
  const focusByDay = days.map((day) => ({ key: day.key, value: day.focusMinutes }));
  const capturesByDay = days.map((day) => ({ key: day.key, value: day.captures }));

  const tagTotals = new Map();
  const captureTotals = new Map();
  let done = 0;
  let planned = 0;
  let overdue = 0;
  let focusMinutes = 0;
  let focusSessions = 0;
  let captures = 0;

  for (const day of days) {
    done += day.tasksDone;
    planned += day.tasksPlanned;
    overdue += day.tasksOverdue;
    focusMinutes += day.focusMinutes;
    focusSessions += day.focusSessions;
    captures += day.captures;
    for (const [tag, count] of Object.entries(day.doneByTag)) tagTotals.set(tag, (tagTotals.get(tag) || 0) + count);
    for (const [category, count] of Object.entries(day.capturesByCategory)) {
      captureTotals.set(category, (captureTotals.get(category) || 0) + count);
    }
  }

  const mood = moodStats(days);
  const sleep = sleepStats(days);
  const unhealthy = days
    .filter((day) => day.recorded && !isHealthy(day.health))
    .map((day) => ({ key: day.key, health: day.health }));
  const desireDays = recorded.filter((day) => day.desire === true);

  const bestTasksDay = days.reduce((best, day) => (day.tasksDone > (best ? best.tasksDone : -1) ? day : best), null);
  const bestFocusDay = days.reduce((best, day) => (day.focusMinutes > (best ? best.focusMinutes : -1) ? day : best), null);
  const longestStreak = habitRows.reduce(
    (best, row) => (row.bestStreak > best.bestStreak ? row : best),
    { name: null, bestStreak: 0 },
  );

  return {
    range,
    keys: days.map((day) => day.key),
    days,
    recordedDays: recorded.length,
    missingDays: days.length - recorded.length,
    mood,
    sleep,
    habits: habitRows,
    tasks: {
      done,
      planned,
      overdue,
      completion: planned ? done / planned : 0,
      doneByDay,
      plannedByDay,
      doneByTag: [...tagTotals.entries()].sort((a, b) => b[1] - a[1]).map(([tag, count]) => ({ tag, count })),
    },
    focus: {
      minutes: focusMinutes,
      sessions: focusSessions,
      averagePerRecordedDay: recorded.length ? round(focusMinutes / recorded.length, 1) : 0,
      byDay: focusByDay,
    },
    captures: {
      total: captures,
      byCategory: [...captureTotals.entries()].sort((a, b) => b[1] - a[1]).map(([category, count]) => ({ category, count })),
      byDay: capturesByDay,
    },
    health: { unhealthy, healthyDays: recorded.length - unhealthy.length },
    desire: { trueDays: desireDays.length, recorded: recorded.length, rate: recorded.length ? desireDays.length / recorded.length : 0 },
    records: {
      bestMood: mood.max,
      worstMood: mood.min,
      bestTasksDay: bestTasksDay && bestTasksDay.tasksDone > 0 ? { key: bestTasksDay.key, value: bestTasksDay.tasksDone } : null,
      bestFocusDay: bestFocusDay && bestFocusDay.focusMinutes > 0 ? { key: bestFocusDay.key, value: bestFocusDay.focusMinutes } : null,
      longestStreak: longestStreak.name ? longestStreak : null,
    },
  };
}

function compare(current, previous) {
  const delta = (a, b, digits = 1) => {
    const diff = (a || 0) - (b || 0);
    return round(diff, digits);
  };
  return {
    mood: delta(current.mood.average, previous.mood.average),
    tasks: delta(current.tasks.done, previous.tasks.done, 0),
    focus: delta(current.focus.minutes, previous.focus.minutes, 0),
    sleep: delta(current.sleep.average, previous.sleep.average),
    captures: delta(current.captures.total, previous.captures.total, 0),
  };
}

return {
  version: 1,
  collect,
  collectSync,
  slice,
  compare,
  rangeFor,
  previousRange,
  rangeKeys,
  moodBuckets: MOOD_BUCKETS,
  weekdayShort,
  weekdayLong,
  isDateKey,
  addDays,
};
