const STAGES = ["лид", "в работе", "оффер", "сделка", "сдан", "пауза"];
const OPEN_STAGES = ["лид", "в работе", "оффер", "сделка"];
const CLOSED_STAGES = ["сдан", "пауза"];

const STAGE = {
  "лид": { tone: "muted", order: 1 },
  "в работе": { tone: "blue", order: 2 },
  "оффер": { tone: "yellow", order: 3 },
  "сделка": { tone: "green", order: 4 },
  "сдан": { tone: "green", order: 5 },
  "пауза": { tone: "orange", order: 6 },
  "": { tone: "muted", order: 7 },
};

const STAGE_LABEL = {
  "": "без стадии",
  "лид": "лид",
  "в работе": "в работе",
  "оффер": "оффер",
  "сделка": "сделка",
  "сдан": "сдан",
  "пауза": "пауза",
};

const el = (tag, cls, text) => {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text != null) node.textContent = text;
  return node;
};

const toISO = (value) => {
  if (!value) return "";
  if (typeof value === "string") return value.slice(0, 10);
  if (typeof value.toISODate === "function") return value.toISODate();
  if (typeof value.toISO === "function") return String(value.toISO()).slice(0, 10);
  return String(value).slice(0, 10);
};

const todayISO = () => {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
};

const daysBetween = (from, to) => {
  if (!from || !to) return null;
  const a = Date.parse(from + "T00:00:00");
  const b = Date.parse(to + "T00:00:00");
  if (Number.isNaN(a) || Number.isNaN(b)) return null;
  return Math.round((b - a) / 86400000);
};

const shortDate = (iso) => {
  if (!iso) return "—";
  const parts = iso.split("-");
  return parts.length === 3 ? `${parts[2]}.${parts[1]}.${parts[0].slice(2)}` : iso;
};

const money = (value) => {
  if (value == null || value === "") return "—";
  const num = Number(value);
  if (Number.isNaN(num)) return "—";
  return num.toLocaleString("ru-RU") + " ₽";
};

