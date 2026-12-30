/*
        
Purpose: Displays member payment history with transaction details and status. Shows invoices and millions transactions in tabs for each student.

Brief Logic: Fetches portal detail and millions transaction data from API, creates tabs for each student, displays invoice list with payment details, shows millions transactions, updates sidebar with millions count, and handles tab switching. Render failures must not leave Webflow Lorem/Rohit placeholders visible.

Are there any dependent JS files: No

*/

class PaymentHistory {
    // Initializes the PaymentHistory instance
    constructor(data) {
        this.data = data;
        this.spinner = document.getElementById("half-circle-spinner");
        this.no_record = document.querySelector('[data-container="no-record-found"]');
        this.memberCreditBalance = 0; // Wallet credits auto-applied to invoice remaining
        // Hide Webflow Lorem/Rohit before any await — old boots left template visible on throw
        const paidResource = document.querySelector(".portal-info-wrapper");
        if (paidResource) paidResource.style.display = "none";
        if (this.spinner) this.spinner.style.display = "block";
        // Uncaught render errors left Webflow Lorem/Rohit placeholders on screen
        this.render().catch((error) => {
            console.error("PaymentHistory render failed", error);
            this.showRenderFailure();
        });
    }

    // Prefer bdcFetch (peek-aware); fall back so a missing helper does not blank the page
    async apiFetch(url, options) {
        const runner = typeof bdcFetch === "function" ? bdcFetch : fetch;
        return runner(url, options);
    }

    /**
     * Reuse the page-load GET cache when utils.js is present; otherwise keep the old fetch path.
     * @param {string} url
     * @returns {Promise<{ok: boolean, data: *, text: string}>}
     */
    async readJsonGet(url) {
        if (typeof window.bdcSharedJsonGet === "function") {
            return window.bdcSharedJsonGet(url);
        }
        const response = await this.apiFetch(url);
        // Some fetch mocks only implement json(); live Response has text()
        if (typeof response.text !== "function") {
            const data = await response.json();
            return { ok: response.ok, data: data, text: "" };
        }
        const text = await response.text();
        let data = null;
        try {
            data = text ? JSON.parse(text) : null;
        } catch (parseError) {
            if (String(text).trim() === "No data Found") data = "No data Found";
            else throw parseError;
        }
        return { ok: response.ok, data: data, text: text };
    }

    // Hide spinner and show empty state instead of stuck Webflow template
    showRenderFailure() {
        if (this.spinner) this.spinner.style.display = "none";
        const paidResource = document.querySelector(".portal-info-wrapper");
        if (paidResource) paidResource.style.display = "none";
        if (this.no_record) this.no_record.style.display = "block";
    }

    // Fetches portal detail data from the API
    async fetchData() {
        const result = await this.readJsonGet(
            `${this.data.apiBaseURL}getPortalDetail/${this.data.memberId}`
        );
        if (!result.ok) throw new Error("Network response was not ok");
        const apiData = result.data;
        this.logPortalDetailDepositDates(apiData);
        return apiData;
    }

    // Fetches millions transaction data from the API
    async fetchMillionsData() {
        try {
            const result = await this.readJsonGet(
                `${this.data.apiBaseURL}getMillionsTransactionData/${this.data.memberId}`
            );
            if (!result.ok) {
                return { millions_transactions: [] };
            }
            const millionsData = result.data;
            // Normalize so callers can always use .millions_transactions
            if (Array.isArray(millionsData)) {
                return { millions_transactions: millionsData };
            }
            return {
                millions_transactions: millionsData?.millions_transactions || [],
            };
        } catch (error) {
            console.error("Error fetching millions data:", error);
            return { millions_transactions: [] };
        }
    }

    /**
     * Fetches the member wallet credit that backend auto-applies to invoices.
     * @returns {Promise<number>} Available credit amount, or 0 if missing/failed
     */
    async fetchCreditBalance() {
        try {
            const memberId = this.data.memberId;
            const base = (window.BDC_API && window.BDC_API.referral) || this.data.apiBaseURL;
            if (!memberId || !base) return 0;
            const result = await this.readJsonGet(`${base}getCreditBalance/${memberId}`);
            if (!result.ok) return 0;
            const apiData = result.data;
            const amount = parseFloat(apiData?.creditBalance?.creditBalance);
            return Number.isFinite(amount) ? amount : 0;
        } catch (error) {
            console.error("Error fetching credit balance:", error);
            return 0;
        }
    }

