"use strict";

(function (root) {
    const limits = Object.freeze({
        maxRows: 2000,
        maxIdentityLength: 160,
        maxCodeLength: 80,
        maxIdLength: 128
    });

    function validateRows(rows) {
        if (
            !Array.isArray(rows) ||
            rows.length > limits.maxRows
        ) {
            throw new TypeError(
                "Invalid inventory collection."
            );
        }

        const ids = new Set();

        for (const row of rows) {
            if (
                !row ||
                typeof row !== "object" ||
                Array.isArray(row) ||
                typeof row.id !== "string" ||
                !row.id.trim() ||
                row.id.length > limits.maxIdLength ||
                ids.has(row.id)
            ) {
                throw new TypeError(
                    "Invalid inventory record ID."
                );
            }

            for (const key of [
                "brand", "material", "color"
            ]) {
                if (
                    typeof row[key] !== "string" ||
                    !row[key].trim() ||
                    row[key].length >
                        limits.maxIdentityLength
                ) {
                    throw new TypeError(
                        "Invalid inventory identity."
                    );
                }
            }

            if (
                typeof row.code !== "string" ||
                row.code.length > limits.maxCodeLength
            ) {
                throw new TypeError(
                    "Invalid inventory filament code."
                );
            }

            ids.add(row.id);
        }
    }

    function snapshot(row) {
        return Object.freeze({
            id: row.id,
            brand: row.brand,
            material: row.material,
            color: row.color,
            code: row.code
        });
    }

    function ruleSnapshot(rule) {
        return Object.freeze({
            brand: rule.brand,
            material: rule.material,
            code: rule.code,
            canonicalColor: rule.canonicalColor
        });
    }


    // Detection only: never use these values to authorize
    // matching, canonicalization or inventory modification.
    function detectionIdentity(value) {
        return value
            .normalize("NFKC")
            .replace(/[\p{Cc}\p{Cf}\p{Cs}\p{Default_Ignorable_Code_Point}]/gu, "")
            .toLowerCase()
            .replace(/\s+/gu, " ")
            .trim();
    }

    function detectionCode(value) {
        return value
            .normalize("NFKC")
            .replace(/[\p{Cc}\p{Cf}\p{Cs}\p{Default_Ignorable_Code_Point}]/gu, "")
            .trim();
    }

    function suspiciousIdentity(row, rule) {
        const brandMatches =
            detectionIdentity(row.brand) ===
            detectionIdentity(rule.brand);

        const materialMatches =
            detectionIdentity(row.material) ===
            detectionIdentity(rule.material);

        if (!brandMatches || !materialMatches) {
            return false;
        }

        const color = detectionIdentity(row.color);

        const colorMatches = [
            rule.canonicalColor,
            ...rule.aliases
        ].some(value =>
            detectionIdentity(value) === color
        );

        const codeMatches =
            detectionCode(row.code) === rule.code;

        return colorMatches || codeMatches;
    }

    function inspect(rows) {
        const registry = root.FMFilamentColorAliases;

        if (
            !registry ||
            !Array.isArray(registry.rules) ||
            typeof registry.findRule !== "function"
        ) {
            throw new Error(
                "Color alias registry unavailable."
            );
        }

        validateRows(rows);

        const findings = [];
        const affectedIds = new Set();
        const groups = new Map();

        function addFinding(reason, rule, records) {
            const recordIds = records.map(row => row.id);

            for (const id of recordIds) {
                affectedIds.add(id);
            }

            findings.push(Object.freeze({
                reason,
                rule: ruleSnapshot(rule),
                recordIds: Object.freeze(recordIds),
                records: Object.freeze(
                    records.map(snapshot)
                ),
                requiresUserVerification: true
            }));
        }

        for (const row of rows) {
            for (const rule of registry.rules) {
                const related = registry.findRule({
                    brand: row.brand,
                    material: row.material,
                    color: row.color,
                    code: rule.code
                }) === rule;

                if (!related) {
                    if (suspiciousIdentity(row, rule)) {
                        addFinding(
                            "suspicious-registered-identity",
                            rule,
                            [row]
                        );
                    }

                    continue;
                }

                if (!groups.has(rule)) {
                    groups.set(rule, []);
                }

                groups.get(rule).push(row);

                if (registry.findRule(row) !== rule) {
                    addFinding(
                        row.code.trim()
                            ? "incorrect-registered-code"
                            : "missing-registered-code",
                        rule,
                        [row]
                    );
                }
            }
        }

        for (const [rule, records] of groups) {
            if (records.length > 1) {
                addFinding(
                    "multiple-alias-records",
                    rule,
                    records
                );
            }
        }

        return Object.freeze({
            status: findings.length
                ? "conflict"
                : "clear",
            rowCount: rows.length,
            conflictCount: findings.length,
            affectedRecordCount: affectedIds.size,
            affectedRecordIds: Object.freeze(
                [...affectedIds]
            ),
            findings: Object.freeze(findings),
            requiresUserVerification:
                findings.length > 0
        });
    }

    root.FMFilamentAliasConflicts = Object.freeze({
        inspect,
        limits
    });

})(globalThis);
