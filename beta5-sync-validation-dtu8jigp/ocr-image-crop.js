(function () {
    "use strict";

    const LIMITS = Object.freeze({
        maxSourceWidth: 8192,
        maxSourceHeight: 8192,
        maxSourcePixels: 50000000,
        maxOutputWidth: 2000,
        maxOutputHeight: 2000,
        maxOutputPixels: 4000000,
        maxCandidates: 2,
        maxCombinedPixels: 8000000
    });

    function validateSource(width, height) {
        if (
            !Number.isSafeInteger(width) ||
            !Number.isSafeInteger(height) ||
            width < 1 ||
            height < 1 ||
            width > LIMITS.maxSourceWidth ||
            height > LIMITS.maxSourceHeight ||
            width * height > LIMITS.maxSourcePixels
        ) {
            throw new RangeError(
                "Invalid crop source dimensions."
            );
        }
    }

    function validateCrop(
        crop,
        sourceWidth,
        sourceHeight
    ) {
        validateSource(
            sourceWidth,
            sourceHeight
        );

        if (!crop || typeof crop !== "object") {
            throw new TypeError(
                "Invalid crop region."
            );
        }

        const {
            x,
            y,
            width,
            height
        } = crop;

        if (
            !Number.isSafeInteger(x) ||
            !Number.isSafeInteger(y) ||
            !Number.isSafeInteger(width) ||
            !Number.isSafeInteger(height) ||
            x < 0 ||
            y < 0 ||
            width < 1 ||
            height < 1 ||
            x >= sourceWidth ||
            y >= sourceHeight ||
            width > sourceWidth - x ||
            height > sourceHeight - y
        ) {
            throw new RangeError(
                "Crop region exceeds source bounds."
            );
        }

        return Object.freeze({
            x,
            y,
            width,
            height
        });
    }

    function plan(
        crops,
        sourceWidth,
        sourceHeight
    ) {
        validateSource(
            sourceWidth,
            sourceHeight
        );

        if (
            !Array.isArray(crops) ||
            crops.length < 1 ||
            crops.length > LIMITS.maxCandidates
        ) {
            throw new RangeError(
                "Invalid crop candidate count."
            );
        }

        const header =
            globalThis.FMOCRImageHeader;

        if (
            !header ||
            typeof header.outputDimensions !==
                "function"
        ) {
            throw new Error(
                "Image header component unavailable."
            );
        }

        let combinedPixels = 0;

        const candidates = crops.map(item => {
            const crop = validateCrop(
                item,
                sourceWidth,
                sourceHeight
            );

            const output =
                header.outputDimensions(
                    crop.width,
                    crop.height
                );

            const width = output.width;
            const height = output.height;
            const pixels = width * height;

            if (
                !Number.isSafeInteger(width) ||
                !Number.isSafeInteger(height) ||
                width < 1 ||
                height < 1 ||
                width > LIMITS.maxOutputWidth ||
                height > LIMITS.maxOutputHeight ||
                width > crop.width ||
                height > crop.height ||
                pixels > LIMITS.maxOutputPixels
            ) {
                throw new RangeError(
                    "Invalid crop output dimensions."
                );
            }

            combinedPixels += pixels;

            if (
                combinedPixels >
                LIMITS.maxCombinedPixels
            ) {
                throw new RangeError(
                    "Combined crop pixel limit exceeded."
                );
            }

            return Object.freeze({
                crop,
                width,
                height,
                pixelCount: pixels
            });
        });

        return Object.freeze({
            sourceWidth,
            sourceHeight,
            combinedPixels,
            candidates: Object.freeze(candidates)
        });
    }

    function toGrayscale(rgba, width, height) {
        if (
            !Number.isSafeInteger(width) ||
            !Number.isSafeInteger(height) ||
            width < 1 ||
            height < 1 ||
            width > LIMITS.maxOutputWidth ||
            height > LIMITS.maxOutputHeight ||
            width * height >
                LIMITS.maxOutputPixels
        ) {
            throw new RangeError(
                "Invalid grayscale dimensions."
            );
        }

        const count = width * height;

        if (
            !(rgba instanceof Uint8ClampedArray) ||
            !(rgba.buffer instanceof ArrayBuffer) ||
            rgba.byteLength !== count * 4
        ) {
            throw new TypeError(
                "Invalid crop pixel buffer."
            );
        }

        const pixels = new Uint8Array(count);

        for (
            let index = 0, offset = 0;
            index < count;
            index++, offset += 4
        ) {
            const luminance = (
                77 * rgba[offset] +
                150 * rgba[offset + 1] +
                29 * rgba[offset + 2] +
                128
            ) >> 8;

            const alpha = rgba[offset + 3];

            pixels[index] = Math.round(
                (
                    luminance * alpha +
                    255 * (255 - alpha)
                ) / 255
            );
        }

        return pixels;
    }

    function extract(bitmap, crop) {
        if (
            !bitmap ||
            typeof bitmap !== "object"
        ) {
            throw new TypeError(
                "Invalid source bitmap."
            );
        }

        const planned = plan(
            [crop],
            bitmap.width,
            bitmap.height
        ).candidates[0];

        const region = planned.crop;

        const canvas =
            document.createElement("canvas");

        try {
            canvas.width = planned.width;
            canvas.height = planned.height;

            const context = canvas.getContext(
                "2d",
                {
                    alpha: false,
                    willReadFrequently: true
                }
            );

            if (!context) {
                throw new Error(
                    "Crop canvas unavailable."
                );
            }

            context.fillStyle = "#ffffff";

            context.fillRect(
                0,
                0,
                planned.width,
                planned.height
            );

            context.imageSmoothingEnabled = true;
            context.imageSmoothingQuality = "high";

            context.drawImage(
                bitmap,
                region.x,
                region.y,
                region.width,
                region.height,
                0,
                0,
                planned.width,
                planned.height
            );

            const rgba = context.getImageData(
                0,
                0,
                planned.width,
                planned.height
            ).data;

            const pixels = toGrayscale(
                rgba,
                planned.width,
                planned.height
            );

            return Object.freeze({
                width: planned.width,
                height: planned.height,
                pixels,
                sourceCrop: region
            });
        } finally {
            canvas.width = 0;
            canvas.height = 0;
        }
    }

    Object.defineProperty(
        globalThis,
        "FMOCRImageCrop",
        {
            value: Object.freeze({
                validateCrop,
                plan,
                toGrayscale,
                extract,
                limits: LIMITS
            }),
            writable: false,
            configurable: false,
            enumerable: false
        }
    );
})();
