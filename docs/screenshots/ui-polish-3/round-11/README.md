# UI polish, round 11: screenshots

Before and after screenshots of the web app for the eleventh UI polish
round. They are documentation only. Nothing in this folder ships with the
app.

- `before/`: the app at bb2e99a, the head of this branch after round 10.
- `after/`: the app with this round's changes.

Both folders use the same file names, so each pair can be compared
directly. File names are `<shot>--<device>-<theme>.png`:

- device `desktop` is a 1366 x 900 viewport. `mobile` is 390 x 844 at 2x
  with touch emulation. `phone360` is 360 x 780 at 2x with touch emulation.
- theme `light` or `dark`, set through the app's theme preference.

## Shots

Form field edges in the light theme:

- `patient-edit`, `patient-new`, `observation-edit` (full page),
  `observation-new`, `observations`, `patients`, `users`, `user-new`,
  `user-edit`, `audit`, `change-email`, `change-password` and `login`, in
  both themes. In the light shots, text fields, selects and text areas now
  have a field-edge border, 3.6:1 against the white card and 3.5:1 against
  the page, where the slate-300 border was 1.5:1. Dark shots are
  unchanged.
- `patients-search-focus` (desktop): the patient search field focused, so
  the brand focus border shows beside the resting edges of the other
  fields.

The sign in page's brand panel (`login--desktop-*`): "Clinical records"
and the feature descriptions are now brand-100 without 80% opacity, 5.7:1
where the gradient is lightest, where they were 4.3:1.

Value and unit on phones:

- `form-observation-result` (mobile and phone360): the Result section of
  a hemoglobin reading. Before, Value and Unit were two full-width rows.
  After, they share one row, each with its own label, and the unit hint
  runs under the row.
- `form-observation-result-error` (mobile and phone360): "abc" typed as the
  value, then Tab. The error wraps under Value in its column; the hint
  stays under the row.
- `form-observation-result-desktop`: unchanged; the wider layout keeps its
  six columns, with the hint under Unit.

The rest of the light theme audit:

- `dashboard`, `patient-detail`, `profile` and `observation-readonly` (as a
  nurse, who can read but not edit), in both themes. These are unchanged
  apart from the field edges where a page has fields. Times in these shots
  are relative to when they were taken, so they can differ between sets.

## How they were taken

As in rounds 9 and 10, headless Microsoft Edge took the shots, driven over
the DevTools protocol by a small Node script with no extra packages. It ran
against `vite preview` of production builds of both versions. The preview
servers proxied `/api` and `/health` to a local mock API that serves
invented records only: names such as Jane Doe and Sam Sample, `@example.com`
addresses and `555-01xx` phone numbers. No real patient data was used. The
signed in user is a fake administrator, Avery Admin, or a fake nurse, Nico
Nurse, for the read only shots.

The theme audit ran a script in the same browser over 26 page states at
desktop and mobile sizes, in each theme. It measured the contrast of every
visible piece of text against the background it sits on, the edges of form
fields and checkboxes, coloured graphics, the focus ring, and the border or
fill that marks a selected tab, the current page and a checked choice. In
the light theme before, form field edges failed on every page with fields;
after, nothing failed. The dark theme had no failures before or after. The
only other flags were on the sign in panel's gradient, which the script
cannot measure; that panel was checked by hand.
