(function (global) {
    "use strict";

    const LIMITS = Object.freeze({
        minimumEdgeTarget: 0.020,
        directionalRatioTarget: 0.20,
        maximumPenalty: 0.30
    });

    function clamp(value) {
        return Math.max(0, Math.min(1, value));
    }

    function validateUnit(value, name) {
        if (
            typeof value !== "number" ||
            !Number.isFinite(value) ||
            value < 0 ||
            value > 1
        ) {
            throw new RangeError(
                "Invalid " + name
            );
        }
    }

    function adjust(
        score,
        horizontalEdgeDensity,
        verticalEdgeDensity
    ) {
        validateUnit(score, "score");

        validateUnit(
            horizontalEdgeDensity,
            "horizontal edge density"
        );

        validateUnit(
            verticalEdgeDensity,
            "vertical edge density"
        );

        const minimum = Math.min(
            horizontalEdgeDensity,
            verticalEdgeDensity
        );

        const maximum = Math.max(
            horizontalEdgeDensity,
            verticalEdgeDensity
        );

        const ratio = maximum > 0
            ? minimum / maximum
            : 0;

        const edgeSupport = clamp(
            minimum / LIMITS.minimumEdgeTarget
        );

        const balanceSupport = clamp(
            ratio / LIMITS.directionalRatioTarget
        );

        const support = Math.min(
            edgeSupport,
            balanceSupport
        );

        const penalty =
            LIMITS.maximumPenalty * (1 - support);

        const adjustedScore = clamp(
            score * (1 - penalty)
        );

        return Object.freeze({
            originalScore: score,
            minimumEdgeDensity: minimum,
            directionalRatio: ratio,
            edgeSupport,
            balanceSupport,
            directionalSupport: support,
            penalty,
            score: adjustedScore
        });
    }

    global.FMOCRLabelDirectional = Object.freeze({
        adjust,
        limits: LIMITS
    });

})(globalThis);
