# UI polish, round 20: screenshots

Before and after screenshots of the web app for the twentieth UI polish
round. They are documentation only. Nothing in this folder ships with the
app.

- `before/`: the app at 5185ada, the head of main after round 19.
- `after/`: the app with this round's changes.

Both folders use the same file names, so each pair can be compared
directly. File names are `<shot>--<device>-<theme>.png`:

- device `desktop` is a 1366 x 900 viewport and `w1024` is 1024 x 800.
  `mobile` is 390 x 844 at 2x with touch emulation. `w320` is 320 CSS px
  wide at 2x, as a 1280 px window at 400% zoom.
- theme `light` or `dark`, set through the app's theme preference. Shots
  starting `forced-` emulate Windows high contrast, with the light or dark
  system palette.

## Shots

The Vital signs card on the patient overview:

- `patient-overview` (w320, mobile, w1024, desktop; full page): Jane Doe.
  After, her heart rate readings record a normal range of 60 to 100 and
  her blood pressure panel records systolic up to 130 and diastolic up
  to 85, so those trend lines shade the range behind the line. Readings
  outside it are triangles, up for above and down for below. Under each
  line a short legend says the range and how many readings are above or
  below it. Body temperature and weight record no range, so nothing is
  shaded there. Every coded sign has a History link.
- `patient-overview-history-focus` (desktop): the heart rate History link
  reached with Tab. Before, Tab from the heart rate name went on to the
  next sign.
- `forced-patient-overview` (desktop; full page): the card in high
  contrast. The band and triangles take system colors.

The history of one vital sign, a new page:

- `vital-history-heart-rate` (w320, mobile, w1024, desktop; full page):
  the back link names the patient, then a Trend card (the chart, a
  caption that says it in words, and a legend) and a Readings table with
  when each was taken (a link to that observation), value, unit and where
  it sits against the range. One reading entered in error is left out,
  and the footer says so. The table stacks into cards on phones.
- `vital-history-blood-pressure` (mobile, desktop; full page): systolic
  solid and diastolic dashed, with both range edges labeled, and the
  table naming which part of each reading is out.
- `vital-history-no-range` (desktop; full page): body weight, with no
  recorded range: no band, and the legend says so.
- `vital-history-one-reading` (mobile, desktop; full page): one reading
  is listed, with a note that a chart needs two.
- `vital-history-empty` (mobile, desktop): a sign with no readings, with
  a way back to the record.
- `vital-history-many` (desktop): Casey Demo has 130 daily temperatures.
  The page shows the newest 100 and offers Show older readings at the
  foot of the table.
- `vital-history-hover` (desktop): the pointer on the reading above the
  range: a guide line and the reading's date, value and side.
- `vital-history-error` (mobile, desktop): the readings request fails.
  The page says so, with Try again.
- `vital-history-loading` (desktop): the readings request is slow.
  Placeholders keep the page's shape; the back link already names the
  patient.
- `forced-vital-history` (desktop; full page): blood pressure history in
  high contrast.

Before this round none of these pages existed, so every `vital-history`
before shot is the app's Page not found.

Other changes:

- `observation-vital` (mobile, desktop) and `observation-vital-readonly`
  (desktop, signed in as a nurse): a heart rate observation. After, a
  History button sits beside Patient in the header.
- `dashboard` (mobile, desktop), scrolled to Recent observations. Before,
  on phones View all wrapped under the description, indented from the
  title by its padding. After, it stays in the top right at every width.

Times in these shots are relative to when they were taken, so they can
differ between sets.

## How they were taken

As in rounds 9 to 19, headless Microsoft Edge took the shots, driven over
the DevTools protocol by a small Node script with no extra packages. It
ran against `vite preview` of production builds of both versions, bound
to 127.0.0.1. The preview servers proxied `/api` and `/health` to a local
mock API that serves invented records only: names such as Jane Doe and
Casey Demo, `@example.com` addresses and `555-01xx` phone numbers. For
this round the mock also filters a patient's observations by code, as the
API does, gives Jane Doe four older heart rates (two outside the range)
and an invented normal range on her heart rate readings, and gives Casey
Demo 130 daily temperatures. Both sets use the same mock. No real patient
data was used. The signed in user is a fake administrator, Avery Admin,
or a fake nurse, Nico Nurse. Keyboard focus followed a real key press, so
`:focus-visible` applies as it would for a keyboard user.
