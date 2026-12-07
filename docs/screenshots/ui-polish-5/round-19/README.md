# UI polish, round 19: screenshots

Before and after screenshots of the web app for the nineteenth UI polish
round. They are documentation only. Nothing in this folder ships with the
app.

- `before/`: the app at c7f7d58, the head of this branch after round 18.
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

Vital signs on the patient record overview:

- `patient-overview` (w320, mobile, w1024, desktop; full page): Jane Doe,
  who has several invented vital sign readings over the last three
  months. After, a Vital signs card opens the overview with the latest
  reading of each sign: its name (a link to that reading), value, unit,
  how long ago, and an Abnormal badge when flagged. Blood pressure shows
  systolic/diastolic. Signs with three or more numeric readings have a
  small trend line, systolic solid and diastolic dashed for blood
  pressure, with the trend in words under it. A heart rate entered in
  error is left out. The Latest observation card from round 18 is
  unchanged.
- `patient-overview-no-vitals` (mobile, desktop): a patient with only a
  laboratory result. After, the card says "No vital signs recorded yet."
- `patient-overview-none` (mobile, desktop): a patient with no
  observations at all.
- `patient-overview-vitals-error` (mobile, desktop): the vital signs
  request fails while everything else loads. After, only the card says
  so, with Try again.
- `patient-overview-vitals-loading` (desktop): the vital signs request is
  slow. After, the card shows placeholders while the rest of the record
  is already there.
- `forced-patient-overview` (desktop; full page): the card in high
  contrast.

Toasts and form buttons:

- `user-edit-saved` (mobile, w1024, desktop): the nurse role added and
  Save pressed from the keyboard. Before, at 1366 px the toast covered
  Save changes. After, it sits just above the buttons.
- `observation-edit-saved` (mobile, w1024, desktop): a reading changed
  and saved. Before, the toast covered the sticky bar with Save at every
  width. After, it sits above the bar.

The required field legend:

- `form-patient-new` and `form-observation-new` (mobile, desktop).
  Before, the first card overlapped the last line of "Fields marked * are
  required." by 8 px. After, a 16 px gap separates them.

Not visible in a still shot: a form field with an error is now described
only by that error (its hint is not shown then), and opening a record on
the Observations tab asks for no vital signs until the overview opens.

Times in these shots are relative to when they were taken, so they can
differ between sets.

## How they were taken

As in rounds 9 to 18, headless Microsoft Edge took the shots, driven over
the DevTools protocol by a small Node script with no extra packages. It
ran against `vite preview` of production builds of both versions. The
preview servers proxied `/api` and `/health` to a local mock API that
serves invented records only: names such as Jane Doe and Pat Placeholder,
`@example.com` addresses and `555-01xx` phone numbers. For this round the
mock gives Jane Doe a history of invented vital signs (heart rate, blood
pressure panels, temperature, respiratory rate, oxygen saturation and
weight), filters a patient's observations by category, and can fail or
slow only the vital signs request. No real patient data was used. The
signed in user is a fake administrator, Avery Admin. Keyboard focus
followed a real key press, so `:focus-visible` applies as it would for a
keyboard user.
