# UI polish, round 18: screenshots

Before and after screenshots of the web app for the eighteenth UI polish
round. They are documentation only. Nothing in this folder ships with the
app.

- `before/`: the app at 6151976, the head of main after round 17.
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

The patient record overview:

- `patient-overview` (w320, mobile, w1024, desktop; full page): Jane Doe.
  After, a Latest observation card sits above the Record card: the newest
  reading's name (a link to it), its value, an Abnormal badge when flagged,
  when it was taken (how long ago, then the date and time) and its status.
  See all opens the Observations tab. It is built from the one item page
  the record already asked for to count observations, so no request was
  added.
- `patient-overview-long` (w320, desktop): a long observation name and an
  Abnormal badge wrap inside the card at 320 px.
- `patient-overview-none` (mobile, desktop): a patient with no
  observations. After, the card says "No observations recorded yet."
- `forced-patient-overview` (desktop): the card in high contrast.

Rows, cards and list items that open something:

- `patients-row-focus` (mobile, desktop), `observations-row-focus` and
  `forced-patients-row-focus` (desktop): the second row's link focused
  from the keyboard. Before, the ring went round the name only. After, it
  goes round the whole row, which is also tinted. A click anywhere in the
  row now opens the record, as its hover tint suggested; other links in
  the row, such as an observation's patient, still open their own page.
- `patients-row-hover` and `users-row-hover` (desktop): the pointer over a
  cell away from the name. The tint is the same; after, the name is
  underlined, as the whole row is now the link.
- `dashboard-quick-hover` (desktop): the pointer on a quick action. After,
  the chevron moves a little, as on the totals cards.
- `dashboard-card-focus` (desktop): a totals card focused from the
  keyboard. After, its chevron moves as it does on hover.

Not visible in a still shot: buttons now take a step darker while
pressed, icon buttons (a toast's Dismiss, Show password) share the ghost
button's hover and pressed steps, and color changes on rows, tabs and the
back link fade in. With reduced motion asked for they do not.

Empty lists:

- `empty-patients`, `empty-observations`, `empty-users`, `empty-audit` and
  `empty-dashboard` (mobile, desktop), with every list empty, and
  `empty-patient-observations` (a patient with none). After, the icon sits
  on a small drawing of a blank record, and the text says what appears
  there and, for a role that can, what to do next ("Create the first one
  to get started.", "Record the first one to get started.").
- `patients-no-match`, `observations-no-match` (desktop): a search or
  filter that matched nothing keeps the plain icon, now the search icon on
  every list, with no drawing, so it reads differently from an empty list.
- `past-end-patients` (desktop): unchanged, for the record.

Forms:

- `form-user-new`, `form-patient-new`, `form-observation-new` and
  `form-change-password` (mobile, desktop). Before, "Fields marked * are
  required." was tucked into the page description, or into the card on the
  user edit page, and its asterisk was plain text. After, it opens each form above
  the first field, with the asterisk in the same red as the one beside
  each label.
- `user-edit-saved` (mobile, desktop): the nurse role added to a user and
  Save pressed from the keyboard. Before, Save became disabled with focus
  on it, so focus fell to the page and nothing showed where it was. After,
  "Changes saved." shows where "You have unsaved changes." was and takes
  focus. Reset now puts focus on the first field for the same reason.

Times in these shots are relative to when they were taken, so they can
differ between sets.

## How they were taken

As in rounds 9 to 17, headless Microsoft Edge took the shots, driven over
the DevTools protocol by a small Node script with no extra packages. It
ran against `vite preview` of production builds of both versions. The
preview servers proxied `/api` and `/health` to a local mock API that
serves invented records only: names such as Jane Doe and Sam Sample,
`@example.com` addresses and `555-01xx` phone numbers. For this round the
mock lists a patient's observations newest first, as the API does. No real
patient data was used. The signed in user is a fake administrator, Avery
Admin. Hover used a DevTools mouse move; keyboard focus followed a real
key press, so `:focus-visible` applies as it would for a keyboard user.
