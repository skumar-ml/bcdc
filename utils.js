/*

Purpose: Utility functions and helper methods used across BCDC scripts. Provides common functionality for modal management, credit data fetching, and API calls.

Brief Logic: Provides static methods for showing/closing modals, fetching credit balance data, handling Bergen credits modal interactions, and general utility functions for API calls and DOM manipulation.

Are there any dependent JS files: No

*/
if (typeof window.bdcMemberstackLogout !== "function") {
    window.bdcMemberstackLogout = async function () {
        // 2.0 first; keep 1.0 logout until that snippet is retired.
        if (window.$memberstackDom && typeof window.$memberstackDom.logout === "function") {
            await window.$memberstackDom.logout();
            return;
        }
        if (window.MemberStack && typeof window.MemberStack.logout === "function") {
            window.MemberStack.logout();
        }
    };
}

class Utils {
    
    // Initializes the Utils class
    constructor() {
        console.log("Utils constructor");
    }

    /**
     * Fetches data from an API endpoint and returns the JSON response
     * @param {string} endpoint - The API endpoint to call
     * @param {string} apiBaseUrl - The base URL for the API
     * @returns {Promise<Object>} - The JSON data from the API response
     * @throws {Error} - Throws an error if the network request fails
     */
    async fetchData(endpoint, apiBaseUrl) {
        try {
            const result = await Utils.sharedJsonGet(`${apiBaseUrl}${endpoint}`);
            if (!result.ok) {
                throw new Error("Network response was not ok");
            }
            return result.data;
        } catch (error) {
            console.error("Error fetching data:", error);
            throw error;
        }
    }

    /**
     * One in-flight GET per URL for this page load.
     * Dashboard, sidebar, and credits all hit the same member endpoints.
     * @param {string} url
     * @returns {Promise<{ok: boolean, status: number, data: *, text: string}>}
     */
    static sharedJsonGet(url) {
        if (!url) {
            return Promise.reject(new Error("Missing URL"));
        }
        window.__bdcJsonGetCache = window.__bdcJsonGetCache || {};
        if (!window.__bdcJsonGetCache[url]) {
            window.__bdcJsonGetCache[url] = (async () => {
                const runner = typeof bdcFetch === "function" ? bdcFetch : fetch;
                const response = await runner(url);
                const text = await response.text();
                let data = null;
                try {
                    data = text ? JSON.parse(text) : null;
                } catch (parseError) {
                    // getPortalDetail returns this plain-text sentinel for empty families
                    if (String(text).trim() === "No data Found") {
                        data = "No data Found";
                    } else {
                        throw parseError;
                    }
                }
                return {
                    ok: response.ok,
                    status: response.status,
                    data: data,
                    text: text,
                };
            })().catch((error) => {
                // Failed calls must not stick; the next caller should retry
                delete window.__bdcJsonGetCache[url];
                throw error;
            });
        }
        return window.__bdcJsonGetCache[url];
    }

    /**
     * Handles the Bergen credits modal functionality
     * Sets up event listeners for closing the modal and fetches credit data
     * @param {string} webflowMemberId - The Webflow member ID to fetch credits for
     * @returns {Promise<void>}
     */
    static async handleBergenCreditsModal(webflowMemberId) {
        // Validate webflowMemberId parameter
        if (!webflowMemberId || typeof webflowMemberId !== 'string') {
            console.error("Invalid webflowMemberId provided");
            return;
        }

        // Create an instance to access private methods
        const instance = new Utils();
        
        // Get the Bergen credits modal element
        const bergenCreditsModal = document.getElementById("bergen-credits-modal");
        
        if (bergenCreditsModal) {
            Utils.setupBergenCreditsModalHandlers();
        }

        // Fetch credits data using private method
        try {
            const creditsData = await instance.#getCreditsData(webflowMemberId);
            console.log("Credits data:", creditsData);
            
            // Update the UI with the fetched credit data
            if (creditsData) {
                Utils.updateCreditData(creditsData);
            }
        } catch (error) {
            console.error("Error fetching credits data:", error);
        }
    }
   
