"use strict";

(function (root) {
    function assess(input, dependencies) {
        const policy = root.FMFilamentAliasSyncPolicy;

        if (
            !policy ||
            typeof policy.assess !== "function"
        ) {
            throw new Error(
                "Alias synchronization policy unavailable."
            );
        }

        if (
            !dependencies ||
            typeof dependencies.validateState !== "function" ||
            typeof dependencies.validateCloud !== "function" ||
            typeof dependencies.same !== "function"
        ) {
            throw new TypeError(
                "Baseline validation dependencies unavailable."
            );
        }

        if (
            !input ||
            typeof input !== "object" ||
            Array.isArray(input)
        ) {
            throw new TypeError(
                "Invalid baseline assessment input."
            );
        }

        const {
            uid,
            baseUid,
            base,
            local,
            remote
        } = input;

        if (
            typeof uid !== "string" ||
            !uid.trim() ||
            uid.length > 128
        ) {
            throw new TypeError(
                "Invalid active account."
            );
        }

        if (baseUid !== uid) {
            throw new Error(
                "Synchronization baseline account mismatch."
            );
        }

        if (base === undefined || remote === undefined) {
            throw new TypeError(
                "Incomplete synchronization input."
            );
        }

        dependencies.validateState(local);

        if (base !== null) {
            dependencies.validateCloud(base);
        }

        if (remote !== null) {
            dependencies.validateCloud(remote);
        }

        function equal(a, b) {
            const result = dependencies.same(a, b);

            if (typeof result !== "boolean") {
                throw new TypeError(
                    "Invalid inventory comparison result."
                );
            }

            return result;
        }

        if (remote === null) {
            const candidate =
                policy.inspectCandidate(local.rows);

            return Object.freeze({
                action:
                    candidate.status === "clear" &&
                    base === null
                        ? "manual-create-candidate"
                        : "review",
                reason:
                    candidate.status !== "clear"
                        ? "ambiguous-local-inventory"
                        : base !== null
                            ? "previous-cloud-inventory-missing"
                            : "cloud-creation-confirmation-required",
                candidate,
                requiresUserVerification: true,
                authorizesCloudWrite: false,
                authorizesLocalReplacement: false
            });
        }

        const hasBaseline = base !== null;

        const context = Object.freeze({
            hasBaseline,
            localUnchanged:
                hasBaseline &&
                equal(local, base.state),
            cloudUnchanged:
                hasBaseline &&
                equal(remote, base),
            inventoriesEqual:
                equal(local, remote.state)
        });

        const decision = policy.assess(
            local.rows,
            remote.state.rows,
            context
        );

        return Object.freeze({
            ...decision,
            context,
            authorizesCloudWrite: false,
            authorizesLocalReplacement: false
        });
    }

    root.FMFilamentAliasBaseline = Object.freeze({
        assess
    });

})(globalThis);