const stageTone = (stage) => (STAGE[stage] ? STAGE[stage].tone : "muted");
const stageOrder = (stage) => (STAGE[stage] ? STAGE[stage].order : 10);
const urlLabel = (url) => (url ? String(url).replace(/^https?:\/\//, "").replace(/\/$/, "") : "");

const openNote = (path) => {
  const clean = String(path).replace(/\.md$/, "");
  app.workspace.openLinkText(clean, "", false);
};

const refresh = () => app.workspace.trigger("dataview:refresh-views");

const closePopup = () => {
  document.querySelectorAll(".cl-menu, .cl-modal").forEach((node) => node.remove());
};

const writeFields = async (page, patch) => {
  const file = app.vault.getAbstractFileByPath(page.file.path);
  if (!file) return false;
  await app.fileManager.processFrontMatter(file, (frontmatter) => {
    for (const [key, value] of Object.entries(patch)) {
      if (value === "" || value == null) delete frontmatter[key];
      else frontmatter[key] = value;
    }
    frontmatter.updated = todayISO();
  });
  refresh();
  [600, 2000].forEach((ms) => setTimeout(refresh, ms));
  return true;
};

const stageChip = (page, commit) => {
  const button = el("button", `cl-chip cl-chip--${stageTone(page.status)} cl-chip-button`, page.status || "без стадии");
  button.type = "button";
  button.title = "Сменить стадию";
  button.addEventListener("click", (event) => {
    event.stopPropagation();
    closePopup();
    const rect = button.getBoundingClientRect();
    const menu = el("div", "cl-menu");
    let separatorAdded = false;
    STAGES.concat([""]).forEach((stage) => {
      if (stage === "сдан" && !separatorAdded) {
        menu.appendChild(el("div", "cl-menu-sep"));
        separatorAdded = true;
      }
      const item = el("button", "cl-menu-item" + (stage === (page.status || "") ? " cl-menu-item--active" : ""), STAGE_LABEL[stage]);
      item.type = "button";
      item.dataset.stage = stage;
      item.addEventListener("click", async () => {
        closePopup();
        await commit({ status: stage });
      });
      menu.appendChild(item);
    });
    document.body.appendChild(menu);
    const width = menu.offsetWidth || 200;
    const height = menu.offsetHeight || 300;
    const left = Math.min(Math.max(8, rect.left), Math.max(8, window.innerWidth - width - 8));
    const fitsBelow = rect.bottom + 6 + height <= window.innerHeight - 8;
    const top = fitsBelow ? rect.bottom + 6 : Math.max(8, rect.top - height - 6);
    menu.style.left = Math.round(left) + "px";
    menu.style.top = Math.round(top) + "px";
    setTimeout(() => {
      const outside = (ev) => {
        if (!menu.contains(ev.target)) {
          closePopup();
          document.removeEventListener("click", outside);
          document.removeEventListener("keydown", onEsc);
          window.removeEventListener("resize", closePopup);
          window.removeEventListener("scroll", closePopup, true);
        }
      };
      const onEsc = (ev) => {
        if (ev.key === "Escape") {
          closePopup();
          document.removeEventListener("keydown", onEsc);
          document.removeEventListener("click", outside);
        }
      };
      document.addEventListener("click", outside);
      document.addEventListener("keydown", onEsc);
      window.addEventListener("resize", closePopup);
      window.addEventListener("scroll", closePopup, true);
    }, 0);
  });
  return button;
};

const editModal = (page, commit) => {
  closePopup();
  const overlay = el("div", "cl-modal");
  const panel = el("div", "cl-modal-panel");
  panel.appendChild(el("div", "cl-modal-title", `${page.client || page.project} · ${page.project || ""}`));

  const field = (label, value, placeholder) => {
    const wrap = el("label", "cl-field");
    wrap.appendChild(el("span", "cl-field-label", label));
    const input = el("input", "cl-field-input");
    input.type = "text";
    input.value = value || "";
    input.placeholder = placeholder || "";
    wrap.appendChild(input);
    panel.appendChild(wrap);
    return input;
  };

  const stepInput = field("Следующий шаг", page.next_step || "", "что сделать дальше");
  const dateInput = field("Дата шага", toISO(page.next_step_date), "YYYY-MM-DD");
  const priceInput = field("Цена, ₽", page.price != null ? String(page.price) : "", "например 10000");
  const urlInput = field("Сайт", page.url || "", "https://…");

  const actions = el("div", "cl-modal-actions");
  const save = el("button", "cl-button cl-button--primary", "Сохранить");
  save.type = "button";
  const cancel = el("button", "cl-button", "Отмена");
  cancel.type = "button";
  actions.appendChild(save);
  actions.appendChild(cancel);
  panel.appendChild(actions);
  overlay.appendChild(panel);
  document.body.appendChild(overlay);

  const close = () => overlay.remove();
  cancel.addEventListener("click", close);
  overlay.addEventListener("click", (event) => {
    if (event.target === overlay) close();
  });
  const onKey = (event) => {
    if (event.key === "Escape") {
      close();
      document.removeEventListener("keydown", onKey);
    }
  };
  document.addEventListener("keydown", onKey);

  save.addEventListener("click", async () => {
    save.disabled = true;
    const price = priceInput.value.trim();
    await commit({
      next_step: stepInput.value.trim(),
      next_step_date: dateInput.value.trim(),
      price: price === "" ? "" : Number(price),
      url: urlInput.value.trim(),
    });
    close();
  });

  stepInput.focus();
};

const buildRoot = () => dv.el("div", "", { cls: "clients-dash" });

const render = (root) => {
  const pages = dv.pages('"base/clients"').array();
  const notes = pages.filter((page) => page.type === "client" || page.type === "lead");
  const today = todayISO();

  const open = notes.filter((page) => OPEN_STAGES.includes(page.status || ""));
  const closed = notes.filter((page) => CLOSED_STAGES.includes(page.status || ""));
  const overdue = open.filter((page) => {
    const date = toISO(page.next_step_date);
    return date && date < today;
  });

  const head = el("div", "cl-head");
  const headText = el("div", "cl-head-text");
  headText.appendChild(el("h2", "cl-title", "Клиенты"));
  headText.appendChild(
    el("div", "cl-sub", `${notes.length} клиентов · ${open.length} открытых · ${closed.length} закрытых · ${overdue.length} просрочено · обновлено ${shortDate(today)}`)
  );
  head.appendChild(headText);

  const headActions = el("div", "cl-head-actions");
  const funnelButton = el("button", "cl-button", "воронка");
  funnelButton.type = "button";
  funnelButton.addEventListener("click", () => openNote("base/clients/00_funnel"));
  const addButton = el("button", "cl-button cl-button--primary", "+ клиент");
  addButton.type = "button";
  addButton.addEventListener("click", () => {
    if (!app.commands.executeCommandById("quickadd:choice:qa-new-client-0001")) {
      new Notice("QuickAdd не нашёл «Новый клиент».");
    }
  });
  const refreshButton = el("button", "cl-button", "обновить");
  refreshButton.type = "button";
  refreshButton.addEventListener("click", refresh);
  headActions.appendChild(funnelButton);
  headActions.appendChild(addButton);
  headActions.appendChild(refreshButton);
  head.appendChild(headActions);
  root.appendChild(head);

  const state = { stage: "", group: "all", query: "", sort: "stage" };

  const filters = el("div", "cl-filters");
  const search = el("input", "cl-search");
  search.type = "search";
  search.placeholder = "найти клиента или проект";
  search.addEventListener("input", () => {
    state.query = search.value.trim().toLowerCase();
    updateTable();
  });
  filters.appendChild(search);

  const groupButtons = [];
  const groupDefs = [
    ["all", "все"],
    ["open", "открытые"],
    ["closed", "закрытые"],
  ];
  groupDefs.forEach(([key, label]) => {
    const button = el("button", "cl-filter" + (key === "all" ? " cl-filter--active" : ""), label);
    button.type = "button";
    button.addEventListener("click", () => {
      state.group = key;
      groupButtons.forEach((item) => item.node.classList.toggle("cl-filter--active", item.key === key));
      state.stage = "";
      updateStagePills();
      updateTable();
    });
    groupButtons.push({ key, node: button });
    filters.appendChild(button);
  });

  const sortSelect = el("select", "cl-sort");
  [["stage", "по стадии"], ["date", "по дате шага"], ["updated", "по обновлению"], ["price", "по цене"]].forEach(([value, label]) => {
    const option = el("option", null, label);
    option.value = value;
    sortSelect.appendChild(option);
  });
  sortSelect.addEventListener("change", () => {
    state.sort = sortSelect.value;
    updateTable();
  });
  filters.appendChild(sortSelect);
  root.appendChild(filters);

  const stageBar = el("div", "cl-stages");
  const stagePills = new Map();
  const stageCounts = new Map();
  STAGES.forEach((stage) => {
    const count = notes.filter((page) => (page.status || "") === stage).length;
    const pill = el("button", "cl-stage" + (count ? "" : " cl-stage--empty"), STAGE_LABEL[stage]);
    pill.type = "button";
    const value = el("span", "cl-stage-value", String(count));
    pill.appendChild(value);
    stageCounts.set(stage, value);
    pill.addEventListener("click", () => {
      state.stage = state.stage === stage ? "" : stage;
      state.group = "all";
      groupButtons.forEach((item) => item.node.classList.toggle("cl-filter--active", item.key === "all"));
      updateStagePills();
      updateTable();
    });
    stagePills.set(stage, pill);
    stageBar.appendChild(pill);
  });
  root.appendChild(stageBar);

  const updateStagePills = () => {
    stagePills.forEach((pill, stage) => {
      pill.classList.toggle("cl-stage--active", state.stage === stage);
    });
  };

  const updateCounters = () => {
    stageCounts.forEach((value, stage) => {
      const count = notes.filter((page) => (page.status || "") === stage).length;
      value.textContent = String(count);
      if (value.parentElement) value.parentElement.classList.toggle("cl-stage--empty", count === 0);
    });
  };

  const commit = async (page, patch) => {
    await writeFields(page, patch);
    Object.entries(patch).forEach(([key, value]) => {
      if (value === "" || value == null) delete page[key];
      else page[key] = value;
    });
    page.updated = today;
    updateCounters();
    updateTable();
  };

  const tableWrap = el("div", "cl-table-wrap");
  root.appendChild(tableWrap);

  const matches = (page) => {
    const stage = page.status || "";
    if (state.stage && stage !== state.stage) return false;
    if (state.group === "open" && !OPEN_STAGES.includes(stage)) return false;
    if (state.group === "closed" && !CLOSED_STAGES.includes(stage)) return false;
    if (!state.query) return true;
    const haystack = `${page.client || ""} ${page.project || ""} ${page.url || ""}`.toLowerCase();
    return haystack.includes(state.query);
  };

  const sortRows = (rows) => {
    if (state.sort === "date") {
      return rows.sort((a, b) => {
        const da = toISO(a.next_step_date) || "9999-99-99";
        const db = toISO(b.next_step_date) || "9999-99-99";
        return da.localeCompare(db);
      });
    }
    if (state.sort === "updated") {
      return rows.sort((a, b) => (toISO(b.updated) || "").localeCompare(toISO(a.updated) || ""));
    }
    if (state.sort === "price") {
      return rows.sort((a, b) => (Number(b.price) || 0) - (Number(a.price) || 0));
    }
    return rows.sort((a, b) => {
      const order = stageOrder(a.status) - stageOrder(b.status);
      if (order !== 0) return order;
      return (toISO(a.next_step_date) || "9999-99-99").localeCompare(toISO(b.next_step_date) || "9999-99-99");
    });
  };

  const updateTable = () => {
    tableWrap.replaceChildren();
    const rows = sortRows(notes.filter(matches));

    const table = el("table", "cl-table cl-table--grid");
    const thead = el("thead");
    const headRow = el("tr");
    ["Клиент", "Стадия", "Цена", "Сайт", "Шаг", "Дата"].forEach((label, index) => {
      const th = el("th", "cl-th" + (index === 2 ? " cl-col-num" : ""), label);
      headRow.appendChild(th);
    });
    thead.appendChild(headRow);
    table.appendChild(thead);

    const tbody = el("tbody");
    if (!rows.length) {
      const emptyRow = el("tr");
      const cell = el("td", "cl-td cl-empty-cell", "ничего не найдено");
      cell.colSpan = 6;
      emptyRow.appendChild(cell);
      tbody.appendChild(emptyRow);
    }
    rows.forEach((page) => {
      const row = el("tr", "cl-row");

      const nameCell = el("td", "cl-td");
      const nameBox = el("div", "cl-cell-name");
      const nameButton = el("button", "cl-link", page.client || page.project || page.file.name);
      nameButton.type = "button";
      nameButton.title = page.file.path;
      nameButton.addEventListener("click", () => openNote(page.file.path));
      nameBox.appendChild(nameButton);
      if (page.project) nameBox.appendChild(el("span", "cl-cell-note", page.project));
      nameCell.appendChild(nameBox);
      row.appendChild(nameCell);

      const stageCell = el("td", "cl-td cl-cell-status");
      stageCell.appendChild(stageChip(page, (patch) => commit(page, patch)));
      row.appendChild(stageCell);

      const priceCell = el("td", "cl-td cl-col-num");
      const priceButton = el("button", "cl-cell-button", money(page.price));
      priceButton.type = "button";
      priceButton.title = "Изменить цену и шаг";
      priceButton.addEventListener("click", (event) => {
        event.stopPropagation();
        editModal(page, (patch) => commit(page, patch));
      });
      priceCell.appendChild(priceButton);
      row.appendChild(priceCell);

      const urlCell = el("td", "cl-td cl-cell-url");
      if (page.url) {
        const link = el("a", "cl-ext", urlLabel(page.url));
        link.href = page.url;
        link.target = "_blank";
        link.rel = "noopener";
        urlCell.appendChild(link);
      } else {
        urlCell.appendChild(el("span", "cl-muted", "—"));
      }
      row.appendChild(urlCell);

      const stepCell = el("td", "cl-td cl-cell-step");
      const stepButton = el("button", "cl-cell-button", page.next_step || "записать шаг");
      stepButton.type = "button";
      stepButton.title = page.next_step ? "Изменить шаг и дату: " + page.next_step : "Записать шаг и дату";
      if (!page.next_step) stepButton.classList.add("cl-cell-button--muted");
      stepButton.addEventListener("click", (event) => {
        event.stopPropagation();
        editModal(page, (patch) => commit(page, patch));
      });
      stepCell.appendChild(stepButton);
      row.appendChild(stepCell);

      const dateCell = el("td", "cl-td cl-col-date");
      const stepDate = toISO(page.next_step_date);
      const isOverdue = stepDate && stepDate < today;
      dateCell.appendChild(el("span", isOverdue ? "cl-date cl-date--overdue" : "cl-date", stepDate ? shortDate(stepDate) : "—"));
      row.appendChild(dateCell);

      tbody.appendChild(row);
    });
    table.appendChild(tbody);
    tableWrap.appendChild(table);
  };

  updateTable();

  root.appendChild(el("div", "cl-foot", "Клик по стадии, цене или шагу меняет поля в заметке. Воронка по датам: [[00_funnel]]."));
};

const safe = (fn) => {
  const root = buildRoot();
  try {
    fn(root);
  } catch (error) {
    root.appendChild(el("div", "cl-error", "Дашборд упал: " + error.message));
    console.error(error);
  }
};

safe(render);
