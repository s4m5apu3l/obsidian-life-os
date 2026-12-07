/*
 * Home Width — ширина дашборда 00_home.
 *
 * Значение живёт в localStorage["home-width"] и применяется к .home-grid.
 * Его же читают кнопки в journal/calendar/home/view.js — источник правды один.
 *
 * Команды (Settings → Hotkeys):
 *   Home Width: шире            home-width:wider
 *   Home Width: уже             home-width:narrower
 *   Home Width: переключить     home-width:cycle
 *   Home Width: во всю ширину   home-width:full
 *   Home Width: обычная 1120    home-width:default
 */

const { Plugin, Notice } = require("obsidian");

const STEPS = ["960px", "1040px", "1120px", "100%"];
const DEFAULT_STEP = 2; // 1120px
const KEY = "home-width";

const label = (w) => (w === "100%" ? "во всю ширину" : w);

module.exports = class HomeWidth extends Plugin {
  async onload() {
    this.index = this.currentIndex();

    this.addCommand({
      id: "wider",
      name: "шире",
      callback: () => this.apply(this.index + 1),
    });
    this.addCommand({
      id: "narrower",
      name: "уже",
      callback: () => this.apply(this.index - 1),
    });
    this.addCommand({
      id: "cycle",
      name: "переключить",
      callback: () => this.apply(this.index + 1),
    });
    this.addCommand({
      id: "full",
      name: "во всю ширину",
      callback: () => this.apply(STEPS.length - 1),
    });
    this.addCommand({
      id: "default",
      name: "обычная 1120",
      callback: () => this.apply(DEFAULT_STEP),
    });

    this.addRibbonIcon("move-horizontal", "Home: переключить ширину", () => this.apply(this.index + 1));
  }

  currentIndex() {
    const saved = window.localStorage.getItem(KEY);
    const at = STEPS.indexOf(saved);
    return at >= 0 ? at : DEFAULT_STEP;
  }

  apply(index) {
    this.index = ((index % STEPS.length) + STEPS.length) % STEPS.length;
    const width = STEPS[this.index];
    window.localStorage.setItem(KEY, width);
    document.querySelectorAll(".home-grid").forEach((node) => {
      node.style.maxWidth = width;
    });
    new Notice("Home: " + label(width), 1500);
  }
};
