"use strict";

(function (root) {
    function validUid(uid) {
        return typeof uid === "string" &&
            uid.length > 0 &&
            uid.length <= 128 &&
            uid === uid.trim() &&
            !/[\p{Cc}\p{Cf}\p{Cs}]/u.test(uid);
    }

    function create() {
        let generation = 0;
        let activeUid = null;
        let initialized = false;
        let disabled = false;

        const issued = new WeakSet();

        function ensureAvailable() {
            if (disabled) {
                throw new Error(
                    "Authentication session tracker unavailable."
                );
            }
        }

        function advance() {
            ensureAvailable();

            if (generation >= Number.MAX_SAFE_INTEGER) {
                disabled = true;
                activeUid = null;

                throw new Error(
                    "Authentication session generation exhausted."
                );
            }

            generation++;
        }

        function status() {
            return Object.freeze({
                initialized,
                generation,
                activeUid,
                disabled
            });
        }

        function observe(uid) {
            advance();

            if (uid !== null && !validUid(uid)) {
                initialized = false;
                activeUid = null;

                throw new Error(
                    "Invalid authentication account."
                );
            }

            initialized = true;
            activeUid = uid;

            return status();
        }

        function invalidate() {
            advance();

            initialized = false;
            activeUid = null;

            return status();
        }

        function capture(expectedUid, authUid) {
            ensureAvailable();

            if (
                !initialized ||
                !validUid(expectedUid) ||
                activeUid !== expectedUid ||
                authUid !== expectedUid
            ) {
                throw new Error(
                    "Active authentication session not verified."
                );
            }

            const token = Object.freeze({
                uid: activeUid,
                generation
            });

            issued.add(token);

            return token;
        }

        function assertCurrent(token, currentUid, authUid) {
            ensureAvailable();

            if (
                !token ||
                typeof token !== "object" ||
                !issued.has(token)
            ) {
                throw new Error(
                    "Invalid authentication session token."
                );
            }

            if (
                !initialized ||
                activeUid === null ||
                token.generation !== generation ||
                token.uid !== activeUid ||
                currentUid !== activeUid ||
                authUid !== activeUid
            ) {
                throw new Error(
                    "Authentication session changed; operation stopped."
                );
            }

            return true;
        }

        return Object.freeze({
            observe,
            invalidate,
            capture,
            assertCurrent,
            status
        });
    }

    root.FMFilamentAuthSession = Object.freeze({
        create
    });

})(globalThis);
