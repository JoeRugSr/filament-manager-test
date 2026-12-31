"use strict";

(() => {
    const LIMITS = Object.freeze({
        maxWidth: 640,
        maxHeight: 640,
        maxPixels: 409600,
        maxCandidates: 8,
        minimumRegionPixels: 40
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
                "Invalid detection image dimensions"
            );
        }

        if (
            !(rgba instanceof Uint8ClampedArray) ||
            !(rgba.buffer instanceof ArrayBuffer) ||
            rgba.length !== width * height * 4
        ) {
            throw new TypeError(
                "Invalid detection pixel buffer"
            );
        }
    }

    const STANDARD_PROFILE = Object.freeze({
        luminance: 145,
        minimumChannel: 105,
        maximumChroma: 65
    });

    function validateProfile(profile) {
        if (!profile || typeof profile !== "object") {
            throw new TypeError("Invalid lighting profile");
        }

        const {
            luminance,
            minimumChannel,
            maximumChroma
        } = profile;

        if (
            !Number.isSafeInteger(luminance) ||
            !Number.isSafeInteger(minimumChannel) ||
            !Number.isSafeInteger(maximumChroma) ||
            luminance < 75 ||
            luminance > 145 ||
            minimumChannel < 55 ||
            minimumChannel > 105 ||
            minimumChannel > luminance ||
            maximumChroma !== 65
        ) {
            throw new RangeError(
                "Lighting profile outside permitted bounds"
            );
        }

        return Object.freeze({
            luminance,
            minimumChannel,
            maximumChroma
        });
    }

    function createMask(rgba, width, height, profile) {
        const count = width * height;
        const mask = new Uint8Array(count);

        for (let i = 0, j = 0; i < count; i++, j += 4) {
            const r = rgba[j];
            const g = rgba[j + 1];
            const b = rgba[j + 2];
            const a = rgba[j + 3];

            const maximum = Math.max(r, g, b);
            const minimum = Math.min(r, g, b);

            const luminance = (
                77 * r +
                150 * g +
                29 * b +
                128
            ) >> 8;

            if (
                a >= 240 &&
                luminance >= profile.luminance &&
                minimum >= profile.minimumChannel &&
                maximum - minimum <= profile.maximumChroma
            ) {
                mask[i] = 1;
            }
        }

        return mask;
    }

    function bridgeSmallGaps(mask, width, height) {
        const output = new Uint8Array(mask);

        for (let y = 0; y < height; y++) {
            const row = y * width;

            for (let x = 1; x < width - 1; x++) {
                const i = row + x;

                if (
                    !mask[i] &&
                    mask[i - 1] &&
                    mask[i + 1]
                ) {
                    output[i] = 1;
                }
            }
        }

        for (let y = 1; y < height - 1; y++) {
            for (let x = 0; x < width; x++) {
                const i = y * width + x;

                if (
                    !mask[i] &&
                    mask[i - width] &&
                    mask[i + width]
                ) {
                    output[i] = 1;
                }
            }
        }

        return output;
    }

    function collectRegions(mask, width, height, minimumAspect, maximumAspect, minimumFill) {
        const count = width * height;

        const visited = new Uint8Array(count);
        const queue = new Int32Array(count);

        const candidates = [];

        let regionCount = 0;

        function enqueue(index, tail) {
            if (mask[index] && !visited[index]) {
                visited[index] = 1;
                queue[tail++] = index;
            }

            return tail;
        }

        for (let start = 0; start < count; start++) {
            if (!mask[start] || visited[start]) {
                continue;
            }

            regionCount++;

            let head = 0;
            let tail = 0;

            let minX = width;
            let minY = height;
            let maxX = 0;
            let maxY = 0;

            tail = enqueue(start, tail);

            while (head < tail) {
                const index = queue[head++];

                const x = index % width;
                const y = Math.floor(index / width);

                minX = Math.min(minX, x);
                minY = Math.min(minY, y);
                maxX = Math.max(maxX, x);
                maxY = Math.max(maxY, y);

                if (x > 0) {
                    tail = enqueue(index - 1, tail);
                }

                if (x + 1 < width) {
                    tail = enqueue(index + 1, tail);
                }

                if (y > 0) {
                    tail = enqueue(index - width, tail);
                }

                if (y + 1 < height) {
                    tail = enqueue(index + width, tail);
                }
            }

            if (tail < LIMITS.minimumRegionPixels) {
                continue;
            }

            const regionWidth = maxX - minX + 1;
            const regionHeight = maxY - minY + 1;

            const area = regionWidth * regionHeight;

            const aspectRatio =
                Math.max(regionWidth, regionHeight) /
                Math.min(regionWidth, regionHeight);

            const fillRatio = tail / area;
            const areaFraction = area / count;

            if (
                regionWidth < 8 ||
                regionHeight < 8 ||
                aspectRatio < minimumAspect ||
                aspectRatio > maximumAspect ||
                fillRatio < minimumFill ||
                areaFraction < 0.005 ||
                areaFraction > 0.85
            ) {
                continue;
            }

            const candidate = Object.freeze({
                x: minX,
                y: minY,
                width: regionWidth,
                height: regionHeight,
                pixels: tail,
                area,
                aspectRatio,
                fillRatio,
                areaFraction
            });

            candidates.push(candidate);

            candidates.sort(
                (a, b) => b.pixels - a.pixels
            );

            if (
                candidates.length >
                LIMITS.maxCandidates
            ) {
                candidates.pop();
            }
        }

        return Object.freeze({
            regionCount,
            candidates: Object.freeze(candidates)
        });
    }

    function detect(
        rgba, width, height,
        profile = STANDARD_PROFILE, shape = "elongated"
    ) {
        profile = validateProfile(profile);

        if (
            shape !== "elongated" &&
            shape !== "compact"
        ) {
            throw new RangeError(
                "Invalid label shape profile"
            );
        }

        const minimumAspect =
            shape === "compact" ? 1.35 : 2;

        const maximumAspect =
            shape === "compact" ? 3.5 : 14;

        const minimumFill =
            shape === "compact" ? 0.45 : 0.35;
        validate(rgba, width, height);

        const mask = createMask(rgba, width, height, profile);

        const bridged = bridgeSmallGaps(
            mask,
            width,
            height
        );

        return collectRegions(bridged,
            width,
            height, minimumAspect, maximumAspect, minimumFill);
    }

    Object.defineProperty(
        globalThis,
        "FMOCRLabelDetectorCompact",
        {
            value: Object.freeze({
                detect,
                limits: LIMITS
            }),
            writable: false,
            configurable: false
        }
    );
})();
