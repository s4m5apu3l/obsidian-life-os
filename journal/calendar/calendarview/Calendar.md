---
cssclasses:
  - dashboard
  - stretch
  - no-scroll
---
```dataviewjs
await dv.view("journal/calendar/calendarview", {
	pages: "",
	view: "month", 
	firstDayOfWeek: "1", 
	dailyNoteFolder: "journal/daily",
	options: "style1 filter noCellNameEvent noWeekNr noFilename lineClamp3 noLayer", css: " .grid { height: 700px !important} "
})
```
