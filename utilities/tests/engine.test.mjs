import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const engineSource = readFileSync(new URL("../../journal/stats/engine.js", import.meta.url), "utf8");
const loadEngine = () => new Function(engineSource)();

const TODAY = "2026-12-07";

function daily(key, meta = {}, tasks = []) {
  return {
    file: {
      name: key,
      path: `journal/daily/${key}.md`,
      tasks,
      ctime: new Date(`${key}T08:00:00`),
    },
    ...meta,
  };
}

function inbox(name, meta) {
  return {
    file: { name, path: `base/inbox/${name}.md`, tasks: [], ctime: new Date("2026-12-01T09:00:00") },
    ...meta,
  };
}

function task(text, completed) {
  return { text, completed };
}

function buildPages() {
  const pages = [];
  const moods = [50, 62, 71, 40, 88, 55, 64, 70, 61];
  const keys = [
    "2026-11-28", "2026-11-29", "2026-11-30", "2026-12-01", "2026-12-03",
    "2026-12-04", "2026-12-05", "2026-12-06", "2026-12-07",
  ];

  keys.forEach((key, index) => {
    const meta = {
      самоощущение: moods[index],
      сон: index % 2 === 0 ? 8 : 6,
      здоровье: index === 3 ? "горло" : "",
      "желание действовать": index > 5,
      качка: index !== 3,
      "без mary": true,
      сигарета: index === 2,
      разминка: index > 2,
    };
    const tasks = [];
    if (key === "2026-12-04") {
      tasks.push(task("сделать сайт #задача/работа 📅 2026-12-04 ✅ 2026-12-04", true));
      tasks.push(task("погулять #задача/быт 📅 2026-12-05 ✅ 2026-12-05", true));
    }
    if (key === "2026-12-06") {
      tasks.push(task("старая задача #задача/работа 📅 2026-12-01", false));
    }
    pages.push(daily(key, meta, tasks));
  });

  pages.push(inbox("card-1", { тип: "код", дата: "2026-12-01" }));
  pages.push(inbox("card-2", { тип: "код", дата: "2026-12-01" }));
  pages.push(inbox("card-3", { тип: "готовка", дата: "2026-12-05" }));

  return pages;
}

const POMODORO = [
  "| Date       | Start Time | End Time   | Duration | Task Name | Status    | Type    |",
  "| ---------- | ---------- | ---------- | -------- | --------- | --------- | ------- |",
  "| 2026-12-03 | 10:00:00   | 10:25:00   | 25       | работа    | completed | work    |",
  "| 2026-12-03 | 10:30:00   | 10:55:00   | 25       | работа    | completed | work    |",
  "| 2026-12-04 | 10:00:00   | 10:05:00   | 5        | дыхание   | completed | breathing |",
  "| 2026-12-05 | 11:00:00   | 11:10:00   | 10       | сломалось | incomplete | work   |",
  "| 2026-12-06 | 09:00:00   | 09:45:00   | 45       | старая    | completed |",
].join("\n");

function fakeDv(pages) {
  return {
    pages: () => ({ array: () => pages }),
    io: { load: async () => POMODORO },
  };
}

test("собирает дни, настроение и сон", () => {
  const engine = loadEngine();
  const stats = engine.collectSync(fakeDv(buildPages()), { today: TODAY, pomodoroText: POMODORO });

  assert.equal(stats.days.length, 10);
  assert.equal(stats.days.filter((day) => day.recorded).length, 9);
  assert.equal(stats.days.find((day) => day.key === "2026-12-02").recorded, false);
  assert.equal(stats.mood.count, 9);
  assert.equal(stats.mood.max.value, 88);
  assert.equal(stats.mood.min.value, 40);
  assert.ok(stats.mood.average > 60);
  assert.equal(stats.sleep.count, 9);
  assert.equal(stats.sleep.max, 8);
});

test("нормализует полярность привычек и стрики", () => {
  const engine = loadEngine();
  const stats = engine.collectSync(fakeDv(buildPages()), { today: TODAY, pomodoroText: POMODORO });

  const smoke = stats.days.find((day) => day.key === "2026-11-30");
  assert.equal(smoke.habits["сигарета"], true);
  assert.equal(smoke.habitGood["сигарета"], false);
  assert.equal(smoke.habitGood["качка"], true);

  const качка = stats.habits["качка"];
  assert.equal(качка.recorded, 9);
  assert.equal(качка.good, 8);
  assert.equal(качка.currentStreak, 5);
  assert.equal(качка.bestStreak, 5);

  const сигарета = stats.habits["сигарета"];
  assert.equal(сигарета.good, 8);
});

test("считает задачи по тегам и просрочку", () => {
  const engine = loadEngine();
  const stats = engine.collectSync(fakeDv(buildPages()), { today: TODAY, pomodoroText: POMODORO });
  const slice = engine.slice(stats, engine.rangeFor("last30", TODAY));

  assert.equal(slice.tasks.done, 2);
  assert.equal(slice.tasks.planned, 3);
  assert.equal(slice.tasks.overdue, 1);
  assert.deepEqual(
    slice.tasks.doneByTag.map((row) => row.tag),
    ["работа", "быт"],
  );
  assert.equal(slice.records.bestTasksDay.key, "2026-12-04");
});

