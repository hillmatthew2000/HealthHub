# UI polish, round 10: screenshots

Before and after screenshots of the web app for the tenth UI polish round.
They are documentation only. Nothing in this folder ships with the app.

- `before/`: the app at 8f4207f, the head of this branch after round 9.
- `after/`: the app with this round's changes.

Both folders use the same file names, so each pair can be compared
directly. File names are `<shot>--<device>-<theme>.png`:

- device `desktop` is a 1366 x 900 viewport. `mobile` is 390 x 844 at 2x
  with touch emulation. `phone360` is 360 x 780 at 2x with touch emulation.
- theme `light` or `dark`, set through the app's theme preference.

## Shots

The patient record's Observations page in the address:

- `patient-observations-page2-link`: Sam Sample's record opened at
  `/patients/<id>?tab=observations&page=2`, as after a reload or from a
  bookmark. Before, the record opened on Overview. After, the Observations
  tab shows page 2 of 2 ("Showing 21 to 26 of 26").
- `patient-observations-back`: the Observations tab opened, Next page
  pressed, the first reading opened, then Back. Before, Back returned to
  Overview and the page was lost. After, it returns to page 2 of the
  Observations tab, and the address reads `?tab=observations&page=2`.

Given and family name search past the end:

- `past-end-patients-given` (`/patients?q=Anna%20Berg&match=given&page=3`).
  Before, it quietly showed page 1 under an address naming page 3. After,
  it says "There is no page 3", that the only matching patient is on page
  1, and offers Go to page 1, as every other list does since round 9.
- `patients-given`: the same search on page 1, unchanged.

Component rows on phones:

- `form-observation-components` (mobile and phone360): the components of
  a blood pressure panel. Before, Comparator, Value and Unit were three
  full-width rows. After, they share one row, each with its own label.
- `form-observation-component-error` (mobile and phone360): "abc" typed as
  a component's value, then Tab. The error wraps under Value in its column.
- `form-observation-components-desktop`: unchanged; the wider layout keeps
  its six columns.

The pages, for the dark theme audit:

- `dashboard`, `patients`, `patient-detail`, `patient-observations`,
  `patient-edit`, `observations`, `observation-edit` (full page),
  `observation-new`, `users`, `user-edit`, `audit`, `profile`, `login`,
  `mobile-nav` and `session-warning`, in both themes. In the dark shots,
  form fields now have a slate-500 edge, 3.7:1 against the card, where the
  slate-700 edge was 1.7:1. Light shots are unchanged. Times in these shots
  are relative to when they were taken, so they can differ between sets.

## How they were taken

As in earlier rounds, headless Microsoft Edge took the shots, driven over
the DevTools protocol by a small Node script with no extra packages. It ran
against `vite preview` of production builds of both versions. The preview
servers proxied `/api` and `/health` to a local mock API that serves
invented records only: names such as Jane Doe and Sam Sample, `@example.com`
addresses and `555-01xx` phone numbers. No real patient data was used. For
this round Sam Sample has 25 extra invented heart rate readings, so their
Observations tab has two pages. The signed in user is a fake administrator,
Avery Admin.

The dark theme audit ran a script in the same browser over 26 page states
at desktop and mobile sizes. It measured the contrast of every visible
piece of text against the background it sits on, the edges of form fields,
coloured graphics and the focus ring. Before, the only failures were the
form field edges; after, there were none.
