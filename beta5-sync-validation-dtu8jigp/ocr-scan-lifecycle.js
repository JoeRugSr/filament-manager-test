(function (global) {
    "use strict";

    function create() {
        let current = null;

        function invalidate() {
            current = null;
        }

        function begin() {
            const token = Object.freeze({});
            current = token;
            return token;
        }

        function isCurrent(token) {
            return current !== null &&
                token === current;
        }

        function finish(token) {
            if (!isCurrent(token)) {
                return false;
            }

            invalidate();
            return true;
        }

        function decision(action, reason, product = null) {
            return Object.freeze({
                action,
                reason,
                product,
                requiresUserVerification: true
            });
        }

        function evaluate(token, recognition) {
            if (!isCurrent(token)) {
                return decision(
                    "ignore",
                    "stale-recognition-session"
                );
            }

            if (
                !recognition ||
                typeof recognition !== "object"
            ) {
                return decision(
                    "manual",
                    "invalid-recognition-result"
                );
            }

            // A deadline result may contain earlier
            // evidence, but must not populate fields.
            if (
                recognition.deadlineReached === true ||
                recognition.reason === "deadline"
            ) {
                return decision(
                    "manual",
                    "recognition-deadline"
                );
            }

            if (
                recognition.deadlineReached !== false ||
                ![
                    "corroborated-match",
                    "attempts-exhausted"
                ].includes(recognition.reason)
            ) {
                return decision(
                    "manual",
                    "unverified-recognition-completion"
                );
            }

            const identity = recognition.identification;

            if (
                !identity ||
                identity.requiresUserVerification !== true ||
                ![
                    "corroborated",
                    "tentative"
                ].includes(identity.classification)
            ) {
                return decision(
                    "manual",
                    "no-supported-product"
                );
            }

            const source = identity.product;

            if (
                !source ||
                typeof source !== "object"
            ) {
                return decision(
                    "manual",
                    "invalid-product"
                );
            }

            const product = {};

            for (const field of [
                "brand",
                "material",
                "color",
                "code"
            ]) {
                const value = source[field];

                if (
                    typeof value !== "string" ||
                    value.length > 128 ||
                    /[\p{Cc}\p{Cf}\p{Cs}]/u.test(value) ||
                    (field !== "code" && !value.trim())
                ) {
                    return decision(
                        "manual",
                        "invalid-product-field"
                    );
                }

                product[field] = value;
            }

            Object.freeze(product);

            if (identity.classification === "tentative") {
                return decision(
                    "review",
                    "tentative-product",
                    product
                );
            }

            return decision(
                "populate",
                "corroborated-product",
                product
            );
        }

        return Object.freeze({
            begin,
            invalidate,
            isCurrent,
            finish,
            evaluate
        });
    }

    Object.defineProperty(
        global,
        "FMOCRScanLifecycle",
        {
            value: Object.freeze({ create }),
            writable: false,
            configurable: false,
            enumerable: true
        }
    );
})(globalThis);
