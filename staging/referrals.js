/*

Purpose: Referral program manager that displays referral codes, tracks referrals, and manages referral rewards. Handles referral code copying and referral list display.

Brief Logic: Fetches referral data from API, displays referral code and link, handles copy functionality for code and link, displays referral list with status (enrolled/pending), tracks referral count and rewards, and handles form submission for new referrals.

Are there any dependent JS files: No

*/
class ReferralProgram {
  // Initializes the ReferralProgram instance
  constructor(data) {
    this.referralCount = data.referralCount;
    this.maxReferrals = data.maxReferrals;
    this.rewards = data.rewards;
    this.icons = data.icons;
    this.memberId = data.memberId;
    this.baseUrl = data.baseUrl;
    this.apiBaseURL = data.apiBaseURL;
    this.referralCodeInput = document.getElementById("referralCode");
    this.referralCodeInput.setAttribute("readonly", "true");
    this.referralCodeInput.setAttribute("aria-readonly", "true");
    this.copyMsg = document.getElementById("copyMsg");

    // referrals Link data-referral="referral-link-input", data-referrals="copy-link", data-referrals="copy-text"
    this.referralLinkInput = document.querySelector("[data-referral='referral-link-input']");
    if(this.referralLinkInput){
      this.referralLinkInput.setAttribute("readonly", "true");
      this.referralLinkInput.setAttribute("aria-readonly", "true");
    }
    this.copyLinkBtn = document.querySelector("[data-referrals='copy-link']");
    this.copyTextBtn = document.querySelector("[data-referrals='copy-text']");

    this.referralsTableBody = document.getElementById("referralList");
    // showEnrolled and showPending is checkbox field
    // this.showEnrolled = document.getElementById("showEnrolled");
    // this.showPending = document.getElementById("showPending");
    this.referralForm = document.getElementById("referralForm");
    this.formMsg = document.getElementById("formMsg");
    this.submitBtn = document.getElementById("formSubmit");
    this.spinner = document.getElementById("half-circle-spinner");

    this.submitBtn.addEventListener("click", (e) => this.handleFormSubmit(e));
    // Copy code button
    this.copyCodeBtns = document.querySelectorAll("[data-referrals='copy']");
    this.copyCodeBtns.forEach((btn) => {
      btn.addEventListener("click", () => this.copyCode());
    });

    // Copy link code
    if(this.copyLinkBtn){
      this.copyLinkBtn.addEventListener("click", () => this.copyLink());
    }
    // Load referral data on page load
    this.loadReferralData();
  }
  // Copies the referral link to the clipboard
  copyLink(){
    this.referralLinkInput.select();
    this.referralLinkInput.setSelectionRange(0, 99999);
    document.execCommand("copy");
    this.copyTextBtn.style.display = "block";
    setTimeout(() => (this.copyTextBtn.style.display = "none"), 1500);
  }
  // Copies the referral code to the clipboard
  copyCode() {
    this.referralCodeInput.select();
    this.referralCodeInput.setSelectionRange(0, 99999);
    document.execCommand("copy");
    this.copyMsg.style.display = "block";
    setTimeout(() => (this.copyMsg.style.display = "none"), 1500);
  }

  // Returns true when a paid session qualifies for referrals (not refunded)
  sessionQualifiesForReferral(session) {
    if (!session || session.isRefunded) return false;
    const hasClassDetail = session?.classDetail && Object.keys(session.classDetail).length > 0;
    const hasSummerProgram = session?.summerProgramDetail && Object.keys(session.summerProgramDetail).length > 0;
    return hasClassDetail || hasSummerProgram;
  }

  // Returns true when a student has a non-refunded current or future paid session
  studentHasReferralAccess(studentData) {
    const hasCurrentSession = Array.isArray(studentData?.currentSession) &&
      studentData.currentSession.some((session) => this.sessionQualifiesForReferral(session));
    const hasFutureSession = Array.isArray(studentData?.futureSession) &&
      studentData.futureSession.some((session) => this.sessionQualifiesForReferral(session));
    return hasCurrentSession || hasFutureSession;
  }

  // Checks portal detail payload for referral access across all students
  hasPortalReferralAccess(portalData) {
    if (!portalData || portalData === "No data Found" || !Array.isArray(portalData) || portalData.length === 0) {
      return false;
    }
    return portalData.some((studentObj) => {
      const studentData = studentObj[Object.keys(studentObj)[0]];
      return this.studentHasReferralAccess(studentData);
    });
  }

  // Resolves portal API base URL used for getPortalDetail
  getPortalApiBaseUrl() {
    return this.apiBaseURL || window.__portalApiBaseURL || null;
  }

