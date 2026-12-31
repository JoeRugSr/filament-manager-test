(function () {
    "use strict";

    const LIMITS = Object.freeze({
        maxCandidates: 2,
        maxAttempts: 4,
        maxWidth: 2000,
        maxHeight: 2000,
        maxPixels: 4000000
    });

    function plan(candidates) {
        if (
            !Array.isArray(candidates) ||
            candidates.length < 1 ||
            candidates.length > LIMITS.maxCandidates
        ) {
            throw new RangeError(
                "Invalid OCR candidate count."
            );
        }

        const orientation =
            globalThis.FMOCRImageOrientation;

        if (
            !orientation ||
            typeof orientation.plan !== "function"
        ) {
            throw new Error(
                "Orientation planner unavailable."
            );
        }

        const plans = [];

        for (
            let index = 0;
            index < candidates.length;
            index++
        ) {
            const item = candidates[index];

            if (!item || typeof item !== "object") {
                throw new TypeError(
                    "Invalid OCR candidate."
                );
            }

            const width = item.width;
            const height = item.height;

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

            const result = orientation.plan(
                width,
                height
            );

            plans.push(result);
        }

        const attempts = [];
        const seen = new Set();

        function add(candidateIndex, angleIndex) {
            if (
                attempts.length >= LIMITS.maxAttempts
            ) {
                return;
            }

            const item = plans[candidateIndex];
            const angle = item.angles[angleIndex];

            const key =
                candidateIndex + ":" + angle;

            if (seen.has(key)) return;

            seen.add(key);

            const swap =
                angle === 90 || angle === 270;

            attempts.push(Object.freeze({
                attempt: attempts.length + 1,
                candidateIndex,
                angle,
                preferred: angleIndex === 0,
                classification: item.classification,
                width: swap
                    ? item.height
                    : item.width,
                height: swap
                    ? item.width
                    : item.height
            }));
        }

        if (plans.length === 1) {
            for (let i = 0; i < 4; i++) {
                add(0, i);
            }
        } else {
            add(0, 0);
            add(0, 1);
            add(1, 0);
            add(1, 1);
        }

        return Object.freeze({
            candidateCount: plans.length,
            attemptCount: attempts.length,
            attempts: Object.freeze(attempts)
        });
    }

    Object.defineProperty(
        globalThis,
        "FMOCRAttemptPlanner",
        {
            value: Object.freeze({
                plan,
                limits: LIMITS
            }),
            writable: false,
            configurable: false,
            enumerable: false
        }
    );
})();
