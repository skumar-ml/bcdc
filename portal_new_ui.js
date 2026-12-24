/*
       
Purpose: Primary BCDC portal experience that aggregates forms, invoices, briefs, class details, and supplementary data with modern UI. Manages the complete student portal interface.

Brief Logic: Fetches portal data, announcements, and millions data from multiple APIs. Creates tabs for each student, displays invoices, briefs, supplementary programs, class details, and millions transactions. Handles referrals access control, updates sidebar counts, and manages all portal interactions.

Are there any dependent JS files: No

*/
class Portal {
    /**
     * Constructor - Initializes the Portal instance
     * @param {Object} data - Configuration data containing API URLs and member information
     * @param {Function} onReady - Callback function to execute when portal is fully loaded
     */
    constructor(data, onReady) {
        this.data = data; // Store configuration data
        // Admin peek: URL testMemberId wins so we don't load the Memberstack session's family
        if (window.BdcPortalPeek && typeof window.BdcPortalPeek.applyPeekMemberIdToData === "function") {
            window.BdcPortalPeek.applyPeekMemberIdToData(this.data);
        } else {
            try {
                var peekParams = new URLSearchParams(window.location.search);
                // Leftover testMemberId must not change a normal Memberstack session
                var peekId = peekParams.get("testMemberId");
                if (peekId && peekParams.get("peekToken")) this.data.memberId = peekId;
            } catch (e) { /* keep embed memberId */ }
        }
        this.spinner = document.getElementById("half-circle-spinner"); // Loading spinner element
        this.onReady = onReady; // Callback function for when portal is ready
        this.memberCreditBalance = 0; // Wallet credits auto-applied to invoice remaining
        window.__portalApiBaseURL = this.data.apiBaseURL;
        // Hide referrals until portal data confirms access
        this.setReferralsLinksVisibility(false);
        this.render(); // Start rendering the portal
    }

    /**
     * Fetches portal data from the API
     * @returns {Promise<Object>} Portal data containing student information
     */
    async fetchData() {
        try {
            const url = `${this.data.apiBaseURL}getPortalDetail/${this.data.memberId}`;
            const result = await this.readJsonGet(url);
            if (!result.ok) throw new Error('Network response was not ok');
            const apiData = result.data;
            // Backend returns a plain-text "No data Found" sentinel for members with no students yet
            if (apiData === 'No data Found' || String(result.text || '').trim() === 'No data Found') {
                return 'No data Found';
            }
            this.portalDetailApiData = apiData;
            window.__portalGetPortalDetailResponse = apiData;
            return apiData;
        } catch (error) {
            const portalMessage = document.querySelector('.portal-message')
            this.spinner.style.display = 'none';
            portalMessage.style.display = 'block';
            return;
        }

    }

    /**
     * Reuse the page-load GET cache when utils.js is present; otherwise keep the old fetch path.
     * @param {string} url
     * @returns {Promise<{ok: boolean, data: *, text: string}>}
     */
    async readJsonGet(url) {
        if (typeof window.bdcSharedJsonGet === 'function') {
            return window.bdcSharedJsonGet(url);
        }
        const response = await bdcFetch(url);
        const text = await response.text();
        let data = null;
        try {
            data = text ? JSON.parse(text) : null;
        } catch (parseError) {
            if (String(text).trim() === 'No data Found') data = 'No data Found';
            else throw parseError;
        }
        return { ok: response.ok, data: data, text: text };
    }

    /**
     * Fetches millions transaction data for the member
     * @returns {Promise<Array>} Array of millions transaction data or empty array if failed
     */
    async fetchMillionsData() {
        try {
            const result = await this.readJsonGet(`${this.data.apiBaseURL}getMillionsTransactionData/${this.data.memberId}`);
            if (!result.ok) {
                return { millions_transactions: [] };
            }
            return result.data || { millions_transactions: [] };
        } catch (error) {
            console.error('Error fetching millions data:', error);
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
            console.error('Error fetching credit balance:', error);
            return 0;
        }
    }
    /**
     * Returns true when a paid session qualifies for referrals (not refunded).
     * @param {Object} session - Portal session from getPortalDetail
     */
    sessionQualifiesForReferral(session) {
        if (!session || session.isRefunded) return false;
        const hasClassDetail = session?.classDetail && Object.keys(session.classDetail).length > 0;
        const hasSummerProgram = session?.summerProgramDetail && Object.keys(session.summerProgramDetail).length > 0;
        return hasClassDetail || hasSummerProgram;
    }

    /**
     * Returns true when session has class or summer program detail.
     * @param {Object} session - Portal session from getPortalDetail
     */
    sessionHasProgramData(session) {
        if (!session) return false;
        const hasClassDetail = session.classDetail && Object.keys(session.classDetail).length > 0;
        const hasSummerProgram = session.summerProgramDetail && Object.keys(session.summerProgramDetail).length > 0;
        return hasClassDetail || hasSummerProgram;
    }

    /**
     * Returns true when session has at least one registration form.
     * @param {Object} session - Portal session from getPortalDetail
     */
    sessionHasRegistrationForms(session) {
        if (!session?.formList || !Array.isArray(session.formList)) return false;
        return session.formList.some((group) => Array.isArray(group.forms) && group.forms.length > 0);
    }

    /**
     * Sorts sessions by createdOn descending (most recent first).
     * @param {Array} sessions - Portal session list
     */
    sortSessionsByCreatedOnDesc(sessions) {
        return [...sessions].sort(
            (a, b) => new Date(b.createdOn || 0) - new Date(a.createdOn || 0)
        );
    }

    /**
     * Returns the latest createdOn across all current sessions.
     * @param {Object} studentData - Portal student payload for one student
     */
    getLatestCurrentSessionDate(studentData) {
        const sessions = studentData?.currentSession;
        if (!Array.isArray(sessions) || !sessions.length) return new Date(0);
        return sessions.reduce((latest, session) => {
            const sessionDate = new Date(session.createdOn || 0);
            return sessionDate > latest ? sessionDate : latest;
        }, new Date(0));
    }

    /**
     * Merges currentSession entries into one student object for portal rendering.
     * Program data, forms, and invoices may live on different session indices.
     * @param {Object} studentData - Portal student payload for one student
     */
    getMergedCurrentSessionStudent(studentData) {
        const sessions = studentData?.currentSession;
        if (!Array.isArray(sessions) || !sessions.length) return null;

        const sortedSessions = this.sortSessionsByCreatedOnDesc(sessions);
        const programSession = sortedSessions.find((session) => this.sessionHasProgramData(session)) || sortedSessions[0];
        const formSession = sortedSessions.find((session) => this.sessionHasRegistrationForms(session));

        const mergedFormList = [];
        const mergedFormCompletedList = [];
        const seenFormIds = new Set();

        sessions.forEach((session) => {
            if (Array.isArray(session.formList)) {
                session.formList.forEach((group) => {
                    const forms = (group.forms || []).filter((form) => {
                        if (seenFormIds.has(form.formId)) return false;
                        seenFormIds.add(form.formId);
                        return true;
                    });
                    if (forms.length) {
                        mergedFormList.push({ ...group, forms });
                    }
                });
            }
            if (Array.isArray(session.formCompletedList)) {
                session.formCompletedList.forEach((completedForm) => {
                    if (!mergedFormCompletedList.some((item) => item.formId === completedForm.formId)) {
                        mergedFormCompletedList.push(completedForm);
                    }
                });
            }
        });

        const mergedInvoices = sessions.flatMap((session) =>
            Array.isArray(session.invoiceList) ? session.invoiceList : []
        );

        return {
            ...programSession,
            studentDetail: formSession?.studentDetail || programSession.studentDetail,
            formList: mergedFormList.length ? mergedFormList : (programSession.formList || []),
            formCompletedList: mergedFormCompletedList.length ? mergedFormCompletedList : (programSession.formCompletedList || []),
            invoiceList: mergedInvoices.length ? mergedInvoices : programSession.invoiceList,
        };
    }

    /**
     * Returns true when a student has a non-refunded current or future paid session.
     * @param {Object} studentData - Portal student payload for one student
     */
    studentHasReferralAccess(studentData) {
        const hasCurrentSession = Array.isArray(studentData?.currentSession) &&
            studentData.currentSession.some((session) => this.sessionQualifiesForReferral(session));
        const hasFutureSession = Array.isArray(studentData?.futureSession) &&
            studentData.futureSession.some((session) => this.sessionQualifiesForReferral(session));
        return hasCurrentSession || hasFutureSession;
    }

    /**
     * Shows or hides referral links in the sidebar.
     * @param {boolean} visible - Whether referral links should be shown
     */
    setReferralsLinksVisibility(visible) {
        document.querySelectorAll('[sidebar-menu="referrals"]').forEach((referralsLink) => {
            referralsLink.style.display = visible ? "flex" : "none";
        });
    }

    /**
     * Checks referral sidebar access from getPortalDetail.
     * Show when any student has a non-refunded paid current or future session.
     * @param {Array|string|null} data - Student data array from getPortalDetail
     */
    checkReferralsAccess(data) {
        const currentDateTime = new Date().toISOString();
        if (!data || data === "No data Found" || !Array.isArray(data) || data.length === 0) {
            this.setReferralsLinksVisibility(false);
            localStorage.setItem(
                "hasReferralSession",
                JSON.stringify({ hasCurrentSession: false, currentDateTime, memberId: this.data.memberId })
            );
            return;
        }

        let hasReferralAccess = false;
        data.forEach((studentObj) => {
            const studentName = Object.keys(studentObj)[0];
            const studentData = studentObj[studentName];
            if (this.studentHasReferralAccess(studentData)) {
                hasReferralAccess = true;
            }
        });

        this.setReferralsLinksVisibility(hasReferralAccess);
        localStorage.setItem(
            "hasReferralSession",
            JSON.stringify({ hasCurrentSession: hasReferralAccess, currentDateTime, memberId: this.data.memberId })
        );
    }
    /**
     * Fetches announcements for the member
     * @returns {Promise<Array>} Array of announcements or empty array if failed
     */
    async fetchAnnouncements() {
        try {
            const result = await this.readJsonGet(`${this.data.typeBApiBaseURL}getAnnouncement/${this.data.memberId}`);
            if (!result.ok) {
                return { announcement: [] };
            }
            return result.data || { announcement: [] };
        } catch (error) {
            console.error('Error fetching announcements:', error);
            return { announcement: [] };
        }
    }

    /**
     * Controls visibility of free and paid resources based on response data
     * @param {Object} response - Response data to determine resource visibility
     */
    hideShowFreeAndPaidResources(response) {
        const freeResourcesDivs = document.querySelectorAll('[data-resources="free"]');
        const paidResource = document.querySelectorAll('[data-resources="paid"]');
        if (!response) {
            if (freeResourcesDivs) freeResourcesDivs.forEach(div => div.style.display = "block");
            if (paidResource) paidResource.forEach(div => div.style.display = "none");
            this.spinner.style.display = "none";
            return;
        }
        if (freeResourcesDivs) freeResourcesDivs.forEach(div => div.style.display = "none");
        if (paidResource) paidResource.forEach(div => div.style.display = "grid");
    }

    /**
     * Main render method - orchestrates the entire portal rendering process
     * Fetches data, sets up tabs, initializes components, and handles UI updates
     */
    async render() {
        // Hide breakdown if Webflow left the modal Visible after editing
        this.setupInvoiceBreakdownModal();
        const paidResource = document.querySelector('.portal-info-wrapper')
        paidResource.style.display = "none";
        this.spinner.style.display = "block";
        // Start every dashboard call together so sidebar can join the same in-flight GETs
        const portalPromise = this.fetchData();
        const creditPromise = this.fetchCreditBalance();
        const millionsPromise = this.fetchMillionsData();
        const announcementsPromise = this.fetchAnnouncements();
        const [data, creditBalance] = await Promise.all([portalPromise, creditPromise]);
        this.memberCreditBalance = creditBalance;
        if (data == "No data Found" || !data) {
            this.hideShowFreeAndPaidResources(false);
            this.checkReferralsAccess(data);
            return false
        }
        // Paint class/invoice content as soon as portal + credits are ready
        const millionsData = await Promise.race([
            millionsPromise,
            Promise.resolve({ millions_transactions: [] })
        ]);
        const announcements = await Promise.race([
            announcementsPromise,
            Promise.resolve({ announcement: [] })
        ]);
        this.millionsTransactions = this.normalizeMillionsTransactions(millionsData);
        this.dashboardAnnouncements = this.normalizeAnnouncements(announcements);
        this.setupTabs(data, this.millionsTransactions, this.dashboardAnnouncements);
        this.initTooltips();
        this.initiateLightbox();
        Webflow.require('tabs').redraw();
        this.initializeFAQAccordion();
        this.initializeInvoiceAccordion();
        this.checkReferralsAccess(data);
        paidResource.style.display = "block";
        this.spinner.style.display = "none";
        this.dashboardContentReady = true;

        // Update sidebar millions count for the initially active tab
        this.updateSidebarMillionsCount(this.millionsTransactions, this.getCurrentStudentName());

        // Update sidebar millions count on tab change
        document.querySelectorAll('.portal-tab-link').forEach(tab => {
            tab.addEventListener('click', () => {
                setTimeout(() => {
                    this.updateSidebarMillionsCount(this.millionsTransactions, this.getCurrentStudentName());
                }, 0);
            });
        });
        millionsPromise.then((lateMillions) => {
            this.applyDashboardMillions(lateMillions);
        });
        announcementsPromise.then((lateAnnouncements) => {
            this.applyDashboardAnnouncements(lateAnnouncements);
        });
        if (typeof this.onReady === 'function') {
            this.onReady();
        }
    }

    // Millions API returns { millions_transactions }; empty paint uses []
    normalizeMillionsTransactions(millionsData) {
        if (Array.isArray(millionsData)) return millionsData;
        if (millionsData && Array.isArray(millionsData.millions_transactions)) {
            return millionsData.millions_transactions;
        }
        return [];
    }

    // Announcement UI reads .announcement; keep that shape even when the call is late
    normalizeAnnouncements(announcements) {
        if (announcements && Array.isArray(announcements.announcement)) return announcements;
        return { announcement: [] };
    }

    // Fill millions after the tabs are already visible
    applyDashboardMillions(millionsData) {
        if (!this.dashboardContentReady) return;
        this.millionsTransactions = this.normalizeMillionsTransactions(millionsData);
        const tabMenu = document.querySelector('.portal-tab-menus');
        const tabContent = document.querySelector('.portal-tab-content');
        if (!tabMenu || !tabContent) return;
        const links = tabMenu.querySelectorAll('.portal-tab-link');
        const panes = tabContent.querySelectorAll('.portal-tab-pane');
        links.forEach((link, idx) => {
            const studentName = link.querySelector('.portal-tab-text-semibold')
                ? link.querySelector('.portal-tab-text-semibold').textContent
                : '';
            if (panes[idx]) {
                this.renderMillions(panes[idx], { studentDetail: { studentName: studentName } }, this.millionsTransactions);
            }
        });
        this.updateSidebarMillionsCount(this.millionsTransactions, this.getCurrentStudentName());
    }

    // Fill announcement cards after the tabs are already visible
    applyDashboardAnnouncements(announcements) {
        if (!this.dashboardContentReady) return;
        this.dashboardAnnouncements = this.normalizeAnnouncements(announcements);
        document.querySelectorAll('.portal-tab-pane').forEach((tabPane) => {
            this.renderRecentAnnouncements(tabPane, this.dashboardAnnouncements);
        });
    }
    getCurrentStudentName = () => {
        const currentTab = document.querySelector('.portal-tab-link.w--current');
        return currentTab ? currentTab.querySelector('.portal-tab-text-semibold').textContent : '';
    };
    /**
     * Sets up dynamic tabs for each student
     * Creates tab links and panes based on student data, sorts by most recent session
     * @param {Array} data - Student data array
     * @param {Array} millionsData - Millions transaction data
     * @param {Array} announcements - Announcements data
     */
    setupTabs(data, millionsData, announcements) {
        // 1. Get references to tab menu and tab panes
        const tabMenu = document.querySelector('.portal-tab-menus');
        const tabLinks = tabMenu.querySelectorAll('.portal-tab-link');
        const tabContent = document.querySelector('.portal-tab-content');
        const tabPanes = tabContent.querySelectorAll('.portal-tab-pane');

        // 2. Use all student data
        const students = data;
        // 3. Use the first tab and pane as templates
        const tabLinkTemplate = tabLinks[0].cloneNode(true);
        const tabPaneTemplate = tabPanes[0].cloneNode(true);

        // 4. Remove all existing tab links and panes
        tabLinks.forEach((link, idx) => { if (idx > 0) link.remove(); });
        tabPanes.forEach((pane, idx) => { if (idx > 0) pane.remove(); });

        // 5. Clear the first tab link and pane
        const firstTabLink = tabMenu.querySelector('.portal-tab-link');
        const firstTabPane = tabContent.querySelector('.portal-tab-pane');

        // Remove active classes
        firstTabLink.classList.remove('w--current');
        firstTabLink.setAttribute('aria-selected', 'false');
        firstTabPane.classList.remove('w--tab-active');
        // Sort students by latest currentSession createdOn (most recent first)
        students.sort((a, b) => {
            const aData = Object.values(a)[0];
            const bData = Object.values(b)[0];
            const aDate = this.getLatestCurrentSessionDate(aData);
            const bDate = this.getLatestCurrentSessionDate(bData);
            return bDate - aDate;
        });
        // 6. For each student, create tab link and pane
        students.forEach((student, idx) => {
            // get Object key from the student object
            const studentName = Object.keys(student)[0];
            const studentData = Object.values(student)[0];
            const hasCurrentSessions = Array.isArray(studentData.currentSession) && studentData.currentSession.length > 0;
            const currentSession = hasCurrentSessions ? this.getMergedCurrentSessionStudent(studentData) : null;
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
            // Set tab attributes
            tabLink.setAttribute('data-w-tab', 'Tab-' + idx);
            tabLink.setAttribute('id', 'w-tabs-0-data-w-tab-' + idx);
            tabLink.setAttribute('href', '#w-tabs-0-data-w-pane-' + idx);
            tabLink.setAttribute('aria-controls', 'w-tabs-0-data-w-pane-' + idx);
            tabPane.setAttribute('data-w-tab', 'Tab-' + idx);
            tabPane.setAttribute('id', 'w-tabs-0-data-w-pane-' + idx);
            tabPane.setAttribute('aria-labelledby', 'w-tabs-0-data-w-tab-' + idx);
            // Set active class for first tab
            if (idx === 0) {
                tabLink.classList.add('w--current');
                tabLink.setAttribute('aria-selected', 'true');
                tabPane.classList.add('w--tab-active');
            } else {
                tabLink.classList.remove('w--current');
                tabLink.setAttribute('aria-selected', 'false');
                tabPane.classList.remove('w--tab-active');
            }
            // Set label
            if (tabLink.querySelector('.portal-tab-text-semibold')) {
                tabLink.querySelector('.portal-tab-text-semibold').textContent = studentName;
            }
            // Render content inside tab based on available data
            this.renderStudentTab(tabPane, studentData, millionsData, announcements);
            if (currentSession) {
                // Show all main sections
                tabPane.querySelectorAll('.recent-announcement-div.current-class, .recent-announcement-info-div, [data-portal="invoice-form-accordian"], .millions-balance-flex-wrapper').forEach(el => {
                    if (el) el.style.display = '';
                });
                // Show/hide registration-form-accordian based on formList in currentSession
                const regFormAccordian = tabPane.querySelector('.registration-form-accordian');
                if (this.sessionHasRegistrationForms(currentSession)) {
                    if (regFormAccordian) regFormAccordian.style.display = 'block';
                } else {
                    if (regFormAccordian) regFormAccordian.style.display = 'none';
                }


            } else {
                // Hide all main sections if no currentSession
                tabPane.querySelectorAll('.recent-announcement-div.current-class, .recent-announcement-info-div, [data-portal="invoice-form-accordian"], .calendar-info-grid-wrapper, .millions-balance-flex-wrapper').forEach(el => {
                    if (el) el.style.display = 'none';
                });
                // Hide registration-form-accordian if no currentSession
                tabPane.querySelectorAll('.registration-form-accordian').forEach(el => {
                    if (el) el.style.display = 'none';
                });

                // display the invoice if futureSession or pastSession invoices exist
                const futureInvoices = studentData.futureSession.flatMap(session => session.invoiceList || []);
                var invoices = [].concat(futureInvoices);
                if (invoices.length > 0) {
                    const invoiceAccordian = tabPane.querySelector('[data-portal="invoice-form-accordian"]');
                    if (invoiceAccordian) invoiceAccordian.style.display = 'block';
                }

            }
            // Always handle Future Classes and Past Class History
            // Future Classes
            const futureClassesDiv = tabPane.querySelector('.sem-classes-info-div.future-classes');
            if (studentData.futureSession && Array.isArray(studentData.futureSession) && studentData.futureSession.length > 0) {
                if (futureClassesDiv) futureClassesDiv.style.display = '';
            } else {
                if (futureClassesDiv) futureClassesDiv.style.display = 'none';
            }
            // Past Class History
            const pastClassesDiv = tabPane.querySelectorAll('.sem-classes-info-div')[1]; // assuming second div is for past classes
            if (studentData.pastSession && Array.isArray(studentData.pastSession) && studentData.pastSession.length > 0) {
                if (pastClassesDiv) pastClassesDiv.style.display = '';
            } else {
                if (pastClassesDiv) pastClassesDiv.style.display = 'none';
            }
        });
    }

