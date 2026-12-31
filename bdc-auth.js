/*
Purpose: Shared Memberstack auth helpers for BCDC Webflow scripts.

Brief Logic: Reads the Memberstack `__ms` session cookie, sets window.BDC_API for
staging or production, and attaches Authorization: Bearer <token> on bdcFetch
calls to protected backend APIs. Also loads checkout student profiles early and
keeps a short-lived copy in sessionStorage for the same member and tab.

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
     * Read the Memberstack session JWT.
     * 2.0 keeps it in $memberstackDom / localStorage _ms-mid; 1.0 still uses the __ms cookie.
     * @returns {string|null}
     */
    function getMemberstackToken() {
        try {
            var api = global.$memberstackDom || global.$memberstack;
            if (api && typeof api.getMemberCookie === "function") {
                var cookieToken = api.getMemberCookie();
                if (cookieToken && typeof cookieToken.then !== "function") return cookieToken;
            }
        } catch (e) {}
        try {
            var storedMid = global.localStorage.getItem("_ms-mid");
            if (storedMid) return storedMid;
        } catch (e) {}
        var cookie = (global.document && global.document.cookie) || "";
        var match = cookie.match(/(?:^|;\s*)__ms=([^;]+)/);
        if (match) return decodeURIComponent(match[1]);
        match = cookie.match(/(?:^|;\s*)_ms-mid=([^;]+)/);
        return match ? decodeURIComponent(match[1]) : null;
    }

    /** Member id from either the 1.0 information blob or a 2.0 member object. */
    function storedMemberId(stored) {
        if (!stored) return "";
        return String((stored.information && stored.information.id) || stored.id || "");
    }

    /**
     * Keep localStorage.memberstack readable by pages that still expect information.id.
     * 2.0 members store email on auth.email and names on customFields.
     */
    function persistMemberstackCompat(member) {
        if (!member || !member.id) return;
        var custom = member.customFields || member.custom_fields || {};
        var email = (member.auth && member.auth.email) || member.email || (member.information && member.information.email) || "";
        var information = Object.assign({}, custom, member.information || {}, {
            id: member.id,
            email: email,
        });
        var compat = Object.assign({}, member, {
            id: member.id,
            email: email,
            information: information,
        });
        try {
            global.localStorage.setItem("memberstack", JSON.stringify(compat));
        } catch (e) {}
    }

    function syncMemberstackSession() {
        var api = global.$memberstackDom || global.$memberstack;
        if (!api || typeof api.getCurrentMember !== "function") return;
        api.getCurrentMember().then(function (result) {
            var member = result && (result.data || result);
            if (member && member.id) persistMemberstackCompat(member);
        }).catch(function () {});
    }

    function logoutMemberstack() {
        var api = global.$memberstackDom || global.$memberstack;
        if (api && typeof api.logout === "function") {
            return api.logout();
        }
        if (global.MemberStack && typeof global.MemberStack.logout === "function") {
            global.MemberStack.logout();
        }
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
        // Profile edits and checkout can add or change students, so drop the saved list
        if (PROFILE_WRITE_PATTERN.test(String(url))) {
            clearProfiles();
            return fetch(url, opts).then(
                function (response) {
                    clearProfiles();
                    return response;
                },
                function (error) {
                    clearProfiles();
                    throw error;
                }
            );
        }
        return fetch(url, opts);
    }

    var PROFILES_KEY = "bdcCheckoutProfiles";
    var PRE_REG_KEY = "bdcCheckoutPreRegistration";
    var PROFILES_MAX_AGE_MS = 5 * 60 * 1000;
    var PROFILE_WRITE_PATTERN = /\/(createAccount|addFamilyMember|addMember|createCheckoutId|checkoutUrl[A-Za-z]*)(?:[/?]|$)/;
    var CHECKOUT_PATH = /^\/(summer|programs)\/[^/]+/;
    var RESET_PATH = /^\/(payment-confirmation|log-in|sign-up)\/?$/;
    // Pages parents usually open right before checkout
    var PREFETCH_PATH = /^\/(portal\/(dashboard|home)|classes-overview|class-schedule|semester-programs|summer-camps|summer-overview|summer-catalog|student-journey|customized-track|fort-lee|glen-rock|livingston|online|westchester|white-plains)\/?$/;

    var apiMap = buildApiMap();
    var profilesGeneration = 0;
    var profilesRequest = null;

    function summerOverviewPath() {
        return (((global.location && global.location.pathname) || "").replace(/\/$/, "") || "/") === "/summer-overview";
    }

    // Head script runs before the CMS card paints, so hide that placeholder on cold start.
    function installSummerOverviewGuard() {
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
    }

    function revealSummerOverviewCatalog() {
        var doc = global.document;
        var guard = doc && doc.getElementById("bdc-summer-overview-guard");
        if (guard && guard.parentNode) guard.parentNode.removeChild(guard);
    }

    // Live summer-overview still loads the production footer script, so reveal
    // after that script hides its loader and the CMS placeholder is gone.
    function watchSummerOverviewReveal() {
        var doc = global.document;
        if (!summerOverviewPath() || !doc || typeof doc.querySelectorAll !== "function") return;
        var catalogReady = function () {
            var cards = doc.querySelectorAll(".section-classes-overview_class-details-new .class-detail-wrapper");
            if (!cards.length) return false;
            var loader = typeof doc.getElementById === "function" ? doc.getElementById("summer-overview-loader") : null;
            // Production catalog script hides this loader after the API list is in place
            if (loader && loader.style && loader.style.display === "none") return true;
            return !doc.getElementById("bdc-summer-overview-guard");
        };
        if (catalogReady()) {
            revealSummerOverviewCatalog();
            return;
        }
        if (typeof MutationObserver !== "function" || !doc.documentElement) return;
        var observer = new MutationObserver(function () {
            if (!catalogReady()) return;
            observer.disconnect();
            revealSummerOverviewCatalog();
        });
        observer.observe(doc.documentElement, {
            childList: true,
            subtree: true,
            attributes: true,
            attributeFilter: ["style", "aria-busy"],
        });
    }

    function startSummerOfferingForPage() {
        if (!summerOverviewPath() || global.BDCAuth.summerOfferingPromise) return;
        global.BDCAuth.summerOfferingPromise = bdcFetch(apiMap.class + "getSummerOffering").then(function (response) {
            if (!response.ok) throw new Error("Network response was not ok");
            return response.json();
        });
        global.BDCAuth.summerOfferingPromise.catch(function () {});
    }

    function readSession(key) {
        try {
            return global.sessionStorage.getItem(key);
        } catch (e) {
            return null;
        }
    }

    function writeSession(key, value) {
        try {
            if (value === null) global.sessionStorage.removeItem(key);
            else global.sessionStorage.setItem(key, value);
        } catch (e) {
            // Storage can be blocked; checkout then just waits for the network
        }
    }

    function clearProfiles() {
        // Bumping this stops an older in-flight response from refilling the cache
        profilesGeneration++;
        writeSession(PROFILES_KEY, null);
    }

    /** Member id when the token and the stored Memberstack profile agree and are current. */
    function signedInMemberId() {
        try {
            var search = (global.location && global.location.search) || "";
            // Admin peek shows another family, so it never uses this cache
            if (/[?&](peekToken|testMemberId)=/.test(search)) return "";
            var token = getMemberstackToken();
            if (!token) return "";
            var part = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
            var claims = JSON.parse(global.atob(part));
            var tokenId = String(claims.id || claims.memberId || "");
            if (!tokenId || !(claims.exp * 1000 > Date.now())) return "";
            var stored = JSON.parse(global.localStorage.getItem("memberstack") || "null");
            var storedId = storedMemberId(stored);
            // 2.0 may persist the member after Head runs; the JWT id is enough then.
            if (!storedId) return tokenId;
            return tokenId === storedId ? tokenId : "";
        } catch (e) {
            return "";
        }
    }

    function readCachedProfiles(memberId) {
        try {
            var entry = JSON.parse(readSession(PROFILES_KEY) || "null");
            if (!entry) return null;
            var age = Date.now() - entry.savedAt;
            if (entry.memberId !== memberId || entry.api !== apiMap.reporting ||
                !(age >= 0 && age < PROFILES_MAX_AGE_MS) || !Array.isArray(entry.profiles)) {
                writeSession(PROFILES_KEY, null);
                return null;
            }
            return entry.profiles;
        } catch (e) {
            writeSession(PROFILES_KEY, null);
            return null;
        }
    }

    /** One getCheckoutStudentProfiles GET per page; the result refreshes the cache. */
    function requestProfiles(memberId) {
        if (profilesRequest && profilesRequest.memberId === memberId) return profilesRequest;
        var generation = profilesGeneration;
        var request = { memberId: memberId, settled: false };
        request.promise = (async function () {
            var response = await bdcFetch(apiMap.reporting + "getCheckoutStudentProfiles/" + memberId);
            if (!response.ok) throw new Error("Network response was not ok");
            var data = await response.json();
            request.settled = true;
            if (Array.isArray(data) && generation === profilesGeneration && signedInMemberId() === memberId) {
                writeSession(PROFILES_KEY, JSON.stringify({
                    memberId: memberId,
                    api: apiMap.reporting,
                    savedAt: Date.now(),
                    profiles: data,
                }));
            }
            return data;
        })();
        // Nobody may be waiting yet; checkout still receives the same rejection
        request.promise.catch(function () {});
        profilesRequest = request;
        return request;
    }

    function hasNamedProfile(list) {
        return Array.isArray(list) && list.some(function (item) {
            return item && item.studentName;
        });
    }

    /** True while the Choose Student card is showing and the parent has not picked anything. */
    function pickerUntouched() {
        var card = global.document.getElementById("choose-student-card");
        if (!card || card.style.display !== "block") return false;
        if (!card.querySelector(".student-radio-option")) return false;
        if (card.querySelector('input[type="radio"]:checked')) return false;
        var select = global.document.getElementById("existing-students");
        return !select || select.value === "";
    }

    /** Drop the old dropdown listeners so checkout can render the list again. */
    function resetPickerDropdown() {
        var select = global.document.getElementById("existing-students");
        if (!select) return;
        var fresh = select.cloneNode(true);
        fresh.classList.remove("custom-select-hidden");
        // Checkout wraps the select on each render, so unwrap the previous one
        var wrapper = select.closest(".custom-select-display-wrapper") || select;
        wrapper.parentNode.replaceChild(fresh, wrapper);
    }

    /**
     * Student profiles for checkout. Returns the saved copy at once when there is one
     * and calls onRefresh later only if the server list changed before the parent chose.
     */
    function loadProfiles(memberId, onRefresh) {
        memberId = String(memberId || "");
        var request = requestProfiles(memberId);
        var cached = signedInMemberId() === memberId ? readCachedProfiles(memberId) : null;
        // An empty saved list opens the create form, which is awkward to swap out later
        if (request.settled || !hasNamedProfile(cached)) return request.promise;

        request.promise.then(function (fresh) {
            if (!onRefresh || !Array.isArray(fresh)) return;
            if (JSON.stringify(fresh) === JSON.stringify(cached)) return;
            // Let the first render finish before deciding whether to replace it
            global.setTimeout(function () {
                if (signedInMemberId() !== memberId || !pickerUntouched()) return;
                resetPickerDropdown();
                onRefresh(fresh);
            }, 0);
        }, function () {});
        return Promise.resolve(cached);
    }

    /** Remember pre-registration so semester pages skip a list they would not use. */
    function rememberPreRegistration(isOpen) {
        writeSession(PRE_REG_KEY, isOpen ? "1" : null);
    }

    function startProfilesForPage() {
        var path = (global.location && global.location.pathname) || "";
        var memberId = signedInMemberId();
        if (!memberId || RESET_PATH.test(path)) {
            clearProfiles();
            return;
        }
        var cached = readCachedProfiles(memberId);

        if (CHECKOUT_PATH.test(path)) {
            if (path.indexOf("/programs/") === 0 && readSession(PRE_REG_KEY)) return;
            // Runs from <head>, before the checkout bundle at the end of the page
            requestProfiles(memberId);
        } else if (PREFETCH_PATH.test(path) && !cached) {
            // Start now so a Register click is less likely to beat the student list
            requestProfiles(memberId);
        }
    }

    global.BDC_API = apiMap;
    global.getMemberstackToken = getMemberstackToken;
    global.bdcFetch = bdcFetch;
    // Footer still reads the old Head boolean for the staging disclaimer
    global.isStaging = isStagingHost();
    global.BDCAuth = {
        getToken: getMemberstackToken,
        bdcFetch: bdcFetch,
        api: global.BDC_API,
        isStaging: global.isStaging,
        loadCheckoutProfiles: loadProfiles,
        rememberPreRegistration: rememberPreRegistration,
        logout: logoutMemberstack,
        persistMember: persistMemberstackCompat,
    };
    global.bdcMemberstackLogout = logoutMemberstack;

    if (global.$memberstackReady) {
        syncMemberstackSession();
    } else if (global.document) {
        global.document.addEventListener("memberstack.ready", syncMemberstackSession, { once: true });
    }

    installSummerOverviewGuard();
    try {
        watchSummerOverviewReveal();
    } catch (e) {
        // Keep auth helpers working if the catalog watcher cannot start
    }
    try {
        startSummerOfferingForPage();
        global.document.addEventListener("click", function (event) {
            var target = event.target;
            if (target && target.closest && target.closest('a[href*="/ms/logout"]')) clearProfiles();
        }, true);
        // Register leaves the catalog immediately, so start the list on press
        global.document.addEventListener("pointerdown", function (event) {
            var target = event.target;
            var link = target && target.closest && target.closest("a[href]");
            if (!link || !/\/(summer|programs)\//.test(link.getAttribute("href") || "")) return;
            var memberId = signedInMemberId();
            if (memberId) requestProfiles(memberId);
        }, true);
        startProfilesForPage();
    } catch (e) {
        // Auth helpers above must keep working even if early loading fails
    }
})(typeof window !== "undefined" ? window : this);
