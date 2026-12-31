"use strict";

(function (root) {
    const limits = Object.freeze({
        minimumConfidence: 70,
        maxAttempts: 4,
        maxCandidates: 2
    });

    function create(catalog, inventory) {
        const api = root.FMOCRAttemptResolution;

        if (!api) {
            throw new Error(
                "Attempt resolver unavailable."
            );
        }

        const resolver = api.create(
            catalog, inventory
        );

        function evaluate(
            attempts,
            candidateCount,
            plannedAttempts
        ) {
            if (
                !Number.isInteger(candidateCount) ||
                candidateCount < 1 ||
                candidateCount > limits.maxCandidates
            ) {
                throw new RangeError(
                    "Invalid candidate count."
                );
            }

            if (
                !Number.isInteger(plannedAttempts) ||
                plannedAttempts < 1 ||
                plannedAttempts > limits.maxAttempts
            ) {
                throw new RangeError(
                    "Invalid planned attempt count."
                );
            }

            const resolution =
                resolver.resolve(attempts);

            if (
                resolution.attempted >
                plannedAttempts
            ) {
                throw new RangeError(
                    "Completed attempts exceed plan."
                );
            }

            for (const record of resolution.records) {
                if (
                    record.candidateIndex >=
                    candidateCount
                ) {
                    throw new RangeError(
                        "Attempt candidate outside plan."
                    );
                }

                if (
                    record.attempt > plannedAttempts
                ) {
                    throw new RangeError(
                        "Attempt number outside plan."
                    );
                }
            }

            function result(
                earlyStop,
                reason,
                qualifyingAttempt = null
            ) {
                return Object.freeze({
                    earlyStop,
                    reason,
                    qualifyingAttempt,
                    candidateCount,
                    plannedAttempts,
                    completedAttempts:
                        resolution.attempted,
                    resolution,
                    requiresUserVerification: true
                });
            }

            if (
                resolution.attempted ===
                plannedAttempts
            ) {
                return result(
                    false,
                    "attempt-plan-complete"
                );
            }

            if (candidateCount !== 1) {
                return result(
                    false,
                    "multiple-image-candidates"
                );
            }

            if (
                resolution.classification !==
                "corroborated"
            ) {
                return result(
                    false,
                    "identity-not-corroborated"
                );
            }

            if (
                resolution.conflictAttempts.length ||
                resolution.excludedAttempts.length ||
                resolution.identityGroups.length !== 1
            ) {
                return result(
                    false,
                    "unresolved-identification-evidence"
                );
            }

            const qualifying = [];

            for (const record of resolution.records) {
                const id = record.identification;

                if (
                    id.classification !==
                        "corroborated" ||
                    !id.product ||
                    !id.evidence ||
                    id.evidence.conflict ||
                    record.confidence <
                        limits.minimumConfidence
                ) {
                    continue;
                }

                const matches = id.evidence.matches;

                const contextual =
                    id.numeric.contextualCodes.some(
                        item =>
                            item.code === id.product.code
                    );

                const standalone =
                    id.numeric.standaloneCodes.some(
                        item =>
                            item.code === id.product.code
                    );

                const strongContextual =
                    contextual &&
                    matches.material &&
                    matches.color;

                const completeIdentityWithCode =
                    (contextual || standalone) &&
                    matches.brand &&
                    matches.material &&
                    matches.color;

                if (
                    strongContextual ||
                    completeIdentityWithCode
                ) {
                    qualifying.push(record);
                }
            }

            if (qualifying.length === 0) {
                return result(
                    false,
                    "insufficient-early-stop-evidence"
                );
            }

            qualifying.sort(
                (a, b) =>
                    b.confidence - a.confidence ||
                    a.attempt - b.attempt
            );

            return result(
                true,
                "strong-corroborated-evidence",
                qualifying[0].attempt
            );
        }

        return Object.freeze({
            evaluate,
            counts: resolver.counts
        });
    }

    root.FMOCREarlyStopPolicy = Object.freeze({
        create,
        limits
    });

})(globalThis);
