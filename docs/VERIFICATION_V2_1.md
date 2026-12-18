# Verification report — 6 FIELD LOT LENS 2.1.0

## Actual checks executed

- `npm run test:release` — 16 passing, 0 failing (10 release validation tests and 6 mocked main-process access tests). All identities and artifacts are fictional. These are unit tests, not live Supabase authentication tests.
- `node --check` — passed for the new and modified Electron main/preload, release security, cloud service and build scripts.
- TypeScript compiler parser — parsed JavaScript, JSX and TypeScript source files without syntax diagnostics. Syntax parsing is not a Vite build, dependency resolution, type checking, runtime test or UX verification.
- Archive inspection — source files preserved, no `.env` or private signing keys included. No real student PDF fixtures are included.

## Blocked or not performed

- `npm ci --offline --ignore-scripts --no-audit --no-fund` failed because `zlibjs@0.3.1` was not cached. The full Electron/Vite build and existing dependency-backed test suite could not be run here.
- Windows Authenticode verification and NSIS build/install/relaunch: require a Windows environment with a trusted certificate and configured signing.
- Supabase migration, Edge Function deployment, real RLS/API integration, TUS transfer and signed installer delivery: not applied or tested against the live RTHC project. The new SQL and functions are supplied for review and deployment.
- Real-account login and cross-app permission isolation: not executed. RTHC shared-profile policies require review; assigning Lot Lens roles does not itself revoke access granted separately to RTHC modules.
- Full release workflow: requires two actual packaged Windows versions and authorized test environment. No production release has been published.

The earlier root `TEST_REPORT.md` and `LIMITATIONS.md` describe the original project and are historical reference, not evidence of this release's runtime verification.