    /**
     * Main function to render individual student tab content
     * Handles current class, millions, uploaded content, and recommended level sections
     * @param {HTMLElement} tabPane - The tab pane element to render content into
     * @param {Object} studentData - Student data object
     * @param {Array} millionsData - Millions transaction data
     * @param {Array} announcements - Announcements data
     */
    renderStudentTab(tabPane, studentData, millionsData, announcements) {
        const student = this.getMergedCurrentSessionStudent(studentData);
        if (student) {
            this.renderCurrentClassSection(tabPane, student);
            this.renderMillions(tabPane, student, millionsData);
            this.renderUploadedContent(tabPane, student, studentData);
            this.renderRecommendedLevel(tabPane, student, studentData)
        } else {
            this.renderInvoiceAccordionStyled(tabPane, [], studentData);
            setTimeout(() => {
                this.renderPendingItems(tabPane, [], studentData);
            }, 500);
            // hide recommended section if student data is empty
            const recommendedSection = tabPane.querySelector('.next-recomm-prog-container');
            recommendedSection.style.display = 'none';
        }
        // render pending items text after a delay to ensure data is ready
        setTimeout(() => {

            this.renderPendingItems(tabPane, student || [], studentData);
        }, 500);

        this.renderRecentAnnouncements(tabPane, announcements);
        this.renderFutureClasses(tabPane, studentData);
        this.renderPastClasses(tabPane, studentData);
    }
    /**
     * Renders the recommended level section with pre-registration and registration logic
     * Handles bundle visibility, time-based registration periods, and button states
     * @param {HTMLElement} tabPane - The tab pane element
     * @param {Object} student - Current student data
     * @param {Object} studentData - Complete student data including future sessions
     */
    renderRecommendedLevel(tabPane, student, studentData) {
        const recommendedSection = tabPane.querySelector('.next-recomm-prog-container');
        const programTitle = tabPane.querySelector('.next-recomm-prog-title');
        const bundleContainer = tabPane.querySelector('[data-pre-registration="container"]');

        if (!bundleContainer) return;
        const studentName = student.studentDetail.studentName;
        if (programTitle) {
            programTitle.textContent = `Next Recommended Program for ${studentName}`;
        }

        const recommendedLevel = student.recommendedLevel;
        // Display uses unpurchased options only; stored recommendedLevel stays unchanged.
        const recommendedOptions = this.unpurchasedRecommendedLevels(recommendedLevel, studentData);
        const displayRecommended = this.withRecommendedOptions(recommendedLevel, recommendedOptions);

        // Check if recommended level is empty
        const isRecommendedEmpty = recommendedOptions.length === 0;

        // Check if student has bundle
        const hasBundle = this.checkHasBundle(studentData);

        // Get current time-based visibility status
        const timeBasedVisibility = this.getTimeBasedVisibility(recommendedLevel, studentData);


        // Hide entire bundle container if no bundle and no recommended program
        if (!hasBundle && isRecommendedEmpty) {
            if (bundleContainer) {
                bundleContainer.style.display = 'none';
            }
            return;
        }

        // Show bundle container if either has bundle or has recommended program
        if (bundleContainer) {
            bundleContainer.style.display = 'block';
        }

        // Handle pre-reg-container visibility based on bundle status and pre-registration timing
        const preRegContainer = tabPane.querySelector('.pre-reg-container');
        let showPreRegContainer = false;
        if (preRegContainer) {
            if (hasBundle && timeBasedVisibility.showPreRegistration) {
                preRegContainer.style.display = '';
                showPreRegContainer = true;

                // Update pre-registration username dynamically
                const preRegUserName = preRegContainer.querySelector('.pre-reg-user-name');
                if (preRegUserName && studentName) {
                    preRegUserName.textContent = studentName + "'s";
                }

                // Start registration timer for pre-registration end date
                this.startRegistrationTimer(preRegContainer, studentData);
            } else {
                preRegContainer.style.display = 'none';
                showPreRegContainer = false;
            }
        }

        // Handle recommended program visibility based on registration timing
        let showRecommendedSection = false;
        if (isRecommendedEmpty) {
            recommendedSection.style.display = 'none';
            showRecommendedSection = false;
        } else {
            // Show recommended section only during registration period
            if (timeBasedVisibility.showRegistration) {
                recommendedSection.style.display = '';
                showRecommendedSection = true;
            } else {
                recommendedSection.style.display = 'none';
                showRecommendedSection = false;
            }
        }

        // Hide entire bundle container if both sections are hidden
        if (!showPreRegContainer && !showRecommendedSection) {
            if (bundleContainer) {
                bundleContainer.style.display = 'none';
                return;
            }
        }

        if (isRecommendedEmpty || !showRecommendedSection) {
            if (recommendedSection) recommendedSection.style.display = 'none';
            return;
        }

        // One recommended block. Remaining levels share the "A or B" line.
        const textEls = recommendedSection.querySelectorAll('[data-portal="next-recomm-prog-text"]');
        if (!textEls || textEls.length === 0) return;

        const sessionYear = [recommendedLevel.session, recommendedLevel.year].filter(Boolean).join(' ');
        const levelLabel = this.recommendedLevelLabel(recommendedOptions);

        let displayText = '';
        if (sessionYear && levelLabel) displayText = `${sessionYear} | ${levelLabel}`;
        else if (sessionYear) displayText = sessionYear;
        else if (levelLabel) displayText = levelLabel;
        else if (recommendedLevel.grade) displayText = recommendedLevel.grade;

        if (!displayText) {
            recommendedSection.style.display = 'none';
        }

        // First element is the headline line we want to update
        textEls[0].textContent = displayText;

        // Implement new button visibility logic
        this.updateButtonVisibility(bundleContainer, displayRecommended, timeBasedVisibility, studentData);

        // Update modal content and add click event for Learn More button
        this.updateModalContent(student, displayRecommended, tabPane, studentData);
        this.addLearnMoreClickEvent(bundleContainer, student, displayRecommended, studentData);

        const earlyBirdDeadline = recommendedLevel && recommendedLevel.earlyBirdDeadlineDate;
        this.syncEarlyBirdOffer(recommendedSection, earlyBirdDeadline);
        // Several remaining levels turn Register Now into a dropdown.
        this.updateEnrollNowLinks(bundleContainer, displayRecommended, tabPane, studentData);
    }
    /**
     * Button row sits beside the Webflow card, not inside it.
     */
    recommendedButtonRow(card) {
        const section = card && card.querySelector ? card.querySelector('.next-recomm-prog-container') : null;
        const host = section || card;
        const next = host && host.nextElementSibling;
        if (next && next.classList && next.classList.contains('next-recomm-buttons-left')) return next;
        if (card && card.querySelector) return card.querySelector('.next-recomm-buttons-left');
        return null;
    }
    /**
     * Register Now button on the recommended block, including the sibling button row.
     */
    recommendedRegisterButton(card) {
        if (!card) return null;
        const row = this.recommendedButtonRow(card) || card;
        return row.querySelector('#enroll-now-btn-2')
            || row.querySelector('a.main-button:not([data-portal="next-recomm-learn-more"])');
    }

    /**
     * Enroll sentence on the recommended card. After early bird, keep the line and drop the discount claim.
     */
    recommendedEnrollSentence(offerActive) {
        if (offerActive) {
            return "It's time to enroll in the next semester. Lock in your spot early and save with our Early Bird Discounts.";
        }
        return "It's time to enroll in the next semester.";
    }
    /**
     * True only while the early-bird deadline is still in the future.
     */
    isEarlyBirdOfferActive(deadlineString) {
        if (!deadlineString) return false;
        const parsed = new Date(String(deadlineString).replace(' ', 'T'));
        return !isNaN(parsed.getTime()) && parsed.getTime() > Date.now();
    }
    /**
     * Hide the early-bird badge and countdown after the offer, and rewrite the enroll sentence.
     */
    setEarlyBirdOfferVisible(contextEl, visible) {
        if (!contextEl) return;
        const display = visible ? '' : 'none';
        const badge = contextEl.querySelector('.early-bird-rounded-div');
        if (badge) badge.style.display = display;
        const offerLabel = contextEl.querySelector('.offer-text-gray');
        const offerWrap = offerLabel && offerLabel.closest('.next-recomm-prog-flex-wrapper');
        if (offerWrap) offerWrap.style.display = display;
        const texts = contextEl.querySelectorAll('[data-portal="next-recomm-prog-text"]');
        // Keep the enroll line. After early bird, change the sentence instead of removing it.
        if (texts.length > 1) {
            texts[1].style.display = '';
            texts[1].textContent = this.recommendedEnrollSentence(visible);
        }
        const modalOffer = contextEl.querySelector('.early-bird-info-rounded-div');
        if (modalOffer) modalOffer.style.display = display;
    }

