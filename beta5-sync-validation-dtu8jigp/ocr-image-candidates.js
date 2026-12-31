(function () {
    "use strict";

    const LIMITS = Object.freeze({
        maxFileBytes: 20971520,
        maxSourceWidth: 8192,
        maxSourceHeight: 8192,
        maxSourcePixels: 50000000,
        maxPreviewWidth: 640,
        maxPreviewHeight: 640,
        maxPreviewPixels: 409600,
        maxCandidates: 2,
        maxCombinedPixels: 8000000,
        preprocessingBudgetMs: 20000
    });

    let active = null;

    function dependencies() {
        const header =
            globalThis.FMOCRImageHeader;

        const detector =
            globalThis.FMOCRLabelRefinedFallback;

        const crop =
            globalThis.FMOCRImageCrop;

        if (
            !header ||
            typeof header.inspect !== "function" ||
            !detector ||
            typeof detector.analyze !== "function" ||
            typeof detector.mapToSource !== "function" ||
            !crop ||
            typeof crop.plan !== "function" ||
            typeof crop.extract !== "function"
        ) {
            throw new Error(
                "Preprocessing dependencies unavailable."
            );
        }

        return {header, detector, crop};
    }

    function validateFile(file) {
        if (
            !(file instanceof Blob) ||
            !Number.isSafeInteger(file.size) ||
            file.size < 1 ||
            file.size > LIMITS.maxFileBytes
        ) {
            throw new TypeError(
                "Invalid photograph file."
            );
        }

        if (
            file.type !== "" &&
            file.type !== "image/jpeg" &&
            file.type !== "image/png"
        ) {
            throw new TypeError(
                "Only JPEG and PNG photographs supported."
            );
        }
    }

    function interruptionError(reason) {
        const error = new Error(
            reason === "cancelled"
                ? "Image preprocessing cancelled."
                : "Image preprocessing deadline exceeded."
        );

        error.name = reason === "cancelled"
            ? "AbortError"
            : "TimeoutError";

        return error;
    }

    function interrupt(job, reason) {
        if (
            active !== job ||
            job.reason !== null
        ) {
            return false;
        }

        job.reason = reason;

        job.rejectInterruption(
            interruptionError(reason)
        );

        return true;
    }

    function checkJob(job) {
        if (job.reason !== null) {
            throw interruptionError(job.reason);
        }

        if (
            performance.now() >= job.deadline
        ) {
            interrupt(job, "deadline");

            throw interruptionError("deadline");
        }
    }

    function validateBitmap(bitmap, inspected) {
        if (!bitmap) {
            throw new Error(
                "Image decoding returned no bitmap."
            );
        }

        const width = bitmap.width;
        const height = bitmap.height;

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
                "Decoded photograph exceeds limits."
            );
        }

        const original =
            width === inspected.width &&
            height === inspected.height;

        const rotated =
            width === inspected.height &&
            height === inspected.width;

        if (!original && !rotated) {
            throw new Error(
                "Decoded dimensions differ from header."
            );
        }
    }

    function previewDimensions(width, height) {
        const scale = Math.min(
            1,
            LIMITS.maxPreviewWidth / width,
            LIMITS.maxPreviewHeight / height
        );

        return Object.freeze({
            width: Math.max(
                1, Math.floor(width * scale)
            ),
            height: Math.max(
                1, Math.floor(height * scale)
            )
        });
    }

    function detectLabels(bitmap, detector, job) {
        const dimensions = previewDimensions(
            bitmap.width,
            bitmap.height
        );

        const width = dimensions.width;
        const height = dimensions.height;

        const canvas =
            document.createElement("canvas");

        try {
            canvas.width = width;
            canvas.height = height;

            const context = canvas.getContext(
                "2d",
                {
                    alpha: false,
                    willReadFrequently: true
                }
            );

            if (!context) {
                throw new Error(
                    "Detection canvas unavailable."
                );
            }

            context.fillStyle = "#ffffff";
            context.fillRect(0, 0, width, height);

            context.imageSmoothingEnabled = true;
            context.imageSmoothingQuality = "low";

            context.drawImage(
                bitmap,
                0,
                0,
                width,
                height
            );

            checkJob(job);

            const rgba = context.getImageData(
                0,
                0,
                width,
                height
            ).data;

            if (
                !(rgba instanceof Uint8ClampedArray) ||
                !(rgba.buffer instanceof ArrayBuffer) ||
                rgba.byteLength !== width * height * 4
            ) {
                throw new TypeError(
                    "Invalid detection preview pixels."
                );
            }

            const detection = detector.analyze(
                rgba,
                width,
                height
            );

            checkJob(job);

            if (
                !detection ||
                !Array.isArray(detection.selected) ||
                detection.selected.length >
                    LIMITS.maxCandidates
            ) {
                throw new Error(
                    "Invalid label detection result."
                );
            }

            const crops = detection.selected.map(
                region => detector.mapToSource(
                    region,
                    width,
                    height,
                    bitmap.width,
                    bitmap.height
                )
            );

            return {
                width,
                height,
                crops,
                detectedCount: crops.length
            };
        } finally {
            canvas.width = 0;
            canvas.height = 0;
        }
    }

    async function processImage(file, job, deps) {
        let bitmap = null;

        try {
            checkJob(job);

            const buffer = await file.arrayBuffer();

            checkJob(job);

            if (
                !(buffer instanceof ArrayBuffer) ||
                buffer.byteLength !== file.size ||
                buffer.byteLength >
                    LIMITS.maxFileBytes
            ) {
                throw new Error(
                    "Invalid photograph byte buffer."
                );
            }

            const inspected = deps.header.inspect(
                new Uint8Array(buffer),
                file.type
            );

            checkJob(job);

            if (
                typeof createImageBitmap !==
                    "function"
            ) {
                throw new Error(
                    "Image decoding unavailable."
                );
            }

            bitmap = await createImageBitmap(
                file,
                {
                    imageOrientation: "from-image"
                }
            );

            checkJob(job);

            validateBitmap(bitmap, inspected);

            const sourceWidth = bitmap.width;
            const sourceHeight = bitmap.height;

            const detection = detectLabels(
                bitmap,
                deps.detector,
                job
            );

            checkJob(job);

            const fullImageFallback =
                detection.crops.length === 0;

            const regions = fullImageFallback
                ? [{
                    x: 0,
                    y: 0,
                    width: sourceWidth,
                    height: sourceHeight
                }]
                : detection.crops;

            const plan = deps.crop.plan(
                regions,
                sourceWidth,
                sourceHeight
            );

            if (
                plan.combinedPixels >
                    LIMITS.maxCombinedPixels
            ) {
                throw new RangeError(
                    "Combined candidate limit exceeded."
                );
            }

            const candidates = [];

            let combinedPixels = 0;

            for (const item of plan.candidates) {
                checkJob(job);

                const extracted = deps.crop.extract(
                    bitmap,
                    item.crop
                );

                checkJob(job);

                if (
                    extracted.width !== item.width ||
                    extracted.height !== item.height ||
                    !(extracted.pixels instanceof Uint8Array) ||
                    !(extracted.pixels.buffer instanceof ArrayBuffer) ||
                    extracted.pixels.byteLength !==
                        item.pixelCount
                ) {
                    throw new Error(
                        "Invalid extracted candidate."
                    );
                }

                combinedPixels +=
                    extracted.pixels.byteLength;

                if (
                    combinedPixels >
                        LIMITS.maxCombinedPixels
                ) {
                    throw new RangeError(
                        "Combined extracted pixel limit exceeded."
                    );
                }

                candidates.push(extracted);
            }

            checkJob(job);

            return Object.freeze({
                sourceWidth,
                sourceHeight,
                previewWidth: detection.width,
                previewHeight: detection.height,
                detectedCount: detection.detectedCount,
                fullImageFallback,
                combinedPixels,
                candidates: Object.freeze(candidates),
                elapsedMs:
                    performance.now() - job.started
            });
        } finally {
            try {
                if (bitmap) bitmap.close();
            } finally {
                clearTimeout(job.timer);

                if (active === job) {
                    active = null;
                }
            }
        }
    }

    async function prepare(file) {
        if (active) {
            throw new Error(
                "Image preprocessing already active."
            );
        }

        validateFile(file);

        const deps = dependencies();

        let rejectInterruption;

        const interruption = new Promise(
            (_, reject) => {
                rejectInterruption = reject;
            }
        );

        const started = performance.now();

        const job = {
            started,
            deadline:
                started +
                LIMITS.preprocessingBudgetMs,
            reason: null,
            rejectInterruption,
            timer: null
        };

        active = job;

        job.timer = setTimeout(
            () => interrupt(job, "deadline"),
            LIMITS.preprocessingBudgetMs
        );

        const processing = processImage(
            file,
            job,
            deps
        );

        return Promise.race([
            processing,
            interruption
        ]);
    }

    function cancel() {
        if (!active) return false;

        return interrupt(active, "cancelled");
    }

    Object.defineProperty(
        globalThis,
        "FMOCRImageCandidates",
        {
            value: Object.freeze({
                prepare,
                cancel,
                isBusy: () => active !== null,
                limits: LIMITS
            }),
            writable: false,
            configurable: false,
            enumerable: false
        }
    );
})();
