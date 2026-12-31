"use strict";

(function (root) {
    const limits = Object.freeze({
        maxAttempts: 4,
        maxCandidates: 2,
        maxTextLength: 65536,
        maxTextBytes: 65536
    });

    const encoder = new TextEncoder();

    function normalize(value) {
        return value
            .normalize("NFC")
            .toLowerCase()
            .replace(/\s+/gu, " ")
            .trim();
    }

    function identityKey(product) {
        return JSON.stringify([
            normalize(product.brand),
            normalize(product.material),
            normalize(product.color),
            product.code
        ]);
    }

    function validateAttempt(entry) {
        if (
            !entry ||
            typeof entry !== "object" ||
            Array.isArray(entry)
        ) {
            throw new TypeError(
                "Invalid recognition attempt."
            );
        }

        if (
            !Number.isInteger(entry.attempt) ||
            entry.attempt < 1 ||
            entry.attempt > limits.maxAttempts
        ) {
            throw new RangeError(
                "Invalid recognition attempt number."
            );
        }

        if (
            !Number.isInteger(entry.candidateIndex) ||
            entry.candidateIndex < 0 ||
            entry.candidateIndex >= limits.maxCandidates
        ) {
            throw new RangeError(
                "Invalid recognition candidate."
            );
        }

        if (![0, 90, 180, 270].includes(entry.angle)) {
            throw new RangeError(
                "Invalid recognition angle."
            );
        }

        if (
            !Number.isInteger(entry.confidence) ||
            entry.confidence < 0 ||
            entry.confidence > 100
        ) {
            throw new RangeError(
                "Invalid OCR confidence."
            );
        }

        if (typeof entry.text !== "string") {
            throw new TypeError(
                "Invalid OCR text."
            );
        }

        if (
            entry.text.length > limits.maxTextLength ||
            encoder.encode(entry.text).length >
                limits.maxTextBytes
        ) {
            throw new RangeError(
                "OCR text exceeds resolution limits."
            );
        }

        return Object.freeze({
            attempt: entry.attempt,
            candidateIndex: entry.candidateIndex,
            angle: entry.angle,
            confidence: entry.confidence,
            text: entry.text
        });
    }

    function create(catalog, inventory) {
        const api = root.FMOCRIdentification;

        if (!api) {
            throw new Error(
                "Identification engine unavailable."
            );
        }

        const engine = api.create(
            catalog, inventory
        );

        function resolve(attempts) {
            if (!Array.isArray(attempts)) {
                throw new TypeError(
                    "Expected recognition attempts."
                );
            }

            if (attempts.length > limits.maxAttempts) {
                throw new RangeError(
                    "Too many recognition attempts."
                );
            }

            const snapshots =
                attempts.map(validateAttempt);

            const attemptNumbers = new Set();
            const candidateAngles = new Set();

            for (const entry of snapshots) {
                if (
                    attemptNumbers.has(entry.attempt)
                ) {
                    throw new TypeError(
                        "Duplicate attempt number."
                    );
                }

                attemptNumbers.add(entry.attempt);

                const key =
                    entry.candidateIndex +
                    ":" +
                    entry.angle;

                if (candidateAngles.has(key)) {
                    throw new TypeError(
                        "Duplicate candidate orientation."
                    );
                }

                candidateAngles.add(key);
            }

            const records = [];
            const identities = new Map();

            for (const entry of snapshots) {
                const identification =
                    engine.identify(entry.text);

                const record = Object.freeze({
                    attempt: entry.attempt,
                    candidateIndex:
                        entry.candidateIndex,
                    angle: entry.angle,
                    confidence: entry.confidence,
                    identification
                });

                records.push(record);

                if (
                    identification.product &&
                    (
                        identification.classification ===
                            "corroborated" ||
                        identification.classification ===
                            "tentative"
                    )
                ) {
                    const key = identityKey(
                        identification.product
                    );

                    if (!identities.has(key)) {
                        identities.set(key, {
                            product:
                                identification.product,
                            corroborated: [],
                            tentative: []
                        });
                    }

                    identities.get(key)[
                        identification.classification
                    ].push(record);
                }
            }

            const groups = Array.from(
                identities.values(),
                group => Object.freeze({
                    product: group.product,

                    corroboratedAttempts:
                        Object.freeze(
                            group.corroborated.map(
                                r => r.attempt
                            )
                        ),

                    tentativeAttempts:
                        Object.freeze(
                            group.tentative.map(
                                r => r.attempt
                            )
                        ),

                    supportingAttempts:
                        group.corroborated.length +
                        group.tentative.length
                })
            );

            const conflictAttempts = records.filter(
                r =>
                    r.identification.classification ===
                    "conflict"
            ).map(r => r.attempt);

            const excludedAttempts = records.filter(
                r =>
                    r.identification.classification ===
                    "excluded"
            ).map(r => r.attempt);

            function result(
                classification,
                reason,
                product = null,
                selected = null
            ) {
                return Object.freeze({
                    classification,
                    reason,
                    product,

                    selectedAttempt:
                        selected
                            ? selected.attempt
                            : null,

                    selectedConfidence:
                        selected
                            ? selected.confidence
                            : null,

                    attempted: records.length,

                    records: Object.freeze(
                        records.slice()
                    ),

                    identityGroups: Object.freeze(
                        groups.slice()
                    ),

                    conflictAttempts: Object.freeze(
                        conflictAttempts.slice()
                    ),

                    excludedAttempts: Object.freeze(
                        excludedAttempts.slice()
                    ),

                    requiresUserVerification: true,

                    // Early-stop policy will be developed
                    // separately.
                    earlyStop: false
                });
            }

            if (conflictAttempts.length > 0) {
                return result(
                    "conflict",
                    "contradictory-attempt-evidence"
                );
            }

            if (groups.length > 1) {
                return result(
                    "conflict",
                    "different-attempt-identities"
                );
            }

            if (
                excludedAttempts.length > 0 &&
                groups.length > 0
            ) {
                return result(
                    "conflict",
                    "compatible-and-excluded-evidence"
                );
            }

            // Preserve explicit filament-code evidence
            // even when an attempt has no supported identity.
            const contextualCodes = new Set();

            for (const record of records) {
                for (
                    const item of
                    record.identification.numeric.contextualCodes
                ) {
                    contextualCodes.add(item.code);
                }
            }

            if (contextualCodes.size > 1) {
                return result(
                    "conflict",
                    "different-contextual-attempt-codes"
                );
            }

            if (
                groups.length === 1 &&
                contextualCodes.size === 1
            ) {
                const contextualCode =
                    contextualCodes.values().next().value;

                const supportedCode =
                    groups[0].product.code;

                if (contextualCode !== supportedCode) {
                    return result(
                        "conflict",
                        "contextual-code-identity-conflict"
                    );
                }
            }

            if (groups.length === 0) {
                if (excludedAttempts.length > 0) {
                    return result(
                        "excluded",
                        "incompatible-product-evidence"
                    );
                }

                return result(
                    "insufficient",
                    records.length === 0
                        ? "no-completed-attempts"
                        : "no-supported-identity"
                );
            }

            const group =
                identities.values().next().value;

            const corroborated =
                group.corroborated.length > 0;

            const eligible = corroborated
                ? group.corroborated
                : group.tentative;

            // Confidence selects a representative
            // attempt only after identity agreement.
            // It does not establish identification.
            const selected = eligible.slice().sort(
                (a, b) =>
                    b.confidence - a.confidence ||
                    a.attempt - b.attempt
            )[0];

            return result(
                corroborated
                    ? "corroborated"
                    : "tentative",

                corroborated
                    ? "consistent-corroborated-identity"
                    : "consistent-tentative-identity",

                group.product,
                selected
            );
        }

        return Object.freeze({
            resolve,
            counts: engine.counts
        });
    }

    root.FMOCRAttemptResolution = Object.freeze({
        create,
        limits
    });

})(globalThis);
