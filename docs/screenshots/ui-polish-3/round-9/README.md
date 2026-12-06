# UI polish, round 9: screenshots

Before and after screenshots of the web app for the ninth UI polish round.
They are documentation only. Nothing in this folder ships with the app.

- `before/`: the app at ed6a6fe, main after round 8 was merged.
- `after/`: the app with this round's changes.

Both folders use the same file names, so each pair can be compared
directly. File names are `<shot>--<device>-<theme>.png`:

- device `desktop` is a 1366 x 900 viewport. `mobile` is 390 x 844 at 2x
  with touch emulation.
- theme `light` or `dark`, set through the app's theme preference.

## Shots

Page numbers past the end of a list:

- `past-end-patients` (`/patients?page=5`, one page of records),
  `past-end-patients-paged` (`/patients?limit=10&page=4`, two pages),
  `past-end-patients-filter` (`/patients?active=true&page=3`),
  `past-end-observations` (`/observations?page=9`), `past-end-users`
  (`/users?page=4`), `past-end-audit` (`/audit?page=9`) and
  `past-end-audit-filter` (`/audit?resourceType=user&page=4`).
  Before, each said the list was empty ("No patients yet") under a paging
  bar that read "Showing 31 to 12 of 12" and "Page 4 of 2". After, the
  card says "There is no page 4", where the records are ("All 12 patients
  are on pages 1 to 2.") and offers Go to page 2 and Go to page 1. The
  paging bar is hidden while it would contradict itself.
- `past-end-back-keyboard`: Go to page 2 focused and Enter pressed. After,
  page 2 shows with focus on its first result. Before there was no such
  button, so the shot matches the page as it opened.

A toast reached from the keyboard:

- `toast-keyboard-focus`: after changing the password, the last control on
  the profile page was focused and Tab pressed, which moves into the
  "Password changed" toast. Unchanged: toasts never take focus themselves.
- `toast-keyboard-dismissed`: then Enter on Dismiss. Before, focus fell to
  the page body and nothing showed it. After, focus is back on Change
  password, where it came from, with its focus ring.

Reference range and component rows checked on leaving a field:

- `form-observation-range-blur`: 0 typed as a reference range's low limit,
  then Tab. Before, nothing until Save. After, "Low limit cannot be 0 yet,
  as the API drops it. Leave it blank." shows on leaving the field.
- `form-observation-range-order-blur`: a high limit of 2 under a low limit
  of 3.9, then Tab. After, "High limit must not be lower than the low
  limit".
- `form-observation-component-blur`: "abc" typed as a component's value,
  then Tab. After, "Value must be a number".

The pages, for the audit:

- `dashboard`, `patients`, `patient-detail`, `patient-observations`,
  `patient-edit`, `observations`, `observation-edit` (full page),
  `users`, `user-edit`, `audit`, `profile`, `login` and `mobile-nav`.
  These are unchanged apart from `audit`: the actor names and record ID
  chips are now at least 24 pixels tall, so they meet the WCAG 2.2 minimum
  target size and are easier to hit on a phone. Times in these shots are
  relative to when they were taken, so they differ between the two sets.

## How they were taken

As in earlier rounds, headless Microsoft Edge took the shots, driven over
the DevTools protocol by a small Node script with no extra packages. It ran
against `vite preview` of production builds of both versions. The preview
servers proxied `/api` and `/health` to a local mock API that serves
invented records only: names such as Jane Doe and Parker Practitioner,
`@example.com` addresses and `555-01xx` phone numbers. No real patient data
was used. The signed in user is a fake administrator, Avery Admin.

Keys were pressed through the DevTools input domain, as a real keyboard
would, so focus rings show where the browser would show them.