    /**
     * Show the live early-bird offer, or rewrite the enroll sentence after it ends.
     */
    syncEarlyBirdOffer(contextEl, deadlineString) {
        if (!contextEl) return;
        const active = this.isEarlyBirdOfferActive(deadlineString);
        this.setEarlyBirdOfferVisible(contextEl, active);
        if (!active) {
            if (contextEl._countdownInterval) {
                clearInterval(contextEl._countdownInterval);
                contextEl._countdownInterval = null;
            }
            return;
        }
        this.startOfferCountdown(contextEl, deadlineString);
    }
    /**
     * Updates button visibility based on bundle status and registration timing
     * @param {HTMLElement} recommendedSection - The recommended section element
     * @param {Object} student - Current student data
     * @param {Object} recommendedLevel - Recommended level data
     * @param {Object} timeBasedVisibility - Time-based visibility status
     * @param {Object} studentData - Complete student data
     */
    updateButtonVisibility(recommendedSection, recommendedLevel, timeBasedVisibility, studentData) {
        // Get the buttons
        const registerNowBtn = this.recommendedRegisterButton(recommendedSection);
        const learnMoreBtn = recommendedSection.querySelector('[data-portal="next-recomm-learn-more"]')
            || (this.recommendedButtonRow(recommendedSection) && this.recommendedButtonRow(recommendedSection).querySelector('[data-portal="next-recomm-learn-more"]'));

        if (!registerNowBtn || !learnMoreBtn) return;

        // Condition A: Check if student has bundle (pre-reg-container) in future sessions except Summer
        const hasBundle = this.checkHasBundle(studentData);

        // Condition B: Check if returner conversion is published in recommendedLevel
        const hasReturnerConversion = this.checkReturnerConversion(recommendedLevel);

        // Debug logging

        // Apply button visibility logic based on time-based visibility
        if (timeBasedVisibility.showPreRegistration && timeBasedVisibility.showRegistration) {
            // Both periods are active: Show both buttons
            registerNowBtn.style.display = 'inline-block';
            learnMoreBtn.style.display = 'inline-block';
            recommendedSection.style.display = 'block';
        } else if (hasBundle && timeBasedVisibility.showPreRegistration) {
            // If A: Only show Register Now button during pre-registration
            registerNowBtn.style.display = 'inline-block';
            learnMoreBtn.style.display = 'none';
            recommendedSection.style.display = 'block';
        } else if (hasReturnerConversion && timeBasedVisibility.showRegistration) {
            // If B: Show both buttons during registration period
            registerNowBtn.style.display = 'inline-block';
            learnMoreBtn.style.display = 'inline-block';
            recommendedSection.style.display = 'block';
        } else if (hasBundle && hasReturnerConversion && timeBasedVisibility.showRegistration) {
            // If A & B: Show both buttons during registration period
            registerNowBtn.style.display = 'inline-block';
            learnMoreBtn.style.display = 'inline-block';
            recommendedSection.style.display = 'block';
        } else {
            // Default: Hide both buttons
            registerNowBtn.style.display = 'none';
            learnMoreBtn.style.display = 'none';
            recommendedSection.style.display = 'none';
        }
    }
    /**
     * Checks if student has bundle in future sessions (excluding Summer sessions)
     * @param {Object} student - Student data object
     * @returns {boolean} True if student has bundle, false otherwise
     */
    checkHasBundle(student) {
        // Check if student has bundle in future sessions except Summer
        if (!student.futureSession || !Array.isArray(student.futureSession)) {
            return false;
        }

        // Filter out futureSession objects that have classId
        const filteredSessions = student.futureSession.filter(session => !session.classId && session.earlyBirdDeadlineDate != "");
        if (filteredSessions.length == 0) {
            return false;
        }
        // Check if any remaining sessions are not Summer sessions
        const result = filteredSessions.some(session => {
            return !session.sessionName.toLowerCase().includes('summer');
        });

        return result;
    }
    /**
     * Checks if returner conversion is available in recommended level
     * @param {Object} recommendedLevel - Recommended level data
     * @returns {boolean} True if returner conversion is available, false otherwise
     */
    checkReturnerConversion(recommendedLevel) {
        // Check if returner conversion is published in recommendedLevel
        const result = recommendedLevel && (recommendedLevel.level || (recommendedLevel.levels && recommendedLevel.levels.length));
        return result;
    }
    /**
     * Ordered recommendation options from the portal payload.
     * Prefers levels[]; falls back to the legacy single level name.
     */
    recommendedLevelOptions(recommendedLevel) {
        if (!recommendedLevel || typeof recommendedLevel !== 'object') return [];
        if (Array.isArray(recommendedLevel.levels) && recommendedLevel.levels.length) {
            return recommendedLevel.levels
                .filter((item) => item && (item.name || item.id))
                .map((item) => ({
                    id: item.id || '',
                    name: item.name || '',
                    url: this.programPageUrl(item.id, item.name, item.url),
                }));
        }
        if (recommendedLevel.level) {
            return [{
                id: '',
                name: recommendedLevel.level,
                url: this.programPageUrl('', recommendedLevel.level, ''),
            }];
        }
        return [];
    }
    /**
     * Public checkout URL for a recommended level.
     * Customized Track is /programs/customized-learning, not the database id.
     */
    programPageUrl(levelId, levelName, existingUrl) {
        if (existingUrl) return existingUrl;
        const id = String(levelId || '');
        if (id === 'customizedtrack') return 'https://www.bergendebate.com/programs/customized-learning';
        if (id === 'X') return 'https://www.bergendebate.com/programs/level-x';
        if (id === 'worldschools') return 'https://www.bergendebate.com/programs/world-schools';
        const slug = String(levelName || '')
            .toLowerCase()
            .replace(/\s+/g, '-')
            .replace(/[^a-z0-9-]/g, '');
        return slug ? `https://www.bergendebate.com/programs/${slug}` : '';
    }
    /**
     * Headline / Learn More label: one name, or names joined with " or ".
     */
    recommendedLevelLabel(options) {
        return (options || []).map((item) => item.name).filter(Boolean).join(' or ');
    }
    /**
     * True when a future class matches this recommended level, session, and year.
     */
    isRecommendedLevelPurchased(studentData, recommendedLevel, option) {
        const sessions = studentData?.futureSession;
        const sessionLabel = recommendedLevel?.session;
        const year = recommendedLevel?.year;
        if (!Array.isArray(sessions) || !option || !sessionLabel || year == null || year === '') {
            return false;
        }
        const recommendedSession = `${String(sessionLabel).trim()} ${String(year).trim()}`.toLowerCase();
        const optionName = String(option.name || '').trim().toLowerCase();
        const optionId = String(option.id || '').trim().toLowerCase();
        return sessions.some((session) => {
            // Bundle rows have no classId; a withdrawn class can still need the card
            if (!session || session.isRefunded || !session.classId) return false;
            const futureSessionName = String(session.sessionName || '').trim().toLowerCase();
            if (futureSessionName !== recommendedSession) return false;
            const futureLevel = String(session.classDetail?.classLevel || '').trim().toLowerCase();
            const futureLevelId = futureLevel.replace(/^level\s+/, '');
            return futureLevel === optionName
                || (optionId && futureLevelId === optionId)
                || (optionId === 'customizedtrack' && (futureLevel.includes('customized') || futureLevelId === 'customizedtrack'));
        });
    }
    /**
     * Unpurchased recommendations in stored order. Does not mutate the payload.
     */
    unpurchasedRecommendedLevels(recommendedLevel, studentData) {
        return this.recommendedLevelOptions(recommendedLevel).filter(
            (option) => !this.isRecommendedLevelPurchased(studentData, recommendedLevel, option)
        );
    }
    /**
     * Display copy of recommendedLevel with the filtered option list.
     */
    withRecommendedOptions(recommendedLevel, options) {
        const copy = Object.assign({}, recommendedLevel || {});
        copy.levels = options || [];
        copy.level = options && options[0] ? options[0].name : '';
        return copy;
    }
    /**
     * Determines time-based visibility for pre-registration and registration periods
     * @param {Object} recommendedLevel - Recommended level data
     * @param {Object} studentData - Student data with future sessions
     * @returns {Object} Object with showPreRegistration and showRegistration boolean flags
     */
    getTimeBasedVisibility(recommendedLevel, studentData) {
        const now = new Date();
        let showPreRegistration = false;
        let showRegistration = false;

        // Check pre-registration period from future session
        if (studentData.futureSession && Array.isArray(studentData.futureSession)) {
            const futureSession = studentData.futureSession.find(session =>
                session['pre-registrationDates'] && session['pre-registrationDates'].preRegStartDate
            );

            if (futureSession && futureSession['pre-registrationDates']) {
                const preRegStart = new Date(futureSession['pre-registrationDates'].preRegStartDate.replace(' ', 'T'));
                const preRegEnd = new Date(futureSession.programDates.startDate.replace(' ', 'T'));

                showPreRegistration = now >= preRegStart && now <= preRegEnd;

            }
        }

        // Check registration period from recommended level
        // if (recommendedLevel && recommendedLevel['pre-registrationDates'] && recommendedLevel['pre-registrationDates'].preRegStartDate && recommendedLevel.registrationStartDate) {
        //     const regStart = new Date(recommendedLevel['pre-registrationDates'].preRegStartDate.replace(' ', 'T'));
        //     const regEnd = new Date(recommendedLevel.registrationEndDate.replace(' ', 'T'));

        //     showRegistration = now >= regStart && now <= regEnd;

        // }
    // check empty object for recommendedLevel
    if(Object.keys(recommendedLevel).length > 0){
        showRegistration = true;
    }

        return {
            showPreRegistration,
            showRegistration
        };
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
     * Updates modal content with student and recommended level information
     * @param {Object} student - Current student data
     * @param {Object} recommendedLevel - Recommended level data
     * @param {HTMLElement} tabPane - Tab pane element (optional)
     * @param {Object} studentData - Complete student data
     */
    updateModalContent(student, recommendedLevel, tabPane = "", studentData) {
        const modal = document.getElementById('next-recomm-modal');
        if (!modal) return;

        // Get student name (fallback to 'Student' if not available)
        const studentName = student.studentDetail.studentName || 'Student';

        // Update modal title using the new ID
        const titleEl = document.getElementById('modal-student-name');
        if (titleEl) {
            titleEl.textContent = `Next Step for ${studentName}`;
        }

        // Update recommended text using the new ID
        const recommendedTextEl = document.getElementById('modal-recommended-text');
        if (recommendedTextEl) {
            const sessionYear = [recommendedLevel.session, recommendedLevel.year].filter(Boolean).join(' ');
            const levelLabel = this.recommendedLevelLabel(this.recommendedLevelOptions(recommendedLevel)) || recommendedLevel.level || '';
            const gradeLabel = recommendedLevel.grade || '';

            let recommendedText = 'Recommended: ';
            if (sessionYear && levelLabel) {
                recommendedText += `${sessionYear} | ${levelLabel}`;
            } else if (sessionYear) {
                recommendedText += sessionYear;
            } else if (levelLabel) {
                recommendedText += levelLabel;
            } else if (gradeLabel) {
                recommendedText += gradeLabel;
            }

            recommendedTextEl.textContent = recommendedText;
        }
        // Update early-bird discount text from recommendedLevel.earlyBirdDiscount
        const earlyBirdTextEl = modal.querySelector('.early-bird-text');
        if (earlyBirdTextEl) {
            const discountAmount = recommendedLevel?.earlyBirdDiscount != null && recommendedLevel.earlyBirdDiscount !== ''
                ? recommendedLevel.earlyBirdDiscount
                : 150;
            const amountStr = typeof discountAmount === 'number' ? `$${discountAmount}` : (String(discountAmount).startsWith('$') ? discountAmount : `$${discountAmount}`);
            earlyBirdTextEl.textContent = `Early Bird Discount Available | Save ${amountStr}!`;
        }
        // Modal early-bird block follows the same deadline as the recommended cards.
        this.syncEarlyBirdOffer(modal, student && student.recommendedLevel && student.recommendedLevel.earlyBirdDeadlineDate);

        // Update modal's Enroll Now button link
        this.updateEnrollNowLinks(modal, recommendedLevel, tabPane, studentData);

        // Update "Why This Program" section
        const whyProgramTextEl = modal.querySelector('.why-this-program-rounded-div .dm-sans.blue-text');
        if (whyProgramTextEl) {
            const levelLabel = this.recommendedLevelLabel(this.recommendedLevelOptions(recommendedLevel)) || recommendedLevel.level || recommendedLevel.grade || 'this level';
            whyProgramTextEl.textContent = `Based on ${studentName}'s current level and performance, we recommend enrolling in ${levelLabel} for continued skill growth and advanced debate techniques.`;
        }
    }
    /**
     * Updates enrollment links based on recommended level and conditions
     * @param {HTMLElement} contextEl - Context element containing enrollment buttons
     * @param {Object} recommendedLevel - Recommended level data
     * @param {HTMLElement} tabPane - Tab pane element
     * @param {Object} studentData - Complete student data
     */
    updateEnrollNowLinks(contextEl, recommendedLevel, tabPane, studentData) {
        if (!contextEl || !recommendedLevel) return;

        const options = this.recommendedLevelOptions(recommendedLevel);
        const level = (options[0] && options[0].name) || recommendedLevel.level || recommendedLevel.grade || '';
        if (!level) return;

        // Check if recommended condition matches (hasBundle or hasReturnerConversion)
        const hasReturnerConversion = this.checkReturnerConversion(recommendedLevel);
        const timeBasedVisibility = this.getTimeBasedVisibility(recommendedLevel, studentData);
        const hasRecommendedCondition = hasReturnerConversion && timeBasedVisibility.showRegistration;

        // One recommendation keeps the existing single link; several become a menu.
        const fallbackUrl = hasRecommendedCondition
            ? ((options[0] && options[0].url) || this.programPageUrl('', level, ''))
            : 'https://www.bergendebate.com/classes-overview';

        const enrollButtons = document.getElementById('enroll-now-btn');
        this.applyRecommendedEnrollControl(enrollButtons, hasRecommendedCondition ? options : [], fallbackUrl);
        const enrollButtons2 = tabPane && tabPane.querySelector ? tabPane.querySelector('#enroll-now-btn-2') : null;
        this.applyRecommendedEnrollControl(enrollButtons2, hasRecommendedCondition ? options : [], fallbackUrl);
    }
    /**
     * Styles for the Register Now level menu. Injected once so hover can live in CSS.
     */
    ensureRecommendedLevelMenuStyles() {
        if (document.getElementById('recomm-level-menu-styles')) return;
        const style = document.createElement('style');
        style.id = 'recomm-level-menu-styles';
        style.textContent = `
.recomm-level-menu-wrap {
    position: relative;
}
.recomm-level-menu {
    position: absolute;
    z-index: 20;
    min-width: 168px;
    margin-top: 130px;
    padding: 6px;
    overflow: auto;
    background: #fff;
    border: 1px solid #e4d4d7;
    border-radius: 12px;
    box-shadow: 0 8px 20px rgba(80, 20, 30, 0.12);
}
.recomm-level-menu-item {
    display: block;
    padding: 8px 14px;
    border-radius: 8px;
    color: #6b2430;
    text-decoration: none;
    font-weight: 600;
}
.recomm-level-menu-item:hover {
    background: #D5C3C5;
}
/* Covers the offset under Register Now so the pointer can reach a level. */
.recomm-level-menu::before {
    content: "";
    position: absolute;
    left: 0;
    width: 100%;
    bottom: 100%;
    height: 130px;
}
`;
        document.head.appendChild(style);
    }
    /**
     * Point Register Now / Enroll Now at one program, or a dropdown when several remain.
     */
    applyRecommendedEnrollControl(button, options, fallbackUrl) {
        if (!button) return;
        const wrap = button.parentElement;
        if (button._recommHover) {
            button.removeEventListener('mouseenter', button._recommHover.open);
            button.removeEventListener('mouseleave', button._recommHover.leave);
            if (button._recommHover.timer) clearTimeout(button._recommHover.timer);
            button._recommHover = null;
        }
        if (wrap) {
            wrap.querySelectorAll('[data-recomm-level-menu]').forEach((el) => el.remove());
            if (wrap._recommMenuCloser) {
                document.removeEventListener('click', wrap._recommMenuCloser);
                wrap._recommMenuCloser = null;
            }
        }
        button.onclick = null;
        if (!options || options.length <= 1) {
            button.href = (options && options[0] && options[0].url) || fallbackUrl;
            button.target = '_blank';
            return;
        }
        button.href = '#';
        button.removeAttribute('target');

        const hover = { timer: null, open: null, leave: null };
        const cancelClose = () => {
            if (hover.timer) {
                clearTimeout(hover.timer);
                hover.timer = null;
            }
        };
        const closeMenu = () => {
            cancelClose();
            if (!wrap) return;
            wrap.querySelectorAll('[data-recomm-level-menu]').forEach((el) => el.remove());
            if (wrap._recommMenuCloser) {
                document.removeEventListener('click', wrap._recommMenuCloser);
                wrap._recommMenuCloser = null;
            }
        };
        const scheduleClose = () => {
            cancelClose();
            hover.timer = setTimeout(closeMenu, 400);
        };
        const openMenu = () => {
            if (!wrap || wrap.querySelector('[data-recomm-level-menu]')) return;
            this.ensureRecommendedLevelMenuStyles();
            const menu = document.createElement('div');
            menu.setAttribute('data-recomm-level-menu', '1');
            menu.className = 'recomm-level-menu';
            options.forEach((option) => {
                const link = document.createElement('a');
                link.href = option.url;
                link.target = '_blank';
                link.className = 'recomm-level-menu-item';
                link.textContent = option.name;
                menu.appendChild(link);
            });
            menu.addEventListener('mouseenter', cancelClose);
            menu.addEventListener('mouseleave', scheduleClose);
            wrap.classList.add('recomm-level-menu-wrap');
            wrap.appendChild(menu);
            wrap._recommMenuCloser = (closeEvent) => {
                if (!wrap.contains(closeEvent.target)) closeMenu();
            };
            setTimeout(() => document.addEventListener('click', wrap._recommMenuCloser), 0);
        };

        button.onclick = (event) => {
            event.preventDefault();
            event.stopPropagation();
            if (wrap && wrap.querySelector('[data-recomm-level-menu]')) {
                closeMenu();
                return;
            }
            openMenu();
        };
        // Hover opens the same list. A short delay lets the pointer cross onto an option.
        hover.open = () => {
            cancelClose();
            openMenu();
        };
        hover.leave = scheduleClose;
        button._recommHover = hover;
        button.addEventListener('mouseenter', hover.open);
        button.addEventListener('mouseleave', hover.leave);
    }

    /**
     * Adds click event listener to Learn More button
     * @param {HTMLElement} recommendedSection - The recommended section element
     * @param {Object} student - Current student data
     * @param {Object} recommendedLevel - Recommended level data
     * @param {Object} studentData - Complete student data
     */
    addLearnMoreClickEvent(recommendedSection, student, recommendedLevel, studentData) {
        var $this = this
        const learnMoreBtn = recommendedSection.querySelector('[data-portal="next-recomm-learn-more"]')
            || (this.recommendedButtonRow(recommendedSection) && this.recommendedButtonRow(recommendedSection).querySelector('[data-portal="next-recomm-learn-more"]'));
        if (!learnMoreBtn) return;

        // Replace the handler so a re-render does not stack Learn More clicks.
        learnMoreBtn.onclick = (e) => {
            e.preventDefault();
            this.handleLearnMoreClick();
            $this.updateModalContent(student, recommendedLevel, '', studentData);
        };
    }
    /**
     * Handles Learn More button click - shows modal and adds close events
     */
    handleLearnMoreClick() {
        const modal = document.getElementById('next-recomm-modal');
        if (modal) {
            this.showModal(modal);
            this.addModalCloseEvents(modal);
        }
    }
    /**
     * Starts countdown timer for offer deadline
     * @param {HTMLElement} contextEl - Context element containing timer elements
     * @param {string} deadlineString - Deadline date string
     */
    startOfferCountdown(contextEl, deadlineString) {
        if (!contextEl || !deadlineString) return;

        // Locate timer elements within the provided context element
        const daysEl = contextEl.querySelector('[data-timer="day"]');
        const hoursEl = contextEl.querySelector('[data-timer="hour"]');
        const minutesEl = contextEl.querySelector('[data-timer="minutes"]');
        const secondsEl = contextEl.querySelector('[data-timer="seconds"]');
        if (!daysEl || !hoursEl || !minutesEl) return;

        // Clear any previous interval attached to this context
        if (contextEl._countdownInterval) {
            clearInterval(contextEl._countdownInterval);
            contextEl._countdownInterval = null;
        }

        // Parse deadline (treat provided string as local time)
        const parsed = new Date(deadlineString.replace(' ', 'T'));
        if (isNaN(parsed.getTime())) return;

        const update = () => {
            const now = new Date();
            let totalSeconds = Math.floor((parsed.getTime() - now.getTime()) / 1000);
            if (totalSeconds <= 0) {
                daysEl.textContent = '0';
                hoursEl.textContent = '00';
                minutesEl.textContent = '00';
                if (secondsEl) secondsEl.textContent = '00';
                clearInterval(contextEl._countdownInterval);
                contextEl._countdownInterval = null;
                // Offer ended, so rewrite the enroll sentence instead of leaving a zero timer.
                this.setEarlyBirdOfferVisible(contextEl, false);
                return;
            }

            const days = Math.floor(totalSeconds / 86400);
            totalSeconds -= days * 86400;
            const hours = Math.floor(totalSeconds / 3600);
            totalSeconds -= hours * 3600;
            const minutes = Math.floor(totalSeconds / 60);
            const seconds = totalSeconds % 60;
            daysEl.textContent = String(days);
            hoursEl.textContent = String(hours).padStart(2, '0');
            minutesEl.textContent = String(minutes).padStart(2, '0');
            secondsEl.textContent = String(seconds).padStart(2, '0');
        };

        // Initial paint and start 1s updates
        update();
        contextEl._countdownInterval = setInterval(update, 1000);
    }
    /**
     * Starts countdown timer for pre-registration end date
     * @param {HTMLElement} contextEl - Context element containing timer elements
     * @param {Object} studentData - Student data with future sessions
     */
    startRegistrationTimer(contextEl, studentData) {
        if (!contextEl || !studentData) return;

        // Find the pre-registration end date from future session
        let preRegEndDate = null;
        if (studentData.futureSession && Array.isArray(studentData.futureSession)) {
            const futureSession = studentData.futureSession.find(session =>
                session['pre-registrationDates'] && session['pre-registrationDates'].preRegEndDate
            );
            if (futureSession) {
                preRegEndDate = futureSession['pre-registrationDates'].preRegEndDate;
            }
        }

        if (!preRegEndDate) {
            return;
        }


        // Locate timer elements within the provided context element
        const daysEl = contextEl.querySelector('[data-registration-timer="day"]');
        const hoursEl = contextEl.querySelector('[data-registration-timer="hour"]');
        const minutesEl = contextEl.querySelector('[data-registration-timer="minutes"]');
        const secondsEl = contextEl.querySelector('[data-registration-timer="seconds"]');

        if (!daysEl || !hoursEl || !minutesEl || !secondsEl) {
            return;
        }

        // Clear any previous interval attached to this context
        if (contextEl._registrationTimerInterval) {
            clearInterval(contextEl._registrationTimerInterval);
            contextEl._registrationTimerInterval = null;
        }

        // Parse deadline (treat provided string as local time)
        const parsed = new Date(preRegEndDate.replace(' ', 'T'));
        if (isNaN(parsed.getTime())) {
            return;
        }

        const update = () => {
            const now = new Date();
            let totalSeconds = Math.floor((parsed.getTime() - now.getTime()) / 1000);

            if (totalSeconds <= 0) {
                daysEl.textContent = '0';
                hoursEl.textContent = '00';
                minutesEl.textContent = '00';
                secondsEl.textContent = '00';
                clearInterval(contextEl._registrationTimerInterval);
                contextEl._registrationTimerInterval = null;
                return;
            }

            const days = Math.floor(totalSeconds / 86400);
            totalSeconds -= days * 86400;
            const hours = Math.floor(totalSeconds / 3600);
            totalSeconds -= hours * 3600;
            const minutes = Math.floor(totalSeconds / 60);
            const seconds = totalSeconds % 60;

            daysEl.textContent = String(days);
            hoursEl.textContent = String(hours).padStart(2, '0');
            minutesEl.textContent = String(minutes).padStart(2, '0');
            secondsEl.textContent = String(seconds).padStart(2, '0');
        };

        // Initial paint and start 1s updates
        update();
        contextEl._registrationTimerInterval = setInterval(update, 1000);
    }
    /**
     * Adds event listeners for modal close functionality
     * @param {HTMLElement} modal - The modal element
     */
    addModalCloseEvents(modal) {
        // Close on background click
        const modalBg = modal.querySelector('#next-recomm-modal-bg');
        if (modalBg) {
            modalBg.addEventListener('click', () => this.hideModal(modal));
        }

        // Close on close button click
        const closeBtn = modal.querySelector('#close-modal');
        if (closeBtn) {
            closeBtn.addEventListener('click', (e) => {
                e.preventDefault();
                this.hideModal(modal);
            });
        }

        // Close on Escape key
        const handleEscape = (e) => {
            if (e.key === 'Escape') {
                this.hideModal(modal);
                document.removeEventListener('keydown', handleEscape);
            }
        };
        document.addEventListener('keydown', handleEscape);
    }
    /**
     * Renders recent announcements in the tab pane
     * @param {HTMLElement} tabPane - The tab pane element
     * @param {Object} announcements - Announcements data
     */
    renderRecentAnnouncements(tabPane, announcements) {

        // update sidebar d)ata count data-announcements of is_read is false 
        const announcementList = (announcements && Array.isArray(announcements.announcement))
            ? announcements.announcement
            : [];
        const sidebarAnnouncementsCount = document.querySelectorAll('[data-announcements="counts"]');
        sidebarAnnouncementsCount.forEach(el => {
            el.textContent = announcementList.filter(ann => !ann.is_read && ann.emailId === this.data.accountEmail).length;
            el.parentElement.style.display = 'block';
        });

        const announcementDiv = tabPane.querySelector('.recent-announcement-info-div');
        const countDiv = tabPane.querySelector('.recent-announcement-number');
        const unreadAnnouncements = announcementList.filter(ann => !ann.is_read && ann.emailId === this.data.accountEmail);
        if (countDiv) countDiv.textContent = unreadAnnouncements.length;
        const familyAnnouncements = announcementList.filter(a => a.emailId === this.data.accountEmail);
        const recent = familyAnnouncements.slice(0, 2);
        if (!announcementDiv) return;
        announcementDiv.querySelectorAll('.recent-announcement-info-inner-div, .recent-announcement-info-flex, .dm-sans.recent-announcement-info').forEach(el => el.remove());

        recent.forEach(ann => {
            const container = document.createElement('div');
            container.className = 'recent-announcement-info-inner-div';

            const flex = document.createElement('div');
            flex.className = 'recent-announcement-info-flex';

            const title = document.createElement('p');
            title.className = 'dm-sans recent-announcement-sub-title';
            const titleText = ann.title || ann.subject || 'Announcement';
            const type = ann.type || '';
            title.textContent = type ? `${titleText}: ${type}` : titleText;

            const date = document.createElement('p');
            date.className = 'dm-sans medium';
            const dates = new Date(ann.created_on);

            // Format to "July 10"
            const options = { month: "long", day: "numeric" };
            const formattedDate = dates.toLocaleDateString("en-US", options);

            date.textContent = formattedDate || '';

            flex.appendChild(title);
            flex.appendChild(date);

            const message = document.createElement('p');
            message.className = 'dm-sans recent-announcement-info';
            var plainText = ann.message ? ann.message.replace(/<[^>]*>/g, '') : '';
            plainText = plainText.replace(/&nbsp;/g, " ");
            message.textContent = plainText;
            message.style.display = '-webkit-box';
            message.style.webkitBoxOrient = 'vertical';
            message.style.webkitLineClamp = '2';
            message.style.overflow = 'hidden';
            message.style.textOverflow = 'ellipsis';

            container.appendChild(flex);
            container.appendChild(message);
            announcementDiv.appendChild(container);
        });
    }
    /**
     * Renders future classes section in the tab pane
     * @param {HTMLElement} tabPane - The tab pane element
     * @param {Object} studentData - Student data with future sessions
     */
    renderFutureClasses(tabPane, studentData) {
        const futureClassesDiv = tabPane.querySelector('.sem-classes-info-div.future-classes');
        if (!futureClassesDiv) return;

        var futureList = Array.isArray(studentData.futureSession) ? studentData.futureSession : [];
        const container = futureClassesDiv.querySelector('[data-portal="future-classe-list"]');
        if (container) container.innerHTML = '';

        if (futureList.length > 0) {
            futureClassesDiv.style.display = '';
            // removed refunded future sessions
            //futureList = futureList.filter(session => !session.isRefunded);
            futureList.forEach(session => {
                let text = 'No details available';
                if (session.classId) {
                    const hasClassDetail = session.classDetail && Object.keys(session.classDetail).length > 0;
                    if (hasClassDetail) {
                        const { classLevel = '', day = '', startTime = '', location = '', sessionName = '', currentYear = '' } = session.classDetail;
                        if (classLevel == 'Level customizedtrack') {
                            text = `Customized Track | ${sessionName} ${currentYear}`;
                        } else {
                            text = `${classLevel} | ${day} ${startTime} | ${location} | ${sessionName} ${currentYear}`;
                        }
                    } else {
                        text = 'No details available';
                    }
                } else {
                    text = session.sessionName || session.classDetail?.sessionName || session.summerProgramDetail?.programName || 'No details available';
                }
                const div = document.createElement('div');
                div.className = 'announcement-flex-wrapper';
                div.innerHTML = `<img loading="lazy" src="https://cdn.prod.website-files.com/64091ce7166e6d5fb836545e/68752684beabb8d0a43428b5_calendar_today.svg" alt="" />\n<p class="poppins-para no-margin-bottom">${text}</p>`;
                container?.appendChild(div);
                if (session.isRefunded) {
                    div.innerHTML += '<div class="refunded-rounded-div"><p class="poppins-para refunded-dark-gray-text">WITHDRAWN</p></div>';
                }
            });
        } else {
            futureClassesDiv.style.display = 'none';
            container.innerHTML = '<div>No future classes available</div>';
        }
    }

    /**
     * Renders past classes section in the tab pane
     * @param {HTMLElement} tabPane - The tab pane element
     * @param {Object} studentData - Student data with past sessions
     */
    renderPastClasses(tabPane, studentData) {
        const pastClassesDiv = tabPane.querySelectorAll('.sem-classes-info-div')[1];
        if (!pastClassesDiv) return;

        const pastList = Array.isArray(studentData.pastSession) ? studentData.pastSession : [];
        const container = pastClassesDiv.querySelector('[data-portal="past-classe-list"]');
        if (container) container.innerHTML = '';

        if (pastList.length > 0) {
            pastClassesDiv.style.display = '';
            // sort desc by createdOn
            pastList.sort((a, b) => new Date(b.createdOn) - new Date(a.createdOn));
            pastList.forEach(session => {
                let text = 'No details available';
                if (session.classDetail && Object.keys(session.classDetail).length > 0) {
                    const { sessionName = '', currentYear = '', classLevel = '', location = '' } = session.classDetail;
                    text = `${sessionName} ${currentYear} | ${classLevel} | ${location}`.replace(/\s+\|/g, '').trim();
                } else if (session.summerProgramDetail && Object.keys(session.summerProgramDetail).length > 0) {
                    const { programName = 'Summer Program', currentYear = '', location = '' } = session.summerProgramDetail;
                    text = `Summer ${currentYear ? ' | ' + currentYear : ''} ${programName} ${location ? ' | ' + location : ''}`;
                }
                const div = document.createElement('div');
                div.className = 'announcement-flex-wrapper';
                div.innerHTML = `<img loading="lazy" src="https://cdn.prod.website-files.com/64091ce7166e6d5fb836545e/6875275c255155b046e482da_history.svg" alt="" />\n<p class="poppins-para no-margin-bottom">${text}</p>`;
                container?.appendChild(div);
                if (session.isRefunded) {
                    div.innerHTML += '<div class="refunded-rounded-div"><p class="poppins-para refunded-dark-gray-text">WITHDRAWN</p></div>';
                }
            });
        } else {
            pastClassesDiv.style.display = 'none';
            container.innerHTML = '<div>No past classes available</div>';
        }
    }

    /**
     * Renders current class section in the tab pane
     * @param {HTMLElement} tabPane - The tab pane element
     * @param {Object} student - Current student data
     */
    renderCurrentClassSection(tabPane, student) {
        const currentClassDiv = tabPane.querySelector('.recent-announcement-div.current-class');
        if (!currentClassDiv) return;

        const hasClassDetail = student.classDetail && Object.keys(student.classDetail).length > 0;
        const hasSummerProgram = student.summerProgramDetail && Object.keys(student.summerProgramDetail).length > 0;

        const titleEl = currentClassDiv.querySelector('.recent-announcement-title');
        const classInfoEl = currentClassDiv.querySelector('.poppins-para.current-class');

        if (hasClassDetail) {
            const { classLevel = '', day = '', startTime = '', location = '', sessionName = '', currentYear = '' } = student.classDetail;
            if (titleEl) titleEl.innerHTML = `Current Program <span class="dm-sans regular">(${sessionName} ${currentYear})</span>`;
            if (classInfoEl) classInfoEl.textContent = (classLevel == 'Level customizedtrack') ? "Customized Track" : `${classLevel} | ${day} ${startTime} | ${location}`;
        } else if (hasSummerProgram) {
            const { programName = 'Summer Program', location = '', year, summerSessionId, startDate, endDate } = student.summerProgramDetail;
            let inferredYear = year || 'Summer ' + (student.summerProgramDetail?.currentYear) || (new Date().getFullYear() + ' Summer');
            const dateRange = this.formatSummerDateRange(startDate, endDate);
            const titleSuffix = dateRange ? `(${inferredYear}) | ${dateRange}` : `(${inferredYear})`;
            if (titleEl) titleEl.innerHTML = `Current Program <span class="dm-sans regular">${titleSuffix}</span>`;
            if (classInfoEl) classInfoEl.textContent = [programName, summerSessionId, location].filter(Boolean).join(' | ');
        } else {
            if (titleEl) titleEl.innerHTML = `Current Program <span class="dm-sans regular">(No class or summer program data available)</span>`;
            if (classInfoEl) classInfoEl.textContent = '';
        }
    }

    /**
     * Renders pending items section (forms and invoices)
     * @param {HTMLElement} tabPane - The tab pane element
     * @param {Object} student - Current student data
     */
    renderPendingItems(tabPane, student, studentData) {
        const wrapper = tabPane.querySelector('.items-pending-flex-wrapper');
        if (!wrapper) return;

        let hasPendingForm = false;
        let hasPendingInvoice = false;

        if (Array.isArray(student.formList)) {
            let allForms = student.formList.flatMap(group => group.forms || []);
            hasPendingForm = allForms.some(form => !student.formCompletedList?.some(c => c.formId === form.formId));
        }
        var invoices = student.invoiceList || [];
        if (studentData.futureSession.length > 0) {
            // include future session invoices
            const futureInvoices = studentData.futureSession.flatMap(session => session.invoiceList || []);
            invoices = invoices.concat(futureInvoices);
        }

        if (Array.isArray(invoices)) {
            hasPendingInvoice = invoices.some(inv => !inv.is_completed);
        }

        wrapper.style.display = (hasPendingForm || hasPendingInvoice) ? 'flex' : 'none';
        if (!hasPendingForm) {
            // hide registartion form
            const registrationFormDiv = tabPane.querySelector('.registration-form-accordian');
            if (registrationFormDiv) {
                registrationFormDiv.style.display = 'none';
            }
        }
        if (!hasPendingInvoice) {
            // hide invoice accordion
            const invoiceAccordion = tabPane.querySelector('.invoice-form-accordian');
            if (invoiceAccordion) {
                invoiceAccordion.style.display = 'none';
            }
        }
    }

    /**
     * Renders millions balance for the student
     * @param {HTMLElement} tabPane - The tab pane element
     * @param {Object} student - Current student data
     * @param {Array} millionsData - Millions transaction data
     */
    renderMillions(tabPane, student, millionsData) {
        const millionsText = tabPane.querySelector('.million-price-text');
        if (!millionsText) return;
        if (!millionsData) {
            millionsData = [];
        }
        const entry = millionsData.find(e => e.studentName === student.studentDetail.studentName);
        const millionsCount = entry?.earnAmount || 0;
        millionsText.innerHTML = `${millionsCount} <span class="million-text-gray">millions</span>`;
    }

    /**
     * Renders all uploaded content sections for the student
     * @param {HTMLElement} tabPane - The tab pane element
     * @param {Object} student - Current student data
     */
    renderUploadedContent(tabPane, student, studentData) {
        this.renderHomeworkLink(tabPane, student);
        this.renderInvoiceAccordionStyled(tabPane, student, studentData);
        this.renderFailedInvoiceNotification(tabPane, student);
        this.renderRegistrationForms(tabPane, student);
        Webflow.require('tabs').redraw();
        this.renderGoogleCalendar(tabPane, student);
        this.renderCalendarIframe(tabPane, student);
        this.renderZoomLinks(tabPane, student);
        this.renderGeneralResources(tabPane, student);
    }

    /**
     * Renders calendar iframe from uploaded content
     * @param {HTMLElement} tabPane - The tab pane element
     * @param {Object} student - Current student data
     */
    renderCalendarIframe(tabPane, student) {
        const calendarDiv = tabPane.querySelector('.calendar-white-rounded-div');
        if (!calendarDiv) return;

        const googleCalendar = student.uploadedContent?.find(u => u.label === 'Google Calendar');
        const calendarLink = googleCalendar?.upload_content?.[0]?.link;

        const calendarWrapper = tabPane.querySelector('.calendar-info-grid-wrapper');

        if (calendarLink) {
            calendarDiv.style.display = '';
            if (calendarWrapper) calendarWrapper.style.display = '';
            calendarDiv.innerHTML = '';
            const iframe = document.createElement('iframe');
            iframe.src = calendarLink;
            iframe.width = '100%';
            iframe.height = '600';
            iframe.style.border = '0';
            iframe.setAttribute('frameborder', '0');
            iframe.setAttribute('scrolling', 'no');
            calendarDiv.appendChild(iframe);
        } else {
            calendarDiv.innerHTML = '';
            calendarDiv.style.display = 'none';
            // Wrapper also holds class tools (homework, zoom, resources)
            if (calendarWrapper) calendarWrapper.style.display = 'block';
        }
    }

    /**
     * Renders Zoom meeting links
     * @param {HTMLElement} tabPane - The tab pane element
     * @param {Object} student - Current student data
     */
    renderZoomLinks(tabPane, student) {
        const zoomDiv = tabPane.querySelector('.zoom-links-info-wrapper');
        if (!zoomDiv) return;
        zoomDiv.querySelectorAll('.zoom-links-info-div').forEach(el => el.remove());

        const zoomLinks = student.uploadedContent?.find(u => u.label === 'Zoom links');
        if (zoomLinks?.upload_content?.length > 0) {
            zoomLinks.upload_content.forEach(item => {
                const wrapper = document.createElement('div');
                wrapper.className = 'zoom-links-info-div';

                const titleDiv = document.createElement('div');
                titleDiv.className = 'dm-sans title';
                const titleSpan = document.createElement('span');
                titleSpan.textContent = item.name || 'Zoom Link';
                titleDiv.appendChild(titleSpan);

                const img = document.createElement('img');
                img.src = 'https://cdn.prod.website-files.com/64091ce7166e6d5fb836545e/68835aaecba0da532a6b3d19_Group%20(2).svg';
                img.alt = 'Copy link';
                img.style.cursor = 'pointer';
                img.style.width = '18px';
                img.style.height = '18px';
                img.style.marginLeft = '8px';

                const subtitleDiv = document.createElement('div');
                subtitleDiv.className = 'poppins-para class-tools-quick-links';
                const subtitleSpan = document.createElement('span');
                subtitleSpan.textContent = item.resourceDesc || '';
                subtitleDiv.appendChild(subtitleSpan);

                this.addTooltipCopyBehavior(img, item.link);

                const titleDescWrapper = document.createElement('div');
                titleDescWrapper.appendChild(titleDiv);
                titleDescWrapper.appendChild(subtitleDiv);

                wrapper.appendChild(titleDescWrapper);
                var imgContainer = document.createElement('div');
                imgContainer.classList.add("new-tab-icon-wrapper")
                imgContainer.appendChild(img);
                wrapper.appendChild(imgContainer);
                zoomDiv.appendChild(wrapper);
            });
        } else {
            const zoomSection = zoomDiv.querySelector('.zoom-links-info-div');
            if (zoomSection) zoomSection.innerHTML = '<div>Coming Soon...</div>';
        }
    }

    /**
     * Renders general resources links
     * @param {HTMLElement} tabPane - The tab pane element
     * @param {Object} student - Current student data
     */
    renderGeneralResources(tabPane, student) {
        const generalDiv = tabPane.querySelector('.general-resources-info-wrapper');
        if (!generalDiv) return;
        generalDiv.querySelectorAll('.general-resources-flex-wrapper').forEach(el => el.remove());

        const generalResources = student.uploadedContent?.find(u => u.label === 'General resources');
        if (generalResources?.upload_content?.length > 0) {
            generalResources.upload_content.forEach(item => {
                const wrapper = document.createElement('div');
                wrapper.className = 'general-resources-flex-wrapper';

                const leftDiv = document.createElement('div');
                const titleDiv = document.createElement('div');
                titleDiv.className = 'dm-sans title';
                const titleSpan = document.createElement('span');
                titleSpan.textContent = item.name || 'Resource';
                titleDiv.appendChild(titleSpan);

                const subtitleDiv = document.createElement('div');
                subtitleDiv.className = 'poppins-para class-tools-quick-links';
                const subtitleSpan = document.createElement('span');
                subtitleSpan.textContent = item.resourceDesc || '';
                subtitleDiv.appendChild(subtitleSpan);

                leftDiv.appendChild(titleDiv);
                leftDiv.appendChild(subtitleDiv);

                const img = document.createElement('img');
                img.loading = 'lazy';
                img.src = 'https://cdn.prod.website-files.com/64091ce7166e6d5fb836545e/68835aaecba0da532a6b3d19_Group%20(2).svg';
                img.alt = 'Copy link';
                img.className = 'inline-block-icon';
                img.style.cursor = 'pointer';
                img.style.width = '18px';
                img.style.height = '18px';

                this.addTooltipCopyBehavior(img, item.link);

                wrapper.appendChild(leftDiv);
                var imgContainer = document.createElement('div');
                imgContainer.classList.add("new-tab-icon-wrapper")
                imgContainer.appendChild(img);
                wrapper.appendChild(imgContainer);
                wrapper.appendChild(imgContainer);
                generalDiv.appendChild(wrapper);
            });
        } else {
            const noDiv = document.createElement('div');
            noDiv.className = 'general-resources-flex-wrapper';
            noDiv.innerHTML = '<div><div class="dm-sans title"><span>Coming Soon...</span></div></div>';
            generalDiv.appendChild(noDiv);
        }
    }

    /**
     * Adds tooltip and copy behavior to image elements
     * @param {HTMLElement} img - Image element to add behavior to
     * @param {string} link - Link to open when clicked
     */
    addTooltipCopyBehavior(img, link) {
        // open a new tab with the link
        img.addEventListener('click', () => {
            window.open(link, '_blank');
        });

    }

    /**
     * Renders Google Calendar iframe using parent email
     * @param {HTMLElement} tabPane - The tab pane element
     * @param {Object} student - Current student data
     */
    renderGoogleCalendar(tabPane, student) {
        const calendarDiv = tabPane.querySelector('.calendar-white-rounded-div');
        if (calendarDiv && student.studentDetail && student.studentDetail.parentEmail) {
            // Remove any previous iframe
            let oldIframe = calendarDiv.querySelector('iframe[data-google-calendar]');
            if (oldIframe) oldIframe.remove();
            // Create new iframe
            const iframe = document.createElement('iframe');
            iframe.setAttribute('data-google-calendar', '1');
            iframe.style.border = '0';
            iframe.width = '800';
            iframe.height = '600';
            iframe.frameBorder = '0';
            iframe.scrolling = 'no';
            // Use the student's email as the calendar src (must be public!)
            const calendarEmail = encodeURIComponent(student.studentDetail.parentEmail);
            iframe.src = `https://calendar.google.com/calendar/embed?src=${calendarEmail}&ctz=America%2FChicago`;
            calendarDiv.appendChild(iframe);
        }
    }

    /**
     * Renders homework link with lightbox functionality
     * @param {HTMLElement} tabPane - The tab pane element
     * @param {Object} student - Current student data
     */
    renderHomeworkLink(tabPane, student) {
        const homeworkDiv = tabPane.querySelector('[data-portal="homework-link"]');
        const homeworkImg = homeworkDiv ? homeworkDiv.querySelector('[data-portal="homework-link-image"]') : null;
        const homeworkNewTabIcon = homeworkDiv ? homeworkDiv.querySelector('[data-portal="homework-new-tab-icon"]') : null;
        if (homeworkDiv) {
            if (student.studentDetail.home_work_link) {
                homeworkDiv.style.display = 'flex';
                if (homeworkImg && !homeworkImg._copyHandlerAttached) {
                    homeworkImg.style.cursor = 'pointer';
                    homeworkImg.setAttribute('tabindex', '0');
                    homeworkImg.setAttribute('aria-label', 'Copy homework link');
                    homeworkImg.addEventListener('click', () => {
                        var lightbox = document.getElementById('lightbox');
                        var iframe = lightbox.querySelector('iframe');
                        iframe.src = student.studentDetail.home_work_link;
                        lightbox.style.display = 'block';
                    });
                    homeworkImg._copyHandlerAttached = true;
                    homeworkNewTabIcon.addEventListener('click', () => {
                        window.open(student.studentDetail.home_work_link, '_blank');
                    });
                }
            } else {
                homeworkDiv.style.display = 'none';
            }
        }
    }

    /**
     * Renders styled invoice accordion with payment links
     * @param {HTMLElement} tabPane - The tab pane element
     * @param {Object} student - Current student data
     */
    renderInvoiceAccordionStyled(tabPane, student, studentData) {
        var $this = this;
        // Find the placeholder for the invoice accordion
        const invoiceAccordion = tabPane.querySelector('[data-portal="invoice-form-accordian"]');
        if (!invoiceAccordion) return;

        var invoices = student.invoiceList || [];
        if (studentData.futureSession.length > 0) {
            // include future session invoices
            const futureInvoices = studentData.futureSession.flatMap(session => session.invoiceList || []);
            invoices = invoices.concat(futureInvoices);
        }
        if (!Array.isArray(invoices) || invoices.length === 0) {
            // If no invoices, hide the accordion
            invoiceAccordion.style.display = 'none';
            return;
        } else {
            invoiceAccordion.style.display = '';
        }

        // Check if the new HTML structure already exists
        const existingBody = invoiceAccordion.querySelector('.registration-form-accordion-body');
        const existingRequiredDiv = existingBody ? existingBody.querySelector('.required-forms-div') : null;
        const hasNewStructure = existingRequiredDiv && existingRequiredDiv.querySelector('.invoice-info-flex-container');

        if (hasNewStructure) {
            // Update existing structure - preserve header and body, only update content
            const body = existingBody;
            const requiredDiv = existingRequiredDiv;

            // Update header tag text
            const headerTag = invoiceAccordion.querySelector('.dashboard-tag-text');
            if (headerTag) {
                headerTag.textContent = invoices.some(inv => !inv.is_completed) ? 'Needs to be completed' : 'All Paid';
            }

            // Update progress information
            const completed = invoices.filter(inv => inv.is_completed).length;
            const total = invoices.length;
            const percent = total === 0 ? 0 : Math.round((completed / total) * 100);

            const progressDiv = body.querySelector('.completion-progress-div');
            if (progressDiv) {
                const progressText = progressDiv.querySelector('.medium-text-with-margin-auto span');
                if (progressText) progressText.textContent = `${completed} of ${total} invoices complete`;
                const percentText = progressDiv.querySelector('.bold-text-with-margin-auto span');
                if (percentText) percentText.textContent = `${percent}%`;
                const progressBar = progressDiv.querySelector('.progress-bar-red-fill');
                if (progressBar) progressBar.style.width = `${percent}%`;
                // Show progress div if it was hidden
                progressDiv.classList.remove('hide');
            }

            // Remove existing invoice-info-flex-container elements but keep the required-forms-flex-wrapper header
            const existingInvoiceContainers = requiredDiv.querySelectorAll('.invoice-info-flex-container');
            existingInvoiceContainers.forEach(container => container.remove());

            // Show the required-forms-flex-wrapper header if it was hidden
            const requiredFormsHeader = requiredDiv.querySelector('.required-forms-flex-wrapper');
            if (requiredFormsHeader) {
                requiredFormsHeader.classList.remove('hide');
            }

            // Render each invoice using the new invoice-info-flex-container structure
            invoices.forEach(inv => {
                const isCompleted = inv.is_completed;
                const invoiceContainer = document.createElement('div');
                invoiceContainer.className = 'invoice-info-flex-container';

                // Left side: Invoice info
                const leftFlex = document.createElement('div');
                leftFlex.className = 'invoice-inner-flex';

                // Icon based on completion status
                const icon = document.createElement('img');
                icon.loading = 'lazy';
                if (isCompleted) {
                    icon.src = 'https://cdn.prod.website-files.com/64091ce7166e6d5fb836545e/6943e4bcc4af80937f99d7d3_radio_button_checked_16dp_3A974F_FILL0_wght400_GRAD0_opsz20.svg';
                    icon.className = 'paid-icon';
                } else {
                    icon.src = 'https://cdn.prod.website-files.com/64091ce7166e6d5fb836545e/69439d207730a2b708fee46f_check.svg';
                    icon.className = 'inline-block-icon';
                }
                leftFlex.appendChild(icon);

                const invoiceInfoDiv = document.createElement('div');
                const invoiceName = document.createElement('div');
                invoiceName.className = 'poppins-para medium';
                invoiceName.innerHTML = `<span>${inv.invoiceName || 'Invoice'}</span>`;
                invoiceInfoDiv.appendChild(invoiceName);

                // Invoice breakdown link (show only if not completed or if breakdown is available)
                // Only show if "Semester Tuition" exists in breakDownList
                const hasSemesterTuition = inv && inv.breakDownList && inv.breakDownList['Semester Tuition'] !== undefined;
                if ((!isCompleted || inv.showBreakdown) && hasSemesterTuition) {
                    const breakdownLink = document.createElement('a');
                    breakdownLink.href = '#';
                    breakdownLink.className = 'invoice-breakdown-link w-inline-block';
                    if (isCompleted) breakdownLink.classList.add('hide');
                    breakdownLink.innerHTML = '<div><span>Invoice Breakdown</span></div>';
                    // Store full invoice object and studentData as data attributes for use in modal
                    if (inv) {
                        breakdownLink.setAttribute('data-invoice', JSON.stringify(inv));
                        breakdownLink.setAttribute('data-student-data', JSON.stringify(studentData));
                    }
                    invoiceInfoDiv.appendChild(breakdownLink);
                }
                leftFlex.appendChild(invoiceInfoDiv);

                // Right side: Payment options or status
                const rightFlex = document.createElement('div');
                rightFlex.className = 'invoice-inner-flex top-align';

                if (isCompleted) {
                    // Completed state
                    const completedTag = document.createElement('div');
                    completedTag.className = 'invoice-completed-tag';
                    completedTag.innerHTML = '<p class="completed-tag-text">Completed</p>';
                    rightFlex.appendChild(completedTag);

                    const paidLink = document.createElement('a');
                    paidLink.href = '#';
                    paidLink.className = 'invoice-card-payment-link plaid-info-icon w-inline-block';
                    paidLink.innerHTML = '<div>Paid</div>';
                    rightFlex.appendChild(paidLink);
                } else {
                    // Incomplete state
                    const incompleteTag = document.createElement('div');
                    incompleteTag.className = 'invoice-in-completed-tag';
                    incompleteTag.innerHTML = '<p class="incompleted-tag-text">Incompleted</p>';
                    //rightFlex.appendChild(incompleteTag);

                    // Payment options
                    if (Array.isArray(inv.jotFormUrlLink) && inv.jotFormUrlLink.length > 0) {
                        const wrapBankTransferDiscount = (linkEl) => {
                            const bankTransferWrap = document.createElement('div');
                            const discountText = document.createElement('p');
                            discountText.className = 'bank-transfer-discount';
                            discountText.textContent = '(Includes 3% Discount)';
                            bankTransferWrap.appendChild(linkEl);
                            bankTransferWrap.appendChild(discountText);
                            return bankTransferWrap;
                        };

                        inv.jotFormUrlLink.forEach((link, idx) => {
                            if (idx > 0) {
                                const separator = document.createElement('img');
                                separator.src = 'https://cdn.prod.website-files.com/64091ce7166e6d5fb836545e/6943df8b65a1afe5f4e5ac11__.svg';
                                separator.loading = 'lazy';
                                separator.className = 'line-icon';
                                separator.alt = '';
                                rightFlex.appendChild(separator);
                            }

                            const paymentLink = document.createElement('a');
                            paymentLink.href = '#';
                            paymentLink.className = 'invoice-card-payment-link w-inline-block';

                            if (link.paymentType === 'card' || link.paymentType === 'us_bank_account') {
                                paymentLink.setAttribute('data-invoice-id', inv.invoice_id);
                                paymentLink.setAttribute('data-amount', link.amount);
                                paymentLink.setAttribute('data-payment-link-id', link.paymentLinkId);
                                paymentLink.setAttribute('data-title', link.title);
                                paymentLink.setAttribute('data-payment-type', link.paymentType);
                                paymentLink.innerHTML = '<div>'+link.title+'</div>';

                                // Add event listener for Stripe payment
                                paymentLink.addEventListener('click', (e) => {
                                    e.preventDefault();
                                    paymentLink.innerHTML = '<div>Processing...</div>';
                                    if (typeof $this.initializeStripePayment === 'function') {
                                        $this.initializeStripePayment(
                                            inv.invoice_id,
                                            inv.invoiceName,
                                            link.amount,
                                            link.paymentLinkId,
                                            paymentLink,
                                            link.title,
                                            link.paymentType,
                                            student,
                                            inv.paymentId
                                        );
                                    }
                                });
                                // Live Bank Transfer links use paymentType us_bank_account
                                if (link.paymentType === 'us_bank_account') {
                                    rightFlex.appendChild(wrapBankTransferDiscount(paymentLink));
                                } else {
                                    rightFlex.appendChild(paymentLink);
                                }
                            } else if (link.paymentType === 'bank_transfer') {
                                paymentLink.innerHTML = '<div><span>Bank Transfer</span></div>';
                                if (link.jotFormUrl) {
                                    paymentLink.href = link.jotFormUrl;
                                    paymentLink.target = '_blank';
                                }
                                rightFlex.appendChild(wrapBankTransferDiscount(paymentLink));
                            } else {
                                paymentLink.innerHTML = '<div>Credit Card</div>';
                                if (link.jotFormUrl) {
                                    paymentLink.href = link.jotFormUrl;
                                    paymentLink.target = '_blank';
                                }
                                rightFlex.appendChild(paymentLink);
                            }
                        });
                    }
                }

                invoiceContainer.appendChild(leftFlex);
                invoiceContainer.appendChild(rightFlex);
                requiredDiv.appendChild(invoiceContainer);
            });

            // Accordion open/close logic - check if already attached
            const header = invoiceAccordion.querySelector('.registration-form-accordion-header');
            if (header && !header.hasAttribute('data-listener-attached')) {
                header.setAttribute('data-listener-attached', 'true');
                header.addEventListener('click', function () {
                    if (invoiceAccordion.classList.contains('open')) {
                        invoiceAccordion.classList.remove('open');
                        body.style.maxHeight = '0';
                    } else {
                        // Close other open accordions in this tab
                        tabPane.querySelectorAll('.registration-form-accordian.open').forEach(faq => {
                            faq.classList.remove('open');
                            const b = faq.querySelector('.registration-form-accordion-body');
                            if (b) b.style.maxHeight = '0';
                        });
                        invoiceAccordion.classList.add('open');
                        body.style.maxHeight = body.scrollHeight + 'px';
                    }
                });
            }
        } else {
            // Fallback: Create structure from scratch (old behavior)
            // Remove any previous content
            invoiceAccordion.innerHTML = '';

            // Accordion header
            invoiceAccordion.className = 'invoice-form-accordian registration-form-accordian'; // reuse styles
            invoiceAccordion.innerHTML = `
        <div class="registration-form-accordion-header">
            <div class="registration-form-title"><span>Invoices</span></div>
            <div class="registration-form-flex-wrapper">
                <div class="registration-form-tag">
                    <p class="dashboard-tag-text">${invoices.some(inv => !inv.is_completed) ? 'Needs to be completed' : 'All Paid'}</p>
                </div>
                <img loading="eager" src="https://cdn.prod.website-files.com/64091ce7166e6d5fb836545e/66bc5bebffd8cf0e335b1d95_icon%20(2).svg" alt="" class="registration-form-toggle-icon-open" />
                <img loading="eager" src="https://cdn.prod.website-files.com/64091ce7166e6d5fb836545e/68778b4fa96c8f8c87733352_check_indeterminate_small.svg" alt="" class="registration-form-toggle-icon-close" />
            </div>
        </div>
        <div class="registration-form-accordion-body">
            <div class="completion-progress-div">
                <div class="completion-progress-flex-wrapper">
                    <img loading="lazy" src="https://cdn.prod.website-files.com/64091ce7166e6d5fb836545e/6877903fb840c5aea61921a4_clock_loader_40.svg" alt="" class="inline-block-icon" />
                    <div class="dm-sans completion-progress"><span>Completion Progress</span></div>
                    <div class="dm-sans medium-text-with-margin-auto"><span></span></div>
                </div>
                <div class="completion-progress-bar">
                    <div class="progress-bar-red-fill"></div>
                </div>
                <div class="completion-percent-flex-wrapper">
                    <div class="dm-sans bold-text-with-margin-auto"><span></span></div>
                </div>
            </div>
            <div class="required-forms-div"></div>
        </div>
    `;

            // Fill in invoice data
            const body = invoiceAccordion.querySelector('.registration-form-accordion-body');
            const requiredDiv = body.querySelector('.required-forms-div');
            requiredDiv.innerHTML = '';

            const completed = invoices.filter(inv => inv.is_completed).length;
            const total = invoices.length;
            const percent = total === 0 ? 0 : Math.round((completed / total) * 100);

            // Progress text
            const progressText = body.querySelector('.medium-text-with-margin-auto span');
            if (progressText) progressText.textContent = `${completed} of ${total} invoices complete`;
            const percentText = body.querySelector('.bold-text-with-margin-auto span');
            if (percentText) percentText.textContent = `${percent}%`;
            const progressBar = body.querySelector('.progress-bar-red-fill');
            if (progressBar) progressBar.style.width = `${percent}%`;

            // List each invoice
            invoices.forEach(inv => {
                const div = document.createElement('div');
                div.className = 'required-forms-flex-wrapper bluish-gray-rounded-with-mt-10';
                const isCompleted = inv.is_completed;
                // Action links container
                const actionLinksContainer = document.createElement('span');
                actionLinksContainer.style.textDecoration = 'underline';
                if (!isCompleted && Array.isArray(inv.jotFormUrlLink)) {
                    inv.jotFormUrlLink.forEach((link, idx) => {
                        let a;
                        if (link.paymentType === 'card' || link.paymentType === 'us_bank_account') {
                            a = document.createElement('a');
                            a.href = '#';
                            a.className = 'pay-link';
                            a.setAttribute('data-invoice-id', inv.invoice_id);
                            a.setAttribute('data-amount', link.amount);
                            a.setAttribute('data-payment-link-id', link.paymentLinkId);
                            a.setAttribute('data-title', link.title);
                            a.setAttribute('data-payment-type', link.paymentType);
                            a.textContent = link.title;
                            // Add event listener for Stripe payment
                            a.addEventListener('click', (e) => {
                                e.preventDefault();
                                a.textContent = 'Processing...';
                                if (typeof $this.initializeStripePayment === 'function') {
                                    $this.initializeStripePayment(
                                        inv.invoice_id,
                                        inv.invoiceName,
                                        link.amount,
                                        link.paymentLinkId,
                                        a, // pass the link element
                                        link.title,
                                        link.paymentType,
                                        student,
                                        inv.paymentId
                                    );
                                }
                            });
                        } else {
                            a = document.createElement('a');
                            a.href = link.jotFormUrl;
                            a.target = '_blank';
                            a.className = 'pay-link';
                            a.textContent = link.title;
                        }
                        actionLinksContainer.appendChild(a);
                        // Add separator if not last
                        if (idx < inv.jotFormUrlLink.length - 1) {
                            actionLinksContainer.appendChild(document.createTextNode(' | '));
                        }
                    });
                } else if (isCompleted) {
                    actionLinksContainer.innerHTML = '<span class="invoice-paid">Paid</span>';
                }
                div.innerHTML = `
            <div class="required-forms-inner-flex-wrapper">
                <img loading="lazy" src="https://cdn.prod.website-files.com/64091ce7166e6d5fb836545e/68777aa573ccf80dbcfca9a0_svg1053.svg" alt="" class="inline-block-icon">
                <div>
                    <div class="poppins-para medium"><span>${inv.invoiceName}</span></div>
                    <div class="poppins-para dark-gray"><span>${inv.status === 'Complete' || isCompleted ? 'Paid' : 'Pending'}</span></div>
                </div>
            </div>
            <div class="required-forms-tags-wrapper">
                <div class="${isCompleted ? 'required-form-completed-tag' : 'required-form-in-completed-tag'}">
                    <p class="${isCompleted ? 'completed-tag-text' : 'incompleted-tag-text'}">${isCompleted ? 'Completed' : 'Incompleted'}</p>
                </div>
                <div class="edit-form-flex-wrapper">
                    <img loading="lazy" src="https://cdn.prod.website-files.com/64091ce7166e6d5fb836545e/68777c5d76467e79b4430b3c_border_color.svg" alt="" class="inline-block-icon">
                    <span class="action-links-placeholder"></span>
                </div>
            </div>
        `;
                // Replace placeholder with actionLinksContainer
                const placeholder = div.querySelector('.action-links-placeholder');
                if (placeholder) {
                    placeholder.replaceWith(actionLinksContainer);
                }
                requiredDiv.appendChild(div);
            });

            // Accordion open/close logic (reuse your FAQ/registration form logic)
            const header = invoiceAccordion.querySelector('.registration-form-accordion-header');
            header.addEventListener('click', function () {
                if (invoiceAccordion.classList.contains('open')) {
                    invoiceAccordion.classList.remove('open');
                    body.style.maxHeight = '0';
                } else {
                    // Close other open accordions in this tab
                    tabPane.querySelectorAll('.registration-form-accordian.open').forEach(faq => {
                        faq.classList.remove('open');
                        const b = faq.querySelector('.registration-form-accordion-body');
                        if (b) b.style.maxHeight = '0';
                    });
                    invoiceAccordion.classList.add('open');
                    body.style.maxHeight = body.scrollHeight + 'px';
                }
            });
        }
    }

    /**
     * Renders notification for failed invoice payments
     * @param {HTMLElement} tabPane - The tab pane element
     * @param {Object} student - Current student data
     */
    renderFailedInvoiceNotification(tabPane, student) {
        if (student.invoiceList && student.invoiceList.some(inv => inv.status === 'Failed')) {
            const failedDiv = document.createElement('div');
            failedDiv.className = 'notification-failed-invoice';
            failedDiv.innerHTML = '<span>Some invoices have failed payments. Please pay again.</span>';
            tabPane.prepend(failedDiv);
        }
    }

    // Pulls date-related fields from API invoice for console review
    getInvoiceDateFields(inv) {
        if (!inv || typeof inv !== 'object') return {};
        const fields = {};
        Object.keys(inv).forEach((key) => {
            if (/date|on|paid|time/i.test(key)) fields[key] = inv[key];
        });
        return fields;
    }

    // Walks object tree and lists every date-like string (find Feb 23, etc.)
    findAllDateLikeValues(obj, path, results, depth) {
        if (!obj || depth > 6) return results;
        if (Array.isArray(obj)) {
            obj.forEach((item, i) =>
                this.findAllDateLikeValues(item, `${path}[${i}]`, results, depth + 1)
            );
            return results;
        }
        if (typeof obj !== 'object') return results;

        Object.keys(obj).forEach((key) => {
            const value = obj[key];
            const nextPath = path ? `${path}.${key}` : key;
            if (typeof value === 'string' && value.length > 0 && value.length < 80) {
                if (/date|on|time|\d{4}-\d{2}-\d{2}|T\d{2}:/i.test(value)) {
                    results.push({ path: nextPath, value });
                }
            } else if (value && typeof value === 'object') {
                this.findAllDateLikeValues(value, nextPath, results, depth + 1);
            }
        });
        return results;
    }

    // Finds invoice + parent session from getPortalDetail studentData
    findInvoiceContextInStudentData(studentData, invoiceId) {
        const sessionTypes = ['currentSession', 'pastSession', 'futureSession'];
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

    // Logs deposit-related dates from getPortalDetail API response
    logPortalDetailDepositDates(apiData) {
        console.group('[Portal][DepositDate] getPortalDetail — FULL API response');
        console.log('Copy from window.__portalGetPortalDetailResponse', apiData);
        console.groupEnd();

        if (!Array.isArray(apiData)) return;

        const summary = apiData.map((studentObj) => {
            const studentName = Object.keys(studentObj)[0];
            const studentData = Object.values(studentObj)[0];
            const sessionTypes = ['currentSession', 'pastSession', 'futureSession'];

            const sessions = sessionTypes.flatMap((sessionType) =>
                (studentData[sessionType] || []).map((session, index) => ({
                    sessionType,
                    index,
                    sessionKeys: Object.keys(session),
                    sessionCreatedOn: session.createdOn,
                    sessionCreated_on: session.created_on,
                    invoices: (session.invoiceList || []).map((inv) => ({
                        invoice_id: inv.invoice_id,
                        invoiceName: inv.invoiceName,
                        allKeys: Object.keys(inv),
                        createdOn: inv.createdOn,
                        created_on: inv.created_on,
                        deposit: inv.breakDownList?.['Deposit'],
                        dateFields: this.getInvoiceDateFields(inv),
                        dateLikeValues: this.findAllDateLikeValues(inv, 'invoice', [], 0),
                    })),
                }))
            );

            return { studentName, sessions };
        });

        console.group('[Portal][DepositDate] getPortalDetail — per invoice summary');
        console.log(summary);
        console.groupEnd();
    }

    // Logs full API objects when breakdown modal opens
    logDepositDateBreakdownDebug(invoice, studentData, result) {
        const resolvedInvoice = this.resolveInvoiceFromStudentData(studentData, invoice);
        const ctx = this.findInvoiceContextInStudentData(
            studentData,
            invoice?.invoice_id
        );

        console.group('[Portal][DepositDate] invoice breakdown click — FULL API debug');
        console.log('data-invoice attribute (parsed click payload)', invoice);
        console.log('resolved invoice from studentData (API source)', resolvedInvoice);
        if (resolvedInvoice) {
            console.log('resolved invoice ALL keys', Object.keys(resolvedInvoice));
            console.log('resolved invoice FULL object', { ...resolvedInvoice });
        }
        if (ctx) {
            console.log('parent session type/index', ctx.sessionType, ctx.index);
            console.log('parent session ALL keys', Object.keys(ctx.session));
            console.log('parent session FULL object', { ...ctx.session });
            console.log(
                'date-like values on session',
                this.findAllDateLikeValues(ctx.session, 'session', [], 0)
            );
        }
        console.log(
            'date-like values on invoice',
            this.findAllDateLikeValues(resolvedInvoice, 'invoice', [], 0)
        );
        console.log('session.createdOn', ctx?.session?.createdOn);
        console.log('invoice createdOn / created_on', resolvedInvoice?.createdOn, resolvedInvoice?.created_on);
        console.log('chosenDepositPaidOn', result.depositPaidOnRaw);
        console.log('formattedDepositLabelDate', result.depositDateFormatted);
        console.log('labelText', result.labelText);
        console.log(
            'Full getPortalDetail still at window.__portalGetPortalDetailResponse'
        );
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
        const clickedDeposit = resolvedInvoice?.breakDownList?.['Deposit'];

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
                const deposit = inv.breakDownList?.['Deposit'];
                if (!deposit || deposit <= 0) return;
                const isCompleted = inv.is_completed === true || inv.status === 'Complete';
                const hasPayment = !!inv.paymentId;
                if (isCompleted) completedDates.push(depositDate);
                else if (hasPayment) paymentLinkedDates.push(depositDate);
            });
        });

        const pickEarliestDate = (dates) => {
            if (!dates.length) return null;
            dates.sort(
                (a, b) =>
                    new Date(String(a).replace(' ', 'T')) -
                    new Date(String(b).replace(' ', 'T'))
            );
            return dates[0];
        };

        const completedDate = pickEarliestDate(completedDates);
        if (completedDate) return completedDate;

        const paymentLinkedDate = pickEarliestDate(paymentLinkedDates);
        if (paymentLinkedDate) return paymentLinkedDate;

        return null;
    }

    // Formats deposit paid date for modal label
    formatDepositDisplayDate(dateString) {
        if (!dateString) return '';
        const date = new Date(String(dateString).replace(' ', 'T'));
        if (isNaN(date.getTime())) return '';
        return date.toLocaleDateString('en-US', {
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
        });
    }

    /** Formats a summer program date as month day (e.g. July 13). */
    formatSummerDayMonth(dateString) {
        if (!dateString) return '';
        const date = new Date(String(dateString).replace(' ', 'T'));
        if (isNaN(date.getTime())) return '';
        return `${date.toLocaleString('en-US', { month: 'long' })} ${date.getDate()}`;
    }

    /** Builds summer start-end range from portal summerProgramDetail dates. */
    formatSummerDateRange(startDate, endDate) {
        const start = this.formatSummerDayMonth(startDate);
        const end = this.formatSummerDayMonth(endDate);
        if (start && end) return `${start} - ${end}`;
        return start || end || '';
    }

    // Collects deposit label nodes (not the amount column)
    getDepositTitleElements(modal) {
        const elements = [];
        const seen = new Set();
        const add = (el) => {
            if (el && !seen.has(el)) {
                seen.add(el);
                elements.push(el);
            }
        };

        modal.querySelectorAll('[invoice-breakdown-data="DepositTitle"]').forEach(add);

        const depositAmountEl = modal.querySelector('[invoice-breakdown-data="Deposit"]');
        if (!depositAmountEl) return elements;

        const row =
            depositAmountEl.closest('.invoice-breakdowm-info-flex') ||
            depositAmountEl.closest('.invoice-breakdown-row') ||
            depositAmountEl.closest('.w-layout-grid') ||
            depositAmountEl.parentElement;

        if (row) {
            row.querySelectorAll('p.invoice-breakdown-text').forEach((el) => {
                if (el.hasAttribute('invoice-breakdown-data')) return;
                add(el);
            });
        }

        return elements;
    }

    // Updates all deposit title labels in the breakdown modal
    updateDepositTitleLabels(modal, studentData, invoice, breakdown) {
        if (breakdown['Deposit'] === undefined) return;

        const depositPaidOn = this.getDepositPaidOnDate(studentData, invoice);
        const depositDate = this.formatDepositDisplayDate(depositPaidOn);
        const labelText = depositDate ? `Deposit - Paid on ${depositDate}` : 'Deposit';
        const hide = breakdown['Deposit'] == 0;

        this.logDepositDateBreakdownDebug(invoice, studentData, {
            depositPaidOnRaw: depositPaidOn,
            depositDateFormatted: depositDate,
            labelText,
        });

        this.getDepositTitleElements(modal).forEach((el) => {
            el.textContent = labelText;
            if (el.parentElement) {
                el.parentElement.style.display = hide ? 'none' : 'flex';
            }
        });
    }

    /**
     * Finds the full Webflow BDC Credits flex row (label + note + amount).
     * @param {HTMLElement} amountEl - CreditBalance amount node
     * @returns {HTMLElement|null}
     */
    getBdcCreditsRow(amountEl) {
        if (!amountEl) return null;
        const row =
            amountEl.closest('.invoice-breakdowm-info-flex') ||
            amountEl.closest('.invoice-breakdown-row');
        if (row && row.id !== 'invoice-breakdown-modal') return row;
        const parent = amountEl.parentElement;
        if (parent && parent.id !== 'invoice-breakdown-modal') return parent;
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
            amountEl.textContent = '';
            if (row) row.style.display = 'none';
            return 0;
        }

        amountEl.textContent = formatCurrency(-creditAmount);
        if (row) row.style.display = 'flex';
        return creditAmount;
    }

    /**
     * Hides the invoice breakdown modal on load and wires close handlers.
     */
    setupInvoiceBreakdownModal() {
        const modal = document.getElementById('invoice-breakdown-modal');
        if (!modal) return;
        this.hideModal(modal);
        this.setupInvoiceBreakdownModalClose(modal);
    }

    /**
     * Binds background, X, and Escape close once for the breakdown modal.
     * @param {HTMLElement} modal - Invoice breakdown modal
     */
    setupInvoiceBreakdownModalClose(modal) {
        if (!modal || modal.hasAttribute('data-close-setup')) return;
        modal.setAttribute('data-close-setup', 'true');
        var $this = this;

        const modalBg = modal.querySelector('.invoice-breakdown-modal-bg');
        if (modalBg) {
            modalBg.addEventListener('click', () => {
                $this.hideModal(modal);
            });
        }

        const closeBtn = modal.querySelector('.upsell-buy-now-close-link');
        if (closeBtn) {
            closeBtn.addEventListener('click', (e) => {
                e.preventDefault();
                $this.hideModal(modal);
            });
        }

        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && (modal.classList.contains('show') || modal.style.display === 'flex')) {
                $this.hideModal(modal);
            }
        });
    }

    /**
     * Applies the sibling percent after early bird so the total matches Stripe.
     * Keeps the API amount when it is already calculated that way.
     * @param {Object} breakdown - invoice.breakDownList
     * @returns {number} Sibling discount to display (negative or zero)
     */
    siblingDiscountAfterEarlyBird(breakdown) {
        const tuition = parseFloat(breakdown['Semester Tuition']) || 0;
        const earlyBird = parseFloat(breakdown['Early Bird']) || 0;
        const sibling = parseFloat(breakdown['Sibling Discount']) || 0;
        // Zero, missing, or a positive line keeps the previous sum.
        // Early bird must be a reduction (negative) before the percent moves.
        if (tuition <= 0 || sibling >= 0 || earlyBird >= 0) return sibling;

        const baseAfterEarlyBird = tuition + earlyBird;
        if (baseAfterEarlyBird <= 0) return sibling;

        const apiAbs = Math.abs(sibling);
        const percentOf = (amount, base) => (amount / base) * 100;
        const isWholePercent = (percent) => Math.abs(percent - Math.round(percent)) < 0.001;

        const percentOnFullTuition = percentOf(apiAbs, tuition);
        const percentOnReduced = percentOf(apiAbs, baseAfterEarlyBird);

        // Already a whole percent of tuition after early bird: API matches Stripe.
        if (isWholePercent(percentOnReduced) && !isWholePercent(percentOnFullTuition)) {
            return sibling;
        }
        // Flat amounts and other non-percent discounts stay as sent.
        if (!isWholePercent(percentOnFullTuition)) return sibling;

        const percent = Math.round(percentOnFullTuition);
        const corrected = -(Math.round(baseAfterEarlyBird * percent) / 100);
        if (Math.abs(corrected - sibling) < 0.005) return sibling;
        return corrected;
    }

    /**
     * Shows invoice breakdown modal and sets up close functionality
     * @param {HTMLElement} modal - The invoice breakdown modal element
     * @param {Object} invoice - Invoice data to display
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
                if(breakdown['Semester Tuition'] == 0){
                    semesterTuitionEl.parentElement.style.display = 'none';
                } else {
                    semesterTuitionEl.parentElement.style.display = 'flex';
                }
            }

            // Update Early Bird
            const earlyBirdEl = modal.querySelector('[invoice-breakdown-data="EarlyBird"]');
            if (earlyBirdEl && breakdown['Early Bird'] !== undefined) {
                earlyBirdEl.textContent = formatCurrency(breakdown['Early Bird']);
                if(breakdown['Early Bird'] == 0){
                    earlyBirdEl.parentElement.style.display = 'none';
                } else {
                    earlyBirdEl.parentElement.style.display = 'flex';
                }
            }

            // Update New Student Fee
            const newStudentFeeEl = modal.querySelector('[invoice-breakdown-data="NewStudentFee"]');
            if (newStudentFeeEl && breakdown['New Student Fee'] !== undefined) {
                newStudentFeeEl.textContent = formatCurrency(breakdown['New Student Fee']);
                if(breakdown['New Student Fee'] == 0){
                    newStudentFeeEl.parentElement.style.display = 'none';
                } else {
                    newStudentFeeEl.parentElement.style.display = 'flex';
                }
            }

            // Sibling % applies after early bird, matching the Stripe charge.
            const siblingDiscount = this.siblingDiscountAfterEarlyBird(breakdown);
            const siblingDiscountEl = modal.querySelector('[invoice-breakdown-data="sibling-discount"]');
            if (siblingDiscountEl && breakdown['Sibling Discount'] !== undefined) {
                siblingDiscountEl.textContent = formatCurrency(siblingDiscount);
                if(siblingDiscount == 0){
                    siblingDiscountEl.parentElement.style.display = 'none';
                } else {
                    siblingDiscountEl.parentElement.style.display = 'flex';
                }
            }


            // Update Deposit amount, then deposit label (invoice-breakdown-text on dashboard)
            const depositEl = modal.querySelector('[invoice-breakdown-data="Deposit"]');
            if (depositEl && breakdown['Deposit'] !== undefined) {
                depositEl.textContent = formatCurrency(-Math.abs(breakdown['Deposit'])); // Always show as negative
            }

            this.updateDepositTitleLabels(modal, studentData, invoice, breakdown);

            // Wallet credits sit above remaining balance and reduce what is owed
            const appliedCredits = this.updateBdcCreditsBreakdownRow(modal, formatCurrency);

            // Calculate and update remaining balance
            const remainingBalanceEl = modal.querySelector('[data-cart-total="cart-total-price"]');
            if (remainingBalanceEl) {
                let total = 0;
                if (breakdown['Semester Tuition'] !== undefined) total += breakdown['Semester Tuition'];
                if (breakdown['Early Bird'] !== undefined) total += breakdown['Early Bird'];
                if (breakdown['New Student Fee'] !== undefined) total += breakdown['New Student Fee'];
                if (breakdown['Sibling Discount'] !== undefined) total += siblingDiscount;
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
     * Renders registration forms accordion with completion tracking
     * @param {HTMLElement} tabPane - The tab pane element
     * @param {Object} student - Current student data
     */
    renderRegistrationForms(tabPane, student) {
        const regFormAccordian = tabPane.querySelector('.registration-form-accordian');
        if (regFormAccordian) {
            const regFormBody = regFormAccordian.querySelector('.registration-form-accordion-body');
            if (regFormBody) {
                const requiredFormsDiv = regFormBody.querySelector('.required-forms-div');
                const progressDiv = regFormBody.querySelector('.completion-progress-div');
                const needsToBeCompleted = regFormAccordian.querySelector('.dashboard-tag-text');
                if (requiredFormsDiv) {
                    requiredFormsDiv.innerHTML = '';
                    let forms = [];
                    if (student.formList && student.formList.length > 0) {
                        student.formList.forEach(formGroup => {
                            if (formGroup.forms && formGroup.forms.length > 0) {
                                forms = forms.concat(formGroup.forms);
                            }
                        });
                    }
                    // Hide registration form accordion if no forms
                    const regFormTitle = regFormAccordian.querySelector('.registration-form-title span');
                    if (regFormTitle && regFormTitle.textContent.trim() === 'Registration Forms') {
                        if (forms.length === 0) {
                            regFormAccordian.style.display = 'none';
                            return;
                        } else {
                            regFormAccordian.style.display = 'block';
                        }
                    }
                    // Helper: checkform (returns true if formId is in completed list)
                    const checkform = (formId) => {
                        if (!formId || !Array.isArray(student.formCompletedList)) return false;
                        return student.formCompletedList.some(el => el.formId == formId);
                    };
                    if (forms.length === 0) {
                        if (progressDiv) progressDiv.style.display = 'none';
                        requiredFormsDiv.style.display = 'none';
                        if (needsToBeCompleted) needsToBeCompleted.style.display = 'none';
                        const noFormDiv = document.createElement('div');
                        noFormDiv.className = 'required-forms-flex-wrapper bluish-gray-rounded';
                        noFormDiv.innerHTML = `<div class="required-forms-inner-flex-wrapper"><div><div class="poppins-para medium"><span>No registration forms available</span></div></div></div>`;
                        regFormBody.appendChild(noFormDiv);
                    } else {
                        if (progressDiv) progressDiv.style.display = '';
                        requiredFormsDiv.style.display = 'block';
                        if (needsToBeCompleted) needsToBeCompleted.style.display = '';
                        const header = document.createElement('div');
                        header.className = 'required-forms-flex-wrapper';
                        header.innerHTML = `<img loading="lazy" src="https://cdn.prod.website-files.com/64091ce7166e6d5fb836545e/687776c15a20ab54ef82bb9b_receipt_long%20(1).svg" alt="" class="inline-block-icon"><div class="poppins-para no-margin-bottom"><span>Required Forms</span></div>`;
                        requiredFormsDiv.appendChild(header);

                        const completedForms = forms.filter(f => checkform(f.formId)).length;
                        const totalForms = forms.length;
                        const percent = totalForms === 0 ? 0 : Math.round((completedForms / totalForms) * 100);

                        const progressText = regFormBody.querySelector('.medium-text-with-margin-auto span');
                        if (progressText) {
                            progressText.textContent = `${completedForms} of ${totalForms} forms complete`;
                        }
                        const percentText = regFormBody.querySelector('.bold-text-with-margin-auto span');
                        if (percentText) {
                            percentText.textContent = `${percent}%`;
                        }
                        const progressBar = regFormBody.querySelector('.progress-bar-red-fill');
                        if (progressBar) {
                            progressBar.style.width = `${percent}%`;
                        }

                        forms.forEach(form => {
                            const editable = checkform(form.formId);
                            let actionText = '';
                            let formLinkHref = '';
                            const is_live = form.is_live;
                            if (is_live) {
                                if (editable) {
                                    // Find completed form data for submissionId
                                    let dbData = (student.formCompletedList || []).find(o => o.formId == form.formId);
                                    if (form.is_editable) {
                                        formLinkHref = (form.formId && dbData && dbData.submissionId) ?
                                            `https://www.jotform.com/edit/${dbData.submissionId}?memberId=${this.data.memberId || ''}&classId=${student.classDetail ? student.classDetail.classId : ''}&studentName=${encodeURIComponent(student.studentDetail.studentName)}&accountEmail=${encodeURIComponent(student.studentDetail.parentEmail)}&paymentId=${student.studentDetail.uniqueIdentification}` :
                                            '';
                                        actionText = 'Edit form';
                                    } else {
                                        formLinkHref = (dbData && dbData.submissionId) ?
                                            `https://www.jotform.com/submission/${dbData.submissionId}` : '';
                                        actionText = 'View Form';
                                    }
                                } else {
                                    formLinkHref = (form.formId) ?
                                        `https://form.jotform.com/${form.formId}?memberId=${this.data.memberId || ''}&classId=${student.classDetail ? student.classDetail.classId : ''}&studentName=${encodeURIComponent(student.studentDetail.studentName)}&accountEmail=${encodeURIComponent(student.studentDetail.parentEmail)}&paymentId=${student.studentDetail.uniqueIdentification}` :
                                        '';
                                    actionText = 'Go to form';
                                }
                            } else {
                                actionText = 'Go to form';
                                formLinkHref = '';
                            }
                            // Completed/Incompleted tag based on editable
                            const isCompleted = editable;
                            const linkClass = (is_live && window.innerWidth > 1200) ? 'iframe-lightbox-link dm-sans edit-form' : 'dm-sans edit-form';
                            const formDiv = document.createElement('div');
                            formDiv.className = 'required-forms-flex-wrapper bluish-gray-rounded-with-mt-10';
                            formDiv.innerHTML = `
                        <div class="required-forms-inner-flex-wrapper">
                            <img loading="lazy" src="https://cdn.prod.website-files.com/64091ce7166e6d5fb836545e/68777aa573ccf80dbcfca9a0_svg1053.svg" alt="" class="inline-block-icon">
                            <div>
                                <div class="poppins-para medium"><span>${form.name}</span></div>
                                <div class="poppins-para dark-gray"><span>Required for program enrollment</span></div>
                            </div>
                        </div>
                        <div class="required-forms-tags-wrapper">
                            <div class="${isCompleted ? 'required-form-completed-tag' : 'required-form-in-completed-tag'}">
                                <p class="${isCompleted ? 'completed-tag-text' : 'incompleted-tag-text'}">${isCompleted ? 'Completed' : 'Incompleted'}</p>
                            </div>
                            <div class="edit-form-flex-wrapper">
                                <img loading="lazy" src="https://cdn.prod.website-files.com/64091ce7166e6d5fb836545e/68777c5d76467e79b4430b3c_border_color.svg" alt="" class="inline-block-icon">
                                <a href="${formLinkHref}" target="_blank" class="${linkClass}" style="text-decoration:underline;">${actionText}</a>
                            </div>
                        </div>
                    `;
                            requiredFormsDiv.appendChild(formDiv);
                        });
                    }
                }
            }
        }
    }

    /**
     * Initializes tooltips for elements with tip attribute
     */
    initTooltips() {
        setTimeout(() => {
            document.querySelectorAll('[tip]').forEach(el => {
                el.addEventListener('mouseenter', function (e) {
                    let tipDiv = document.createElement('div');
                    tipDiv.className = 'tooltip';
                    tipDiv.textContent = el.getAttribute('tip');
                    document.body.appendChild(tipDiv);
                    const rect = el.getBoundingClientRect();
                    tipDiv.style.position = 'absolute';
                    tipDiv.style.left = (rect.left + window.scrollX + 20) + 'px';
                    tipDiv.style.top = (rect.top + window.scrollY - 10) + 'px';
                    el._tipDiv = tipDiv;
                });
                el.addEventListener('mouseleave', function (e) {
                    if (el._tipDiv) {
                        el._tipDiv.remove();
                        el._tipDiv = null;
                    }
                });
            });
        }, 0);
    }
    /**
     * Initializes Stripe payment processing
     * @param {string} invoice_id - Invoice ID
     * @param {string} title - Payment title
     * @param {number} amount - Payment amount
     * @param {string} paymentLinkId - Stripe payment link ID
     * @param {HTMLElement} span - Span element for UI updates
     * @param {string} link_title - Link title text
     * @param {string} paymentType - Payment type (card, bank account, etc.)
     * @param {Object} student - Student data
     */
    async initializeStripePayment(invoice_id, title, amount, paymentLinkId, span, link_title, paymentType, student, paymentId) {
        var centAmount = (amount * 100).toFixed(2);
        // student.studentDetail.parentEmail
        var data = {
            "email": this.data.accountEmail,
            "name": this.getCurrentStudentName(),
            "label": title,
            "paymentType": paymentType,
            "amount": parseFloat(centAmount),
            "invoiceId": invoice_id,
            "paymentId": paymentId,
            "paymentLinkId": paymentLinkId,
            "memberId": this.data.memberId,
            // Prod = bergendebate.com, staging = webflow.io — pick from current page
            "successUrl": encodeURI(window.location.origin + "/portal/dashboard?programName=" + title),
            "cancelUrl": window.location.origin + "/portal/dashboard",
        }
        bdcFetch(`${window.BDC_API.paymentCheckout}checkoutUrlForInvoice`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(data)
        })
            .then(function (response) { return response.json(); })
            .then(function (responseText) {
                if (responseText.success) {
                    span.innerHTML = link_title;
                    window.location.href = responseText.stripe_url;
                }

            });
    }
    /**
     * Initializes iframe lightbox functionality for form links
     */
    initiateLightbox() {
        var $this = this;
        [].forEach.call(document.getElementsByClassName("iframe-lightbox-link"), function (el) {
            el.lightbox = new IframeLightbox(el, {
                onClosed: function () {
                    window.location.reload()
                    let activeTab = document.querySelector('.portal-tab-link.w--current');
                    let activeTabName = activeTab ? activeTab.querySelector('.portal-tab-text-semibold').textContent : null;

                    $this.spinner.style.display = 'block';
                    setTimeout(function () {
                        // Pass a callback to Portal that restores the tab
                        let portal = new Portal($this.data, function () {
                            if (activeTabName) {
                                let tabs = document.querySelectorAll('.portal-tab-link');
                                tabs.forEach(tab => {
                                    let name = tab.querySelector('.portal-tab-text-semibold');
                                    if (name && name.textContent === activeTabName) {
                                        tab.click();
                                    }
                                });
                            }
                            $this.spinner.style.display = 'none';
                        });
                    }, 500);
                },
                scrolling: true,
            });
        });
    }
    /**
     * Initializes FAQ accordion functionality
     */
    initializeFAQAccordion() {
        const faqItems = document.querySelectorAll('.registration-form-accordian');

        faqItems.forEach((item, index) => {
            const header = item.querySelector('.registration-form-accordion-header');
            const body = item.querySelector('.registration-form-accordion-body');

            header.addEventListener('click', function () {
                if (item.classList.contains('open')) {
                    item.classList.remove('open');
                    body.style.maxHeight = '0';
                } else {
                    // Close any other open FAQ items
                    faqItems.forEach(faq => {
                        faq.classList.remove('open');
                        faq.querySelector('.registration-form-accordion-body').style.maxHeight = '0';
                    });
                    // Open the current FAQ item
                    item.classList.add('open');
                    body.style.maxHeight = body.scrollHeight + 'px'; // Set max-height dynamically based on content height
                }
            });
        });
    }

    /**
     * Initializes invoice accordion functionality
     */
    initializeInvoiceAccordion() {
        var $this = this;
        const invoiceItems = document.querySelectorAll('.invoice-form-accordian');

        invoiceItems.forEach((item, index) => {
            const header = item.querySelector('.registration-form-accordion-header');
            const body = item.querySelector('.registration-form-accordion-body');
            if (!header || !body) return;
            header.addEventListener('click', function () {
                if (item.classList.contains('open')) {
                    item.classList.remove('open');
                    body.style.maxHeight = '0';
                } else {
                    // Close any other open invoice accordions
                    invoiceItems.forEach(inv => {
                        inv.classList.remove('open');
                        const b = inv.querySelector('.registration-form-accordion-body');
                        if (b) b.style.maxHeight = '0';
                    });
                    // Open the current invoice accordion
                    item.classList.add('open');
                    body.style.maxHeight = body.scrollHeight + 'px';
                }
            });
        });

        // Set up event delegation for invoice breakdown links
        // This handles both existing HTML links and dynamically created ones
        document.addEventListener('click', function (e) {
            const breakdownLink = e.target.closest('.invoice-breakdown-link');
            if (breakdownLink) {
                e.preventDefault();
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
        });

        // close event lightbox
        var closeLink = document.getElementById('closeLightbox');
        closeLink.addEventListener('click', function () {
            var lightbox = document.getElementById('lightbox');
            lightbox.style.display = 'none';
        });
    }

    /**
     * Updates sidebar millions count for the current student
     * @param {Array} millionsData - Millions transaction data
     * @param {string} studentName - Name of the current student
     */
    updateSidebarMillionsCount(millionsData, studentName) {
        const sidebarCountEls = document.querySelectorAll('[data-millions="sidebarCount"]');
        if (!sidebarCountEls) return;
        sidebarCountEls.forEach(el => {
            // Find the entry for the current student
            const rows = Array.isArray(millionsData) ? millionsData : [];
            const entry = rows.find(e => e.studentName === studentName);
            const millionsCount = entry?.earnAmount || 0;
            el.innerText = `${millionsCount}M`;
            // display block parent element of sidebarCountEl
            el.parentElement.style.display = 'block';
        });
    }

}

