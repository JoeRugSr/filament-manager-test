"use strict";

globalThis.FMFilamentPendingStorage = (() => {
    function create(storage, prefix, deps) {
        const inspection =
            globalThis.FMFilamentPendingInspection;

        if (
            !inspection ||
            typeof inspection.inspect !== "function" ||
            typeof inspection.key !== "function" ||
            !storage ||
            typeof storage.getItem !== "function" ||
            typeof storage.setItem !== "function" ||
            !deps ||
            typeof deps.validateState !== "function" ||
            typeof deps.validateCloud !== "function" ||
            typeof deps.same !== "function"
        ) {
            throw Error("Invalid pending storage dependencies");
        }

        const validation = Object.freeze({
            validateState: deps.validateState,
            validateCloud: deps.validateCloud
        });

        const same = deps.same;

        function result(status, reason, pending = null) {
            return Object.freeze({
                status,
                reason,
                pending,
                storageVerified:
                    status === "stored" ||
                    status === "preserved" ||
                    status === "verified",
                requiresRecoveryReview:
                    status === "blocked" ||
                    status === "uncertain",
                authorizesCloudWrite: false,
                authorizesLocalReplacement: false,
                authorizesPendingRemoval: false
            });
        }

        function readRaw(key) {
            return storage.getItem(key);
        }

        function inspectCandidate(pending) {
            try {
                const raw = JSON.stringify(pending);

                const decision = inspection.inspect(
                    raw, validation
                );

                if (decision.status !== "valid") {
                    return null;
                }

                if (same(decision.pending, pending) !== true) {
                    return null;
                }

                return {
                    raw,
                    pending: decision.pending
                };
            } catch {
                return null;
            }
        }

        function prepare(uid, pending) {
            const key = inspection.key(prefix, uid);
            const candidate = inspectCandidate(pending);

            if (!candidate) {
                return result(
                    "blocked",
                    "invalid-pending-candidate"
                );
            }

            let existing;

            try {
                existing = readRaw(key);
            } catch {
                return result(
                    "blocked",
                    "pending-storage-read-failed"
                );
            }

            const current = inspection.inspect(
                existing, validation
            );

            if (current.status === "valid") {
                try {
                    if (
                        same(
                            current.pending,
                            candidate.pending
                        ) !== true
                    ) {
                        return result(
                            "blocked",
                            "unresolved-pending-operation"
                        );
                    }

                    if (readRaw(key) !== existing) {
                        return result(
                            "uncertain",
                            "pending-storage-changed"
                        );
                    }

                    return result(
                        "preserved",
                        "identical-pending-operation",
                        current.pending
                    );
                } catch {
                    return result(
                        "uncertain",
                        "pending-verification-failed"
                    );
                }
            }

            if (current.status !== "absent") {
                return result(
                    "blocked",
                    "existing-pending-record-invalid"
                );
            }

            try {
                if (readRaw(key) !== null) {
                    return result(
                        "blocked",
                        "pending-record-appeared"
                    );
                }
            } catch {
                return result(
                    "blocked",
                    "pending-storage-read-failed"
                );
            }

            try {
                storage.setItem(key, candidate.raw);
            } catch {
                return result(
                    "uncertain",
                    "pending-storage-write-failed"
                );
            }

            try {
                const stored = readRaw(key);

                if (stored !== candidate.raw) {
                    return result(
                        "uncertain",
                        "pending-storage-readback-mismatch"
                    );
                }

                const verified = inspection.inspect(
                    stored, validation
                );

                if (verified.status !== "valid") {
                    return result(
                        "uncertain",
                        "pending-storage-readback-invalid"
                    );
                }

                return result(
                    "stored",
                    "new-pending-record-verified",
                    verified.pending
                );
            } catch {
                return result(
                    "uncertain",
                    "pending-storage-readback-failed"
                );
            }
        }

        function verify(uid, pending) {
            const key = inspection.key(prefix, uid);
            const candidate = inspectCandidate(pending);

            if (!candidate) {
                return result(
                    "blocked",
                    "invalid-pending-candidate"
                );
            }

            try {
                const raw = readRaw(key);

                const current = inspection.inspect(
                    raw, validation
                );

                if (current.status !== "valid") {
                    return result(
                        "blocked",
                        "pending-record-not-valid"
                    );
                }

                if (
                    same(
                        current.pending,
                        candidate.pending
                    ) !== true
                ) {
                    return result(
                        "blocked",
                        "pending-operation-mismatch"
                    );
                }

                if (readRaw(key) !== raw) {
                    return result(
                        "uncertain",
                        "pending-storage-changed"
                    );
                }

                return result(
                    "verified",
                    "pending-operation-verified",
                    current.pending
                );
            } catch {
                return result(
                    "uncertain",
                    "pending-verification-failed"
                );
            }
        }

        return Object.freeze({
            prepare,
            verify
        });
    }

    return Object.freeze({create});
})();
