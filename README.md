<div align="center">

# Obsidian Life OS

**Ежедневник, задачи и статистика в Obsidian. Русский интерфейс, данные локально.**

[![Release](https://img.shields.io/github/v/release/s4m5apu3l/obsidian-life-os?style=flat-square&color=68baca&label=release)](https://github.com/s4m5apu3l/obsidian-life-os/releases/latest)
[![Downloads](https://img.shields.io/github/downloads/s4m5apu3l/obsidian-life-os/total?style=flat-square&color=5fc97c&label=downloads)](https://github.com/s4m5apu3l/obsidian-life-os/releases)
[![Stars](https://img.shields.io/github/stars/s4m5apu3l/obsidian-life-os?style=flat-square&color=f5c542)](https://github.com/s4m5apu3l/obsidian-life-os)
[![Obsidian](https://img.shields.io/badge/Obsidian-1.5%2B-7c3aed?style=flat-square&logo=obsidian&logoColor=white)](https://obsidian.md)
[![License](https://img.shields.io/badge/License-MIT-a78bfa?style=flat-square)](#license)

<br />

![Демо: домашний экран и статистика](docs/screenshots/demo.gif)

</div>

Домашний экран, дневник с привычками, панель задач, графики и итоги месяца и года. Демо-данные вымышленные: 4 месяца дневников, задачи, помидоро-лог, ссылки.

## Что внутри

- `00_home.md` — домашний экран: сегодня, просрочка, настроение, привычки, фокус, захват задач и мыслей, 9 тем.
- `journal/daily/` — дневники. Текущий месяц плоско, завершённые в `journal/daily/YYYY/MM_month/`.
- `journal/calendar/Панель задач.md` — все задачи по горизонтам.
- `journal/stats/Детальная статистика.md` — 30 дней, месяц, год: настроение, сон, привычки, стрики, задачи, ссылки.
- `journal/stats/YYYY/` — итоги месяцев и года.
- `journal/tasks/kanban/` — доски задач.
- `base/inbox/` — захваченные ссылки.

## Плагины

| Плагин | Что делает |
|---|---|
| Dataview | запросы и дашборды поверх markdown |
| Tasks | задачи с датами, тегами, повторами и датой закрытия |
| Kanban | доски задач в markdown |
| QuickAdd | захват задач, мыслей, ссылок и дней рождения по горячим клавишам |
| Homepage | открывает `00_home` при запуске Obsidian |
| Home Width | ширина дашбордов по `Alt+Shift+W` |
| Dashboard Mode | открывает дашборды в режиме просмотра |
| Pomodoro Logger | таймер, лог сессий, статистика фокуса, дыхание |
| Spaced Repetition | карточки для повторения |
| Tick Tones | звук при закрытии задачи |

Плагины не ходят в аккаунты и API. Данные лежат в markdown, синхронизации и облака нет. Обновления плагинов ставит сам Obsidian.

## Установка

1. Скачай ZIP из [релиза](https://github.com/s4m5apu3l/obsidian-life-os/releases/latest) или открой [репозиторий](https://github.com/s4m5apu3l/obsidian-life-os) и нажми **Code → Download ZIP**.
2. Распакуй в папку без русских букв в пути, например `C:\vaults\obsidian-life-os`.
3. В Obsidian: **Open folder as vault**. Плагины разреши, если спросит.

Обновления через git: `git clone https://github.com/s4m5apu3l/obsidian-life-os.git`, потом `git pull`.

## Документация

- [Установка](docs/УСТАНОВКА.md)
- [Первый запуск](docs/ПЕРВЫЙ-ЗАПУСК.md)
- [Ежедневный поток](docs/ЕЖЕДНЕВНЫЙ-ПОТОК.md)
- [Горячие клавиши](docs/ГОРЯЧИЕ-КЛАВИШИ.md)
- [Кастомизация](docs/КАСТОМИЗАЦИЯ.md)
- [FAQ](docs/FAQ.md)
- [AGENTS.md](AGENTS.md) — правила для ИИ-агентов

Внутри Obsidian: `00_Документация.md`.

## Лицензия

MIT.
