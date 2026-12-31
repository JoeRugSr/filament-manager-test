"use strict";

(() => {
    const LIMITS = Object.freeze({
        maxWidth: 2000,
        maxHeight: 2000,
        maxPixels: 4000000,
        maxTextBytes: 65536,
        outputCapacity: 65537
    });

    const ASSETS = Object.freeze({
        "filament-ocr.js": Object.freeze({
            bytes: 68124,
            sha256: "25a9df96f7973f887342da8d5ffd8fb55016f8a20e0e5862be94ca7af5f166c7"
        }),
        "filament-ocr.wasm": Object.freeze({
            bytes: 1680218,
            sha256: "a60d47028325a4f714cc341862279f494569c11d670c3eee4f97a4883a339f7b"
        }),
        "eng.traineddata": Object.freeze({
            bytes: 5199098,
            sha256: "5dc5d8d640a212c9d6184921ba103b186f50e0fed9ee716c53e6b312b400d747"
        })
    });

    const ROOT = new URL(
        "./vendor/ocr/",
        self.location.href
    );

    let accepted = false;

    function validateRequest(request) {
        if (!request || request.type !== "recognize") {
            throw new Error("Invalid request");
        }

        const { id, width, height, pixels } = request;

        if (!Number.isSafeInteger(id) || id < 1) {
            throw new Error("Invalid job identifier");
        }

        if (
            !Number.isSafeInteger(width) ||
            !Number.isSafeInteger(height) ||
            width < 1 ||
            height < 1 ||
            width > LIMITS.maxWidth ||
            height > LIMITS.maxHeight
        ) {
            throw new Error("Invalid image dimensions");
        }

        const count = width * height;

        if (
            count > LIMITS.maxPixels ||
            !(pixels instanceof ArrayBuffer) ||
            pixels.byteLength !== count
        ) {
            throw new Error("Invalid pixel buffer");
        }

        return {
            id,
            width,
            height,
            pixels: new Uint8Array(pixels)
        };
    }

    async function verifiedAsset(name) {
        const expected = ASSETS[name];

        if (!expected || !self.crypto?.subtle) {
            throw new Error("Asset verification unavailable");
        }

        const url = new URL(name, ROOT);

        if (url.origin !== self.location.origin) {
            throw new Error("Invalid asset origin");
        }

        const response = await fetch(url.href, {
            credentials: "same-origin",
            redirect: "error"
        });

        if (!response.ok || !response.body) {
            throw new Error("OCR asset unavailable");
        }

        const reader = response.body.getReader();
        const bytes = new Uint8Array(expected.bytes);
        let offset = 0;

        try {
            while (true) {
                const { done, value } = await reader.read();

                if (done) break;

                if (offset + value.byteLength > bytes.length) {
                    throw new Error("OCR asset exceeds limit");
                }

                bytes.set(value, offset);
                offset += value.byteLength;
            }
        } catch (error) {
            await reader.cancel().catch(() => {});
            throw error;
        } finally {
            reader.releaseLock();
        }

        if (offset !== expected.bytes) {
            throw new Error("Incorrect OCR asset size");
        }

        const digest = await crypto.subtle.digest(
            "SHA-256",
            bytes
        );

        const hex = Array.from(new Uint8Array(digest))
            .map(byte => byte.toString(16).padStart(2, "0"))
            .join("");

        if (hex !== expected.sha256) {
            throw new Error("OCR asset integrity failure");
        }

        return bytes;
    }

    async function recognize(request) {
        const job = validateRequest(request);

        await verifiedAsset("filament-ocr.js");

        const wasm = await verifiedAsset(
            "filament-ocr.wasm"
        );

        const model = await verifiedAsset(
            "eng.traineddata"
        );

        importScripts(
            new URL("filament-ocr.js", ROOT).href
        );

        if (typeof createFilamentOCR !== "function") {
            throw new Error("OCR engine unavailable");
        }

        const denyNetwork = () => {
            throw new Error("Unexpected OCR network access");
        };

        self.fetch = denyNetwork;
        self.XMLHttpRequest = denyNetwork;

        const engine = await createFilamentOCR({
            wasmBinary: wasm,
            print: () => {},
            printErr: () => {}
        });

        if (engine._fm_ocr_interface_version() !== 1) {
            throw new Error("Unsupported OCR interface");
        }

        const allocations = [];

        function allocate(size) {
            const pointer = engine._malloc(size);

            if (!pointer) {
                throw new Error("OCR memory allocation failed");
            }

            allocations.push(pointer);

            return pointer;
        }

        try {
            const imagePointer = allocate(
                job.pixels.byteLength
            );

            const modelPointer = allocate(
                model.byteLength
            );

            const outputPointer = allocate(
                LIMITS.outputCapacity
            );

            const confidencePointer = allocate(4);

            engine.HEAPU8.set(
                job.pixels,
                imagePointer
            );

            engine.HEAPU8.set(
                model,
                modelPointer
            );

            engine.HEAPU8.fill(
                0,
                outputPointer,
                outputPointer + LIMITS.outputCapacity
            );

            engine.HEAP32[confidencePointer >>> 2] = -1;

            const status = engine._fm_ocr_recognize(
                imagePointer,
                job.pixels.byteLength,
                job.width,
                job.height,
                modelPointer,
                model.byteLength,
                outputPointer,
                LIMITS.outputCapacity,
                confidencePointer
            );

            if (status !== 0) {
                throw new Error("OCR recognition failed");
            }

            const output = engine.HEAPU8.subarray(
                outputPointer,
                outputPointer + LIMITS.outputCapacity
            );

            const end = output.indexOf(0);

            if (end < 0 || end > LIMITS.maxTextBytes) {
                throw new Error("Invalid OCR output length");
            }

            const text = new TextDecoder(
                "utf-8",
                { fatal: true }
            ).decode(output.subarray(0, end));

            const confidence =
                engine.HEAP32[confidencePointer >>> 2];

            if (
                !Number.isInteger(confidence) ||
                confidence < 0 ||
                confidence > 100
            ) {
                throw new Error("Invalid OCR confidence");
            }

            return {
                type: "result",
                id: job.id,
                text,
                confidence
            };
        } finally {
            for (const pointer of allocations.reverse()) {
                engine._free(pointer);
            }
        }
    }

    self.onmessage = async event => {
        if (accepted) return;

        accepted = true;

        const id = Number.isSafeInteger(event.data?.id)
            ? event.data.id
            : null;

        try {
            const result = await recognize(event.data);
            self.postMessage(result);
        } catch {
            self.postMessage({
                type: "error",
                id,
                message: "Label recognition unavailable."
            });
        } finally {
            self.close();
        }
    };
})();
