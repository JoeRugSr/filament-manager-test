"use strict";

globalThis.FMFilamentBaselineInspection = (() => {
    const pending =
        globalThis.FMFilamentPendingInspection;

    if (
        !pending ||
        typeof pending.key !== "function" ||
        !pending.limits ||
        !Number.isSafeInteger(
            pending.limits.maxRawLength
        ) ||
        pending.limits.maxRawLength <= 0
    ) {
        throw Error("Pending inspection dependency unavailable");
    }

    const limits = Object.freeze({
        maxRawLength: pending.limits.maxRawLength
    });

    function key(prefix, uid) {
        // Reuse existing account identifier validation.
        const pendingKey = pending.key(prefix, uid);
        const baselineKey = prefix + uid;

        if (baselineKey === pendingKey) {
            throw Error("Baseline storage key collision");
        }

        return baselineKey;
    }

    function validateDependencies(deps) {
        if (
            !deps ||
            typeof deps.validateCloud !== "function"
        ) {
            throw Error("Invalid baseline inspection dependencies");
        }
    }

    function freezeTree(root) {
        const stack = [root];

        while (stack.length) {
            const value = stack.pop();

            if (
                value &&
                typeof value === "object" &&
                !Object.isFrozen(value)
            ) {
                for (const child of Object.values(value)) {
                    if (
                        child &&
                        typeof child === "object"
                    ) {
                        stack.push(child);
                    }
                }

                Object.freeze(value);
            }
        }

        return root;
    }

    function result(status, reason, baseline = null) {
        return Object.freeze({
            status,
            reason,
            baseline,
            requiresRecoveryReview:
                status === "invalid" ||
                status === "inaccessible",
            eligibleForInitialSyncReview:
                status === "absent",
            authorizesCloudWrite: false,
            authorizesLocalReplacement: false,
            authorizesBaselineReplacement: false
        });
    }

    function inspect(raw, deps) {
        validateDependencies(deps);

        if (raw === null) {
            return result(
                "absent",
                "baseline-not-present"
            );
        }

        if (typeof raw !== "string") {
            return result(
                "invalid",
                "invalid-baseline-storage-type"
            );
        }

        if (!raw.length) {
            return result(
                "invalid",
                "empty-baseline-record"
            );
        }

        if (raw.length > limits.maxRawLength) {
            return result(
                "invalid",
                "baseline-record-too-large"
            );
        }

        let parsed;

        try {
            parsed = JSON.parse(raw);
        } catch {
            return result(
                "invalid",
                "malformed-baseline-json"
            );
        }

        try {
            deps.validateCloud(parsed);

            return result(
                "valid",
                "baseline-structure-verified",
                freezeTree(parsed)
            );
        } catch {
            return result(
                "invalid",
                "invalid-baseline-structure"
            );
        }
    }

    function read(storage, prefix, uid, deps) {
        validateDependencies(deps);

        if (
            !storage ||
            typeof storage.getItem !== "function"
        ) {
            throw Error("Invalid baseline storage dependency");
        }

        const storageKey = key(prefix, uid);

        let raw;

        try {
            raw = storage.getItem(storageKey);
        } catch {
            return result(
                "inaccessible",
                "baseline-storage-read-failed"
            );
        }

        return inspect(raw, deps);
    }

    return Object.freeze({
        key,
        inspect,
        read,
        limits
    });
})();
