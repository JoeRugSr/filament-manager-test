"use strict";

(() => {
    const LIMITS = Object.freeze({
        maxPrimaryPasses: 6,
        maxFallbackProfiles: 2,
        maxFallbackPasses: 4,
        maxDetectionPasses: 10,
        maxCandidatesPerPass: 8,
        maxCombinedCandidates: 80,
        maxRankedCandidates: 8,
        maxSelectedCandidates: 2,
        minimumScore: 0.55,
        overlapThreshold: 0.70
    });

    const PROFILES = Object.freeze([
        Object.freeze({
            name: "fallback-95",
            luminance: 95,
            minimumChannel: 55,
            maximumChroma: 65
        }),
        Object.freeze({
            name: "fallback-75",
            luminance: 75,
            minimumChannel: 55,
            maximumChroma: 65
        })
    ]);

    const SHAPES = Object.freeze([
        "elongated",
        "compact"
    ]);

    function sameProfile(a, b) {
        return (
            a.luminance === b.luminance &&
            a.minimumChannel === b.minimumChannel &&
            a.maximumChroma === b.maximumChroma
        );
    }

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
        const primary =
            FMOCRLabelRefinedDirectional.analyze(
                rgba, width, height
            );

        if (primary.selected.length > 0) {
            return primary;
        }

        if (
            primary.lighting.opaquePixels < 40 ||
            primary.lighting.neutralPixels < 40
        ) {
            return primary;
        }

        const profiles = PROFILES.filter(
            profile => !primary.lighting.profiles.some(
                existing => sameProfile(
                    existing, profile
                )
            )
        );

        if (profiles.length === 0) {
            return primary;
        }

        const passes = [...primary.passes];
        const combined = [...primary.ranked];

        let fallbackPasses = 0;
        let fallbackCandidates = 0;

        for (let p = 0; p < profiles.length; p++) {
            const profile = profiles[p];

            for (let s = 0; s < SHAPES.length; s++) {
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
                        "Fallback candidate limit exceeded"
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

                if (
                    scored.ranked.length >
                    LIMITS.maxCandidatesPerPass
                ) {
                    throw new RangeError(
                        "Fallback ranking limit exceeded"
                    );
                }

                fallbackPasses++;

                passes.push(Object.freeze({
                    profile: profile.name,
                    shape,
                    regionCount: detected.regionCount,
                    retainedCandidates:
                        detected.candidates.length,
                    selectedCandidates:
                        scored.selected.length,
                    fallback: true
                }));

                for (const item of scored.ranked) {
                    fallbackCandidates++;

                    combined.push(Object.freeze({
                        ...item,
                        profile: profile.name,
                        profileIndex:
                            primary.lighting.profiles.length + p,
                        shapeIndex: s,
                        fallback: true
                    }));
                }
            }
        }

        const combinedCandidateCount =
            primary.combinedCandidateCount +
            fallbackCandidates;

        if (
            fallbackPasses > LIMITS.maxFallbackPasses ||
            passes.length > LIMITS.maxDetectionPasses ||
            combinedCandidateCount >
                LIMITS.maxCombinedCandidates
        ) {
            throw new RangeError(
                "Fallback processing limit exceeded"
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

        for (const item of combined) {
            if (unique.some(existing =>
                overlap(existing, item) >=
                LIMITS.overlapThreshold
            )) {
                continue;
            }

            unique.push(item);

            if (
                unique.length >=
                LIMITS.maxRankedCandidates
            ) break;
        }

        const selected = unique
            .filter(
                item => item.score >= LIMITS.minimumScore
            )
            .slice(0, LIMITS.maxSelectedCandidates);

        return Object.freeze({
            ...primary,
            passes: Object.freeze(passes),
            combinedCandidateCount,
            ranked: Object.freeze(unique),
            selected: Object.freeze(selected),
            fallback: Object.freeze({
                attempted: true,
                profiles: Object.freeze(profiles),
                detectionPasses: fallbackPasses,
                combinedCandidates: fallbackCandidates,
                recovered: selected.length > 0
            })
        });
    }

    function mapToSource(...args) {
        return FMOCRLabelRefinedDirectional
            .mapToSource(...args);
    }

    Object.defineProperty(
        globalThis,
        "FMOCRLabelRefinedFallback",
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
