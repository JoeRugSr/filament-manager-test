"use strict";

globalThis.FMFilamentBaselineStorage = (() => {
    function create(storage, prefix, deps) {
        const inspection =
            globalThis.FMFilamentBaselineInspection;

        const policy =
            globalThis.FMFilamentAliasSyncPolicy;

        if (
            !inspection ||
            !policy ||
            typeof policy.inspectCandidate !== "function" ||
            !storage ||
            typeof storage.getItem !== "function" ||
            typeof storage.setItem !== "function" ||
            !deps ||
            typeof deps.validateCloud !== "function" ||
            typeof deps.same !== "function" ||
            typeof deps.assertContinuity !== "function"
        ) {
            throw Error("Invalid baseline storage dependencies");
        }

        const validation = Object.freeze({
            validateCloud: deps.validateCloud
        });

        const same = deps.same;
        const continuity = deps.assertContinuity;

        function result(status, reason, baseline = null) {
            return Object.freeze({
                status,
                reason,
                baseline,
                persistenceVerified:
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

        function snapshot(value) {
            const raw = JSON.stringify(value);

            const inspected = inspection.inspect(
                raw, validation
            );

            if (
                inspected.status !== "valid" ||
                same(inspected.baseline, value) !== true
            ) {
                throw Error("Invalid baseline snapshot");
            }

            return {
                raw,
                baseline: inspected.baseline
            };
        }

        function assertCurrent(token, uid) {
            if (continuity(token, uid) !== true) {
                throw Error("Baseline continuity failed");
            }
        }

        function persist(input) {
            let writeAttempted = false;

            try {
                if (!input || typeof input !== "object") {
                    throw Error("Invalid persistence input");
                }

                const {
                    uid,
                    expected,
                    candidate,
                    verifiedCloud,
                    token
                } = input;

                const key = inspection.key(prefix, uid);

                assertCurrent(token, uid);

                const previous = expected === null ?
                    null : snapshot(expected).baseline;

                const next = snapshot(candidate);
                const confirmed = snapshot(verifiedCloud);

                if (
                    same(
                        next.baseline,
                        confirmed.baseline
                    ) !== true
                ) {
                    throw Error("Cloud confirmation mismatch");
                }

                const assessment = policy.inspectCandidate(
                    next.baseline.state.rows
                );

                if (
                    assessment.status !== "clear" ||
                    assessment.requiresUserVerification !== false
                ) {
                    throw Error("Candidate requires alias review");
                }

                if (previous !== null) {
                    if (
                        next.baseline.rev < previous.rev
                    ) {
                        throw Error("Baseline revision rollback");
                    }

                    if (
                        next.baseline.rev === previous.rev &&
                        same(next.baseline, previous) !== true
                    ) {
                        throw Error("Same-revision baseline mismatch");
                    }
                }

                const raw = storage.getItem(key);

                const current = inspection.inspect(
                    raw, validation
                );

                if (
                    current.status !== "valid" &&
                    current.status !== "absent"
                ) {
                    throw Error("Existing baseline requires recovery");
                }

                if (
                    current.status === "valid" &&
                    same(
                        current.baseline,
                        next.baseline
                    ) === true
                ) {
                    assertCurrent(token, uid);

                    if (storage.getItem(key) !== raw) {
                        throw Error("Baseline changed during verification");
                    }

                    assertCurrent(token, uid);

                    return result(
                        "preserved",
                        "identical-baseline-preserved",
                        current.baseline
                    );
                }

                if (previous === null) {
                    if (current.status !== "absent") {
                        throw Error("Unexpected existing baseline");
                    }
                } else {
                    if (
                        current.status !== "valid" ||
                        same(
                            current.baseline,
                            previous
                        ) !== true
                    ) {
                        throw Error("Expected baseline mismatch");
                    }
                }

                assertCurrent(token, uid);

                if (storage.getItem(key) !== raw) {
                    throw Error("Baseline changed before persistence");
                }

                assertCurrent(token, uid);

                writeAttempted = true;

                storage.setItem(key, next.raw);

                const readback = storage.getItem(key);

                if (readback !== next.raw) {
                    throw Error("Baseline readback mismatch");
                }

                const verified = inspection.inspect(
                    readback, validation
                );

                if (verified.status !== "valid") {
                    throw Error("Persisted baseline invalid");
                }

                assertCurrent(token, uid);

                if (storage.getItem(key) !== readback) {
                    throw Error("Baseline changed after persistence");
                }

                return result(
                    "stored",
                    "baseline-persistence-verified",
                    verified.baseline
                );

            } catch (error) {
                return result(
                    writeAttempted ?
                        "uncertain" : "blocked",
                    String(
                        error && error.message ||
                        "Baseline persistence failed"
                    ).slice(0, 240)
                );
            }
        }

        function verify(input) {
            try {
                const {uid, expected, token} = input;

                const key = inspection.key(prefix, uid);

                assertCurrent(token, uid);

                const wanted = snapshot(expected);

                const raw = storage.getItem(key);

                const current = inspection.inspect(
                    raw, validation
                );

                if (
                    current.status !== "valid" ||
                    same(
                        current.baseline,
                        wanted.baseline
                    ) !== true
                ) {
                    throw Error("Persisted baseline mismatch");
                }

                assertCurrent(token, uid);

                if (storage.getItem(key) !== raw) {
                    throw Error("Baseline changed during verification");
                }

                assertCurrent(token, uid);

                return result(
                    "verified",
                    "persisted-baseline-verified",
                    current.baseline
                );

            } catch (error) {
                return result(
                    "blocked",
                    String(
                        error && error.message ||
                        "Baseline verification failed"
                    ).slice(0, 240)
                );
            }
        }

        return Object.freeze({
            persist,
            verify
        });
    }

    return Object.freeze({create});
})();
