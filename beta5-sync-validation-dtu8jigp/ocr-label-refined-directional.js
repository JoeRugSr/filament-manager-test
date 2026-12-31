"use strict";

(() => {
    const LIMITS = Object.freeze({
        maxProfiles: 3,
        maxShapes: 2,
        maxDetectionPasses: 6,
        maxCandidatesPerPass: 8,
        maxCombinedCandidates: 48,
        maxRankedCandidates: 8,
        maxSelectedCandidates: 2,
        minimumScore: 0.55,
        overlapThreshold: 0.70
    });

    const SHAPES = Object.freeze([
        "elongated",
        "compact"
    ]);

    function overlap(a, b) {
        const w = Math.max(
            0,
            Math.min(
                a.x + a.width,
                b.x + b.width
            ) - Math.max(a.x, b.x)
        );

        const h = Math.max(
            0,
            Math.min(
                a.y + a.height,
                b.y + b.height
            ) - Math.max(a.y, b.y)
        );

        const intersection = w * h;

        const union =
            a.width * a.height +
            b.width * b.height -
            intersection;

        return union > 0
            ? intersection / union
            : 0;
    }

    function analyze(rgba, width, height) {
        const lighting =
            FMOCRLabelLighting.analyze(
                rgba, width, height
            );

        if (
            lighting.profiles.length < 1 ||
            lighting.profiles.length >
                LIMITS.maxProfiles
        ) {
            throw new RangeError(
                "Invalid lighting profile count"
            );
        }

        const combined = [];
        const passes = [];

        let standard = null;

        for (
            let p = 0;
            p < lighting.profiles.length;
            p++
        ) {
            const profile = lighting.profiles[p];

            for (
                let s = 0;
                s < SHAPES.length;
                s++
            ) {
                const shape = SHAPES[s];

                const detected =
                    FMOCRLabelDetectorCompact.detect(
                        rgba,
                        width,
                        height,
                        profile,
                        shape
                    );

                if (
                    detected.candidates.length >
                    LIMITS.maxCandidatesPerPass
                ) {
                    throw new RangeError(
                        "Candidate limit exceeded"
                    );
                }

                const scored =
                    FMOCRLabelScoringDirectional
                        .scoreCandidates(
                            rgba,
                            width,
                            height,
                            detected.candidates,
                            shape
                        );

                if (p === 0 && s === 0) {
                    standard = scored.base;
                }

                passes.push(Object.freeze({
                    profile: profile.name,
                    shape,
                    regionCount:
                        detected.regionCount,
                    retainedCandidates:
                        detected.candidates.length,
                    selectedCandidates:
                        scored.selected.length
                }));

                for (const item of scored.ranked) {
                    combined.push(Object.freeze({
                        ...item,
                        profile: profile.name,
                        profileIndex: p,
                        shapeIndex: s
                    }));
                }
            }
        }

        if (
            passes.length >
                LIMITS.maxDetectionPasses ||
            combined.length >
                LIMITS.maxCombinedCandidates
        ) {
            throw new RangeError(
                "Combined detection limit exceeded"
            );
        }

        combined.sort(
            (a, b) =>
                b.score - a.score ||
                b.textureScore - a.textureScore ||
                b.baseScore - a.baseScore ||
                a.profileIndex - b.profileIndex ||
                a.shapeIndex - b.shapeIndex ||
                b.pixels - a.pixels ||
                a.y - b.y ||
                a.x - b.x
        );

        const unique = [];

        for (const candidate of combined) {
            if (unique.some(existing =>
                overlap(existing, candidate) >=
                LIMITS.overlapThreshold
            )) {
                continue;
            }

            unique.push(candidate);

            if (
                unique.length >=
                LIMITS.maxRankedCandidates
            ) break;
        }

        const selected = unique
            .filter(
                item =>
                    item.score >= LIMITS.minimumScore
            )
            .slice(
                0,
                LIMITS.maxSelectedCandidates
            );

        return Object.freeze({
            lighting,
            standard,
            passes: Object.freeze(passes),
            combinedCandidateCount:
                combined.length,
            ranked: Object.freeze(unique),
            selected: Object.freeze(selected)
        });
    }

    function mapToSource(...args) {
        return FMOCRLabelScoringDirectional
            .mapToSource(...args);
    }

    Object.defineProperty(
        globalThis,
        "FMOCRLabelRefinedDirectional",
        {
            value: Object.freeze({
                analyze,
                mapToSource,
                limits: LIMITS
            }),
            writable: false,
            configurable: false
        }
    );
})();
