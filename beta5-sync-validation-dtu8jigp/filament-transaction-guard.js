"use strict";

(function (root) {
    function reject(message) {
        throw new Error(message);
    }

    function validUid(uid) {
        return typeof uid === "string" &&
            uid.trim().length > 0 &&
            uid.length <= 128;
    }

    function dependencies(deps) {
        const policy = root.FMFilamentAliasSyncPolicy;

        if (
            !deps ||
            typeof deps.validateState !== "function" ||
            typeof deps.validateCloud !== "function" ||
            typeof deps.same !== "function" ||
            !policy ||
            typeof policy.inspectCandidate !== "function"
        ) {
            reject("Transaction safeguards unavailable.");
        }

        return policy;
    }

    function equal(left, right, deps) {
        const result = deps.same(left, right);

        if (typeof result !== "boolean") {
            reject("Invalid inventory equality result.");
        }

        return result;
    }

    function result(action) {
        return Object.freeze({
            action,
            performsCloudWrite: false,
            performsLocalReplacement: false
        });
    }

    function assertContinuity(input, deps) {
        dependencies(deps);

        if (
            !input ||
            !validUid(input.expectedUid) ||
            input.currentUid !== input.expectedUid
        ) {
            reject("Account changed; operation stopped.");
        }

        if (
            typeof input.recoveryLocked !== "boolean" ||
            input.recoveryLocked
        ) {
            reject("Local inventory recovery required.");
        }

        deps.validateState(input.expectedLocal);
        deps.validateState(input.currentLocal);

        if (!equal(
            input.expectedLocal,
            input.currentLocal,
            deps
        )) {
            reject("Local inventory changed; operation stopped.");
        }

        return result("continuity-verified");
    }

    function assertCandidate(state, deps) {
        const policy = dependencies(deps);

        deps.validateState(state);

        const inspection =
            policy.inspectCandidate(state.rows);

        if (
            !inspection ||
            inspection.status !== "clear" ||
            inspection.requiresUserVerification !== false
        ) {
            reject("Inventory identity review required.");
        }

        return result("candidate-verified");
    }

    function validateNullableCloud(value, deps) {
        if (value !== null) {
            deps.validateCloud(value);
        }
    }

    function inspectPending(input, deps) {
        assertContinuity(input, deps);

        const pending = input.pending;

        if (
            !pending ||
            typeof pending !== "object" ||
            Array.isArray(pending)
        ) {
            reject("Invalid pending write.");
        }

        deps.validateState(pending.local);
        deps.validateCloud(pending.payload);

        validateNullableCloud(pending.previous, deps);
        validateNullableCloud(input.actualCloud, deps);

        if (!equal(
            pending.local,
            input.expectedLocal,
            deps
        )) {
            reject("Pending local snapshot differs.");
        }

        const actual = input.actualCloud;
        const payload = pending.payload;
        const previous = pending.previous;

        // Determine whether a write was already applied
        // before considering any retransmission.
        if (
            actual !== null &&
            actual.appliedIds.includes(payload.writeId)
        ) {
            if (!equal(actual, payload, deps)) {
                reject(
                    "Cloud advanced after pending write; " +
                    "recovery review required."
                );
            }

            assertCandidate(payload.state, deps);

            return result("already-committed");
        }

        if (!equal(actual, previous, deps)) {
            reject(
                "Cloud changed; pending write outcome uncertain."
            );
        }

        const expectedRevision =
            previous === null ? 1 : previous.rev + 1;

        if (
            !Number.isSafeInteger(expectedRevision) ||
            payload.rev !== expectedRevision
        ) {
            reject("Invalid pending write revision.");
        }

        const priorIds =
            previous === null ? [] : previous.appliedIds;

        if (priorIds.includes(payload.writeId)) {
            reject("Pending write identifier already used.");
        }

        const expectedIds = [
            ...priorIds,
            payload.writeId
        ].slice(-100);

        if (!equal(
            payload.appliedIds,
            expectedIds,
            deps
        )) {
            reject("Invalid pending write history.");
        }

        assertCandidate(payload.state, deps);

        return result("write-candidate-verified");
    }

    function assertAcceptance(input, deps) {
        assertContinuity(input, deps);

        deps.validateCloud(input.expectedCloud);
        deps.validateCloud(input.verifiedCloud);

        if (!equal(
            input.expectedCloud,
            input.verifiedCloud,
            deps
        )) {
            reject("Cloud verification mismatch.");
        }

        if (
            typeof input.automatic !== "boolean" ||
            typeof input.dialogOpen !== "boolean"
        ) {
            reject("Invalid acceptance context.");
        }

        if (input.automatic && input.dialogOpen) {
            reject("Dialog open; local replacement stopped.");
        }

        assertCandidate(input.verifiedCloud.state, deps);

        return result("acceptance-candidate-verified");
    }

    root.FMFilamentTransactionGuard = Object.freeze({
        assertContinuity,
        assertCandidate,
        inspectPending,
        assertAcceptance
    });

})(globalThis);
