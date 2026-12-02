# UI polish, round 8: screenshots

Before and after screenshots of the web app for the eighth UI polish round.
They are documentation only. Nothing in this folder ships with the app.

- `before/`: the app at a5c3063, the end of round 7.
- `after/`: the app with this round's changes.

Both folders use the same file names, so each pair can be compared
directly. File names are `<shot>--<device>-<theme>.png`:

- device `desktop` is a 1366 x 900 viewport and `w640` is 640 x 900.
  `mobile` is 390 x 844 and `phone360` is 360 x 780, both at 2x with touch
  emulation.
- theme `light` or `dark`, set through the app's theme preference.

## Shots

Dashboard totals:

- `dashboard` and `loading-dashboard`: unchanged on screen. The change is
  for screen readers: the placeholders no longer each say "Loading"; one
  status message covers the row, and each card is named with its figure.

Patient record header:

- `patient-detail` at `desktop`, `w640`, `mobile` and `phone360`: the
  primary button read "Observation". It now reads "New observation", as on
  the dashboard and the Observations page. On phones it shows "New" so
  New, Edit and Delete stay on one row at 360 pixels; screen readers and
  voice control still get "New observation".
- `loading-patient` at `desktop` and `phone360`: the header placeholder is
  resized to the new button, so the page does not move when the record
  arrives.

Filters applied from the keyboard:

- `patients-search-keyboard`, `observations-filter-keyboard` and
  `audit-filter-keyboard`: a filter was set, the Search or Apply filters
  button was focused, and Enter was pressed. Before, focus jumped to the
  page heading, which has no visible ring. After, focus stays on the
  button, with its focus ring, and the result count is announced.

Empty states:

- `empty-patients`, `empty-observations`, `empty-users`, `empty-audit`
  and `empty-dashboard-recent`: lists with no records at all.
- `empty-patients-search`, `empty-patients-given`,
  `empty-observations-filter` and `empty-audit-filter`: searches and
  filters that match nothing. The patient search now names what it looked
  for and offers New patient beside Clear search.
- `empty-patient-observations`: a patient with no observations. The title
  matches the other lists, the text names the patient, and the button reads
  New observation.
- Before, the column headings of an empty table sat above each of these.
  After, the empty state stands alone in the card. The space around it is
  a little tighter on phones.

Forms:

- `form-*` for the patient, observation, user, user edit, change email,
  change password and sign in forms, as they open.
- `form-*-errors`: after Save with nothing filled in (for user edit, with
  an incomplete address). Unchanged apart from the required fields note.
- `form-user-blur`: an incomplete email address typed, then Tab. Before,
  nothing happened until Create user. After, the field is checked on
  leaving it.
- `form-*-saving`: while the save request is held by the mock API. The
  save button shows a spinner and is disabled, as before; after, Cancel is
  also held so it cannot be used mid save.
- New user, change email, change password and user edit now explain the
  required marker ("Fields marked * are required."), like the patient and
  observation forms already did.

Dialogs and other pages:

- `dialog-delete-patient`: the delete confirmation, unchanged on screen.
  While deleting, its button now reads "Deleting..." instead of
  "Working...".
- `profile`: unchanged, kept for reference.

## How they were taken

As in earlier rounds, headless Microsoft Edge took the shots, driven over
the DevTools protocol by a small Node script with no extra packages. It ran
against `vite preview` of production builds of both versions. The preview
servers proxied `/api` and `/health` to a local mock API that serves
invented records only: names such as Jane Doe and Parker Practitioner,
`@example.com` addresses and `555-01xx` phone numbers. No real patient data
was used. The signed in user is a fake administrator, Avery Admin.

The empty list shots used a switch in the mock that returns no records. The
loading shots held every records request for eight seconds, and the saving
shots held every save for ten. Both builds ran against the same mock.
Times and dates in the shots are relative to when they were taken.
