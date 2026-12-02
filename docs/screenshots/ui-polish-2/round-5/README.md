# UI polish, round 5: screenshots

Before and after screenshots of the web app for the fifth UI polish round.
They are documentation only. Nothing in this folder ships with the app.

- `before/`: the app at `main` (907ba6d), before this round.
- `after/`: the app with this round's changes.

Both folders use the same file names, so each pair can be compared
directly. File names are `<shot>--<device>-<theme>.png`:

- device `desktop` is a 1366 x 900 viewport, and `mobile` is 390 x 844 at
  2x with touch emulation. Shots of `profile`, `users` and `user-edit`
  capture the whole page.
- theme `light` or `dark`, set through the app's theme preference.

## Shots

- `patients-search-multiword`: the patient list searched for "Anna Berg".
  Before, nobody matched. After, a choice reads the text as one family name
  or as a given name then a family name, and the empty state offers the
  second reading in one click.
- `patients`: the patient list on a phone. The search placeholder no longer
  clips.
- `picker-given-name`: the patient picker after the "Berg" search offered
  for "Anna Berg". Before, all three patients named Berg were listed. After,
  only Anna Maria Berg is.
- `observations`, `dashboard`: a blood pressure panel read "No value" in
  lists. It now reads "142/84 mm[Hg]".
- `profile`: the profile with its new sign-in and security section, and
  relative times.
- `change-password-filled`: a matching confirmation is confirmed as you type.
- `change-password-error`: a wrong current password. The summary names
  the field as the form does, not by its API name.
- `change-email-error`: an address another account has. After, the New
  email field is marked too.
- `users`: the users table. Names link to the edit page, and phones show
  the last sign in.
- `user-edit`: the status badge above the name, relative times, and a user
  ID that no longer wraps a single digit.
- `user-edit-email`: an edited email address, with a notice of what saving
  does and an Undo button.
- `user-edit-email-taken`: saving an address another account has marks the
  Email field.
- `session-stay`: just after choosing "Stay signed in" on the session
  warning. Before, the dialog only closed. After, a notice confirms it.

## How they were taken

As in earlier rounds, headless Microsoft Edge took the shots, driven over
the DevTools protocol by a small Node script with no extra packages. It ran
against `vite preview` of a production build. The preview server proxied
`/api` and `/health` to a local mock API that serves invented records only:
names such as Jane Doe and Anna Maria Berg, `@example.com` addresses and
`555-01xx` phone numbers. No real patient data was used. The signed-in user
is a fake administrator, Avery Admin.

For this round the mock added three invented patients with the family name
Berg, so the given name narrowing has something to narrow. It also answers
account changes the way the API does: a wrong current password is a field
error, and a taken email address is a conflict with no field. Both builds
ran against the same mock. Times and dates in the shots are relative to
when they were taken.
