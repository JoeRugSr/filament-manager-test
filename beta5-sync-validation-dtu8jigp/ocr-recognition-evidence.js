(function () {
    "use strict";

    const LIMITS = Object.freeze({
        maxTextBytes: 65536,
        maxFieldLength: 128,
        minimumEarlyStopConfidence: 50
    });

    function normalize(value) {
        return value
            .toLowerCase()
            .replace(/\s+/g, " ")
            .trim();
    }

    function containsField(text, value) {
        const normalized = normalize(value);

        if (!normalized) return false;

        const escaped = normalized.replace(
            /[.*+?^${}()|[\]\\]/g,
            "\\$&"
        );

        return new RegExp(
            "(?:^|[^a-z0-9])" +
            escaped +
            "(?:$|[^a-z0-9+])"
        ).test(text);
    }

    function validateResult(result) {
        if (
            !result ||
            typeof result !== "object" ||
            typeof result.text !== "string" ||
            result.text.length > LIMITS.maxTextBytes ||
            !Number.isInteger(result.confidence) ||
            result.confidence < 0 ||
            result.confidence > 100
        ) {
            throw new TypeError(
                "Invalid recognition result."
            );
        }

        if (
            new TextEncoder().encode(result.text)
                .byteLength > LIMITS.maxTextBytes
        ) {
            throw new RangeError(
                "Recognition text exceeds limit."
            );
        }
    }

    function validateMatch(match) {
        if (match === null) return null;

        if (
            !match ||
            typeof match !== "object"
        ) {
            throw new TypeError(
                "Invalid filament match."
            );
        }

        const snapshot = {};

        for (const key of [
            "brand", "material", "color", "code"
        ]) {
            const value = match[key];

            if (
                typeof value !== "string" ||
                value.length > LIMITS.maxFieldLength ||
                (key !== "code" && !value.trim())
            ) {
                throw new TypeError(
                    "Invalid filament match field."
                );
            }

            snapshot[key] = value.trim();
        }

        return Object.freeze(snapshot);
    }

    function evaluate(result, match = null) {
        validateResult(result);

        const identified = validateMatch(match);
        const text = normalize(result.text);

        const tokens = new Set(
            result.text.match(
                /(?<![A-Za-z0-9])\d{5}(?![A-Za-z0-9])/g
            ) || []
        );

        const materialPresent =
            /\b(?:pla|petg|abs|asa|tpu|pa|pc|pva|hips)\b/i
                .test(text);

        const manufacturerPresent =
            /\b(?:bambu|sunlu)\b/i.test(text);

        const evidence = Object.freeze({
            code: Boolean(
                identified &&
                /^\d{5}$/.test(identified.code) &&
                tokens.has(identified.code)
            ),
            brand: Boolean(
                identified &&
                (
                    containsField(
                        text,
                        identified.brand
                    ) ||
                    (
                        normalize(identified.brand) ===
                            "bambu lab" &&
                        containsField(text, "bambu")
                    )
                )
            ),
            material: Boolean(
                identified &&
                containsField(
                    text,
                    identified.material
                )
            ),
            color: Boolean(
                identified &&
                containsField(
                    text,
                    identified.color
                )
            )
        });

        const conflictingCodes =
            tokens.size > 1;

        const conflictingManufacturer =
            Boolean(
                identified &&
                (
                    (
                        normalize(identified.brand) ===
                            "bambu lab" &&
                        /\bsunlu\b/i.test(text)
                    ) ||
                    (
                        normalize(identified.brand) ===
                            "sunlu" &&
                        /\bbambu\b/i.test(text)
                    )
                )
            );

        const corroboratedCode =
            evidence.code &&
            (evidence.material || evidence.color);

        const corroboratedDescription =
            evidence.brand &&
            evidence.material &&
            evidence.color;

        const earlyStop = Boolean(
            identified &&
            !conflictingCodes &&
            !conflictingManufacturer &&
            result.confidence >=
                LIMITS.minimumEarlyStopConfidence &&
            (
                corroboratedCode ||
                corroboratedDescription
            )
        );

        let classification = "unrecognized";

        if (!text) {
            classification = "empty";
        } else if (
            conflictingCodes ||
            conflictingManufacturer
        ) {
            classification = "ambiguous";
        } else if (earlyStop) {
            classification = "corroborated-match";
        } else if (identified) {
            classification = "match-needs-review";
        } else if (
            materialPresent ||
            manufacturerPresent ||
            tokens.size > 0
        ) {
            classification = "partial";
        }

        return Object.freeze({
            classification,
            confidence: result.confidence,
            match: identified,
            evidence,
            codeTokens: Object.freeze([...tokens]),
            materialPresent,
            manufacturerPresent,
            conflictingCodes,
            conflictingManufacturer,
            earlyStop,
            requiresUserVerification: true
        });
    }

    Object.defineProperty(
        globalThis,
        "FMOCRRecognitionEvidence",
        {
            value: Object.freeze({
                evaluate,
                limits: LIMITS
            }),
            writable: false,
            configurable: false,
            enumerable: false
        }
    );
})();
