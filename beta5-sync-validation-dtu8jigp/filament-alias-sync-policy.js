"use strict";

(function (root) {
    function assess(
        localRows,
        cloudRows,
        context
    ) {
        const inspector =
            root.FMFilamentAliasConflicts;

        const comparison =
            root.FMFilamentAliasComparison;

        if (
            !inspector ||
            typeof inspector.inspect !== "function" ||
            !comparison ||
            typeof comparison.compare !== "function"
        ) {
            throw new Error(
                "Alias synchronization safeguards unavailable."
            );
        }

        if (
            !context ||
            typeof context !== "object" ||
            typeof context.hasBaseline !== "boolean" ||
            typeof context.localUnchanged !== "boolean" ||
            typeof context.cloudUnchanged !== "boolean" ||
            typeof context.inventoriesEqual !== "boolean"
        ) {
            throw new TypeError(
                "Invalid synchronization context."
            );
        }

        const {
            hasBaseline,
            localUnchanged,
            cloudUnchanged,
            inventoriesEqual
        } = context;

        if (
            !hasBaseline &&
            (localUnchanged || cloudUnchanged)
        ) {
            throw new TypeError(
                "Baseline comparison unavailable."
            );
        }

        if (
            hasBaseline &&
            localUnchanged &&
            cloudUnchanged &&
            !inventoriesEqual
        ) {
            throw new TypeError(
                "Inconsistent synchronization context."
            );
        }

        const assessment = comparison.compare(
            localRows,
            cloudRows
        );

        function decision(action, reason) {
            return Object.freeze({
                action,
                reason,
                assessment,
                requiresUserVerification:
                    action === "review",
                authorizesCloudWrite: false,
                authorizesLocalReplacement: false
            });
        }

        if (
            assessment.local.status !== "clear" ||
            assessment.cloud.status !== "clear"
        ) {
            return decision(
                "review",
                "ambiguous-inventory"
            );
        }

        if (inventoriesEqual) {
            if (assessment.crossConflictCount > 0) {
                return decision(
                    "review",
                    "inconsistent-inventory-comparison"
                );
            }

            return decision(
                "unchanged",
                "inventories-equal"
            );
        }

        if (!hasBaseline) {
            if (assessment.crossConflictCount > 0) {
                return decision(
                    "review",
                    "cross-record-conflict-no-baseline"
                );
            }

            return decision(
                "manual-baseline",
                "baseline-confirmation-required"
            );
        }

        if (localUnchanged) {
            return decision(
                "download-candidate",
                "only-cloud-changed"
            );
        }

        if (cloudUnchanged) {
            return decision(
                "upload-candidate",
                "only-local-changed"
            );
        }

        if (assessment.crossConflictCount > 0) {
            return decision(
                "review",
                "cross-record-conflict-both-changed"
            );
        }

        return decision(
            "merge-candidate",
            "existing-three-way-merge-required"
        );
    }

    function inspectCandidate(rows) {
        const inspector =
            root.FMFilamentAliasConflicts;

        if (
            !inspector ||
            typeof inspector.inspect !== "function"
        ) {
            throw new Error(
                "Alias conflict inspector unavailable."
            );
        }

        const assessment = inspector.inspect(rows);

        return Object.freeze({
            status: assessment.status === "clear"
                ? "clear"
                : "review-required",
            assessment,
            requiresUserVerification:
                assessment.status !== "clear",
            authorizesCloudWrite: false,
            authorizesLocalReplacement: false
        });
    }

    root.FMFilamentAliasSyncPolicy = Object.freeze({
        assess,
        inspectCandidate
    });

})(globalThis);
