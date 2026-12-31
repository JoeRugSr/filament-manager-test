"use strict";

(function (root) {
    function normalize(value) {
        return value.trim().toLowerCase();
    }

    function sameIdentity(a, b) {
        return ["brand", "material", "color"].every(
            key => normalize(a[key]) === normalize(b[key])
        );
    }

    function validateProduct(product) {
        if (
            !product ||
            typeof product !== "object" ||
            Array.isArray(product) ||
            !["brand", "material", "color", "code"].every(
                key => typeof product[key] === "string"
            )
        ) {
            throw new TypeError("Invalid inventory product.");
        }
    }

    function resolve(rows, incoming, excludedId = null) {
        const registry = root.FMFilamentColorAliases;

        if (!registry) {
            throw new Error("Color alias registry unavailable.");
        }

        if (!Array.isArray(rows) || rows.length > 2000) {
            throw new TypeError("Invalid inventory collection.");
        }

        validateProduct(incoming);

        const rule = registry.findRule(incoming);

        const matches = [];
        const conflicts = [];

        function relatedRule(row, candidateRule) {
            return registry.findRule({
                brand: row.brand,
                material: row.material,
                color: row.color,
                code: candidateRule.code
            }) === candidateRule;
        }

        for (const row of rows) {
            validateProduct(row);

            if (typeof row.id !== "string" || !row.id) {
                throw new TypeError("Invalid inventory record ID.");
            }

            if (row.id === excludedId) {
                continue;
            }

            const exact = sameIdentity(row, incoming);

            const equivalent =
                registry.equivalent(row, incoming);

            const related = registry.rules.some(
                candidateRule =>
                    relatedRule(row, candidateRule) &&
                    relatedRule(incoming, candidateRule)
            );

            if (exact || equivalent) {
                if (
                    row.code.trim() &&
                    incoming.code.trim() &&
                    row.code.trim() !== incoming.code.trim()
                ) {
                    conflicts.push(row.id);
                } else {
                    matches.push(row.id);
                }

            } else if (related) {
                conflicts.push(row.id);
            }
        }

        const requiresRegisteredCode =
            registry.rules.some(
                candidateRule =>
                    relatedRule(incoming, candidateRule)
            );

        let status;
        let reason;

        if (requiresRegisteredCode && !rule) {
            status = "conflict";
            reason = "registered-code-required";

        } else if (conflicts.length) {
            status = "conflict";
            reason = "unresolved-product-code";

        } else if (matches.length > 1) {
            status = "conflict";
            reason = "multiple-inventory-matches";

        } else if (matches.length === 1) {
            status = "existing";
            reason = "unique-inventory-match";

        } else {
            status = "new";
            reason = "no-inventory-match";
        }

        const product = Object.freeze({
            brand: incoming.brand,
            material: incoming.material,
            color: rule
                ? rule.canonicalColor
                : incoming.color,
            code: incoming.code
        });

        return Object.freeze({
            status,
            reason,
            rowId: status === "existing"
                ? matches[0]
                : null,
            matchingIds: Object.freeze(matches),
            conflictingIds: Object.freeze(conflicts),
            product,
            requiresUserVerification: true
        });
    }

    root.FMFilamentInventoryMatching = Object.freeze({
        resolve
    });

})(globalThis);