    // Main render method to orchestrate UI setup
    async render() {
        if (!this.data?.memberId) {
            throw new Error("PaymentHistory missing memberId");
        }

        // Hide breakdown if Webflow left the modal Visible after editing
        this.setupInvoiceBreakdownModal();

        // Hide Webflow placeholder content while we load real invoices
        const paidResource = document.querySelector(".portal-info-wrapper");
        if (!paidResource) {
            throw new Error("PaymentHistory missing .portal-info-wrapper");
        }
        paidResource.style.display = "none";
        if (this.spinner) this.spinner.style.display = "block";

        // Start every Payment History call together so sidebar can join the same in-flight GETs
        const portalPromise = this.fetchData();
        const creditPromise = this.fetchCreditBalance();
        const millionsPromise = this.fetchMillionsData();
        const [data, creditBalance] = await Promise.all([portalPromise, creditPromise]);
        this.memberCreditBalance = creditBalance;

        // Check if data exists
        if (data == "No data Found" || !Array.isArray(data) || data.length === 0) {
            if (this.spinner) this.spinner.style.display = "none";
            if (this.no_record) this.no_record.style.display = "block";
            return false;
        }

        // Paint invoice tabs as soon as portal + credits are ready
        this.millionsTransactions = [];
        this.setupTabs(data);

        // Redraw Webflow tabs and show content
        try {
            if (window.Webflow && Webflow.require) {
                Webflow.require("tabs").redraw();
            }
        } catch (error) {
            console.warn("Webflow tabs redraw skipped", error);
        }
        paidResource.style.display = "block";
        if (this.spinner) this.spinner.style.display = "none";

        // Initialize invoice breakdown links
        this.initializeInvoiceBreakdownLinks();

        // Update sidebar millions count for initially active tab
        this.updateSidebarMillionsCount(
            this.millionsTransactions,
            this.getCurrentStudentName()
        );

        // Add event listeners for tab changes to update millions count
        document.querySelectorAll(".portal-tab-link").forEach((tab) => {
            tab.addEventListener("click", () => {
                setTimeout(() => {
                    this.updateSidebarMillionsCount(
                        this.millionsTransactions,
                        this.getCurrentStudentName()
                    );
                }, 0);
            });
        });
        millionsPromise.then((lateMillions) => {
            this.millionsTransactions = lateMillions.millions_transactions || [];
            this.updateSidebarMillionsCount(
                this.millionsTransactions,
                this.getCurrentStudentName()
            );
        });
    }
    getCurrentStudentName = () => {
        const currentTab = document.querySelector(".portal-tab-link.w--current");
        return currentTab
            ? currentTab.querySelector(".portal-tab-text-semibold").textContent
            : "";
    };
    // Sets up dynamic tabs for each student
    setupTabs(data) {
        // Get DOM references for tab elements
        const tabMenu = document.querySelector(".portal-tab-menus");
        const tabContent = document.querySelector(".portal-tab-content");
        if (!tabMenu || !tabContent) {
            throw new Error("PaymentHistory missing tab menu/content");
        }
        const tabLinks = tabMenu.querySelectorAll(".portal-tab-link");
        const tabPanes = tabContent.querySelectorAll(".portal-tab-pane");
        if (!tabLinks.length || !tabPanes.length) {
            throw new Error("PaymentHistory missing tab templates");
        }

        // Use all students data
        var students = Array.isArray(data) ? data : [];
        if (!students.length) {
            throw new Error("PaymentHistory setupTabs called with no students");
        }

        // Clone first tab and pane as templates for new tabs
        const tabLinkTemplate = tabLinks[0].cloneNode(true);
        const tabPaneTemplate = tabPanes[0].cloneNode(true);

        // Remove all existing tabs except the first one
        tabLinks.forEach((link, idx) => {
            if (idx > 0) link.remove();
        });
        tabPanes.forEach((pane, idx) => {
            if (idx > 0) pane.remove();
        });

        // Get references to the first tab elements
        const firstTabLink = tabMenu.querySelector(".portal-tab-link");
        const firstTabPane = tabContent.querySelector(".portal-tab-pane");

        // Clear active states from first tab
        firstTabLink.classList.remove("w--current");
        firstTabLink.setAttribute("aria-selected", "false");
        firstTabPane.classList.remove("w--tab-active");
        // Sort students by most recent session creation date
        students.sort((a, b) => {
            const aData = Object.values(a)[0];
            const bData = Object.values(b)[0];

            // Get the first current session for comparison
            const aSession = aData.currentSession && aData.currentSession[0] ? aData.currentSession[0] : null;
            const bSession = bData.currentSession && bData.currentSession[0] ? bData.currentSession[0] : null;

            // Convert creation dates to Date objects for comparison
            const aDate = aSession && aSession.createdOn ? new Date(aSession.createdOn) : new Date(0);
            const bDate = bSession && bSession.createdOn ? new Date(bSession.createdOn) : new Date(0);

            // Sort by most recent first (descending order)
            return bDate - aDate;
        });

        // Create tabs for each student
        students.forEach((student, idx) => {
            // Extract student name and data from object
            const studentName = Object.keys(student)[0];
            const studentData = Object.values(student)[0];

            // Use first tab for first student, clone for others
            let tabLink, tabPane;
            if (idx === 0) {
                tabLink = firstTabLink;
                tabPane = firstTabPane;
            } else {
                tabLink = tabLinkTemplate.cloneNode(true);
                tabPane = tabPaneTemplate.cloneNode(true);
                tabMenu.appendChild(tabLink);
                tabContent.appendChild(tabPane);
            }
            // Set Webflow tab attributes for proper functionality
            tabLink.setAttribute("data-w-tab", "Tab-" + idx);
            tabLink.setAttribute("id", "w-tabs-0-data-w-tab-" + idx);
            tabLink.setAttribute("href", "#w-tabs-0-data-w-pane-" + idx);
            tabLink.setAttribute("aria-controls", "w-tabs-0-data-w-pane-" + idx);
            tabPane.setAttribute("data-w-tab", "Tab-" + idx);
            tabPane.setAttribute("id", "w-tabs-0-data-w-pane-" + idx);
            tabPane.setAttribute("aria-labelledby", "w-tabs-0-data-w-tab-" + idx);
            // Set active state for first tab only
            if (idx === 0) {
                tabLink.classList.add("w--current");
                tabLink.setAttribute("aria-selected", "true");
                tabPane.classList.add("w--tab-active");
            } else {
                tabLink.classList.remove("w--current");
                tabLink.setAttribute("aria-selected", "false");
                tabPane.classList.remove("w--tab-active");
            }

            // Set student name as tab label
            if (tabLink.querySelector(".portal-tab-text-semibold")) {
                tabLink.querySelector(".portal-tab-text-semibold").textContent = studentName;
            }

            // Render student-specific content in the tab
            this.renderStudentTab(
                tabPane,
                studentData,
                studentName
            );
        });
    }

    // Renders content for a specific student tab
    renderStudentTab(
        tabPane,
        studentData,
        studentName
    ) {
        // Render outstanding invoices section
        this.renderOutstandingInvoices(tabPane, studentData, studentName);

        // Render payment history section
        this.renderPaymentHistory(tabPane, studentData, studentName);
    }

