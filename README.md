# Obsidian Life OS

Сборка Obsidian для ежедневника, задач и статистики: домашний экран, дневник с привычками, панель задач, графики и итоги месяца и года. Всё на русском, только стандартные плагины, без внешних сервисов.

Демо-данные вымышленные: 4 месяца дневников, задачи, помидоро-лог, ссылки.

## Скриншоты

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/home.png" alt="Домашний экран"></td>
    <td width="50%"><img src="docs/screenshots/statistics-30.png" alt="Статистика за 30 дней"></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/screenshots/statistics-month.png" alt="Статистика за месяц"></td>
    <td width="50%"><img src="docs/screenshots/statistics-year.png" alt="Статистика за год"></td>
  </tr>
</table>

## Что внутри

- `00_home.md` — домашний экран: сегодня, просрочка, настроение, привычки, фокус, захват задач и мыслей, 9 тем, помидоро-таймер закреплён справа.
- `journal/daily/` — дневники. Текущий месяц плоско, завершённые в `journal/daily/YYYY/MM_month/`.
- `journal/calendar/Панель задач.md` — все задачи по горизонтам.
- `journal/stats/Детальная статистика.md` — 30 дней, месяц, год: настроение, сон, привычки, стрики, задачи, ссылки.
- `journal/stats/YYYY/` — итоги месяцев и года.
- `journal/tasks/kanban/` — доски задач.
- `base/inbox/` — захваченные ссылки.

## Установка

1. Скачай ZIP из [релиза](https://github.com/s4m5apu3l/obsidian-life-os/releases) или открой [репозиторий](https://github.com/s4m5apu3l/obsidian-life-os) и нажми **Code → Download ZIP**.
2. Распакуй в папку без русских букв в пути, например `C:\vaults\obsidian-life-os`.
3. В Obsidian: **Open folder as vault**. Плагины разреши, если спросит.

Обновления через git: `git clone https://github.com/s4m5apu3l/obsidian-life-os.git`, потом `git pull`.

## Плагины

Dataview, Tasks, Kanban, QuickAdd, Homepage, Home Width, Dashboard Mode, Pomodoro Logger, Spaced Repetition, Tick Tones. Настройки уже в `.obsidian`.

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
