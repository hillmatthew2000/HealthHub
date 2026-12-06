# UI polish, round 14: screenshots

Before and after screenshots of the web app for the fourteenth UI polish
round. They are documentation only. Nothing in this folder ships with the
app.

- `before/`: the app at 4ab71fa, the head of main after round 13.
- `after/`: the app with this round's changes.

Both folders use the same file names, so each pair can be compared
directly. File names are `<shot>--<device>-<theme>.png`:

- device `desktop` is a 1366 x 900 viewport. `w1280` and `w1440` are 1280
  x 800 and 1440 x 900. `mobile` is 390 x 844 at 2x with touch emulation,
  `phone360` is 360 x 780 at 2x with touch emulation, and `w320` is 320
  CSS px wide at 2x. `w640`, `w700`, `w767` and `w768` are that many px
  wide and 900 high.
- theme `light` or `dark`, set through the app's theme preference.

## Shots

- `patient-picker` (w320, mobile, w640, desktop): the observation form's
  patient picker after typing "ma". Before, a long name was cut off with
  an ellipsis at 320 and 390 px. After, it wraps, as on the dashboard. The
  highlighted option is unchanged.
- `observation-result` (w320, phone360, mobile, w640, w700, w767, w768,
  desktop): the Result section of a quantity reading. Before, from 640 to
  767 px Comparator and Value were each a sixth of the card, 78 to 100 px
  wide, narrower than on a 390 px phone (98 px). After, in that range the
  row uses the phone columns in its four sixths: Comparator 88 px, Value
  and Unit 121 to 163 px each, with the unit hint under the row. Phones
  and 768 px and up are unchanged.
- `observation-result-error` (w640, w767): the same row with a value
  error, which now has room under Value.
- `observation-components` (phone360, w640, w700, w767, w768, desktop):
  the component rows of a blood pressure panel, with the same change.
  Value and Unit go from 82 to 103 px to 125 to 168 px from 640 to 767 px.
- `patient-record` (w1280, desktop, w1440): the patient record overview.
  Before, the Record card gave Created as a date and time but Last
  updated as how long ago with the date and time below. After, Created
  reads the same way as Last updated.
- `patient-loading-observations` (desktop, mobile): a patient record
  opened on its Observations tab while it loads. Before, the placeholder
  showed the overview cards, so the page changed shape when the record
  arrived. After, it shows the observations table with placeholder rows.
  `patient-loading-overview` and `patient-observations` (desktop) show the
  overview placeholder and the loaded tab, both unchanged, for comparison.

The laptop width review (1280, 1366 and 1440 px, both themes) of the
lists, dashboard, patient record, empty, loading and error states and the
delete dialog found spacing (24 px under every page header, 16 px between
filters and tables) and button sizes (40 px in headers and dialogs)
already consistent, so only the two patient record changes above came out
of it.

Times in these shots are relative to when they were taken, so they can
differ between sets.

## How they were taken

As in rounds 9 to 13, headless Microsoft Edge took the shots, driven over
the DevTools protocol by a small Node script with no extra packages. It
ran against `vite preview` of production builds of both versions. The
preview servers proxied `/api` and `/health` to a local mock API that
serves invented records only: names such as Jane Doe and Sam Sample, a
long invented name (Maximiliana Alexandra Featherstonehaugh-Placeholder),
`@example.com` addresses and `555-01xx` phone numbers. The loading shots
used the mock's response delay. No real patient data was used. The signed
in user is a fake administrator, Avery Admin.
