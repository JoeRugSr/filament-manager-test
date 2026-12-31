"use strict";

(() => {
    const LIMITS = Object.freeze({
        maxWidth: 2000,
        maxHeight: 2000,
        maxPixels: 4000000,
        maxTextBytes: 65536,
        timeoutMs: 60000
    });

    const script = document.currentScript;

    if (!script || !script.src) {
        throw new Error("OCR controller location unavailable");
    }

    const workerURL = new URL(
        "./ocr-worker.js",
        script.src
    );

    if (workerURL.origin !== location.origin) {
        throw new Error("Invalid OCR worker origin");
    }

    let active = null;
    let nextId = 0;
    let disabled = false;

    function validateImage(image) {
        if (!image || typeof image !== "object") {
            throw new TypeError("Invalid OCR image");
        }

        const { width, height, pixels } = image;

        if (
            !Number.isSafeInteger(width) ||
            !Number.isSafeInteger(height) ||
            width < 1 ||
            height < 1 ||
            width > LIMITS.maxWidth ||
            height > LIMITS.maxHeight
        ) {
            throw new RangeError("Invalid OCR dimensions");
        }

        const count = width * height;

        if (
            count > LIMITS.maxPixels ||
            !(pixels instanceof Uint8Array) ||
            !(pixels.buffer instanceof ArrayBuffer) ||
            pixels.byteLength !== count
        ) {
            throw new TypeError("Invalid OCR pixels");
        }

        return {
            width,
            height,
            pixels: new Uint8Array(pixels)
        };
    }

    function validateResponse(data, id) {
        if (
            !data ||
            typeof data !== "object" ||
            data.id !== id
        ) {
            throw new Error("Invalid OCR response identifier");
        }

        if (data.type === "error") {
            throw new Error("Label recognition unavailable");
        }

        if (
            data.type !== "result" ||
            typeof data.text !== "string" ||
            data.text.length > LIMITS.maxTextBytes ||
            !Number.isInteger(data.confidence) ||
            data.confidence < 0 ||
            data.confidence > 100
        ) {
            throw new Error("Invalid OCR response");
        }

        if (
            new TextEncoder().encode(data.text).byteLength >
            LIMITS.maxTextBytes
        ) {
            throw new Error("OCR response exceeds limit");
        }

        return Object.freeze({
            text: data.text,
            confidence: data.confidence
        });
    }

    function settle(job, error, result) {
        if (active !== job || job.settled) return;

        job.settled = true;

        clearTimeout(job.timer);

        let terminationError = null;

        try {
            if (job.worker) {
                job.worker.onmessage = null;
                job.worker.onerror = null;
                job.worker.onmessageerror = null;
                job.worker.terminate();
            }
        } catch {
            disabled = true;
            terminationError = new Error(
                "OCR worker termination failed"
            );
        } finally {
            active = null;
        }

        if (terminationError) {
            job.reject(terminationError);
        } else if (error) {
            job.reject(error);
        } else {
            job.resolve(result);
        }
    }

    async function recognize(image) {
        if (disabled) {
            throw new Error(
                "OCR unavailable until application reload"
            );
        }

        if (active) {
            throw new Error("Recognition already in progress");
        }

        const validated = validateImage(image);

        if (nextId >= Number.MAX_SAFE_INTEGER) {
            throw new Error("OCR identifier limit reached");
        }

        const id = ++nextId;

        return new Promise((resolve, reject) => {
            const job = {
                id,
                worker: null,
                timer: null,
                settled: false,
                resolve,
                reject
            };

            active = job;

            try {
                job.timer = setTimeout(() => {
                    settle(
                        job,
                        new DOMException(
                            "Label recognition timed out",
                            "TimeoutError"
                        )
                    );
                }, LIMITS.timeoutMs);

                job.worker = new Worker(
                    workerURL.href,
                    { name: "filament-label-ocr" }
                );

                job.worker.onmessage = event => {
                    if (active !== job || job.settled) return;

                    try {
                        const result = validateResponse(
                            event.data,
                            id
                        );

                        settle(job, null, result);
                    } catch (error) {
                        settle(job, error);
                    }
                };

                job.worker.onerror = event => {
                    event.preventDefault();

                    settle(
                        job,
                        new Error("OCR worker failed")
                    );
                };

                job.worker.onmessageerror = () => {
                    settle(
                        job,
                        new Error("OCR message failed")
                    );
                };

                job.worker.postMessage({
                    type: "recognize",
                    id,
                    width: validated.width,
                    height: validated.height,
                    pixels: validated.pixels.buffer
                }, [validated.pixels.buffer]);

            } catch (error) {
                settle(job, error);
            }
        });
    }

    function cancel() {
        if (!active) return false;

        settle(
            active,
            new DOMException(
                "Recognition cancelled",
                "AbortError"
            )
        );

        return true;
    }

    const controller = Object.freeze({
        recognize,
        cancel,
        isBusy: () => active !== null,
        isAvailable: () => !disabled,
        limits: LIMITS
    });

    Object.defineProperty(window, "FMOCR", {
        value: controller,
        writable: false,
        configurable: false,
        enumerable: false
    });
})();
