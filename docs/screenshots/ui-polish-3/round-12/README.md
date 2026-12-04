# UI polish, round 12: screenshots

Before and after screenshots of the web app for the twelfth UI polish
round. They are documentation only. Nothing in this folder ships with the
app.

- `before/`: the app at 9594533, the head of this branch after round 11.
- `after/`: the app with this round's changes.

Both folders use the same file names, so each pair can be compared
directly. File names are `<shot>--<device>-<theme>.png`:

- device `desktop` is a 1366 x 900 viewport. `mobile` is 390 x 844 at 2x
  with touch emulation. `phone360` is 360 x 780 at 2x with touch emulation.
- device `w320` is 320 CSS px wide at 2x, as a 1280px window at 400% zoom
  (WCAG 1.4.10). `zoom200` is 640 x 400 CSS px at 2x, a 1280 x 800 window
  at 200% browser zoom (WCAG 1.4.4).
- theme `light` or `dark`, set through the app's theme preference.

## Shots

Reflow and zoom (`reflow-*`, full page, `w320` and `zoom200`): dashboard,
patients, patient detail, patient edit, observations, new observation,
users, user edit, audit, profile and sign in. At 320px the dashboard
scrolled sideways by 12px before: the recent observations and quick
actions cards ran past the right edge. After, it fits. The other pages
were already clean and are unchanged.

Text spacing (`spacing-*`): the WCAG 1.4.12 override (line height 1.5,
paragraph spacing 2em, letter spacing 0.12em, word spacing 0.16em) added
to the page.

- `spacing-dashboard` (desktop, mobile, w320): before, the lower cards
  ran past the right edge on phones (7px at 390, 77px at 320), cutting off
  "Check now" and "API healthy", and quick action descriptions were cut
  off with an ellipsis. After, everything fits and the descriptions wrap.
- `spacing-observation-new` (mobile, w320): before, the Code section ran
  11px past the edge at 320. After, it fits.
- `spacing-patients`, `spacing-patient-detail`, `spacing-audit`,
  `spacing-login` and the three dialogs (`spacing-dialog-session`,
  `spacing-dialog-delete`, `spacing-dialog-unsaved`, at w320): unchanged,
  already clean.

Forced colors (`forced-*`, Windows high contrast emulated, with the light
system palette for the light theme and the dark palette for the dark):

- `forced-dashboard`, `forced-patients`, `forced-observations`: the
  current nav item now has a Highlight bar; status and health badges have
  an outline; the primary button has an edge.
- `forced-patients-search-focus`: a focused field now has a 2px system
  outline, where before only its 1px border changed colour.
- `forced-patient-detail` and `forced-patient-detail-observations`: the
  selected tab now has a thick Highlight underline, where both tabs had
  the same one; the count chip has an outline.
- `forced-observation-edit`, `forced-observation-edit-button-focus`: the
  primary button has an edge, and its focus outline still shows.
- `forced-user-edit`: checked role and account choices take a Highlight
  border.
- `forced-audit`: action badges and the Apply filters button have edges.
- `forced-patient-picker`: the option the arrow keys are on now has a
  Highlight outline; before it was not marked at all.
- `forced-drawer` (mobile): the current page in the drawer has the bar.
- `forced-dialog-delete`: the Delete patient button has an edge.
- `forced-login`, `forced-dialog-session`, `forced-dialog-unsaved`:
  filled (primary or danger) buttons have an edge.

Comparator with value and unit on phones:

- `form-observation-result` (mobile, phone360, w320): before, Comparator
  had its own full-width row above Value and Unit. After, Comparator,
  Value and Unit share one row at 390 and 360, and stack at 320, where
  the card is narrower than 16rem.
- `form-observation-result-error` (phone360): "abc" typed as the value,
  then Tab. The error wraps under Value in its column.
- `form-observation-result-desktop`: unchanged.

Times in these shots are relative to when they were taken, so they can
differ between sets.

## How they were taken

As in rounds 9 to 11, headless Microsoft Edge took the shots, driven over
the DevTools protocol by a small Node script with no extra packages. It
ran against `vite preview` of production builds of both versions. The
preview servers proxied `/api` and `/health` to a local mock API that
serves invented records only: names such as Jane Doe and Sam Sample,
`@example.com` addresses and `555-01xx` phone numbers. No real patient
data was used. The signed in user is a fake administrator, Avery Admin.

Forced colors and reduced motion were set with the DevTools media
emulation. Text spacing was added as a style sheet after the page loaded.

The same script also probed every page (21 page states) at w320 and
zoom200, and with text spacing at desktop, mobile and w320, for page
level sideways scrolling, elements past the viewport edge outside a
scroll box, and text clipped by overflow. Before, the dashboard and the
observation form failed as described above. After, the only flag left
is an email address wider than its Value field in the patient form's
contact row at zoom200; the field scrolls, so nothing is lost. With
reduced motion emulated, no element had a running animation or a
transition of 0.01s or more; without it, 19 to 27 did.
