# UI polish, round 13: screenshots

Before and after screenshots of the web app for the thirteenth UI polish
round. They are documentation only. Nothing in this folder ships with the
app.

- `before/`: the app at 35f72d1, the head of this branch after round 12.
- `after/`: the app with this round's changes.

Both folders use the same file names, so each pair can be compared
directly. File names are `<shot>--<device>-<theme>.png`:

- device `desktop` is a 1366 x 900 viewport. `mobile` is 390 x 844 at 2x
  with touch emulation. `w320` is 320 CSS px wide at 2x. `w640`, `w700`
  and `w768` are 640, 700 and 768 px wide, 900 high.
- theme `light` or `dark`, set through the app's theme preference.

## Shots

- `dashboard` (w320, mobile, w640, desktop; full page): the recent
  observations card. Before, a long observation title and a long patient
  name were cut off with an ellipsis, and at 320 and 390 the page also
  scrolled sideways (to 412px). After, both lines wrap, the value and
  badges stay below them, and the page fits. Desktop is unchanged.
- `patient-form-contacts` (w640, w700, w768, desktop): the patient form's
  Contact details. Before, from 640 to 767 px the Value field was 126 to
  186 px wide, too narrow for jane.doe@example.com at 640. After, in that
  range Type and Value share the first line and Use, Rank and Remove
  move to a second, so Value is 410 to 470 px wide. At 768 and up the
  single line layout is unchanged.

Times in these shots are relative to when they were taken, so they can
differ between sets.

## How they were taken

As in rounds 9 to 12, headless Microsoft Edge took the shots, driven over
the DevTools protocol by a small Node script with no extra packages. It
ran against `vite preview` of production builds of both versions. The
preview servers proxied `/api` and `/health` to a local mock API that
serves invented records only: names such as Jane Doe and Sam Sample,
`@example.com` addresses and `555-01xx` phone numbers. For this round the
mock also had an invented patient with a long name (Maximiliana Alexandra
Featherstonehaugh-Placeholder) and a recent reading with a long title. No
real patient data was used. The signed in user is a fake administrator,
Avery Admin.
