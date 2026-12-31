"use strict";

globalThis.FMFilamentPendingInspection = (() => {
    const MAX_RAW_LENGTH = 32 * 1024 * 1024;

    function validUid(uid) {
        return typeof uid === "string" &&
            uid.length > 0 &&
            uid.length <= 128 &&
            uid === uid.trim() &&
            !/[\p{Cc}\p{Cf}\p{Cs}]/u.test(uid);
    }

    function key(prefix, uid) {
        if (
            typeof prefix !== "string" ||
            !prefix.length ||
            prefix.length > 256 ||
            /[\p{Cc}\p{Cf}\p{Cs}]/u.test(prefix) ||
            !validUid(uid)
        ) {
            throw Error("Invalid pending storage identity");
        }

        return prefix + uid + "-pending";
    }

    function dependencies(deps) {
        if (
            !deps ||
            typeof deps.validateState !== "function" ||
            typeof deps.validateCloud !== "function"
        ) {
            throw Error("Missing pending validation dependencies");
        }
    }

    function result(status, reason, pending = null) {
        return Object.freeze({
            status,
            reason,
            pending,
            requiresRecoveryReview:
                status !== "absent" && status !== "valid",
            authorizesCloudWrite: false,
            authorizesLocalReplacement: false,
            authorizesPendingRemoval: false
        });
    }

    function freezeTree(value) {
        const stack = [value];

        while (stack.length) {
            const current = stack.pop();

            if (
                current &&
                typeof current === "object" &&
                !Object.isFrozen(current)
            ) {
                Object.freeze(current);

                for (const child of Object.values(current)) {
                    if (child && typeof child === "object") {
                        stack.push(child);
                    }
                }
            }
        }

        return value;
    }

    function inspect(raw, deps) {
        dependencies(deps);

        if (raw === null) {
            return result("absent", "no-pending-record");
        }

        if (typeof raw !== "string") {
            return result("invalid", "invalid-storage-value");
        }

        if (raw.length > MAX_RAW_LENGTH) {
            return result("invalid", "pending-record-too-large");
        }

        let pending;

        try {
            pending = JSON.parse(raw);
        } catch {
            return result("invalid", "malformed-pending-json");
        }

        if (
            !pending ||
            typeof pending !== "object" ||
            Array.isArray(pending)
        ) {
            return result("invalid", "invalid-pending-envelope");
        }

        const fields = Object.keys(pending).sort();

        if (
            fields.length !== 3 ||
            fields[0] !== "local" ||
            fields[1] !== "payload" ||
            fields[2] !== "previous"
        ) {
            return result("invalid", "invalid-pending-fields");
        }

        try {
            deps.validateState(pending.local);
        } catch {
            return result("invalid", "invalid-pending-local");
        }

        try {
            deps.validateCloud(pending.payload);
        } catch {
            return result("invalid", "invalid-pending-payload");
        }

        if (pending.previous !== null) {
            try {
                deps.validateCloud(pending.previous);
            } catch {
                return result("invalid", "invalid-pending-previous");
            }
        }

        return result(
            "valid",
            "pending-structure-verified",
            freezeTree(pending)
        );
    }

    function read(storage, prefix, uid, deps) {
        dependencies(deps);

        const storageKey = key(prefix, uid);

        let raw;

        try {
            if (
                !storage ||
                typeof storage.getItem !== "function"
            ) {
                throw Error("Storage unavailable");
            }

            raw = storage.getItem(storageKey);
        } catch {
            return result(
                "unavailable",
                "pending-storage-read-failed"
            );
        }

        return inspect(raw, deps);
    }

    return Object.freeze({
        key,
        inspect,
        read,
        limits: Object.freeze({
            maxRawLength: MAX_RAW_LENGTH
        })
    });
})();
