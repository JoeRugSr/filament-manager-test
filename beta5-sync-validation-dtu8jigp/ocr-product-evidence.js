"use strict";

(function (root) {
    const limits = Object.freeze({
        maxTextBytes: 65536,
        maxTextLength: 65536,
        maxEntries: 10000,
        maxFieldLength: 128
    });

    const encoder = new TextEncoder();

    function normalize(value) {
        return value
            .normalize("NFC")
            .toLowerCase()
            .replace(/\s+/gu, " ")
            .trim();
    }

    function field(value, allowEmpty = false) {
        if (typeof value !== "string") {
            throw new TypeError("Invalid evidence field.");
        }

        if (value.length > limits.maxFieldLength) {
            throw new RangeError("Evidence field too long.");
        }

        if (/[\p{Cc}\p{Cf}\p{Cs}]/u.test(value)) {
            throw new TypeError("Invalid field characters.");
        }

        const clean = normalize(value);

        if (!allowEmpty && !clean) {
            throw new TypeError("Empty evidence field.");
        }

        return clean;
    }

    function escapeRegex(value) {
        return value.replace(
            /[.*+?^${}()|[\]\\]/g,
            "\\$&"
        );
    }

    function canonicalBrand(value) {
        const brand = field(value);

        if (brand === "bambu") {
            return "bambu lab";
        }

        return brand;
    }

    function create(catalog, inventory) {
        if (
            !Array.isArray(catalog) ||
            !Array.isArray(inventory)
        ) {
            throw new TypeError(
                "Product collections must be arrays."
            );
        }

        if (
            catalog.length + inventory.length >
            limits.maxEntries
        ) {
            throw new RangeError(
                "Too many evidence entries."
            );
        }

        const brands = new Map();
        const materials = new Map();
        const colors = new Map();

        function add(map, phrase, canonical) {
            if (!map.has(phrase)) {
                map.set(phrase, new Set());
            }

            map.get(phrase).add(canonical);
        }

        for (const entry of [...catalog, ...inventory]) {
            if (!entry || typeof entry !== "object") {
                throw new TypeError(
                    "Invalid evidence product."
                );
            }

            const brand = canonicalBrand(entry.brand);
            const material = field(entry.material);
            const color = field(entry.color);

            add(brands, brand, brand);
            add(materials, material, material);
            add(colors, color, color);
        }

        // Known manufacturers can contradict a proposed
        // identity even when absent from local inventory.
        for (const brand of [
            "bambu lab",
            "sunlu",
            "polymaker",
            "esun",
            "overture",
            "hatchbox",
            "creality",
            "elegoo",
            "prusament",
            "anycubic",
            "eryone",
            "voxelpla"
        ]) {
            add(brands, brand, brand);
        }

        add(brands, "bambu", "bambu lab");

        // Detect base materials without treating them as
        // equivalent to a more specific product variant.
        for (const material of [
            "pla", "petg", "abs", "asa", "tpu",
            "pc", "pa", "hips", "pva", "pp"
        ]) {
            add(materials, material, material);
        }

        const aliasRegistry =
            root.FMFilamentColorAliases;

        if (!aliasRegistry) {
            throw new Error(
                "Filament color alias registry unavailable."
            );
        }

        for (const rule of aliasRegistry.rules) {
            for (const alias of rule.aliases) {
                const phrase = field(alias);
                add(colors, phrase, phrase);
            }
        }

        function compile(map) {
            return Array.from(map, ([phrase, values]) => ({
                phrase,
                values: Array.from(values),
                regex: new RegExp(
                    "(?<![\\p{L}\\p{N}\\p{M}_])" +
                    escapeRegex(phrase) +
                    "(?![\\p{L}\\p{N}\\p{M}_+])",
                    "gu"
                )
            }));
        }

        const dictionaries = {
            brand: compile(brands),
            material: compile(materials),
            color: compile(colors)
        };

        function find(text, dictionary) {
            const hits = [];

            for (const item of dictionary) {
                item.regex.lastIndex = 0;

                let match;

                while (
                    (match = item.regex.exec(text)) !== null
                ) {
                    hits.push({
                        start: match.index,
                        end: match.index + match[0].length,
                        values: item.values
                    });

                    if (hits.length > 4096) {
                        throw new RangeError(
                            "Too many textual evidence hits."
                        );
                    }
                }
            }

            // Prefer complete phrases over contained
            // shorter phrases, e.g. Sky Blue over Blue.
            hits.sort(
                (a, b) =>
                    (b.end - b.start) -
                    (a.end - a.start) ||
                    a.start - b.start
            );

            const selected = [];

            for (const hit of hits) {
                const contained = selected.some(
                    other =>
                        hit.start >= other.start &&
                        hit.end <= other.end
                );

                if (!contained) {
                    selected.push(hit);
                }
            }

            return Array.from(new Set(
                selected.flatMap(hit => hit.values)
            )).sort();
        }

        function inspect(text) {
            if (typeof text !== "string") {
                throw new TypeError(
                    "OCR text must be a string."
                );
            }

            if (
                text.length > limits.maxTextLength ||
                encoder.encode(text).length >
                    limits.maxTextBytes
            ) {
                throw new RangeError(
                    "OCR text exceeds evidence limits."
                );
            }

            const clean = normalize(text);

            return Object.freeze({
                brands: Object.freeze(
                    find(clean, dictionaries.brand)
                ),
                materials: Object.freeze(
                    find(clean, dictionaries.material)
                ),
                colors: Object.freeze(
                    find(clean, dictionaries.color)
                )
            });
        }

        function evaluate(text, product) {
            if (
                !product ||
                typeof product !== "object"
            ) {
                throw new TypeError(
                    "Expected a proposed product."
                );
            }

            const expected = {
                brand: canonicalBrand(product.brand),
                material: field(product.material),
                color: field(product.color)
            };

            const observed = inspect(text);

            const brandMatch =
                observed.brands.includes(expected.brand);

            const materialMatch =
                observed.materials.includes(
                    expected.material
                );

            const acceptedColors = new Set([
                expected.color,
                ...aliasRegistry.acceptedColors(product)
                    .map(normalize)
            ]);

            const colorMatch =
                observed.colors.some(
                    value => acceptedColors.has(value)
                );

            function baseMaterial(value) {
                return value.split(/[ \t]+/)[0];
            }

            const materialPartial =
                !materialMatch &&
                observed.materials.some(
                    value =>
                        value ===
                        baseMaterial(expected.material)
                );

            const brandConflict =
                observed.brands.some(
                    value => value !== expected.brand
                );

            const materialConflict =
                observed.materials.some(
                    value =>
                        value !== expected.material &&
                        value !==
                            baseMaterial(expected.material)
                );

            const colorConflict =
                observed.colors.some(
                    value => !acceptedColors.has(value)
                );

            const conflict =
                brandConflict ||
                materialConflict ||
                colorConflict;

            const fullMatch =
                brandMatch &&
                materialMatch &&
                colorMatch &&
                !conflict;

            return Object.freeze({
                observed,

                matches: Object.freeze({
                    brand: brandMatch,
                    material: materialMatch,
                    materialPartial,
                    color: colorMatch
                }),

                conflicts: Object.freeze({
                    brand: brandConflict,
                    material: materialConflict,
                    color: colorConflict
                }),

                conflict,
                fullMatch,
                requiresUserVerification: true
            });
        }

        return Object.freeze({
            inspect,
            evaluate,

            counts: Object.freeze({
                brandPhrases: brands.size,
                materialPhrases: materials.size,
                colorPhrases: colors.size
            })
        });
    }

    root.FMOCRProductEvidence = Object.freeze({
        create,
        limits
    });

})(globalThis);
