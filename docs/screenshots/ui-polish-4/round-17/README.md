# UI polish, round 17: screenshots

Before and after screenshots of the web app for the seventeenth UI polish
round. They are documentation only. Nothing in this folder ships with the
app.

- `before/`: the app at f2a5c22, the head of this branch after round 16.
- `after/`: the app with this round's changes.

Both folders use the same file names, so each pair can be compared
directly. File names are `<shot>--<device>-<theme>.png`:

- device `desktop` is a 1366 x 900 viewport. `w768`, `w1024` and `w1280`
  are 768 x 900, 1024 x 800 and 1280 x 800. `mobile` is 390 x 844 at 2x
  with touch emulation.
- theme `light` or `dark`, set through the app's theme preference.

## Shots

- `login` (mobile, desktop): the notice under the form says "Authorized
  staff only" (was "Authorised").
- `observations` (mobile, desktop, full page): status badges in sentence
  case and American spelling, "Entered in error" (was "Entered In Error")
  and "Canceled" (was "Cancelled"). The status value sent to and read from
  the API is still the FHIR code `cancelled`.
- `observation-canceled` (w1280): a canceled observation's badge and the
  selected status in the form.
- `audit` (w768, w1024, w1280): IPv6 client addresses wrap only after a
  colon. Before, the line under the actor broke anywhere; at 768 and 1024
  px the breaks happened to land after colons, but at 900 and 1200 px
  they split groups such as "8a2 | e:370". At 1280 px the Client column
  now wraps a long address after a colon instead of growing to fit it, so
  the second row drops from 125 to 77 px: Records' ID chips take two
  lines instead of three and the request ID no longer wraps at its hyphen.
- `patient-detail` (mobile, desktop): contact kinds read "SMS" and "URL"
  (were "Sms" and "Url").
- `patients-search` (mobile, desktop): the search bar's Clear button is
  now "Clear search", as in the empty state below it.
- `audit-no-match` (desktop): the empty state with filters now suggests
  "Try widening the date range or removing a filter.", as Observations
  does.

Other copy changes in this round are not visible in a still shot: the
session warning's busy label, the patient create busy label, the sign in
alert title and the patient picker's screen reader status. Tests cover
them.

Times in these shots are relative to when they were taken, so they can
differ between sets.

## How they were taken

As in rounds 9 to 16, headless Microsoft Edge took the shots, driven over
the DevTools protocol by a small Node script with no extra packages. It
ran against `vite preview` of production builds of both versions. The
preview servers proxied `/api` and `/health` to a local mock API that
serves invented records only: names such as Jane Doe and Sam Sample,
`@example.com` addresses, and `192.0.2.x` and `2001:db8::` documentation
addresses. For this round the mock gained a full length IPv6 documentation
address, a canceled observation and SMS and URL contacts for Jane Doe. No
real patient data was used. The signed in user is a fake administrator,
Avery Admin.