    // Renders outstanding invoices for a student
    renderOutstandingInvoices(tabPane, studentData, studentName) {
        const outstandingInvoiceContainer = tabPane.querySelector(
            '[data-payment="outstanding-invoice"]'
        );
        if (!outstandingInvoiceContainer) return;

        // Clear existing content
        outstandingInvoiceContainer.innerHTML = "";

        // Collect all outstanding invoices from current sessions
        let allOutstandingInvoices = [];

        // Process each current session to find outstanding invoices
        if (studentData.currentSession && studentData.currentSession.length > 0) {
            var currentSessions = studentData.currentSession[0];
            studentData.currentSession.forEach((session) => {
                if (session.invoiceList && session.invoiceList.length > 0) {
                    // Filter for incomplete invoices only
                    const outstandingInvoices = session.invoiceList.filter(
                        (invoice) => !invoice.is_completed
                    );

                    // Add invoice with session context
                    outstandingInvoices.forEach((invoice) => {
                        allOutstandingInvoices.push({
                            invoice: invoice,
                            session: session,
                        });
                    });
                }
            });
        }

        if (studentData.futureSession && studentData.futureSession.length > 0) {
            studentData.futureSession.forEach((session) => {
                if (session.invoiceList && session.invoiceList.length > 0) {
                    // Filter for incomplete invoices only
                    const outstandingInvoices = session.invoiceList.filter(
                        (invoice) => !invoice.is_completed
                    );

                    // Add invoice with session context
                    outstandingInvoices.forEach((invoice) => {
                        allOutstandingInvoices.push({
                            invoice: invoice,
                            session: currentSessions || session,
                        });
                    });
                }
            });
        }

        // Show message if no outstanding invoices
        if (allOutstandingInvoices.length === 0) {
            const noInvoicesRow = document.createElement("div");
            noInvoicesRow.className = "invoices-table-row-grid-wrapper";

            const noInvoicesText = document.createElement("div");
            noInvoicesText.className = "invoices-table-row-text no-outstanding-invoices";
            noInvoicesText.textContent = "No outstanding invoices";

            noInvoicesRow.appendChild(noInvoicesText);
            outstandingInvoiceContainer.appendChild(noInvoicesRow);
            return;
        }

        // Sort outstanding invoices by creation date (newest first)
        allOutstandingInvoices.sort((a, b) => {
            const dateA = new Date(a.invoice.created_on);
            const dateB = new Date(b.invoice.created_on);
            return dateB - dateA; // Newest first
        });

        // Render each outstanding invoice
        allOutstandingInvoices.forEach((invoiceData) => {
            const invoice = invoiceData.invoice;
            const session = invoiceData.session;
            const isCompleted = invoice.is_completed;

            // Create invoice container matching the HTML structure
            const invoiceContainer = document.createElement("div");
            invoiceContainer.className = "invoice-info-flex-container";

            // Left side: Invoice info
            const leftFlex = document.createElement("div");
            leftFlex.className = "invoice-inner-flex";

            // Icon based on completion status
            const icon = document.createElement("img");
            icon.loading = "lazy";
            if (isCompleted) {
                icon.src = "https://cdn.prod.website-files.com/64091ce7166e6d5fb836545e/6943e4bcc4af80937f99d7d3_radio_button_checked_16dp_3A974F_FILL0_wght400_GRAD0_opsz20.svg";
                icon.className = "checked-radio-icon";
            } else {
                icon.src = "https://cdn.prod.website-files.com/64091ce7166e6d5fb836545e/69439d207730a2b708fee46f_check.svg";
                icon.className = "uncheck-radio-icon";
            }
            leftFlex.appendChild(icon);

            const invoiceInfoDiv = document.createElement("div");
            const invoiceName = document.createElement("div");
            invoiceName.className = "poppins-para medium";
            invoiceName.innerHTML = `<span>${invoice.invoiceName || "Invoice"}</span>`;
            invoiceInfoDiv.appendChild(invoiceName);

            // Invoice breakdown link (show only if not completed or if breakdown is available)
            // Only show if "Semester Tuition" exists in breakDownList
            const hasSemesterTuition = invoice && invoice.breakDownList && invoice.breakDownList['Semester Tuition'] !== undefined;
            if ((!isCompleted || invoice.showBreakdown) && hasSemesterTuition) {
                const breakdownLink = document.createElement("a");
                breakdownLink.href = "#";
                breakdownLink.className = "invoice-breakdown-link w-inline-block";
                if (isCompleted) breakdownLink.classList.add("hide");
                breakdownLink.innerHTML = '<div><span>Invoice Breakdown</span></div>';
                // Store full invoice object and studentData as data attributes for use in modal
                if (invoice) {
                    breakdownLink.setAttribute('data-invoice', JSON.stringify(invoice));
                    breakdownLink.setAttribute('data-student-data', JSON.stringify(studentData));
                }
                invoiceInfoDiv.appendChild(breakdownLink);
            }
            leftFlex.appendChild(invoiceInfoDiv);

            // Right side: Payment options or status
            const rightFlex = document.createElement("div");
            rightFlex.className = "invoice-inner-flex";

            if (isCompleted) {
                // Completed state
                const completedTag = document.createElement("div");
                completedTag.className = "invoice-completed-tag";
                completedTag.innerHTML = '<p class="completed-tag-text">Completed</p>';
                rightFlex.appendChild(completedTag);

                const paidLink = document.createElement("a");
                paidLink.href = "#";
                paidLink.className = "invoice-card-payment-link plaid-info-icon w-inline-block";
                paidLink.innerHTML = '<div>Paid</div>';
                rightFlex.appendChild(paidLink);
            } else {
                // Incomplete state
                const incompleteTag = document.createElement("div");
                incompleteTag.className = "invoice-in-completed-tag";
                incompleteTag.innerHTML = '<p class="incompleted-tag-text">Incompleted</p>';
                // rightFlex.appendChild(incompleteTag); // Commented out to match HTML

                // Payment options
                if (Array.isArray(invoice.jotFormUrlLink) && invoice.jotFormUrlLink.length > 0) {
                    // Add credit card icon image before payment links
                    const paymentIcon = document.createElement("img");
                    paymentIcon.loading = "lazy";
                    paymentIcon.src = "https://cdn.prod.website-files.com/64091ce7166e6d5fb836545e/69439e917c2bfdd47f48a943_image%20150.svg";
                    paymentIcon.className = "inline-block-icon";
                    paymentIcon.alt = "";
                    rightFlex.appendChild(paymentIcon);

                    invoice.jotFormUrlLink.forEach((link, idx) => {
                        if (idx > 0) {
                            // Add separator line between payment links
                            const lineIcon = document.createElement("img");
                            lineIcon.src = "https://cdn.prod.website-files.com/64091ce7166e6d5fb836545e/6943df8b65a1afe5f4e5ac11__.svg";
                            lineIcon.loading = "lazy";
                            lineIcon.alt = "";
                            lineIcon.className = "line-icon";
                            rightFlex.appendChild(lineIcon);
                        }

                        let paymentLink;

                        // Handle Stripe payment methods (card/bank)
                        if (
                            link.paymentType === "card" ||
                            link.paymentType === "us_bank_account"
                        ) {
                            // Create Stripe payment link
                            paymentLink = document.createElement("a");
                            paymentLink.href = "#";
                            paymentLink.className = "invoice-card-payment-link w-inline-block";
                            paymentLink.setAttribute("data-invoice-id", invoice.invoice_id);
                            paymentLink.setAttribute("data-amount", link.amount);
                            paymentLink.setAttribute(
                                "data-payment-link-id",
                                link.paymentLinkId
                            );
                            paymentLink.setAttribute("data-title", link.title);
                            paymentLink.setAttribute("data-payment-type", link.paymentType);
                            paymentLink.innerHTML = `<div>${link.title}</div>`;

                            // Add click handler for Stripe payments
                            paymentLink.addEventListener("click", (e) => {
                                e.preventDefault();
                                paymentLink.textContent = "Processing...";
                                this.initializeStripePayment(
                                    invoice.invoice_id,
                                    invoice.invoiceName,
                                    link.amount,
                                    link.paymentLinkId,
                                    paymentLink,
                                    link.title,
                                    link.paymentType,
                                    session,
                                    invoice.paymentId
                                );
                            });
                        } else {
                            // Create external payment link (JotForm, etc.)
                            paymentLink = document.createElement("a");
                            paymentLink.href = link.jotFormUrl;
                            paymentLink.target = "_blank";
                            paymentLink.className = "invoice-card-payment-link w-inline-block";
                            paymentLink.innerHTML = `<div><span>${link.title}</span></div>`;
                        }

                        rightFlex.appendChild(paymentLink);
                    });
                } else {
                    // Default payment icon if no links
                    const paymentIcon = document.createElement("img");
                    paymentIcon.loading = "lazy";
                    paymentIcon.src = "https://cdn.prod.website-files.com/64091ce7166e6d5fb836545e/69439e917c2bfdd47f48a943_image%20150.svg";
                    paymentIcon.className = "inline-block-icon";
                    paymentIcon.alt = "";
                    rightFlex.appendChild(paymentIcon);
                }
            }

            invoiceContainer.appendChild(leftFlex);
            invoiceContainer.appendChild(rightFlex);
            outstandingInvoiceContainer.appendChild(invoiceContainer);
        });
    }

