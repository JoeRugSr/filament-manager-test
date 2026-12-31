(function () {
    "use strict";

    const ANGLES = Object.freeze([
        0, 90, 180, 270
    ]);

    const LIMITS = Object.freeze({
        maxWidth: 2000,
        maxHeight: 2000,
        maxPixels: 4000000,
        supportedAngles: ANGLES
    });

    function validateImage(image) {
        if (!image || typeof image !== "object") {
            throw new TypeError("Invalid image.");
        }

        const width = image.width;
        const height = image.height;
        const pixels = image.pixels;

        if (
            !Number.isSafeInteger(width) ||
            !Number.isSafeInteger(height) ||
            width < 1 ||
            height < 1 ||
            width > LIMITS.maxWidth ||
            height > LIMITS.maxHeight
        ) {
            throw new RangeError(
                "Invalid image dimensions."
            );
        }

        const count = width * height;

        if (count > LIMITS.maxPixels) {
            throw new RangeError(
                "Image exceeds pixel limit."
            );
        }

        if (
            !(pixels instanceof Uint8Array) ||
            !(pixels.buffer instanceof ArrayBuffer) ||
            pixels.byteLength !== count
        ) {
            throw new TypeError(
                "Invalid grayscale pixel buffer."
            );
        }

        return { width, height, pixels, count };
    }

    function rotate(image, angle) {
        if (!ANGLES.includes(angle)) {
            throw new RangeError(
                "Unsupported rotation angle."
            );
        }

        const {
            width,
            height,
            pixels,
            count
        } = validateImage(image);

        const swap = angle === 90 || angle === 270;

        const outputWidth = swap ? height : width;
        const outputHeight = swap ? width : height;

        const output = new Uint8Array(count);

        if (angle === 0) {
            output.set(pixels);
        } else if (angle === 180) {
            for (let i = 0; i < count; i++) {
                output[count - 1 - i] = pixels[i];
            }
        } else {
            for (let y = 0; y < height; y++) {
                const row = y * width;

                for (let x = 0; x < width; x++) {
                    const source = row + x;

                    const destination =
                        angle === 90
                            ? x * height + height - 1 - y
                            : (width - 1 - x) * height + y;

                    output[destination] = pixels[source];
                }
            }
        }

        return Object.freeze({
            width: outputWidth,
            height: outputHeight,
            pixels: output
        });
    }

    Object.defineProperty(
        globalThis,
        "FMOCRImageRotation",
        {
            value: Object.freeze({
                rotate,
                limits: LIMITS
            }),
            writable: false,
            configurable: false,
            enumerable: false
        }
    );
})();
