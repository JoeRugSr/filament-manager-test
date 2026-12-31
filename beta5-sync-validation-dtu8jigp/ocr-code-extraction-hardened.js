"use strict";

(function (root) {
    const limits = Object.freeze({
        maxTextBytes: 65536,
        maxTextLength: 65536,
        maxOccurrences: 256,
        maxContextLength: 160,
        maxDescriptionLength: 80,
        maxFieldLineBreaks: 3
    });

    const encoder = new TextEncoder();

    function validateText(text) {
        if (typeof text !== "string") {
            throw new TypeError("OCR text must be a string.");
        }

        if (
            text.length > limits.maxTextLength ||
            encoder.encode(text).length > limits.maxTextBytes
        ) {
            throw new RangeError("OCR text exceeds limits.");
        }
    }

    function normalize(text) {
        return text
            .replace(/\r\n?/g, "\n")
            .replace(/[\uFF10-\uFF19]/g,
                c => String.fromCharCode(
                    c.charCodeAt(0) - 0xFEE0
                ))
            .replace(/\uFF1A/g, ":")
            .replace(/\uFF1D/g, "=")
            .replace(/\uFF08/g, "(")
            .replace(/\uFF09/g, ")")
            .replace(/[\u2010-\u2015\u2212\uFF0D]/g, "-")
            .replace(/[\u00A0\u2000-\u200A\u202F\u3000]/g, " ")
            .replace(/\p{Cf}/gu, "");
    }

    function extract(text) {
        validateText(text);

        const source = normalize(text);

        validateText(source);

        const contextual = new Map();
        const standalone = new Map();
        const rejected = [];
        const suppressed = [];
        const contextualPositions = new Set();

        let occurrenceCount = 0;

        function countOccurrence() {
            occurrenceCount++;

            if (occurrenceCount > limits.maxOccurrences) {
                throw new RangeError(
                    "Too many numeric OCR occurrences."
                );
            }
        }

        function add(map, code, index) {
            if (!map.has(code)) {
                map.set(code, []);
            }

            map.get(code).push(index);
        }

        function suppress(start, end, reason) {
            if (end > start) {
                suppressed.push({ start, end, reason });
            }
        }

        function suppressedReason(index, length) {
            const range = suppressed.find(
                r => index < r.end &&
                    index + length > r.start
            );

            return range ? range.reason : null;
        }

        function isBoundarySafe(index, length) {
            let before = "";
            let after = "";

            if (index > 0) {
                let previous = index - 1;
                const unit = source.charCodeAt(previous);

                if (
                    unit >= 0xDC00 &&
                    unit <= 0xDFFF &&
                    previous > 0
                ) {
                    const high =
                        source.charCodeAt(previous - 1);

                    if (
                        high >= 0xD800 &&
                        high <= 0xDBFF
                    ) {
                        previous--;
                    }
                }

                before = String.fromCodePoint(
                    source.codePointAt(previous)
                );
            }

            const next = index + length;

            if (next < source.length) {
                after = String.fromCodePoint(
                    source.codePointAt(next)
                );
            }

            const embedded = /[\p{L}\p{N}\p{M}_]/u;
            const surrogate = /[\uD800-\uDFFF]/u;

            return (
                !embedded.test(before) &&
                !embedded.test(after) &&
                !surrogate.test(before) &&
                !surrogate.test(after)
            );
        }

        function isBarcodeLike(index, length) {
            const left = source.slice(
                Math.max(0, index - 64), index
            );

            const right = source.slice(
                index + length, index + length + 64
            );

            if (
                /\d[ \t]*[-./:][ \t]*$/.test(left) ||
                /^[ \t]*[-./:][ \t]*\d/.test(right)
            ) {
                return true;
            }

            // Examine complete adjacent numeric groups.
            // Never classify a truncated group as a
            // different numeric observation.
            const code = source.slice(
                index, index + length
            );

            const groups = [code];

            let cursor = index;

            while (cursor > 0) {
                const boundary = cursor;

                while (
                    cursor > 0 &&
                    /[ \t]/.test(source[cursor - 1])
                ) {
                    cursor--;
                }

                if (cursor === boundary) {
                    break;
                }

                const groupEnd = cursor;

                while (
                    cursor > 0 &&
                    /[0-9]/.test(source[cursor - 1])
                ) {
                    cursor--;
                }

                if (cursor === groupEnd) {
                    break;
                }

                groups.unshift(
                    source.slice(cursor, groupEnd)
                );

                if (
                    groups.length >
                    limits.maxOccurrences
                ) {
                    throw new RangeError(
                        "Too many adjacent numeric groups."
                    );
                }
            }

            cursor = index + length;

            while (cursor < source.length) {
                const boundary = cursor;

                while (
                    cursor < source.length &&
                    /[ \t]/.test(source[cursor])
                ) {
                    cursor++;
                }

                if (cursor === boundary) {
                    break;
                }

                const groupStart = cursor;

                while (
                    cursor < source.length &&
                    /[0-9]/.test(source[cursor])
                ) {
                    cursor++;
                }

                if (cursor === groupStart) {
                    break;
                }

                groups.push(
                    source.slice(groupStart, cursor)
                );

                if (
                    groups.length >
                    limits.maxOccurrences
                ) {
                    throw new RangeError(
                        "Too many adjacent numeric groups."
                    );
                }
            }

            const repeatedCode = groups.every(
                group => group === code
            );

            const digits = groups.reduce(
                (total, group) => total + group.length,
                0
            );

            return (
                !repeatedCode &&
                groups.length >= 3 &&
                digits >= 12
            );
        }

        // Explicit barcode fields are not filament codes.
        const barcodeFields =
            /\b(?:barcode|bar[ \t]+code|upc(?:-a|-e)?|ean(?:-8|-13)?|gtin)\b[ \t]*[:=]?[ \t]*(?:\n[ \t]*)?([0-9][0-9 \t./:-]*)/gi;

        let barcode;

        while ((barcode = barcodeFields.exec(source)) !== null) {
            countOccurrence();

            const start =
                barcode.index +
                barcode[0].length -
                barcode[1].length;

            suppress(
                start,
                start + barcode[1].length,
                "explicit-barcode-field"
            );
        }

        // Recognize plain and parenthesized code fields.
        const fields = /\bfilament[ \t]+code\b/gi;

        let field;

        while ((field = fields.exec(source)) !== null) {
            countOccurrence();

            const start = field.index + field[0].length;

            const prefix = source.slice(
                Math.max(0, field.index - 48),
                field.index
            );

            const tail = source.slice(
                start,
                start + limits.maxContextLength
            );

            // Reject explicitly negated or prefixed wording.
            if (
                /\b(?:not(?:[ \t]+an?)?|non|no|fake|invalid|incorrect)[ \t-]*(?:a[ \t]+)?$/i
                    .test(prefix)
            ) {
                const lineEnd = source.indexOf("\n", start);

                suppress(
                    start,
                    lineEnd === -1
                        ? source.length
                        : lineEnd,
                    "negated-field"
                );

                continue;
            }

            let cursor = 0;

            function skipHorizontal() {
                while (
                    cursor < tail.length &&
                    /[ \t]/.test(tail[cursor])
                ) {
                    cursor++;
                }
            }

            skipHorizontal();

            // Example: FEARS (Filament Code) 13603
            if (
                /\([ \t]*$/.test(prefix) &&
                tail[cursor] === ")"
            ) {
                cursor++;
                skipHorizontal();
            }

            // Suppress descriptive numbers even when the
            // description is malformed or has no valid code.
            if (tail[cursor] === "(") {
                const descriptionStart = cursor;
                let depth = 0;
                let nested = false;
                let closed = false;

                while (
                    cursor < tail.length &&
                    cursor - descriptionStart <=
                        limits.maxDescriptionLength + 1 &&
                    tail[cursor] !== "\n"
                ) {
                    const char = tail[cursor++];

                    if (char === "(") {
                        depth++;

                        if (depth > 1) {
                            nested = true;
                        }
                    } else if (char === ")") {
                        depth--;

                        if (depth === 0) {
                            closed = true;
                            break;
                        }
                    }
                }

                if (!closed || nested) {
                    const lineEnd =
                        source.indexOf("\n", start);

                    suppress(
                        start + descriptionStart,
                        lineEnd === -1
                            ? source.length
                            : lineEnd,
                        "malformed-field-description"
                    );

                    continue;
                }

                suppress(
                    start + descriptionStart,
                    start + cursor,
                    "field-description"
                );

                skipHorizontal();
            }

            if (/[:=]/.test(tail[cursor] || "")) {
                cursor++;
                skipHorizontal();
            }

            let lineBreaks = 0;

            while (
                tail[cursor] === "\n" &&
                lineBreaks < limits.maxFieldLineBreaks
            ) {
                cursor++;
                lineBreaks++;
                skipHorizontal();
            }

            const match = tail.slice(cursor).match(
                /^([0-9]{5})(?![\p{L}\p{N}\p{M}_])/u
            );

            if (!match) {
                continue;
            }

            const code = match[1];
            const index = start + cursor;

            if (
                !isBoundarySafe(index, code.length) ||
                isBarcodeLike(index, code.length) ||
                suppressedReason(index, code.length)
            ) {
                continue;
            }

            add(contextual, code, index);
            contextualPositions.add(index);
        }

        const numbers = /[0-9]{5}/g;

        let number;

        while ((number = numbers.exec(source)) !== null) {
            countOccurrence();

            const code = number[0];
            const index = number.index;

            if (contextualPositions.has(index)) {
                continue;
            }

            let reason = suppressedReason(
                index, code.length
            );

            if (!reason && !isBoundarySafe(index, code.length)) {
                reason = "embedded-token";
            }

            if (!reason && isBarcodeLike(index, code.length)) {
                reason = "barcode-like-fragment";
            }

            if (reason) {
                rejected.push(Object.freeze({
                    code,
                    index,
                    reason
                }));

                continue;
            }

            add(standalone, code, index);
        }

        function records(map) {
            return Object.freeze(
                Array.from(map, ([code, positions]) =>
                    Object.freeze({
                        code,
                        occurrences: positions.length,
                        positions: Object.freeze(
                            positions.slice()
                        )
                    })
                )
            );
        }

        return Object.freeze({
            contextualCodes: records(contextual),
            standaloneCodes: records(standalone),
            rejected: Object.freeze(rejected),
            distinctCodes: Object.freeze(
                Array.from(new Set([
                    ...contextual.keys(),
                    ...standalone.keys()
                ]))
            ),
            contextualConflict: contextual.size > 1,
            numericConflict: new Set([
                ...contextual.keys(),
                ...standalone.keys()
            ]).size > 1,
            positionBasis: "normalized-text",
            requiresUserVerification: true
        });
    }

    root.FMOCRCodeExtractionHardened = Object.freeze({
        extract,
        limits
    });

})(globalThis);