document.addEventListener("DOMContentLoaded", function () {
  setupNextRecommModalEvents();
  // Boot sets window.globalMemberId on a later DOMContentLoaded listener.
  whenPortalMemberReady(checkStudentDetailsAndShowModal);
  //console.log("Function Called");
});

// portal_dashboard_boot.js sets window.globalMemberId after this script's listener.
// Wait for it so getMissingStudentDetails is not called with an empty id.
function whenPortalMemberReady(run) {
  // Peek boot can set the member id before BDC_API is ready — wait for both
  function portalMemberAndApiReady() {
    return window.globalMemberId && window.BDC_API && window.BDC_API.member;
  }
  if (portalMemberAndApiReady()) {
    run();
    return;
  }
  let tries = 0;
  const timer = setInterval(() => {
    tries += 1;
    if (portalMemberAndApiReady()) {
      clearInterval(timer);
      run();
    } else if (tries >= 80) {
      clearInterval(timer);
    }
  }, 50);
}

function setupNextRecommModalEvents() {
  const learnMoreButton = document.getElementById('next-recomm-learn-more');
  const recommModal = document.getElementById('next-recomm-modal');
  const closeModalBtn = document.getElementById('close-modal');
  const modalBackground = document.getElementById('next-recomm-modal-bg');

  function showRecommModal() {
    recommModal?.classList.add('show');
  }

  function closeRecommModal() {
    recommModal?.classList.remove('show');
  }

  learnMoreButton?.addEventListener('click', function (e) {
    e.preventDefault();
    showRecommModal();
  });

  closeModalBtn?.addEventListener('click', function (e) {
    e.preventDefault();
    closeRecommModal();
  });

  modalBackground?.addEventListener('click', closeRecommModal);
}

