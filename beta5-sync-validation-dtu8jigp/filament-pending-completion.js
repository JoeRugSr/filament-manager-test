"use strict";

globalThis.FMFilamentPendingCompletion = (() => {
    function create(storage, prefix, inventoryKey, deps) {
        const inspection =
            globalThis.FMFilamentPendingInspection;

        const policy =
            globalThis.FMFilamentAliasSyncPolicy;

        if (
            !inspection ||
            !policy ||
            typeof policy.inspectCandidate !== "function" ||
            !storage ||
            typeof storage.getItem !== "function" ||
            typeof storage.removeItem !== "function" ||
            typeof inventoryKey !== "string" ||
            !inventoryKey.length ||
            !deps ||
            typeof deps.validateState !== "function" ||
            typeof deps.validateCloud !== "function" ||
            typeof deps.same !== "function" ||
            typeof deps.assertContinuity !== "function"
        ) {
            throw Error("Invalid completion dependencies");
        }

        const validation = Object.freeze({
            validateState: deps.validateState,
            validateCloud: deps.validateCloud
        });

        const same = deps.same;
        const continuity = deps.assertContinuity;

        function result(status, reason) {
            return Object.freeze({
                status,
                reason,
                removalVerified: status === "removed",
                requiresRecoveryReview:
                    status !== "removed",
                authorizesCloudWrite: false,
                authorizesLocalReplacement: false
            });
        }

        function complete(input) {
            let removalAttempted = false;

            try {
                if (!input || typeof input !== "object") {
                    throw Error("Invalid completion input");
                }

                const {
                    uid,
                    pending,
                    verifiedCloud,
                    currentLocal,
                    completionToken
                } = input;

                const pendingKey = inspection.key(
                    prefix, uid
                );

                const baselineKey = prefix + uid;

                if (
                    new Set([
                        pendingKey,
                        baselineKey,
                        inventoryKey
                    ]).size !== 3
                ) {
                    throw Error("Storage key collision");
                }

                function assertCurrent() {
                    if (
                        continuity(
                            completionToken,
                            uid,
                            currentLocal
                        ) !== true
                    ) {
                        throw Error(
                            "Completion continuity failed"
                        );
                    }
                }

                assertCurrent();

                const expected = inspection.inspect(
                    JSON.stringify(pending),
                    validation
                );

                if (
                    expected.status !== "valid" ||
                    same(expected.pending, pending) !== true
                ) {
                    throw Error("Invalid pending operation");
                }

                const p = expected.pending;

                validation.validateCloud(verifiedCloud);
                validation.validateState(currentLocal);

                if (
                    same(verifiedCloud, p.payload) !== true
                ) {
                    throw Error(
                        "Cloud confirmation differs from pending payload"
                    );
                }

                if (
                    same(currentLocal, p.payload.state) !== true
                ) {
                    throw Error(
                        "Accepted inventory differs from pending payload"
                    );
                }

                const assessment = policy.inspectCandidate(
                    p.payload.state.rows
                );

                if (
                    assessment.status !== "clear" ||
                    assessment.requiresUserVerification !== false
                ) {
                    throw Error(
                        "Accepted inventory requires alias review"
                    );
                }

                const rawPending = storage.getItem(
                    pendingKey
                );

                const stored = inspection.inspect(
                    rawPending, validation
                );

                if (
                    stored.status !== "valid" ||
                    same(stored.pending, p) !== true
                ) {
                    throw Error(
                        "Stored pending operation differs"
                    );
                }

                const rawInventory = storage.getItem(
                    inventoryKey
                );

                const rawBaseline = storage.getItem(
                    baselineKey
                );

                if (
                    typeof rawInventory !== "string" ||
                    typeof rawBaseline !== "string"
                ) {
                    throw Error(
                        "Persisted inventory or baseline missing"
                    );
                }

                if (
                    rawInventory.length >
                        inspection.limits.maxRawLength ||
                    rawBaseline.length >
                        inspection.limits.maxRawLength
                ) {
                    throw Error(
                        "Persisted completion data exceeds limit"
                    );
                }

                const savedInventory = JSON.parse(
                    rawInventory
                );

                const savedBaseline = JSON.parse(
                    rawBaseline
                );

                validation.validateState(savedInventory);
                validation.validateCloud(savedBaseline);

                if (
                    same(savedInventory, p.payload.state) !== true
                ) {
                    throw Error(
                        "Persisted inventory differs"
                    );
                }

                if (
                    same(savedBaseline, p.payload) !== true
                ) {
                    throw Error(
                        "Persisted baseline differs"
                    );
                }

                assertCurrent();

                if (
                    storage.getItem(inventoryKey) !==
                        rawInventory ||
                    storage.getItem(baselineKey) !==
                        rawBaseline ||
                    storage.getItem(pendingKey) !==
                        rawPending
                ) {
                    throw Error(
                        "Completion storage changed"
                    );
                }

                assertCurrent();

                removalAttempted = true;

                storage.removeItem(pendingKey);

                if (storage.getItem(pendingKey) !== null) {
                    return result(
                        "uncertain",
                        "pending-removal-not-verified"
                    );
                }

                assertCurrent();

                if (
                    storage.getItem(inventoryKey) !==
                        rawInventory ||
                    storage.getItem(baselineKey) !==
                        rawBaseline
                ) {
                    return result(
                        "uncertain",
                        "completion-storage-changed-after-removal"
                    );
                }

                return result(
                    "removed",
                    "pending-completion-verified"
                );

            } catch (error) {
                return result(
                    removalAttempted ?
                        "uncertain" : "blocked",
                    String(
                        error && error.message ||
                        "Completion verification failed"
                    ).slice(0, 240)
                );
            }
        }

        return Object.freeze({complete});
    }

    return Object.freeze({create});
})();
