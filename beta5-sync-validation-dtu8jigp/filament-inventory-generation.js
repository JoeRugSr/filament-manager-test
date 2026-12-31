"use strict";

(function (root) {
    const reasons = Object.freeze([
        "local-change",
        "undo",
        "backup-restore",
        "cloud-acceptance",
        "external-storage-change",
        "recovery-state-change",
        "save-failure",
        "unknown-change"
    ]);

    function create() {
        let generation = 0;
        let disabled = false;
        let lastReason = null;

        const issued = new WeakSet();

        function ensureAvailable() {
            if (disabled) {
                throw new Error(
                    "Inventory generation tracker unavailable."
                );
            }
        }

        function status() {
            return Object.freeze({
                generation,
                disabled,
                lastReason
            });
        }

        function advance(reason) {
            ensureAvailable();

            if (generation >= Number.MAX_SAFE_INTEGER) {
                disabled = true;

                throw new Error(
                    "Inventory generation exhausted."
                );
            }

            generation++;

            if (!reasons.includes(reason)) {
                lastReason = "unknown-change";

                throw new Error(
                    "Invalid inventory mutation reason."
                );
            }

            lastReason = reason;

            return status();
        }

        function requireUnlocked(recoveryLocked) {
            if (recoveryLocked !== false) {
                throw new Error(
                    "Local inventory recovery required."
                );
            }
        }

        function capture(recoveryLocked) {
            ensureAvailable();
            requireUnlocked(recoveryLocked);

            const token = Object.freeze({
                generation
            });

            issued.add(token);

            return token;
        }

        function assertCurrent(token, recoveryLocked) {
            ensureAvailable();
            requireUnlocked(recoveryLocked);

            if (
                !token ||
                typeof token !== "object" ||
                !issued.has(token)
            ) {
                throw new Error(
                    "Invalid inventory generation token."
                );
            }

            if (token.generation !== generation) {
                throw new Error(
                    "Inventory changed during operation; " +
                    "operation stopped."
                );
            }

            return true;
        }

        return Object.freeze({
            advance,
            capture,
            assertCurrent,
            status
        });
    }

    root.FMFilamentInventoryGeneration = Object.freeze({
        create,
        reasons
    });

})(globalThis);
