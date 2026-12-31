"use strict";

(function (root) {
    const limits = Object.freeze({
        maxCatalogEntries: 5000,
        maxInventoryEntries: 5000,
        maxFieldLength: 128,
        maxFieldBytes: 512
    });

    const encoder = new TextEncoder();

    function normalize(value) {
        return value
            .normalize("NFC")
            .toLowerCase()
            .replace(/\s+/gu, " ")
            .trim();
    }

    function validateField(value, name, allowEmpty) {
        if (typeof value !== "string") {
            throw new TypeError(
                `Invalid product field: ${name}`
            );
        }

        if (
            value.length > limits.maxFieldLength ||
            encoder.encode(value).length >
                limits.maxFieldBytes
        ) {
            throw new RangeError(
                `Product field exceeds limits: ${name}`
            );
        }

        if (/[\p{Cc}\p{Cf}\p{Cs}]/u.test(value)) {
            throw new TypeError(
                `Invalid product characters: ${name}`
            );
        }

        const clean = value.trim();

        if (!allowEmpty && !clean) {
            throw new TypeError(
                `Missing product field: ${name}`
            );
        }

        return clean;
    }

    function snapshot(entry, source) {
        if (
            !entry ||
            typeof entry !== "object" ||
            Array.isArray(entry)
        ) {
            throw new TypeError(
                "Invalid product entry."
            );
        }

        const brand = validateField(
            entry.brand, "brand", false
        );

        const material = validateField(
            entry.material, "material", false
        );

        const color = validateField(
            entry.color, "color", false
        );

        const code = validateField(
            entry.code, "code", source === "local"
        );

        if (
            source === "official" &&
            !/^[0-9]{5}$/.test(code)
        ) {
            throw new TypeError(
                "Invalid official filament code."
            );
        }

        return Object.freeze({
            brand,
            material,
            color,
            code,
            source
        });
    }

    function identityKey(entry) {
        const registry = root.FMFilamentColorAliases;

        if (!registry) {
            throw new Error(
                "Filament color alias registry unavailable."
            );
        }

        const canonical =
            registry.canonicalColor(entry);

        return JSON.stringify([
            normalize(entry.brand),
            normalize(entry.material),
            normalize(canonical || entry.color)
        ]);
    }

    function isCompatible(entry) {
        return !/2[.,]85/u.test(
            normalize(entry.material)
        );
    }

    function create(catalog, inventory) {
        if (
            !Array.isArray(catalog) ||
            !Array.isArray(inventory)
        ) {
            throw new TypeError(
                "Catalog and inventory must be arrays."
            );
        }

        if (
            catalog.length > limits.maxCatalogEntries ||
            inventory.length > limits.maxInventoryEntries
        ) {
            throw new RangeError(
                "Product collection exceeds limits."
            );
        }

        const byCode = new Map();
        const byIdentity = new Map();

        function insert(entry) {
            const key = identityKey(entry);

            if (!byIdentity.has(key)) {
                byIdentity.set(key, []);
            }

            byIdentity.get(key).push(entry);

            if (entry.code) {
                if (!byCode.has(entry.code)) {
                    byCode.set(entry.code, []);
                }

                byCode.get(entry.code).push(entry);
            }
        }

        for (const entry of catalog) {
            insert(snapshot(entry, "official"));
        }

        for (const entry of inventory) {
            insert(snapshot(entry, "local"));
        }

        function summarize(entries) {
            const identities = new Set(
                entries.map(identityKey)
            );

            const codes = new Set(
                entries
                    .map(e => e.code)
                    .filter(Boolean)
            );

            const sources = Object.freeze(
                Array.from(new Set(
                    entries.map(e => e.source)
                )).sort()
            );

            let status = "candidate";
            let reason = null;
            let product = null;

            if (entries.length === 0) {
                status = "unknown";
                reason = "no-product";

            } else if (identities.size > 1) {
                status = "conflict";
                reason = "code-identity-conflict";

            } else if (codes.size > 1) {
                status = "conflict";
                reason = "identity-code-conflict";

            } else if (
                entries.some(e => !isCompatible(e))
            ) {
                status = "excluded";
                reason = "incompatible-diameter";

            } else {
                const preferred =
                    entries.find(
                        e => e.source === "official"
                    ) ||
                    entries[0];

                product = Object.freeze({
                    brand: preferred.brand,
                    material: preferred.material,
                    color: preferred.color,
                    code: Array.from(codes)[0] || ""
                });
            }

            return Object.freeze({
                status,
                reason,
                product,
                sources,
                entryCount: entries.length,
                requiresUserVerification: true
            });
        }

        function lookupCode(code) {
            if (
                typeof code !== "string" ||
                !/^[0-9]{5}$/.test(code)
            ) {
                throw new TypeError(
                    "Expected a five-digit code."
                );
            }

            const direct = byCode.get(code) || [];

            if (direct.length === 0) {
                return summarize([]);
            }

            const identities = new Set(
                direct.map(identityKey)
            );

            const related = [];

            for (const key of identities) {
                related.push(
                    ...byIdentity.get(key)
                );
            }

            return summarize(related);
        }

        function lookupIdentity(brand, material, color) {
            const entry = {
                brand: validateField(
                    brand, "brand", false
                ),
                material: validateField(
                    material, "material", false
                ),
                color: validateField(
                    color, "color", false
                )
            };

            const related =
                byIdentity.get(identityKey(entry)) || [];

            if (related.length === 0) {
                return summarize([]);
            }

            // Check for conflicts involving the same code
            // under a different product identity.
            const expanded = new Set(related);
            const relatedCodes = new Set();

            for (const item of related) {
                if (item.code) {
                    relatedCodes.add(item.code);
                }
            }

            // Expand each distinct code only once.
            for (const code of relatedCodes) {
                for (
                    const other of
                    byCode.get(code) || []
                ) {
                    expanded.add(other);
                }
            }

            return summarize(Array.from(expanded));
        }

        return Object.freeze({
            lookupCode,
            lookupIdentity,
            counts: Object.freeze({
                catalog: catalog.length,
                inventory: inventory.length,
                identities: byIdentity.size,
                codes: byCode.size
            })
        });
    }

    root.FMOCRCatalogMatching = Object.freeze({
        create,
        limits
    });

})(globalThis);
