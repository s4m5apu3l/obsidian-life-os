const { Plugin } = require("obsidian");

const DEFAULT_SETTINGS = {
  enabled: true,
  classes: ["dashboard", "focus"],
  paths: ["00_home.md", "journal/stats/00_Итоги года.md", "journal/calendar/Панель задач.md"],
};

module.exports = class DashboardModePlugin extends Plugin {
  async onload() {
    this.settings = Object.assign({}, DEFAULT_SETTINGS, await this.loadData());
    this.applied = new WeakMap();
    this.registerEvent(this.app.workspace.on("file-open", (file) => this.defer(file)));
    this.app.workspace.onLayoutReady(() => this.defer(this.app.workspace.getActiveFile()));
  }

  defer(file) {
    if (!file || !this.settings.enabled) return;
    window.setTimeout(() => this.applyToFile(file), 0);
    window.setTimeout(() => this.applyToFile(file), 200);
  }

  frontmatterClasses(file) {
    const cache = this.app.metadataCache.getFileCache(file);
    const raw = cache && cache.frontmatter ? cache.frontmatter.cssclasses : null;
    if (!raw) return [];
    if (Array.isArray(raw)) return raw.map((value) => String(value));
    return String(raw).split(/[\s,]+/).filter(Boolean);
  }

  isDashboard(file) {
    if (!file) return false;
    if (this.settings.paths.includes(file.path)) return true;
    const classes = this.frontmatterClasses(file);
    return classes.some((value) => this.settings.classes.includes(value));
  }

  applyToFile(file) {
    if (!file || !this.isDashboard(file)) return;
    this.app.workspace.getLeavesOfType("markdown").forEach((leaf) => {
      const view = leaf.view;
      if (!view || !view.file || view.file.path !== file.path) return;
      if (this.applied.get(leaf) === file.path) return;
      this.applied.set(leaf, file.path);
      if (typeof view.getMode === "function" && view.getMode() === "preview") return;
      if (typeof view.setState === "function") {
        view.setState(Object.assign({}, view.getState(), { mode: "preview" }), { history: false });
      }
    });
  }
};
