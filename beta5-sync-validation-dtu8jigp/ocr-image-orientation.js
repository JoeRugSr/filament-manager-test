(function () {
    "use strict";

    const LIMITS = Object.freeze({
        maxWidth: 2000,
        maxHeight: 2000,
        maxPixels: 4000000,
        elongatedRatio: 1.25,
        maxOrientations: 4
    });

    const HORIZONTAL_ORDER = Object.freeze([
        0, 180, 90, 270
    ]);

    const VERTICAL_ORDER = Object.freeze([
        270, 90, 0, 180
    ]);

    function plan(width, height) {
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
                "Invalid orientation dimensions."
            );
        }

        const aspectRatio = width / height;

        let classification = "square";

        if (aspectRatio >= LIMITS.elongatedRatio) {
            classification = "horizontal";
        } else if (
            1 / aspectRatio >= LIMITS.elongatedRatio
        ) {
            classification = "vertical";
        }

        const angles =
            classification === "vertical"
                ? VERTICAL_ORDER
                : HORIZONTAL_ORDER;

        return Object.freeze({
            width,
            height,
            aspectRatio,
            classification,
            preferredAngle: angles[0],
            angles
        });
    }

    Object.defineProperty(
        globalThis,
        "FMOCRImageOrientation",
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
