"use strict";

(function (root) {
    function compare(localRows, cloudRows) {
        const inspector = root.FMFilamentAliasConflicts;
        const registry = root.FMFilamentColorAliases;

        if (
            !inspector ||
            typeof inspector.inspect !== "function" ||
            !registry ||
            !Array.isArray(registry.rules) ||
            typeof registry.findRule !== "function"
        ) {
            throw new Error(
                "Alias comparison components unavailable."
            );
        }

        const local = inspector.inspect(localRows);
        const cloud = inspector.inspect(cloudRows);

        const crossConflicts = [];

        function snapshot(row) {
            return Object.freeze({
                id: row.id,
                brand: row.brand,
                material: row.material,
                color: row.color,
                code: row.code
            });
        }

        function relatedRows(rows, rule) {
            return rows.filter(row =>
                registry.findRule({
                    brand: row.brand,
                    material: row.material,
                    color: row.color,
                    code: rule.code
                }) === rule
            );
        }

        for (const rule of registry.rules) {
            const localMatches =
                relatedRows(localRows, rule);

            const cloudMatches =
                relatedRows(cloudRows, rule);

            if (
                !localMatches.length ||
                !cloudMatches.length
            ) {
                continue;
            }

            const localIds = new Set(
                localMatches.map(row => row.id)
            );

            const cloudIds = new Set(
                cloudMatches.map(row => row.id)
            );

            const combinedIds = new Set([
                ...localIds,
                ...cloudIds
            ]);

            if (combinedIds.size <= 1) {
                continue;
            }

            crossConflicts.push(Object.freeze({
                reason: "cross-inventory-alias-records",
                rule: Object.freeze({
                    brand: rule.brand,
                    material: rule.material,
                    code: rule.code,
                    canonicalColor: rule.canonicalColor
                }),
                localRecordIds: Object.freeze(
                    [...localIds]
                ),
                cloudRecordIds: Object.freeze(
                    [...cloudIds]
                ),
                localRecords: Object.freeze(
                    localMatches.map(snapshot)
                ),
                cloudRecords: Object.freeze(
                    cloudMatches.map(snapshot)
                ),
                requiresUserVerification: true
            }));
        }

        const requiresReview =
            local.status === "conflict" ||
            cloud.status === "conflict" ||
            crossConflicts.length > 0;

        return Object.freeze({
            status: requiresReview
                ? "review-required"
                : "clear",
            local,
            cloud,
            crossConflictCount:
                crossConflicts.length,
            crossConflicts: Object.freeze(
                crossConflicts
            ),
            requiresUserVerification: requiresReview
        });
    }

    root.FMFilamentAliasComparison = Object.freeze({
        compare
    });

})(globalThis);
