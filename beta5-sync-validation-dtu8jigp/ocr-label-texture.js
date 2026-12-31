"use strict";

(() => {
    const LIMITS = Object.freeze({
        maxWidth: 640,
        maxHeight: 640,
        maxPixels: 409600,
        minimumRegionSide: 8,
        edgeThreshold: 18,
        minimumInkContrast: 15,
        gridSize: 4
    });

    function clamp(value, minimum, maximum) {
        return Math.max(
            minimum,
            Math.min(maximum, value)
        );
    }

    function validate(rgba, width, height, region) {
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
                "Invalid texture image dimensions"
            );
        }

        if (
            !(rgba instanceof Uint8ClampedArray) ||
            !(rgba.buffer instanceof ArrayBuffer) ||
            rgba.length !== width * height * 4
        ) {
            throw new TypeError(
                "Invalid texture pixel buffer"
            );
        }

        if (!region || typeof region !== "object") {
            throw new TypeError(
                "Invalid texture region"
            );
        }

        const {
            x, y,
            width: w,
            height: h
        } = region;

        if (
            ![x, y, w, h].every(
                Number.isSafeInteger
            ) ||
            x < 0 ||
            y < 0 ||
            w < LIMITS.minimumRegionSide ||
            h < LIMITS.minimumRegionSide ||
            x + w > width ||
            y + h > height
        ) {
            throw new RangeError(
                "Texture region outside permitted bounds"
            );
        }

        return { x, y, w, h };
    }

    function luminance(rgba, index) {
        return (
            77 * rgba[index] +
            150 * rgba[index + 1] +
            29 * rgba[index + 2] +
            128
        ) >> 8;
    }

    function percentile(histogram, count, fraction) {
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

    function measure(rgba, width, height, region) {
        const { x, y, w, h } = validate(
            rgba, width, height, region
        );

        const margin = Math.max(
            1,
            Math.floor(Math.min(w, h) * 0.06)
        );

        const left = x + margin;
        const top = y + margin;
        const right = x + w - margin;
        const bottom = y + h - margin;

        const innerWidth = right - left;
        const innerHeight = bottom - top;

        const histogram = new Uint32Array(256);

        let opaquePixels = 0;

        for (let yy = top; yy < bottom; yy++) {
            for (let xx = left; xx < right; xx++) {
                const index =
                    (yy * width + xx) * 4;

                if (rgba[index + 3] < 240) continue;

                histogram[
                    luminance(rgba, index)
                ]++;

                opaquePixels++;
            }
        }

        if (opaquePixels < 16) {
            return Object.freeze({
                opaquePixels,
                backgroundLuminance: null,
                inkFraction: 0,
                horizontalEdgeDensity: 0,
                verticalEdgeDensity: 0,
                occupiedCells: 0,
                distribution: 0,
                textureScore: 0
            });
        }

        const background = percentile(
            histogram, opaquePixels, 0.80
        );

        const inkThreshold = background -
            Math.max(
                LIMITS.minimumInkContrast,
                Math.round(background * 0.16)
            );

        const grid = LIMITS.gridSize;

        const cellPixels =
            new Uint32Array(grid * grid);

        const cellInk =
            new Uint32Array(grid * grid);

        let inkPixels = 0;
        let horizontalEdges = 0;
        let verticalEdges = 0;
        let horizontalPairs = 0;
        let verticalPairs = 0;

        for (let yy = top; yy < bottom; yy++) {
            for (let xx = left; xx < right; xx++) {
                const index =
                    (yy * width + xx) * 4;

                if (rgba[index + 3] < 240) continue;

                const value = luminance(
                    rgba, index
                );

                const gx = Math.min(
                    grid - 1,
                    Math.floor(
                        (xx - left) * grid /
                        innerWidth
                    )
                );

                const gy = Math.min(
                    grid - 1,
                    Math.floor(
                        (yy - top) * grid /
                        innerHeight
                    )
                );

                const cell = gy * grid + gx;

                cellPixels[cell]++;

                if (value <= inkThreshold) {
                    inkPixels++;
                    cellInk[cell]++;
                }

                if (
                    xx + 1 < right &&
                    rgba[index + 7] >= 240
                ) {
                    horizontalPairs++;

                    if (
                        Math.abs(
                            value -
                            luminance(rgba, index + 4)
                        ) >= LIMITS.edgeThreshold
                    ) {
                        horizontalEdges++;
                    }
                }

                const below = index + width * 4;

                if (
                    yy + 1 < bottom &&
                    rgba[below + 3] >= 240
                ) {
                    verticalPairs++;

                    if (
                        Math.abs(
                            value -
                            luminance(rgba, below)
                        ) >= LIMITS.edgeThreshold
                    ) {
                        verticalEdges++;
                    }
                }
            }
        }

        const inkFraction =
            inkPixels / opaquePixels;

        const horizontalEdgeDensity =
            horizontalPairs
                ? horizontalEdges / horizontalPairs
                : 0;

        const verticalEdgeDensity =
            verticalPairs
                ? verticalEdges / verticalPairs
                : 0;

        let occupiedCells = 0;
        let validCells = 0;

        for (let i = 0; i < cellPixels.length; i++) {
            if (!cellPixels[i]) continue;

            validCells++;

            const fraction =
                cellInk[i] / cellPixels[i];

            if (
                fraction >= 0.025 &&
                fraction <= 0.70
            ) {
                occupiedCells++;
            }
        }

        const distribution = validCells
            ? occupiedCells / validCells
            : 0;

        const inkScore =
            clamp(inkFraction / 0.06, 0, 1) *
            clamp(
                (0.65 - inkFraction) / 0.25,
                0, 1
            );

        const edgeDensity = (
            horizontalEdgeDensity +
            verticalEdgeDensity
        ) / 2;

        const edgeScore =
            clamp(edgeDensity / 0.035, 0, 1) *
            clamp(
                (0.45 - edgeDensity) / 0.20,
                0, 1
            );

        const directionBalance = clamp(
            Math.min(
                horizontalEdgeDensity,
                verticalEdgeDensity
            ) / 0.012,
            0, 1
        );

        const textureScore = clamp(
            (
                inkScore * 0.30 +
                edgeScore * 0.35 +
                distribution * 0.25 +
                directionBalance * 0.10
            ) *
            Math.min(
                1,
                inkScore * 2,
                edgeScore * 2
            ),
            0,
            1
        );

        return Object.freeze({
            opaquePixels,
            backgroundLuminance: background,
            inkFraction,
            horizontalEdgeDensity,
            verticalEdgeDensity,
            occupiedCells,
            distribution,
            textureScore
        });
    }

    Object.defineProperty(
        globalThis,
        "FMOCRLabelTexture",
        {
            value: Object.freeze({
                measure,
                limits: LIMITS
            }),
            writable: false,
            configurable: false
        }
    );
})();