    // Initiates Stripe payment for an invoice
    initializeStripePayment(
        invoice_id,
        title,
        amount,
        paymentLinkId,
        span,
        link_title,
        paymentType,
        student,
        paymentId
    ) {
        // Convert amount to cents for Stripe
        var centAmount = (amount * 100).toFixed(2);

        // Prepare payment data for API
        var apiData = {
            email: this.data.accountEmail,
            name: this.getCurrentStudentName(),
            label: title,
            paymentType: paymentType,
            amount: parseFloat(centAmount),
            invoiceId: invoice_id,
            paymentId: paymentId,
            paymentLinkId: paymentLinkId,
            memberId: this.data.memberId,
            // Prod = bergendebate.com, staging = webflow.io — pick from current page
            successUrl: encodeURI(
                window.location.origin +
                "/portal/payment-history?programName=" +
                title
            ),
            cancelUrl: window.location.origin + "/portal/payment-history",
        };
        // Send payment request to API
        bdcFetch(
            `${window.BDC_API.paymentCheckout}checkoutUrlForInvoice`,
            {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(apiData)
            }
        )
            .then(function (response) { return response.json(); })
            .then(function (responseText) {
                // Handle API response
                if (responseText.success) {
                    span.innerHTML = link_title;
                    window.location.href = responseText.stripe_url;
                }
            });
    }

    // Renders payment history for a student
    renderPaymentHistory(tabPane, studentData, studentName) {
        const paymentHistoryContainer = tabPane.querySelector(
            '[data-payment="payment-history"]'
        );
        if (!paymentHistoryContainer) return;

        // Clear existing content
        paymentHistoryContainer.innerHTML = "";

        // Get all sessions for the student
        let allSessions = this.getAllSessions(studentData);

        // Show message if no sessions found
        if (allSessions.length === 0) {
            const noSessionsRow = document.createElement("div");
            noSessionsRow.className = "completed-enrollments-row-wrapper";

            const noSessionsText = document.createElement("div");
            noSessionsText.className = "completed-enrollments-row-text";
            noSessionsText.textContent = "No sessions found";

            const emptyActionDiv = document.createElement("div");
            emptyActionDiv.className = "action-button-div";

            noSessionsRow.appendChild(noSessionsText);
            noSessionsRow.appendChild(emptyActionDiv);
            paymentHistoryContainer.appendChild(noSessionsRow);
            return;
        }

        // Remove duplicate sessions by program year
        allSessions = allSessions.filter(
            (session, index, self) =>
                index ===
                self.findIndex(
                    (t) =>
                        (t.yearId || t.currentYear) ===
                        (session.yearId || session.currentYear)
                )
        );

        // Sort sessions by year (newest first)
        allSessions.sort((a, b) => {
            const yearA = parseInt(a.currentYear || a.yearId || 0);
            const yearB = parseInt(b.currentYear || b.yearId || 0);
            return yearB - yearA;
        });

        // Create rows for each session
        allSessions.forEach((session) => {
            // Create session row container
            const sessionRow = document.createElement("div");
            sessionRow.className = "completed-enrollments-row-wrapper";

            // Get formatted session display name
            const sessionDisplayName = this.getSessionDisplayName(session);

            // Create session text display
            const sessionTextDiv = document.createElement("div");
            sessionTextDiv.className = "completed-enrollments-row-text";
            sessionTextDiv.textContent = sessionDisplayName;

            // Create action button container
            const actionButtonDiv = document.createElement("div");
            actionButtonDiv.className = "action-button-div";

            // Create download button for invoice PDF
            const downloadImg = document.createElement("img");
            downloadImg.loading = "lazy";
            downloadImg.src =
                "https://cdn.prod.website-files.com/64091ce7166e6d5fb836545e/689dcf57a789344578fd6a2a_download_payment.svg";
            downloadImg.alt = "";
            downloadImg.style.cursor = "pointer";

            // Add click handler for PDF generation
            downloadImg.addEventListener("click", () => {
                this.generateInvoicePDF(
                    this.data.memberId,
                    studentName,
                    session.yearId || session.currentYear || "",
                    downloadImg
                );
            });

            // Assemble session row and add to container
            actionButtonDiv.appendChild(downloadImg);
            sessionRow.appendChild(sessionTextDiv);
            sessionRow.appendChild(actionButtonDiv);
            paymentHistoryContainer.appendChild(sessionRow);
        });
    }

    // Collects class and summer sessions from a session list
    collectSessionsFromList(sessionList) {
        const sessions = [];
        if (!sessionList || sessionList.length === 0) return sessions;

        sessionList.forEach((session) => {
            // Add class detail sessions
            if (
                session.classDetail &&
                Object.keys(session.classDetail).length > 0
            ) {
                const year = this.getYearFromDateString(
                    session.createdOn,
                    session.classDetail.currentYear
                );
                sessions.push({
                    ...session.classDetail,
                    yearId: year,
                    location: session.classLoactionDeatils?.locationName,
                    sessionData: session,
                });
            }

            // Add summer program detail sessions
            if (
                session.summerProgramDetail &&
                Object.keys(session.summerProgramDetail).length > 0
            ) {
                const year = this.getYearFromDateString(
                    session.createdOn,
                    session.summerProgramDetail.currentYear
                );
                sessions.push({
                    ...session.summerProgramDetail,
                    yearId: year,
                    location: session.summerProgramDetail.location,
                    sessionData: session,
                });
            }
        });

        return sessions;
    }

    // Retrieves all sessions (current, past, and future) for a student
    getAllSessions(studentData) {
        const sessions = [
            ...this.collectSessionsFromList(studentData.currentSession),
            ...this.collectSessionsFromList(studentData.pastSession),
            ...this.collectSessionsFromList(studentData.futureSession),
        ];

        // Merge sessions with the same yearId into one object per year
        const byYear = {};
        sessions.forEach((s) => {
            const id = s.yearId;
            if (!byYear[id]) {
                byYear[id] = {
                    ...s,
                    sessionData: [s.sessionData],
                };
            } else {
                byYear[id].sessionData.push(s.sessionData);
            }
        });
        return Object.values(byYear);
    }