  // Reads referral access cache set by portal or sidebar
  hasCachedReferralAccess() {
    try {
      const cached = JSON.parse(localStorage.getItem("hasReferralSession"));
      const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000).toISOString();
      return !!(
        cached &&
        cached.hasCurrentSession &&
        cached.memberId === this.memberId &&
        new Date(cached.currentDateTime) > new Date(oneHourAgo)
      );
    } catch (error) {
      return false;
    }
  }

  // Confirms referral access from portal data or recent sidebar cache
  canAccessReferrals(portalData) {
    if (this.hasPortalReferralAccess(portalData)) return true;
    return this.hasCachedReferralAccess();
  }

  // Fetches portal detail from the portal API (same gateway as portal_new_ui.js)
  async fetchPortalDetail() {
    if (window.__portalGetPortalDetailResponse) {
      return window.__portalGetPortalDetailResponse;
    }
    const portalBaseUrl = this.getPortalApiBaseUrl();
    if (!portalBaseUrl) return null;
    try {
      const url = `${portalBaseUrl}getPortalDetail/${this.memberId}`;
      // Join sidebar's in-flight call when utils.js installed the page cache
      if (typeof window.bdcSharedJsonGet === "function") {
        const result = await window.bdcSharedJsonGet(url);
        if (!result.ok) return null;
        return result.data;
      }
      const res = await bdcFetch(url);
      if (!res.ok) return null;
      const text = await res.text();
      if (String(text).trim() === "No data Found") return "No data Found";
      return text ? JSON.parse(text) : null;
    } catch (error) {
      console.error("Fetch portal detail error:", error);
      return null;
    }
  }

  // Redirects users with no qualifying paid current or future session
  denyReferralAccess() {
    alert(
      "You are not enrolled in the referral program. Please contact Bergen Academy for more information."
    );
    window.location.href = "https://www.bergendebate.com";
  }

  // Loads referral data from the API and updates the UI
  async loadReferralData() {
    this.spinner.style.display = "block";
    try {
      const res = await bdcFetch(
        `${this.baseUrl}getReferralData/${this.memberId}`
      );
      // Check if the response is ok
      if (!res.ok) {
        const portalData = await this.fetchPortalDetail();
        this.spinner.style.display = "none";
        if (!this.canAccessReferrals(portalData)) {
          document.querySelector(".no-record-div").style.display = "block";
          this.denyReferralAccess();
          return;
        }
        document.querySelector(".no-record-div").style.display = "block";
        return;
      }
      const data = await res.json();
      if (!data.coupon_code) {
        const portalData = await this.fetchPortalDetail();
        if (!this.canAccessReferrals(portalData)) {
          this.spinner.style.display = "none";
          this.denyReferralAccess();
          return;
        }
      }
      this.spinner.style.display = "none";
      // Set coupon code
      this.referralCodeInput.value = data.coupon_code || "";
      // Encrypted code append
      if (data.coupon_code) {
        var encryptedCode = btoa(data.coupon_code);
        var encryptedMemberId = btoa(this.memberId);
        this.referralLinkInput.value = `https://www.bergendebate.com?code=${encryptedCode}&id=${encryptedMemberId}`;
      } else if (this.referralLinkInput) {
        this.referralLinkInput.value = "";
      }
      data.referrals = data.referrals || [];
      if(data.referrals.length == 0) {
        document.querySelector(".no-record-div").style.display = "block";
      }else {
        document.querySelector(".no-record-div").style.display = "none";
      }

      // data referrals count based on data-referrals="count" element
      const countElement = document.querySelectorAll(
        "[data-referrals='count']"
      );
      const count = data.referrals.filter(
        (ref) => ref.referred_stage != "None" && ref.referred_stage != "Signed_Up"
      ).length;

      countElement.forEach((el) => {
        el.textContent = count;
      });

      this.createTracker(count);
      this.createMobileTracker(count)
      
      // Sort referrals by date_referred in descending order
      data.referrals = (data.referrals || []).sort((a, b) => {
        const dateA = new Date(a.date_referred || 0);
        const dateB = new Date(b.date_referred || 0);
        return dateB - dateA;
      });
      if(data.referrals.length == 0) {
        document.querySelector(".no-record-div").style.display = "block";
      }else {
        document.querySelector(".no-record-div").style.display = "none";
      }
      // Populate referrals table
      this.referralsTableBody.innerHTML = "";
      (data.referrals || []).forEach((ref) => {
        let pendingClass =
          ref.referred_stage == "None" || ref.referred_stage == "Signed_Up" ? "pending-referral" : "";
        const wrapper = document.createElement("div");
        wrapper.className =
          "my-referral-table-row-grid-wrapper " + pendingClass;

        // Status and Name
        const statusFlex = document.createElement("div");
        statusFlex.className = "my-referral-status-flex-wrapper";
        const checkIcon = document.createElement("img");
        // Set the status icon based on referred_stage
        if (ref.referred_stage == "None" || ref.referred_stage == "Signed_Up") {
          checkIcon.src =
            "https://cdn.prod.website-files.com/64091ce7166e6d5fb836545e/682b19d6917e60cb04ec4624_Rectangle%204630.svg";
          checkIcon.loading = "lazy";
        } else {
          checkIcon.src =
            "https://cdn.prod.website-files.com/64091ce7166e6d5fb836545e/682ecd5b8bc5ccc9aff51d85_checked-icon.svg";
          checkIcon.loading = "lazy";
        }

        checkIcon.alt = "";
        checkIcon.className = "status-uncheck-icon";
        const nameDiv = document.createElement("div");
        nameDiv.className = "my-referral-table-row-text";
        nameDiv.textContent = ref.name || "";
        wrapper.appendChild(checkIcon);
        wrapper.appendChild(nameDiv);
        //wrapper.appendChild(statusFlex);

        // Enrolled/Pending status
        const statusDiv = document.createElement("div");
        statusDiv.className = "my-referral-table-row-text";
        statusDiv.textContent =
          ref.referred_stage == "Purchased" ? "Enrolled" : (ref.referred_stage == "Signed_Up" ? "Signed Up" : "Pending");
        statusFlex.appendChild(statusDiv);

        const pendingStatusIcon = document.createElement("img");
        pendingStatusIcon.classList.add("pending-icon");
        // Set the status icon based on referred_stage
        if (ref.referred_stage == "None" || ref.referred_stage == "Signed_Up") {
          pendingStatusIcon.src =
            "https://cdn.prod.website-files.com/64091ce7166e6d5fb836545e/682fffc2c9964985fed5191a_Layer_1%20(7).svg";
          pendingStatusIcon.loading = "lazy";
          statusFlex.appendChild(pendingStatusIcon);
        }
        wrapper.appendChild(statusFlex);

        // Date referred
        const referredDiv = document.createElement("div");
        referredDiv.className = "my-referral-table-row-text";
        referredDiv.textContent = ref.date_referred
          ? this.formatDate(ref.date_referred)
          : "";
        wrapper.appendChild(referredDiv);

        // Purchased date or Pending
        const purchasedDiv = document.createElement("div");
        purchasedDiv.className = "my-referral-table-row-text";
        purchasedDiv.textContent = ref.purchased_date
          ? this.formatDate(ref.purchased_date)
          : "--";
        wrapper.appendChild(purchasedDiv);

        this.referralsTableBody.appendChild(wrapper);
      });
    } catch (err) {
      console.error(err);
    }
  }
  // Formats a date string for display
  formatDate(dateString) {
    const options = { year: "numeric", month: "long", day: "numeric" };
    const date = new Date(dateString);
    return date.toLocaleDateString("en-US", options);
  }
  // Handles the submission of the referral form
  async handleFormSubmit(e) {
    e.preventDefault();
    this.spinner.style.display = "block";
    const name = document.getElementById("name").value.trim();
    const email = document.getElementById("email").value.trim();
    // select w-form-done and w-form-fail
    const formDone = document.querySelector(".referral-form-block .w-form-done");
    const formFail = document.querySelector(".referral-form-block .w-form-fail");
    if (!name || !email) {
      formFail.textContent = "Please fill in all fields.";
      formFail.style.display = "block";
      this.spinner.style.display = "none";
      // Hide the error message after 3 seconds
      setTimeout(() => (formFail.style.display = "none"), 3000);
      this.referralForm.setAttribute("data-wf-page", "false");
      return;
    }

    // Disable submit button to prevent multiple submissions
    if (this.submitBtn) {
      this.submitBtn.style.pointerEvents = "none";
      //this.submitBtn.innerHTML = "Submitting...";
    }

    try {
      const res = await bdcFetch(`${this.baseUrl}addReferralData`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, email, memberId: this.memberId }),
      });
      let apiResponse = await res.json();
      formDone.textContent = apiResponse;
      if (res.ok) {
        this.referralForm.style.display = "none";
        formDone.style.display = "block";
        formFail.style.display = "none";
        this.referralForm.setAttribute("data-wf-page", "true");
        this.loadReferralData();
      } else {
        this.referralForm.style.display = "grid";
        formDone.style.display = "none";
        formFail.style.display = "block";
        formFail.textContent = apiResponse;
        this.referralForm.setAttribute("data-wf-page", "false");
        // Hide the error message after 3 seconds
        setTimeout(() => (formFail.style.display = "none"), 3000);
        //throw new Error(apiResponse);
      }
      // Reset the form
      this.referralForm.reset();
      this.spinner.style.display = "none";
      return;
    } catch (err) {
      this.spinner.style.display = "none";
      this.formMsg.textContent = "Submission failed!";
      setTimeout(() => (this.formMsg.textContent = ""), 2000);
    } finally {
      // Re-enable submit button after submission is complete
      if (this.submitBtn) {
        this.submitBtn.style.pointerEvents = "auto";
        this.submitBtn.innerHTML = "Submit";
        this.spinner.style.display = "none";
      }
    }
  }

  // Creates the desktop progress tracker for referrals
  createTracker(referralCount) {
    const container = document.querySelector(".progress-tracker-rounded-div.desktop");
    container.innerHTML = ""; // Clear existing content
    const progressPercent =
      (Math.min(referralCount, this.maxReferrals) / this.maxReferrals) * 100;

    let html = `
    <div class="progress-track-inner-rounded-div">
      <div id="progress-fill" class="progress-track-fill" style="width: ${progressPercent}%;"><div class="progress-tracker-circle-container">`;

    for (let i = 0; i < this.maxReferrals; i++) {
      const isEven = i % 2 === 0;
      const isCompleted = referralCount > i;
      const isCurrent = referralCount + 1 === i + 1;

      let textPositionClass = isEven ? "top-text" : "bottom-text";
      let rewardText =
        i >= this.maxReferrals - 1
          ? "7+ Referrals"
          : `${i + 1} ${i==0 ? 'Referral': 'Referrals'}`;
      let rewardSubtext = this.rewards[i] || "Bergen Speech Stand";

      let circleClass = "referral-circle-gray";
      if (!isCompleted) circleClass += " light-gray";

      let icon = isCompleted
        ? this.icons.check
        : isCurrent
        ? this.icons.timer
        : "";
      let circleIcon = icon ? `<img src="${icon}" loading="lazy" alt="">` : "";

      let connectorLine = isEven
        ? `<img src="${this.icons.lineBottom}" class="progress-track-bottom-line" loading="lazy" alt="">`
        : `<img src="${this.icons.lineTop}" class="progress-track-top-line" loading="lazy" alt="">`;
      let circleDiv = isEven
        ? `<div class="progress-track-bottom-circle ${
            !icon ? "no-inner-icon" : ""
          }">${circleIcon}</div>`
        : `<div class="progress-track-top-circle ${
            !icon ? "no-inner-icon" : ""
          }">${circleIcon}</div>`;

      html += `<div class="progress-tracker-referral-circle-div">
      <div class="${circleClass}">
        <div class="progress-tracker-text ${textPositionClass} ${
        !isCompleted ? "text-400" : ""
      }">${rewardText}<br><span class="reward-subtext">${rewardSubtext}</span></div>
        ${connectorLine}
        ${circleDiv}
      </div>
    </div>`;
    }

    html += `</div></div></div>`;
    container.innerHTML = html;
  }

  // Creates the mobile progress tracker for referrals
  createMobileTracker(referralCount) {
  const container = document.querySelector(".progress-tracker-rounded-div.mobile");
  container.innerHTML = ""; // Clear existing content

  const progressPercent = Math.min(referralCount, this.maxReferrals) / this.maxReferrals * 100;

  const progressInner = [];
  progressInner.push(`<div class="progress-track-inner-rounded-div"><div id="progress-fill-mob" class="progress-track-fill" style="height: ${progressPercent}%;"><div class="progress-tracker-circle-container">`);

  for (let i = 0; i < this.maxReferrals; i++) {
    const isLeft = i % 2 === 0;
    const isCompleted = referralCount > i;
    const isCurrent = referralCount + 1 === i + 1;
    const rewardText = i >= this.maxReferrals - 1
      ? "7+ Referrals"
      : `${i + 1} ${i==0 ? 'Referral': 'Referrals'}`;
    const rewardSubtext = this.rewards[i] || "Bergen Speech Stand";

    const circleClass = isCompleted ? "referral-circle-gray" : "referral-circle-gray light-gray";
    const iconSrc = isCompleted ? this.icons.check : isCurrent ? this.icons.timer : null;
    const icon = iconSrc
      ? `<img src="${iconSrc}" loading="lazy" alt="" class="inline-block-icon">`
      : "";

    const circle = `<div class="${isLeft ? "progress-track-left-circle" : "progress-track-right-circle"}">${icon}</div>`;
    const line = `<img src="${this.icons.lineTop}" loading="lazy" alt="" class="${isLeft ? "progress-track-left-icon" : "progress-track-right-icon"}">`;
    const textClass = isCompleted ? "progress-tracker-text" : "progress-tracker-text font-400";
    const text = `<div class="${textClass} ${isLeft ? "mob-right" : "mob-left"}">${rewardText}<br /><span class="reward-subtext">${rewardSubtext}</span></div>`;

    progressInner.push(`
      <div class="progress-tracker-referral-circle-div">
        <div class="${circleClass}">
          ${circle}
          ${text}
          ${line}
        </div>
      </div>`);
  }

  progressInner.push(`</div></div></div>`);

  container.innerHTML = progressInner.join("");
  }
}
