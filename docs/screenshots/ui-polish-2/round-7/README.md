# UI polish, round 7: screenshots

Before and after screenshots of the web app for the seventh UI polish round.
They are documentation only. Nothing in this folder ships with the app.

- `before/`: the app at 882c447, the end of round 6.
- `after/`: the app with this round's changes.

Both folders use the same file names, so each pair can be compared
directly. File names are `<shot>--<device>-<theme>.png`:

- device `desktop` is a 1366 x 900 viewport. `w1024`, `w1280` and `w1440`
  are 1024 x 800, 1280 x 800 and 1440 x 900. `mobile` is 390 x 844 and
  `phone360` is 360 x 780, both at 2x with touch emulation.
- theme `light` or `dark`, set through the app's theme preference.

## Shots

Observations table at laptop widths:

- `observations-table` at `w1024`, `w1280` and `w1440`, scrolled to the
  table: before, the Status column sat past the right edge of the card at
  1024. After, every column fits: below 1280 the category folds under the
  observation name beside its code, and the Abnormal badge and the time
  wrap onto a second line.
- `observations-table` on `desktop`, `mobile` and `phone360`: the stacked
  phone layout is unchanged apart from the category under the name.
- `patient-observations` at `w1024`, `w1280`, `desktop` and `mobile`: the
  same table on a patient record's Observations tab.

Patient record tabs:

- `patient-detail`: before, the Observations tab had no count until it
  was opened. After, it shows the count on arrival.

Audit log:

- `audit` at `w1024`, `w1280`, `w1440`, `desktop` and `mobile`: before,
  five filters in one row clipped the dates at 1024. After, they use the
  observation filter grid, with the actions closing the last row.
- `audit-filters` on `mobile` and `phone360`, with the filters opened.
- `audit-table` at `w1024`, `w1280` and `w1440`, scrolled to the table,
  which already fit and is unchanged.

Loading states, taken while the mock API held every records request:

- `loading-patient`, `loading-observation`, `loading-user-edit`: before,
  the placeholders were shorter than the header they stood in for, so the
  page moved down when the record arrived. After, the header placeholders
  match the real header line for line, including one per header button.
  Compare each with `patient-detail`, `header-observation-edit` and
  `header-user-edit` in `after/`: the cards and forms start at the same
  height.
- `loading-dashboard`, `loading-patients`, `loading-observations`,
  `loading-users`, `loading-audit`: already steady, unchanged, kept for
  reference.

Page headers, every page:

- `header-*`: dashboard, patients, new and edit patient, observations, new,
  edit and read only observation, users, new and edit user, profile,
  change password and change email. The shared header was already
  consistent. The one change visible here is the edit patient back link,
  which now names the patient ("Jane Doe") instead of "Back to patient".
  The observation record's heading also now sits at the same height as the
  patient and user records.

## How they were taken

As in earlier rounds, headless Microsoft Edge took the shots, driven over
the DevTools protocol by a small Node script with no extra packages. It ran
against `vite preview` of production builds of both versions. The preview
servers proxied `/api` and `/health` to a local mock API that serves
invented records only: names such as Jane Doe and Parker Practitioner,
`@example.com` addresses and `555-01xx` phone numbers. No real patient data
was used. The signed in user is a fake administrator, Avery Admin, or a
fake nurse, Nico Nurse, for the read only observation.

For the loading shots the mock delayed every records request by six
seconds. Both builds ran against the same mock. Times and dates in the
shots are relative to when they were taken.