    // Calculates and updates the discounted price
    static calculateDiscountPrice() {
        const creditPriceEl = document.querySelector('[data-credit="amount"]');
        const totalDepositPriceEl = document.querySelector(".current-price-gray");
        const totalCurrentPriceEl = document.querySelector(".current-price-text-red");

        if (!creditPriceEl || !totalDepositPriceEl || !totalCurrentPriceEl) return;

        // Credit amount
        const creditPrice = parseFloat(
            creditPriceEl.textContent.replace(/[^0-9.]/g, "")
        );
        console.log("Credit price:", creditPrice);

         if (isNaN(creditPrice)) creditPrice = 0;

        // Format & update UI for credit price
        creditPriceEl.textContent = `$${creditPrice.toFixed(2)}`;

        // Total price amount
        const depositPrice = parseFloat(
            totalDepositPriceEl.textContent.replace(/[^0-9.]/g, "")
        );
        console.log("Total Deposit price:", depositPrice);

        // Discount
        var finalPrice = depositPrice - creditPrice;
        finalPrice = (finalPrice < 0) ? 0 : finalPrice;
        finalPrice = finalPrice.toFixed(2);

        // Set discounted value
        totalCurrentPriceEl.textContent = `$${finalPrice}`;
    }


    /**
     * Dollar amount from getCreditBalance.
     * No wallet yet comes back as creditBalance: null, which is $0.
     * @param {Object|null} creditsData
     * @returns {number|null} null when the payload is present but unreadable
     */
    static readCreditAmount(creditsData) {
        // Missing wallet is a normal empty balance, not a failed lookup.
        if (!creditsData || creditsData.creditBalance == null) {
            return 0;
        }
        const amount = creditsData.creditBalance.creditBalance;
        if (amount === undefined || amount === null || amount === "") {
            return 0;
        }
        const n = Number(amount);
        return Number.isFinite(n) ? n : null;
    }

