# 6Field Lot Lens: release validation and publishing

This document describes the release controls needed for the existing RTHC update
infrastructure. It is not evidence that a release has been validated, published,
or tested. Do not mark a release `published` until the validation and approval
steps below are implemented and have passed.

## Existing infrastructure

The project is `gnpsoecwffuvovqhbgfh`; reuse the private `lotlens-releases`
bucket and `public.lotlens_software_releases`. The inspected table contains
`id`, `version`, `installer_path`, `manifest_path`, `blockmap_path`, `sha512`,
`size_bytes`, `release_notes`, `status` (`draft`, `published`, or `withdrawn`),
`created_at`, and `published_at`. The inspection found RLS enabled with no
policies; do not disable RLS or make the bucket public to make updates work.
Access changes must be narrowly scoped to this release infrastructure.

## Required trust and setup

- Obtain a Windows Authenticode code-signing certificate and establish the exact
  expected publisher identity in the installed application. Sign the installer
  during the release build. The verifier must fail closed if the signature is
  absent, invalid, or not from the expected publisher. A hash alone does not
  identify the publisher.
- Keep signing keys in a protected signing service or CI secret store, not in
  source control, the application, Supabase Storage, or the release table.
  The release builder must have a secure independent copy of the expected
  publisher identity.
- Restrict who may upload artifacts, validate releases, and publish. Employee
  sessions may request update metadata and authorized downloads, but must not be
  able to create, replace, or publish release artifacts. Supabase service-role
  credentials must remain server-side.
- Protect metadata as well as the installer: use authenticated HTTPS, immutable
  versioned objects, and, where supported by the chosen updater version, a
  signed update manifest with a trusted public key embedded in the app.
- Existing installations without the updater cannot check for updates until an
  updater-enabled bootstrap version has first been distributed and installed.

## Release checks

Run these checks in a trusted Windows build/publishing environment, independently
of the employee's computer. An Edge Function alone should not be assumed to
verify a Windows Authenticode signature or hash arbitrarily large installers
within its resource limits.

1. Build a versioned NSIS installer, `latest.yml`, and the matching blockmap
   using the release build. Keep build logs and record the source revision.
2. Verify that the installer has a valid Authenticode signature from the pinned
   publisher, including certificate chain and timestamp validation. Reject a
   missing, invalid, or unexpected signer.
3. Extract the installer's product version and verify that it matches the
   intended release version and `latest.yml`. Reject invalid versions and a
   version that is not newer than the currently published release.
4. Calculate the installer's SHA-512 and exact size from the actual bytes;
   compare them with `latest.yml` and the release row. Verify the manifest
   references the correct installer and that the corresponding blockmap exists
   and belongs to that installer. Reject missing, mismatched or malformed files.
5. Upload the three artifacts under unique, versioned paths in the existing
   private bucket. Do not overwrite an already published version. Validate the
   bytes read back from Storage, not only the local build or uploaded metadata.
6. Register the verified paths, hash, size, version, and notes as a `draft`.
   Publishing must be a separate authorized, audited operation that verifies
   the validation evidence is still valid for the exact immutable objects and
   then sets `published_at` and `status` to `published` atomically. A direct
   dashboard edit to `status` is **not** a substitute for this validation.
7. After explicit production approval, publish using the authorized validation
   and publishing operation once it exists. Confirm the update endpoint returns
   only the intended published version to authorized employees.

The exact dashboard or function invocation depends on the deployed publishing
implementation and its authorization model. Until that implementation exists,
uploading files or editing a row does not complete the requested secure workflow.

## Pre-production acceptance

Use two separately packaged Windows versions signed by the intended test
publisher and an isolated test release/channel. Install the older version, retain
representative settings and user documents, publish the newer test release, and
check startup and periodic detection, download progress, retry, verification,
installation, restart, and persistence. Attempt unsigned, wrong-publisher,
tampered, missing-file, unauthorized, and downgrade cases; all must be rejected.
Exercise active OCR/PDF/Excel work and unsaved results to confirm installation
cannot interrupt them. Test the actual packaged application and private Storage
authorization, including expired sessions or signed URLs. Record the versions,
environment, logs and results. Do not treat unit tests or a development-mode
run as proof of a successful packaged update.

## Operational notes

Signed Storage URLs are bearer credentials until expiry; do not log or expose
them unnecessarily. Authenticated metadata access must also cover every file
referenced by the updater, including blockmaps. A withdrawn release should not
be offered to clients. Test rollback and emergency withdrawal procedures before
production; preventing downgrades means rollback requires a newer fixed version
or a separately designed and explicitly authorized recovery process.