    // Resolves program year for tax rows; prefers class currentYear over registration date
    getYearFromDateString(dateString, currentYear = null) {
        if (currentYear != null && currentYear !== "") {
            const programYear = parseInt(currentYear, 10);
            if (!isNaN(programYear)) return programYear;
        }
        if (!dateString) {
            return currentYear;
        }
        const date = new Date(dateString.replace(" ", "T"));
        return date.getFullYear();
    }

    // Formats the session display name
    getSessionDisplayName(session) {
        const year = session.yearId || "";
        return `Jan 1 - Dec 31, ${year}`;
    }

    // Pulls date-related fields from API invoice for console review
    getInvoiceDateFields(inv) {
        if (!inv || typeof inv !== "object") return {};
        const fields = {};
        Object.keys(inv).forEach((key) => {
            if (/date|on|paid|time/i.test(key)) fields[key] = inv[key];
        });
        return fields;
    }

    // Logs deposit-related dates from getPortalDetail API response
    logPortalDetailDepositDates(apiData) {
        if (!Array.isArray(apiData)) {
            console.log("[PaymentHistory][DepositDate] getPortalDetail response", apiData);
            return;
        }

        const summary = apiData.map((studentObj) => {
            const studentName = Object.keys(studentObj)[0];
            const studentData = Object.values(studentObj)[0];
            const sessionTypes = ["currentSession", "pastSession", "futureSession"];

            const sessions = sessionTypes.flatMap((sessionType) =>
                (studentData[sessionType] || []).map((session, index) => ({
                    sessionType,
                    index,
                    sessionCreatedOn: session.createdOn,
                    invoices: (session.invoiceList || [])
                        .filter((inv) => (inv?.breakDownList?.["Deposit"] || 0) > 0)
                        .map((inv) => ({
                            invoice_id: inv.invoice_id,
                            invoiceName: inv.invoiceName,
                            createdOn: inv.createdOn,
                            created_on: inv.created_on,
                            dateFields: this.getInvoiceDateFields(inv),
                        })),
                }))
            );

            return { studentName, sessions };
        });

        console.group("[PaymentHistory][DepositDate] getPortalDetail API summary");
        console.log(summary);
        console.groupEnd();
    }

    // Finds invoice + parent session from getPortalDetail studentData
    findInvoiceContextInStudentData(studentData, invoiceId) {
        const sessionTypes = ["currentSession", "pastSession", "futureSession"];
        for (const sessionType of sessionTypes) {
            for (let index = 0; index < (studentData[sessionType] || []).length; index++) {
                const session = studentData[sessionType][index];
                const inv = (session.invoiceList || []).find(
                    (item) => item.invoice_id === invoiceId
                );
                if (inv) {
                    return { sessionType, index, session, invoice: inv };
                }
            }
        }
        return null;
    }

    // Resolves student email from session studentDetail
    getStudentEmail(studentData, invoice) {
        if (!studentData) return this.data?.accountEmail || '';
        const ctx = this.findInvoiceContextInStudentData(studentData, invoice?.invoice_id);
        const sessions = [
            ...(studentData?.currentSession || []),
            ...(studentData?.pastSession || []),
            ...(studentData?.futureSession || []),
        ];
        const detail = ctx?.session?.studentDetail || sessions.find((s) => s?.studentDetail)?.studentDetail;
        return (
            detail?.studentEmail ||
            detail?.email ||
            detail?.emailId ||
            detail?.parentEmail ||
            this.data?.accountEmail ||
            ''
        );
    }

    // Logs deposit date when breakdown modal opens
    logDepositDateBreakdownDebug(invoice, studentData, result) {
        const resolvedInvoice = this.resolveInvoiceFromStudentData(studentData, invoice);
        const ctx = this.findInvoiceContextInStudentData(
            studentData,
            invoice?.invoice_id
        );
        console.group("[PaymentHistory][DepositDate] invoice breakdown click");
        console.log("clickedInvoice", {
            invoice_id: invoice?.invoice_id,
            sessionCreatedOn: ctx?.session?.createdOn,
            invoiceCreatedOn: resolvedInvoice?.createdOn,
            invoiceCreated_on: resolvedInvoice?.created_on,
            resolvedDepositDate: this.getDepositDisplayDate(
                ctx?.session,
                resolvedInvoice
            ),
        });
        console.log("chosenDepositPaidOn", result.depositPaidOnRaw);
        console.log("formattedDepositLabelDate", result.depositDateFormatted);
        console.groupEnd();
    }

    // Resolves deposit label date: session createdOn first, then invoice fields
    getDepositDisplayDate(session, invoice) {
        if (session?.createdOn) return session.createdOn;
        if (!invoice) return null;
        return invoice.createdOn || invoice.created_on || null;
    }

    // Finds full invoice from API studentData by invoice_id
    resolveInvoiceFromStudentData(studentData, invoice) {
        if (!studentData || !invoice?.invoice_id) return invoice;
        const sessions = [
            ...(studentData.currentSession || []),
            ...(studentData.pastSession || []),
            ...(studentData.futureSession || []),
        ];
        for (const session of sessions) {
            if (!session?.invoiceList) continue;
            const match = session.invoiceList.find(
                (inv) => inv.invoice_id === invoice.invoice_id
            );
            if (match) return match;
        }
        return invoice;
    }

    // Uses session createdOn for clicked invoice; falls back to other deposit rows
    getDepositPaidOnDate(studentData, invoice) {
        const resolvedInvoice = this.resolveInvoiceFromStudentData(studentData, invoice);
        const ctx = this.findInvoiceContextInStudentData(
            studentData,
            invoice?.invoice_id
        );
        const clickedDeposit = resolvedInvoice?.breakDownList?.["Deposit"];

        if (clickedDeposit > 0) {
            const clickedDate = this.getDepositDisplayDate(ctx?.session, resolvedInvoice);
            if (clickedDate) return clickedDate;
        }

        const completedDates = [];
        const paymentLinkedDates = [];
        const sessions = [
            ...(studentData?.currentSession || []),
            ...(studentData?.pastSession || []),
            ...(studentData?.futureSession || []),
        ];

        sessions.forEach((session) => {
            if (!session?.invoiceList || !Array.isArray(session.invoiceList)) return;
            session.invoiceList.forEach((inv) => {
                const depositDate = this.getDepositDisplayDate(session, inv);
                if (!depositDate) return;
                const deposit = inv.breakDownList?.["Deposit"];
                if (!deposit || deposit <= 0) return;
                const isCompleted =
                    inv.is_completed === true || inv.status === "Complete";
                const hasPayment = !!inv.paymentId;
                if (isCompleted) completedDates.push(depositDate);
                else if (hasPayment) paymentLinkedDates.push(depositDate);
            });
        });

        const pickEarliestDate = (dates) => {
            if (!dates.length) return null;
            dates.sort(
                (a, b) =>
                    new Date(String(a).replace(" ", "T")) -
                    new Date(String(b).replace(" ", "T"))
            );
            return dates[0];
        };

        const completedDate = pickEarliestDate(completedDates);
        if (completedDate) return completedDate;

        const paymentLinkedDate = pickEarliestDate(paymentLinkedDates);
        if (paymentLinkedDate) return paymentLinkedDate;

        return null;
    }

