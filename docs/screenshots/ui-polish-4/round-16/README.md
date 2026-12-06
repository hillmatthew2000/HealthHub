# UI polish, round 16: screenshots

Before and after screenshots of the web app for the sixteenth UI polish
round. They are documentation only. Nothing in this folder ships with the
app.

- `before/`: the app at dbd05d2, the head of this branch after round 15.
- `after/`: the app with this round's changes.

Both folders use the same file names, so each pair can be compared
directly. File names are `<shot>--<device>-<theme>.png`:

- device `desktop` is a 1366 x 900 viewport. `w1024` and `w1280` are 1024
  x 800 and 1280 x 800, and `w1440` is 1440 x 900. `w768` and `w900` are
  that many px wide and 900 high. `mobile` is 390 x 844 at 2x with touch
  emulation and `phone360` is 360 x 780 at 2x with touch emulation.
- theme `light` or `dark`, set through the app's theme preference.

## Shots

- `audit` (w768, w900, w1024, w1280): the client address. Before, from 768
  to 1279 px the Client column was hidden and the address did not show at
  all. After, it is a small muted monospace line under the actor name, or
  under Anonymous. Column widths are the same as before, so a list event's
  ID chips stay on one line; the IPv6 address in the second row wraps
  inside the Actor column instead of widening it. At 1280 px the Client
  column shows and the table is unchanged.
- `observation-footer` (mobile, w1280, scrolled to the bottom of the form):
  the observation ID. Before, plain monospace text. After, the same ID chip
  as the record pages, labelled Observation ID, ending in an ellipsis on a
  phone.
- `users` (mobile, w768, w1024, w1280, w1440): Last sign in. From 1280 px
  the exact date and time is a muted line under the relative time. At 1024
  px and below, where it would have made the table wider than its card,
  only the relative time shows, as before.
- `not-found` and `forbidden` (mobile, desktop, forbidden signed in as a
  nurse): the visible title is now the page heading and a little larger,
  and Not found says to check the address or start again from the
  dashboard.
- `session-warning` (phone360, mobile, desktop): on phones the clock icon
  now sits above the title, so the title fits on one line. Desktop is
  unchanged.
- `login` (phone360, mobile, desktop): reviewed and unchanged; included
  for the record of the pass over these pages.

Times in these shots are relative to when they were taken, so they can
differ between sets.

## How they were taken

As in rounds 9 to 15, headless Microsoft Edge took the shots, driven over
the DevTools protocol by a small Node script with no extra packages. It
ran against `vite preview` of production builds of both versions. The
preview servers proxied `/api` and `/health` to a local mock API that
serves invented records only: names such as Jane Doe and Sam Sample,
`@example.com` addresses, and `192.0.2.x` and `2001:db8::` documentation
addresses. No real patient data was used. The signed in user is a fake
administrator, Avery Admin, or a fake nurse, Nico Nurse, for the no access
page.