// Test account: popup must always open for this webflow member id, ignoring the 24h cooldown
const ALWAYS_SHOW_STUDENT_MODAL_MEMBER_ID = '6a9e96c795b6a4966ba92dd3';  // vipin.y@vsple.com

/** Webflow embed must set window.globalMemberId (peek URL or Memberstack). */
function portalGlobalMemberId() {
  return (typeof window !== 'undefined' && window.globalMemberId) || '';
}

// 24h cooldown for everyone except the test member. Same gate as before the parent form.
function canShowStudentModal() {
  if (portalGlobalMemberId() === ALWAYS_SHOW_STUDENT_MODAL_MEMBER_ID) return true;

  const lastShown = localStorage.getItem('studDetailsModalShownAt');
  if (!lastShown) return true;

  const now = Date.now();
  const diff = now - Number(lastShown);

  const HOURS_24 = 24 * 60 * 60 * 1000;
  return diff > HOURS_24;
}

// Webflow #wf-form-Complete-parent-Details. data-parent values map to API keys.
const PARENT_FORM_FIELDS = [
  { attr: 'first-name', key: 'firstName', label: 'First name' },
  { attr: 'last-name', key: 'lastName', label: 'Last name' },
  { attr: 'email', key: 'email', label: 'Email' },
  { attr: 'phone-number', key: 'phone', label: 'Phone number' },
];