    // Formats a date string for deposit title display
    formatDepositDisplayDate(dateString) {
        if (!dateString) return '';
        const date = new Date(String(dateString).replace(' ', 'T'));
        if (isNaN(date.getTime())) return '';
        return date.toLocaleDateString('en-US', {
            year: 'numeric',
            month: '2-digit',
            day: '2-digit'
        });
    }

    // Finds deposit label element when DepositTitle attribute is missing in HTML
    findDepositTitleElement(modal) {
        let el = modal.querySelector('[invoice-breakdown-data="DepositTitle"]');
        if (el) return el;

        const depositAmountEl = modal.querySelector('[invoice-breakdown-data="Deposit"]');
        if (!depositAmountEl) return null;

        const row =
            depositAmountEl.closest('.invoice-breakdowm-info-flex') ||
            depositAmountEl.closest('.invoice-breakdown-row') ||
            depositAmountEl.closest('.w-layout-grid') ||
            depositAmountEl.parentElement;

        if (!row) return null;

        const labelEl = row.querySelector('p.invoice-breakdown-text:not([invoice-breakdown-data])');
        if (labelEl) return labelEl;

        el = row.querySelector('[invoice-breakdown-data="DepositTitle"]');
        if (el) return el;

        const rowChildren = row.querySelectorAll('motion-div, div, p, span');
        for (const child of rowChildren) {
            if (child === depositAmountEl || child.contains(depositAmountEl)) continue;
            const text = (child.textContent || '').trim();
            if (text.includes('Deposit')) return child;
        }

        return null;
    }

    /**
     * Finds the full Webflow BDC Credits flex row (label + note + amount).
     * @param {HTMLElement} amountEl - CreditBalance amount node
     * @returns {HTMLElement|null}
     */
    getBdcCreditsRow(amountEl) {
        if (!amountEl) return null;
        const row =
            amountEl.closest(".invoice-breakdowm-info-flex") ||
            amountEl.closest(".invoice-breakdown-row");
        if (row && row.id !== "invoice-breakdown-modal") return row;
        const parent = amountEl.parentElement;
        if (parent && parent.id !== "invoice-breakdown-modal") return parent;
        return null;
    }

    /**
     * Updates the Webflow BDC Credits row and hides it when wallet is 0 / missing.
     * @param {HTMLElement} modal - Invoice breakdown modal
     * @param {Function} formatCurrency - Currency formatter used by other rows
     * @returns {number} Credit amount subtracted from remaining balance
     */
    updateBdcCreditsBreakdownRow(modal, formatCurrency) {
        const creditAmount = Math.abs(parseFloat(this.memberCreditBalance) || 0);
        const amountEl = modal.querySelector('[invoice-breakdown-data="CreditBalance"]');
        if (!amountEl) return 0;

        // Hide label + "*automatically applied..." + amount together
        const row = this.getBdcCreditsRow(amountEl);

        if (creditAmount === 0) {
            amountEl.textContent = "";
            if (row) row.style.display = "none";
            return 0;
        }

        amountEl.textContent = formatCurrency(-creditAmount);
        if (row) row.style.display = "flex";
        return creditAmount;
    }

    /**
     * Hides the invoice breakdown modal on load and wires close handlers.
     */
    setupInvoiceBreakdownModal() {
        const modal = document.getElementById("invoice-breakdown-modal");
        if (!modal) return;
        this.hideModal(modal);
        this.setupInvoiceBreakdownModalClose(modal);
    }

    /**
     * Binds background, X, and Escape close once for the breakdown modal.
     * @param {HTMLElement} modal - Invoice breakdown modal
     */
    setupInvoiceBreakdownModalClose(modal) {
        if (!modal || modal.hasAttribute("data-close-setup")) return;
        modal.setAttribute("data-close-setup", "true");
        var $this = this;

        const modalBg = modal.querySelector(".invoice-breakdown-modal-bg");
        if (modalBg) {
            modalBg.addEventListener("click", () => {
                $this.hideModal(modal);
            });
        }

        const closeBtn = modal.querySelector(".upsell-buy-now-close-link");
        if (closeBtn) {
            closeBtn.addEventListener("click", (e) => {
                e.preventDefault();
                $this.hideModal(modal);
            });
        }

        document.addEventListener("keydown", (e) => {
            if (e.key === "Escape" && (modal.classList.contains("show") || modal.style.display === "flex")) {
                $this.hideModal(modal);
            }
        });
    }

    // Updates the sidebar millions count
    updateSidebarMillionsCount(millionsData, studentName) {
        const sidebarCountEls = document.querySelectorAll(
            '[data-millions="sidebarCount"]'
        );
        if (!sidebarCountEls.length) return;
        // Failed millions fetch used to return [] and crash on .find here
        const rows = Array.isArray(millionsData) ? millionsData : [];

        sidebarCountEls.forEach((el) => {
            // Find millions data for current student
            const entry = rows.find((e) => e.studentName === studentName);
            const millionsCount = entry?.earnAmount || 0;

            // Update display with count
            el.innerText = `${millionsCount}M`;
            if (el.parentElement) el.parentElement.style.display = "block";
        });
    }
    /**
     * Shows a modal by adding show class and setting display to flex
     * @param {HTMLElement} modal - The modal element to show
     */
    showModal(modal) {
        modal.classList.add("show");
        modal.style.display = "flex";
    }

    /**
     * Hides a modal by removing show class and setting display to none
     * @param {HTMLElement} modal - The modal element to hide
     */
    hideModal(modal) {
        modal.classList.remove("show");
        modal.style.display = "none";
    }

