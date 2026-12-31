"use strict";

(() => {
    const LIMITS = Object.freeze({
        maxCandidates: 8,
        maxSelectedCandidates: 2,
        minimumScore: 0.55
    });

    function scoreCandidates(
        rgba,
        width,
        height,
        candidates,
        shape = "elongated"
    ) {
        const original =
            FMOCRLabelScoringTexture.scoreCandidates(
                rgba,
                width,
                height,
                candidates,
                shape
            );

        if (
            original.ranked.length >
            LIMITS.maxCandidates
        ) {
            throw new RangeError(
                "Directional candidate limit exceeded"
            );
        }

        const ranked = original.ranked.map(region => {
            const directional =
                FMOCRLabelDirectional.adjust(
                    region.score,
                    region.texture.horizontalEdgeDensity,
                    region.texture.verticalEdgeDensity
                );

            return Object.freeze({
                ...region,
                preDirectionalScore: region.score,
                directionalPenalty: directional.penalty,
                directional,
                score: directional.score
            });
        });

        ranked.sort(
            (a, b) =>
                b.score - a.score ||
                b.textureScore - a.textureScore ||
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
            base: original.base,
            ranked: Object.freeze(ranked),
            selected: Object.freeze(selected)
        });
    }

    function mapToSource(...args) {
        return FMOCRLabelScoringTexture
            .mapToSource(...args);
    }

    Object.defineProperty(
        globalThis,
        "FMOCRLabelScoringDirectional",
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
