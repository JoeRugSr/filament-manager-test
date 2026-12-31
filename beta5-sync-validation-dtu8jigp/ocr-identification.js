"use strict";

(function (root) {
    function create(catalog, inventory) {
        const extraction =
            root.FMOCRCodeExtractionHardened;

        const matching =
            root.FMOCRCatalogMatching;

        const textual =
            root.FMOCRProductEvidence;

        if (!extraction || !matching || !textual) {
            throw new Error(
                "Identification dependencies unavailable."
            );
        }

        const index = matching.create(
            catalog, inventory
        );

        const evidenceIndex = textual.create(
            catalog, inventory
        );

        function identify(text) {
            const numeric = extraction.extract(text);
            const observed = evidenceIndex.inspect(text);

            function result(
                classification,
                reason,
                product = null,
                evidence = null,
                sources = []
            ) {
                return Object.freeze({
                    classification,
                    reason,
                    product,
                    evidence,
                    numeric,
                    observed,
                    sources: Object.freeze(
                        Array.from(sources)
                    ),
                    requiresUserVerification: true
                });
            }

            function evaluateCandidate(
                lookup, codeType
            ) {
                if (lookup.status === "conflict") {
                    return result(
                        "conflict",
                        lookup.reason
                    );
                }

                if (lookup.status === "excluded") {
                    return result(
                        "excluded",
                        lookup.reason
                    );
                }

                if (lookup.status !== "candidate") {
                    return result(
                        "insufficient",
                        "unknown-product"
                    );
                }

                const product = lookup.product;

                const evidence =
                    evidenceIndex.evaluate(
                        text, product
                    );

                if (evidence.conflict) {
                    return result(
                        "conflict",
                        "contradictory-text",
                        null,
                        evidence
                    );
                }

                const matches = evidence.matches;

                if (codeType === "contextual") {
                    if (
                        matches.material ||
                        matches.color
                    ) {
                        return result(
                            "corroborated",
                            "contextual-code-with-text",
                            product,
                            evidence,
                            lookup.sources
                        );
                    }

                    return result(
                        "tentative",
                        "contextual-code-only",
                        product,
                        evidence,
                        lookup.sources
                    );
                }

                if (codeType === "standalone") {
                    if (
                        evidence.fullMatch ||
                        (
                            matches.material &&
                            matches.color
                        )
                    ) {
                        return result(
                            "corroborated",
                            "standalone-code-with-text",
                            product,
                            evidence,
                            lookup.sources
                        );
                    }

                    return result(
                        "insufficient",
                        "uncorroborated-standalone-code",
                        null,
                        evidence
                    );
                }

                if (evidence.fullMatch) {
                    return result(
                        "corroborated",
                        "complete-textual-identity",
                        product,
                        evidence,
                        lookup.sources
                    );
                }

                return result(
                    "insufficient",
                    "incomplete-textual-identity",
                    null,
                    evidence
                );
            }

            // Do not select one code from conflicting
            // numeric evidence merely because it exists
            // in the catalog.
            if (
                numeric.contextualConflict ||
                numeric.numericConflict
            ) {
                return result(
                    "conflict",
                    "multiple-numeric-codes"
                );
            }

            const selectedCode =
                numeric.contextualCodes.length === 1
                    ? numeric.contextualCodes[0].code
                    : numeric.standaloneCodes.length === 1
                        ? numeric.standaloneCodes[0].code
                        : null;

            const registry = root.FMFilamentColorAliases;

            if (!registry) {
                throw new Error(
                    "Color alias registry unavailable."
                );
            }

            let equivalentColors = false;

            if (
                observed.colors.length > 1 &&
                selectedCode !== null
            ) {
                const lookup = index.lookupCode(selectedCode);

                if (lookup.status === "candidate") {
                    const accepted = registry.acceptedColors(
                        lookup.product
                    ).map(value =>
                        value.normalize("NFC")
                            .toLowerCase()
                            .replace(/\s+/gu, " ")
                            .trim()
                    );

                    equivalentColors =
                        accepted.length > 1 &&
                        observed.colors.every(
                            value => accepted.includes(value)
                        );
                }
            }

            if (
                observed.brands.length > 1 ||
                observed.materials.length > 1 ||
                (
                    observed.colors.length > 1 &&
                    !equivalentColors
                )
            ) {
                return result(
                    "conflict",
                    "multiple-textual-identities"
                );
            }

            if (numeric.contextualCodes.length === 1) {
                return evaluateCandidate(
                    index.lookupCode(
                        numeric.contextualCodes[0].code
                    ),
                    "contextual"
                );
            }

            if (numeric.standaloneCodes.length === 1) {
                return evaluateCandidate(
                    index.lookupCode(
                        numeric.standaloneCodes[0].code
                    ),
                    "standalone"
                );
            }

            // Without a code, require one explicit
            // manufacturer, material and color.
            if (
                observed.brands.length === 1 &&
                observed.materials.length === 1 &&
                observed.colors.length === 1
            ) {
                return evaluateCandidate(
                    index.lookupIdentity(
                        observed.brands[0],
                        observed.materials[0],
                        observed.colors[0]
                    ),
                    "identity"
                );
            }

            return result(
                "insufficient",
                "incomplete-identification-evidence"
            );
        }

        return Object.freeze({
            identify,
            counts: index.counts
        });
    }

    root.FMOCRIdentification = Object.freeze({
        create
    });

})(globalThis);