    /**
     * Updates the credit amount displayed in the UI
     * Finds all elements with data-credit="amount" and updates their text content
     * @param {Object} creditsData - The credits data object containing creditBalance
     * @param {Object} creditsData.creditBalance - The credit balance object
     * @param {number} creditsData.creditBalance.creditBalance - The actual credit balance value
     */
    static updateCreditData(creditsData) {
        const creditAmount = Utils.readCreditAmount(creditsData);
        // Unreadable payloads stay off the page; a missing wallet writes $0.
        if (creditAmount === null) {
            console.error("Invalid credits data structure:", creditsData);
            return;
        }

        // Find all elements with the data-credit="amount" attribute
        const creditAmountElements = document.querySelectorAll("[data-credit='amount']");
        
        // Update each element's text content with the credit balance
        creditAmountElements.forEach(element => {
            element.textContent = creditAmount;
        });

       /* requestAnimationFrame(() => {
            this.calculateDiscountPrice();
        });*/

         // Fix: allow Webflow to update totalDepositPrice first
        setTimeout(() => {
            this.calculateDiscountPrice();
        }, 50);

        }
    /**
     * Private method to fetch credits data from the API
     * @param {string} webflowMemberId - The Webflow member ID to fetch credits for
     * @returns {Promise<Object>} - The credits data from the API
     * @private
     */
    #getCreditsData(webflowMemberId) {
        const endpoint = `getCreditBalance/${webflowMemberId}`;
        const apiBaseUrl = window.BDC_API.referral;
        return this.fetchData(endpoint, apiBaseUrl);
    }
    
    /**
     * Shows the Bergen credits modal
     * Displays the modal by adding the 'show' class and setting display to flex
     */
    static showBergenCreditsModal() {
        const bergenCreditsModal = document.getElementById("bergen-credits-modal");
        
        if (bergenCreditsModal) {
            const bergenCreditsModalBg = document.getElementById("bergen-credits-modal-bg");
            Utils.setupBergenCreditsModalHandlers();
            Utils.show(bergenCreditsModal, bergenCreditsModalBg);
        }
    }

    /**
     * Wires up close interactions for Bergen credits modal.
     * The modal is intentionally dismiss-only via the two choice buttons
     * ([data-credit="apply"] and [data-credit="no"]), so we explicitly disable
     * both the backdrop click and the X close button. Otherwise the checkout
     * promise in waitForCreditApplicationChoice would hang (modal hides, but
     * no choice is resolved, leaving the user stuck on "Processing...").
     * Uses onclick assignment to overwrite any previously stacked handlers.
     */
    static setupBergenCreditsModalHandlers() {
        const bergenCreditsModal = document.getElementById("bergen-credits-modal");
        const bergenCreditsModalBg = document.getElementById("bergen-credits-modal-bg");
        const bergenCreditsModalClose = document.getElementById("bergen-credits-modal-close");

        if (!bergenCreditsModal) return;

        if (bergenCreditsModalClose) {
            bergenCreditsModalClose.onclick = (event) => {
                if (event) event.preventDefault();
            };
            bergenCreditsModalClose.style.display = "none";
        }

        if (bergenCreditsModalBg) {
            bergenCreditsModalBg.onclick = (event) => {
                if (event) event.preventDefault();
            };
        }
    }

    /**
     * Shows the Bergen credits modal and waits for user to choose whether to apply credits
     * @param {string} webflowMemberId - Optional Webflow member ID to fetch and display credit data
     * @returns {Promise<boolean>} - Returns true if user clicks "apply", false if user clicks "no"
     */
    static async waitForCreditApplicationChoice(webflowMemberId = null) {
        
        // If webflowMemberId is provided, check credits data before showing modal
        if (webflowMemberId) {
            try {
                const instance = new Utils();
                const creditsData = await instance.#getCreditsData(webflowMemberId);
                
                // No wallet, $0, or an unreadable payload: skip the modal and keep applyCredit false.
                const creditBalance = Utils.readCreditAmount(creditsData);
                if (creditBalance === null || creditBalance === 0) {
                    console.log("Credit balance is 0, not showing modal");
                    return false;
                }
                
                // Update the UI with the fetched credit data
                Utils.updateCreditData(creditsData);
            } catch (error) {
                console.error("Error fetching credits data, not showing modal:", error);
                return false;
            }
        }
        
        Utils.showBergenCreditsModal();
        // Wait for user to click either "apply" or "no" button.
        // The modal can ONLY be closed via these two buttons
        const applyCredit = await new Promise((resolve) => {
            // Query for buttons - may need to wait a moment for modal to render
            const applyButton = document.querySelector('[data-credit="apply"]');
            const noButton = document.querySelector('[data-credit="no"]');
            
            
            // If buttons don't exist, default to false and resolve immediately
            if (!applyButton && !noButton) {
                console.warn("Credit modal buttons not found, defaulting to applyCredit = false");
                resolve(false);
                return;
            }

            const handleApply = (event) => {
                if (event) event.preventDefault();
                cleanup();
                resolve(true);
            };

            const handleNo = (event) => {
                if (event) event.preventDefault();
                cleanup();
                resolve(false);
            };

            const cleanup = () => {
                if (applyButton) {
                    applyButton.removeEventListener('click', handleApply);
                }
                if (noButton) {
                    noButton.removeEventListener('click', handleNo);
                }
            };
            
            // Add event listeners
            if (applyButton) {
                applyButton.addEventListener('click', handleApply);
            }
            if (noButton) {
                noButton.addEventListener('click', handleNo);
            }
        });
        
        // Close the modal after user makes a choice
        const bergenCreditsModal = document.getElementById("bergen-credits-modal");
        const bergenCreditsModalBg = document.getElementById("bergen-credits-modal-bg");
        if (bergenCreditsModal) {
            Utils.close(bergenCreditsModal, bergenCreditsModalBg);
        }
        
        return applyCredit;
    }

    /**
     * Shows a modal by adding the 'show' class and setting display to flex
     * @param {HTMLElement} modal - The modal element to show
     * @param {HTMLElement} modalBg - Optional background element for the modal
     */
    static show(modal, modalBg = "") {
        if (modal) {
            modal.classList.add('show');
            modal.style.display = 'flex';
            
            // Update aria-hidden attribute for accessibility
            if (modalBg) {
                modalBg.setAttribute('aria-hidden', 'false');
            }
        }
    }

    /**
     * Closes a modal by removing the 'show' class and setting display to none
     * @param {HTMLElement} modal - The modal element to close
     * @param {HTMLElement} modalBg - Optional background element for the modal
     */
    static close(modal, modalBg = "") {
        if (modal) {
            modal.classList.remove('show');
            modal.style.display = 'none';
            
            // Update aria-hidden attribute for accessibility
            if (modalBg) {
                modalBg.setAttribute('aria-hidden', 'true');
            }
        }
    }
}

// Portal and sidebar load after utils.js and reuse this page-load GET cache
window.bdcSharedJsonGet = Utils.sharedJsonGet;