// Strip formatting. A leading 1 on an 11-digit value is the US country code.
function parentPhoneDigits(value) {
  let digits = String(value || '').replace(/\D/g, '');
  if (digits.length === 11 && digits.charAt(0) === '1') digits = digits.slice(1);
  return digits;
}

// createAccount stores the phone as 201-555-0100. Empty string means it is not 10 digits yet.
function formatParentPhone(value) {
  const digits = parentPhoneDigits(value);
  if (digits.length !== 10) return '';
  return digits.slice(0, 3) + '-' + digits.slice(3, 6) + '-' + digits.slice(6);
}

// API sometimes sends the literal "null" for a blank profile field.
function parentFieldText(value) {
  const text = String(value ?? '').trim();
  if (!text || text.toLowerCase() === 'null') return '';
  return text;
}

function isValidParentEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[a-zA-Z]{2,}$/.test(email);
}

// Parent markup is the Webflow form. These lookups no-op on pages that do not have it yet.
function parentDetailsForm() {
  return document.getElementById('wf-form-Complete-parent-Details');
}

// Card marker from Webflow. Fall back to the form when the attribute sits on the form itself.
function parentDetailsBlock() {
  const form = parentDetailsForm();
  if (!form) return null;
  return form.querySelector('[data-parent-block="parent-form"]') || form;
}

