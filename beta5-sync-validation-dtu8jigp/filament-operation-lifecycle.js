"use strict";

(function (root) {
    function create(deps) {
        if (
            !deps ||
            typeof deps.validateState !== "function" ||
            typeof deps.validateCloud !== "function" ||
            typeof deps.same !== "function"
        ) {
            throw new Error(
                "Operation lifecycle dependencies unavailable."
            );
        }

        const guard = root.FMFilamentTransactionGuard;
        const authFactory = root.FMFilamentAuthSession;
        const inventoryFactory =
            root.FMFilamentInventoryGeneration;

        if (
            !guard ||
            typeof guard.assertContinuity !== "function" ||
            typeof guard.assertCandidate !== "function" ||
            typeof guard.inspectPending !== "function" ||
            typeof guard.assertAcceptance !== "function" ||
            !authFactory ||
            typeof authFactory.create !== "function" ||
            !inventoryFactory ||
            typeof inventoryFactory.create !== "function"
        ) {
            throw new Error(
                "Operation lifecycle safeguards unavailable."
            );
        }

        const validation = Object.freeze({
            validateState: deps.validateState,
            validateCloud: deps.validateCloud,
            same: deps.same
        });

        const auth = authFactory.create();
        const inventory = inventoryFactory.create();

        const contexts = new WeakMap();

        function requireInput(input) {
            if (
                !input ||
                typeof input !== "object" ||
                Array.isArray(input)
            ) {
                throw new Error(
                    "Invalid operation lifecycle input."
                );
            }
        }

        function capture(input) {
            requireInput(input);

            const authToken = auth.capture(
                input.currentUid,
                input.authUid
            );

            const inventoryToken = inventory.capture(
                input.recoveryLocked
            );

            validation.validateState(input.currentLocal);

            const snapshot = JSON.parse(
                JSON.stringify(input.currentLocal)
            );

            validation.validateState(snapshot);

            if (
                validation.same(
                    snapshot,
                    input.currentLocal
                ) !== true
            ) {
                throw new Error(
                    "Inventory snapshot verification failed."
                );
            }

            const token = Object.freeze({
                uid: authToken.uid,
                authGeneration: authToken.generation,
                inventoryGeneration: inventoryToken.generation
            });

            contexts.set(token, {
                authToken,
                inventoryToken,
                snapshot
            });

            return token;
        }

        function continuity(token, input) {
            requireInput(input);

            if (
                !token ||
                typeof token !== "object" ||
                !contexts.has(token)
            ) {
                throw new Error(
                    "Invalid operation lifecycle token."
                );
            }

            const context = contexts.get(token);

            auth.assertCurrent(
                context.authToken,
                input.currentUid,
                input.authUid
            );

            inventory.assertCurrent(
                context.inventoryToken,
                input.recoveryLocked
            );

            const continuityInput = {
                expectedUid: token.uid,
                currentUid: input.currentUid,
                expectedLocal: context.snapshot,
                currentLocal: input.currentLocal,
                recoveryLocked: input.recoveryLocked
            };

            guard.assertContinuity(
                continuityInput,
                validation
            );

            return continuityInput;
        }

        function result(action, decision = null) {
            return Object.freeze({
                action,
                decision,
                performsCloudWrite: false,
                performsLocalReplacement: false,
                authorizesCloudWrite: false,
                authorizesLocalReplacement: false
            });
        }

        function assertCurrent(token, input) {
            continuity(token, input);

            return result("operation-current");
        }

        function assertCandidate(token, input, candidate) {
            continuity(token, input);

            const decision = guard.assertCandidate(
                candidate,
                validation
            );

            return result(
                "candidate-verified",
                decision
            );
        }

        function inspectPending(token, input, pending, actualCloud) {
            const context = continuity(token, input);

            const decision = guard.inspectPending({
                ...context,
                pending,
                actualCloud
            }, validation);

            return result(
                "pending-inspected",
                decision
            );
        }

        function assertAcceptance(
            token,
            input,
            expectedCloud,
            verifiedCloud,
            automatic,
            dialogOpen
        ) {
            const context = continuity(token, input);

            const decision = guard.assertAcceptance({
                ...context,
                expectedCloud,
                verifiedCloud,
                automatic,
                dialogOpen
            }, validation);

            return result(
                "acceptance-verified",
                decision
            );
        }

        function retire(token) {
            if (
                !token ||
                typeof token !== "object"
            ) {
                return false;
            }

            return contexts.delete(token);
        }

        function status() {
            return Object.freeze({
                authentication: auth.status(),
                inventory: inventory.status()
            });
        }

        return Object.freeze({
            observeAuth: auth.observe,
            invalidateAuth: auth.invalidate,
            advanceInventory: inventory.advance,
            capture,
            assertCurrent,
            assertCandidate,
            inspectPending,
            assertAcceptance,
            retire,
            status
        });
    }

    root.FMFilamentOperationLifecycle =
        Object.freeze({create});

})(globalThis);
