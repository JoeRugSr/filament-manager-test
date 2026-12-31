(function () {
    "use strict";

    const LIMITS = Object.freeze({
        maxCandidates: 2,
        maxAttempts: 4,
        recognitionBudgetMs: 30000,
        maxWidth: 2000,
        maxHeight: 2000,
        maxPixels: 4000000
    });

    let active = null;
    let disabled = false;

    const INTERRUPTED = Symbol(
        "recognition-interrupted"
    );

    function dependencies() {
        const planner =
            globalThis.FMOCRAttemptPlanner;

        const rotation =
            globalThis.FMOCRImageRotation;

        const evaluator =
            globalThis.FMOCRRecognitionEvidence;

        const controller =
            globalThis.FMOCR;

        if (
            !planner ||
            typeof planner.plan !== "function" ||
            !rotation ||
            typeof rotation.rotate !== "function" ||
            !evaluator ||
            typeof evaluator.evaluate !== "function" ||
            !controller ||
            typeof controller.recognize !== "function" ||
            typeof controller.cancel !== "function" ||
            typeof controller.isBusy !== "function" ||
            typeof controller.isAvailable !== "function"
        ) {
            throw new Error(
                "OCR execution dependencies unavailable."
            );
        }

        return {
            planner,
            rotation,
            evaluator,
            controller
        };
    }

    function snapshotCandidates(candidates) {
        if (
            !Array.isArray(candidates) ||
            candidates.length < 1 ||
            candidates.length > LIMITS.maxCandidates
        ) {
            throw new RangeError(
                "Invalid recognition candidate count."
            );
        }

        return candidates.map(item => {
            if (!item || typeof item !== "object") {
                throw new TypeError(
                    "Invalid recognition candidate."
                );
            }

            const {
                width,
                height,
                pixels
            } = item;

            if (
                !Number.isSafeInteger(width) ||
                !Number.isSafeInteger(height) ||
                width < 1 ||
                height < 1 ||
                width > LIMITS.maxWidth ||
                height > LIMITS.maxHeight ||
                width * height > LIMITS.maxPixels
            ) {
                throw new RangeError(
                    "Invalid candidate dimensions."
                );
            }

            if (
                !(pixels instanceof Uint8Array) ||
                !(pixels.buffer instanceof ArrayBuffer) ||
                pixels.byteLength !== width * height
            ) {
                throw new TypeError(
                    "Invalid candidate pixel buffer."
                );
            }

            return Object.freeze({
                width,
                height,
                pixels: new Uint8Array(pixels)
            });
        });
    }

    function interrupt(job, reason) {
        if (
            active !== job ||
            job.stopReason !== null
        ) {
            return false;
        }

        job.stopReason = reason;

        if (job.recognizing) {
            try {
                const cancelled =
                    job.controller.cancel();

                if (
                    cancelled !== true ||
                    job.controller.isBusy() ||
                    !job.controller.isAvailable()
                ) {
                    job.cancellationFailed = true;
                }
            } catch {
                job.cancellationFailed = true;
            }

            if (job.cancellationFailed) {
                disabled = true;
            }
        }

        job.signalInterruption(INTERRUPTED);

        return true;
    }

    function checkDeadline(job) {
        if (
            performance.now() >= job.deadline
        ) {
            interrupt(job, "deadline");
        }

        return job.stopReason !== null;
    }

    function abortError() {
        const error = new Error(
            "Recognition cancelled."
        );

        error.name = "AbortError";

        return error;
    }

    async function recognize(
        candidates,
        catalog,
        inventory
    ) {
        if (disabled) {
            throw new Error(
                "Recognition disabled until reload."
            );
        }

        if (active) {
            throw new Error(
                "Recognition session already active."
            );
        }

        if (
            !Array.isArray(catalog) ||
            !Array.isArray(inventory)
        ) {
            throw new TypeError(
                "Invalid identification collections."
            );
        }

        const policyAPI =
            globalThis.FMOCREarlyStopPolicy;

        if (
            !policyAPI ||
            typeof policyAPI.create !== "function"
        ) {
            throw new Error(
                "Intelligent identification unavailable."
            );
        }

        const {
            planner,
            rotation,
            evaluator,
            controller
        } = dependencies();

        if (
            !controller.isAvailable() ||
            controller.isBusy()
        ) {
            throw new Error(
                "OCR controller unavailable or busy."
            );
        }

        const started = performance.now();

        const policy = policyAPI.create(
            catalog,
            inventory
        );

        const images =
            snapshotCandidates(candidates);

        const plan = planner.plan(images);

        if (
            !Array.isArray(plan.attempts) ||
            plan.attempts.length < 1 ||
            plan.attempts.length > LIMITS.maxAttempts
        ) {
            throw new Error(
                "Invalid recognition attempt plan."
            );
        }

        let signalInterruption;

        const interruption = new Promise(resolve => {
            signalInterruption = resolve;
        });

        const job = {
            controller,
            signalInterruption,
            started,
            deadline:
                started + LIMITS.recognitionBudgetMs,
            stopReason: null,
            recognizing: false,
            cancellationFailed: false,
            timer: null
        };

        active = job;

        const completed = [];

        let attempted = 0;
        let earlyStopped = false;
        let latestPolicy = null;

        try {
            job.timer = setTimeout(
                () => interrupt(job, "deadline"),
                Math.max(
                    0,
                    job.deadline - performance.now()
                )
            );

            for (const attempt of plan.attempts) {
                if (checkDeadline(job)) break;

                if (
                    !controller.isAvailable() ||
                    controller.isBusy()
                ) {
                    throw new Error(
                        "OCR controller unavailable."
                    );
                }

                const source =
                    images[attempt.candidateIndex];

                const image = rotation.rotate(
                    source,
                    attempt.angle
                );

                if (checkDeadline(job)) break;

                attempted++;

                let result;

                job.recognizing = true;

                try {
                    const recognition =
                        controller.recognize(image);

                    result = await Promise.race([
                        recognition,
                        interruption
                    ]);
                } catch (error) {
                    if (checkDeadline(job)) break;

                    throw error;
                } finally {
                    job.recognizing = false;
                }

                if (
                    result === INTERRUPTED ||
                    checkDeadline(job)
                ) {
                    break;
                }

                // Preserve the original OCR output
                // validation before intelligent evaluation.
                evaluator.evaluate(result, null);

                if (checkDeadline(job)) break;

                const record = Object.freeze({
                    attempt: attempt.attempt,
                    candidateIndex:
                        attempt.candidateIndex,
                    angle: attempt.angle,
                    text: result.text,
                    confidence: result.confidence
                });

                const decision = policy.evaluate(
                    [...completed, record],
                    images.length,
                    plan.attempts.length
                );

                // Do not commit an evaluation that
                // exceeded the recognition deadline.
                if (checkDeadline(job)) break;

                completed.push(record);
                latestPolicy = decision;

                if (decision.earlyStop === true) {
                    earlyStopped = true;
                    break;
                }
            }

            if (job.cancellationFailed) {
                throw new Error(
                    "Recognition cancellation failed. " +
                    "Reload required."
                );
            }

            if (
                job.stopReason === "cancelled"
            ) {
                throw abortError();
            }

            checkDeadline(job);

            const deadlineReached =
                job.stopReason === "deadline";

            if (deadlineReached) {
                earlyStopped = false;
            }

            // Use only decisions completed within the
            // recognition budget. No extra identification
            // pass is performed after deadline expiry.
            const resolution = latestPolicy
                ? latestPolicy.resolution
                : null;

            const reason = deadlineReached
                ? "deadline"
                : earlyStopped
                    ? "corroborated-match"
                    : "attempts-exhausted";

            return Object.freeze({
                reason,
                attempted,
                completedCount: completed.length,
                earlyStopped,
                deadlineReached,
                elapsedMs:
                    performance.now() - started,
                results: Object.freeze(completed),

                resolution,

                identification: Object.freeze({
                    classification: resolution
                        ? resolution.classification
                        : "insufficient",

                    reason: resolution
                        ? resolution.reason
                        : "no-completed-attempts",

                    product: resolution
                        ? resolution.product
                        : null,

                    selectedAttempt: resolution
                        ? resolution.selectedAttempt
                        : null,

                    selectedConfidence: resolution
                        ? resolution.selectedConfidence
                        : null,

                    requiresUserVerification: true
                }),

                policyReason: latestPolicy
                    ? latestPolicy.reason
                    : null,

                qualifyingAttempt: earlyStopped
                    ? latestPolicy.qualifyingAttempt
                    : null,

                requiresUserVerification: true
            });
        } finally {
            clearTimeout(job.timer);

            job.signalInterruption(INTERRUPTED);

            if (active === job) {
                active = null;
            }
        }
    }

    function cancel() {
        if (!active) return false;

        return interrupt(active, "cancelled");
    }

    Object.defineProperty(
        globalThis,
        "FMOCRRetryExecutorIntelligent",
        {
            value: Object.freeze({
                recognize,
                cancel,
                isBusy: () => active !== null,
                isAvailable: () => !disabled,
                limits: LIMITS
            }),
            writable: false,
            configurable: false,
            enumerable: false
        }
    );
})();
