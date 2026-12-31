(()=>{
    "use strict";

    const EXPECTED_VERSION = "13.5.0";
    const SDK_URL = "./vendor/firebase.min.js";

    let pending = null;

    function verifySDK(sdk) {
        if (
            !sdk ||
            sdk.SDK_VERSION !== EXPECTED_VERSION ||
            !Array.isArray(sdk.apps) ||
            typeof sdk.initializeApp !== "function" ||
            typeof sdk.auth !== "function" ||
            typeof sdk.auth.GoogleAuthProvider !== "function" ||
            typeof sdk.firestore !== "function"
        ) {
            throw new Error("Unexpected or incompatible Firebase SDK");
        }

        return sdk;
    }

    function load() {
        if (pending) return pending;

        if (globalThis.firebase !== undefined) {
            return Promise.resolve().then(
                ()=>verifySDK(globalThis.firebase)
            );
        }

        pending = Promise.resolve().then(
            ()=>new Promise((resolve, reject)=>{
                const script = document.createElement("script");

                script.src = SDK_URL;
                script.async = true;

                function cleanup() {
                    script.onload = null;
                    script.onerror = null;
                }

                script.onload = ()=>{
                    cleanup();

                    try {
                        resolve(verifySDK(globalThis.firebase));
                    } catch (error) {
                        script.remove();
                        reject(error);
                    }
                };

                script.onerror = ()=>{
                    cleanup();
                    script.remove();
                    reject(new Error("Local Firebase SDK unavailable"));
                };

                try {
                    document.head.append(script);
                } catch (error) {
                    cleanup();
                    script.remove();
                    reject(error);
                }
            })
        ).catch(error=>{
            pending = null;
            throw error;
        });

        return pending;
    }

    Object.defineProperty(globalThis, "FMFirebaseLoader", {
        value: Object.freeze({load}),
        writable: false,
        configurable: false,
        enumerable: false
    });
})();
