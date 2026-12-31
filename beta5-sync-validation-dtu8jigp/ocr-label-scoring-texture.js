"use strict";

(() => {
    const LIMITS = Object.freeze({
        maxCandidates: 8,
        maxSelectedCandidates: 2,
        minimumScore: 0.55,
        baseWeight: 0.65,
        textureWeight: 0.35
    });

    function scoreCandidates(
        rgba,
        width,
        height,
        candidates,
        shape = "elongated"
    ) {
        const base =
            FMOCRLabelScoringShape.scoreCandidates(
                rgba,
                width,
                height,
                candidates,
                shape
            );

        if (
            base.ranked.length >
            LIMITS.maxCandidates
        ) {
            throw new RangeError(
                "Texture candidate limit exceeded"
            );
        }

        const ranked = base.ranked.map(region => {
            const texture =
                FMOCRLabelTexture.measure(
                    rgba,
                    width,
                    height,
                    region
                );

            const baseScore = region.score;
            const textureScore = texture.textureScore;

            if (
                !Number.isFinite(baseScore) ||
                !Number.isFinite(textureScore) ||
                baseScore < 0 ||
                baseScore > 1 ||
                textureScore < 0 ||
                textureScore > 1
            ) {
                throw new RangeError(
                    "Invalid candidate score"
                );
            }

            const score = Math.max(
                0,
                Math.min(
                    1,
                    baseScore * LIMITS.baseWeight +
                    textureScore * LIMITS.textureWeight
                )
            );

            return Object.freeze({
                ...region,
                shape,
                baseScore,
                textureScore,
                texture,
                score
            });
        });

        ranked.sort(
            (a, b) =>
                b.score - a.score ||
                b.baseScore - a.baseScore ||
                b.pixels - a.pixels ||
                a.y - b.y ||
                a.x - b.x
        );

        const selected = ranked
            .filter(
                item =>
                    item.score >= LIMITS.minimumScore
            )
            .slice(
                0,
                LIMITS.maxSelectedCandidates
            );

        return Object.freeze({
            base,
            ranked: Object.freeze(ranked),
            selected: Object.freeze(selected)
        });
    }

    function mapToSource(...args) {
        return FMOCRLabelScoringShape.mapToSource(
            ...args
        );
    }

    Object.defineProperty(
        globalThis,
        "FMOCRLabelScoringTexture",
        {
            value: Object.freeze({
                scoreCandidates,
                mapToSource,
                limits: LIMITS
            }),
            writable: false,
            configurable: false
        }
    );
})();