// data-parent may be on the input or on its Webflow field wrapper.
function parentFieldInput(root, attr) {
  if (!root) return null;
  const wanted = String(attr || '').trim().toLowerCase();
  const el = Array.from(root.querySelectorAll('[data-parent]')).find((node) =>
    (node.getAttribute('data-parent') || '').trim().toLowerCase() === wanted
  );
  if (!el) return null;
  if (el.matches('input, textarea, select')) return el;
  return el.querySelector('input, textarea, select');
}

function clearParentFieldError(input) {
  if (!input) return;
  input.classList.remove('field-invalid');
  const wrap = input.parentElement || input;
  const err = wrap.querySelector('.field-error');
  if (err) err.remove();
}

function showParentFieldError(input, message) {
  if (!input) return;
  input.classList.add('field-invalid');
  const wrap = input.parentElement || input;
  let err = wrap.querySelector('.field-error');
  if (!err) {
    err = document.createElement('div');
    err.className = 'field-error';
    err.style.color = '#b42318';
    err.style.fontSize = '12px';
    err.style.marginTop = '6px';
    wrap.appendChild(err);
  }
  err.textContent = message;
}

// Pending means the section is still on screen. Inline display:none is how Skip hides a section.
function isDetailsSectionPending(wrapper) {
  return !!wrapper && wrapper.style.display !== 'none';
}

// Hide only the parent block. Leave the modal open while a student section is still pending.
function hideParentSectionAndMaybeClose() {
  const section = document.getElementById('missing-parent-details-inner-wrapper');
  if (section) section.style.display = 'none';
  const missingWrapper = document.getElementById('missing-stud-details-inner-wrapper');
  const reviewWrapper = document.getElementById('review-stud-details-inner-wrapper');
  if (isDetailsSectionPending(missingWrapper) || isDetailsSectionPending(reviewWrapper)) return;
  document.getElementById('complete-stud-details-modal')?.classList.remove('show');
}

function parentActions() {
  const wrapper = document.getElementById('missing-parent-details-inner-wrapper');
  return wrapper?.querySelector('.button-div') || null;
}

// The Webflow parent form has its own Save. Do not hide it when a student form is also open.
function syncParentSaveVisibility() {
  const actions = parentActions();
  const section = document.getElementById('missing-parent-details-inner-wrapper');
  if (!actions || !isDetailsSectionPending(section)) return;
  actions.style.removeProperty('display');
}

// Search only inside one section so the parent Skip button cannot take the student Skip handler.
function findSkipControl(root) {
  if (!root) return null;
  const byId = root.querySelector('#parent-card-skip-now, #parent-skip-now, #review-skip-now, #skip-now');
  if (byId) return byId;
  return Array.from(root.querySelectorAll('a, button, input')).find((el) =>
    /skip/i.test((el.value || el.textContent || '').trim())
  ) || null;
}

// Original #skip-now lookup. Ignore it when that node now lives in the parent form.
function skipControlOutsideParent(el) {
  if (!el) return null;
  const parentRoot = document.getElementById('missing-parent-details-inner-wrapper');
  if (parentRoot && parentRoot.contains(el)) return null;
  return el;
}

// Save button inside the parent form only. Student Save stays on its own form.
function parentSaveButton(form) {
  if (!form) return null;
  return form.querySelector('.save-continue')
    || form.querySelector('input[type="submit"], button[type="submit"]')
    || Array.from(form.querySelectorAll('a, button, input')).find((el) =>
      /save/i.test((el.value || el.textContent || '').trim())
    )
    || null;
}

function setParentSaveLoading(button, loading) {
  if (!button) return;
  const isInput = button.tagName === 'INPUT';
  if (!button.dataset.origText) {
    button.dataset.origText = isInput ? button.value : button.textContent;
  }
  if (isInput) button.value = loading ? 'Saving...' : (button.dataset.origText || button.value);
  else button.textContent = loading ? 'Saving...' : (button.dataset.origText || button.textContent);
  button.disabled = !!loading;
  button.style.pointerEvents = loading ? 'none' : '';
  if (loading) button.setAttribute('aria-busy', 'true');
  else button.removeAttribute('aria-busy');
}

// Live mask only. Submit still requires 10 digits via formatParentPhone.
function bindParentPhoneMask(input) {
  if (!input || input.dataset.phoneMask === '1') return;
  input.dataset.phoneMask = '1';
  input.setAttribute('inputmode', 'tel');
  input.addEventListener('input', () => {
    const digits = parentPhoneDigits(input.value).slice(0, 10);
    let formatted = digits;
    if (digits.length > 6) formatted = digits.slice(0, 3) + '-' + digits.slice(3, 6) + '-' + digits.slice(6);
    else if (digits.length > 3) formatted = digits.slice(0, 3) + '-' + digits.slice(3);
    input.value = formatted;
    clearParentFieldError(input);
  });
}

// API list, or the older single object, keeping only parents who still have a blank field.
function normalizeMissingParents(details) {
  const rows = Array.isArray(details) ? details : (details && typeof details === 'object' ? [details] : []);
  return rows.filter((row) => row && Array.isArray(row.missingFields) && row.missingFields.length > 0);
}

// Card inside the parent form. The form element itself is not a card we can clone.
function parentCardTemplate(form) {
  if (!form) return null;
  const marked = Array.from(form.querySelectorAll('[data-parent-block="parent-form"]')).find((el) => el !== form);
  if (marked) return marked;
  return form.querySelector('.complete-stud-details-form');
}

// Fields sit on the form when Webflow did not wrap them. Group them once so each parent can be a copy.
function ensureParentCardTemplate(form) {
  const existing = parentCardTemplate(form);
  if (existing) return existing;
  const buttonDiv = form.querySelector('.button-div');
  const fieldRoots = [];
  form.querySelectorAll('[data-parent]').forEach((el) => {
    let node = el.matches('input, textarea, select') && el.parentElement && el.parentElement !== form
      ? el.parentElement
      : el;
    while (
      node.parentElement
      && node.parentElement !== form
      && node.parentElement !== buttonDiv
      && node.parentElement.querySelectorAll('[data-parent]').length === 1
    ) {
      node = node.parentElement;
    }
    if (node && node !== form && fieldRoots.indexOf(node) === -1) fieldRoots.push(node);
  });
  if (!fieldRoots.length) return null;
  const template = document.createElement('div');
  template.setAttribute('data-parent-block', 'parent-form');
  template.className = 'complete-stud-details-form';
  fieldRoots.forEach((node) => template.appendChild(node));
  if (buttonDiv) form.insertBefore(template, buttonDiv);
  else form.appendChild(template);
  return template;
}

function isParentCardVisible(card) {
  if (!card || card.style.display === 'none') return false;
  return !!(card.offsetWidth || card.offsetHeight || card.getClientRects().length);
}

// Cloned cards only. The hidden template is not submitted.
function visibleParentCards() {
  const form = parentDetailsForm();
  if (!form) return [];
  const cards = Array.from(form.querySelectorAll('[data-parent-card="1"]')).filter(isParentCardVisible);
  if (cards.length) return cards;
  const block = parentDetailsBlock();
  return block && isParentCardVisible(block) ? [block] : [];
}

// Keys from missingParentDetails.missingFields, stored on the card when it is filled.
function missingParentKeys(block) {
  try {
    const parsed = JSON.parse(block?.dataset?.missingParentFields || '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch (e) {
    return [];
  }
}

// One card → one parents[] item. parentId tells createAccount which household row to update.
function readParentCard(card) {
  const missingKeys = missingParentKeys(card);
  const parent = {};
  if (card.dataset.parentId) parent.parentId = card.dataset.parentId;
  let error = false;

  PARENT_FORM_FIELDS.forEach((field) => {
    const input = parentFieldInput(card, field.attr);
    if (!input || missingKeys.indexOf(field.key) === -1) return;
    if (input.dataset.parentLocked === '1') return;
    clearParentFieldError(input);
    const value = parentFieldText(input.value);

    if (field.key === 'phone') {
      const formatted = formatParentPhone(value);
      if (!formatted) {
        showParentFieldError(
          input,
          parentPhoneDigits(value) ? 'Enter a 10-digit phone number' : 'Phone number is required.'
        );
        error = true;
      } else {
        parent.phone = formatted;
      }
      return;
    }

    if (field.key === 'email') {
      if (!value) {
        showParentFieldError(input, 'Email is required.');
        error = true;
      } else if (!isValidParentEmail(value)) {
        showParentFieldError(input, 'Please enter a valid email address.');
        error = true;
      } else {
        parent.email = value;
      }
      return;
    }

    if (!value) {
      showParentFieldError(input, field.label + ' is required.');
      error = true;
    } else {
      parent[field.key] = value;
    }
  });

  const hasValues = Object.keys(parent).some((key) => key !== 'parentId');
  return { parent: parent, error: error, hasValues: hasValues };
}

// Only missingFields are validated and sent back on createAccount.
function validateVisibleParentDetails() {
  const section = document.getElementById('missing-parent-details-inner-wrapper');
  if (!section || section.style.display === 'none') {
    return { include: false, parents: [], error: false };
  }

  const cards = visibleParentCards();
  if (!cards.length) return { include: false, parents: [], error: false };

  const parents = [];
  let error = false;
  cards.forEach((card) => {
    const result = readParentCard(card);
    if (result.error) error = true;
    else if (result.hasValues) parents.push(result.parent);
  });

  if (error) section.scrollIntoView({ block: 'center' });
  // Nothing to send (section hidden, or this page has no parent inputs). Leave the student payload unchanged.
  if (!error && !parents.length) {
    return { include: false, parents: [], error: false };
  }
  return { include: true, parents: parents, error: error };
}

// The Webflow card repeats this label. Only the first parent card should keep it.
function removeParentInfoHeading(card) {
  if (!card) return;
  Array.from(card.querySelectorAll('label')).forEach((label) => {
    if ((label.textContent || '').replace(/\s+/g, ' ').trim().toLowerCase() !== 'update parent info') return;
    const holder = label.parentElement;
    const holderText = holder && holder !== card
      ? (holder.textContent || '').replace(/\s+/g, ' ').trim().toLowerCase()
      : '';
    if (holder && holder !== card && holderText === 'update parent info' && !holder.querySelector('input, select, textarea')) {
      holder.remove();
    } else {
      label.remove();
    }
  });
}

// Fill one cloned card. Duplicate Webflow ids would point every label at the first parent.
function fillParentCard(card, parentDetails) {
  const missingKeys = Array.isArray(parentDetails.missingFields) ? parentDetails.missingFields : [];
  card.dataset.parentCard = '1';
  card.dataset.missingParentFields = JSON.stringify(missingKeys);
  if (parentDetails.parentId) card.dataset.parentId = String(parentDetails.parentId);
  else delete card.dataset.parentId;

  card.querySelectorAll('.parent-details-name').forEach((title) => title.remove());

  PARENT_FORM_FIELDS.forEach((field) => {
    const input = parentFieldInput(card, field.attr);
    if (!input) return;
    if (input.id) {
      const nextId = input.id + '-' + (card.dataset.parentId || 'parent');
      const label = card.querySelector('label[for="' + input.id + '"]');
      input.id = nextId;
      if (label) label.setAttribute('for', nextId);
    }
    // A clone copies the template's bind flags, so this copy needs its own listeners.
    delete input.dataset.phoneMask;
    delete input.dataset.parentBound;
    const value = parentFieldText(parentDetails[field.key]);
    const display = field.key === 'phone' && value ? (formatParentPhone(value) || value) : value;
    input.value = display;
    input.disabled = false;
    input.readOnly = false;
    input.removeAttribute('aria-readonly');
    delete input.dataset.parentLocked;
    clearParentFieldError(input);

    // Account email is already on file. Keep it visible and locked.
    if (field.key === 'email' && value) {
      input.readOnly = true;
      input.setAttribute('aria-readonly', 'true');
      input.dataset.parentLocked = '1';
    }

    if (!input.dataset.parentBound) {
      input.dataset.parentBound = '1';
      input.addEventListener('input', () => clearParentFieldError(input));
    }
    if (field.key === 'phone') bindParentPhoneMask(input);
  });
}

// One card per household parent who still has a blank field. The Webflow card stays as the hidden template.
function renderParentDetailsSection(parentDetails) {
  const parents = normalizeMissingParents(parentDetails);
  if (!parents.length) return;
  const wrapper = document.getElementById('missing-parent-details-inner-wrapper');
  const form = parentDetailsForm();
  if (!wrapper || !form) {
    // Old pages have no parent form. Hide the wrapper if it exists so student Save does not wait on it.
    console.warn('Parent details block was not found in the page.', {
      wrapper: !!wrapper,
      form: !!form,
    });
    if (wrapper) wrapper.style.setProperty('display', 'none');
    return;
  }

  const template = ensureParentCardTemplate(form);
  const buttonDiv = form.querySelector('.button-div');
  if (!template || !buttonDiv) {
    console.warn('Parent details block was not found in the page.', { template: !!template, buttonDiv: !!buttonDiv });
    wrapper.style.setProperty('display', 'none');
    return;
  }

  form.querySelectorAll('[data-parent-card="1"]').forEach((card) => {
    if (card !== template) card.remove();
  });
  delete template.dataset.parentCard;
  template.style.display = 'none';
  wrapper.style.removeProperty('display');

  // Webflow leaves one gray line in the static form. Reuse it between cards,
  // and do not leave it above the first parent.
  const separatorTemplate = form.querySelector('.student-details-gray-line')
    || Object.assign(document.createElement('div'), { className: 'student-details-gray-line' });
  form.querySelectorAll('.student-details-gray-line').forEach((line) => line.remove());

  parents.forEach((row, index) => {
    const clone = template.cloneNode(true);
    // cloneNode copies the template's display:none.
    clone.style.display = clone.classList.contains('complete-stud-details-form') ? 'grid' : '';
    fillParentCard(clone, row);
    if (index > 0) removeParentInfoHeading(clone);
    form.insertBefore(clone, buttonDiv);

    if (index < parents.length - 1) {
      const separator = separatorTemplate.cloneNode(true);
      separator.style.display = '';
      form.insertBefore(separator, buttonDiv);
    }
  });

  form.querySelector('.w-form-done')?.style.setProperty('display', 'none');
  form.querySelector('.w-form-fail')?.style.setProperty('display', 'none');
  attachParentDetailsFormHandler();
  bindParentSkip();
  syncParentSaveVisibility();
}

// Skip control inside the parent form only, so it cannot be the student or review Skip button.
function bindParentSkip() {
  const form = parentDetailsForm();
  if (!form || form.dataset.parentSkipBound === '1') return;
  const skip = form.querySelector('#parent-card-skip-now') || findSkipControl(form);
  const studentForm = document.getElementById('wf-form-Complete-Stud-Details');
  const reviewForm = document.getElementById('wf-form-Review-Stud-Details');
  if (!skip || studentForm?.contains(skip) || reviewForm?.contains(skip)) return;
  form.dataset.parentSkipBound = '1';
  skip.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    hideParentSectionAndMaybeClose();
  });
}

// Parent Save posts parent fields alone. Student Save still posts them too while this section is open.
function attachParentDetailsFormHandler() {
  const form = parentDetailsForm();
  if (!form || form.dataset.parentHandler === '1') return;
  form.dataset.parentHandler = '1';
  form.noValidate = true;

  const saveButton = parentSaveButton(form);
  const run = (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (typeof e.stopImmediatePropagation === 'function') e.stopImmediatePropagation();
    submitParentDetailsOnly(saveButton);
  };
  form.addEventListener('submit', run);
  if (saveButton && (saveButton.tagName === 'A' || saveButton.type === 'button')) {
    saveButton.addEventListener('click', run);
  }
}

