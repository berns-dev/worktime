# Worktime

A personal work-hours tracker for iPhone, built with [Scriptable](https://scriptable.app) and Apple Shortcuts.

Tap a button when you arrive, and it tells you when you can leave. It handles the lunch break, short breaks during the day, and keeps a running balance of the minutes you've worked over or under.

## Why

My schedule is 8h15 of actual work Monday to Thursday and 7h on Friday, with a lunch break of 30 minutes to 2 hours that doesn't count as work. Working out the exact leaving time every day, especially after a longer lunch or a coffee break, got old fast. Generic time-tracking apps log hours, but none of them just answer the one question I have: *what time can I leave today?*

The defaults match that schedule. If yours is different, change it in the settings block at the top of `Worktime.js` before you start (see [Configuration](#configuration)).

## Features

- **One-tap clock in / break / clock out** from the Home Screen, the Lock Screen or Control Center, using Shortcuts.
- **Leaving time in a notification** right after each tap, and on a widget with a live countdown.
- **Lunch is automatic.** If you don't clock out for lunch, it assumes the default lunch (30 min) inside the lunch window. Clock it only when it runs longer.
- **One button for all breaks.** Inside the lunch window (13:00–15:00) the first break counts as lunch; any other time it's a short break.
- **Time balance** for the week, the month and overall, with the option to leave earlier using the minutes you have in hand.
- **Edit anything** from the widget: fix a forgotten punch, change a time, add a day you missed, set a longer lunch, adjust the balance.
- **Lock Screen widgets** (rectangular and inline) and optional **Focus mode** that turns on when you clock in and off when you clock out.
- Data stays on your iCloud Drive as a single JSON file. No accounts, no servers.

## How the time is counted

| Situation | What happens |
|---|---|
| You don't clock lunch | The default lunch (30 min) is taken off automatically once your day crosses 13:00 |
| You clock a lunch of 45 min | 45 min are taken off, not 30 + 45 |
| You clock a lunch of 20 min | 30 min are taken off (the minimum) |
| You set "Longer lunch: 40 min" without clocking it | 40 min are taken off |
| You take a 15 min break | It's added to your leaving time |
| A day without an "out" punch | It doesn't count towards the balance until fixed |
| Days with no punches (weekends, holidays) | Ignored |

## Requirements

- iPhone with iOS 17 or later (iOS 18 for Lock Screen and Control Center buttons)
- [Scriptable](https://apps.apple.com/app/scriptable/id1405459188) (free)
- Shortcuts (built into iOS)

## Setup

### 1. Add the script

1. Install Scriptable.
2. Copy the contents of [`Worktime.js`](Worktime.js).
3. In Scriptable, tap **+**, paste the code and name the script **Worktime**.
4. Allow notifications for Scriptable in *Settings › Notifications*.

### 2. Create the buttons in Shortcuts

Create one shortcut for each action. All of them use the same single action:

1. New shortcut → add the Scriptable action **Run Script**.
2. Script: **Worktime**.
3. **Input Type: Text**, and type the parameter from the table below.
4. Turn off **Show When Run** and **Open When Run** (also shown as *Run In App*).

| Shortcut | Parameter | What it does |
|---|---|---|
| In | `in` | Clock in. Shows your leaving time |
| Break | `break` | Start or end a break (lunch inside the lunch window) |
| Out | `out` | Clock out. Shows today's result and your balance |

Optional: `lunch` forces a lunch break at any time.

### 3. Add the widgets

- **Leaving time:** add a small Scriptable widget, then *Edit Widget* → Script: *Worktime*, When Interacting: *Run Script*. Tapping it opens the menu.
- **Buttons:** add a Shortcuts widget with *In*, *Break* and *Out*.
- **Lock Screen:** add a rectangular Scriptable widget with the same settings. It shows the leaving time, a countdown and your balance.

### 4. Optional: Focus mode

1. Create a Focus called **Work** in *Settings › Focus*. Allow the people and apps you still want to hear from, and **allow Scriptable** so the leaving-time notifications get through.
2. In the **In** shortcut, add **Set Focus** → *Work* → *On* until turned off.
3. In the **Out** shortcut, add **Set Focus** → *Work* → *Off*.
4. Optionally, link a Lock Screen with the Worktime widget and the *Break* and *Out* buttons to the Work Focus. It appears when you clock in and goes away when you clock out.

## Configuration

Your schedule lives in the `CFG` block at the very top of `Worktime.js`. To change it, open the script in Scriptable, edit these values and tap **Done**. Nothing else in the code needs to change.

```js
const CFG = {
  target: [0, 495, 495, 495, 495, 420, 0],          // work minutes per day, Sun → Sat
  lunchDays: [false, true, true, true, true, false, false],
  lunchMin: 30,                                     // default and minimum lunch
  lunchWindow: [13 * 60, 15 * 60],                  // 13:00–15:00
  locale: "en-GB",
};
```

| Setting | What it is | Example |
|---|---|---|
| `target` | Minutes of actual work for each day, **starting on Sunday**. Breaks and lunch are not included. Use `0` for days off | 8h = `480`, 8h15 = `495`, 7h30 = `450`, 7h = `420` |
| `lunchDays` | Which days have a lunch break, same order (Sun → Sat) | Lunch Mon–Fri: `[false, true, true, true, true, true, false]` |
| `lunchMin` | The lunch length assumed when you don't clock it, and the minimum counted when you do | `45` for a 45-minute lunch |
| `lunchWindow` | The time range when a break counts as lunch, in minutes from midnight | 12:30–14:30: `[12 * 60 + 30, 14 * 60 + 30]` |
| `locale` | Date format in the menus | `"en-US"`, `"es-ES"` |

Changes apply to every day, including past ones, so the balance is recalculated with the new values. If you only want to correct the balance from now on, use **Adjust balance** in the menu instead.

## Data

Punches are stored in `iCloud Drive › Scriptable › worktime.json`:

```json
{ "days": { "2026-12-15": { "p": [{ "t": "08:00", "k": "in" }, { "t": "17:00", "k": "out" }] } }, "adjust": 0 }
```

It's plain JSON, so it's easy to back up or analyse elsewhere.

## Limitations

- iOS decides when Scriptable widgets refresh, so the widget can lag a few minutes behind a tap. The notification is always immediate, and the countdown on the widget runs live.
- This is a personal tracker. It doesn't replace your company's official time-clock system.

## License

[MIT](LICENSE)
