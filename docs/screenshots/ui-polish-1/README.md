# UI polish, round 1: screenshots

Before and after screenshots of the web app for the first UI polish round.
These are documentation only. Nothing in this folder ships with the app.

- `before/`: the app at `main` (e7152de), before this round.
- `after/`: the app with this round's changes.

File names are `<page>--<device>-<theme>.png`:

- device `desktop` is a 1366 x 900 viewport, `mobile` is 390 x 844 at 2x
  with touch emulation.
- theme `light` or `dark`, set through the app's theme preference.

Pages: login, dashboard, patients, patients-empty (a search with no
matches), patients-error (after only: the API answering 503),
patient-detail, patient-new, observations, observation-edit, users,
user-edit, audit, profile, change-password, change-email, not-found, and
mobile-nav (the menu drawer open on a phone).

## How they were taken

Headless Microsoft Edge, driven over the DevTools protocol by a small Node
script with no extra packages, against `vite preview` of a production
build. The preview server proxied `/api` and `/health` to a local mock API
that serves invented records only: names such as Jane Doe and John Smith,
`@example.com` addresses and `555-01xx` phone numbers. No real patient
data was used. The signed-in user is a fake administrator, Avery Admin.

Times and dates in the shots are relative to when they were taken.

## Round 2

`round-2/` holds after shots for the pages the second round changed, taken
the same way against the same kind of mock API (invented records only).
The extra device `a4` is a 794 x 1123 viewport with print media emulated,
showing the patient record as it prints.

- `dashboard`, `audit`, `users`: relative times such as "2 hours ago",
  with the exact time on hover (and shown beneath it in the audit list).
- `patients`: the shorter "Any status" filter label on phones.
- `patient-detail`: the Print action (hidden on phones).
- `patient-print`: the print stylesheet.
- `observation-view-readonly`: the read-only observation view, signed in
  as a nurse, who may read observations but not change them.
- `observation-patient-picker`: the searchable patient picker, filtering
  as you type.
- `leave-confirm`: the prompt shown when leaving a patient form with
  unsaved changes.

## Round 3

`round-3/` holds after shots for the pages the third round changed, taken
the same way against the same kind of mock API (invented records only). The
mock added a blood pressure panel with components, reference ranges on a
few results, and exact phone and birth date filtering.

- `picker-phone-offer`: the patient picker offering an exact search of
  every patient by phone number, with formatting ignored.
- `picker-phone-result`: the result of that search, an inactive patient
  not in the preloaded list, with the matching number shown.
- `picker-birthdate-offer`: the same offer for a birth date.
- `observation-view-components` (and `-full`, the whole page on a phone):
  the read-only view of a blood pressure panel, its components with their
  own reference ranges, body site and method. Signed in as a nurse.
- `observation-view-ranges`: a result with two reference ranges, each with
  who it applies to.
- `observation-edit-kept`: the edit form showing components, read only,
  that it keeps unchanged on save.
- `observation-print`: an observation as it prints, from the edit page.
- `patient-print`: the patient record as it prints, now with exact times.
- `session-warning`: the warning two minutes before the session ends, on a
  form with unsaved changes.

## Round 4

`round-4/` holds after shots for the pages the fourth round changed, taken
the same way against the same kind of mock API (invented records only). The
mock added an inactive patient, Anna van der Berg, and matches family names
the way the API does: not case sensitive, with runs of spaces collapsed.

- `picker-family-offer`: the patient picker offering two searches of every
  patient for "van der Berg": the whole text as one family name, and the
  last word alone for a given name followed by a family name.
- `picker-family-result`: the result of the first search, a patient not in
  the preloaded list, with the other search still on offer.
- `observation-edit-ranges`: the edit form's reference range editor, two
  ranges with who each applies to kept as recorded.
- `observation-edit-range-added`: a second range added, starting in the
  result's unit.
- `observation-edit-range-error`: a low limit of 0 refused before saving,
  because the API drops a zero value.
- `observation-edit-components`: the component editor for a blood pressure
  panel, with each component's own reference range kept.
- `patient-edit-contacts`: contact rows on the patient form, with the
  remove button labelled on phones.
