# UI polish, round 15: screenshots

Before and after screenshots of the web app for the fifteenth UI polish
round. They are documentation only. Nothing in this folder ships with the
app.

- `before/`: the app at 6ef51d8, the head of this branch after round 14.
- `after/`: the app with this round's changes.

Both folders use the same file names, so each pair can be compared
directly. File names are `<shot>--<device>-<theme>.png`:

- device `desktop` is a 1366 x 900 viewport. `w1024` and `w1280` are 1024
  x 800 and 1280 x 800. `mobile` is 390 x 844 at 2x with touch emulation
  and `phone360` is 360 x 780 at 2x with touch emulation. `w640`, `w700`,
  `w767`, `w768` and `w900` are that many px wide and 900 high.
- theme `light` or `dark`, set through the app's theme preference.

## Shots

- `observations-list` (w1024, w1280, desktop, mobile) and
  `patient-observations` (w1280): the Effective column. Before, it wrapped
  after the comma, leaving "Dec 5, 2026," on one line and the time on the
  next. After, the date is on one line and the time is a smaller, muted
  line under it, as in the audit log's When column. On phones the card
  still shows both on one line.
- `patient-record` (w1024, w1280, desktop, mobile): the Record card.
  Before, the patient ID broke across two lines from 1024 to 1366 px.
  After, it is a monospace chip on one line that ends in an ellipsis where
  the card is too narrow. The full ID shows on hover, stays in the text
  for screen readers and selection, and the copy button copies it.
- `observation-summary` (w1280, desktop, full page, signed in as a nurse,
  who can only view observations): the same chip for the patient and
  observation IDs. Recorded now reads like Last updated: how long ago,
  then the date and time.
- `user-edit` and `profile` (w1280, full page): the same chip for the
  user ID.
- `observation-components` (phone360, w640, w700, w767, w768, desktop):
  the component rows of a blood pressure panel. Before, from 640 to 767
  px Code was a sixth of the row, 82 to 103 px wide. After, in that range
  Name, Code and Code system take a third each, 175 to 218 px. Phones and
  768 px and up are unchanged.
- `users` (w768, w900, w1024) and `audit` (w768, w900, w1024, w1280): the
  tablet review. Before, at 1024 px the audit table showed the Client
  column, which squeezed Records so a list event's three ID chips stacked
  and the row grew to 105 px. After, Client shows from 1280 px with
  Request, and Records keeps the chips on one line. The users page and the
  audit filters, which wrap to two columns from 640 px, fit without
  sideways scrolling at every width checked and are unchanged.

Times in these shots are relative to when they were taken, so they can
differ between sets.

## How they were taken

As in rounds 9 to 14, headless Microsoft Edge took the shots, driven over
the DevTools protocol by a small Node script with no extra packages. It
ran against `vite preview` of production builds of both versions. The
preview servers proxied `/api` and `/health` to a local mock API that
serves invented records only: names such as Jane Doe and Sam Sample, a
long invented name (Maximiliana Alexandra Featherstonehaugh-Placeholder),
`@example.com` addresses, `555-01xx` phone numbers and `192.0.2.x`
documentation addresses. No real patient data was used. The signed in
user is a fake administrator, Avery Admin, or a fake nurse, Nico Nurse,
for the read only observation page.