test("читает фокус из лога и игнорирует дыхание и незавершённые", () => {
  const engine = loadEngine();
  const stats = engine.collectSync(fakeDv(buildPages()), { today: TODAY, pomodoroText: POMODORO });
  const slice = engine.slice(stats, engine.rangeFor("last30", TODAY));

  assert.equal(slice.focus.minutes, 95);
  assert.equal(slice.focus.sessions, 3);
  assert.equal(slice.focus.byDay.find((day) => day.key === "2026-12-03").value, 50);
  assert.equal(slice.records.bestFocusDay.key, "2026-12-03");
});

test("считает захваченные ссылки по категориям", () => {
  const engine = loadEngine();
  const stats = engine.collectSync(fakeDv(buildPages()), { today: TODAY, pomodoroText: POMODORO });
  const slice = engine.slice(stats, engine.rangeFor("last30", TODAY));

  assert.equal(slice.captures.total, 3);
  assert.deepEqual(
    slice.captures.byCategory.map((row) => row.category),
    ["код", "готовка"],
  );
  assert.equal(slice.captures.byCategory[0].count, 2);
});

test("считает здоровье и желание действовать", () => {
  const engine = loadEngine();
  const stats = engine.collectSync(fakeDv(buildPages()), { today: TODAY, pomodoroText: POMODORO });
  const slice = engine.slice(stats, engine.rangeFor("last30", TODAY));

  assert.deepEqual(slice.health.unhealthy, [{ key: "2026-12-01", health: "горло" }]);
  assert.equal(slice.desire.trueDays, 3);
  assert.equal(slice.desire.recorded, 9);
});

test("строит диапазоны и сравнение с прошлым периодом", () => {
  const engine = loadEngine();
  const stats = engine.collectSync(fakeDv(buildPages()), { today: TODAY, pomodoroText: POMODORO });

  assert.deepEqual(engine.rangeFor("week", TODAY), { from: "2026-12-07", to: "2026-12-07", period: "week" });
  assert.deepEqual(engine.rangeFor("month", TODAY), { from: "2026-12-01", to: "2026-12-07", period: "month" });
  assert.deepEqual(engine.rangeFor("year", TODAY), { from: "2026-01-01", to: "2026-12-07", period: "year" });
  assert.deepEqual(engine.previousRange(engine.rangeFor("last30", TODAY)), {
    from: "2026-10-09",
    to: "2026-11-07",
    period: "previous",
  });

  const current = engine.slice(stats, engine.rangeFor("month", TODAY));
  const previous = engine.slice(stats, engine.previousRange(engine.rangeFor("month", TODAY)));
  const diff = engine.compare(current, previous);

  assert.ok(Number.isFinite(diff.mood));
  assert.ok(Number.isFinite(diff.tasks));
  assert.equal(current.range.period, "month");
});

test("считает созданные заметки", () => {
  const engine = loadEngine();
  const stats = engine.collectSync(fakeDv(buildPages()), { today: TODAY, pomodoroText: POMODORO });
  const slice = engine.slice(stats, engine.rangeFor("last30", TODAY));
  const created = slice.days.reduce((sum, day) => sum + day.notesCreated, 0);

  assert.ok(created >= 9);
});

test("collect подтягивает лог через dv.io", async () => {
  const engine = loadEngine();
  const stats = await engine.collect(fakeDv(buildPages()), { today: TODAY });

  assert.equal(stats.days.length, 10);
  assert.ok(stats.days.some((day) => day.focusMinutes > 0));
});

test("пустые данные не ломают движок", () => {
  const engine = loadEngine();
  const stats = engine.collectSync({ pages: () => ({ array: () => [] }) }, { today: TODAY });
  const slice = engine.slice(stats, engine.rangeFor("last30", TODAY));

  assert.equal(slice.mood.average, 0);
  assert.equal(slice.tasks.done, 0);
  assert.equal(slice.habits.length, 0);
  assert.equal(slice.focus.minutes, 0);
});

test("принимает готовый список страниц", () => {
  const engine = loadEngine();
  const pages = buildPages();
  const dv = { pages: () => { throw new Error("dv.pages не должен вызываться"); } };
  const stats = engine.collectSync(dv, { today: TODAY, pomodoroText: POMODORO, pages });

  assert.equal(stats.days.filter((day) => day.recorded).length, 9);
  assert.equal(stats.mood.count, 9);
});

test("сливает варианты названий привычек и не считает желание действовать", () => {
  const engine = loadEngine();
  const pages = buildPages();
  const target = pages.find((page) => page.file.name === "2026-12-07");
  target["без-mary"] = true;
  target["желание-действовать"] = true;

  const stats = engine.collectSync(null, { today: TODAY, pomodoroText: POMODORO, pages });
  const names = Object.keys(stats.habits);

  assert.equal(names.filter((name) => name === "без mary").length, 1);
  assert.equal(names.includes("без-mary"), false);
  assert.equal(names.includes("желание действовать"), false);
  assert.equal(Object.hasOwn(stats.days.at(-1).habits, "желание действовать"), false);
});