    /**
     * Shows invoice breakdown modal and sets up close functionality
     * @param {HTMLElement} modal - The invoice breakdown modal element
     * @param {Object} invoice - Invoice data to display
     * @param {Object} studentData - Complete student data
     */
    showInvoiceBreakdownModal(modal, invoice, studentData) {
        var $this = this;
        if (!modal) return;

        // Don't show modal if "Semester Tuition" is not available
        if (!invoice || !invoice.breakDownList || invoice.breakDownList['Semester Tuition'] === undefined) {
            return;
        }

        // Update modal content with invoice breakdown data
        if (invoice && invoice.breakDownList) {
            const breakdown = invoice.breakDownList;

            // Format currency helper
            const formatCurrency = (amount) => {
                const num = parseFloat(amount) || 0;
                const sign = num > 0 ? '+' : (num < 0 ? '-' : '');
                return `${sign}$${Math.abs(num).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
            };

            // Update student email
            const studentEmailEl = modal.querySelector('[email="email"]');
            if (studentEmailEl) {
                studentEmailEl.textContent = this.getStudentEmail(studentData, invoice);
            }

            // Update Semester Tuition
            const semesterTuitionEl = modal.querySelector('[invoice-breakdown-data="SemesterTuition"]');
            if (semesterTuitionEl && breakdown['Semester Tuition'] !== undefined) {
                semesterTuitionEl.textContent = formatCurrency(breakdown['Semester Tuition']);
                if (breakdown['Semester Tuition'] == 0) {
                    semesterTuitionEl.parentElement.style.display = 'none';
                } else {
                    semesterTuitionEl.parentElement.style.display = 'flex';
                }
            }

            // Update Early Bird
            const earlyBirdEl = modal.querySelector('[invoice-breakdown-data="EarlyBird"]');
            if (earlyBirdEl && breakdown['Early Bird'] !== undefined) {
                earlyBirdEl.textContent = formatCurrency(breakdown['Early Bird']);
                if (breakdown['Early Bird'] == 0) {
                    earlyBirdEl.parentElement.style.display = 'none';
                } else {
                    earlyBirdEl.parentElement.style.display = 'flex';
                }
            }

            // Update New Student Fee
            const newStudentFeeEl = modal.querySelector('[invoice-breakdown-data="NewStudentFee"]');
            if (newStudentFeeEl && breakdown['New Student Fee'] !== undefined) {
                newStudentFeeEl.textContent = formatCurrency(breakdown['New Student Fee']);
                if (breakdown['New Student Fee'] == 0) {
                    newStudentFeeEl.parentElement.style.display = 'none';
                } else {
                    newStudentFeeEl.parentElement.style.display = 'flex';
                }
            }

            // invoice-breakdown-data="sibling-discount"
            const siblingDiscountEl = modal.querySelector('[invoice-breakdown-data="sibling-discount"]');
            if (siblingDiscountEl && breakdown['Sibling Discount'] !== undefined) {
                siblingDiscountEl.textContent = formatCurrency(breakdown['Sibling Discount']);
                if(breakdown['Sibling Discount'] == 0){
                    siblingDiscountEl.parentElement.style.display = 'none';
                } else {
                    siblingDiscountEl.parentElement.style.display = 'flex';
                }
            }

            // Update Deposit Title with date
            const depositTitleEl = this.findDepositTitleElement(modal);
            if (breakdown['Deposit'] !== undefined && depositTitleEl) {
                const depositPaidOn = this.getDepositPaidOnDate(studentData, invoice);
                const depositDate = this.formatDepositDisplayDate(depositPaidOn);
                const labelText = depositDate
                    ? `Deposit - Paid on ${depositDate}`
                    : "Deposit";
                this.logDepositDateBreakdownDebug(invoice, studentData, {
                    depositPaidOnRaw: depositPaidOn,
                    depositDateFormatted: depositDate,
                    labelText,
                });
                depositTitleEl.textContent = labelText;
                if (breakdown['Deposit'] == 0) {
                    depositTitleEl.parentElement.style.display = 'none';
                } else {
                    depositTitleEl.parentElement.style.display = 'flex';
                }
            }

            // Update Deposit amount
            const depositEl = modal.querySelector('[invoice-breakdown-data="Deposit"]');
            if (depositEl && breakdown['Deposit'] !== undefined) {
                depositEl.textContent = formatCurrency(-Math.abs(breakdown['Deposit'])); // Always show as negative
            }

            // Wallet credits sit above remaining balance and reduce what is owed
            const appliedCredits = this.updateBdcCreditsBreakdownRow(modal, formatCurrency);

            // Calculate and update remaining balance
            const remainingBalanceEl = modal.querySelector('[data-cart-total="cart-total-price"]');
            if (remainingBalanceEl) {
                let total = 0;
                if (breakdown['Semester Tuition'] !== undefined) total += breakdown['Semester Tuition'];
                if (breakdown['Early Bird'] !== undefined) total += breakdown['Early Bird'];
                if (breakdown['New Student Fee'] !== undefined) total += breakdown['New Student Fee'];
                if (breakdown['Sibling Discount'] !== undefined) total += breakdown['Sibling Discount'];
                if (breakdown['Deposit'] !== undefined) total -= Math.abs(breakdown['Deposit']); // Subtract deposit
                total -= appliedCredits;

                remainingBalanceEl.innerHTML = `<strong>$${Math.max(0, total).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong>`;
            }
        }

        // Show the modal
        this.showModal(modal);
        this.setupInvoiceBreakdownModalClose(modal);
    }

    /**
     * Initializes invoice breakdown link click handlers
     */
    initializeInvoiceBreakdownLinks() {
        var $this = this;

        // Set up event delegation for invoice breakdown links
        // This handles both existing HTML links and dynamically created ones
        document.addEventListener('click', function (e) {
            const breakdownLink = e.target.closest('.invoice-breakdown-link');
            if (breakdownLink) {
                e.preventDefault();
                // Run before portal_new_ui bubble handler and block duplicate modal updates
                e.stopImmediatePropagation();
                const modal = document.getElementById('invoice-breakdown-modal');
                if (modal) {
                    // Get full invoice and studentData from data attributes
                    let invoice = null;
                    let studentData = null;

                    const invoiceDataStr = breakdownLink.getAttribute('data-invoice');
                    const studentDataStr = breakdownLink.getAttribute('data-student-data');

                    if (invoiceDataStr) {
                        try {
                            invoice = JSON.parse(invoiceDataStr);
                        } catch (e) {
                            console.error('Error parsing invoice data:', e);
                        }
                    }

                    if (studentDataStr) {
                        try {
                            studentData = JSON.parse(studentDataStr);
                        } catch (e) {
                            console.error('Error parsing student data:', e);
                        }
                    }

                    // Only show modal if "Semester Tuition" exists in breakDownList
                    if (invoice && invoice.breakDownList && invoice.breakDownList['Semester Tuition'] !== undefined) {
                        $this.showInvoiceBreakdownModal(modal, invoice, studentData);
                    }
                }
            }
        }, true);
    }

    // Generates and downloads an invoice PDF
    async generateInvoicePDF(memberId, name, yearId, imgElement = null) {
        try {
            // Show loading spinner if image element provided
            if (imgElement) {
                imgElement.src =
                    "data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iMjQiIGhlaWdodD0iMjQiIHZpZXdCb3g9IjAgMCAyNCAyNCIgZmlsbD0ibm9uZSIgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIj4KPHBhdGggZD0iTTEyIDJWNk0xMiAxOFYyMk02IDEySDJNMTggMTJIMjJNMTkuNzcgMTkuNzZMMTguMzYgMTguMzVNMTkuNzcgNC4yNEwxOC4zNiA1LjY1TTQuMjMgNC4yM0w1LjY0IDUuNjRNNi4zNCAxNy42Nkw0LjkyIDE5LjA3IiBzdHJva2U9IiM2NjY2NjYiIHN0cm9rZS13aWR0aD0iMiIgc3Ryb2tlLWxpbmVjYXA9InJvdW5kIiBzdHJva2UtbGluZWpvaW49InJvdW5kIi8+Cjwvc3ZnPgo=";
                imgElement.style.animation = "spin 1s linear infinite";
                imgElement.style.cursor = "not-allowed";
            }

            // Send PDF generation request to API
            const response = await bdcFetch(
                `${window.BDC_API.paymentCheckout}generateItemizedInvoice`,
                {
                    method: "POST",
                    headers: {
                        "Content-Type": "application/json",
                    },
                    body: JSON.stringify({
                        memberId: memberId,
                        name: name,
                        yearId: parseInt(yearId),
                    }),
                }
            );

            const result = await response.json();

            // Process API response
            if (result.message == "PDF generated successfully") {
                // Download PDF if URL provided
                if (result.pdfUrl) {
                    const link = document.createElement("a");
                    link.href = result.pdfUrl;
                    link.target = "_blank";
                    link.download = `invoice_${name}_${yearId}.pdf`;
                    document.body.appendChild(link);
                    link.click();
                    document.body.removeChild(link);
                } else {
                    // Show success message if no direct download
                    alert(`PDF generated successfully for ${name} - Year ${yearId}`);
                }
            } else {
                alert(`Error generating PDF: ${result.message || "Unknown error"}`);
            }

            // Restore download icon after successful completion
            if (imgElement) {
                imgElement.src =
                    "https://cdn.prod.website-files.com/64091ce7166e6d5fb836545e/689dcf57a789344578fd6a2a_download_payment.svg";
                imgElement.style.animation = "";
                imgElement.style.cursor = "pointer";
            }
        } catch (error) {
            console.error("Error generating PDF:", error);
            alert(`Error generating PDF: ${error.message}`);

            // Restore download icon on error
            if (imgElement) {
                imgElement.src =
                    "https://cdn.prod.website-files.com/64091ce7166e6d5fb836545e/689dcf57a789344578fd6a2a_download_payment.svg";
                imgElement.style.animation = "";
                imgElement.style.cursor = "pointer";
            }
        }
    }

    // Resolve member for normal login or Admin peek (URL / window / Memberstack)
    static resolveMemberContext() {
        const params = new URLSearchParams(window.location.search || "");
        const peekToken = params.get("peekToken") || "";
        const testMemberId = params.get("testMemberId") || "";
        const testAccountEmail = params.get("testAccountEmail") || "";
        const isPeek = Boolean(peekToken && testMemberId);

        let memberId = (window.globalMemberId || "").trim();
        let accountEmail = (window.globalAccountEmail || "").trim();

        // Peek URL is authoritative once token is present
        if (isPeek && testMemberId) {
            memberId = memberId || testMemberId;
            accountEmail = accountEmail || testAccountEmail;
        }

        if (!memberId) {
            try {
                const raw = localStorage.getItem("memberstack");
                const ms = raw ? JSON.parse(raw) : null;
                memberId = (ms && ((ms.information && ms.information.id) || ms.id)) || "";
                accountEmail = accountEmail || (ms && (ms.email || (ms.auth && ms.auth.email))) || "";
            } catch (e) {
                console.warn("PaymentHistory: memberstack unreadable", e);
            }
        }

        return { memberId, accountEmail, isPeek, peekToken };
    }

    // Mid-page peek boot is async; wait briefly so we do not redirect before globals exist
    static waitForMemberId(maxMs = 4000, stepMs = 50) {
        return new Promise((resolve) => {
            const started = Date.now();
            const tick = () => {
                const ctx = PaymentHistory.resolveMemberContext();
                if (ctx.memberId) {
                    resolve(ctx);
                    return;
                }
                if (Date.now() - started >= maxMs) {
                    resolve(ctx);
                    return;
                }
                setTimeout(tick, stepMs);
            };
            tick();
        });
    }

    // Webflow footer should only call this — keeps boot logic in one place
    static bootFromWebflow() {
        const start = async () => {
            try {
                // Hide Webflow Lorem/Rohit as soon as boot starts (before any await)
                const paidResource = document.querySelector(".portal-info-wrapper");
                if (paidResource) paidResource.style.display = "none";
                const spinner = document.getElementById("half-circle-spinner");
                if (spinner) spinner.style.display = "block";

                const params = new URLSearchParams(window.location.search || "");
                const peekToken = params.get("peekToken") || "";
                const testMemberId = params.get("testMemberId") || "";
                const isPeek = Boolean(peekToken && testMemberId);

                // Peek APIs need token wrapper before getPortalDetail fires
                if (isPeek) {
                    if (!window.BdcPortalPeek) {
                        throw new Error("portal_admin_peek.js must load before PaymentHistory boot");
                    }
                    const allowed = await window.BdcPortalPeek.canPortalPeek();
                    if (!allowed) {
                        window.location.href =
                            window.location.origin + "/portal/login-admit-account";
                        return;
                    }
                    window.BdcPortalPeek.installPeekFetch();
                }

                const ctx = await PaymentHistory.waitForMemberId();
                if (!ctx.memberId) {
                    console.error("PaymentHistory boot: no memberId after wait");
                    window.location.href = window.location.origin + "/log-in";
                    return;
                }
                // Keep window globals aligned for other embeds on the page
                window.globalMemberId = ctx.memberId;
                if (ctx.accountEmail) window.globalAccountEmail = ctx.accountEmail;

                if (typeof PaymentHistory !== "function") {
                    throw new Error("PaymentHistory class failed to load from CDN");
                }
                new PaymentHistory({
                    accountEmail: ctx.accountEmail || "",
                    memberId: ctx.memberId,
                    apiBaseURL: window.BDC_API && window.BDC_API.member,
                    bTypeApiBaseURL: window.BDC_API && window.BDC_API.communication,
                });
            } catch (error) {
                console.error("PaymentHistory.bootFromWebflow failed", error);
                const paidResource = document.querySelector(".portal-info-wrapper");
                if (paidResource) paidResource.style.display = "none";
                const spinner = document.getElementById("half-circle-spinner");
                if (spinner) spinner.style.display = "none";
                const noRecord = document.querySelector('[data-container="no-record-found"]');
                if (noRecord) noRecord.style.display = "block";
            }
        };

        if (document.readyState === "loading") {
            document.addEventListener("DOMContentLoaded", start);
        } else {
            start();
        }
    }
}