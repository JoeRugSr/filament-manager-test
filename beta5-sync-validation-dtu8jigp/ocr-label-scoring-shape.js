"use strict";

(() => {
    const LIMITS = Object.freeze({
        maxPreviewWidth: 640,
        maxPreviewHeight: 640,
        maxPreviewPixels: 409600,
        maxSourceWidth: 8192,
        maxSourceHeight: 8192,
        maxSourcePixels: 50000000,
        maxCandidates: 8,
        maxSelectedCandidates: 2,
        minimumScore: 0.55,
        cropPaddingFraction: 0.12
    });

    function clamp(value, minimum, maximum) {
        return Math.max(
            minimum,
            Math.min(maximum, value)
        );
    }

    function validateDimensions(
        width, height, maxWidth, maxHeight, maxPixels
    ) {
        if (
            !Number.isSafeInteger(width) ||
            !Number.isSafeInteger(height) ||
            width < 1 ||
            height < 1 ||
            width > maxWidth ||
            height > maxHeight ||
            width * height > maxPixels
        ) {
            throw new RangeError(
                "Invalid image dimensions"
            );
        }
    }

    function validatePreview(width, height) {
        validateDimensions(
            width,
            height,
            LIMITS.maxPreviewWidth,
            LIMITS.maxPreviewHeight,
            LIMITS.maxPreviewPixels
        );
    }

    function validateRegion(region, width, height) {
        if (!region || typeof region !== "object") {
            throw new TypeError("Invalid candidate");
        }

        const {
            x, y,
            width: w,
            height: h,
            pixels
        } = region;

        if (
            ![x, y, w, h, pixels].every(
                Number.isSafeInteger
            ) ||
            x < 0 ||
            y < 0 ||
            w < 1 ||
            h < 1 ||
            x + w > width ||
            y + h > height ||
            pixels < 1 ||
            pixels > w * h
        ) {
            throw new RangeError(
                "Candidate outside image bounds"
            );
        }

        return { x, y, width: w, height: h, pixels };
    }

    function luminance(rgba, index) {
        return (
            77 * rgba[index] +
            150 * rgba[index + 1] +
            29 * rgba[index + 2] +
            128
        ) >> 8;
    }

    function measureContrast(
        rgba, width, height, region
    ) {
        const { x, y, width: w, height: h } = region;

        const margin = Math.max(
            2,
            Math.ceil(Math.min(w, h) * 0.15)
        );

        const left = Math.max(0, x - margin);
        const top = Math.max(0, y - margin);

        const right = Math.min(
            width, x + w + margin
        );

        const bottom = Math.min(
            height, y + h + margin
        );

        let insideSum = 0;
        let insideCount = 0;

        let outsideSum = 0;
        let outsideCount = 0;

        for (let yy = top; yy < bottom; yy += 2) {
            for (let xx = left; xx < right; xx += 2) {
                const i = (yy * width + xx) * 4;

                if (rgba[i + 3] < 240) continue;

                const value = luminance(rgba, i);

                const inside =
                    xx >= x &&
                    xx < x + w &&
                    yy >= y &&
                    yy < y + h;

                if (inside) {
                    insideSum += value;
                    insideCount++;
                } else {
                    outsideSum += value;
                    outsideCount++;
                }
            }
        }

        if (!insideCount || !outsideCount) {
            return 0;
        }

        return clamp(
            (
                insideSum / insideCount -
                outsideSum / outsideCount
            ) / 100,
            0,
            1
        );
    }

    function scoreCandidates(
        rgba, width, height, candidates,
        shape = "elongated"
    ) {
        if (
            shape !== "elongated" &&
            shape !== "compact"
        ) {
            throw new RangeError(
                "Invalid scoring shape profile"
            );
        }

        const preferredAspect =
            shape === "compact" ? 2 : 5;

        const shapeTolerance =
            shape === "compact" ? 2 : 5;

        const minimumFill =
            shape === "compact" ? 0.45 : 0.35;

        const fillRange =
            shape === "compact" ? 0.45 : 0.55;
        validatePreview(width, height);

        if (
            !(rgba instanceof Uint8ClampedArray) ||
            !(rgba.buffer instanceof ArrayBuffer) ||
            rgba.length !== width * height * 4
        ) {
            throw new TypeError("Invalid preview pixels");
        }

        if (
            !Array.isArray(candidates) ||
            candidates.length > LIMITS.maxCandidates
        ) {
            throw new RangeError(
                "Invalid candidate collection"
            );
        }

        const ranked = candidates.map(candidate => {
            const region = validateRegion(
                candidate, width, height
            );

            const w = region.width;
            const h = region.height;

            const aspectRatio =
                Math.max(w, h) / Math.min(w, h);

            const areaFraction =
                w * h / (width * height);

            const fillRatio =
                region.pixels / (w * h);

            const shapeScore = clamp(
                1 - Math.abs(
                    Math.log(aspectRatio / preferredAspect)
                ) / Math.log(shapeTolerance),
                0,
                1
            );

            const fillScore = clamp(
                (fillRatio - minimumFill) / fillRange,
                0,
                1
            );

            const sizeScore =
                areaFraction <= 0.25
                ? clamp(areaFraction / 0.025, 0, 1)
                : clamp(
                    1 - (areaFraction - 0.25) / 0.6,
                    0,
                    1
                );

            const contrastScore = measureContrast(
                rgba, width, height, region
            );

            const edgeContacts = [
                region.x === 0,
                region.y === 0,
                region.x + w === width,
                region.y + h === height
            ].filter(Boolean).length;

            const edgePenalty =
                Math.min(0.4, edgeContacts * 0.12);

            const score = clamp(
                shapeScore * 0.30 +
                fillScore * 0.20 +
                sizeScore * 0.15 +
                contrastScore * 0.35 -
                edgePenalty,
                0,
                1
            );

            return Object.freeze({
                ...region,
                score,
                aspectRatio,
                fillRatio,
                areaFraction,
                contrastScore,
                edgeContacts
            });
        });

        ranked.sort(
            (a, b) =>
                b.score - a.score ||
                b.pixels - a.pixels ||
                a.y - b.y ||
                a.x - b.x
        );

        const selected = ranked
            .filter(
                item => item.score >= LIMITS.minimumScore
            )
            .slice(0, LIMITS.maxSelectedCandidates);

        return Object.freeze({
            ranked: Object.freeze(ranked),
            selected: Object.freeze(selected)
        });
    }

    function mapToSource(
        candidate,
        previewWidth,
        previewHeight,
        sourceWidth,
        sourceHeight
    ) {
        validatePreview(
            previewWidth, previewHeight
        );

        validateDimensions(
            sourceWidth,
            sourceHeight,
            LIMITS.maxSourceWidth,
            LIMITS.maxSourceHeight,
            LIMITS.maxSourcePixels
        );

        const region = validateRegion(
            candidate,
            previewWidth,
            previewHeight
        );

        const scaleX = sourceWidth / previewWidth;
        const scaleY = sourceHeight / previewHeight;

        const padding = Math.max(
            2,
            Math.ceil(
                Math.min(
                    region.width,
                    region.height
                ) * LIMITS.cropPaddingFraction
            )
        );

        const left = clamp(
            Math.floor(
                (region.x - padding) * scaleX
            ),
            0,
            sourceWidth
        );

        const top = clamp(
            Math.floor(
                (region.y - padding) * scaleY
            ),
            0,
            sourceHeight
        );

        const right = clamp(
            Math.ceil(
                (
                    region.x +
                    region.width +
                    padding
                ) * scaleX
            ),
            0,
            sourceWidth
        );

        const bottom = clamp(
            Math.ceil(
                (
                    region.y +
                    region.height +
                    padding
                ) * scaleY
            ),
            0,
            sourceHeight
        );

        if (right <= left || bottom <= top) {
            throw new Error("Empty mapped crop");
        }

        return Object.freeze({
            x: left,
            y: top,
            width: right - left,
            height: bottom - top
        });
    }

    Object.defineProperty(
        globalThis,
        "FMOCRLabelScoringShape",
        {
            value: Object.freeze({
                scoreCandidates,
                mapToSource,
                limits: LIMITS
            }),
            writable: false,
            configurable: false
        }
    );
})();
