# Login redesign QA

Reference: the two login screenshots supplied in this conversation (desktop sign-in at 1600 × 821 and OTP dialog at 1600 × 810).

Implementation evidence: the local `/login` route inspected directly in Chrome at 1600 × 821 and 390 × 800 on 2026-08-21.

## Visual and interaction comparison

- The desktop composition retains the reference's equal split: a plain neutral left field and a white right field with one compact form centered vertically.
- The default state exposes only Phone/Email, one identity input, one method switch, and one primary action. Password fields appear only after the method switch.
- The OTP step uses a centered, focused modal over a dimmed page, six separate code inputs, resend, alternate identity, password fallback, and one submit action.
- Color, border, radius, typography, and spacing remain restrained. There are no gradients, large decorative elements, heavy cards, or competing actions.
- At 390 × 800 the decorative split is removed, the Site identity stays compact, controls retain usable touch sizes, and both password and OTP states fit without horizontal overflow.
- Chrome console inspection reported no warnings or errors for the checked login states.

## Functional evidence

- Email OTP, phone OTP, email password, and phone password all completed against the local API and seeded development identities.
- Development OTP responses auto-fill all six modal inputs; production responses never include the test code.
- The seeded Platform Admin credential `skriaz@live.com` / `123` completed through the password endpoint after a clean local database reset.
- Web authentication returned the established HttpOnly session-cookie response; the generated mobile contract retains bearer-token responses.
- The four route contracts, strict request parsing, scrypt hashing, phone normalization, and password RLS write context have focused automated coverage; migration smoke verifies the lockout and verification columns.

Final result: passed
