"use strict";

const CACHE = "fm-live-beta5-sync-dtu8jigp-v155-b9-excel-firebase-ocr-local-5";
const ASSETS = [
    "./filament-alias-conflicts.js",
    "./filament-alias-comparison.js",
    "./filament-alias-sync-policy.js",
    "./filament-alias-baseline.js",
    "./filament-auth-session.js",
    "./filament-inventory-generation.js",
    "./filament-transaction-guard.js",
    "./filament-operation-lifecycle.js",
    "./filament-pending-inspection.js",
    "./filament-pending-storage.js",
    "./filament-baseline-inspection.js",
    "./filament-baseline-storage.js",
    "./filament-pending-completion.js",

    "./",
    "./index.html",
    "install.js?v=155b9",
    "catalog.js?v=155b9",
    "excel.js?v=155b9",
    "seed.js?v=155b9",
    "library.js?v=155b9",
    "security.js?v=155b9",
    "app.js?v=155b9",
    "colors.js?v=155b9",
    "merge.js?v=155b9",
    "cloud-test.js?v=155b9",
    "./manifest.json",
    "./icon.png",
    "./icon512.png",
    "./filament-library.json",
    "./vendor/exceljs.min.js",
    "firebase-loader.js?v=155b9",
    "./vendor/firebase.min.js",
    "./ocr-image-header.js",
    "./ocr-label-lighting.js",
    "./ocr-label-detector-compact.js",
    "./ocr-label-scoring-shape.js",
    "./ocr-label-texture.js",
    "./ocr-label-scoring-texture.js",
    "./ocr-label-directional.js",
    "./ocr-label-scoring-directional.js",
    "./ocr-label-refined-directional.js",
    "./ocr-label-refined-fallback.js",
    "./ocr-image-crop.js",
    "./ocr-image-candidates.js",
    "./ocr-image-rotation.js",
    "./ocr-image-orientation.js",
    "./ocr-attempt-planner.js",
    "./ocr-recognition-evidence.js",
    "./ocr-controller.js",
    "./ocr-code-extraction-hardened.js",
    "./filament-color-aliases.js",
    "./filament-inventory-matching.js",
    "./ocr-catalog-matching.js",
    "./ocr-product-evidence.js",
    "./ocr-identification.js",
    "./ocr-attempt-resolution.js",
    "./ocr-early-stop-policy.js",
    "./ocr-retry-executor-intelligent.js",
    "./ocr-scan-lifecycle.js",
    "./ocr-app-session.js",
    "./ocr-worker.js",
    "./vendor/ocr/filament-ocr.js",
    "./vendor/ocr/filament-ocr.wasm",
    "./vendor/ocr/eng.traineddata"
];


const ROOT = new URL(self.registration.scope);

const ASSET_URLS = new Set(
    ASSETS.map(asset => new URL(asset, ROOT).href)
);

const INDEX_URL = new URL(
    "index.html", ROOT
).href;

self.addEventListener("install", event => {
    event.waitUntil(
        caches.open(CACHE).then(
            cache => cache.addAll(
                ASSETS.map(asset => new Request(
                    new URL(asset, ROOT).href,
                    {
                        cache: "reload",
                        credentials: "same-origin",
                        redirect: "error"
                    }
                ))
            )
        )
    );
});

self.addEventListener("activate", event => {
    event.waitUntil(
        caches.keys().then(keys => Promise.all(
            keys.filter(key =>
                key.startsWith("fm-live-beta5-sync-dtu8jigp-v") &&
                key !== CACHE
            ).map(key => caches.delete(key))
        ))
    );
});

self.addEventListener("fetch", event => {
    const request = event.request;
    const url = new URL(request.url);

    if (
        request.method !== "GET" ||
        url.origin !== ROOT.origin ||
        !url.pathname.startsWith(ROOT.pathname)
    ) {
        return;
    }

    const appNavigation =
        request.mode === "navigate" &&
        (
            url.pathname === ROOT.pathname ||
            url.pathname === new URL(
                "index.html", ROOT
            ).pathname
        );

    if (appNavigation || ASSET_URLS.has(url.href)) {
        event.respondWith((async () => {
            const cache = await caches.open(CACHE);

            const response = await cache.match(
                appNavigation
                    ? INDEX_URL
                    : request
            );

            // Do not silently substitute a different
            // release's asset when a cached file is missing.
            return response || Response.error();
        })());

        return;
    }

    // Other same-origin requests retain normal
    // network access and existing cache fallback.
    event.respondWith(
        fetch(request).catch(async () => {
            const cache = await caches.open(CACHE);

            return await cache.match(request) ||
                Response.error();
        })
    );
});
