Filament Manager 1.5 beta 5 — isolated security test only.
Upload all files to filament-manager-test, never production.
Synthetic inventory and existing test storage key retained. Current Stage B9 uses the separate test Firebase project; earlier stage descriptions below are historical.
Encrypted backups: AES-256-GCM, PBKDF2 SHA-256 600000 iterations, random salt and IV. Password cannot be recovered. Restore validates rows and history and clears Undo after explicit confirmation. Standard backups remain readable. Limits: 8 MiB import, 20 MiB image, 2000 rows, 10000 imported history records, 999999 per quantity. Only latest 200 history records displayed; full history exported.
CSP restricts scripts and connections but allows pinned CDN libraries and OCR WebAssembly; CDN integrity and vulnerability audit remain outstanding. Live browser OCR and Excel export must be tested. Firebase and production privacy changes not included. No production approval.

Beta 5 stage A: startup and Undo validation, failed-save rollback, raw recovery download, cloud envelope helper (not connected). Test site only. Production integration and dependency integrity pending.

Stage B1: Google authentication only; no Firestore SDK or writes. Test project only. Live browser sign-in not yet tested.

Stage B2: manual test-only cloud creation, server verification and optimistic revision updates. No automatic sync or offline queue. Conflicts stop without overwriting. Reopening requires checking cloud again; export local backup before accepting a differing cloud copy. Live testing required.

Stage B3: account-scoped persistent verified baseline; same-account auth callbacks preserve it; pending local changes shown. First check after upgrading from B2 may require explicit cloud acceptance because B2 did not persist a baseline. Back up local changes first. Manual sync only; genuine conflicts stop. No Firebase rules changes. Live browser testing required.

Stage B4: three-way merge, manual conflict choices, persistent pending writes and private plaintext recovery export. Recovery export is diagnostic, not a directly restorable inventory backup. Uncertain pending writes stop safely; manual reconciliation remains necessary. Test project only. Live browser and Firebase tests required.

Stage B5: foreground automatic checks every 30 seconds, debounced local changes and reconnect/visibility checks. Manual setup and conflict decisions remain required. Errors pause automation until manual check. No background sync guarantee. Live testing required.

Stage B6: retry recognized temporary network and concurrency interruptions with capped backoff. Permanent errors, uncertain pending writes and genuine conflicts still require manual review. Foreground live testing required.

Stage B7: accessible radio-card conflict selection, labeled quantities and differing metadata, device-local recovery guidance. No change to merge, swatch, storage or cloud transaction logic. Recovery restoration is not implemented by this package; live UI and regression testing required.

Stage B8: compact header and totals, administrative controls in Account & synchronization, contextual conflict/manual check shortcut. Existing sync and storage logic retained. Live device testing pending. Emergency recovery conversion is a separate manual procedure; no recovery manager added.

Stage B9: wording correction and cache/version update only; live verification pending.

Emergency recovery (validated in Stage B8 TEST MODE): export a current standard backup and keep it private. Export cloud recovery data on the device that handled the conflict. Preserve the original export. Have the desired base/local/remote snapshot extracted into a separate standard JSON backup containing rows, history, undo and undoStack; validate IDs, quantities, metadata and history before importing. Do not import the recovery envelope itself. Confirm the correct environment and restore the extracted backup on one device; verify quantities and automatic sync on the other. Cloud revision advances; historical history replaces newer history and Undo is cleared. Restore the pre-recovery standard backup if needed and verify both devices again. Tested revisions 57 to 58 to 59; production recovery not yet tested. Never publish private exports to GitHub.
