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
