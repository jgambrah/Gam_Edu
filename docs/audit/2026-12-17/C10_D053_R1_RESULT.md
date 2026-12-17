# C-10 D-053 R1 result: parent/student fallback and conflicting profiles

Branch `audit/d053-r1-profile-fallback` (child of `c6f6bd43`, one test file added, no rules change). Synthetic emulator data only; no production access.
Method: expectations were written from the text of `getUserRole()` and `getUserSchoolId()` before running. Precedence: token claims, then hard-coded super admin, then `staff/{uid}`, `users/{uid}`, `students/{uid}` (school only), `parents/{uid}` (school only). The first existing profile document wins and a missing field does not fall through.
Result [R]: 10 of 10 pass in the Firestore emulator (Java 21), every prediction held.
- students/{uid} only and parents/{uid} only: role is empty, finance and inventory denied in both schools, including unstamped legacy documents.
- staff(Accountant, A) vs users(Parent, B): staff wins for role and school. staff vs students(B) and users vs parents(B): the lower-priority school is never reachable.
- staff without role plus users Accountant: role empty, access denied (fails closed). staff Accountant without schoolId plus users school A: school resolves to empty and the unstamped legacy document is denied (key control).
- Token claims override profiles in both directions; a role-only claim takes the school from the profile.
- Characterisation: deleting `staff/{uid}` while a `users/{uid}` Accountant document remains restores access through the users document. Offboarding must remove or neutralise every profile document for the uid (an operational note for the D-053 rollout design, not a rules defect).
Limits: rules-level only; the authenticated application pages (R2), remaining collections (R3, G5) and legacy completeness (G6) are untouched. G2, G5, G6 stay OPEN; D053-PROFILE is closed for the tested branches. The new file is not in CI; the earlier parity claim (1,393) now becomes 1,403 only if this file is merged into the D-053 branch, which I have not done.
