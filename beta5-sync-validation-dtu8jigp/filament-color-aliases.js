"use strict";

(function (root) {
    const rules = Object.freeze([
        Object.freeze({
            brand: "Bambu Lab",
            material: "PETG Basic",
            code: "30403",
            canonicalColor: "Dark Beige",
            aliases: Object.freeze(["Flesh"])
        })
    ]);

    function normalize(value) {
        if (
            typeof value !== "string" ||
            value.length > 160 ||
            /[\p{Cc}\p{Cf}\p{Cs}]/u.test(value)
        ) {
            return null;
        }

        return value
            .normalize("NFC")
            .toLowerCase()
            .replace(/\s+/gu, " ")
            .trim();
    }

    function findRule(product) {
        if (
            !product ||
            typeof product !== "object" ||
            Array.isArray(product)
        ) {
            return null;
        }

        const brand = normalize(product.brand);
        const material = normalize(product.material);
        const color = normalize(product.color);

        if (
            !brand ||
            !material ||
            !color ||
            typeof product.code !== "string" ||
            !/^[0-9]{5}$/.test(product.code)
        ) {
            return null;
        }

        return rules.find(rule =>
            normalize(rule.brand) === brand &&
            normalize(rule.material) === material &&
            rule.code === product.code &&
            (
                normalize(rule.canonicalColor) === color ||
                rule.aliases.some(
                    alias => normalize(alias) === color
                )
            )
        ) || null;
    }

    function canonicalColor(product) {
        const rule = findRule(product);

        return rule
            ? rule.canonicalColor
            : null;
    }

    function equivalent(left, right) {
        const a = findRule(left);
        const b = findRule(right);

        return a !== null && a === b;
    }

    function acceptedColors(product) {
        const rule = findRule(product);

        if (!rule) {
            return Object.freeze([]);
        }

        return Object.freeze([
            rule.canonicalColor,
            ...rule.aliases
        ]);
    }

    root.FMFilamentColorAliases = Object.freeze({
        rules,
        findRule,
        canonicalColor,
        equivalent,
        acceptedColors
    });

})(globalThis);
