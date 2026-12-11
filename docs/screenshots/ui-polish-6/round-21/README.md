# UI polish, round 21: screenshots

Before and after screenshots of the web app for the twenty-first UI polish
round, which builds on the round 20 vital sign history page. They are
documentation only. Nothing in this folder ships with the app.

- `before/`: the app at 1f0cde2, the head of this branch after round 20.
- `after/`: the app with this round's changes.

Both folders use the same file names, so each pair can be compared
directly. File names are `<shot>--<device>-<theme>.png`:

- device `desktop` is a 1366 x 900 viewport and `w1024` is 1024 x 800.
  `mobile` is 390 x 844 at 2x with touch emulation. `w320` is 320 CSS px
  wide at 2x, as a 1280 px window at 400% zoom. `a4` is 794 x 1123 with
  print media emulated.
- theme `light` or `dark`, set through the app's theme preference. Shots
  starting `forced-` emulate Windows high contrast, with the light or dark
  system palette.

## Shots

A time range on the history page:

- `vital-history-range-30d` (w320, mobile, w1024, desktop; full page):
  Jane Doe's heart rate opened with `?range=30d`. After, a Time range
  control in the header (7 days, 30 days, 90 days, 1 year, All) has
  30 days on, and the chart and table show only the five readings from
  the last 30 days. The readings count says "5 readings in the last 30
  days". On phones the control fills the width; at 320 px it still fits
  on one line. Before, there is no control and the query is ignored, so
  every reading shows.
- `vital-history-range-keyboard` (mobile, desktop): from the back link,
  Tab reaches the control once, on the choice that is on (All), and the
  Left arrow chooses 1 year. Focus rings the choice. Before, Tab goes on
  into the page.
- `vital-history-range-year` (mobile, desktop; full page): Casey Demo's
  130 daily temperatures with `?range=1y`. The first page holds the
  newest 100, so the page loads the next one on its own and lists all
  130, with no Show older readings button. Before, the newest 100 show
  with Show older readings.
- `vital-history-range-empty` (mobile, desktop): Sam Sample's heart rate
  with `?range=30d`. None was taken in the last 30 days, so the page
  says so, gives the date of the latest reading, and offers Show all
  readings. The control stays, to pick another range.
- `forced-vital-history-range` (desktop): the control in high contrast,
  with 90 days on. The choice that is on takes the system's selection
  colors.

Blood pressure:

- `vital-history-blood-pressure` (mobile, desktop; full page): round 20
  already draws systolic solid and diastolic dashed and lists each
  reading as "142/84". After, the "Systolic 130" and "Diastolic 85"
  labels on the range edges move to where no line or reading runs under
  them (before, they sat on the lines and the triangles), and the range
  column reads "Systolic above, diastolic above" in sentence case. Screen
  readers hear the value as "142 over 84".

Print:

- `vital-history-print` (a4, light; full page): heart rate with
  `?range=90d`, laid out for paper. After, a line at the top names the
  patient and when it was printed, the time range control and buttons
  are left out, the readings count says the range, the chart is drawn at
  the printable width of the page, and the table prints as a table.
  Before, nothing on paper named the patient and the chart was drawn at
  the window's width.
- `vital-history-print-blood-pressure` (a4, light; full page): the same
  for the blood pressure panel.

The `a4` shots emulate print media and send the `beforeprint` event, as
the browser does before printing, so the page's print listeners run. They
show the page width only, without the paper margins.

Times in these shots are relative to when they were taken, so they can
differ between sets.

## How they were taken

As in rounds 9 to 20, headless Microsoft Edge took the shots, driven over
the DevTools protocol by a small Node script with no extra packages. It
ran against `vite preview` of production builds of both versions, bound
to 127.0.0.1. The preview servers proxied `/api` and `/health` to a local
mock API that serves invented records only: names such as Jane Doe, Sam
Sample and Casey Demo, `@example.com` addresses and `555-01xx` phone
numbers. The mock is the one from round 20, unchanged: Sam Sample's heart
rates are all from 50 or more days ago, which gives the empty range. No
real patient data was used. The signed in user is a fake administrator,
Avery Admin. Keyboard focus followed a real key press, so
`:focus-visible` applies as it would for a keyboard user.
