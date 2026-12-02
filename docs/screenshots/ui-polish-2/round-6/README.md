# UI polish, round 6: screenshots

Before and after screenshots of the web app for the sixth UI polish round.
They are documentation only. Nothing in this folder ships with the app.

- `before/`: the app at 1373d5d, the end of round 5.
- `after/`: the app with this round's changes.

Both folders use the same file names, so each pair can be compared
directly. File names are `<shot>--<device>-<theme>.png`:

- device `desktop` is a 1366 x 900 viewport. `w1024`, `w1280` and `w1440`
  are 1024 x 800, 1280 x 800 and 1440 x 900. `mobile` is 390 x 844 and
  `phone360` is 360 x 780, both at 2x with touch emulation. `user-new`
  captures the whole page.
- theme `light` or `dark`, set through the app's theme preference.

## Shots

Error states (the mock API answered 503 Service Unavailable):

- `patients-error`, `observations-error`, `users-error`, `audit-error`:
  before, a red bordered alert sat inside the empty table card, with the
  card's padding around the alert's own. After, the error fills the card
  like an empty state: an icon, the problem, the request ID and Try again.
- `dashboard-error`: the Recent observations card uses the same panel, so
  the dashboard and the lists match.
- `user-edit-error`, `patient-edit-error`: these record pages now offer
  Try again, and the patient edit page no longer says "Fields marked * are
  required" above a form that did not load.
- `patient-missing`, `observation-missing`: a record that does not exist
  is named ("Patient not found") and no longer offers Try again, which
  could only fail the same way.

Observation filters:

- `observations-filters` at `w1024`, `w1280` and `w1440`: before, six
  filters in one row clipped the Code placeholder at 1280 and both the
  placeholder and the dates at 1024. After, wide screens show two rows of
  four with the actions closing the second row, and narrower ones two
  columns.
- `observations-filters` on `mobile` and `phone360`, with the filters
  opened: one column, nothing clipped.

Checkboxes and radio buttons:

- `patients-choice`, `user-edit`, `user-new`: before, dark mode drew
  unchecked controls as flat grey boxes. After, both themes draw them with
  a slate border and fill checked ones with the brand colour.

Audit fixes:

- `patient-detail-observations` (phones): before, the pagination bar was
  wider than the card and cut off the Next page button. It now wraps.
- `observation-readonly`: the patient and observation IDs wrap at a
  hyphen instead of leaving a few digits on a line.

## How they were taken

As in earlier rounds, headless Microsoft Edge took the shots, driven over
the DevTools protocol by a small Node script with no extra packages. It ran
against `vite preview` of production builds of both versions. The preview
servers proxied `/api` and `/health` to a local mock API that serves
invented records only: names such as Jane Doe and Parker Practitioner,
`@example.com` addresses and `555-01xx` phone numbers. No real patient data
was used. The signed-in user is a fake administrator, Avery Admin, or a
fake nurse, Nico Nurse, for the read only observation.

For the error shots the mock answered every records request with a 503
problem. Both builds ran against the same mock. Times and dates in the
shots are relative to when they were taken.