// Parent-only submit. Does not close the modal when a student section is still open.
async function submitParentDetailsOnly(saveButton) {
  const parentCheck = validateVisibleParentDetails();
  if (parentCheck.error || !parentCheck.include) return;
  if (saveButton?.getAttribute('aria-busy') === 'true') return;

  setParentSaveLoading(saveButton, true);
  try {
    const resp = await bdcFetch(`${window.BDC_API.member}createAccount`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        memberId: window.globalMemberId,
        students: [],
        parents: parentCheck.parents,
      }),
    });
    const result = await resp.json();
    if (!resp.ok) throw result;
    localStorage.setItem('studDetailsModalShownAt', Date.now());
    hideParentSectionAndMaybeClose();
  } catch (err) {
    console.error(err);
    alert((err && err.message) || 'Failed to save parent details. Please try again.');
    setParentSaveLoading(saveButton, false);
  }
}


// Opens the details modal. Student missing/review behavior is unchanged; parent is an extra section.
//Function 2
async function checkStudentDetailsAndShowModal() {
  // Skip deny/login pages and peeks that have not set a member id yet
  var path = (window.location.pathname || "").toLowerCase();
  if (path.indexOf("login-admit-account") !== -1 || path.indexOf("/log-in") !== -1) {
    return;
  }
  var memberId = portalGlobalMemberId();
  var apiBase = window.BDC_API && window.BDC_API.member;
  if (!memberId || !apiBase) return;

  //  already shown within 24 hours
  if (!canShowStudentModal()) return;
  const apiURL = `${apiBase}getMissingStudentDetails/${memberId}`;
  /* const apiURL = `https://mxqvqi3685.execute-api.us-east-1.amazonaws.com/prod/camp/getStudentDetails/${memberId}`;*/
  try {
  const res = await bdcFetch(apiURL);
  if (!res || !res.ok) return;
  const data = await res.json();

  // API returns student buckets plus every household parent who still has a blank field.
  // missingParentDetails is a list. A single object from the older response is still accepted.
  const missingStudents = Array.isArray(data?.missingStudentDetails)
    ? data.missingStudentDetails
    : [];
  const reviewStudents = Array.isArray(data?.reviewAndUpdateStudentDetails)
    ? data.reviewAndUpdateStudentDetails
    : [];

  const showMissing = !!data?.showMissingPopup && missingStudents.length > 0;
  const showReview = !!data?.showReviewPopup && reviewStudents.length > 0;
  const parentList = normalizeMissingParents(data?.missingParentDetails);
  const showParent = !!data?.showParentPopup && parentList.length > 0;
    // const showReview = reviewStudents.length > 0;


  if (!showMissing && !showReview && !showParent) return;

  setupCompleteStudDetailsModal();
  //console.log("Called");
   localStorage.setItem('studDetailsModalShownAt', Date.now());
   //  store show time
  //localStorage.setItem('studDetailsModalShownAt', Date.now());

  const missingWrapper = document.getElementById('missing-stud-details-inner-wrapper');
  const reviewWrapper = document.getElementById('review-stud-details-inner-wrapper');

  // Student sections: same show/hide as before. A missing wrapper is left untouched.
  if (showMissing) {
    if (missingWrapper) missingWrapper.style.removeProperty('display');
    renderStudentDetailsCards(missingStudents, 'wf-form-Complete-Stud-Details');
    // attach submit handler AFTER modal + fields are in DOM
    attachStudDetailsFormHandler('wf-form-Complete-Stud-Details');
  } else if (missingWrapper) {
    missingWrapper.style.setProperty('display', 'none');
  }

  if (showReview) {
    if (reviewWrapper) reviewWrapper.style.removeProperty('display');
    renderStudentDetailsCards(reviewStudents, 'wf-form-Review-Stud-Details');
    attachStudDetailsFormHandler('wf-form-Review-Stud-Details', {
      // ids of students shown in the review section get sent back so the
      // backend can stop resurfacing them in future review popups
      buildExtraPayload: (form) => ({
        reviewPopupShownStudentIds: JSON.parse(form.dataset.shownStudentIds || '[]'),
      }),
    });
  } else if (reviewWrapper) {
    reviewWrapper.style.setProperty('display', 'none');
  }

  // Parent cards are separate. Hidden when no household parent is missing a field.
  const parentWrapper = document.getElementById('missing-parent-details-inner-wrapper');
  if (showParent) {
    renderParentDetailsSection(parentList);
  } else if (parentWrapper) {
    parentWrapper.style.setProperty('display', 'none');
  }
  syncParentSaveVisibility();
  } catch (e) {
    console.warn("checkStudentDetailsAndShowModal skipped", e);
  }
}

// Clones the ".complete-stud-details-form" template inside the given form
// and fills one card per student. Shared by both the "Missing Student
// Details" and "Review & Update Student Details" sections/forms.
function renderStudentDetailsCards(students, formId) {
  const form = document.getElementById(formId);
  if (!form) return;

  const template = form.querySelector(".complete-stud-details-form");
  const buttonDiv = form.querySelector(".button-div");
  if (!template || !buttonDiv) return;

  // Webflow's static design template ships with a leftover
  // ".student-details-gray-line" sitting between its two example cards.
  // Grab it as a reusable separator source, then strip it out of the DOM
  // so it doesn't leave a stray line above the very first rendered card.
  const separatorTemplate = form.querySelector('.student-details-gray-line');
  separatorTemplate?.remove();

  // keep original template hidden, remove all extra blocks
  form.querySelectorAll(".complete-stud-details-form").forEach((b, i) => {
    if (i > 0) b.remove();
  });
  template.style.display = "none";

  function mmddyyyyToISO(mmddyyyy) {
    if (!mmddyyyy) return '';
    const [mm, dd, yyyy] = mmddyyyy.split('-');
    return `${yyyy}-${mm}-${dd}`;
  }

  students.forEach((student, index) => {
    // always clone the template (including for the first student)
    const clone = template.cloneNode(true);
    clone.style.display = "grid";
    form.insertBefore(clone, buttonDiv);

    // --- add separator (.student-details-gray-line) after this card ---
    // (not before the first one, since the static original was removed above)
    if (separatorTemplate) {
      const sepClone = separatorTemplate.cloneNode(true);
      sepClone.style.display = ''; // ensure visible
      form.insertBefore(sepClone, buttonDiv);
    }

    // Bind Studen Id*/
    clone.dataset.studentId = student.studentId;

    // Fill student data (scoped to clone)
    const nameInp = clone.querySelector('input[data-student="student-name"]');
    const nameLabel = clone.querySelector('label[data-student="student-name"], .form-field-label');

    if (nameInp) {
      nameInp.value = student.name || '';
    }

    // also update visible label/heading
    if (nameLabel) {
      nameLabel.textContent = student.name || '';
    }

    const schoolInp = clone.querySelector('[data-student="school-name"]');
    if (schoolInp) schoolInp.value = student.school || "";

    const dobWrap = clone.querySelector('[data-student="dob"]');
    const dobNative = dobWrap?.querySelector('input.native-date');
    const dobText = dobWrap?.querySelector('.text-date');

    if (dobNative && dobText && student.dob) {
      const isoDate = mmddyyyyToISO(student.dob);

      dobNative.value = isoDate;      //  calendar ke liye
      dobText.value = student.dob;    //  visible input ke liye
    }

    if (dobText) {
      dobText.addEventListener('input', (e) => {
        let v = e.target.value.replace(/\D/g, ''); // digits only

        if (v.length > 8) v = v.slice(0, 8);

        if (v.length >= 5) {
          v = `${v.slice(0,2)}-${v.slice(2,4)}-${v.slice(4)}`;
        } else if (v.length >= 3) {
          v = `${v.slice(0,2)}-${v.slice(2)}`;
        }

        e.target.value = v;
      });
    }


    // Grade select
    const gradeSelect = clone.querySelector('[data-student="grade"]');
    if (gradeSelect && student.studentGrade) {
      const opt = Array.from(gradeSelect.options).find(o =>
        (o.value || "").toLowerCase() === (student.studentGrade || "").toLowerCase()
      );
      if (opt) opt.selected = true;
    }

    // Gender radios (scoped)
    const genderInputs = clone.querySelectorAll('input[type="radio"]');
    genderInputs.forEach(input => {
      input.name = `gender-${formId}-${index}`;
      input.checked = false;
    });
    if (student.gender) {
      const matched = Array.from(genderInputs).find(
        input => (input.value || "").toLowerCase() === student.gender.toLowerCase()
      );
      if (matched) matched.checked = true; // set directly
    }
  });

  // remember which student ids were rendered in this form so we can build
  // reviewPopupShownStudentIds when the review form is submitted
  form.dataset.shownStudentIds = JSON.stringify(
    students.map((s) => s.studentId).filter(Boolean)
  );
}

function attachStudDetailsFormHandler(formId, options = {}) {
  const { buildExtraPayload } = options;
  const form = document.getElementById(formId);
  if (!form) return;

  form.noValidate = true;

  // ---------- helpers ----------
  function isVisible(el) {
    return !!(el && (el.offsetWidth || el.offsetHeight || el.getClientRects().length));
  }

  function showError(el, message) {
    if (!el) return;

    const fieldWrap =
      el.classList.contains('gender-flex-wrapper')
        ? el
        : el.closest('.date-field') || el.parentElement;

    el.classList.add('field-invalid');

    let err = fieldWrap.querySelector('.field-error');
    if (!err) {
      err = document.createElement('div');
      err.className = 'field-error';
      fieldWrap.appendChild(err);
    }
    err.textContent = message;
  }

  function clearError(el) {
    if (!el) return;

    const fieldWrap =
      el.classList.contains('gender-flex-wrapper')
        ? el
        : el.closest('.date-field') || el.parentElement;

    el.classList.remove('field-invalid');
    const err = fieldWrap.querySelector('.field-error');
    if (err) err.remove();
  }

  function bindClear(el) {
    if (!el) return;
    el.addEventListener('input', () => clearError(el));
    el.addEventListener('change', () => clearError(el));
  }
  // --------------------------------

  form.querySelector('.w-form-done')?.style.setProperty('display', 'none');
  form.querySelector('.w-form-fail')?.style.setProperty('display', 'none');

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    e.stopImmediatePropagation();

    const blocks = Array.from(
      form.querySelectorAll('.complete-stud-details-form')
    ).filter(isVisible);

    const students = [];
    let hasError = false;

    blocks.forEach((blk) => {
      const studentId = blk.dataset.studentId;
      const nameEl = blk.querySelector('input[data-student="student-name"]');
      const schoolEl = blk.querySelector('[data-student="school-name"]');
      //const ageEl = blk.querySelector('[data-student="age"]');
      //const dobEl = blk.querySelector('[data-student="dob"]');
      const dobWrap = blk.querySelector('[data-student="dob"]');
      //const dobNative = dobWrap?.querySelector('input[type="date"]');
      const dobText = dobWrap?.querySelector('.text-date');

      const gradeEl = blk.querySelector('[data-student="grade"]');
      //const genderRadios = blk.querySelectorAll('input[type="radio"]');
      const genderWrap = blk.querySelector('.gender-flex-wrapper');
      const genderChecked = blk.querySelector('input[type="radio"]:checked');

      // bind auto clear
      bindClear(nameEl);
      bindClear(schoolEl);
     // bindClear(ageEl);
      bindClear(dobWrap);
      bindClear(gradeEl);
    /* genderRadios.forEach(r =>
      r.addEventListener('change', () => clearError(genderWrap))
    );*/

     if (genderWrap) {
      genderWrap.addEventListener('change', () => {
        clearError(genderWrap);
      });
    }


      // clear previous errors
      clearError(nameEl);
      clearError(schoolEl);
      //clearError(ageEl);
      clearError(dobWrap);
      clearError(gradeEl);

      const name = nameEl?.value?.trim() || '';
      const school = schoolEl?.value?.trim() || '';
      const grade = gradeEl?.value?.trim() || '';
      const gender = genderChecked?.value || '';
      clearError(genderWrap);

       function toMMDDYYYY(isoDate) {
        if (!isoDate) return '';
        const [yyyy, mm, dd] = isoDate.split('-');
        return `${mm}-${dd}-${yyyy}`;
      }


      //const dob = dobEl?.value?.trim() || '';
    //const dobISO = dobNative?.value || '';
    //const dobNorm = dobISO ? toMMDDYYYY(dobISO) : '';


      // -------- validation --------
      if (!name) {
        showError(nameEl, 'Name is required');
        hasError = true;
      }

      if (!school) {
        showError(schoolEl, 'School is required');
        hasError = true;
      }

        const dobTextVal = dobText?.value?.trim() || '';
        let dobNorm = '';

        if (!dobTextVal) {
          showError(dobWrap, 'DOB is required (MM-DD-YYYY)');
          hasError = true;
        } else {
          const match = dobTextVal.match(/^(\d{2})-(\d{2})-(\d{4})$/);

          if (!match) {
            showError(dobWrap, 'Invalid DOB format (MM-DD-YYYY)');
            hasError = true;
          } else {
            const mm = Number(match[1]);
            const dd = Number(match[2]);
            const yyyy = Number(match[3]);

            if (mm < 1 || mm > 12) {
              showError(dobWrap, 'Invalid month');
              hasError = true;
            } else {
              const daysInMonth = new Date(yyyy, mm, 0).getDate();

              if (dd < 1 || dd > daysInMonth) {
                showError(dobWrap, 'Invalid day for month');
                hasError = true;
              } else {
                const parsed = new Date(yyyy, mm - 1, dd);
                parsed.setHours(0,0,0,0);

                const today = new Date();
                today.setHours(0,0,0,0);

                if (parsed >= today) {
                  showError(dobWrap, "DOB cannot be today's or future date");
                  hasError = true;
                } else {
                  dobNorm = dobTextVal; // ✅ valid MM-DD-YYYY
                }
              }
            }
          }
        }

      if (!grade) {
        showError(gradeEl, 'Grade is required');
        hasError = true;
      }

      if (!gender) {
        showError(genderWrap, 'Please select gender');
        hasError = true;
      }


      students.push({
        studentId,
        name,
        school,
        dob: dobNorm, // MM-DD-YYYY
        studentGrade: grade,
        gender
      });
    });

    // Parent fields are outside this form. Included only while that section is open and valid.
    const parentCheck = validateVisibleParentDetails();
    if (parentCheck.error) hasError = true;

    // THIS IS MUST
    if (hasError) {
    form.querySelector('.w-form-done')?.style.setProperty('display', 'none');
      console.log('Validation failed, stopping submit');
      return; // API CALL YAHI RUK JAYEGI
    }
    // ---------- submit ----------
    const submits = Array.from(
      form.querySelectorAll('input[type="submit"], button[type="submit"]')
    );
    submits.forEach(s => s.disabled = true);


    // pick the "Save & Continue" button (fall back to first submit)
    const primarySubmit = submits.find(s =>
      s.classList.contains('save-continue') ||
      (s.getAttribute('value') || '').toLowerCase().includes('save & continue') ||
      (s.getAttribute('value') || '').toLowerCase().includes('save')
    ) || submits[0];

    // loading helpers: only change text for primary (Save & Continue), but disable all submits
    function setLoading(flag) {
      // disable/enable all buttons
      submits.forEach(s => s.disabled = flag);

      if (!primarySubmit) return;

      const isInput = primarySubmit.tagName.toLowerCase() === 'input';
      if (!primarySubmit.dataset.origText) {
        primarySubmit.dataset.origText = isInput ? primarySubmit.value : primarySubmit.innerHTML;
      }

      if (flag) {
        if (isInput) primarySubmit.value = 'Saving...';
        else primarySubmit.innerHTML = 'Saving...';
        primarySubmit.setAttribute('aria-busy', 'true');
      } else {
        if (isInput) primarySubmit.value = primarySubmit.dataset.origText || primarySubmit.value;
        else primarySubmit.innerHTML = primarySubmit.dataset.origText || primarySubmit.innerHTML;
        primarySubmit.removeAttribute('aria-busy');
      }

      if (flag) form.setAttribute('data-loading', 'true');
      else form.removeAttribute('data-loading');
    }
   setLoading(true);

    try {
      const payload = { memberId: portalGlobalMemberId(), students };

      if (parentCheck.include) {
        payload.parents = parentCheck.parents;
      }

      if (typeof buildExtraPayload === 'function') {
        Object.assign(payload, buildExtraPayload(form, students) || {});
      }

      const resp = await bdcFetch(
        `${window.BDC_API.member}createAccount`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        }
      );

      const result = await resp.json();
      if (!resp.ok) throw result;

      // store ONLY after success
        localStorage.setItem('studDetailsModalShownAt', Date.now());

      document.getElementById('complete-stud-details-modal')
        ?.classList.remove('show');
      //document.querySelector('.complete-stud-details-modal-bg')?.click();

    } catch (err) {
      console.error(err);
      alert((err && err.message) || 'Failed to save student details. Please try again.');
    } finally {
      setLoading(false);
      submits.forEach(s => s.disabled = false);
    }
  });
}


// Function 3
function setupCompleteStudDetailsModal() {
  const modal = document.getElementById('complete-stud-details-modal');
  const modalBg = document.querySelector('.complete-stud-details-modal-bg');
  const closeBtn = document.querySelector('.complete-stud-details-close-link');
  // #skip-now inside the student form first. Fall back to the original id only when it is not the parent Skip.
  const skipBtn = findSkipControl(document.getElementById('wf-form-Complete-Stud-Details'))
    || findSkipControl(document.getElementById('missing-stud-details-inner-wrapper'))
    || skipControlOutsideParent(document.getElementById('skip-now'));
  const reviewSkipBtn = document.getElementById('review-skip-now')
    || findSkipControl(document.getElementById('wf-form-Review-Stud-Details'))
    || findSkipControl(document.getElementById('review-stud-details-inner-wrapper'));

  function showModal() {
    modal?.classList.add('show');
  }

  function closeModal() {
    modal?.classList.remove('show');
  }

  // Show popup on page load
  showModal();

  // A section counts as "still pending" if its wrapper exists and hasn't
  // been hidden (either because it had no data, or a prior skip/save
  // already hid it).
  function isSectionPending(wrapper) {
    return !!wrapper && wrapper.style.display !== 'none';
  }

  // Close actions
  closeBtn?.addEventListener('click', (e) => {
    e.preventDefault();
    closeModal();
  });

  // Skip on the "Missing Student Details" section only hides that section.
  // The modal stays open while review or parent details are still on screen.
  skipBtn?.addEventListener('click', (e) => {
    e.preventDefault();

    const missingWrapper = document.getElementById('missing-stud-details-inner-wrapper');
    const reviewWrapper = document.getElementById('review-stud-details-inner-wrapper');

    if (missingWrapper) missingWrapper.style.setProperty('display', 'none');
    syncParentSaveVisibility();

    if (isSectionPending(reviewWrapper) || isDetailsSectionPending(document.getElementById('missing-parent-details-inner-wrapper'))) return;
    closeModal();
  });

  // Skip on the "Review & Update" section only hides that section.
  // The modal stays open while missing-student or parent details are still on screen.
  reviewSkipBtn?.addEventListener('click', (e) => {
    e.preventDefault();

    const missingWrapper = document.getElementById('missing-stud-details-inner-wrapper');
    const reviewWrapper = document.getElementById('review-stud-details-inner-wrapper');

    if (reviewWrapper) reviewWrapper.style.setProperty('display', 'none');
    syncParentSaveVisibility();

    if (isSectionPending(missingWrapper) || isDetailsSectionPending(document.getElementById('missing-parent-details-inner-wrapper'))) return;
    closeModal();
  });

  /* ===============================
     DOB CALENDAR HANDLING
     =============================== */

  modal?.addEventListener('click', function (e) {
    const btn = e.target.closest('.open-calendar');
    if (!btn) return;

    //console.log(' Calendar button clicked');

    const blk = btn.closest('[data-student-block]');
    if (!blk) return;

    const nativeDate = blk.querySelector('.native-date');
    const textDate = blk.querySelector('.text-date');
    if (!nativeDate || !textDate) return;

    nativeDate.focus();

    if (typeof nativeDate.showPicker === 'function') {
      nativeDate.showPicker();
    } else {
      nativeDate.click();
    }

    nativeDate.addEventListener(
      'change',
      () => {
        const d = new Date(nativeDate.value);
        if (isNaN(d)) return;

        const mm = String(d.getMonth() + 1).padStart(2, '0');
        const dd = String(d.getDate()).padStart(2, '0');
        const yyyy = d.getFullYear();

        textDate.value = `${mm}-${dd}-${yyyy}`;
      },
      { once: true }
    );
  });
}

