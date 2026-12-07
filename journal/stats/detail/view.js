(async () => {
  const ENGINE_PATH = "journal/stats/engine.js";
  const PERIODS = [
    { id: "last30", label: "30 дней" },
    { id: "month", label: "Этот месяц" },
    { id: "year", label: "Этот год" },
  ];
  const MONTHS_SHORT = ["янв", "фев", "мар", "апр", "май", "июн", "июл", "авг", "сен", "окт", "ноя", "дек"];
  const MONTHS_FULL = ["январь", "февраль", "март", "апрель", "май", "июнь", "июль", "август", "сентябрь", "октябрь", "ноябрь", "декабрь"];

  const node = (tag, cls, text) => {
    const item = document.createElement(tag);
    if (cls) item.className = cls;
    if (text !== undefined && text !== null) item.textContent = String(text);
    return item;
  };
  const el = (cls, text) => node("div", cls, text);
  const add = (parent, child) => {
    parent.appendChild(child);
    return child;
  };
  const clear = (parent) => {
    while (parent.firstChild) parent.removeChild(parent.firstChild);
  };
  const svgNode = (tag, attrs) => {
    const item = document.createElementNS("http://www.w3.org/2000/svg", tag);
    if (attrs) {
      for (const [name, value] of Object.entries(attrs)) item.setAttribute(name, String(value));
    }
    return item;
  };
  const button = (label, onClick, cls) => {
    const item = node("button", `detail-button ${cls || ""}`.trim(), label);
    item.type = "button";
    item.addEventListener("click", onClick);
    return item;
  };
  const refreshButton = (onClick) => {
    const item = node("button", "detail-button detail-icon-button");
    item.type = "button";
    item.title = "Обновить данные";
    item.setAttribute("aria-label", "Обновить данные");
    const icon = svgNode("svg", { viewBox: "0 0 24 24", width: "15", height: "15", class: "detail-refresh-icon" });
    icon.appendChild(svgNode("path", {
      d: "M20 11a8 8 0 1 0-2.35 6.35",
      fill: "none",
      stroke: "currentColor",
      "stroke-width": "2",
      "stroke-linecap": "round",
    }));
    icon.appendChild(svgNode("path", {
      d: "M20 4v7h-7",
      fill: "none",
      stroke: "currentColor",
      "stroke-width": "2",
      "stroke-linecap": "round",
      "stroke-linejoin": "round",
    }));
    item.appendChild(icon);
    item.addEventListener("click", onClick);
    return item;
  };

  const ru = (value) => Number(value).toLocaleString("ru-RU");
  const fmtInt = (value) => ru(Math.round(value || 0));
  const fmtOne = (value) => (Math.round((value || 0) * 10) / 10).toLocaleString("ru-RU");
  const fmtDelta = (value, digits) => {
    const rounded = digits === 0 ? Math.round(value || 0) : Math.round((value || 0) * 10) / 10;
    if (!rounded) return "0";
    const text = digits === 0 ? ru(Math.abs(rounded)) : Math.abs(rounded).toLocaleString("ru-RU");
    return (rounded > 0 ? "+" : "-") + text;
  };
  const plural = (count, one, few, many) => {
    const abs = Math.abs(count) % 100;
    const last = abs % 10;
    if (abs > 10 && abs < 20) return many;
    if (last > 1 && last < 5) return few;
    if (last === 1) return one;
    return many;
  };

  const fmtDay = (key) => {
    if (!key) return "";
    const parts = String(key).split("-");
    if (parts.length !== 3) return String(key);
    return `${Number(parts[2])}.${parts[1]}`;
  };
  const fmtDayLong = (key) => {
    if (!key) return "";
    const parts = String(key).split("-");
    if (parts.length !== 3) return String(key);
    return `${Number(parts[2])}.${parts[1]}.${parts[0]}`;
  };

  const root = dv.el("div", "", { cls: "detail-dash" });
  const renderError = (error) => {
    clear(root);
    const box = el("detail-error");
    add(box, el("detail-error-title", "Статистика не отрисовалась"));
    add(box, el("detail-error-text", error && error.message ? error.message : String(error)));
    root.appendChild(box);
  };

  try {
    const engineSource = await dv.io.load(ENGINE_PATH);
    if (!engineSource) throw new Error("Не нашёл движок: " + ENGINE_PATH);
    const engine = new Function(engineSource)();
    const now = new Date();
    const todayKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;

    const cached = window.__detailStats;
    const stats = cached && cached.at > Date.now() - 4000 && cached.today === todayKey
      ? cached.stats
      : await engine.collect(dv, { today: todayKey });
    window.__detailStats = { at: Date.now(), today: todayKey, stats };

    const state = {
      period: input && typeof input.period === "string" ? input.period : "last30",
      compare: !(input && input.compare === false),
    };
    if (!PERIODS.some((item) => item.id === state.period)) state.period = "last30";

    const openDay = (key) => {
      const day = stats.dayIndex.get(key);
      if (!day || !day.page) return;
      try {
        app.workspace.openLinkText(String(day.page.file.path).replace(/\.md$/, ""), "", false);
      } catch (error) {
        console.warn("[detail] open day failed", error);
      }
    };

    const openMonthNote = (monthKey) => {
      const [year, month] = String(monthKey).split("-");
      const prefix = String(Number(month)).padStart(2, "0") + "_";
      const file = app.vault
        .getMarkdownFiles()
        .find((item) => item.path.startsWith("journal/stats/" + year + "/") && item.basename.startsWith(prefix));
      if (file) app.workspace.openLinkText(file.path.replace(/\.md$/, ""), "", false);
    };

    const aggregateMonthly = (points, mode) => {
      const groups = new Map();
      points.forEach((point) => {
        const month = String(point.key).slice(0, 7);
        const group = groups.get(month) || { month, sum: 0, count: 0 };
        group.sum += Number(point.value) || 0;
        group.count += 1;
        groups.set(month, group);
      });
      return [...groups.values()]
        .sort((a, b) => a.month.localeCompare(b.month))
        .map((group) => ({
          key: group.month + "-01",
          month: group.month,
          value: mode === "avg"
            ? Math.round((group.sum / Math.max(1, group.count)) * 10) / 10
            : Math.round(group.sum * 10) / 10,
        }));
    };

    const rangeLabel = (range) => {
      if (range.from === range.to) return fmtDayLong(range.from);
      return `${fmtDayLong(range.from)} - ${fmtDayLong(range.to)}`;
    };

    const seriesFromDays = (days, field) => days.map((day) => ({ key: day.key, value: day[field] || 0 }));

    const xLabels = (svg, keys, width, left, right, bottom, mode) => {
      if (!keys.length) return;
      const span = Math.max(1, keys.length - 1);
      const put = (index, text) => {
        const x = left + (index / span) * (width - left - right);
        const label = svgNode("text", { x, y: bottom - 6, "text-anchor": "middle", class: "detail-axis-label" });
        label.textContent = text;
        svg.appendChild(label);
      };
      if (mode === "months") {
        keys.forEach((key, index) => {
          if (String(key).slice(8, 10) !== "01") return;
          put(index, MONTHS_SHORT[Number(String(key).slice(5, 7)) - 1]);
        });
        return;
      }
      const step = Math.max(1, Math.ceil(keys.length / 7));
      keys.forEach((key, index) => {
        if (index % step !== 0 && index !== keys.length - 1) return;
        put(index, fmtDay(key));
      });
    };

    const niceTicks = (max) => {
      const safe = Math.max(1, max);
      if (safe <= 4) {
        const top = Math.ceil(safe);
        return { ticks: Array.from({ length: top + 1 }, (_item, index) => index), top };
      }
      const rough = safe / 4;
      const magnitude = 10 ** Math.floor(Math.log10(rough));
      const candidates = [1, 2, 5, 10].map((factor) => factor * magnitude);
      const step = candidates.find((candidate) => candidate >= rough) || candidates[candidates.length - 1];
      const top = Math.ceil(safe / step) * step;
      const ticks = [];
      for (let value = 0; value <= top + 0.0001; value += step) ticks.push(Math.round(value * 10) / 10);
      return { ticks, top };
    };

    const weekly = (values, averageMode) => {
      const result = [];
      let startKey = null;
      let sum = 0;
      let count = 0;
      for (const point of values) {
        const day = new Date(`${point.key}T12:00:00`).getDay();
        const offset = day === 0 ? 6 : day - 1;
        const monday = engine.addDays(point.key, -offset);
        if (startKey !== null && monday !== startKey) {
          result.push({ key: startKey, value: averageMode ? Math.round((sum / Math.max(1, count)) * 10) / 10 : sum });
          sum = 0;
          count = 0;
        }
        startKey = monday;
        sum += point.value;
        count += 1;
      }
      if (startKey !== null) {
        result.push({ key: startKey, value: averageMode ? Math.round((sum / Math.max(1, count)) * 10) / 10 : sum });
      }
      return result;
    };

    const lineChart = (values, options) => {
      const opts = options || {};
      const width = 640;
      const height = opts.height || 190;
      const left = 36;
      const right = 14;
      const top = 14;
      const bottom = height - 26;
      const max = opts.max || 100;
      const { ticks, top: topTick } = niceTicks(max);
      const svg = svgNode("svg", { viewBox: "0 0 " + width + " " + height, class: "detail-chart", role: "img" });
      const plotHeight = bottom - top;
      const scale = (value) => bottom - (Math.max(0, Math.min(topTick, value)) / topTick) * plotHeight;

      ticks.forEach((tick) => {
        const y = scale(tick);
        svg.appendChild(svgNode("line", { x1: left, x2: width - right, y1: y, y2: y, class: "detail-grid-line" }));
        const label = svgNode("text", { x: left - 8, y: y + 4, "text-anchor": "end", class: "detail-axis-label" });
        label.textContent = String(tick);
        svg.appendChild(label);
      });

      if (!values.length) {
        const empty = svgNode("text", { x: width / 2, y: height / 2, "text-anchor": "middle", class: "detail-chart-empty" });
        empty.textContent = opts.emptyText || "нет данных";
        svg.appendChild(empty);
        return svg;
      }

      const span = Math.max(1, values.length - 1);
      const points = values.map((point, index) => ({
        ...point,
        value: Math.max(0, Math.min(topTick, point.value)),
        x: left + (index / span) * (width - left - right),
        y: scale(point.value),
      }));

      const linePath = points.map((point, index) => (index ? "L" : "M") + point.x.toFixed(1) + " " + point.y.toFixed(1)).join(" ");
      const areaPath = linePath + " L" + points[points.length - 1].x.toFixed(1) + " " + bottom + " L" + points[0].x.toFixed(1) + " " + bottom + " Z";
      svg.appendChild(svgNode("path", { d: areaPath, class: "detail-chart-area" }));
      svg.appendChild(svgNode("path", { d: linePath, class: "detail-chart-line" }));

      if (opts.average) {
        const y = scale(opts.average);
        svg.appendChild(svgNode("line", { x1: left, x2: width - right, y1: y, y2: y, class: "detail-chart-average" }));
      }

      const onClick = opts.onClick || openDay;
      const tooltip = opts.tooltip || ((point) => fmtDayLong(point.key) + ": " + point.value);
      points.forEach((point) => {
        const hit = svgNode("circle", { cx: point.x, cy: point.y, r: 7, class: "detail-chart-hit" });
        const title = svgNode("title");
        title.textContent = tooltip(point);
        hit.appendChild(title);
        hit.addEventListener("click", () => onClick(point.key));
        svg.appendChild(hit);
      });

      const visibleStep = points.length <= 90 ? 1 : Math.ceil(points.length / 30);
      points.forEach((point, index) => {
        if (index % visibleStep !== 0 && index !== points.length - 1) return;
        svg.appendChild(svgNode("circle", { cx: point.x, cy: point.y, r: 3, class: "detail-chart-dot" }));
      });

      xLabels(svg, values.map((point) => point.key), width, left, right, height, opts.mode);
      return svg;
    };

    const barChart = (values, options) => {
      const opts = options || {};
      const width = 640;
      const height = opts.height || 150;
      const left = 36;
      const right = 14;
      const top = 12;
      const bottom = height - 26;
      const rawMax = Math.max(0, ...values.map((point) => point.value));
      const { ticks, top: topTick } = niceTicks(opts.max || rawMax || 1);
      const svg = svgNode("svg", { viewBox: "0 0 " + width + " " + height, class: "detail-chart", role: "img" });

      if (!values.length || rawMax === 0) {
        const empty = svgNode("text", { x: width / 2, y: height / 2, "text-anchor": "middle", class: "detail-chart-empty" });
        empty.textContent = opts.emptyText || "нет данных за период";
        svg.appendChild(empty);
        return svg;
      }

      ticks.forEach((tick) => {
        const y = bottom - (tick / topTick) * (bottom - top);
        svg.appendChild(svgNode("line", { x1: left, x2: width - right, y1: y, y2: y, class: "detail-grid-line" }));
        const label = svgNode("text", { x: left - 8, y: y + 4, "text-anchor": "end", class: "detail-axis-label" });
        label.textContent = fmtInt(tick);
        svg.appendChild(label);
      });

      const slot = (width - left - right) / values.length;
      const barWidth = Math.max(2, slot * 0.62);
      const onClick = opts.onClick || openDay;
      const tooltip = opts.tooltip || ((point) => fmtDayLong(point.key) + ": " + point.value);
      values.forEach((point, index) => {
        const x = left + slot * index + (slot - barWidth) / 2;
        const barHeight = Math.max(point.value ? 2 : 0, (point.value / topTick) * (bottom - top));
        const bar = svgNode("rect", {
          x,
          y: bottom - barHeight,
          width: barWidth,
          height: barHeight,
          rx: Math.min(3, barWidth / 2),
          class: "detail-chart-bar",
        });
        const title = svgNode("title");
        title.textContent = tooltip(point);
        bar.appendChild(title);
        bar.addEventListener("click", () => onClick(point.key));
        svg.appendChild(bar);
      });

      xLabels(svg, values.map((point) => point.key), width, left, right, height, opts.mode);
      return svg;
    };

    const card = (title, subtitle, className) => {
      const box = el(`detail-card ${className || ""}`.trim());
      const head = add(box, el("detail-card-head"));
      add(head, el("detail-card-title", title));
      if (subtitle) add(head, el("detail-card-sub", subtitle));
      return box;
    };

    const deltaBadge = (value, digits) => {
      const badge = el("detail-delta");
      const rounded = digits === 0 ? Math.round(value || 0) : Math.round((value || 0) * 10) / 10;
      badge.classList.add(rounded > 0 ? "is-up" : rounded < 0 ? "is-down" : "is-flat");
      badge.textContent = fmtDelta(value, digits);
      return badge;
    };

    const kpiCard = (label, value, sub, delta, digits) => {
      const box = el("detail-kpi");
      const head = add(box, el("detail-kpi-head"));
      add(head, el("detail-kpi-label", label));
      if (delta !== undefined && state.compare) head.appendChild(deltaBadge(delta, digits));
      add(box, el("detail-kpi-value", value));
      if (sub) add(box, el("detail-kpi-sub", sub));
      return box;
    };

    const renderHabitHeatmap = (current) => {
      const names = current.habits.map((row) => row.name);
      const keys = current.keys;
      const wrap = el("detail-heatmap-wrap");
      if (!names.length || !keys.length) {
        add(wrap, el("detail-empty", "привычки не записаны за период"));
        return wrap;
      }

      const grid = add(wrap, el("detail-heatmap"));
      grid.style.setProperty("--cols", String(keys.length));

      const head = add(grid, el("detail-heatmap-row"));
      add(head, el("detail-heatmap-name", ""));
      const labelStep = keys.length <= 10 ? Math.max(1, keys.length - 1) : keys.length <= 40 ? 5 : 10;
      keys.forEach((key, index) => {
        const showLabel = index === 0 || index === keys.length - 1 || (labelStep > 1 && index % labelStep === 0);
        const label = add(head, el("detail-heatmap-day", showLabel ? fmtDay(key) : ""));
        label.title = fmtDayLong(key);
      });

      names.forEach((name) => {
        const row = add(grid, el("detail-heatmap-row"));
        add(row, el("detail-heatmap-name", name));
        keys.forEach((key) => {
          const day = stats.dayIndex.get(key);
          const value = day ? day.habitGood[name] : null;
          const cell = add(row, el("detail-heatmap-cell"));
          cell.classList.add(value === true ? "is-good" : value === false ? "is-bad" : "is-empty");
          cell.title = fmtDayLong(key) + ": " + (value === true ? "хорошо" : value === false ? "плохо" : "нет записи");
          cell.addEventListener("click", () => openDay(key));
        });
      });

      return wrap;
    };

    const renderHabitMonths = (current) => {
      const wrap = el("detail-habit-months");
      if (!current.habits.length) {
        add(wrap, el("detail-empty", "привычки не записаны за период"));
        return wrap;
      }
      const months = [...new Set(current.keys.map((key) => key.slice(0, 7)))].sort();
      const head = add(wrap, el("detail-habit-month-row detail-habit-month-head"));
      add(head, el("detail-habit-month-name", "привычка"));
      months.forEach((month) => add(head, el("detail-habit-month-label", MONTHS_SHORT[Number(month.slice(5, 7)) - 1])));
      add(head, el("detail-habit-month-rate", "доля"));

      current.habits.forEach((row) => {
        const line = add(wrap, el("detail-habit-month-row"));
        add(line, el("detail-habit-month-name", row.name));
        months.forEach((month) => {
          let good = 0;
          let recorded = 0;
          current.keys.forEach((key) => {
            if (!key.startsWith(month)) return;
            const day = stats.dayIndex.get(key);
            if (!day) return;
            const value = day.habitGood[row.name];
            if (value === null || value === undefined) return;
            recorded += 1;
            if (value) good += 1;
          });
          const cell = add(line, el("detail-habit-month-cell"));
          if (!recorded) {
            cell.classList.add("is-empty");
            cell.title = month + ": нет записей";
            return;
          }
          const rate = good / recorded;
          cell.classList.add(rate >= 0.8 ? "is-great" : rate >= 0.6 ? "is-good" : rate >= 0.4 ? "is-mid" : "is-low");
          cell.textContent = String(Math.round(rate * 100));
          cell.title = MONTHS_FULL[Number(month.slice(5, 7)) - 1] + " " + month.slice(0, 4) + ": " + good + " из " + recorded;
        });
        add(line, el("detail-habit-month-rate", Math.round(row.rate * 100) + "%"));
      });

      return wrap;
    };

    const moodLevel = (value) => (value <= 30 ? "bad" : value <= 45 ? "low" : value <= 60 ? "mid" : value <= 75 ? "good" : "great");

    const renderWorstDays = (series, limit) => {
      const wrap = el("detail-worst");
      add(wrap, el("detail-sub-title", "худшие дни"));
      const rows = series.slice().sort((a, b) => a.value - b.value).slice(0, limit);
      if (!rows.length) {
        add(wrap, el("detail-empty", "нет данных"));
        return wrap;
      }
      rows.forEach((point) => {
        const row = add(wrap, el("detail-worst-row"));
        const dayButton = node("button", "detail-worst-day", fmtDayLong(point.key) + " · " + engine.weekdayShort(point.key));
        dayButton.type = "button";
        dayButton.addEventListener("click", () => openDay(point.key));
        add(row, dayButton);
        add(row, el("detail-worst-value is-" + moodLevel(point.value), String(point.value)));
      });
      return wrap;
    };

    const renderMoodCalendar = (series) => {
      const wrap = el("detail-calendar");
      if (!series.length) {
        add(wrap, el("detail-empty", "нет данных"));
        return wrap;
      }
      const byKey = new Map(series.map((point) => [point.key, point.value]));
      const months = [...new Set(series.map((point) => String(point.key).slice(0, 7)))].sort();
      months.forEach((month) => {
        const row = add(wrap, el("detail-calendar-row"));
        add(row, el("detail-calendar-month", MONTHS_SHORT[Number(month.slice(5, 7)) - 1]));
        const daysInMonth = new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0).getDate();
        for (let day = 1; day <= 31; day += 1) {
          const key = month + "-" + String(day).padStart(2, "0");
          const cell = add(row, el("detail-calendar-cell"));
          if (day > daysInMonth) {
            cell.classList.add("is-out");
            continue;
          }
          const value = byKey.get(key);
          if (value === undefined) {
            cell.classList.add("is-empty");
            continue;
          }
          cell.classList.add("is-" + moodLevel(value));
          cell.title = fmtDayLong(key) + ": " + value;
          cell.addEventListener("click", () => openDay(key));
        }
      });
      return wrap;
    };

    const renderStreaks = (current) => {
      const wrap = el("detail-streaks");
      if (!current.habits.length) {
        add(wrap, el("detail-empty", "нет данных"));
        return wrap;
      }

      const head = add(wrap, el("detail-streak-row detail-streak-row-head"));
      ["привычка", "стрик", "лучший", "доля"].forEach((label, index) => {
        const cell = add(head, el("detail-streak-cell", label));
        if (index > 0) cell.classList.add("is-number");
      });

      const streakLimit = current.habits.length <= 12 ? current.habits.length : 7;
      current.habits
        .slice()
        .sort((a, b) => b.currentStreak - a.currentStreak)
        .slice(0, streakLimit)
        .forEach((row) => {
          const line = add(wrap, el("detail-streak-row"));
          add(line, el("detail-streak-cell", row.name));
          add(line, el("detail-streak-cell is-number", fmtInt(row.currentStreak)));
          add(line, el("detail-streak-cell is-number", fmtInt(row.bestStreak)));
          const rate = add(line, el("detail-streak-rate"));
          const bar = add(rate, el("detail-rate-bar"));
          add(bar, el("detail-rate-fill")).style.width = `${Math.round(row.rate * 100)}%`;
          add(rate, el("detail-rate-text", `${Math.round(row.rate * 100)}%`));
        });

      if (current.habits.length > streakLimit) {
        const rest = current.habits.length - streakLimit;
        add(wrap, el("detail-card-foot", `и ещё ${rest} ${plural(rest, "привычка", "привычки", "привычек")}`));
      }
      return wrap;
    };

    const renderTagList = (current) => {
      const wrap = el("detail-tags");
      if (!current.tasks.doneByTag.length) {
        add(wrap, el("detail-empty", "закрытых задач нет"));
        return wrap;
      }
      const max = current.tasks.doneByTag[0].count;
      current.tasks.doneByTag.slice(0, 8).forEach((row) => {
        const line = add(wrap, el("detail-tag-line"));
        add(line, el("detail-tag-name", row.tag));
        const track = add(line, el("detail-tag-track"));
        add(track, el("detail-tag-fill")).style.width = `${Math.round((row.count / max) * 100)}%`;
        add(line, el("detail-tag-count", fmtInt(row.count)));
      });
      return wrap;
    };

    const renderRecords = (current) => {
      const wrap = el("detail-records");
      const rows = [];
      if (current.records.bestMood) {
        rows.push({ label: "лучшее настроение", value: String(current.records.bestMood.value), day: current.records.bestMood.key });
      }
      if (current.records.worstMood) {
        rows.push({ label: "худшее настроение", value: String(current.records.worstMood.value), day: current.records.worstMood.key });
      }
      if (current.records.bestTasksDay) {
        rows.push({ label: "больше всего задач", value: fmtInt(current.records.bestTasksDay.value), day: current.records.bestTasksDay.key });
      }

      if (current.records.longestStreak) {
        rows.push({
          label: `стрик: ${current.records.longestStreak.name}`,
          value: `${fmtInt(current.records.longestStreak.bestStreak)} дн.`,
          day: null,
        });
      }
      if (current.sleep.series.length) {
        const bestSleep = current.sleep.series.reduce((best, point) => (point.value > best.value ? point : best), current.sleep.series[0]);
        rows.push({ label: "самый долгий сон", value: `${fmtOne(bestSleep.value)} ч`, day: bestSleep.key });
      }
      const bestCaptures = current.captures.byDay.reduce((best, point) => (point.value > (best ? best.value : 0) ? point : best), null);
      if (bestCaptures) {
        rows.push({ label: "больше всего ссылок", value: fmtInt(bestCaptures.value), day: bestCaptures.key });
      }
      if (!rows.length) {
        add(wrap, el("detail-empty", "рекордов пока нет"));
        return wrap;
      }
      rows.forEach((row) => {
        const line = add(wrap, el("detail-record-line"));
        add(line, el("detail-record-label", row.label));
        const right = add(line, el("detail-record-right"));
        add(right, el("detail-record-value", row.value));
        if (row.day) {
          const dayButton = button(fmtDay(row.day), () => openDay(row.day), "detail-day-button");
          right.appendChild(dayButton);
        }
      });
      return wrap;
    };

    const renderExtras = (current) => {
      const wrap = el("detail-extras");
      const health = add(wrap, el("detail-extra-block"));
      add(health, el("detail-extra-title", "Здоровье"));
      if (!current.health.unhealthy.length) {
        add(health, el("detail-extra-line", "отметок о плохом самочувствии нет"));
      } else {
        current.health.unhealthy.slice(0, 6).forEach((row) => {
          const line = add(health, el("detail-extra-line"));
          add(line, el("detail-extra-value", row.health || "плохо"));
          line.appendChild(button(fmtDay(row.key), () => openDay(row.key), "detail-day-button"));
        });
      }

      const desire = add(wrap, el("detail-extra-block"));
      add(desire, el("detail-extra-title", "Желание действовать"));
      const desireText = current.desire.recorded
        ? `${Math.round(current.desire.rate * 100)}% дней`
        : "нет данных";
      add(desire, el("detail-extra-line", desireText));

      const captures = add(wrap, el("detail-extra-block"));
      add(captures, el("detail-extra-title", "Захваченные ссылки"));
      add(captures, el("detail-extra-line", current.captures.total ? fmtInt(current.captures.total) : "нет"));
      current.captures.byCategory.slice(0, 5).forEach((row) => {
        const line = add(captures, el("detail-extra-line detail-extra-line-split"));
        add(line, el("detail-extra-value", row.category));
        add(line, el("detail-extra-count", fmtInt(row.count)));
      });
      return wrap;
    };

    const render = () => {
      clear(root);
      const range = engine.rangeFor(state.period, todayKey);
      const current = engine.slice(stats, range);
      const previous = engine.slice(stats, engine.previousRange(range));
      const diff = engine.compare(current, previous);
      const hasPrevious = {
        mood: previous.mood.count > 0,
        tasks: previous.tasks.planned > 0 || previous.tasks.done > 0,

        sleep: previous.sleep.count > 0,
        captures: previous.captures.total > 0,
      };

      const header = add(root, el("detail-header"));
      const headText = add(header, el("detail-head-text"));
      add(headText, el("detail-title", "Статистика"));
      add(headText, el("detail-subtitle", rangeLabel(range)));
      const controls = add(header, el("detail-controls"));
      const periods = add(controls, el("detail-periods"));
      PERIODS.forEach((item) => {
        const active = item.id === state.period;
        const periodButton = button(item.label, () => {
          state.period = item.id;
          render();
        }, active ? "is-active" : "");
        periodButton.setAttribute("aria-pressed", String(active));
        periods.appendChild(periodButton);
      });
      const compareButton = button(state.compare ? "сравнение вкл" : "сравнение выкл", () => {
        state.compare = !state.compare;
        render();
      }, state.compare ? "is-active" : "");
      compareButton.title = "Показывать разницу с предыдущим периодом";
      controls.appendChild(compareButton);
      controls.appendChild(refreshButton(() => {
        window.__detailStats = null;
        try {
          app.workspace.trigger("dataview:refresh-views");
        } catch (error) {
          console.warn("[detail] refresh failed", error);
        }
      }));

      const kpis = add(root, el("detail-kpis"));
      kpis.appendChild(kpiCard(
        "настроение",
        current.mood.count ? fmtOne(current.mood.average) : "нет",
        `${fmtInt(current.mood.count)} ${plural(current.mood.count, "запись", "записи", "записей")}`,
        hasPrevious.mood ? diff.mood : undefined,
        1,
      ));
      kpis.appendChild(kpiCard(
        "дневник",
        `${current.recordedDays}`,
        `из ${current.keys.length} дней`,
      ));
      kpis.appendChild(kpiCard(
        "задачи",
        fmtInt(current.tasks.done),
        current.tasks.overdue ? `план ${fmtInt(current.tasks.planned)} · просрочено ${fmtInt(current.tasks.overdue)}` : `план ${fmtInt(current.tasks.planned)}`,
        hasPrevious.tasks ? diff.tasks : undefined,
        0,
      ));

      kpis.appendChild(kpiCard(
        "сон",
        current.sleep.count ? `${fmtOne(current.sleep.average)} ч` : "нет",
        current.sleep.count ? `${fmtInt(current.sleep.count)} ${plural(current.sleep.count, "запись", "записи", "записей")}` : "",
        hasPrevious.sleep ? diff.sleep : undefined,
        1,
      ));
      kpis.appendChild(kpiCard(
        "ссылки",
        fmtInt(current.captures.total),
        `добавлено за период`,
        hasPrevious.captures ? diff.captures : undefined,
        0,
      ));

      const isYear = current.keys.length > 120;
      const moodCard = card("Настроение", `среднее ${current.mood.count ? fmtOne(current.mood.average) : "нет"}`, "detail-card-wide");
      moodCard.appendChild(lineChart(current.mood.series, {
        max: 100,
        average: current.mood.average,
        mode: isYear ? "months" : "days",
        height: 200,
      }));
      if (isYear && current.mood.series.length) {
        const monthAverage = aggregateMonthly(current.mood.series, "avg");
        if (monthAverage.length) {
          add(moodCard, el("detail-sub-title", "среднее по месяцам"));
          moodCard.appendChild(barChart(monthAverage, {
            height: 150,
            max: 100,
            mode: "months",
            tooltip: (point) => MONTHS_SHORT[Number(point.month.slice(5, 7)) - 1] + " " + point.month.slice(0, 4) + ": " + point.value,
            onClick: (key) => openMonthNote(key.slice(0, 7)),
          }));
        }
        const worstMonths = monthAverage.slice().sort((a, b) => a.value - b.value).slice(0, 3).filter((row) => row.value > 0);
        if (worstMonths.length) {
          add(moodCard, el("detail-sub-title", "худшие месяцы"));
          const monthsWrap = add(moodCard, el("detail-worst"));
          worstMonths.forEach((row) => {
            const line = add(monthsWrap, el("detail-worst-row"));
            const monthButton = node("button", "detail-worst-day", MONTHS_FULL[Number(row.month.slice(5, 7)) - 1] + " " + row.month.slice(0, 4));
            monthButton.type = "button";
            monthButton.addEventListener("click", () => openMonthNote(row.month));
            add(line, monthButton);
            add(line, el("detail-worst-value is-" + moodLevel(row.value), fmtOne(row.value)));
          });
        }
        moodCard.appendChild(renderWorstDays(current.mood.series, 10));
        add(moodCard, el("detail-sub-title", "календарь по дням"));
        moodCard.appendChild(renderMoodCalendar(current.mood.series));
      }
      if (current.mood.buckets.some((bucket) => bucket.days)) {
        const buckets = add(moodCard, el("detail-buckets"));
        current.mood.buckets.forEach((bucket) => {
          const item = add(buckets, el("detail-bucket"));
          add(item, el(`detail-bucket-dot bucket-${bucket.from}`));
          add(item, el("detail-bucket-label", bucket.label));
          add(item, el("detail-bucket-value", `${bucket.days} дн.`));
        });
      }
      root.appendChild(moodCard);

      const recordsCard = card("Рекорды", "за выбранный период", "detail-card-side");
      recordsCard.appendChild(renderRecords(current));
      root.appendChild(recordsCard);

      const habitsCard = card(
        "Привычки",
        isYear
          ? `доля по месяцам · ${current.habits.length} ${plural(current.habits.length, "привычка", "привычки", "привычек")}`
          : `все ${current.keys.length} дней периода`,
        "detail-card-wide",
      );
      habitsCard.appendChild(isYear ? renderHabitMonths(current) : renderHabitHeatmap(current));
      root.appendChild(habitsCard);

      const streaksCard = card("Стрики", "текущий и лучший", "detail-card-side");
      streaksCard.appendChild(renderStreaks(current));
      root.appendChild(streaksCard);

      const tasksCard = card("Задачи", `закрыто ${fmtInt(current.tasks.done)}${isYear ? " · по месяцам" : ""}`);
      const taskSeries = isYear
        ? aggregateMonthly(seriesFromDays(current.days, "tasksDone"), "sum")
        : seriesFromDays(current.days, "tasksDone");
      tasksCard.appendChild(barChart(taskSeries, {
        height: 150,
        emptyText: "закрытых задач нет",
        mode: isYear ? "months" : "days",
        tooltip: isYear
          ? (point) => MONTHS_SHORT[Number(point.month.slice(5, 7)) - 1] + ": " + point.value + " задач"
          : undefined,
        onClick: isYear ? (key) => openMonthNote(key.slice(0, 7)) : openDay,
      }));
      tasksCard.appendChild(renderTagList(current));
      root.appendChild(tasksCard);


      const sleepCard = card("Сон", current.sleep.count ? `среднее ${fmtOne(current.sleep.average)} ч` : "нет данных");
      if (current.sleep.count) {
        const sleepTop = Math.max(8, Math.ceil(Math.max(...current.sleep.series.map((point) => point.value)) + 1));
        const sleepSeries = isYear ? aggregateMonthly(current.sleep.series, "avg") : current.sleep.series;
        sleepCard.appendChild(lineChart(sleepSeries, {
          max: sleepTop,
          height: 150,
          average: current.sleep.average,
          mode: isYear ? "months" : "days",
          tooltip: isYear
            ? (point) => MONTHS_SHORT[Number(point.month.slice(5, 7)) - 1] + ": " + point.value + " ч"
            : undefined,
          onClick: isYear ? (key) => openMonthNote(key.slice(0, 7)) : openDay,
        }));
        add(sleepCard, el("detail-card-foot", `минимум ${fmtOne(current.sleep.min)} ч · максимум ${fmtOne(current.sleep.max)} ч`));
      } else {
        add(sleepCard, el("detail-empty", "сон не записан за период"));
      }
      root.appendChild(sleepCard);

      const extrasCard = card("Ещё", "здоровье, желание, ссылки");
      extrasCard.appendChild(renderExtras(current));
      root.appendChild(extrasCard);
    };

    render();
  } catch (error) {
    console.error("[detail] render failed", error);
    renderError(error);
  }
})();
