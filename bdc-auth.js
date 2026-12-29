/*
Purpose: Shared Memberstack auth helpers for BCDC Webflow scripts.

Brief Logic: Reads the Memberstack `__ms` session cookie, sets window.BDC_API for
staging or production, and attaches Authorization: Bearer <token> on bdcFetch
calls to protected backend APIs.

Load this script site-wide in Webflow BEFORE feature scripts that call AWS APIs.
Existing pages already call getMemberstackToken, window.BDC_API, bdcFetch, and isStaging.

Are there any dependent JS files: No (exposes window.BDCAuth, window.getMemberstackToken, window.bdcFetch, window.BDC_API, and window.isStaging)
*/
(function (global) {
    var STAGING_API = "https://staging.api.bergendebate.com";
    var PROD_API = "https://api.bergendebate.com";

    /**
     * Staging Webflow hosts use the staging API. Production stays on api.bergendebate.com.
     * @returns {boolean}
     */
    function isStagingHost() {
        var host = (global.location && global.location.hostname) || "";
        return host.indexOf("staging") !== -1 || host.indexOf("webflow.io") !== -1;
    }

    /**
     * Build the same BDC_API map Webflow Head code currently pastes on every page.
     * @returns {Object}
     */
    function buildApiMap() {
        var apiHost = isStagingHost() ? STAGING_API : PROD_API;
        return {
            member: apiHost + "/member/",
            paymentCheckout: apiHost + "/payment/",
            class: apiHost + "/class/",
            communication: apiHost + "/communication/",
            referral: apiHost + "/referral/",
            reporting: apiHost + "/reporting/",
            scheduler: apiHost + "/scheduler/",
        };
    }

    /**
     * Read the Memberstack 1.0 session JWT from the __ms cookie.
     * Returns null when the member is logged out, matching the current Webflow helper.
     * @returns {string|null}
     */
    function getMemberstackToken() {
        var cookie = (global.document && global.document.cookie) || "";
        var match = cookie.match(/(?:^|;\s*)__ms=([^;]+)/);
        return match ? decodeURIComponent(match[1]) : null;
    }

    /**
     * Copy caller headers into a plain object so Authorization can be added.
     * @param {HeadersInit|undefined} headers
     * @returns {Object}
     */
    function copyHeaders(headers) {
        var out = {};
        if (!headers) return out;
        // Headers.forEach works even when instanceof fails across script realms
        if (typeof headers.forEach === "function") {
            headers.forEach(function (value, key) {
                out[key] = value;
            });
            return out;
        }
        var keys = Object.keys(headers);
        for (var i = 0; i < keys.length; i++) {
            out[keys[i]] = headers[keys[i]];
        }
        return out;
    }

    /**
     * fetch() wrapper that sends the Memberstack bearer token when a session exists.
     * Logged-out pages still call public endpoints, so a missing token does not throw.
     * @param {RequestInfo|URL} url
     * @param {RequestInit} [options]
     * @returns {Promise<Response>}
     */
    async function bdcFetch(url, options) {
        var opts = Object.assign({}, options || {});
        var headers = copyHeaders(opts.headers);
        var token = getMemberstackToken();
        // Keep public catalog/signup calls working when nobody is logged in
        if (token) headers.Authorization = "Bearer " + token;
        opts.headers = headers;
        return fetch(url, opts);
    }

    global.BDC_API = buildApiMap();
    global.getMemberstackToken = getMemberstackToken;
    global.bdcFetch = bdcFetch;
    // Footer still reads the old Head boolean for the staging disclaimer
    global.isStaging = isStagingHost();
    global.BDCAuth = {
        getToken: getMemberstackToken,
        bdcFetch: bdcFetch,
        api: global.BDC_API,
        isStaging: global.isStaging,
    };

    function summerOverviewPath() {
        return (((global.location && global.location.pathname) || "").replace(/\/$/, "") || "/") === "/summer-overview";
    }

    // Head script runs before the CMS card paints, so hide that placeholder on cold start.
    (function installSummerOverviewGuard() {
        var doc = global.document;
        if (!summerOverviewPath() || !doc || doc.getElementById("bdc-summer-overview-guard")) return;
        var style = doc.createElement("style");
        style.id = "bdc-summer-overview-guard";
        style.textContent = ".section-classes-overview_class-details-new .class-detail-wrapper{display:none !important;}";
        (doc.head || doc.documentElement).appendChild(style);
        global.setTimeout(function () {
            var guard = doc.getElementById("bdc-summer-overview-guard");
            if (guard && guard.parentNode) guard.parentNode.removeChild(guard);
        }, 8000);
    })();

    (function watchSummerOverviewReveal() {
        var doc = global.document;
        if (!summerOverviewPath() || !doc || typeof doc.querySelectorAll !== "function") return;
        var catalogReady = function () {
            var cards = doc.querySelectorAll(".section-classes-overview_class-details-new .class-detail-wrapper");
            if (!cards.length) return false;
            var loader = doc.getElementById("summer-overview-loader");
            // Production catalog script hides this loader after the API list is in place
            if (loader && loader.style && loader.style.display === "none") return true;
            return !doc.getElementById("bdc-summer-overview-guard");
        };
        var reveal = function () {
            var guard = doc.getElementById("bdc-summer-overview-guard");
            if (guard && guard.parentNode) guard.parentNode.removeChild(guard);
        };
        if (catalogReady()) {
            reveal();
            return;
        }
        if (typeof MutationObserver !== "function" || !doc.documentElement) return;
        var observer = new MutationObserver(function () {
            if (!catalogReady()) return;
            observer.disconnect();
            reveal();
        });
        observer.observe(doc.documentElement, {
            childList: true,
            subtree: true,
            attributes: true,
            attributeFilter: ["style", "aria-busy"],
        });
    })();

    if (summerOverviewPath()) {
        global.BDCAuth.summerOfferingPromise = bdcFetch(global.BDC_API.class + "getSummerOffering").then(function (response) {
            if (!response.ok) throw new Error("Network response was not ok");
            return response.json();
        });
        global.BDCAuth.summerOfferingPromise.catch(function () {});
    }
})(typeof window !== "undefined" ? window : this);
