"use strict";

(() => {
    const LIMITS = Object.freeze({
        maxWidth: 640,
        maxHeight: 640,
        maxPixels: 409600,
        minimumLuminance: 75,
        minimumChannel: 55,
        maximumChroma: 65,
        maxProfiles: 3
    });

    const STANDARD = Object.freeze({
        name: "standard",
        luminance: 145,
        minimumChannel: 105,
        maximumChroma: 65
    });

    function validate(rgba, width, height) {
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
                "Invalid lighting analysis dimensions"
            );
        }

        if (
            !(rgba instanceof Uint8ClampedArray) ||
            !(rgba.buffer instanceof ArrayBuffer) ||
            rgba.length !== width * height * 4
        ) {
            throw new TypeError(
                "Invalid lighting analysis pixels"
            );
        }
    }

    function clamp(value, minimum, maximum) {
        return Math.max(
            minimum,
            Math.min(maximum, value)
        );
    }

    function percentile(histogram, count, fraction) {
        if (!count) return null;

        const target = Math.max(
            1, Math.ceil(count * fraction)
        );

        let accumulated = 0;

        for (let i = 0; i < 256; i++) {
            accumulated += histogram[i];

            if (accumulated >= target) return i;
        }

        return 255;
    }

    function analyze(rgba, width, height) {
        validate(rgba, width, height);

        const histogram = new Uint32Array(256);
        const neutralHistogram = new Uint32Array(256);

        let opaquePixels = 0;
        let neutralPixels = 0;

        for (let i = 0; i < rgba.length; i += 4) {
            if (rgba[i + 3] < 240) continue;

            const r = rgba[i];
            const g = rgba[i + 1];
            const b = rgba[i + 2];

            const luminance = (
                77 * r +
                150 * g +
                29 * b +
                128
            ) >> 8;

            histogram[luminance]++;
            opaquePixels++;

            if (
                Math.max(r, g, b) -
                Math.min(r, g, b) <=
                LIMITS.maximumChroma
            ) {
                neutralHistogram[luminance]++;
                neutralPixels++;
            }
        }

        const median = percentile(
            histogram, opaquePixels, 0.50
        );

        const p90 = percentile(
            histogram, opaquePixels, 0.90
        );

        const neutralP90 = percentile(
            neutralHistogram, neutralPixels, 0.90
        );

        const profiles = [STANDARD];

        function addProfile(name, luminance) {
            luminance = clamp(
                Math.round(luminance),
                LIMITS.minimumLuminance,
                STANDARD.luminance
            );

            const minimumChannel = clamp(
                luminance - 40,
                LIMITS.minimumChannel,
                STANDARD.minimumChannel
            );

            if (
                profiles.some(
                    profile =>
                        profile.luminance === luminance &&
                        profile.minimumChannel === minimumChannel
                )
            ) return;

            if (profiles.length >= LIMITS.maxProfiles) {
                return;
            }

            profiles.push(Object.freeze({
                name,
                luminance,
                minimumChannel,
                maximumChroma: LIMITS.maximumChroma
            }));
        }

        if (
            opaquePixels >= 40 &&
            neutralPixels >= 40
        ) {
            addProfile(
                "adaptive",
                neutralP90 - 25
            );

            addProfile(
                "low-light",
                Math.min(115, neutralP90 - 45)
            );
        }

        return Object.freeze({
            opaquePixels,
            neutralPixels,
            median,
            p90,
            neutralP90,
            profiles: Object.freeze(profiles)
        });
    }

    Object.defineProperty(
        globalThis,
        "FMOCRLabelLighting",
        {
            value: Object.freeze({
                analyze,
                limits: LIMITS
            }),
            writable: false,
            configurable: false
        }
    );
})();
