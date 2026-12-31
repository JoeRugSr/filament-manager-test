"use strict";

(() => {
    const LIMITS = Object.freeze({
        maxFileBytes: 20 * 1024 * 1024,
        maxSourceWidth: 8192,
        maxSourceHeight: 8192,
        maxSourcePixels: 50000000,
        maxOutputWidth: 2000,
        maxOutputHeight: 2000,
        maxOutputPixels: 4000000,
        preprocessingTimeoutMs: 20000
    });

    function validateDimensions(width, height) {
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
                "Image dimensions exceed supported limits"
            );
        }
    }

    function inspectPNG(bytes) {
        const signature = [
            137, 80, 78, 71, 13, 10, 26, 10
        ];

        if (
            bytes.length < 33 ||
            !signature.every((value, i) => bytes[i] === value)
        ) {
            throw new Error("Invalid PNG signature");
        }

        const view = new DataView(
            bytes.buffer,
            bytes.byteOffset,
            bytes.byteLength
        );

        if (
            view.getUint32(8) !== 13 ||
            view.getUint32(12) !== 0x49484452
        ) {
            throw new Error("Invalid PNG header");
        }

        const width = view.getUint32(16);
        const height = view.getUint32(20);

        validateDimensions(width, height);

        const bitDepth = bytes[24];
        const colorType = bytes[25];

        const allowedDepths = {
            0: [1, 2, 4, 8, 16],
            2: [8, 16],
            3: [1, 2, 4, 8],
            4: [8, 16],
            6: [8, 16]
        };

        if (
            !allowedDepths[colorType]?.includes(bitDepth) ||
            bytes[26] !== 0 ||
            bytes[27] !== 0 ||
            bytes[28] > 1
        ) {
            throw new Error("Unsupported PNG header");
        }

        return Object.freeze({
            format: "png",
            mimeType: "image/png",
            width,
            height
        });
    }

    function inspectJPEG(bytes) {
        if (
            bytes.length < 4 ||
            bytes[0] !== 0xff ||
            bytes[1] !== 0xd8
        ) {
            throw new Error("Invalid JPEG signature");
        }

        const supportedSOF = new Set([
            0xc0, 0xc1, 0xc2
        ]);

        const allSOF = new Set([
            0xc0, 0xc1, 0xc2, 0xc3,
            0xc5, 0xc6, 0xc7,
            0xc9, 0xca, 0xcb,
            0xcd, 0xce, 0xcf
        ]);

        let offset = 2;
        let segments = 0;
        let dimensions = null;

        while (offset < bytes.length) {
            if (++segments > 4096) {
                throw new Error("Too many JPEG header segments");
            }

            if (bytes[offset++] !== 0xff) {
                throw new Error("Invalid JPEG marker");
            }

            while (
                offset < bytes.length &&
                bytes[offset] === 0xff
            ) {
                offset++;
            }

            if (offset >= bytes.length) {
                throw new Error("Truncated JPEG marker");
            }

            const marker = bytes[offset++];

            if (
                marker === 0x00 ||
                marker === 0xd8 ||
                marker === 0xd9 ||
                marker === 0x01 ||
                (marker >= 0xd0 && marker <= 0xd7)
            ) {
                throw new Error("Unexpected JPEG header marker");
            }

            if (offset + 2 > bytes.length) {
                throw new Error("Truncated JPEG segment");
            }

            const length =
                bytes[offset] * 256 + bytes[offset + 1];

            if (
                length < 2 ||
                offset + length > bytes.length
            ) {
                throw new Error("Invalid JPEG segment length");
            }

            if (allSOF.has(marker)) {
                if (
                    !supportedSOF.has(marker) ||
                    dimensions !== null ||
                    length < 8
                ) {
                    throw new Error("Unsupported JPEG frame");
                }

                const precision = bytes[offset + 2];

                const height =
                    bytes[offset + 3] * 256 +
                    bytes[offset + 4];

                const width =
                    bytes[offset + 5] * 256 +
                    bytes[offset + 6];

                const components = bytes[offset + 7];

                if (
                    precision !== 8 ||
                    ![1, 3, 4].includes(components) ||
                    length !== 8 + 3 * components
                ) {
                    throw new Error(
                        "Unsupported JPEG frame configuration"
                    );
                }

                validateDimensions(width, height);

                dimensions = { width, height };
            }

            if (marker === 0xda) {
                if (!dimensions) {
                    throw new Error("Missing JPEG frame");
                }

                return Object.freeze({
                    format: "jpeg",
                    mimeType: "image/jpeg",
                    ...dimensions
                });
            }

            offset += length;
        }

        throw new Error("Incomplete JPEG header");
    }

    function inspect(bytes, declaredType = "") {
        if (
            !(bytes instanceof Uint8Array) ||
            !(bytes.buffer instanceof ArrayBuffer) ||
            bytes.byteLength < 4 ||
            bytes.byteLength > LIMITS.maxFileBytes
        ) {
            throw new TypeError("Invalid image buffer");
        }

        let result;

        if (
            bytes[0] === 0xff &&
            bytes[1] === 0xd8
        ) {
            result = inspectJPEG(bytes);
        } else if (
            bytes[0] === 137 &&
            bytes[1] === 80 &&
            bytes[2] === 78 &&
            bytes[3] === 71
        ) {
            result = inspectPNG(bytes);
        } else {
            throw new Error(
                "Unsupported image format. Use JPEG or PNG."
            );
        }

        if (
            typeof declaredType !== "string" ||
            (
                declaredType !== "" &&
                declaredType.toLowerCase() !== result.mimeType
            )
        ) {
            throw new Error("Image type does not match content");
        }

        return result;
    }

    function outputDimensions(width, height) {
        validateDimensions(width, height);

        const scale = Math.min(
            1,
            LIMITS.maxOutputWidth / width,
            LIMITS.maxOutputHeight / height,
            Math.sqrt(
                LIMITS.maxOutputPixels / (width * height)
            )
        );

        return Object.freeze({
            width: Math.max(1, Math.floor(width * scale)),
            height: Math.max(1, Math.floor(height * scale))
        });
    }

    Object.defineProperty(globalThis, "FMOCRImageHeader", {
        value: Object.freeze({
            inspect,
            outputDimensions,
            limits: LIMITS
        }),
        writable: false,
        configurable: false
    });
})();
