# Release v4 verification
- 24/24 Node tests passed: role and entitlement checks, version ordering, tamper rejection, wrong keys, publisher rejection, single EXE sidecar inspection, one-object mocked cloud upload and confirmed publish.
- 60 JS/CJS/MJS syntax checks passed (prior to adding the final mock test; that test executed successfully).
- 17 JSX/TypeScript files parsed with no syntax diagnostics.
- Live database checks confirmed valid version and filename regexes, private release bucket, RLS enabled, no authenticated direct publish RPC permission and no published releases.
- Both Lot Lens APIs are ACTIVE, version 2, JWT verification enabled.
- Actual Windows build, Vite full compilation, live user authentication/publish, silent installation, and visual inspection remain untested.
