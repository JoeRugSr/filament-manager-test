(function (global) {
    "use strict";

    const fields = Object.freeze([
        "brand", "material", "color", "code"
    ]);

    function create(options) {
        const preprocessing = global.FMOCRImageCandidates;
        const executor = global.FMOCRRetryExecutorIntelligent;
        const lifecycle = global.FMOCRScanLifecycle.create();

        if (!options ||
            typeof options.isOpen !== "function" ||
            typeof options.readFields !== "function" ||
            typeof options.getCatalog !== "function" ||
            typeof options.getInventory !== "function" ||
            typeof options.onStatus !== "function" ||
            typeof options.onPopulate !== "function" ||
            typeof options.onSuggestion !== "function") {
            throw new TypeError("Invalid OCR application callbacks.");
        }

        let active = null;
        let pending = null;

        function snapshotFields() {
            const values = options.readFields();

            return Object.freeze(
                Object.fromEntries(
                    fields.map(key => [
                        key, String(values[key])
                    ])
                )
            );
        }

        function unchanged(snapshot) {
            const current = snapshotFields();

            return fields.every(
                key => current[key] === snapshot[key]
            );
        }

        function clearSuggestion() {
            pending = null;
            options.onSuggestion(null);
        }

        function invalidate() {
            lifecycle.invalidate();
            active = null;
            pending = null;

            let cancelled = true;

            for (const component of [
                preprocessing, executor
            ]) {
                try {
                    if (component.isBusy()) {
                        component.cancel();
                    }
                } catch (_) {
                    cancelled = false;
                }
            }

            options.onSuggestion(null);

            return cancelled;
        }

        function current(job) {
            return active === job &&
                lifecycle.isCurrent(job.token) &&
                options.isOpen() &&
                unchanged(job.fields);
        }

        function busy() {
            return active !== null ||
                preprocessing.isBusy() ||
                executor.isBusy();
        }

        function available() {
            return executor.isAvailable() &&
                !preprocessing.isBusy() &&
                !executor.isBusy();
        }

        function manualEdit() {
            const hadRecognition =
                active !== null || pending !== null;

            invalidate();

            if (hadRecognition && options.isOpen()) {
                options.onStatus(
                    "Manual details preserved. " +
                    "Verify all fields before adding."
                );
            }
        }

        async function recognize(file) {
            invalidate();

            if (!options.isOpen()) {
                return false;
            }

            if (!available()) {
                options.onStatus(
                    "Recognition is unavailable or still " +
                    "finishing. Try again or enter details manually."
                );

                return false;
            }

            const job = {
                token: lifecycle.begin(),
                fields: snapshotFields()
            };

            active = job;

            try {
                options.onStatus(
                    "Preparing label photograph..."
                );

                const prepared =
                    await preprocessing.prepare(file);

                if (!current(job)) {
                    return false;
                }

                options.onStatus(
                    "Recognizing label with local OCR..."
                );

                const result = await executor.recognize(
                    prepared.candidates,
                    options.getCatalog(),
                    options.getInventory()
                );

                if (!current(job)) {
                    return false;
                }

                const decision = lifecycle.evaluate(
                    job.token,
                    result
                );

                if (decision.action === "ignore") {
                    return false;
                }

                if (decision.action === "populate") {
                    clearSuggestion();

                    options.onPopulate(decision.product);

                    options.onStatus(
                        "Filament matched. Verify all " +
                        "fields before adding."
                    );

                    return true;
                }

                if (decision.action === "review") {
                    pending = Object.freeze({
                        product: decision.product,
                        fields: job.fields
                    });

                    options.onSuggestion(pending.product);

                    options.onStatus(
                        "Possible filament match. " +
                        "Accept the suggestion only if " +
                        "it matches your label."
                    );

                    return true;
                }

                clearSuggestion();

                options.onStatus(
                    decision.reason === "recognition-deadline"
                        ? "Recognition time limit reached. " +
                          "Enter label details manually."
                        : "No reliable match. " +
                          "Enter label details manually."
                );

                return false;

            } catch (error) {
                if (current(job)) {
                    clearSuggestion();

                    options.onStatus(
                        "Recognition unavailable. " +
                        "Enter label details manually."
                    );
                }

                return false;

            } finally {
                if (active === job) {
                    lifecycle.finish(job.token);
                    active = null;
                }
            }
        }

        function acceptSuggestion() {
            const suggestion = pending;

            if (!suggestion ||
                !options.isOpen() ||
                active !== null ||
                !unchanged(suggestion.fields)) {

                clearSuggestion();

                return false;
            }

            clearSuggestion();

            options.onPopulate(suggestion.product);

            options.onStatus(
                "Suggestion accepted. Verify all " +
                "fields before adding."
            );

            return true;
        }

        function dismissSuggestion() {
            clearSuggestion();

            if (options.isOpen()) {
                options.onStatus(
                    "Suggestion dismissed. " +
                    "Enter label details manually."
                );
            }
        }

        return Object.freeze({
            recognize,
            invalidate,
            manualEdit,
            acceptSuggestion,
            dismissSuggestion,
            isBusy: busy,
            isAvailable: available
        });
    }

    global.FMOCRAppSession = Object.freeze({
        create
    });

})(globalThis);
