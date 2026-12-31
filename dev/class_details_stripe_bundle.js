/*

Purpose: Manages class detail page for bundle purchases with Stripe payment processing. Handles pre-registration flow, bundle program selection, location selection, supplementary programs, and briefs integration.

Brief Logic: Checks if program is a bundle and determines checkout flow (Normal, Pre-Registration-Info, Pre-Registration-Soon, or Bundle-Purchase). Fetches class details, handles location and session selection, manages supplementary programs and briefs, calculates pricing with discounts, and processes payment through Stripe.

Are there any dependent JS files: Yes, Utils.js and bdc-auth.js (early student profiles, optional)
Utils.js provides common functionality for modal management, credit data fetching, and API calls.


*/

/**
 *
 * @param name - HTML element name
 * @param className - HTML element class attribute
 * @param idName - HTML element id attribute
 */
function creEl(name, className, idName) {
  var el = document.createElement(name);
  if (className) {
    el.className = className;
  }
  if (idName) {
    el.setAttribute("id", idName);
  }
  return el;
}

function handleSelectedParentData(){
  try {
    // Check if selectedParentData exists in localStorage
    var selectedParentDataStr = localStorage.getItem("selectedParentData");
    if (!selectedParentDataStr) {
      return;
    }

    var parentData = JSON.parse(selectedParentDataStr);
    
    // Check if logout_redirect is true (indicates this is from a logout redirect)
    if (!parentData.logout_redirect) {
      return;
    }

    // Split name into first and last name
    var firstName = "";
    var lastName = "";
    if (parentData.name) {
      var nameParts = parentData.name.trim().split(/\s+/);
      firstName = nameParts[0] || "";
      lastName = nameParts.slice(1).join(" ") || "";
    }

    // Fill first name - handle multiple elements
    var firstNameEls = document.querySelectorAll('[data-ms-member="first-name"]');
    if (firstNameEls.length > 0 && firstName) {
      firstNameEls.forEach(function(el) {
        el.value = firstName;
      });
    }

    // Fill last name - handle multiple elements
    var lastNameEls = document.querySelectorAll('[data-ms-member="last-name"]');
    if (lastNameEls.length > 0 && lastName) {
      lastNameEls.forEach(function(el) {
        el.value = lastName;
      });
    }

    // Fill email - handle multiple elements
    var emailEls = document.querySelectorAll('[data-ms-member="email"]');
    if (emailEls.length > 0 && parentData.email) {
      emailEls.forEach(function(el) {
        el.value = parentData.email;
        el.dispatchEvent(new Event("input", { bubbles: true }));
      });
    }

    // Fill parent phone number - handle multiple elements
    var phoneEls = document.querySelectorAll('[data-ms-member="parent-phone-number"]');
    if (phoneEls.length > 0 && parentData.phone) {
      phoneEls.forEach(function(el) {
        el.value = parentData.phone;
      });
    }

    // If type is login, click the login button
    if (parentData.type === "login") {
      var loginButton = document.getElementById("loginButton");
      if (loginButton) {
        loginButton.click();
      }
    }

    // Clear the localStorage after using it
    //localStorage.removeItem("selectedParentData");
  } catch (error) {
    console.error("Error handling selected parent data:", error);
  }
}

// Email Validation
function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[a-zA-Z]{2,}$/.test(email);
}

function validateEmailInput(emailInput) {
  if (!emailInput) return;

  var email = emailInput.value.trim().toLowerCase();
  emailInput.setCustomValidity("");

  if (email && !isValidEmail(email)) {
    emailInput.setCustomValidity("Please enter a valid email address");
  }
}

function initEmailValidation() {
  var emailInputs = document.querySelectorAll(
    '#Student-Email, input[data-ms-member="email"], input[type="email"]'
  );

  if (emailInputs.length === 0) {
    return;
  }

  var formsBound = new WeakSet();

  emailInputs.forEach(function (emailInput) {
    emailInput.addEventListener("input", function () {
      validateEmailInput(emailInput);
    });

    var form = emailInput.closest("form");
    if (form && !formsBound.has(form)) {
      formsBound.add(form);
      form.addEventListener("submit", function (e) {
        emailInputs.forEach(validateEmailInput);

        if (!form.checkValidity()) {
          e.preventDefault();
          form.reportValidity();
        }
      });
    }
  });
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initEmailValidation);
} else {
  initEmailValidation();
}

class parentLogin {
  parentInfoSelector = "[data-parent-info='container']";
  parentApiBaseUrl = parentDataApiBaseUrl;

  // Extract parent-related params from the current URL query string
  getParentUrlParams() {
    var params = new URLSearchParams(window.location.search);
    return {
      memberId: params.get("memberId"),
      name: params.get("name"),
      email: params.get("email"),
      parentPhoneNumber: params.get("parentPhoneNumber"),
    };
  }

  // Persist selected parent info, set auth intent, and trigger logout
  handleParentSelection(parent, defaults = {}) {
    // Get parent data
    var name = (parent && parent.name) || defaults.name || "";
    var email = (parent && parent.email) || defaults.email || "";
    var phone = (parent && parent.parentPhoneNumber) || defaults.parentPhoneNumber || "";
    var hasMemberId = !!(parent && parent.memberId);
    var type = hasMemberId ? "login" : "signup";
    
    // Store parent info in localStorage
    var parentData = {
      logout_redirect: true,
      email: email,
      name: name,
      phone: phone,
      type: type
    };
    localStorage.setItem("selectedParentData", JSON.stringify(parentData));
    
    // Logout from MemberStack
    if (window.MemberStack && typeof window.MemberStack.logout === "function") {
      window.MemberStack.logout();
    } else {
      console.warn("MemberStack.logout() is not available");
    }
  }

  // Render parent selection cards or fallback UI into the container
  renderParentContainer(parents, defaults = {}) {
    var container = document.querySelector(this.parentInfoSelector);
    if (!container) {
      return;
    }

    container.innerHTML = "";

    if (!Array.isArray(parents) || parents.length === 0) {
      var emptyMessage = creEl("p", "parent-email");
      emptyMessage.innerHTML = "No parent data found. Please create an account";
      container.appendChild(emptyMessage);
      
      // Create Account button
      var createAccountBtn = creEl("button", "create-account-btn");
      createAccountBtn.innerHTML = "Create Parent Account";
      createAccountBtn.classList.add("button","main-button", "wine-red", "create-account", "w-button");
      createAccountBtn.href = "#";
      
      // Add click handler to log out and clear localStorage
      createAccountBtn.addEventListener("click", function() {
        // Clear selectedParentData from localStorage if available
        if (localStorage.getItem("selectedParentData")) {
          localStorage.removeItem("selectedParentData");
        }
        
        // Logout from MemberStack
        if (window.MemberStack && typeof window.MemberStack.logout === "function") {
          window.MemberStack.logout();
        } else {
          console.warn("MemberStack.logout() is not available");
        }
      });
      
      container.appendChild(createAccountBtn);
      return;
    }

    var $this = this;
    parents.forEach((parent) => {
      var hasMemberId = !!parent.memberId;
      var card = creEl("div", "parent-info-flex-container");
      var left = creEl("div");
      var header = creEl("div", "parent-info-flex-wrapper");
      var nameEl = creEl("p", "parent-name");
      nameEl.innerHTML = parent.name || "Parent";
      var statusEl = creEl(
        "p",
        hasMemberId ? "account-created-tag" : "account-does-not-exist"
      );
      statusEl.innerHTML = hasMemberId
        ? "Account Created"
        : "Account Does Not Exist";
      header.appendChild(nameEl);
      header.appendChild(statusEl);

      var emailWrapper = creEl("div", "parent-info-flex-wrapper");
      var emailIcon = creEl("img");
      emailIcon.src =
        "https://cdn.prod.website-files.com/64091ce7166e6d5fb836545e/69391152b76e867848893a38_Icon.svg";
      emailIcon.loading = "lazy";
      var emailEl = creEl("div", "parent-email");
      emailEl.innerHTML = parent.email || "Email not available";
      emailWrapper.appendChild(emailIcon);
      emailWrapper.appendChild(emailEl);

      left.appendChild(header);
      left.appendChild(emailWrapper);

      var actionWrapper = creEl("div", "use-parent-button-div");
      var btn = creEl(
        "a",
        hasMemberId
          ? "main-button use-parent w-button"
          : "main-button white-rounded create-account w-button"
      );
      btn.href = "#";
      btn.innerHTML = hasMemberId ? "Use this Parent" : "Create Account";
      
      // Add click event listener to handle logout and store parent data
      btn.addEventListener("click", function(event) {
        event.preventDefault();
        $this.handleParentSelection(parent, defaults);
      });
      
      var arrowIcon = creEl(
        "img",
        hasMemberId ? "use-parent-btn-icon" : "use-parent-btn-icon"
      );
      arrowIcon.src = hasMemberId
        ? "https://cdn.prod.website-files.com/64091ce7166e6d5fb836545e/69391444bd79330bfbc120f2_arrow-right.svg"
        : "https://cdn.prod.website-files.com/64091ce7166e6d5fb836545e/69391444b7d0563db55eedde_arrow-right%20(1).svg";
      arrowIcon.loading = "lazy";
      actionWrapper.appendChild(btn);
      actionWrapper.appendChild(arrowIcon);

      card.appendChild(left);
      card.appendChild(actionWrapper);
      container.appendChild(card);
    });
  }

  // Entry point to load parent data and render login options
  async initializeParentLogin(options = {}) {
    var container = document.querySelector(this.parentInfoSelector);
    if (!container) {
      return;
    }

    var urlParams = this.getParentUrlParams();
    var memberId =
      options.memberId || urlParams.memberId || this.webflowMemberId || null;
    if (!memberId) {
      this.renderParentContainer([], urlParams);
      return;
    }

    try {
      var parents = await this.fetchData(
        "getAllParentDataByMemberId/" + memberId,
        this.parentApiBaseUrl
      );
      this.renderParentContainer(parents, urlParams);
    } catch (error) {
      console.error("Error fetching parent login data:", error);
    }
  }
}

class classDetailsStripe extends parentLogin {
  $suppPro = [];
  $isPrevStudent = false;
  // True after the parent picks a saved student, or restore refills one already in the family.
  _editingExistingStudent = false;
  $selectedProgram = [];
  $oldSelectedProgram = [];
  $coreData = [];
  $isCheckoutFlow = "Normal"; // Normal | Pre-Registration-Info | Pre-Registration-Soon | Bundle-Purchase
  // True when getYearLongBundleDetails says "Pre-registration is going on"
  $isBundlePreRegistration = false;
  $selectedBundleProgram = null;
  $allBundlePrograms = [];
  $allSuppData = [];
  // Active academic session from getCurrentYearAndSession (used for getUpsellProgram)
  $currentSession = "";
  $currentYearId = "";
  // Already-enrolled modal state (set after studentEnrolled API on Next)
  _pendingAlreadyEnrolledModal = false;
  _alreadyEnrolledStudentName = "";
  _alreadyEnrolledModalBound = false;
  constructor(
    baseUrl,
    webflowMemberId,
    accountEmail,
    levelId,
    parentName,
    amount,
    typeFBaseUrl,
    typeEBaseUrl,
    accountType
  ) {
    super();
    this.baseUrl = baseUrl;
    this.typeFBaseUrl = typeFBaseUrl;
    this.typeEBaseUrl = typeEBaseUrl;
    this.accountType = accountType;
    this.webflowMemberId = webflowMemberId;
    this.accountEmail = accountEmail;
    this.levelId = levelId;
    this.parentName = parentName;
    this.amount = amount;
    this.discount_amount = parseInt(amount)
    this.spinner = document.getElementById("half-circle-spinner");
    this.modal = document.getElementById("briefs-preview-modal");
    this.iframe = document.getElementById("preview-frame");
    this.closeBtn = document.getElementById("close-preview");
    // Wipe stale checkout localStorage if the user just came back from a
    // successful Stripe payment (referrer = /payment-confirmation). Must run
    // before any localStorage reads so the form doesn't prefill old data.
    this._clearStaleCheckoutAfterPayment();
    this.initializeParentLogin();
    //this.checkBundleProgram();
    this.checkBundleProgram();
    this.renderCheckoutData();
    this.initializeToolTips();
    this.updatePriceForCardPayment();
    this.addToCart();
    this.initiateLightbox();
    this.initBriefs();
    this.displayTopicData("none")
    // check pre registered bundle program

  }
  // checkBundleProgram
  async checkBundleProgram() {
    const preRegistrationEls = document.querySelectorAll("[data-checkout='pre-registration']");
    const preRegistrationSoonEls = document.querySelectorAll("[data-checkout='pre-registration-soon']");
    const registrationEls = document.querySelectorAll("[data-checkout='registration']");
    let isBundle = "Pre-Registration-Info";
    bdcSetDisplayAll(preRegistrationEls, "none");
    bdcSetDisplayAll(preRegistrationSoonEls, "none");
    bdcSetDisplayAll(registrationEls, "none");
    // Same camp endpoint for logged-in (with memberId) and logged-out (without)
    const memberId = this.webflowMemberId;
    const hasMemberId = memberId && memberId !== "undefined" && memberId !== "null";
    const bundleDetailsEndpoint = hasMemberId
      ? "getYearLongBundleDetails/" + memberId
      : "getYearLongBundleDetails";

    await this.fetchData(bundleDetailsEndpoint, BDC_YEAR_LONG_BUNDLE_API_BASE)
      .then((data) => {
        const bundleData = Array.isArray(data.data) ? data.data : [];
        const message = data.message || "";

        if (bundleData.length == 0 && message == "Either pre-registration not yet started or already ended") {
          isBundle = "Normal";
        } else if (message == "Pre-registration is coming soon") {
          // currentDate < preRegStartDate
          isBundle = "Pre-Registration-Soon";
        } else if (bundleData.length == 0 && message == "Pre-registration is going on") {
          isBundle = "Pre-Registration-Info";
          // Student profiles API needs isBundled=true during this window
          this.$isBundlePreRegistration = true;
        } else if (hasMemberId && bundleData.length > 0 && message == "Pre-registration is going on") {
          isBundle = "Bundle-Purchase";
          this.$isBundlePreRegistration = true;
        } else {
          isBundle = "Normal";
        }
        // TODO: Explain what is tracked in allBundlePrograms
        // it's all available bundle programs for this member
        this.$allBundlePrograms = bundleData;

        // Active pre-registration: countdown until regular registration begins
        if (data.preRegistrationEndDate && isBundle == "Pre-Registration-Info") {
          this.updateCountdown(data.preRegistrationEndDate);
          setInterval(() => {
            this.updateCountdown(data.preRegistrationEndDate);
          }, 1000);
        }

        // Coming soon: countdown until pre-registration opens; show end date as regular registration begin
        if (isBundle == "Pre-Registration-Soon") {
          if (data.upcomingSessionName) {
            document.querySelectorAll('[data-name="session-tittle"]').forEach((el) => {
              el.textContent = data.upcomingSessionName;
            });
          }
          const soonCountdownDate = data.preRegistrationStartDate || data.preRegistrationEndDate;
          const regularRegistrationBeginDate = data.preRegistrationEndDate || soonCountdownDate;
          const preRegistrationBeginDate = data.preRegistrationStartDate;
          if (soonCountdownDate) {
            this.updateCountdown(soonCountdownDate, regularRegistrationBeginDate, preRegistrationBeginDate);
            setInterval(() => {
              this.updateCountdown(soonCountdownDate, regularRegistrationBeginDate, preRegistrationBeginDate);
            }, 1000);
          }
        }

      })
      .catch((error) => {
        console.error("Error fetching year-long bundle details:", error);
        isBundle = "Normal";
        this.$allBundlePrograms = [];
        this.$isBundlePreRegistration = false;
      });

    this.$isCheckoutFlow = isBundle;
    if (window.BDCAuth && window.BDCAuth.rememberPreRegistration) {
      window.BDCAuth.rememberPreRegistration(this.$isBundlePreRegistration);
    }

    // Only one block is visible per state:
    //  Pre-Registration-Soon -> pre-registration-soon (hide pre-registration + registration)
    //  Pre-Registration-Info -> pre-registration      (hide pre-registration-soon + registration)
    //  Normal / Bundle-Purchase -> registration       (hide both pre-registration blocks)
    bdcSetDisplayAll(preRegistrationEls, isBundle == "Pre-Registration-Info" ? "block" : "none");
    bdcSetDisplayAll(preRegistrationSoonEls, isBundle == "Pre-Registration-Soon" ? "block" : "none");
    bdcSetDisplayAll(registrationEls, isBundle == "Bundle-Purchase" || isBundle == "Normal" ? "grid" : "none");
    // Hide "create new student" when pre-registration is going on
    if (isBundle == "Pre-Registration-Info" || isBundle == "Bundle-Purchase") {
      bdcSetDisplayAll(document.querySelectorAll(".create-student-container"), "none");
    }
    if (isBundle == "Bundle-Purchase") {
      this.updateDepositePriceForBundle()
      const checkout_student_container = document.getElementById("checkout_student_container");
      // for="existing-students" change label text to "Select Student Info"
      let existingStudentLabel = document.querySelector("label[for='existing-students']");
      if (existingStudentLabel) {
        existingStudentLabel.innerText = "Select Student Info";
      }
      if (checkout_student_container) {
        checkout_student_container.style.display = "none";
      }
    }
    this.updateOldStudentList();
    try {
      // Keep the first loader up until the saved-student list is actually painted.
      await this.renderCheckoutStudentProfileCards();
      this._bindCreateStudentContainerClick();
    } finally {
      // State resolved — drop the loader/guard so the chosen block can render.
      bdcResolveCheckoutGuard();
    }
    return isBundle;
  }
  // Creating main dom for location
  viewClassLocations(data) {
    const selectField = document.getElementById("location-select-field");
    //submit-class
    const submitClassPayment = document.getElementById("submit-class");
    const preRegistrationDiv = document.getElementById("pre_registration_btn");
    var $this = this;
    // Create an object to store class times by location
    const classTimesData = {};

    // Create option variable
    var locationOption = "";
    // initially blank the location option to fill dynamic value
    //selectField.innerHTML = "";

    // Process the API response
    let level = data[0];
    //data[0].forEach((level) => {
      level.location.forEach((location) => {
        //  create option element and add value and text in option
        locationOption = creEl("option");
        locationOption.valueOf = location.locationName
          .toLowerCase()
          .replace(/\s/g, "-");
        locationOption.value = location.locationName
          .toLowerCase()
          .replace(/\s/g, "-");
        locationOption.innerHTML = location.locationName;
        locationOption.setAttribute(
          "responseText",
          btoa(JSON.stringify(location))
        );
        // Append option in select list
        selectField.appendChild(locationOption);
        // Format the class timing as a combined string: "Day StartTime - EndTime"
        classTimesData[
          location.locationName.toLowerCase().replace(/\s/g, "-")
        ] = location.timing.map((timing) => {
          return {
            timing_text: `${timing.day} ${timing.startTime} - ${timing.endTime}`,
            classId: timing.classUniqueId,
            levelName: level.levelName,
            numberOfSpots: timing.numberOfSpots,
            leftSpots: timing.leftSpots,
            waitListLink:
              "https://form.jotform.com/231870526936160?classlevel=" +
              level.levelName +
              "&classlocation=" +
              location.locationName +
              "&classday=" +
              timing.day +
              "&classtime=" +
              timing.startTime +
              "&classspots=" +
              timing.leftSpots +
              "&memberId=" +
              this.webflowMemberId +
              "&classUniqueId=" +
              timing.classUniqueId +
              "&parentEmail=" +
              this.accountEmail,
          };
        });
      });
    //});

    const classTimesContainer = document.querySelector(
      ".class-times-grid-wrapper"
    );
    const classTimeDiv = document.getElementById("select-class-time-div");
    const paymentMethodsDiv = document.getElementById("payment-methods");

    // When the user selects a location, update the class times
    selectField.addEventListener("change", function () {
      $this.updateCheckOutData({ location: this.value })
      $this.updateClassTimes(
        this.value,
        classTimesData,
        classTimesContainer,
        classTimeDiv,
        paymentMethodsDiv
      );
    });

    classTimeDiv.classList.add("hide");
    paymentMethodsDiv.classList.add("hide");

    if (this.levelId == "customizedtrack") {
      $this.updateClassTimes(
        "none",
        classTimesData,
        classTimesContainer,
        classTimeDiv,
        paymentMethodsDiv
      );
      let locationForm = document.getElementById("email-form-2");
      let label = document.querySelector(".class-time");
      let joinWaitListEl = document.getElementById("join-waitlist-class");
      let heading = document.querySelector(
        ".node-title.margin-bottom-20.margin-top-0"
      );
      //select-class-time-div
      if($this.accountType != "student") {
        paymentMethodsDiv.classList.remove("hide");
      }else{
        paymentMethodsDiv.classList.add("hide");
      }
      locationForm.style.display = "none";
      if (label) {
        label.classList.add("class-time-with-brown-white-style");
      }
      if (joinWaitListEl) {
        joinWaitListEl.style.display = "none";
      }
      if (heading) {
        heading.style.display = "none";
      }
      if (selectField) {
        selectField.value = "none";
      }
      if (classTimeDiv) {
        classTimeDiv.style.display = "none";
      }
    }

    // add event listener when  trying to payment
    // submitClassPayment
    [preRegistrationDiv, submitClassPayment].forEach((element) => {
      element.addEventListener("click", async function (event) {
        event.preventDefault();
        submitClassPayment.style.pointerEvents = "none";

        let selectedOption = selectField.options[selectField.selectedIndex];
        let responseText = selectedOption.getAttribute("responseText");

        responseText = JSON.parse(atob(responseText));
        let timingTextElement = document.querySelector(
          ".class-time.class-time-with-brown-white-style"
        );
        let timingText = timingTextElement.innerHTML;
        let classId = timingTextElement.getAttribute("classId");
        let levelName = timingTextElement.getAttribute("levelName");


        let paymentTab = document.querySelector(
          ".payment-cards-tabs-menu a.w--current"
        );
        let paymentType =
          paymentTab.getAttribute("data-w-tab") == "Tab 1" ? "ach" : "card";
        let has_fee = paymentType == "card" ? true : false;
        await $this.initializeStripePayment(
          submitClassPayment,
          responseText,
          timingText,
          selectField,
          paymentType,
          has_fee,
          classId,
          levelName,
          preRegistrationDiv
        );
      });
    });
  }

  // Call API url with this method and response as a json
  async fetchData(endpoint, baseUrl) {
    var apiBaseUrl = this.baseUrl;
    if (baseUrl) {
      apiBaseUrl = baseUrl
    }
    try {
      const response = await bdcFetch(`${apiBaseUrl}${endpoint}`);
      if (!response.ok) {
        throw new Error("Network response was not ok");
      }
      const data = await response.json();

      return data;
    } catch (error) {
      console.error("Error fetching data:", error);
      throw error;
    }
  }

  // Read session slug from getCurrentYearAndSession (uses API `session` field as-is).
  async resolveUpsellSession() {
    var sessionPayload = await this.fetchData(
      "getCurrentYearAndSession",
      window.BDC_API.class
    );
    var sessionName =
      sessionPayload && sessionPayload.session
        ? String(sessionPayload.session).trim().toLowerCase()
        : "";
    if (!sessionName) {
      throw new Error("getCurrentYearAndSession returned no session field");
    }
    this.$currentSession = sessionName;
    this.$currentYearId =
      sessionPayload.classYearId != null ? sessionPayload.classYearId : "";
    console.log("Resolved upsell session from getCurrentYearAndSession:", sessionName, sessionPayload);
    return sessionName;
  }

  // "Loading...." inside #stripe-checkout-tab while getUpsellProgram is in flight.
  // .active_checkout_tab is display:block !important, so a normal display:none
  // cannot hide the checkout form. Override that and put the text at the top.
  showStripeCheckoutLoading() {
    var tab = document.getElementById("stripe-checkout-tab");
    if (!tab || tab.dataset.upsellLoading === "1") return;
    tab.dataset.upsellLoading = "1";
    tab.dataset.upsellLoadingPrevDisplay = tab.style.display || "";
    tab.style.setProperty("display", "block", "important");
    Array.from(tab.children).forEach(function (child) {
      child.dataset.prevDisplay = child.style.display || "";
      child.dataset.prevActive = child.classList.contains("active_checkout_tab") ? "1" : "0";
      child.classList.remove("active_checkout_tab");
      child.style.setProperty("display", "none", "important");
    });
    var loading = document.createElement("div");
    loading.id = "stripe-checkout-loading";
    loading.className = "active_checkout_tab";
    loading.textContent = "Loading....";
    loading.style.cssText = "display:block;padding:24px 16px;";
    tab.insertBefore(loading, tab.firstChild);
  }

  hideStripeCheckoutLoading() {
    var loading = document.getElementById("stripe-checkout-loading");
    if (loading) loading.remove();
    var tab = document.getElementById("stripe-checkout-tab");
    if (!tab || tab.dataset.upsellLoading !== "1") return;
    delete tab.dataset.upsellLoading;
    tab.style.removeProperty("display");
    if (tab.dataset.upsellLoadingPrevDisplay) {
      tab.style.display = tab.dataset.upsellLoadingPrevDisplay;
    }
    delete tab.dataset.upsellLoadingPrevDisplay;
    Array.from(tab.children).forEach(function (child) {
      if (!("prevDisplay" in child.dataset)) return;
      child.style.removeProperty("display");
      if (child.dataset.prevDisplay) {
        child.style.display = child.dataset.prevDisplay;
      }
      if (child.dataset.prevActive === "1") {
        child.classList.add("active_checkout_tab");
      }
      delete child.dataset.prevDisplay;
      delete child.dataset.prevActive;
    });
  }

  // Load upsells for the active session from getCurrentYearAndSession.session.
  async fetchCurrentSessionUpsellPrograms() {
    this.showStripeCheckoutLoading();
    try {
      var upsellSession = await this.resolveUpsellSession();
      var suppData = await this.fetchData(
        "getUpsellProgram?session=" + encodeURIComponent(upsellSession),
        this.typeEBaseUrl
      );
      return Array.isArray(suppData) ? suppData : [];
    } finally {
      this.hideStripeCheckoutLoading();
    }
  }

  // Checkout student dropdown API lives on the b4z5gqv2xj gateway (not typeFBaseUrl).
  getCheckoutStudentProfilesBaseUrl() {
    return window.BDC_API.reporting;
  }

  // Pre-registration going on: append isBundled=true for student profiles
  getCheckoutStudentProfilesEndpoint() {
    var endpoint = "getCheckoutStudentProfiles/" + this.webflowMemberId;
    if (this.$isBundlePreRegistration) {
      endpoint += "?isBundled=true";
    }
    return endpoint;
  }

  // The dropdown and the Choose Student cards both need this list. Share one
  // in-flight request so checkout does not call the API twice.
  loadCheckoutStudentProfiles() {
    if (this._checkoutStudentProfilesPromise) {
      return this._checkoutStudentProfilesPromise;
    }
    var $this = this;
    var auth = window.BDCAuth;
    // bdc-auth.js preloads the full list; the pre-registration filter always goes to the API
    var request = auth && auth.loadCheckoutProfiles && !this.$isBundlePreRegistration
      ? auth.loadCheckoutProfiles(this.webflowMemberId, function (fresh) {
          $this._checkoutStudentProfilesPromise = Promise.resolve($this.normalizeCheckoutStudentProfiles(fresh));
          $this.updateOldStudentList();
          $this.renderCheckoutStudentProfileCards();
        })
      : this.fetchData(
          this.getCheckoutStudentProfilesEndpoint(),
          this.getCheckoutStudentProfilesBaseUrl()
        );
    this._checkoutStudentProfilesPromise = request.then(function (response) {
      return $this.normalizeCheckoutStudentProfiles(response);
    }).catch(function (error) {
      $this._checkoutStudentProfilesPromise = null;
      throw error;
    });
    return this._checkoutStudentProfilesPromise;
  }

  // Normalize getCheckoutStudentProfiles payload; API has no parentEmail — use account email.
  normalizeCheckoutStudentProfiles(response) {
    var list = response;
    if (response && Array.isArray(response.data)) {
      list = response.data;
    } else if (response && Array.isArray(response.students)) {
      list = response.students;
    }
    if (!Array.isArray(list)) {
      return [];
    }
    var parentEmail = this.accountEmail || "";
    return list.map(function (item) {
      if (!item || !item.studentName) {
        return item;
      }
      return {
        ...item,
        studentEmail: item.studentEmail || "",
        studentGrade: item.studentGrade || item.grade || "",
        school: item.school || "",
        gender: item.gender || "",
        prevStudent: item.prevStudent || "",
        parentEmail: item.parentEmail || parentEmail,
      };
    });
  }
  // Setup back button for stripe back button and browser back button
  setUpBackButtonTab() {
    // Abandoned-cart resume already painted the student list; do not cover it again.
    var chooseStudentCard = document.getElementById("choose-student-card");
    var listAlreadyVisible = chooseStudentCard && chooseStudentCard.style.display !== "none" && !document.getElementById("bdc-checkout-guard");
    if (!listAlreadyVisible && this.spinner) {
      this.spinner.style.display = "block";
    }
    var query = window.location.search;
    var urlPar = new URLSearchParams(query);
    var returnType = urlPar.get("returnType");
    // Get local storage data for back button
    var checkoutJson = localStorage.getItem("checkOutData");

    if (checkoutJson != undefined) {
      var paymentData = JSON.parse(checkoutJson);
    } else {
      setTimeout(() => { this.spinner.style.display = "none"; }, 500);
      return;
    }
    if (paymentData.memberId !== this.webflowMemberId) {
      return;
    }

    // Always reset addon/brief selections on back-from-Stripe regardless of
    // checkout flow; BFCache can leave $selectedProgram/selectedBriefs in
    // memory and the bundle-purchase early return below would otherwise skip
    // cleanup, causing a stale brief/addon to reappear on the next click.
    var isBackFromStripe = this.checkBackButtonEvent();
    if (isBackFromStripe) {
      this._resetUpsellAndBriefSelections();
    }

    if (this.$isCheckoutFlow == "Bundle-Purchase" || this.levelId == 'worldschools') {
      setTimeout(() => { this.spinner.style.display = "none"; }, 500);
      return;
    }

    // check createdOn date for back button
    if (paymentData.createdOn == undefined) {
      setTimeout(() => { this.spinner.style.display = "none"; }, 500);
      return;
    }
    if (isBackFromStripe && checkoutJson != undefined) {
      var paymentData = JSON.parse(checkoutJson);

      var studentFirstName = document.getElementById("Student-First-Name");
      var studentLastName = document.getElementById("Student-Last-Name");
      var studentEmail = document.getElementById("Student-Email");
      var studentGrade = document.getElementById("Student-Grade");
      var studentSchool = document.getElementById("Student-School");
      var studentGender = document.getElementById("Student-Gender");
      var prevStudent = document.getElementById("prevStudent");
      var fort_lee_location = document.getElementById("fort_lee_location");
      var glen_rock_location = document.getElementById("glen_rock_location");
      // Update all local storage data
      studentEmail.value = paymentData.studentEmail;

      // id paymentData available fullname with key studentName then split first and last name

      if (paymentData.studentName) {
        const [firstName, lastName] = paymentData.studentName.split(" ");
        if (firstName && lastName) {
          studentFirstName.value = firstName;
          studentLastName.value = lastName;
        }
      }
      if (paymentData.firstName) {
        studentFirstName.value = paymentData.firstName;
      }
      if (paymentData.lastName) {
        studentLastName.value = paymentData.lastName;
      }

      if (paymentData.grade) {
        studentGrade.value = paymentData.grade;
      }

      if (paymentData.school) {
        studentSchool.value = paymentData.school;
      }

      if (paymentData.gender) {
        studentGender.value = paymentData.gender;
      }
      if (paymentData.prevStudent) {
        prevStudent.value = paymentData.prevStudent;
      } else {
        prevStudent.value = "No";
      }
      // Back from Stripe can restore a family student with prevStudent=No.
      this._resolvePrevStudentValue();

      // match studentEmail with allBundlePrograms studentEmail and assign match bundle program as a selectedBundleProgram 
      if (this.$allBundlePrograms.length > 0) {
        const matchedProgram = this.$allBundlePrograms.find(
          (program) => program.studentName.replace(" ", "").toLowerCase() === (paymentData.firstName.replace(" ", "").toLowerCase() + paymentData.lastName.replace(" ", "").toLowerCase())
        );
        if (matchedProgram) {
          this.$selectedBundleProgram = matchedProgram;
          this.$isCheckoutFlow = "Bundle-Purchase";
        } else {
          this.$selectedBundleProgram = null;
          this.$isCheckoutFlow = "Normal";
        }
      }

      if (!paymentData.checkoutData) {
        this.storeBasicData();
        this.AddStudentData();
        this.activeBreadCrumb("student-details");
        this.activateDiv("checkout_student_details");
        this.displayStudentInfo("none");
        this.displayTopicData("none")
      } else {
        this.activeBreadCrumb("student-details");
        this.activateDiv("checkout_student_details");
        this.displayStudentInfo("none");
        this.displayTopicData("none")
      }


      if (paymentData.checkoutData) {
        //this.$checkoutData = paymentData.checkoutData;
        // Will debug latter
        this.activeBreadCrumb("student-details");
        this.activateDiv("checkout_student_details");
        const selectField = document.getElementById("location-select-field");
        // Set the selected location in the dropdown
        if (paymentData.location) {
          // check select field values is present in the select field
          if (Array.from(selectField.options).some(option => option.value === paymentData.location)) {
            selectField.value = paymentData.location;
            // trigger change event to update class times
            selectField.dispatchEvent(new Event("change"));
          }
        }
      }
      if (!paymentData.isPreviousStudent) {
        this.$isPrevStudent = paymentData.isPreviousStudent;
        this.checkUncheckOldStudentCheckBox(paymentData.isPreviousStudent, this);
      }
      // if (paymentData.upsellProgramIds && paymentData.upsellProgramIds.length > 0) {
      //   let addToCartBtn = document.getElementById("add-to-cart");
      //   if (addToCartBtn) {
      //     addToCartBtn.click();
      //   }
      // }
      this.createBundlePrograms(this.$allSuppData);
      this.resetSubmitClassButtons();
    } else {
      // removed local storage when checkout page rendar direct without back button
      localStorage.removeItem("checkOutData");
    }
    setTimeout(() => { this.spinner.style.display = "none"; }, 500);
  }
  resetSubmitClassButtons() {
    var submitClassPayment = document.getElementById("submit-class");
    var preRegistrationDiv = document.getElementById("pre_registration_btn");
    [submitClassPayment, preRegistrationDiv].forEach((btn) => {
      if (!btn) return;
      if (!btn.dataset.defaultText) {
        btn.dataset.defaultText = btn.innerHTML;
      }
      btn.style.pointerEvents = "auto";
      btn.disabled = false;
      btn.innerHTML = btn.dataset.defaultText;
    });
  }
  attachChromeBackRestoreHandler() {
    var $this = this;
    window.addEventListener("pageshow", function (event) {
      var urlPar = new URLSearchParams(window.location.search);
      var returnType = urlPar.get("returnType");
      var ibackbutton = document.getElementById("backbuttonstate");
      var hasBrowserBackMarker = !!(ibackbutton && ibackbutton.value == 1);
      var navEntries = performance.getEntriesByType("navigation");
      var isHistoryNav =
        navEntries &&
        navEntries.length > 0 &&
        navEntries[0].type === "back_forward";

      // Chrome/BFCache restore can drop query params; re-attach returnType when back marker exists.
      if (!returnType && hasBrowserBackMarker && (event.persisted || isHistoryNav) && window.history && window.history.replaceState) {
        urlPar.set("returnType", "back");
        var newQuery = urlPar.toString();
        var newUrl = window.location.pathname + (newQuery ? ("?" + newQuery) : "") + window.location.hash;
        window.history.replaceState({}, "", newUrl);
      }

      // First load of ?returnType=back is already restored by renderCheckoutData.
      var isRestoreNav = !!(event.persisted || isHistoryNav);
      if (isRestoreNav && (returnType === "back" || hasBrowserBackMarker)) {
        setTimeout(function () {
          $this.setUpBackButtonTab();
          $this.resetSubmitClassButtons();
        }, 200);
      }
    });
  }
  // update Addon program based on local storage data
  updateBundleProgram(paymentData) {
    if (paymentData.selectedProgram && paymentData.suppPro.length > 0) {
      this.updateSupplementaryProgramData(paymentData.suppPro);
      //this.$selectedProgram = paymentData.selectedProgram;
      this.displaySelectedSuppProgram(paymentData.upsellProgramIds);
      if (paymentData.selectedProgram.length > 0) {
        this.hideShowNewStudentFee("none");
        this.$selectedProgram.forEach((program) => {
          this.updateAmount(program.amount);
        });
      } else {
        this.hideShowNewStudentFee("grid");
      }

      // checked and unchecked all elements based on data-upsell-program-id
      setTimeout(() => {
        const allCheckboxes = document.querySelectorAll("[programDetailId]");
        allCheckboxes.forEach((checkbox) => {
          if (paymentData.upsellProgramIds.includes(parseInt(checkbox.getAttribute("programDetailId")))) {
            checkbox.checked = true;
          }
        });
      }, 1000);
      this.disableEnableBuyNowButton();

    }
  }
  // store basic student form data in local storage
  storeBasicData() {
    var studentFirstName = document.getElementById("Student-First-Name");
    var studentLastName = document.getElementById("Student-Last-Name");
    var studentEmail = document.getElementById("Student-Email");
    var studentGrade = document.getElementById("Student-Grade");
    var studentSchool = document.getElementById("Student-School");
    var studentGender = document.getElementById("Student-Gender");
    var studentName = document.getElementById("studentName");
    //save data in local storage
    var data = {
      studentEmail: studentEmail.value,
      firstName: studentFirstName.value,
      lastName: studentLastName.value,
      grade: studentGrade.value,
      school: studentSchool.value,
      gender: studentGender.value,
      prevStudent: this._resolvePrevStudentValue(),
    };
    this.checkOldStudent(
      studentEmail.value,
      studentFirstName.value,
      studentLastName.value
    );
    // match studentEmail with allBundlePrograms studentEmail and assign match bundle program as a selectedBundleProgram
    if (this.$allBundlePrograms.length > 0) {
      // remove whitespace and convert to lowercase before compare
      const matchedProgram = this.$allBundlePrograms.find(
        (program) => program.studentName.replace(" ", "").toLowerCase() === (studentFirstName.value.replace(" ", "").toLowerCase() + studentLastName.value.replace(" ", "").toLowerCase())
      );
      if (matchedProgram) {
        this.$selectedBundleProgram = matchedProgram;
        this.$isCheckoutFlow = "Bundle-Purchase";
      }
    }
    studentName.innerHTML = studentFirstName.value + ' ' + studentLastName.value;
    localStorage.setItem("checkOutBasicData", JSON.stringify(data));
  }
  // check old student records
  checkOldStudent(sEmail, sFirstName, sLastName) {
    return new Promise((resolve, reject) => {
      var data = {
        email: this.accountEmail,
        studentEmail: sEmail,
        firstName: sFirstName,
        lastName: sLastName,
      };
      //return;
      var $this = this;
      bdcFetch(`${window.BDC_API.reporting}checkPreviousStudent`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data)
      }).then(function (response) {
        if (response.status == 200) {
          return response.json().then(function (responseText) {
            let isPreviousStudent = responseText.isPreviousStudent;
            $this.$isPrevStudent = responseText.isPreviousStudent
            $this.checkUncheckOldStudentCheckBox(isPreviousStudent, $this);
            resolve(isPreviousStudent);
          });
        } else {
          reject(response.status);
        }
      });
    });
  }
  // formatting price in comma based value

  numberWithCommas(x) {
    var num = parseFloat(String(x).replace(/,/g, ""));
    if (isNaN(num)) {
      return "0";
    }
    var rounded = Math.round(num * 100) / 100;
    var value = Number.isInteger(rounded)
      ? String(rounded)
      : rounded.toFixed(2).replace(/0+$/, "").replace(/\.$/, "");
    var parts = value.split(".");
    parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ",");
    return parts.join(".");
  }

  // trim to 2 decimal places without rounding
  trimToTwoDecimals(x) {
    const num = parseFloat(x);
    return Math.floor(num * 100) / 100;
  }
  checkUncheckOldStudentCheckBox(isPreviousStudent, $this) {
    const prevStudentCheckBox = document.getElementsByClassName(
      "prev_student_checkbox"
    );
    // if(isPreviousStudent){
    //   return;
    // }
    let total_price = document.getElementsByClassName("total_price");
    const totalAmount = parseFloat(
      total_price[0].innerHTML.replace(/,/g, "").replace(/\$/g, "")
    );

    var $this = this;
    for (let i = 0; i < prevStudentCheckBox.length; i++) {
      if (!isPreviousStudent) {
        if (!prevStudentCheckBox[i].checked) {
          prevStudentCheckBox[i].click();
          $this.$isPrevStudent = true;
        }
      } else {
        if (prevStudentCheckBox[i].checked) {
          prevStudentCheckBox[i].click();
        }
      }

    }
  }
  eventUpdateTotalAmountPrice() {
    let prevStudentCheckBox = document.getElementsByClassName(
      "prev_student_checkbox"
    );
    let total_price = document.getElementsByClassName("total_price");
    let totalAmount = parseFloat(
      total_price[0].innerHTML.replace(/,/g, "").replace(/\$/g, "")
    );
    var $this = this;
    for (let i = 0; i < prevStudentCheckBox.length; i++) {
      prevStudentCheckBox[i].addEventListener("change", function (ele) {
        if (prevStudentCheckBox[i].checked) {
          $this.$isPrevStudent = true;
          // Rate sheet drives the row once loaded; otherwise the Webflow tuition as before
          if (!bdcRenderTuitionPrice(true)) {
            for (let j = 0; j < total_price.length; j++) {
              total_price[j].innerHTML =
                "$" + $this.numberWithCommas(totalAmount + 100);
            }
          }
          prevStudentCheckBox[i].setAttribute("checked", true);
        } else {
          $this.$isPrevStudent = false;
          if (!bdcRenderTuitionPrice(false)) {
            for (let j = 0; j < total_price.length; j++) {
              total_price[j].innerHTML =
                "$" + $this.numberWithCommas(totalAmount);
            }
          }
          prevStudentCheckBox[i].removeAttribute("checked");
        }
      });
    }
  }
  // Get waitlist alert message
  getAlertMessage(timeData) {
    var numberOfSpots = timeData.numberOfSpots;
    var leftSpots = timeData.leftSpots;
    var message = "";
    var leftSpotsPercentage = (100 * leftSpots) / numberOfSpots;
    if (leftSpotsPercentage <= 0) {
      message = {};
      message.type = "waitlist";
      message.class = "yellow-info-text";
      message.message = "Seats are full you can fill the wait list forms below";
    } else if (leftSpotsPercentage <= 25) {
      message = {};
      message.type = "filling_fast";
      message.class = "brown-info-text";
      message.message =
        "Hurry! Register now. Seats filling up fast! Only <b>" +
        leftSpots + (parseInt(leftSpots) > 1 ? " spots" : " spot") +
        " left</b>";
    }
    return message;
  }
  /**
   * initialize Lightbox and rerender accordion after close the lightbox
   */
  initiateLightbox() {
    var $this = this;
    [].forEach.call(
      document.getElementsByClassName("iframe-lightbox-link"),
      function (el) {
        el.lightbox = new IframeLightbox(el, {
          onClosed: function () {
            var spinner = document.getElementById("half-circle-spinner");
            spinner.style.display = "block";
            setTimeout(function () {
              new classDetails(
                api,
                $this.webflowMemberId,
                $this.accountEmail,
                $this.levelId
              );
            }, 500);
          },
          scrolling: true,
        });
      }
    );
  }
  // Add Custom tooltip
  initializeToolTips() {
    const elements = [...document.querySelectorAll("[tip]")];
    var i = 0;
    for (const el of elements) {
      //console.log('el', el)
      const tip = document.createElement("div");
      tip.innerHTML = "";
      tip.classList.add("tooltip");
      tip.textContent = el.getAttribute("tip");
      const x = el.hasAttribute("tip-left") ? "calc(-100% - 5px)" : "16px";
      const y = el.hasAttribute("tip-top") ? "-100%" : "0";
      tip.style.transform = `translate(${x}, ${y})`;
      el.appendChild(tip);
      el.onpointermove = (e) => {
        if (e.target !== e.currentTarget) return;

        const rect = tip.getBoundingClientRect();
        const rectWidth = rect.width + 16;
        const vWidth = window.innerWidth - rectWidth;
        const rectX = el.hasAttribute("tip-left")
          ? e.clientX - rectWidth
          : e.clientX + rectWidth;
        const minX = el.hasAttribute("tip-left") ? 0 : rectX;
        const maxX = el.hasAttribute("tip-left") ? vWidth : window.innerWidth;
        const x = rectX < minX ? rectWidth : rectX > maxX ? vWidth : e.clientX;
        tip.style.left = `${x}px`;
        tip.style.top = `${e.clientY}px`;
      };
    }
    this.eventUpdateTotalAmountPrice();
  }
  // update basic student form data from local storage
  updateBasicData(old_student = false) {
    var checkoutJson = localStorage.getItem("checkOutBasicData");
    if (checkoutJson != undefined) {
      var paymentData = JSON.parse(checkoutJson);
      var studentFirstName = document.getElementById("Student-First-Name");
      var studentLastName = document.getElementById("Student-Last-Name");
      var studentEmail = document.getElementById("Student-Email");
      var studentGrade = document.getElementById("Student-Grade");
      var studentSchool = document.getElementById("Student-School");
      var studentGender = document.getElementById("Student-Gender");
      var prevStudent = document.getElementById("prevStudent");


      studentEmail.value = paymentData.studentEmail;

      if (paymentData.studentName) {
        const [firstName, lastName] = paymentData.studentName.split(" ");
        if (firstName && lastName) {
          studentFirstName.value = firstName;
          studentLastName.value = lastName;
        }
      }

      if (paymentData.firstName) {
        studentFirstName.value = paymentData.firstName;
      }

      if (paymentData.lastName) {
        studentLastName.value = paymentData.lastName;
      }

      if (paymentData.grade) {
        var wantGrade = String(paymentData.grade).trim().toLowerCase();
        var matchedGrade = Array.prototype.find.call(
          studentGrade.options,
          function (opt) { return opt.value.trim().toLowerCase() === wantGrade; }
        );
        if (matchedGrade) {
          studentGrade.value = matchedGrade.value;
        }
      }

      if (paymentData.school) {
        studentSchool.value = paymentData.school;
      }

      if (paymentData.gender) {
        studentGender.value = paymentData.gender;
      }
      if (old_student) {
        prevStudent.value = "Yes";
        this._editingExistingStudent = true;
      } else {
        prevStudent.value = paymentData.prevStudent;
        // Restored first-time checkout still has prevStudent=No after that student was created.
        this._resolvePrevStudentValue();
      }
    }
  }
  // Managing next and previous button
  addEventForPrevNaxt() {
    var next_page_1 = document.getElementById("next_page_1");
    var prev_page_1 = document.getElementById("prev_page_1");
    var pflabs_prev_page_1 = document.getElementById("pflabs_prev_page_1");
    const selectField = document.getElementById("location-select-field");
    const viewClassesAndLocationsButton = document.getElementById("view-classes-and-locations-button");

    var $this = this;
    var form = $("#checkout-form");
    next_page_1.addEventListener("click", async function (event) {
      event.preventDefault();
      var next_page_1_original_text = next_page_1.innerHTML;
      // check bundle purchase flow
      $this.checkBundlePurchaseFlow();
      $this.updateDepositePriceForBundle();
      // existing-students required if this.$isCheckoutFlow is Bundle-Purchase
      let existingStudents = document.getElementById("existing-students");
      var studentEmail = document.getElementById("Student-Email");

      $this.createBundlePrograms($this.$allSuppData);
      var totalAmountInput = document.getElementById("totalAmount");
      $this.updateAmount(totalAmountInput.value)

      if ($this.$selectedProgram.length > 0) {
        // Get local storage data for back button
        var checkoutJson = localStorage.getItem("checkOutData");
        if (checkoutJson != undefined) {
          var paymentData = JSON.parse(checkoutJson);
          // update bundle program based on local storage data
          $this.updateBundleProgram(paymentData);
        }
      }

      let existingStudentLabel = document.querySelector("label[for='existing-students']");
      if (existingStudentLabel && existingStudentLabel.innerText == "Select Student Info") {
        if (existingStudents) {
          existingStudents.setAttribute("required", "true");
        }
      } else {
        if (existingStudents) {
          existingStudents.removeAttribute("required");
        }
      }

      if (studentEmail) {
        validateEmailInput(studentEmail);
        if (!studentEmail.checkValidity()) {
          studentEmail.reportValidity();
          return;
        }
      }

      if (form.valid()) {
        var eligible = true;

        $this.storeBasicData();
        // Block advancing to the next section until createCheckoutId actually
        // resolves; on failure (e.g. STUDENT_EMAIL_IS_PARENT) the warning
        // banner is shown and the user stays on this step.
        next_page_1.innerHTML = "Processing...";
        next_page_1.style.pointerEvents = "none";
        var studentDataSaved = await $this.AddStudentData();
        next_page_1.innerHTML = next_page_1_original_text;
        next_page_1.style.pointerEvents = "auto";
        if (!studentDataSaved) {
          return;
        }
        // Check if student is already enrolled this semester
        await $this.checkStudentEnrolled();

        if ($this.levelId == 'worldschools') {
          eligible = false;
        }
        if (eligible) {
          $this.showSemesterBundleModal();
          // Show enrolled warning now if upsell modal did not open
          $this._tryShowAlreadyEnrolledIfUpsellSkipped();

          // trigger change event to update class times, Removed world school condition
          if ($this.levelId != 'customizedtrack') {
            selectField.value = "";
            selectField.dispatchEvent(new Event("change"));
          }
          $this.activeBreadCrumb("select-class");
          $this.activateDiv("class-selection-container");
          $this.displayStudentInfo("block");
          $this.displayTopicData("block")
        } else {
          $this.activateDiv('pf_labs_error_message');
        }

      }
    });
    viewClassesAndLocationsButton.addEventListener("click", function () {
      $this.activeBreadCrumb("select-class");
      $this.activateDiv("class-selection-container");
      $this.displayStudentInfo("none");
      $this.displayTopicData("none")
      const paymentGatewayBanner = document.querySelectorAll(".payment-gateway-banner");
      paymentGatewayBanner.forEach(banner => {
        banner.style.display = "none";
      });
    });
    prev_page_1.addEventListener("click", function () {
      if($this.accountType != "student") {
        $this.activeBreadCrumb("student-details");
        $this.activateDiv("checkout_student_details");
        $this.displayStudentInfo("none");
        $this.displayTopicData("none")
      }else{
        $this.activateDiv("login-parent-account-div");
        $this.displayStudentInfo("none");
        $this.displayTopicData("none")
      }
    });

    let editStudentEl = document.querySelectorAll("[data-student-info='edit']")
    if (editStudentEl.length > 0) {
      editStudentEl.forEach(editBtn => {
        editBtn.addEventListener("click", function () {
          // click on edit button reinitialize payment tab
          $this.activeBreadCrumb("student-details");
          $this.activateDiv("checkout_student_details");
          $this.displayStudentInfo("none");
          $this.displayTopicData("none")
        })
      })
    }

    pflabs_prev_page_1.addEventListener('click', function () {
      $this.activeBreadCrumb("student-details");
      $this.activateDiv("checkout_student_details");
      $this.displayStudentInfo("none");
      $this.displayTopicData("none")
    })

    // Coupon code event
    //Coupon code variable
    var coupon_code_button = document.getElementById('coupon_code_button');
    var coupon_2f_code = document.getElementById('coupon_2f_code');
    var code2fErrorMsg = document.getElementById('code-2f-error-msg');
    //Added event for validate 2F coupon code
    coupon_code_button.addEventListener('click', function (event) {
      event.preventDefault();
      if (coupon_2f_code.value == '') {
        code2fErrorMsg.style.display = 'block';
        code2fErrorMsg.innerHTML = 'Please insert coupon code';
      } else if (coupon_2f_code.value != 'qp4wM1hDXZ') {
        code2fErrorMsg.style.display = 'block';
        code2fErrorMsg.innerHTML = 'The code you entered is invalid. Please enter a different code.';
      } else {
        code2fErrorMsg.style.display = 'none';
        $this.showSemesterBundleModal();
        // selectField.value = "";
        // // trigger change event to update class times
        // selectField.dispatchEvent(new Event("change"));
        $this.activeBreadCrumb("select-class");
        $this.activateDiv("class-selection-container");
        $this.displayStudentInfo("block");
        $this.displayTopicData("block");
      }
    })
  }
  // Hide and show tab for program selection, student info and checkout payment
  activateDiv(divId) {
    var divIds = ["checkout_student_details", "pf_labs_error_message", "class-selection-container", "login-parent-account-div"];
    // Remove the active class from all div elements
    divIds.forEach((id) =>
      document.getElementById(id).classList.remove("active_checkout_tab")
    );
    // Add the active class to the div with the specified id
    document.getElementById(divId).classList.add("active_checkout_tab");
  }
  
  // get data from api and pass the data to classLocation class
  async renderCheckoutData(memberId) {
    try {
      this.spinner.style.display = "block";
      // Modal No thanks events
      this.noThanksEvent();
      // Wire and hide already-enrolled modal on page load
      this.bindAlreadyEnrolledModalEvents();
      this.closeAlreadyEnrolledModal();
      // Handle previous and next button
      this.addEventForPrevNaxt();
      // New Code Added
      if(this.accountType == "student") {
        this.activateDiv("login-parent-account-div");
      }else{
        this.activateDiv("checkout_student_details");
      }
      
      // Update basic data
      this.updateBasicData();

      const data = await this.fetchData(
        "getClassDetails?levelId=" +
        this.levelId +
        "&memberId=" +
        this.webflowMemberId
      );
      this.viewClassLocations(data);
      try {
        // Session comes from getCurrentYearAndSession.session (e.g. winter/fall/summer)
        var suppData = await this.fetchCurrentSessionUpsellPrograms();
        this.$allSuppData = suppData;
        // Check if there are any upsell programs
        var academicSuppData = suppData.find((item) => {
          return item.sessionId !== 2;
        });
        //this.$suppPro = academicSuppData ? academicSuppData.upsellPrograms : [];
        this.updateSupplementaryProgramData(academicSuppData ? academicSuppData.upsellPrograms : [])
        //this.updateAddonProgram();
        // Onload render bundle programs
        this.createBundlePrograms(suppData);
      } catch (upsellError) {
        console.error("Error fetching getUpsellProgram:", upsellError);
        this.hideUpsellModalAndData();
      }
      // Setup back button for browser and stripe checkout page
      this.setUpBackButtonTab();
      this.resetSubmitClassButtons();
      this.attachChromeBackRestoreHandler();

      this.spinner.style.display = "none";

    } catch (error) {
      this.spinner.style.display = "none";
      console.error("Error rendering random number:", error);
    }
  }
  getSelectedBundleProgram() {
    // added code for up-sell program
    var suppProIdE = document.getElementById("suppProIds");
    let upsellProgramIds =
      JSON.parse(suppProIdE.value).length > 0
        ? JSON.parse(suppProIdE.value).map(Number)
        : [];
    // Remove core program id from upsellProgramIds if present
    if (this.$coreData && this.$coreData.upsellProgramId) {
      upsellProgramIds = upsellProgramIds.filter(
        id => id !== this.$coreData.upsellProgramId
      );
    }
    upsellProgramIds = [...new Set(upsellProgramIds)];
    return upsellProgramIds;
  }
  // API call for stripe checkout URL
  async initializeStripePayment(
    locationActionLink,
    responseText,
    timingText,
    selectBox,
    type,
    has_fee,
    classId,
    levelName,
    preRegistrationDiv = null
  ) {

    var upsellProgramIds = this.getSelectedBundleProgram();
    // Skip credit modal for Bundle-Purchase when upsells or briefs are not selected (credit not applied)
    var skipCreditChoice = this.$isCheckoutFlow === "Bundle-Purchase" &&
      (upsellProgramIds.length == 0 && this.selectedBriefs.length == 0);
    var applyCredit = skipCreditChoice
      ? false
      : await Utils.waitForCreditApplicationChoice(this.webflowMemberId);

    // applyCredit is now set: true if "apply" was clicked, false if "no" was clicked
    console.log("Apply credit:", applyCredit);

    var label;
    if (responseText.locationName != "None") {
      label =
        responseText.locationName + " | " + levelName + " | " + timingText;
    } else {
      // label = this.levelId == "worldschools" ? "World Schools" : "Customized Track";
      label = "Customized Track";
    }

    var iBackButton = document.getElementById("backbuttonstate");

    //Payment button
    //console.log('event', locationActionLink)
    if (locationActionLink && !locationActionLink.dataset.defaultText) {
      locationActionLink.dataset.defaultText = locationActionLink.innerHTML;
    }
    if (preRegistrationDiv && !preRegistrationDiv.dataset.defaultText) {
      preRegistrationDiv.dataset.defaultText = preRegistrationDiv.innerHTML;
    }
    locationActionLink.innerHTML = "Processing...";
    locationActionLink.disabled = true;
    locationActionLink.style.pointerEvents = "none";
    preRegistrationDiv.innerHTML = "Processing...";
    preRegistrationDiv.disabled = true;
    preRegistrationDiv.style.pointerEvents = "none";
    // Prod = bergendebate.com, staging = webflow.io — pick from current page
    var SITE_HOST = window.location.origin;
    var cancelUrl = new URL(window.location.href);
    //console.log(window.location.href)
    cancelUrl.searchParams.set("returnType", "back");
    //console.log(cancelUrl)
    var checkOutLocalData = localStorage.getItem("checkOutData");
    if (checkOutLocalData == undefined) {
      this.resetSubmitClassButtons();
      return;
    }
    checkOutLocalData = JSON.parse(checkOutLocalData);
    var finalPrice = this.amount * 100;
    if (this.$selectedProgram.length > 0) {
      finalPrice = this.$coreData.amount * 100;
    }
    var data = {
      checkoutId: checkOutLocalData.checkoutData.checkoutId,
      label: label,
      classUniqueId: classId,
      location: selectBox.value,
      memberId: this.webflowMemberId,
      //added id for up-sell program
      upsellProgramIds: upsellProgramIds,
      has_fee: has_fee,
      source: "cart_page",
      amount: finalPrice,
      applyCredit: applyCredit,
      // Stripe success lands on this host's payment-confirmation page
      successUrl: encodeURI(
        SITE_HOST +
        "/payment-confirmation?type=Academic&programName=" +
        label +
        "&pType=" +
        type
      ),
      // Cancel returns to this page; local file:// falls back to confirmation
      cancelUrl: cancelUrl.href.includes("file:///")
        ? SITE_HOST + "/payment-confirmation"
        : cancelUrl.href,
    };

    if (this.$isCheckoutFlow == "Bundle-Purchase") {
      data.paymentId = this.$selectedBundleProgram.paymentId;
      data.isPreRegistration = true;
      data.classUniqueId = classId;
    }
    if (this.$isCheckoutFlow == "Bundle-Purchase" && (upsellProgramIds.length > 0 || this.selectedBriefs.length > 0)) {
      // Add Briefs data if selected
      if (this.selectedBriefs.length > 0) {
        data.topics = this.selectedBriefs.map(brief => ({
          topicId: brief.topicId,
          version: brief.version === 'full' ? 'full_version' : 'light_version'
        }))
      }
      this.initSupplementaryPayment(data, type);
    } else {
      // Add Briefs data if selected
      if (this.selectedBriefs.length > 0) {
        data.topics = this.selectedBriefs.map(brief => ({
          topicId: brief.topicId,
          version: brief.version === 'full' ? 'full_version' : 'light_version'
        }))
      }

      //console.log('Data !!!!!', data)
      //return;
      var $this = this;
      bdcFetch(`${window.BDC_API.paymentCheckout}checkoutUrlForStandard`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data)
      }).then(function (response) { return response.json(); }).then(function (responseText) {
        //console.log('responseText', responseText)
        if (responseText.success) {
          $this.$checkoutData = responseText;

          //Storing data in local storage
          //data = [...checkOutLocalData, ...data]
          data.checkoutId = responseText;
          //localStorage.setItem("checkOutData", JSON.stringify(data));

          $this.updateCheckOutData(data)

          iBackButton.value = "1";
          //window.location.href = responseText.cardUrl;
          if (type == "card") {
            window.location.href = responseText.cardUrl;
          } else {
            window.location.href = responseText.achUrl;
          }
        } else {
          window.location.href = 'https://www.bergendebate.com/portal/dashboard';
        }
      });
    }
  }

  initSupplementaryPayment(data, type) {
    // Create the POST request
    bdcFetch(`${window.BDC_API.paymentCheckout}checkoutUrlForUpsellProgram`, {
      method: "POST", // Specify the method
      headers: {
        "Content-Type": "application/json", // Specify the content type
      },
      body: JSON.stringify(data), // Convert the data to a JSON string
    })
      .then((response) => {
        if (!response.ok) {
          // Handle the error response
          throw new Error("Network response was not ok " + response.statusText);
        }
        return response.json(); // Parse the JSON from the response
      })
      .then((data) => {
        if (data.success) {
          if (type == "card") {
            window.location.href = data.cardUrl;
          } else {
            window.location.href = data.achUrl;
          }
        }
      })
      .catch((error) => {
        console.error("There was a problem with the fetch operation:", error); // Handle errors
      });
  }
  updateClassTimes(
    selectedLocation,
    classTimesData,
    classTimesContainer,
    classTimeDiv,
    paymentMethodsDiv
  ) {
    let joinWaitListEl = document.getElementById("join-waitlist-class");
    const submitClassPayment = document.getElementById("submit-class");
    var $this = this;
    let pre_registration_btn = document.querySelector('[data-checkout="pre-registration-btn"]');
    pre_registration_btn.classList.add("hide");
    classTimesContainer.innerHTML = ""; // Clear previous times
    paymentMethodsDiv.classList.add("hide"); // Hide payment methods initially

    if (!selectedLocation || !classTimesData[selectedLocation]) {
      classTimeDiv.classList.add("hide");
      return;
    }

    classTimeDiv.classList.remove("hide");

    // Create labels for each timing and add them to the classTimesContainer
    classTimesData[selectedLocation].forEach((time) => {
      const label = document.createElement("label");
      label.className = "form-label class-time"; // Initially gray
      label.textContent = time.timing_text;
      label.setAttribute("classId", time.classId);
      label.setAttribute("levelName", time.levelName);

      // Click event to make the selected time red and show payment methods
      label.addEventListener("click", function () {
        document
          .querySelectorAll(".class-times-grid-wrapper .form-label")
          .forEach((lbl) =>
            lbl.classList.remove("class-time-with-brown-white-style")
          ); // Remove red from others

        label.classList.add("class-time-with-brown-white-style"); // Make selected red
        $this.updateCheckOutData({
          timingText: time.timing_text,
          levelName: time.levelName,
          classUniqueId: time.classId
        });
        // Hide payment methods if account type is student
        if ($this.accountType === "student") {
          paymentMethodsDiv.classList.add("hide");
        } else if ($this.$isCheckoutFlow == "Bundle-Purchase") {
          pre_registration_btn.classList.remove("hide");
          pre_registration_btn.style.display = "";
          submitClassPayment.style.display = "none";
          // Hide payment methods for bundle purchase and not as supplementary program
          var upsellProgramIds = $this.getSelectedBundleProgram();
          if (upsellProgramIds.length == 0 && $this.selectedBriefs.length == 0) {
            paymentMethodsDiv.classList.add("hide");
          } else {
            paymentMethodsDiv.classList.remove("hide");
          }
          // Swap to Pay Now (#submit-class) if the bundle is already added
          // (e.g. after back navigation restore).
          $this._syncBundlePurchaseCheckoutButton(
            $this._isBundleFullyAdded()
          );
        } else {
          paymentMethodsDiv.classList.remove("hide");
        }

        let timingTextElement = document.querySelector(
          ".class-time.class-time-with-brown-white-style"
        );
        let actionType = timingTextElement.getAttribute("action-type");
        let payment_option = document.querySelector('.payment_option')
        if (actionType == "waitlist") {
          // Hide payment methods if account type is student
          if ($this.accountType === "student") {
            paymentMethodsDiv.classList.add("hide");
          } else {
            paymentMethodsDiv.classList.remove("hide");
          }
          pre_registration_btn.classList.add("hide");
          payment_option.classList.add("hide"); // Show payment methods
        } else {
          payment_option.classList.remove("hide");
        }
        // hide and show join wait list link



        let waitLink = timingTextElement.getAttribute("wait-link");
        //wait-link
        if (actionType == "waitlist") {
          joinWaitListEl.href = waitLink;
          joinWaitListEl.style.display = "block";
          submitClassPayment.style.display = "none";
        } else {
          joinWaitListEl.style.display = "none";
          if ($this.$isCheckoutFlow != "Bundle-Purchase") {
            submitClassPayment.style.display = "block";
          }
        }
      });

      // Hover effect: Add yellow border on hover
      label.addEventListener("mouseenter", function () {
        if (!label.classList.contains("class-time-with-brown-white-style")) {
          label.classList.add("class-time-with-yellow-border");
        }
      });

      // Remove yellow border when mouse leaves
      label.addEventListener("mouseleave", function () {
        label.classList.remove("class-time-with-yellow-border");
      });
      // info Message

      var alertMessage = this.getAlertMessage(time);

      label.setAttribute("action-type", "");
      if (alertMessage) {
        let classTimeWrapper = creEl("div", "class-time-flex-wrapper");
        var alertClass = alertMessage.class;
        let infoWrapper = creEl("div", "class-info-text-flex-wrapper");
        let infoDiv = creEl("div", alertClass);
        infoDiv.innerHTML = alertMessage.message;
        infoWrapper.appendChild(infoDiv);
        classTimeWrapper.prepend(label, infoWrapper);
        classTimesContainer.prepend(classTimeWrapper);
        label.setAttribute("action-type", alertMessage.type);
        if (alertMessage.type == "waitlist") {
          label.setAttribute("wait-link", time.waitListLink);
        }
      } else {
        classTimesContainer.prepend(label);
      }
    });
  }

  // Deepest element that actually holds the message text, so we only touch
  // the text node and leave icons/other markup inside the banner untouched.
  _findWarningTextTarget(el) {
    for (var i = 0; i < el.children.length; i++) {
      var child = el.children[i];
      if (child.textContent && child.textContent.trim()) {
        return this._findWarningTextTarget(child);
      }
    }
    return el;
  }
  // Shows the shared checkout warning banner (e.g. STUDENT_EMAIL_IS_PARENT).
  // Clones the original Webflow-styled node so its markup/classes stay
  // untouched, only swapping in the API message text on the clone.
  showWarningMessage(message) {
    var currentEl = document.querySelector(".warning-message-wapper");
    if (!currentEl) {
      return;
    }
    if (!this._warningTemplate) {
      this._warningTemplate = currentEl.cloneNode(true);
    }
    var clone = this._warningTemplate.cloneNode(true);
    this._findWarningTextTarget(clone).textContent = message;
    currentEl.parentNode.replaceChild(clone, currentEl);
    clone.style.display = "flex";
  }
  hideWarningMessage() {
    var warningEl = document.querySelector(".warning-message-wapper");
    if (!warningEl) {
      return;
    }
    warningEl.style.display = "none";
  }
  _savedCheckoutStudentProfiles() {
    if (Array.isArray(this._checkoutStudentProfiles) && this._checkoutStudentProfiles.length) {
      return this._checkoutStudentProfiles;
    }
    var selectBox = document.getElementById("existing-students");
    if (selectBox && Array.isArray(selectBox._filterData)) {
      return selectBox._filterData;
    }
    return [];
  }
  _studentEmailMatchesSavedProfile(email) {
    var want = String(email || "").trim().toLowerCase();
    if (!want) return false;
    return this._savedCheckoutStudentProfiles().some(function (profile) {
      return String((profile && (profile.studentEmail || profile.email)) || "").trim().toLowerCase() === want;
    });
  }
  _markRestoredFamilyStudent() {
    var emailEl = document.getElementById("Student-Email");
    if (!emailEl || !this._studentEmailMatchesSavedProfile(emailEl.value)) {
      return;
    }
    // Page-load restore can refill a student already in the family with prevStudent=No.
    this._editingExistingStudent = true;
    var prevStudent = document.getElementById("prevStudent");
    if (prevStudent) prevStudent.value = "Yes";
  }
  // prevStudent must be Yes when the email already belongs to this family, or createCheckoutId 400s.
  _resolvePrevStudentValue() {
    var prevStudent = document.getElementById("prevStudent");
    var raw = prevStudent && prevStudent.value != null ? String(prevStudent.value).trim() : "";
    var emailEl = document.getElementById("Student-Email");
    var heading = document.getElementById("form-heading");
    var headingText = heading && heading.textContent ? heading.textContent.trim() : "";
    if (this._editingExistingStudent || /edit student profile/i.test(headingText) || this._studentEmailMatchesSavedProfile(emailEl && emailEl.value)) {
      this._editingExistingStudent = true;
      if (prevStudent) prevStudent.value = "Yes";
      return "Yes";
    }
    return raw;
  }
  _studentFormMissingRequired() {
    var ids = ["Student-First-Name", "Student-Last-Name", "Student-Email", "Student-Grade", "Student-School", "Student-Gender", "prevStudent"];
    for (var i = 0; i < ids.length; i++) {
      var el = document.getElementById(ids[i]);
      if (!el || String(el.value || "").trim() === "") return true;
    }
    return false;
  }
  // Add student data before checkout url created in database.
  // Returns a Promise<boolean> resolving true only when createCheckoutId
  // succeeds, so callers can block navigation to the next step until it settles.
  async AddStudentData() {
    this.hideWarningMessage();
    var studentFirstName = document.getElementById("Student-First-Name");
    var studentLastName = document.getElementById("Student-Last-Name");
    var studentEmail = document.getElementById("Student-Email");
    var studentGrade = document.getElementById("Student-Grade");
    var studentSchool = document.getElementById("Student-School");
    var studentGender = document.getElementById("Student-Gender");

    //Utm Source
    let localUtmSource = localStorage.getItem("utm_source");

    var register_btn_card = document.querySelectorAll(".register_btn_card");
    register_btn_card.forEach((e) => {
      e.innerHTML = "Processing...";
    });
    var resetRegisterButtons = function () {
      register_btn_card.forEach((e) => {
        if (e.classList.contains("option_b_card")) {
          e.innerHTML = "Register via Credit Card (Has Fee)";
        } else if (e.classList.contains("option_b_bt")) {
          e.innerHTML = "Register via Bank Transfer";
        } else {
          e.innerHTML = "Register";
        }
      });
    };
    try {
      var profiles = await this.loadCheckoutStudentProfiles();
      if (Array.isArray(profiles) && profiles.length) {
        this._checkoutStudentProfiles = profiles;
      }
    } catch (e) {}
    var prevStudentValue = this._resolvePrevStudentValue();
    // Empty Create New Student must not hit createCheckoutId.
    if (this._studentFormMissingRequired()) {
      this.showWarningMessage("Please fill in the student details before continuing.");
      resetRegisterButtons();
      return false;
    }
    //var cancelUrl = new URL("https://www.nsdebatecamp.com"+window.location.pathname);
    var cancelUrl = new URL(window.location.href);
    //console.log(window.location.href)
    cancelUrl.searchParams.set("returnType", "back");
    //console.log(cancelUrl)
    var data = {
      email: this.accountEmail,
      studentEmail: studentEmail.value,
      firstName: studentFirstName.value,
      lastName: studentLastName.value,
      grade: studentGrade.value,
      school: studentSchool.value,
      gender: studentGender.value,
      prevStudent: prevStudentValue,
      levelId: this.levelId,
      device: /Mobi|Android/i.test(navigator.userAgent) ? "Mobile" : "Desktop",
      deviceUserAgent: navigator.userAgent,
      name: this.parentName,
      //"successUrl": "https://www.bergendebate.com/payment-confirmation?programName=",
      //"cancelUrl": cancelUrl.href,
      //"cancelUrl": "https://www.bergendebate.com/payment-confirmation?programName=",
      memberId: this.webflowMemberId,
      amount: this.amount * 100,
      source: "cart_page",
      utm_source: (localUtmSource != null) ? localUtmSource : "null",
      createdOn: new Date().toISOString(),
      isPreviousStudent: this.$isPrevStudent

    };

    //console.log('Data !!!!!', data)
    //return;
    var $this = this;
    return new Promise(function (resolve) {
      bdcFetch(`${window.BDC_API.paymentCheckout}createCheckoutId`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data)
      }).then(function (response) {
        return response.text().then(function (rawText) {
          var responseText;
          try {
            responseText = JSON.parse(rawText);
          } catch (e) {
            responseText = {};
          }
          //console.log('responseText', responseText)

          // API error (e.g. 400 STUDENT_EMAIL_IS_PARENT) — surface message, keep user on this step.
          if (response.status >= 400 || responseText.success === false) {
            $this.showWarningMessage(responseText.message || "Something went wrong. Please try again.");
            resetRegisterButtons();
            resolve(false);
            return;
          }

          if (responseText.success) {
            $this.$checkoutData = responseText;
            //Storing data in local storage
            data.checkoutData = responseText;
            $this.updateCheckOutData(data);
            //localStorage.setItem("checkOutData", JSON.stringify(data));
            resetRegisterButtons();
            resolve(true);
            return;
          }

          resolve(false);
        });
      }).catch(function () {
        $this.showWarningMessage("Something went wrong. Please try again.");
        resetRegisterButtons();
        resolve(false);
      });
    });
  }

  showSemesterBundleModal(forceOpen) {
    const hasValidUpsells = this._getBannerAutoUpsellPrograms().length > 0;
    if (!hasValidUpsells) {
      this.hideUpsellModalAndData();
      return;
    }
    const check_semester_bundle = this.checkSemesterBundleModalOpen();
    if (check_semester_bundle) {
      if (forceOpen !== true) {
        return;
      }
    }

    const semesterBundleModal = document.getElementById(
      "semester-bundle-modal"
    );
    if (!semesterBundleModal) {
      return;
    }
    semesterBundleModal.classList.add("show");
    semesterBundleModal.style.display = "flex";
  }
  noThanksEvent() {
    var $this = this;
    const closeLinks = document.querySelectorAll(".upsell-close-link");
    const semesterBundleModal = document.getElementById(
      "semester-bundle-modal"
    );

    const learnMore = document.getElementById("learn-more");
    closeLinks.forEach(function (closeLink) {
      closeLink.addEventListener("click", function (event) {
        event.preventDefault();
        $this.closeModal(semesterBundleModal);
        window.scrollTo({ top: 0, behavior: "smooth" });
      });
    });

    let closeModal = document.querySelectorAll("[data-modal='close']");
    if (closeModal.length > 0) {
      closeModal.forEach((close_modal_link) => {
        close_modal_link.addEventListener("click", function (event) {
          event.preventDefault();
          $this.closeModal(semesterBundleModal);
          window.scrollTo({ top: 0, behavior: "smooth" });
        });
      });
    }

    if (learnMore) {
      learnMore.addEventListener("click", function (event) {
        console.log("learnMore clicked");
        event.preventDefault();
        $this.showSemesterBundleModal(true);
      });
    }
    if (!this._learnMoreDelegatedBound) {
      document.addEventListener("click", function (event) {
        const learnMoreTarget = event.target.closest("#learn-more, [data-upSell='learn-more']");
        if (!learnMoreTarget) {
          return;
        }
        event.preventDefault();
        $this.showSemesterBundleModal(true);
      });
      this._learnMoreDelegatedBound = true;
    }

    //$this.addToCart();
    //$this.handleUpSellSelection();
  }
  closeModal(modal, persistDismissal = true) {
    if (modal) {
      if (persistDismissal) {
        document.cookie = "bundleModalClosed=" + encodeURIComponent(new Date().toISOString()) + "; path=/";
      }
      modal.classList.remove("show");
      modal.style.display = "none";
      // After upsell closes, show already-enrolled modal if flagged
      const semesterBundleModal = document.getElementById("semester-bundle-modal");
      if (semesterBundleModal && modal === semesterBundleModal) {
        this._tryShowPendingAlreadyEnrolledModal();
      }
    }
  }

  // True when student matched a pre-registered bundle program
  _isPreRegistrationStudentSelected() {
    return !!this.$selectedBundleProgram;
  }

  // Read email and full name from student details form
  _getStudentEnrolledCheckParams() {
    const studentFirstName = document.getElementById("Student-First-Name");
    const studentLastName = document.getElementById("Student-Last-Name");
    const studentEmail = document.getElementById("Student-Email");
    if (!studentEmail || !studentFirstName || !studentLastName) {
      return null;
    }
    const email = (studentEmail.value || "").trim();
    const name = `${(studentFirstName.value || "").trim()} ${(studentLastName.value || "").trim()}`.trim();
    if (!email || !name) {
      return null;
    }
    return { email, name };
  }

  // Call studentEnrolled API; set pending flag when enrolled: true
  async checkStudentEnrolled() {
    const params = this._getStudentEnrolledCheckParams();
    if (!params) {
      this._pendingAlreadyEnrolledModal = false;
      return false;
    }
    try {
      const query = `studentEnrolled?studentEmail=${encodeURIComponent(params.email)}&name=${encodeURIComponent(params.name)}`;
      const response = await bdcFetch(
        `${window.BDC_API.paymentCheckout}${query}`
      );
      if (!response.ok) {
        this._pendingAlreadyEnrolledModal = false;
        return false;
      }
      const data = await response.json();
      if (data && data.enrolled === true) {
        this._pendingAlreadyEnrolledModal = true;
        this._alreadyEnrolledStudentName = params.name;
        return true;
      }
      this._pendingAlreadyEnrolledModal = false;
      return false;
    } catch (error) {
      console.error("Error checking student enrollment:", error);
      this._pendingAlreadyEnrolledModal = false;
      return false;
    }
  }

  // Show #already-enrolled-modal and fill .enrolled-student-name
  showAlreadyEnrolledModal() {
    const modal = document.getElementById("already-enrolled-modal");
    if (!modal) {
      return;
    }
    const nameEl = modal.querySelector(".enrolled-student-name");
    if (nameEl) {
      nameEl.textContent = this._alreadyEnrolledStudentName || "This student";
    }
    const modalBg = document.getElementById("enrolled-modal-bg");
    modal.classList.add("show");
    modal.style.display = "flex";
    if (modalBg) {
      modalBg.setAttribute("aria-hidden", "false");
    }
  }

  // Hide #already-enrolled-modal
  closeAlreadyEnrolledModal() {
    const modal = document.getElementById("already-enrolled-modal");
    const modalBg = document.getElementById("enrolled-modal-bg");
    if (modal) {
      modal.classList.remove("show");
      modal.style.display = "none";
    }
    if (modalBg) {
      modalBg.setAttribute("aria-hidden", "true");
    }
  }

  // "No, Go Back" and X — return to student details step
  _goBackToStudentDetailsFromEnrolledModal() {
    this.closeAlreadyEnrolledModal();
    this._pendingAlreadyEnrolledModal = false;
    this.activeBreadCrumb("student-details");
    this.activateDiv("checkout_student_details");
    this.displayStudentInfo("none");
    this.displayTopicData("none");
  }

  // "Yes" — dismiss warning and continue checkout
  _continueFromAlreadyEnrolledModal() {
    this.closeAlreadyEnrolledModal();
    this._pendingAlreadyEnrolledModal = false;
  }

  // Called when upsell modal closes (X, no thanks, add to cart)
  _tryShowPendingAlreadyEnrolledModal() {
    if (!this._pendingAlreadyEnrolledModal) {
      return;
    }
    this.showAlreadyEnrolledModal();
  }

  // Called on Next when upsell modal never opened
  _tryShowAlreadyEnrolledIfUpsellSkipped() {
    if (!this._pendingAlreadyEnrolledModal) {
      return;
    }
    if (!this.checkSemesterBundleModalOpen()) {
      this.showAlreadyEnrolledModal();
    }
  }

  // Bind close, Go Back, and Yes buttons (once)
  bindAlreadyEnrolledModalEvents() {
    if (this._alreadyEnrolledModalBound) {
      return;
    }
    const modal = document.getElementById("already-enrolled-modal");
    if (!modal) {
      return;
    }
    this._alreadyEnrolledModalBound = true;
    const $this = this;

    const closeBtn = document.getElementById("enrolled-modal-close");
    let goBackBtn = modal.querySelector('#enrolled-modal-go-back');
    let yesBtn = modal.querySelector('#enrolled-modal-yes');
    const buttonContainer = modal.querySelector(".button-container");
    if (buttonContainer) {
      const buttons = buttonContainer.querySelectorAll("a, button, .w-button");
      if (!goBackBtn && buttons.length > 0) {
        goBackBtn = buttons[0];
      }
      if (!yesBtn && buttons.length > 1) {
        yesBtn = buttons[1];
      }
    }

    if (closeBtn) {
      closeBtn.addEventListener("click", function (event) {
        event.preventDefault();
        $this._goBackToStudentDetailsFromEnrolledModal();
      });
    }
    if (goBackBtn) {
      goBackBtn.addEventListener("click", function (event) {
        event.preventDefault();
        $this._goBackToStudentDetailsFromEnrolledModal();
      });
    }
    if (yesBtn) {
      yesBtn.addEventListener("click", function (event) {
        event.preventDefault();
        $this._continueFromAlreadyEnrolledModal();
      });
    }
  }

  // Hides upsell modal and data sections when upsell API fails.
  hideUpsellModalAndData() {
    const semesterBundleModal = document.getElementById("semester-bundle-modal");
    // Programmatic hide should not mark modal as user-dismissed.
    this.closeModal(semesterBundleModal, false);
    // Ensure stale dismissal cookie does not block next valid modal open.
    document.cookie = "bundleModalClosed=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/";
    const selectors = [
      "[data-upSell='card-container']",
      "[data-upSell='modal-card-container']",
      ".banner-price-flex-wapper",
      ".banner-price-flex-wrapper",
      ".payment-gateway-banner.summer.banner-discount",
      ".payment-gateway-banner",
    ];
    selectors.forEach((selector) => {
      document.querySelectorAll(selector).forEach((el) => {
        el.style.display = "none";
      });
    });
  }
  activeBreadCrumb(activeId) {
    let breadCrumbList = document.querySelectorAll(" ul.c-stepper li");
    breadCrumbList.forEach((element) => element.classList.remove("active"));
    document.getElementById(activeId).classList.add("active");
  }

  checkSemesterBundleModalOpen() {
    let isOpen = false;
    const semesterBundleModal = document.getElementById("semester-bundle-modal");
    if (
      semesterBundleModal &&
      semesterBundleModal.classList.contains("show") &&
      semesterBundleModal.style.display !== "none"
    ) {
      isOpen = true;
    }
    return isOpen;
  }



  addToCart() {
    if (this._addToCartDelegatedBound) {
      return;
    }
    this._addToCartDelegatedBound = true;
    var $this = this;
    const addToCartSelector = ".add-to-cart, .bundle-add-to-cart, .Button-wine-red, .button-wine-red";
    document.addEventListener("click", function (event) {
      const button = event.target.closest(addToCartSelector);
      if (!button) {
        return;
      }
      const isWineRedButton =
        button.classList.contains("Button-wine-red") ||
        button.classList.contains("button-wine-red");

      const apiUpsellPrograms = $this._getBannerAutoUpsellPrograms();
      if (isWineRedButton && apiUpsellPrograms.length === 0) {
        return;
      }

      const coreId = $this.$coreData && $this.$coreData.upsellProgramId;
      const selectedById = new Set(
        (Array.isArray($this.$selectedProgram) ? $this.$selectedProgram : [])
          .map((program) => program && program.upsellProgramId)
          .filter((id) => id != null)
      );

      if (isWineRedButton) {
        event.preventDefault();
        const bannerProgramIds = apiUpsellPrograms
          .map((p) => p && p.upsellProgramId)
          .filter((id) => id != null && id !== coreId);
        const allBannerUpsellsSelected =
          bannerProgramIds.length > 0 &&
          bannerProgramIds.every((id) => selectedById.has(id));

        if (allBannerUpsellsSelected) {
          bannerProgramIds.forEach((id) => {
            $this.removeSuppProgram(id);
          });
        } else {
          const allProgramCheckboxes = Array.from(document.querySelectorAll(".bundleProgram"));
          const upsellCheckboxes = allProgramCheckboxes.filter((checkbox) => !checkbox.disabled);
          upsellCheckboxes.forEach((checkbox) => {
            if (!checkbox.checked) {
              checkbox.checked = true;
            }
            checkbox.dispatchEvent(new Event("change", { bubbles: true }));
          });
          button.classList.remove("disabled");
          button.classList.add("active");
        }

        const semesterBundleModalWine = document.getElementById("semester-bundle-modal");
        $this.closeModal(semesterBundleModalWine);
        window.scrollTo({ top: 0, behavior: "smooth" });

        let paymentTabWine = document.querySelectorAll(".payment-cards-tab-link");
        if (paymentTabWine.length > 0) {
          paymentTabWine[0].click();
        }
        $this.updateAmount(0);
        $this.hideShowNewStudentFee("none");
        $this.disableEnableBuyNowButton();
        $this.updateCheckOutData({
          upsellProgramIds: $this.$selectedProgram.map(item => item.upsellProgramId),
          suppPro: $this.$suppPro,
          selectedProgram: $this.$selectedProgram
        });
        $this.$oldSelectedProgram = $this.$selectedProgram;
        return;
      }

      event.preventDefault();
      const allProgramCheckboxes = Array.from(document.querySelectorAll(".bundleProgram"));
      // Keep core out of auto-select by ignoring disabled (core) rows.
      const upsellCheckboxes = allProgramCheckboxes.filter((checkbox) => !checkbox.disabled);

      // Always re-apply full bundle selection on button click so any removed
      // future session (e.g. Winter/Spring) is added back and reflected in the
      // top-right order summary through the same checkbox change flow.
      upsellCheckboxes.forEach((checkbox) => {
        if (!checkbox.checked) {
          checkbox.checked = true;
        }
        checkbox.dispatchEvent(new Event("change", { bubbles: true }));
      });

      button.textContent = "Add to Cart";
      button.classList.remove("disabled");
      button.classList.add("active");

      const semesterBundleModal = document.getElementById("semester-bundle-modal");
      $this.closeModal(semesterBundleModal);
      window.scrollTo({ top: 0, behavior: "smooth" });

      let paymentTab = document.querySelectorAll(".payment-cards-tab-link");
      if (paymentTab.length > 0) {
        paymentTab[0].click();
      }
      $this.updateAmount(0);
      $this.hideShowNewStudentFee("none");
      $this.disableEnableBuyNowButton();
      $this.updateCheckOutData({
        upsellProgramIds: $this.$selectedProgram.map(item => item.upsellProgramId),
        suppPro: $this.$suppPro,
        selectedProgram: $this.$selectedProgram
      });
      $this.$oldSelectedProgram = $this.$selectedProgram;
    });
  }

  hideShowNewStudentFee(type) {
    const bundleOrderSummary = document.querySelectorAll(
      ".bundle-order-details-new-div"
    );
    const defaultOrderSummary = document.querySelectorAll(
      ".bundle-order-details-old-div"
    );
    const prev_student_checkbox = document.querySelector(
      ".prev_student_checkbox"
    );
    this.updateDepositePriceForBundle();
    if (this.$selectedProgram.length > 0) {
      this.checkUncheckOldStudentCheckBox(true, "");
      defaultOrderSummary.forEach((el) => (el.style.display = "none"));
      bundleOrderSummary.forEach((el) => (el.style.display = "block"));
    } else {
      this.checkUncheckOldStudentCheckBox(this.$isPrevStudent, "")
      defaultOrderSummary.forEach((el) => (el.style.display = "block"));
      bundleOrderSummary.forEach((el) => (el.style.display = "none"));
    }
  }

  updateAllSameProduct(programId, type) {
    const checkboxes = document.querySelectorAll(".bundleProgram");
    checkboxes.forEach((checkbox) => {
      const programDetailId = checkbox.getAttribute("programDetailId");
      if (programDetailId == programId) {
        button.textContent = type ? "Update Cart" : "Add to Cart";
        button.style.pointerEvents = type ? "none" : "auto";
        button.style.color = type ? "#ffffff" : "";
        button.style.backgroundColor = type ? "gray" : "";
        //button.style.textDecoration = type ? "underline" : "";
      }
    });
  }
  updateAmount(amount) {
    var totalAmountInput = document.getElementById("totalAmount");
    var totalPriceAllText = document.querySelectorAll(
      "[data-stripe='totalDepositPrice']"
    );
    var selectedIds = [];
    let briefsTotal = this.selectedBriefs.reduce((sum, brief) => {
      return sum + (parseFloat(brief.price) || 0);
    }, 0);

    totalPriceAllText.forEach(totalPriceText => {
      var sumOfSelectedPrograms = 0;

      sumOfSelectedPrograms = this.trimToTwoDecimals(
        this.$selectedProgram.reduce((total, program) => total + (parseFloat(program.amount) || 0), 0)
      );

      var dataStripePrice = parseFloat(totalPriceText.getAttribute("data-stripe-price"));
      if (this.$isCheckoutFlow == "Bundle-Purchase") {
        dataStripePrice = 0;
      }

      if (this.$selectedProgram.length > 0) {
        sumOfSelectedPrograms = parseFloat(sumOfSelectedPrograms) + (briefsTotal ? parseFloat(briefsTotal) : 0);
      } else {
        sumOfSelectedPrograms = parseFloat(sumOfSelectedPrograms) + parseFloat(dataStripePrice) + (briefsTotal ? parseFloat(briefsTotal) : 0);
      }

      const formattedValue =
        (sumOfSelectedPrograms == "0.00" || sumOfSelectedPrograms == "0")
          ? "Free"
          : "$" + this.numberWithCommas(sumOfSelectedPrograms);

      totalPriceText.innerHTML = formattedValue;

      // NEW — update .current-price-gray without changing any logic
      const grayElem = document.querySelector(".current-price-gray");
      if (grayElem) grayElem.innerHTML = formattedValue;

    });


    if (this.$isCheckoutFlow == "Bundle-Purchase") {
      totalAmountInput.value = parseFloat(amount);
    } else {
      totalAmountInput.value =
        parseFloat(totalAmountInput.value) + parseFloat(amount);
    }

    var suppProIdE = document.getElementById("suppProIds");
    var allSupIds = this.$selectedProgram.map(item => item.upsellProgramId);
    suppProIdE.value = JSON.stringify(allSupIds);

    // Update selected supplementary program ids
    this.displaySelectedSuppProgram(allSupIds);
    this.updateCheckOutData({ upsellProgramIds: allSupIds });
    this.updateOriginPrice()
  }


  displaySelectedSuppProgram(selectedIds) {
    var selectedSuppPro = document.getElementById("add-on-program-desktop");
    var selectedSuppProMob = document.getElementById("add-on-program-mobile");

    if (selectedSuppPro != null) {
      selectedSuppPro.innerHTML = "";
      if (selectedIds.length > 0) {
        this.displaySelectedSuppPrograms(selectedIds, selectedSuppPro);
      }
    }

    if (selectedSuppProMob != null) {
      selectedSuppProMob.innerHTML = "";
      if (selectedIds.length > 0) {
        this.displaySelectedSuppPrograms(selectedIds, selectedSuppProMob);
      }
    }
  }
  // This method use to display selected supplementary program in sidebar
  displaySelectedSuppPrograms(suppIds, selectedSuppPro) {
    var $this = this;
    // Filtering selected Supplementary program id from all Supplementary program data
    var selectedData = this.$suppPro.filter((item) =>
      suppIds.some((d) => d == item.upsellProgramId)
    );





    selectedData.forEach((sup) => {
      let mainGridWrapper = creEl("div", "cart-grid-wrapper");
      // bundle label and remove 
      let cartGridWrapper1 = creEl("div", "cart-grid-wrapper order-detail");
      let offeringType = creEl("p", "main-text bundle-semester");
      offeringType.innerHTML = sup.label;
      if (this.$coreData.upsellProgramId !== sup.upsellProgramId) {
        let offeringRemove = creEl("p", "main-text brown-red-text-small");
        offeringRemove.innerHTML = "Remove";
        offeringRemove.addEventListener("click", function () {
          $this.removeSuppProgram(sup.upsellProgramId);
        });
        cartGridWrapper1.prepend(offeringType, offeringRemove);
      } else {
        cartGridWrapper1.appendChild(offeringType);
      }
      mainGridWrapper.appendChild(cartGridWrapper1)

      // bundle amount considered as single program
      //let cartGridWrapper3 = creEl("div", "cart-grid-wrapper");
      // let bundleLabel = creEl("p", "main-text order-details-no-strike");
      // bundleLabel.innerHTML = "Bundle Price";
      let bundlePrice = creEl("div", "main-text order-details-price-no-strike");
      bundlePrice.innerHTML = (parseFloat(sup.amount) > 0) ? "$" + $this.numberWithCommas(parseFloat(sup.amount).toFixed(2)) : "Purchased";
      bundlePrice.setAttribute("data-stripe", "addon-price");
      bundlePrice.setAttribute("addon-price", $this.numberWithCommas(parseFloat(sup.amount).toFixed(2)));
      //cartGridWrapper3.prepend(bundleLabel);
      mainGridWrapper.appendChild(bundlePrice);

      // append all grid wrapper
      selectedSuppPro.appendChild(mainGridWrapper);
    });
  }
  removeSuppProgram(suppId) {
    var suppProIdE = document.getElementById("suppProIds");
    var arrayIds = JSON.parse(suppProIdE.value);
    if (arrayIds.length > 0) {
      arrayIds.push(suppId);
      arrayIds = arrayIds.filter((i) => i != suppId);
      suppProIdE.value = JSON.stringify(arrayIds);
      this.displaySelectedSuppProgram(arrayIds);
      const checkboxEl = document.querySelectorAll(".bundleProgram");

      this.$selectedProgram = this.$selectedProgram.filter((item) => item.upsellProgramId != suppId);
      this.updateCoreData()
      checkboxEl.forEach((checkbox) => {
        let programDetailId = checkbox.getAttribute("programDetailId");
        if (programDetailId == suppId) {
          // Find the closest parent div
          const parentDiv = checkbox.closest("div").parentElement;
          // if (checkbox.checked) {
          checkbox.checked = !checkbox.checked;
          this.updateAmount(checkbox.value);
          // }
        }
      });
      // Update tab
      let paymentTab = document.querySelectorAll(".payment-cards-tab-link");
      paymentTab[0].click();

      this.updateCheckOutData({ upsellProgramIds: arrayIds, selectedProgram: this.$selectedProgram });
      // Hide and show new student fee
      if (this.$selectedProgram.length > 0) {
        this.hideShowNewStudentFee("none");
      } else {
        this.hideShowNewStudentFee("grid");
      }
    }
    this.$oldSelectedProgram = this.$selectedProgram;
    this.disableEnableBuyNowButton()
    this.resetPaymentOption();
  }
  calculateCreditCardAmount(amount) {
    var total = (parseFloat(amount) + 0.3) / 0.971;
    //let truncated = Math.floor(total * 100) / 100;
    return total;
  }
  // Card payment update total price
  updatePriceForCardPayment() {
    var $this = this;
    let paymentTab = document.querySelectorAll(".payment-cards-tab-link");
    let totalDepositPrice = document.querySelectorAll(
      "[data-stripe='totalDepositPrice']"
    );
    for (let i = 0; i < paymentTab.length; i++) {
      paymentTab[i].addEventListener("click", function (e) {
        e.preventDefault()
        let tab = paymentTab[i].getAttribute("data-w-tab");
        if (tab == "Tab 2") {
          if (totalDepositPrice.length > 0) {
            totalDepositPrice.forEach((deposit_price) => {
              var core_product_price =
                document.getElementById("core_product_price");
              var coreDepositPrice = parseFloat(
                core_product_price.value.replace(/,/g, "")
              );
              coreDepositPrice = (parseFloat(coreDepositPrice) + 0.3) / 0.971;

              // Update deposit Price for addon program
              let addonDepositPrices = document.querySelectorAll(
                "[data-stripe='addon-deposit-price']"
              );
              if (addonDepositPrices.length > 0) {
                addonDepositPrices.forEach(addonDepositPrice => {
                  addonDepositPrice.innerHTML = "$" + $this.numberWithCommas(coreDepositPrice.toFixed(2));
                })
              }

              let sumOfSelectedPrograms = (
                $this.$selectedProgram.reduce((total, program) => {

                  let ccp = (program.amount) ? $this.calculateCreditCardAmount(program.amount).toFixed(2) : 0;
                  let tA = parseFloat(total) + parseFloat(ccp)
                  return tA
                }, 0)
              ).toFixed(2);

              let briefsTotal = $this.selectedBriefs.reduce((total, brief) => {
                let ccp = $this.calculateCreditCardAmount(brief.price).toFixed(2);
                let tA = parseFloat(total) + parseFloat(ccp)
                return tA
              }, 0).toFixed(2);

              briefsTotal = (briefsTotal) ? briefsTotal : 0
              if ($this.$selectedProgram.length > 0) {
                coreDepositPrice = parseFloat(sumOfSelectedPrograms) + parseFloat(briefsTotal);
              } else {
                coreDepositPrice = parseFloat(sumOfSelectedPrograms) + coreDepositPrice + parseFloat(briefsTotal);
              }

              deposit_price.innerHTML =
                "$" + $this.numberWithCommas(coreDepositPrice);
              // NEW — update .current-price-gray
              const grayElem = document.querySelector(".current-price-gray");
              if (grayElem) {
                grayElem.innerHTML = "$" + $this.numberWithCommas(coreDepositPrice.toFixed(2));
              }

            });
          }
        } else {
          if (totalDepositPrice.length > 0) {
            totalDepositPrice.forEach((deposit_price) => {
              let amountEl = deposit_price.getAttribute("data-stripe-price");


              let amount = parseFloat(
                amountEl.replace(/,/g, "").replace(/\$/g, "")
              );

              // Update deposit Price for addon program
              let addonDepositPrices = document.querySelectorAll(
                "[data-stripe='addon-deposit-price']"
              );
              if (addonDepositPrices.length > 0) {
                addonDepositPrices.forEach(addonDepositPrice => {
                  addonDepositPrice.innerHTML = "$" + $this.numberWithCommas(amount.toFixed(2));
                })
              }

              if ($this.$isCheckoutFlow == "Bundle-Purchase") {
                amount = 0;
              }

              var sumOfSelectedPrograms = $this.trimToTwoDecimals(
                $this.$selectedProgram.reduce((total, program) => total + program.amount, 0));

              let briefsTotal = $this.selectedBriefs.reduce((total, brief) => {
                return total + (parseFloat(brief.price) || 0);
              }, 0);

              var finalPrice;
              if ($this.$selectedProgram.length > 0) {
                finalPrice = $this.numberWithCommas(parseFloat(sumOfSelectedPrograms) + ((briefsTotal) ? parseFloat(briefsTotal) : 0));
              } else {
                finalPrice = $this.numberWithCommas(parseFloat(sumOfSelectedPrograms) + parseFloat(amount) + ((briefsTotal) ? parseFloat(briefsTotal) : 0));
              }
              deposit_price.innerHTML =
                (finalPrice == "0.00" || finalPrice == "0") ? "Free" : "$" + finalPrice;
              // NEW — update .current-price-gray
              const grayElem = document.querySelector(".current-price-gray");
              if (grayElem) {
                grayElem.innerHTML =
                  (finalPrice == "0.00" || finalPrice == "0") ? "Free" : "$" + finalPrice;
              }

            });
          }
        }

        // Code for addon price update based on payment method selection
        let addonPrice = document.querySelectorAll(
          "[data-stripe='addon-price']"
        );
        if (tab == "Tab 2") {
          if (addonPrice.length > 0) {
            addonPrice.forEach((addon_deposit_price) => {
              let addonPrice = addon_deposit_price.getAttribute("addon-price")
                .replace(/,/g, "")
                .replace(/\$/g, "");
              let addonPriceValue = (parseFloat(addonPrice) > 0) ? (parseFloat(addonPrice) + 0.3) / 0.971 : 0;
              addon_deposit_price.innerHTML = (parseFloat(addonPriceValue) > 0) ? "$" + $this.numberWithCommas(addonPriceValue.toFixed(2)) : "Purchased";
            });
          }
        } else {
          if (addonPrice.length > 0) {
            addonPrice.forEach((addon_deposit_price) => {
              let addonSinglePrice =
                addon_deposit_price.getAttribute("addon-price");
              addon_deposit_price.innerHTML = (parseFloat(addonSinglePrice) > 0
              ) ? "$" + addonSinglePrice : "Purchased";
            });
          }
        }

        // update briefs order details amaount 
        let briefAaddonPrice = document.querySelectorAll(
          "[data-stripe='brief-price']"
        );
        if (tab == "Tab 2") {
          if (briefAaddonPrice.length > 0) {
            briefAaddonPrice.forEach((addon_deposit_price) => {
              let addonPrice = addon_deposit_price.getAttribute("data-stripe-price")
              addonPrice = addonPrice.replace(/,/g, "")
                .replace(/\$/g, "");
              let addonPriceValue = (parseFloat(addonPrice) > 0) ? (parseFloat(addonPrice) + 0.3) / 0.971 : 0;
              addon_deposit_price.innerHTML = (parseFloat(addonPriceValue) > 0) ? "$" + $this.numberWithCommas(addonPriceValue.toFixed(2)) : "Purchased";
            });
          }
        } else {
          if (briefAaddonPrice.length > 0) {
            briefAaddonPrice.forEach((addon_deposit_price) => {
              let addonSinglePrice =
                addon_deposit_price.getAttribute("data-stripe-price");
              addon_deposit_price.innerHTML = (parseFloat(addonSinglePrice) > 0
              ) ? "$" + addonSinglePrice : "Purchased";
            });
          }
        }
        // After deposit price is updated, now recalc the discount
        Utils.calculateDiscountPrice();
      });
    }
    //data-stripe="totalDepositPrice"
  }


  // Toggles between the "pick a saved student" dropdown and the "create a new
  // student" form based on whether getCheckoutStudentProfiles returned any data.
  _toggleStudentProfileUI(hasStudents) {
    var dropdownWrapper = document.querySelector('.student-dropdown-wapper');
    var createAccountWrapper = document.querySelector('.create-account-wapper');
    if (dropdownWrapper) {
      dropdownWrapper.style.display = hasStudents ? 'block' : 'none';
    }
    if (createAccountWrapper) {
      createAccountWrapper.style.display = hasStudents ? 'none' : 'flex';
    }
    if (!hasStudents) {
      var formHeading = document.getElementById('form-heading');
      if (formHeading) {
        formHeading.textContent = 'Create New Student Profile';
      }
    }
  }
  // Clears the student form and switches the UI into "create new student"
  // mode when the user picks "+ Create New Student" from the saved-profiles
  // dropdown instead of an existing student.
  _resetStudentFormForNewStudent() {
    localStorage.removeItem('checkOutBasicData');
    this._editingExistingStudent = false;
    var studentFirstName = document.getElementById('Student-First-Name');
    var studentLastName = document.getElementById('Student-Last-Name');
    var studentEmail = document.getElementById('Student-Email');
    var studentGrade = document.getElementById('Student-Grade');
    var studentSchool = document.getElementById('Student-School');
    var studentGender = document.getElementById('Student-Gender');
    var prevStudent = document.getElementById('prevStudent');
    if (studentFirstName) studentFirstName.value = '';
    if (studentLastName) studentLastName.value = '';
    if (studentEmail) studentEmail.value = '';
    if (studentGrade) studentGrade.value = '';
    if (studentSchool) studentSchool.value = '';
    if (studentGender) studentGender.value = '';
    if (prevStudent) prevStudent.value = '';

    document.querySelectorAll('.selected-student-heading').forEach(function (el) {
      el.textContent = 'Already have a student registered?';
    });
    this._setSelectedStudentText('Search and select from your existing students instead.');
    var formHeading = document.getElementById('form-heading');
    if (formHeading) {
      formHeading.textContent = 'Create New Student Profile';
    }
  }
  //updateOldStudentList
  async updateOldStudentList(data) {
    const selectBox = document.getElementById("existing-students");
    var $this = this;
    try {
      var data = [];
      if ($this.$allBundlePrograms.length > 0 && $this.$isCheckoutFlow == "Bundle-Purchase") {
        data = $this.$allBundlePrograms;
      } else {
        data = await this.loadCheckoutStudentProfiles();
      }
      //finding unique value and sorting by firstName
      if (data == "No data Found" || !Array.isArray(data) || data.length == 0) {
        selectBox.disabled = true;
        selectBox.innerHTML = '<option value="">No previous students found</option>';
        $this._toggleStudentProfileUI(false);
        return;
      }
      // Saved students found: show the dropdown, hide the "create new student" form
      $this._toggleStudentProfileUI(true);
      data = data.filter(i => i.studentName != null && i.studentName != undefined && i.studentName != "");
      const filterData = data
        .filter(
          (item, index, self) =>
            index ===
            self.findIndex((obj) => obj.studentName === item.studentName)
        )
        .sort(function (a, b) {
          return a.studentName.trim().localeCompare(b.studentName.trim());
        });
      // Clear existing options
      selectBox.innerHTML = "";
      // Add a "Please select" option
      const defaultOption = document.createElement("option");
      defaultOption.value = "";
      defaultOption.textContent = "Select Student Name";
      selectBox.appendChild(defaultOption);
      // Store filterData for use in custom dropdown
      selectBox._filterData = filterData;

      // Add new options from the API data
      filterData.forEach((item, index) => {
        var nameParts = (item.studentName || "").trim().split(/\s+/);
        let checkBundle = this.checkStudentBundleProgram({
          firstName: nameParts[0] || "",
          lastName: nameParts.slice(1).join(" ") || "",
        });
        let checkBundleLabel = (checkBundle) ? " - Pre-registration available" : "";
        let checkBundleIconClass = (checkBundle) ? "pre-reg-available" : "normal-reg-available";
        var itemGrade = item.studentGrade || item.grade || "";
        const option = document.createElement("option");
        option.value = index;
        option.classList.add(checkBundleIconClass);
        //option.textContent = `${item.studentName+" ("+item.studentEmail+")"}`;
        option.textContent = `${item.studentName}${itemGrade ? " (" + itemGrade + ")" : ""}${checkBundleLabel}`;
        option.setAttribute("data-check-bundle", checkBundle ? "true" : "false");
        option.setAttribute("data-student-name", item.studentName);
        option.setAttribute("data-student-grade", itemGrade);
        selectBox.appendChild(option);
      });

      // Create custom styled dropdown with styled options
      this.createCustomSelectDisplay(selectBox, filterData);
      selectBox.addEventListener("change", function (event) {
        if (event.target.value === "") {
          return;
        }
        var selected = filterData[event.target.value];
        if (!selected) {
          return;
        }
        var nameParts = (selected.studentName || "").trim().split(/\s+/);
        var data = {
          studentEmail: selected.studentEmail || "",
          parentEmail: selected.parentEmail || $this.accountEmail || "",
          firstName: nameParts[0] || "",
          lastName: nameParts.slice(1).join(" ") || "",
          grade: selected.studentGrade || selected.grade || "",
          school: selected.school || "",
          gender: selected.gender || "",
          prevStudent: selected.prevStudent ? selected.prevStudent : "",
        };
        // match studentEmail with allBundlePrograms studentEmail and assign match bundle program as a selectedBundleProgram 
        const matchedProgram = $this.$allBundlePrograms.find(
          (program) => program.studentName.replace(" ", "").toLowerCase() === (data.firstName.replace(" ", "").toLowerCase() + data.lastName.replace(" ", "").toLowerCase())
        );
        var preRegistrationTag = document.querySelectorAll(".pre-reg-tag")
        if (matchedProgram) {
          $this.$selectedBundleProgram = matchedProgram;
          $this.$isCheckoutFlow = "Bundle-Purchase";
          preRegistrationTag.forEach(preRegistrationTagEl => preRegistrationTagEl.style.display = "block");
        } else {
          $this.$selectedBundleProgram = null;
          $this.$isCheckoutFlow = "Normal";
          preRegistrationTag.forEach(preRegistrationTagEl => preRegistrationTagEl.style.display = "none");
        }

        localStorage.setItem("checkOutBasicData", JSON.stringify(data));
        // Legacy dropdown pick is still an existing profile — same prevStudent=Yes rule.
        $this._editingExistingStudent = true;
        $this.updateBasicData('old_student');
        var selectedGrade = selected.studentGrade || selected.grade || "";
        $this._markStudentSelected((selected.studentName || "") + (selectedGrade ? " (" + selectedGrade + ")" : ""));
      });
    } catch (error) {
      console.error("Error fetching API data:", error);

      // Handle errors (optional)
      selectBox.innerHTML =
        '<option value="">Student Details not available</option>';
      $this._toggleStudentProfileUI(false);
    }
  }
  // Inject the custom-select CSS once so layout stays stable even if the
  // Webflow page lacks these rules: native select is removed from flow and
  // the open options panel floats as an overlay so nothing below it shifts.
  _ensureCustomSelectStyles() {
    if (document.getElementById('custom-select-shift-fix')) {
      return;
    }
    var style = document.createElement('style');
    style.id = 'custom-select-shift-fix';
    style.textContent =
      '.custom-select-display-wrapper{position:relative;}' +
      '.custom-select-hidden{display:none !important;}' +
      '.custom-select-dropdown{position:absolute;top:100%;left:0;right:0;z-index:50;}' +
      '.custom-select-dropdown:not(.show){display:none;}' +
      '.custom-select-option-default{pointer-events:none;cursor:default;opacity:0.6;}' +
      '.custom-select-option.custom-select-option-create{cursor:pointer;transition:background-color 0.15s ease;}' +
      '.custom-select-option.custom-select-option-create:hover{background-color:#efe3e4;}';
    document.head.appendChild(style);
  }
  createCustomSelectDisplay(selectBox, filterData) {
    // Guarantee shift-proof styles regardless of Webflow page CSS
    this._ensureCustomSelectStyles();
    // Inject CSS styles into head if not already present

    // Remove existing custom display wrapper if it exists
    const existingWrapper = selectBox.parentElement.querySelector('.custom-select-display-wrapper');
    if (existingWrapper) {
      existingWrapper.remove();
    }

    // Create wrapper div
    const wrapper = document.createElement('div');
    wrapper.className = 'custom-select-display-wrapper';

    // Create display div that shows the selected value
    const displayDiv = document.createElement('div');
    displayDiv.className = 'custom-select-display';

    // Create text container for the selected value
    const textContainer = document.createElement('span');
    textContainer.className = 'custom-select-display-text';

    // Create arrow icon
    const arrowIcon = document.createElement('span');
    arrowIcon.className = 'custom-select-arrow';
    arrowIcon.innerHTML = '▼';

    // Create dropdown options container
    const dropdownOptions = document.createElement('div');
    dropdownOptions.className = 'custom-select-dropdown';

    // Hide the original select but keep it for form submission
    selectBox.className = (selectBox.className ? selectBox.className + ' ' : '') + 'custom-select-hidden';

    // Wrap the select
    const parent = selectBox.parentElement;
    parent.insertBefore(wrapper, selectBox);
    wrapper.appendChild(selectBox);
    wrapper.appendChild(displayDiv);
    displayDiv.appendChild(textContainer);
    displayDiv.appendChild(arrowIcon);
    wrapper.appendChild(dropdownOptions);

    // Function to create option HTML with styled checkBundleLabel and grade
    const createOptionHTML = (option) => {
      const hasCheckBundle = option.getAttribute('data-check-bundle') === 'true';
      const studentName = option.getAttribute('data-student-name') || option.textContent;
      const studentGrade = option.getAttribute('data-student-grade');
      const gradeHTML = studentGrade ? ` <span class="label-grade">(${studentGrade})</span>` : '';
      const bundleHTML = hasCheckBundle ? '<span class="custom-select-bundle-label"> - Pre-registration available</span>' : '';

      return `${studentName}${gradeHTML}${bundleHTML}`;
    };

    // Divider line matching the design's <hr class="border-bottom pro-margin-bottom">
    const createOptionDivider = () => {
      const hr = document.createElement('hr');
      hr.style.borderWidth = '1px 0px 0px';
      hr.style.borderStyle = 'solid none none';
      hr.style.borderColor = 'rgb(229, 231, 235) currentcolor currentcolor';
      hr.style.borderImage = 'initial';
      hr.style.marginTop = '2px';
      return hr;
    };

    // Function to build dropdown options
    const buildDropdownOptions = () => {
      dropdownOptions.innerHTML = '';

      // Add default option — display only, not selectable from the dropdown
      const defaultOptionDiv = document.createElement('div');
      defaultOptionDiv.className = 'custom-select-option custom-select-option-default';
      defaultOptionDiv.textContent = 'Select Student Name';
      defaultOptionDiv.setAttribute('aria-disabled', 'true');
      dropdownOptions.appendChild(defaultOptionDiv);
      dropdownOptions.appendChild(createOptionDivider());

      // Add student options
      for (let i = 1; i < selectBox.options.length; i++) {
        const option = selectBox.options[i];
        const optionDiv = document.createElement('div');
        optionDiv.className = 'custom-select-option';
        optionDiv.innerHTML = createOptionHTML(option);
        optionDiv.setAttribute('data-value', option.value);

        optionDiv.addEventListener('click', function () {
          selectBox.selectedIndex = parseInt(this.getAttribute('data-value')) + 1;
          selectBox.dispatchEvent(new Event('change'));
          toggleDropdown();
          var formHeading = document.getElementById('form-heading');
          if (formHeading) {
            formHeading.textContent = 'Edit Student Profile';
          }
        });

        dropdownOptions.appendChild(optionDiv);
      }

      // Trailing "Create New Student" row: resets the select back to the
      // placeholder and switches the form into create mode instead of
      // prefilling from a saved profile.
      dropdownOptions.appendChild(createOptionDivider());
      const createNewDiv = document.createElement('div');
      createNewDiv.className = 'custom-select-option custom-select-option-create';
      createNewDiv.textContent = '+ Create New Student';
      createNewDiv.addEventListener('click', function () {
        selectBox.selectedIndex = 0;
        selectBox.dispatchEvent(new Event('change'));
        toggleDropdown();
        this._resetStudentFormForNewStudent();
      }.bind(this));
      dropdownOptions.appendChild(createNewDiv);
    };

    // Function to toggle dropdown
    const toggleDropdown = () => {
      const isOpen = dropdownOptions.classList.contains('show');
      if (isOpen) {
        dropdownOptions.classList.remove('show');
        arrowIcon.classList.remove('rotated');
      } else {
        buildDropdownOptions();
        dropdownOptions.classList.add('show');
        arrowIcon.classList.add('rotated');
      }
    };

    // Function to update display
    const updateDisplay = () => {
      const selectedOption = selectBox.options[selectBox.selectedIndex];
      if (selectedOption && selectedOption.value !== '') {
        textContainer.innerHTML = createOptionHTML(selectedOption);
        displayDiv.classList.remove('custom-select-display-placeholder');
      } else {
        textContainer.textContent = 'Select Student Name';
        displayDiv.classList.add('custom-select-display-placeholder');
      }
    };

    // Event listeners
    displayDiv.addEventListener('click', function (e) {
      e.stopPropagation();
      toggleDropdown();
    });

    // Close dropdown when clicking outside
    document.addEventListener('click', function (e) {
      if (!wrapper.contains(e.target)) {
        dropdownOptions.classList.remove('show');
        arrowIcon.classList.remove('rotated');
      }
    });

    // Update display on change
    selectBox.addEventListener('change', updateDisplay);

    // Initial display update
    updateDisplay();
  }
  // Renders the "Choose Student" card UI: fetches saved profiles from
  // getCheckoutStudentProfiles, clones the design's .student-radio-option
  // template once per profile, and reveals #choose-student-card only when
  // there's data to show.
  async renderCheckoutStudentProfileCards() {
    var $this = this;
    // Default copy for the "Selected Student" summary block, shown until
    // the user actually picks a profile (radio card or legacy dropdown).
    document.querySelectorAll('.selected-student-heading').forEach(function (el) {
      el.textContent = 'Already have a student registered?';
    });
    this._setSelectedStudentText('Search and select from your existing students instead.');

    var chooseStudentCard = document.getElementById('choose-student-card');
    var scopeRoot = chooseStudentCard || document;
    var templateOption = scopeRoot.querySelector('.student-radio-option') || document.querySelector('.student-radio-option');
    if (!templateOption) {
      return;
    }
    var template = templateOption.cloneNode(true);
    var listParent = templateOption.parentElement;
    // Remove design-time placeholder rows before rendering live data
    listParent.querySelectorAll('.student-radio-option').forEach(function (el) {
      el.remove();
    });

    try {
      var profiles = (await this.loadCheckoutStudentProfiles())
        .filter(function (item) { return item && item.studentName; });

      if (profiles.length === 0) {
        if (chooseStudentCard) chooseStudentCard.style.display = 'none';
        document.querySelectorAll('.selected-student-card').forEach(function (el) {
          el.style.display = 'none';
        });
        // Nothing to choose from — send the user straight into the create-new form.
        $this._showCheckoutFormWrapper('Create New Student Profile');
        return;
      }

      this._checkoutStudentProfiles = profiles;
      this._markRestoredFamilyStudent();

      var countEl = scopeRoot.querySelector('.saved-student-count') || document.querySelector('.saved-student-count');
      if (countEl) {
        countEl.textContent = /\(\d+\)/.test(countEl.textContent)
          ? countEl.textContent.replace(/\(\d+\)/, '(' + profiles.length + ')')
          : countEl.textContent + ' (' + profiles.length + ')';
      }

      profiles.forEach(function (profile, index) {
        var row = template.cloneNode(true);
        var radio = row.querySelector('input[type="radio"]');
        var label = row.querySelector('.student-option');
        var grade = profile.studentGrade || '';
        if (label) {
          var studentNameText = document.createTextNode((profile.studentName || '') + ' ');
          label.textContent = '';
          label.appendChild(studentNameText);
          if (grade) {
            var gradeSpan = document.createElement('span');
            gradeSpan.className = 'label-grade';
            gradeSpan.textContent = '(' + grade + ')';
            label.appendChild(gradeSpan);
          }
        }
        if (radio) {
          var oldId = radio.id;
          var newId = 'existing-student-option-' + index;
          radio.id = newId;
          radio.name = 'existing-student-option';
          radio.value = index;
          radio.checked = false;
          if (oldId) {
            var relatedLabel = row.querySelector('label[for="' + oldId + '"]');
            if (relatedLabel) relatedLabel.setAttribute('for', newId);
          }
          radio.addEventListener('change', function () {
            $this._selectExistingStudentProfile(profile);
          });
        }
        row.addEventListener('click', function (event) {
          if (event.target && event.target.tagName === 'INPUT') {
            return;
          }
          if (radio && !radio.checked) {
            radio.checked = true;
            radio.dispatchEvent(new Event('change', { bubbles: true }));
          }
        });
        listParent.appendChild(row);
      });

      if (chooseStudentCard) chooseStudentCard.style.display = 'block';
    } catch (error) {
      console.error('Error fetching checkout student profiles:', error);
      if (chooseStudentCard) chooseStudentCard.style.display = 'none';
    }
  }
  // Prefills the student form from a saved profile and switches the form
  // into "edit" mode.
  _selectExistingStudentProfile(profile) {
    var grade = profile.studentGrade || profile.grade || '';
    var displayLabel = (profile.studentName || '') + (grade ? ' (' + grade + ')' : '');

    // Checkout API rejects same-family student emails unless prevStudent=Yes.
    this._editingExistingStudent = true;
    this._showCheckoutFormWrapper('Edit Student Profile');
    this._markStudentSelected(displayLabel);
    this._syncOldDropdownSelection(profile);

    try {
      var studentFirstName = document.getElementById('Student-First-Name');
      var studentLastName = document.getElementById('Student-Last-Name');
      var studentEmail = document.getElementById('Student-Email');
      var studentGrade = document.getElementById('Student-Grade');
      var studentSchool = document.getElementById('Student-School');
      var studentGender = document.getElementById('Student-Gender');
      var prevStudent = document.getElementById('prevStudent');

      var nameParts = (profile.studentName || '').trim().split(/\s+/);
      var firstName = nameParts[0] || '';
      var lastName = nameParts.slice(1).join(' ');

      if (studentFirstName) studentFirstName.value = firstName;
      if (studentLastName) studentLastName.value = lastName;
      if (studentEmail) studentEmail.value = profile.studentEmail || '';
      if (studentSchool) studentSchool.value = profile.school || '';
      if (studentGender) studentGender.value = profile.gender || '';
      if (prevStudent) prevStudent.value = 'Yes';

      if (studentGrade && grade) {
        var wantGrade = String(grade).trim().toLowerCase();
        var matchedGrade = Array.prototype.find.call(studentGrade.options, function (opt) {
          return opt.value.trim().toLowerCase() === wantGrade;
        });
        if (matchedGrade) studentGrade.value = matchedGrade.value;
      }

      localStorage.setItem('checkOutBasicData', JSON.stringify({
        studentEmail: profile.studentEmail || '',
        firstName: firstName,
        lastName: lastName,
        grade: grade,
        school: profile.school || '',
        gender: profile.gender || '',
        prevStudent: 'Yes',
      }));
    } catch (error) {
      console.error('Error prefilling student form from selected profile:', error);
    }
  }
  // Updates the "Selected Student" summary text, used by both the new
  // radio-card list and the legacy dropdown picker.
  _setSelectedStudentText(text) {
    document.querySelectorAll('.selected-student-text').forEach(function (el) {
      el.textContent = text;
    });
  }
  // Marks a student as picked: flips the summary heading to "Selected
  // Student" and fills in the picked name/grade line.
  _markStudentSelected(text) {
    document.querySelectorAll('.selected-student-heading').forEach(function (el) {
      el.textContent = 'Selected Student';
    });
    this._setSelectedStudentText(text);
  }
  // Keeps the legacy #existing-students dropdown (and its custom display)
  // in sync when a profile is picked from the new radio-card list.
  _syncOldDropdownSelection(profile) {
    var selectBox = document.getElementById('existing-students');
    if (!selectBox || !Array.isArray(selectBox._filterData)) {
      return;
    }
    var wantName = (profile.studentName || '').trim().toLowerCase();
    var matchIndex = selectBox._filterData.findIndex(function (item) {
      return (item.studentName || '').trim().toLowerCase() === wantName;
    });
    if (matchIndex === -1) {
      return;
    }
    selectBox.selectedIndex = matchIndex + 1; // +1 for the "Select Student Name" placeholder option
    selectBox.dispatchEvent(new Event('change'));
  }
  // Reveals the student-details form wrapper and hides the choose-student
  // card, updating the section heading to match the current mode.
  _showCheckoutFormWrapper(headingText) {
    var chooseStudentCard = document.getElementById('choose-student-card');
    if (chooseStudentCard) chooseStudentCard.style.display = 'none';
    document.querySelectorAll('.checkout-form-wapper').forEach(function (el) {
      el.style.display = 'block';
    });
    var heading = document.getElementById('form-heading');
    if (heading) heading.textContent = headingText;
  }
  // Clears the student form for a brand-new profile.
  _resetForCreateNewStudent() {
    this._editingExistingStudent = false;
    var studentFirstName = document.getElementById('Student-First-Name');
    var studentLastName = document.getElementById('Student-Last-Name');
    var studentEmail = document.getElementById('Student-Email');
    var studentGrade = document.getElementById('Student-Grade');
    var studentSchool = document.getElementById('Student-School');
    var studentGender = document.getElementById('Student-Gender');
    var prevStudent = document.getElementById('prevStudent');
    if (studentFirstName) studentFirstName.value = '';
    if (studentLastName) studentLastName.value = '';
    if (studentEmail) studentEmail.value = '';
    if (studentGrade) studentGrade.value = '';
    if (studentSchool) studentSchool.value = '';
    if (studentGender) studentGender.value = '';
    if (prevStudent) prevStudent.value = '';
    localStorage.removeItem('checkOutBasicData');
    this._showCheckoutFormWrapper('Create New Student Profile');
  }
  // Wires the "+ Create New Student" card to open an empty student form.
  _bindCreateStudentContainerClick() {
    var createStudentContainer = document.querySelector('.create-student-container');
    if (!createStudentContainer || createStudentContainer._createStudentBound) {
      return;
    }
    createStudentContainer._createStudentBound = true;
    var $this = this;
    createStudentContainer.addEventListener('click', function () {
      $this._resetForCreateNewStudent();
    });
  }
  checkStudentBundleProgram(data) {
    const matchedProgram = this.$allBundlePrograms.find(
      (program) => program.studentName.replace(" ", "").toLowerCase() === (data.firstName.replace(" ", "").toLowerCase() + data.lastName.replace(" ", "").toLowerCase())
    );
    if (matchedProgram) {
      return true;
    } else {
      return false;
    }
  }
  checkBundlePurchaseFlow() {
    var studentFirstName = document.getElementById("Student-First-Name").value;
    var studentLastName = document.getElementById("Student-Last-Name").value;
    var studentEmail = document.getElementById("Student-Email").value;
    const matchedProgram = this.$allBundlePrograms.find(
      (program) => program.studentName.replace(" ", "").toLowerCase() === (studentFirstName.replace(" ", "").toLowerCase() + studentLastName.replace(" ", "").toLowerCase())
    );
    var preRegistrationTag = document.querySelectorAll(".pre-reg-tag")
    if (matchedProgram) {
      this.$selectedBundleProgram = matchedProgram;
      this.$isCheckoutFlow = "Bundle-Purchase";
      preRegistrationTag.forEach(preRegistrationTagEl => preRegistrationTagEl.style.display = "block");
    } else {
      this.$selectedBundleProgram = null;
      this.$isCheckoutFlow = "Normal";
      preRegistrationTag.forEach(preRegistrationTagEl => preRegistrationTagEl.style.display = "none");
    }
  }
  updateAddonProgram() {
    const addonProgram = this.$suppPro.find(
      (data) => data.upsellProgramId == 104
    );
    if (addonProgram == undefined) {
      return;
    }
    const title = document.querySelectorAll("[data-addon='title']");
    const price = document.querySelectorAll("[data-addon='price']");
    const discountPrice = document.querySelectorAll(
      "[data-addon='discount-price']"
    );
    const discount = document.querySelectorAll("[data-addon='discount']");
    const bundleProgram = document.querySelectorAll(".bundleProgram ");
    if (title.length > 0) {
      title.forEach((addon_title) => {
        addon_title.innerHTML = addonProgram.label;
      });
    }

    let disc_amount = addonProgram.disc_amount + this.discount_amount;
    let amount = addonProgram.amount + this.discount_amount;

    if (price.length > 0) {
      price.forEach((p) => {
        p.innerHTML = "$" + this.numberWithCommas(disc_amount);
      });
    }
    if (discountPrice.length > 0) {
      discountPrice.forEach((dp) => {
        dp.innerHTML = "$" + this.numberWithCommas(amount);
      });
    }
    if (discount.length > 0) {
      discount.forEach((d) => {
        d.innerHTML =
          "$" + this.numberWithCommas(disc_amount - amount);
      });
    }
    if (bundleProgram.length > 0) {
      bundleProgram.forEach((bp) => {
        bp.value = this.numberWithCommas(amount);
      });
    }
  }

  checkBackButtonEvent() {
    var query = window.location.search;
    var urlPar = new URLSearchParams(query);
    var returnType = urlPar.get("returnType");
    var ibackbutton = document.getElementById('backbuttonstate');
    var checkoutJson = localStorage.getItem("checkOutData");
    if (checkoutJson != undefined) {
      var paymentData = JSON.parse(checkoutJson);
    } else {
      return;
    }
    if ((returnType == "back" || ibackbutton.value == 1 || this.isWithinAWeek(paymentData.createdOn)) && checkoutJson != undefined) {
      return true;
    } else {
      return false;
    }
  }
  isWithinAWeek(dateString) {
    const date = new Date(dateString);
    const now = new Date();
    const oneWeekAgo = new Date();
    oneWeekAgo.setDate(now.getDate() - 7);
    return date >= oneWeekAgo && date <= now;
  }
  displayStudentInfo(display) {
    document.querySelectorAll('.student-info-container').forEach(el => el.style.display = display)
    if (classDetailsStripe.isMobile()) {
      document.querySelectorAll('.student-info-container-mobile').forEach(el => el.style.display = display)
    }
    var localCheckOutData = localStorage.getItem('checkOutBasicData')
    if (localCheckOutData != undefined) {
      localCheckOutData = JSON.parse(localCheckOutData);
      let firstNameEls = document.querySelectorAll("[data-student='first-name']")
      if (firstNameEls.length > 0) {
        firstNameEls.forEach(El => {
          El.innerHTML = localCheckOutData.firstName;
        })
      }

      let lastNameEls = document.querySelectorAll("[data-student='last-name']")
      if (lastNameEls.length > 0) {
        lastNameEls.forEach(El => {
          El.innerHTML = localCheckOutData.lastName;
        })
      }

      let emailEls = document.querySelectorAll("[data-student='email']")
      if (emailEls.length > 0) {
        emailEls.forEach(El => {
          El.innerHTML = localCheckOutData.studentEmail;
        })
      }

      let schoolEls = document.querySelectorAll("[data-student='school']")
      if (schoolEls.length > 0) {
        schoolEls.forEach(El => {
          El.innerHTML = localCheckOutData.school;
        })
      }

      let gradeEls = document.querySelectorAll("[data-student='grade']")
      if (gradeEls.length > 0) {
        gradeEls.forEach(El => {
          El.innerHTML = localCheckOutData.grade;
        })
      }

      let genderEls = document.querySelectorAll("[data-student='gender']")
      if (genderEls.length > 0) {
        genderEls.forEach(El => {
          El.innerHTML = localCheckOutData.gender;
        })
      }


    }
  }
  updateCheckOutData(checkoutData) {
    try {
      var localCheckoutData = localStorage.getItem('checkOutData');
      if (checkoutData != null && localCheckoutData != null) {
        checkoutData = {
          ...JSON.parse(localCheckoutData),
          ...checkoutData
        }
      }
      localStorage.setItem("checkOutData", JSON.stringify(checkoutData));
      this.persistSemesterCart();
    } catch (e) {
      console.warn("Failed to update checkout data:", e);
    }
  }

  // Keeps the latest semester checkout available for the header cart.
  // checkOutData is still the active checkout and can be replaced by summer.
  persistSemesterCart() {
    try {
      var raw = localStorage.getItem("checkOutData");
      if (!raw) return;
      var data = JSON.parse(raw);
      if (!data || typeof data !== "object" || !data.levelId) return;
      data.cartType = "semester";
      data.checkoutPath = window.location.pathname;
      if (!data.createdOn) data.createdOn = new Date().toISOString();
      localStorage.setItem("semesterCartData", JSON.stringify(data));
      this.saveSemesterCartUpdate();
    } catch (e) {
      console.warn("Failed to save semester cart:", e);
    }
  }

  // Saves location, class time, and add-ons before pay so another device can
  // rebuild the header cart from the API. successUrl is omitted on purpose:
  // the cart-save route runs only when cartUpdate is true and successUrl is empty.
  saveSemesterCartUpdate() {
    clearTimeout(this._cartUpdateTimer);
    this._cartUpdateTimer = setTimeout(() => this.postSemesterCartUpdate(), 250);
  }

  postSemesterCartUpdate() {
    try {
      var data = null;
      try {
        data = JSON.parse(localStorage.getItem("checkOutData") || "null");
      } catch (e) {
        return;
      }
      var checkoutId = data?.checkoutData?.checkoutId;
      if (!checkoutId || !window.BDC_API?.paymentCheckout || typeof bdcFetch !== "function") return;
      var payload = { checkoutId: checkoutId, cartUpdate: true };
      if (data.location) payload.location = data.location;
      if (data.classUniqueId) payload.classUniqueId = data.classUniqueId;
      if (Array.isArray(data.upsellProgramIds)) payload.upsellProgramIds = data.upsellProgramIds;
      if (!payload.location && !payload.classUniqueId && !payload.upsellProgramIds) return;
      bdcFetch(`${window.BDC_API.paymentCheckout}checkoutUrlForStandard`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      }).catch(function (error) {
        console.warn("Failed to save semester cart choices:", error);
      });
    } catch (e) {
      console.warn("Failed to save semester cart choices:", e);
    }
  }

  // Clear stale per-checkout localStorage when the user returns to this page
  // from a successful Stripe payment. The Stripe success URL points to
  // /payment-confirmation, while the cancel URL points back here with
  // returnType=back, so referrer-based detection won't false-trigger on
  // cancellation. Other localStorage keys (parent/UTM/referral/memberstack
  // etc.) are intentionally left untouched.
  _clearStaleCheckoutAfterPayment() {
    try {
      var referrer = document.referrer || "";
      var query = new URLSearchParams(window.location.search);
      var cameFromConfirmation = referrer.indexOf("/payment-confirmation") !== -1;
      var isCancelReturn = query.get("returnType") === "back";
      if (cameFromConfirmation && !isCancelReturn) {
        localStorage.removeItem("checkOutData");
        localStorage.removeItem("checkOutBasicData");
        localStorage.removeItem("semesterCartData");
      }
    } catch (e) {
      console.warn("Failed to clear stale checkout localStorage:", e);
    }
  }
  // Wipe addon/brief slices from checkOutData so a Chrome back from Stripe
  // returns the cart to the bare class price; student form fields and other
  // restore data stay intact.
  _clearAddonAndBriefSelectionsFromStorage() {
    try {
      var raw = localStorage.getItem("checkOutData");
      if (!raw) return;
      var data = JSON.parse(raw);
      if (!data || typeof data !== "object") return;
      delete data.upsellProgramIds;
      delete data.suppPro;
      delete data.selectedProgram;
      delete data.selectedBriefs;
      localStorage.setItem("checkOutData", JSON.stringify(data));
      this.persistSemesterCart();
    } catch (e) {
      console.warn("Failed to clear addon/brief selections from checkOutData:", e);
    }
  }
  // Full reset of addon + brief selections on back-from-Stripe. Handles the
  // BFCache case where $selectedProgram/selectedBriefs stay in memory and the
  // sidebar/addon checkboxes/brief radios stay visually selected. Mirrors a
  // fresh page load: bare class price, no addons ticked, no briefs ticked.
  _resetUpsellAndBriefSelections() {
    try {
      // In-memory state
      this.selectedBriefs = [];
      this.$selectedProgram = [];

      // Uncheck every addon checkbox so the program cards look unselected
      document.querySelectorAll('[programDetailId]').forEach(function (checkbox) {
        checkbox.checked = false;
      });

      // Reset brief cards: drop selection ring + reset version radios/styling
      document.querySelectorAll('.brief-card').forEach(function (card) {
        card.classList.remove('brown-red-border');
        var fullDiv = card.querySelector('[data-briefs-checkout="full-version"]');
        var lightDiv = card.querySelector('[data-briefs-checkout="light-version"]');
        var fullRadio = card.querySelector('input[value="full"]');
        var lightRadio = card.querySelector('input[value="light"]');
        if (fullDiv) fullDiv.className = 'brief-pricing-info-wrapper not-selected-white';
        if (lightDiv) lightDiv.className = 'brief-pricing-info-wrapper not-selected-white';
        if (fullRadio) fullRadio.checked = false;
        if (lightRadio) lightRadio.checked = false;
      });

      // Clear hidden upsell ids input so getSelectedBundleProgram returns []
      var suppProIdE = document.getElementById('suppProIds');
      if (suppProIdE) {
        suppProIdE.value = '[]';
      }

      // Empty sidebar brief + addon lists
      if (typeof this.updateBriefsListInOrderDetails === 'function') {
        this.updateBriefsListInOrderDetails();
      }
      if (typeof this.displaySelectedSuppProgram === 'function') {
        this.displaySelectedSuppProgram([]);
      }

      // Repaint deposit + total in old order summary before hideShowNewStudentFee
      // (that path reads .total_price and would keep stale BFCache amounts).
      this._refreshDefaultDepositDisplay();

      // Switch to the no-addons order summary
      if (typeof this.hideShowNewStudentFee === 'function') {
        this.hideShowNewStudentFee('grid');
      }

      // Strip stale selections from localStorage
      this._clearAddonAndBriefSelectionsFromStorage();
    } catch (e) {
      console.warn('Failed to reset upsell/brief selections:', e);
    }
  }
  // Reset Deposit (Due Now) and Total Deposit Due Now in bundle-order-details-old-div
  // after Chrome back from Stripe; BFCache can leave inflated addon/card-fee values.
  _refreshDefaultDepositDisplay() {
    var totalAmountInput = document.getElementById('totalAmount');
    var coreProductPrice = document.getElementById('core_product_price');
    if (totalAmountInput && coreProductPrice) {
      var coreVal = parseFloat(String(coreProductPrice.value).replace(/,/g, '')) || 0;
      if (this.$isCheckoutFlow === 'Bundle-Purchase') {
        totalAmountInput.value = 0;
      } else {
        totalAmountInput.value = coreVal;
      }
    }

    if (typeof this.updateAmount === 'function') {
      this.updateAmount(0);
    }
    if (typeof this.updateDepositePriceForBundle === 'function') {
      this.updateDepositePriceForBundle();
    }

    var $this = this;
    document.querySelectorAll('.bundle-order-details-old-div').forEach(function (oldSummary) {
      var depositEl = oldSummary.querySelector('[data-stripe="totalDepositPrice"]');
      var totalPriceEl = oldSummary.querySelector('.total_price');
      var addonDepositEl = oldSummary.querySelector('[data-stripe="addon-deposit-price"]');
      if (!depositEl || !totalPriceEl) {
        return;
      }

      var rawAttr = depositEl.getAttribute('data-stripe-price') || '0';
      var baseDeposit = parseFloat(String(rawAttr).replace(/,/g, '').replace(/\$/g, '')) || 0;
      if ($this.$isCheckoutFlow === 'Bundle-Purchase') {
        baseDeposit = 0;
      }

      var depositText = (depositEl.textContent || '').trim();
      var depositNum = parseFloat(depositText.replace(/[^0-9.]/g, '')) || 0;
      if (depositText.toLowerCase().indexOf('free') !== -1) {
        depositNum = 0;
      }

      var prevCheckbox = oldSummary.querySelector('.prev_student_checkbox');
      var totalDue = depositNum;
      if (prevCheckbox && prevCheckbox.checked) {
        totalDue += 100;
      }

      var totalFormatted =
        totalDue === 0
          ? 'Free'
          : '$' + $this.numberWithCommas($this.trimToTwoDecimals(totalDue));
      // Semester Tuition row shows rate-sheet tuition once loaded, not the deposit
      if (!bdcRenderTuitionPrice(!!(prevCheckbox && prevCheckbox.checked))) {
        totalPriceEl.innerHTML = totalFormatted;
      }

      if (addonDepositEl && $this.$isCheckoutFlow !== 'Bundle-Purchase') {
        addonDepositEl.innerHTML =
          baseDeposit === 0
            ? 'Free'
            : '$' + $this.numberWithCommas($this.trimToTwoDecimals(baseDeposit));
      }
    });

    var grayElem = document.querySelector('.current-price-gray');
    var depositRef = document.querySelector(
      ".bundle-order-details-old-div [data-stripe='totalDepositPrice']"
    );
    if (grayElem && depositRef) {
      grayElem.innerHTML = depositRef.innerHTML;
    }

    if (typeof Utils !== 'undefined' && Utils.calculateDiscountPrice) {
      Utils.calculateDiscountPrice();
    }
  }
  updateSupplementaryProgramData(suppProData) {
    if (suppProData != null && suppProData.length > 0) {
      // this.$suppPro, Update unique supplementary program data based on upsellProgramId
      this.$suppPro.push(...suppProData);
      this.$suppPro = this.$suppPro.filter((item, index, self) =>
        index === self.findIndex((obj) => obj.upsellProgramId === item.upsellProgramId)
      );
    } else {
      console.error("Supplementary program data is empty or not available.");
    }
  }

  createBundlePrograms(academicData) {
    var academicData = academicData;
    if (!Array.isArray(academicData) || academicData.length === 0) {
      this.hideUpsellModalAndData();
      return;
    }
    const cardContainer = document.querySelector(
      "[data-upSell='card-container']"
    );
    const modalCardContainer = document.querySelector(
      "[data-upSell='modal-card-container']"
    );
    const hasBanner = document.querySelector(
      ".banner-price-flex-wapper, .banner-price-flex-wrapper"
    );
    // Do not render into page card container for new flow.
    if (!modalCardContainer && !hasBanner) {
      return;
    }
    if (modalCardContainer) {
      modalCardContainer.innerHTML = ""; // Clear existing modal content
    }
    if (cardContainer) {
      cardContainer.innerHTML = ""; // Clear existing page content
    }
    // remove remove session data based on summerSessionId 2
    academicData = academicData.filter((item) => {
      return (
        item &&
        Array.isArray(item.upsellPrograms) &&
        item.upsellPrograms.length > 0 &&
        item.sessionId !== 2
      );
    });
    if (academicData.length === 0) {
      this.hideUpsellModalAndData();
      return;
    }
    // If these sections were hidden during a previous failed/empty response,
    // make them visible again before rendering valid upsell data.
    const showSelectors = [
      "[data-upSell='card-container']",
      "[data-upSell='modal-card-container']",
      ".banner-price-flex-wapper",
      ".banner-price-flex-wrapper",
      ".payment-gateway-banner.summer.banner-discount",
      ".payment-gateway-banner",
    ];
    showSelectors.forEach((selector) => {
      document.querySelectorAll(selector).forEach((el) => {
        el.style.display = "";
      });
    });

    academicData.forEach((item) => {
      var currentSessionId = item.sessionId;
      var bannerData = Array.isArray(item.upsellPrograms) ? item.upsellPrograms : [];
      var coreData = item.upsellPrograms.find(
        (bundle) => Number(bundle.sessionId) === Number(currentSessionId)
      );
      if (!coreData && item.upsellPrograms.length > 0) {
        coreData = item.upsellPrograms[0];
      }
      if (!coreData) {
        return;
      }
      
      // Select  [data-stripe='totalDepositPrice'] and get data-stripe-price attribute value
      //var totalDepositPriceEl = document.querySelector("[data-stripe='totalDepositPrice']");
      //var coreDepositPrice = 0;
      //if (totalDepositPriceEl) {
        //var dataStripePrice = parseFloat(totalDepositPriceEl.getAttribute("data-stripe-price") || "0");
        //var coreAmount = parseFloat(coreData.amount || "0");
        // removed deposit amount
        //coreData.amount = coreAmount - dataStripePrice;
      //}
      
      this.$coreData = coreData;
      var bundlePopUpText = creEl("p", "bundle-pop-up-text");
      bundlePopUpText.innerHTML = "*To get the bundle benefits, a future session must be selected and the full tuition is due at class registration.";

      var addonHeading = creEl('p', 'bundle-sem-title-medium')
      addonHeading.innerHTML = "Add Future Session(s) "
      var addonSubHeading = creEl("span", "poppins-para bundle-sem-text");
      addonSubHeading.innerHTML = "(select at least one to bundle)";
      addonHeading.appendChild(addonSubHeading)
      if (this.$isCheckoutFlow === "Bundle-Purchase") {
        // Store original coreData values for future restoration
        if (coreData._originalAmount === undefined && coreData._originalDiscAmount === undefined) {
          coreData._originalAmount = coreData.amount;
          coreData._originalDiscAmount = coreData.disc_amount;
        }
        // Set core program amount and disc_amount to 0
        coreData.amount = 0;
        coreData.disc_amount = 0;
        this.$selectedProgram = [coreData, ...this.$selectedProgram.filter(prog => prog.upsellProgramId !== coreData.upsellProgramId)];
      } else {
        // Restore original coreData values if available
        if (coreData._originalAmount !== undefined && coreData._originalDiscAmount !== undefined) {
          coreData.amount = coreData._originalAmount;
          coreData.disc_amount = coreData._originalDiscAmount;
        } else {
          // Store original values for future restoration
          coreData._originalAmount = coreData.amount;
          coreData._originalDiscAmount = coreData.disc_amount;
        }
      }

      if (modalCardContainer) {
        modalCardContainer.appendChild(bundlePopUpText.cloneNode(true));
        modalCardContainer.appendChild(addonHeading.cloneNode(true));
        const modalBannerRow = creEl("div", "banner-price-flex-wapper");
        modalCardContainer.appendChild(modalBannerRow);
      }
      this.renderBannerPriceLayout(bannerData);
      this.displayTotalDiscount(item.upsellPrograms);
    });
    this.disableEnableBuyNowButton();
  }

  // Fills static Webflow `.banner-price-flex-wapper` with API-driven layout:
  // [total] | [program 1] + [program 2] + …
  renderBannerPriceLayout(bundleData) {
    const wrappers = document.querySelectorAll(
      ".banner-price-flex-wapper, .banner-price-flex-wrapper"
    );
    if (wrappers.length === 0) {
      return;
    }
    // Preserve API order
    const programs = (Array.isArray(bundleData) ? [...bundleData] : []).filter(
      (p) => p
    );
    wrappers.forEach((wrap) => {
      wrap.innerHTML = "";
    });
    if (programs.length === 0) {
      return;
    }

    const discTotal = programs.reduce((acc, p) => acc + (Number(p.disc_amount) || 0), 0);
    const amountTotal = programs.reduce((acc, p) => acc + (Number(p.amount) || 0), 0);

    wrappers.forEach((wrap) => {
      const totalCard = creEl("div", "banner-price-total-info-card");
      const totalGray = creEl("div", "bundle-sem-popup-price-gray-del");
      totalGray.setAttribute("data-addon", "price");
      totalGray.textContent = "$" + this.numberWithCommas(discTotal);
      const totalRed = creEl("div", "bundle-sem-pop-up-total-price-text");
      totalRed.setAttribute("data-addon", "discount-price");
      totalRed.textContent = "$" + this.numberWithCommas(amountTotal);
      totalCard.appendChild(totalGray);
      totalCard.appendChild(totalRed);
      wrap.appendChild(totalCard);

      const divider = creEl("div", "vertical-divider");
      wrap.appendChild(divider);

      programs.forEach((p, i) => {
        const programCard = creEl("div", "banner-price-info-card");
        const input = creEl("input", "bundle-sem-checkbox bundleProgram");
        input.type = "checkbox";
        input.name = "bundle-sem";
        input.setAttribute("programDetailId", p.upsellProgramId);
        input.value = p.amount != null ? String(p.amount) : "0";
        input.style.display = "none";
        programCard.appendChild(input);

        const gray = creEl("div", "bundle-sem-popup-price-gray-del");
        gray.setAttribute("data-addon", "price");
        gray.textContent = p.disc_amount != null
          ? "$" + this.numberWithCommas(p.disc_amount)
          : "";
        const red = creEl("div", "bundle-sem-pop-up-price-text-red");
        red.setAttribute("data-addon", "discount-price");
        red.textContent = p.amount != null
          ? "$" + this.numberWithCommas(p.amount)
          : "";
        const desc = creEl("div", "bundle-sem-dec-small");
        desc.textContent = (p.desc || "").trim();
        if (i === 0) {
          const grayWrap = creEl("div", "banner-price");
          grayWrap.appendChild(gray);
          programCard.appendChild(grayWrap);

          const dividerWrap = creEl("div", "banner-divider-wapper");
          const innerDivider = creEl("div", "vertical-divider");
          const priceWrap = creEl("div", "banner-price");
          priceWrap.appendChild(red);
          priceWrap.appendChild(desc);
          dividerWrap.appendChild(innerDivider);
          dividerWrap.appendChild(priceWrap);
          programCard.appendChild(dividerWrap);
        } else {
          programCard.appendChild(gray);
          programCard.appendChild(red);
          programCard.appendChild(desc);
        }

        this._bindUpsellSelection(input, p, programCard);
        wrap.appendChild(programCard);

        if (i < programs.length - 1) {
          const plusBlock = creEl("div", "plus-icon-wrapper");
          const plusP = creEl("p", "plus-icon");
          plusP.textContent = "+";
          plusBlock.appendChild(plusP);
          wrap.appendChild(plusBlock);
        }
      });
    });
  }

  // Shared selection behavior for list rows and banner price cards
  _bindUpsellSelection(input, programData, borderEl) {
    var $this = this;
    input.addEventListener("change", (event) => {
      event.preventDefault();
      if (event.target.checked) {
        if (!this.$selectedProgram.includes(programData)) {
          this.$selectedProgram.push(programData);
        }
        borderEl.classList.add("border-brown-red");
      } else {
        this.$selectedProgram = this.$selectedProgram.filter(
          (program) => program.upsellProgramId !== programData.upsellProgramId
        );
        borderEl.classList.remove("border-brown-red");
      }

      const allCheckboxes = document.querySelectorAll("[programDetailId]");
      allCheckboxes.forEach((checkbox) => {
        if (checkbox.getAttribute("programDetailId") == programData.upsellProgramId) {
          checkbox.checked = event.target.checked;
          const cardContainerEl = checkbox.closest(
            ".bundle-sem-content-flex-container, .banner-price-info-card"
          );
          cardContainerEl?.classList.toggle("border-brown-red", event.target.checked);
        }
      });

      $this.updateCoreData("upsell");
      $this.disableEnableBuyNowButton(false);
      $this.updateAmount(event.target.value);
      let paymentTab = document.querySelectorAll(".payment-cards-tab-link");
      if (paymentTab.length > 0) {
        paymentTab[0].click();
      }
      $this.hideShowNewStudentFee("none");
      $this.updateCheckOutData({
        upsellProgramIds: $this.$selectedProgram.map(item => item.upsellProgramId),
        suppPro: $this.$suppPro,
        selectedProgram: $this.$selectedProgram
      });
      $this.$oldSelectedProgram = $this.$selectedProgram;
      $this.resetPaymentOption();
    });
    if (input.checked) {
      borderEl.classList.add("border-brown-red");
    }
  }

  displayTotalDiscount(bundleData) {
    const programs = Array.isArray(bundleData) ? bundleData : [];
    const totalDiscount = programs.reduce((acc, bundle) => {
      const amount = Number(bundle.portal_amount) || 0;
      const discAmount = Number(bundle.portal_disc_amount) || 0;
      return acc + (discAmount - amount);
    }, 0);
    const discountEl = document.querySelectorAll('[data-addon="discount"]')
    discountEl.forEach(el => {
      el.innerHTML = "$" + this.numberWithCommas(totalDiscount);
    })

    // Popup title: second upsell program label (e.g. "Summer 2027")
    const secondLabel = programs[1] && programs[1].label ? programs[1].label : "";
    if (secondLabel) {
      document.querySelectorAll('[data-upsell-popup="bundle-tittle"]').forEach((el) => {
        el.textContent = secondLabel;
      });
    }

    // Card title: "{label} + {label2}!" (e.g. "Winter/Spring + Summer 2027!")
    const firstLabel = programs[0] && programs[0].label ? programs[0].label : "";
    if (firstLabel && secondLabel) {
      const bothTitle = firstLabel + " + " + secondLabel + "!";
      document.querySelectorAll('[data-upsell-card="both-upsell-tittle"]').forEach((el) => {
        el.textContent = bothTitle;
      });
    }
  }

  createBundleCard(singleBundleData, type = "upsell", position = "", coreData) {
    var $this = this;
    var flexContainer = creEl("div", "bundle-sem-content-flex-container");
    // Container
    if (position == "page") {
      flexContainer = creEl("div", "bundle-sem-info-flex-wrapper margin-bottom-10");
    }

    if (type !== "upsell") flexContainer.classList.add("border-brown-red");

    // Checkbox + title/info
    const textWithCheckbox = creEl("div", "bundle-sem-text-with-checkbox");

    // Checkbox
    const input = creEl("input", "bundle-sem-checkbox bundleProgram");
    input.type = "checkbox";
    input.name = "bundle-sem";
    input.setAttribute("programDetailId", singleBundleData.upsellProgramId);
    input.value = singleBundleData.amount ? singleBundleData.amount : "3350";
    if (type !== "upsell") {
      input.checked = true;
      input.setAttribute("disabled", true);

    }

    // Title and info
    const titleInfoDiv = creEl("div");
    const titleP = creEl("p", "bundle-sem-title");
    titleP.textContent = (singleBundleData.label)
      ? `${singleBundleData.label} (${singleBundleData.yearId})`
      : "Winter/Spring (2026)";
    const infoP = creEl("p", "bundle-sem-info");
    infoP.textContent = (singleBundleData.desc)
      ? (singleBundleData.desc || "")
      : "Winter/Spring Tuition + Early Bird (With Deposit)";
    titleInfoDiv.appendChild(titleP);
    titleInfoDiv.appendChild(infoP);

    textWithCheckbox.appendChild(input);
    textWithCheckbox.appendChild(titleInfoDiv);

    // Price
    const priceFlex = creEl("div", "bundle-sem-popup-price-flex-wrapper");
    const originalPrice = creEl("div", "bundle-sem-popup-price-gray");
    originalPrice.setAttribute("data-addon", "price");
    originalPrice.textContent = singleBundleData.disc_amount
      ? `$${this.numberWithCommas(singleBundleData.disc_amount)}`
      : "Purchased";
    const discountPrice = creEl("div", "bundle-sem-pop-up-price-text");
    discountPrice.setAttribute("data-addon", "discount-price");
    //let amount = (type !== "upsell") ? parseFloat(singleBundleData.amount) + parseFloat(this.amount) : singleBundleData.amount;
    // removed deposit amount
    let amount = singleBundleData.amount;
    discountPrice.textContent = singleBundleData.amount
      ? `$${this.numberWithCommas(amount)}`
      : "";
    priceFlex.appendChild(originalPrice);
    priceFlex.appendChild(discountPrice);

    // Assemble
    flexContainer.appendChild(textWithCheckbox);
    flexContainer.appendChild(priceFlex);

    // Checkbox logic
    input.addEventListener("change", (event) => {
      event.preventDefault();
      if (event.target.checked) {
        if (!this.$selectedProgram.includes(singleBundleData)) {
          this.$selectedProgram.push(singleBundleData);
          // console.log("push selected program", this.$selectedProgram)
        }
        flexContainer.classList.add("border-brown-red");
      } else {
        this.$selectedProgram = this.$selectedProgram.filter(
          (program) => program.upsellProgramId !== singleBundleData.upsellProgramId
        );
        // console.log("single pop selected program", this.$selectedProgram)
        flexContainer.classList.remove("border-brown-red");
      }

      // Updating all checkbox for the same program id checked checkbox
      const allCheckboxes = document.querySelectorAll("[programDetailId]");
      allCheckboxes.forEach((checkbox) => {
        if (checkbox.getAttribute("programDetailId") == singleBundleData.upsellProgramId) {
          checkbox.checked = event.target.checked;
          checkbox.closest(".bundle-sem-content-flex-container")?.classList.toggle("border-brown-red", event.target.checked);
        }
      });


      // If this is a bundle (upsell), manage coreData in $selectedProgram
      $this.updateCoreData(type);
      $this.disableEnableBuyNowButton(false)
      //console.log("Final pop selected program", this.$selectedProgram)
      // Update the cart
      $this.updateAmount(event.target.value);
      let paymentTab = document.querySelectorAll(".payment-cards-tab-link");
      paymentTab[0].click();
      $this.hideShowNewStudentFee("none");
      //window.scrollTo({ top: 0, behavior: "smooth" });
      $this.updateCheckOutData({ upsellProgramIds: $this.$selectedProgram.map(item => item.upsellProgramId), suppPro: $this.$suppPro, selectedProgram: $this.$selectedProgram });
      $this.$oldSelectedProgram = $this.$selectedProgram;
      $this.resetPaymentOption();

    });
    if (input.checked) {
      flexContainer.classList.add("border-brown-red");
    }

    return flexContainer;
  }

  resetPaymentOption() {
    // Trigger click event for payment class tab
    //if(this.$selectedProgram.length - 1 > 0){
    // trigger click event class name class-time-with-brown-white-style
    let paymentClassTab = document.querySelectorAll(".class-time-with-brown-white-style");
    if (paymentClassTab.length > 0) {
      paymentClassTab[0].click();
      // event trigger click event
      paymentClassTab[0].dispatchEvent(new Event('click'));
    }
    //}
  }
  // Handling core data program if upsell program selected or not.
  updateCoreData(type = "upsell") {
    var coreData = this.$coreData;
    if (type == "upsell" && coreData && coreData.upsellProgramId) {
      const isBundleSelected = this.$selectedProgram.some(
        (program) => program.upsellProgramId !== coreData.upsellProgramId
      );
      const isCoreSelected = this.$selectedProgram.some(
        (program) => program.upsellProgramId === coreData.upsellProgramId
      );
      if (isBundleSelected) {
        if (!this.$selectedProgram.includes(coreData)) {
          if (!isCoreSelected) {
            this.$selectedProgram.push(coreData);
          }
        }
      } else {
        this.$selectedProgram = this.$selectedProgram.filter(
          (program) => program.upsellProgramId !== coreData.upsellProgramId
        );
      }
    }
  }
  _getBannerAutoUpsellPrograms() {
    const coreLabel = String((this.$coreData && this.$coreData.label) || "").trim().toLowerCase();
    return (Array.isArray(this.$suppPro) ? this.$suppPro : []).filter((program) => {
      if (!program || program.upsellProgramId == null) {
        return false;
      }
      if (coreLabel) {
        var label = String(program.label || "").trim().toLowerCase();
        if (label === coreLabel) {
          return false;
        }
      }
      return true;
    });
  }

  // Returns true when every non-core banner upsell program is currently selected
  // (i.e. the wine-red banner button shows "Remove" and the bundle is "added").
  _isBundleFullyAdded() {
    const coreId = this.$coreData && this.$coreData.upsellProgramId;
    const selectedById = new Set(
      (Array.isArray(this.$selectedProgram) ? this.$selectedProgram : [])
        .map((program) => program && program.upsellProgramId)
        .filter((id) => id != null)
    );
    const bannerProgramIds = this._getBannerAutoUpsellPrograms()
      .map((p) => p && p.upsellProgramId)
      .filter((id) => id != null && id !== coreId);
    return (
      bannerProgramIds.length > 0 &&
      bannerProgramIds.every((id) => selectedById.has(id))
    );
  }

  _syncWineRedBannerButtonLabels() {
    const allSelected = this._isBundleFullyAdded();

    document.querySelectorAll(".Button-wine-red, .button-wine-red").forEach((button) => {
      button.innerHTML = allSelected ? "Remove" : "Add to Cart";
      button.classList.toggle("gray", allSelected);
      button.classList.remove("disabled");
    });

    this._syncBundlePurchaseCheckoutButton(allSelected);
  }

  // Swap the bottom CTA between "Pre-Register" (#pre_registration_btn) and
  // "Pay Now" (#submit-class) depending on whether the bundle is added.
  // Both buttons trigger the same checkout handler; this is purely a
  // display:none / display:block toggle so users see the correct intent.
  _syncBundlePurchaseCheckoutButton(bundleAdded) {
    if (this.$isCheckoutFlow !== "Bundle-Purchase") {
      return;
    }
    const preRegistrationBtn = document.getElementById("pre_registration_btn");
    const submitClassPayment = document.getElementById("submit-class");
    if (!preRegistrationBtn || !submitClassPayment) {
      return;
    }
    // Only manage visibility once a class time has been selected; otherwise
    // both buttons should remain in the hidden state controlled by updateClassTimes.
    const classTimeSelected = document.querySelector(
      ".class-time.class-time-with-brown-white-style"
    );
    if (!classTimeSelected) {
      return;
    }
    // Avoid clobbering transient states (e.g. "Processing..." during checkout).
    if (preRegistrationBtn.disabled || submitClassPayment.disabled) {
      return;
    }
    if (bundleAdded) {
      preRegistrationBtn.classList.add("hide");
      preRegistrationBtn.style.display = "none";
      submitClassPayment.style.display = "block";
    } else {
      preRegistrationBtn.classList.remove("hide");
      preRegistrationBtn.style.display = "";
      submitClassPayment.style.display = "none";
    }
  }

  disableEnableBuyNowButton(isUpdateText = true) {
    const buyNowButton = document.querySelectorAll(
      ".add-to-cart, .bundle-add-to-cart, .Button-wine-red, .button-wine-red"
    );
    buyNowButton.forEach((button) => {
      const isWine =
        button.classList.contains("Button-wine-red") ||
        button.classList.contains("button-wine-red");
      if (isWine) {
        return;
      }
      if (isUpdateText !== false) {
        button.innerHTML = "Add to Cart";
      }
      button.classList.remove("disabled");
    });
    this._syncWineRedBannerButtonLabels();
  }
  // display Original Price 
  updateOriginPrice() {
    const container = document.querySelectorAll('[data-upsell="original-tution-fee"]');
    if (container.length === 0) return;

    // Clear existing content
    container.forEach(el => {
      el.innerHTML = "";
    });

    // Always show core program first if selected
    const selected = [...this.$selectedProgram];
    const core = this.$coreData;
    let programs = [];

    if (core && selected.some(p => p.upsellProgramId === core.upsellProgramId)) {
      programs.push(core);
      programs = programs.concat(selected.filter(p => p.upsellProgramId !== core.upsellProgramId));
    } else {
      programs = selected;
    }

    let tuitionTotal = 0;

    programs.forEach(program => {
      const grid = creEl("div", "cart-grid-wrapper");
      const label = creEl("p", "main-text order-details");
      label.textContent = "Tuition " + program.label || "Tuition";
      const priceWrap = creEl("div", "w-embed");
      const price = creEl("p", "main-text order-details-price");
      price.textContent = "$" + this.numberWithCommas(this.trimToTwoDecimals(Number(program.disc_amount)));
      priceWrap.appendChild(price);
      grid.appendChild(label);
      grid.appendChild(priceWrap);
      container.forEach(el => {
        el.appendChild(grid);
      });
      tuitionTotal += Number(program.disc_amount) || 0;
    });

    // Tuition Total
    const totalGrid = creEl("div", "cart-grid-wrapper");
    const totalLabel = creEl("p", "main-text order-details");
    totalLabel.textContent = "Tuition Total";
    const totalWrap = creEl("div", "w-embed");
    const totalPrice = creEl("p", "main-text order-details-price");
    totalPrice.textContent = "$" + this.numberWithCommas(this.trimToTwoDecimals(tuitionTotal));
    totalWrap.appendChild(totalPrice);
    totalGrid.appendChild(totalLabel);
    totalGrid.appendChild(totalWrap);
    container.forEach(el => {
      el.appendChild(totalGrid);
    });

    // New Student Fee (if not previous student)
    //if (!this.$isPrevStudent) {
      const feeGrid = creEl("div", "cart-grid-wrapper");
      const feeLabel = creEl("p", "main-text order-details");
      feeLabel.textContent = "New Student Fee";
      const feeWrap = creEl("div", "w-embed");
      const feePrice = creEl("p", "main-text order-details-price");
      feePrice.textContent = "$100";
      feeWrap.appendChild(feePrice);
      feeGrid.appendChild(feeLabel);
      feeGrid.appendChild(feeWrap);
      container.forEach(el => {
        el.appendChild(feeGrid);
      });
   // }
  }
  updateCountdown(countdownTargetDate, registrationBeginDate, preRegistrationBeginDate) {
    // Delegates to the shared countdown helper.
    bdcWritePreRegCountdown(countdownTargetDate, registrationBeginDate, preRegistrationBeginDate);
  }
  initBriefs() {
    this.selectedBriefs = [];
    this.getBriefs();
    this.addCloseModalHandler();
  }
  addCloseModalHandler() {
    if (this.closeBtn) {
      this.closeBtn.addEventListener("click", () => {
        this.modal.style.display = "none";
        this.iframe.src = "";
      });
    }
  }
  async getBriefs() {
    this.showLoading();
    try {
      const response = await this.fetchData('getTopicsDetails');
      if (response && response.topics) {
        if (response.topics.length === 0) {
          this.showError('No briefs are currently available.');
        } else {
          this.renderBriefs(response.topics);
          this.attachPreviewHandlers(response.topics);
        }
      } else {
        console.error('No briefs data received');
        this.showError('Unable to load briefs. Please try again later.');
      }
    } catch (error) {
      console.error('Error fetching briefs:', error);
      this.showError('Network error. Please check your connection and try again.');
    }
  }
  renderBriefs(topics) {
    // Select all containers for briefs checkout
    const containers = document.querySelectorAll('[data-briefs-checkout="select-briefs"]');
    containers.forEach(container => {
      container.innerHTML = '';
    });
    if (containers.length === 0) {
      console.error('Briefs container not found');
      return;
    }
    // Clear existing content
    // Sort topics by topic_order
    const sortedTopics = topics.sort((a, b) => (a.topic_order || 0) - (b.topic_order || 0));

    // Create brief cards for each container
    containers.forEach(container => {
      sortedTopics.forEach((topic, index) => {
        const briefCard = this.createBriefCard(topic, false); // No default selection
        container.appendChild(briefCard);
      });
    });
  }
  createBriefCard(topic, isSelected = false) {
    const card = document.createElement('div');
    card.className = `brief-card supp-pdf ${isSelected ? 'brown-red-border' : ''}`;
    card.dataset.topicId = topic.topicId;

    const fullVersion = topic.full_version || {};
    const lightVersion = topic.light_version || {};

    card.innerHTML = `
            <div class="brief-flex-wrapper">
                <div class="brief-title-black">${topic.topicName}</div>
                <a href="#" class="button preview-brief w-button" data-topic-id="${topic.topicId}">View Brief</a>
            </div>
            <div data-briefs-checkout="full-version" class="brief-pricing-info-wrapper ${isSelected ? 'selected-border-red' : 'not-selected-white'}">
                <div class="brief-pricing-info-flex">
                    <div class="brief-inner-flex">
                        <label class="no-margin-bottom w-radio">
                            <input type="radio" data-name="Radio" name="radio-${topic.topicId}" 
                                   class="w-form-formradioinput w-radio-input" value="full" ${isSelected ? 'checked' : ''} />
                            <span class="hide w-form-label">Radio</span>
                        </label>
                        <div class="brief-pricing-title-red">Full Version</div>
                        <div class="brief-info-wrapper">
                            <img src="https://cdn.prod.website-files.com/64091ce7166e6d5fb836545e/68d12df293ed238fb7b07265_Info.svg"
                             loading="lazy" alt="" class="brief-info-icon" />
                             <div><p class="dm-sans brief-tooltip">${fullVersion.description}</p></div>
                        </div>
                    </div>
                    <div class="brief-price-medium">$${parseFloat(fullVersion.price || 0).toFixed(2)}</div>
                </div>
                <div class="recommended-tag-text">Recommended</div>
            </div>
            <div data-briefs-checkout="light-version" class="brief-pricing-info-wrapper not-selected-white">
                <div class="brief-pricing-info-flex">
                    <div class="brief-inner-flex">
                        <label class="no-margin-bottom w-radio">
                            <input type="radio" data-name="Radio" name="radio-${topic.topicId}" 
                                   class="w-form-formradioinput w-radio-input" value="light" />
                            <span class="hide w-form-label">Radio</span>
                        </label>
                        <div class="brief-pricing-title-red">Light Version</div>
                        <div class="brief-info-wrapper">
                        <img src="https://cdn.prod.website-files.com/64091ce7166e6d5fb836545e/68d12df293ed238fb7b07265_Info.svg"
                             loading="lazy" alt="" class="brief-info-icon" />
                             <div><p class="dm-sans brief-tooltip">${lightVersion.description}</p></div>
                        </div>
                    </div>
                    <div class="brief-price-medium">$${parseFloat(lightVersion.price || 0).toFixed(2)}</div>
                </div>
            </div>
        `;

    // Add click handlers for version selection
    const fullVersionDiv = card.querySelector('[data-briefs-checkout="full-version"]');
    const lightVersionDiv = card.querySelector('[data-briefs-checkout="light-version"]');
    const fullRadio = card.querySelector('input[value="full"]');
    const lightRadio = card.querySelector('input[value="light"]');

    fullVersionDiv.addEventListener('click', () => {
      fullRadio.checked = true;
      this.selectVersion(topic, 'full', card);
    });

    lightVersionDiv.addEventListener('click', () => {
      lightRadio.checked = true;
      this.selectVersion(topic, 'light', card);
    });

    // Add to selected briefs if initially selected
    if (isSelected) {
      this.selectedBriefs.push({
        topicId: topic.topicId,
        topicName: topic.topicName,
        version: 'full',
        price: fullVersion.price || 0,
        description: fullVersion.description || topic.headings
      });
      // Add brown-red-border class for initially selected briefs
      card.classList.add('brown-red-border');
    }

    return card;
  }

  attachPreviewHandlers(briefs) {
    document.querySelectorAll(".button.preview-brief").forEach((button) => {
      //console.log("Buttons:", document.querySelectorAll(".button.view-brief"));

      button.addEventListener("click", async (e) => {
        e.preventDefault();

        const topicId = button.dataset.topicId;
        const brief = briefs.find((b) => b.topicId == topicId);

        if (!brief) return;

        const originalText = button.textContent;
        // show spinner while PDF is loading
        //this.showLoading();

        // Determine which PDF to use (full_version preferred)
        const pdfUrl = brief.full_version?.preview_pdf_url || brief.light_version?.preview_pdf_url;

        if (pdfUrl) {
          this.modal.style.display = "flex";
          this.iframe.src = pdfUrl;

          this.iframe.onload = () => {
            button.textContent = originalText;
            button.disabled = false;
            //this.hideLoading(); // hide spinner after PDF loads
          };
        } else {
          button.textContent = "Not Available";
          setTimeout(() => {
            button.textContent = originalText;
            button.disabled = false;
            //this.hideLoading(); // hide spinner after PDF loads
          }, 2000);
        }
      });

    });
  }
  selectVersion(topic, version, card) {
    const fullVersionDiv = card.querySelector('[data-briefs-checkout="full-version"]');
    const lightVersionDiv = card.querySelector('[data-briefs-checkout="light-version"]');
    const fullRadio = card.querySelector('input[value="full"]');
    const lightRadio = card.querySelector('input[value="light"]');

    // Check if this brief is already selected with the same version
    const existingIndex = this.selectedBriefs.findIndex(brief => brief.topicId === topic.topicId);
    const isAlreadySelected = existingIndex >= 0 && this.selectedBriefs[existingIndex].version === version;

    if (isAlreadySelected) {
      // Unselect the brief
      this.selectedBriefs.splice(existingIndex, 1);

      // Remove brown-red-border class
      card.classList.remove('brown-red-border');

      // Reset visual selection to unselected state
      fullVersionDiv.className = 'brief-pricing-info-wrapper not-selected-white';
      lightVersionDiv.className = 'brief-pricing-info-wrapper not-selected-white';

      // Uncheck radio buttons
      fullRadio.checked = false;
      lightRadio.checked = false;
    } else {
      // Select the brief
      const versionData = version === 'full' ? topic.full_version : topic.light_version;

      const briefData = {
        topicId: topic.topicId,
        topicName: topic.topicName,
        version: version,
        price: versionData.price || 0,
        description: versionData.description || topic.headings
      };

      if (existingIndex >= 0) {
        // Update existing selection
        this.selectedBriefs[existingIndex] = briefData;
      } else {
        // Add new selection
        this.selectedBriefs.push(briefData);
      }

      // Update visual selection
      if (version === 'full') {
        fullVersionDiv.className = 'brief-pricing-info-wrapper selected-border-red';
        lightVersionDiv.className = 'brief-pricing-info-wrapper not-selected-white';
      } else {
        fullVersionDiv.className = 'brief-pricing-info-wrapper not-selected-white';
        lightVersionDiv.className = 'brief-pricing-info-wrapper selected-border-red';
      }

      // Add brown-red-border class to the card when selected
      card.classList.add('brown-red-border');
    }
    this.updateCheckOutData({ selectedBriefs: this.selectedBriefs });
    this.updateTotal();
    this.resetPaymentOption()
    let paymentTab = document.querySelectorAll(".payment-cards-tab-link");
    paymentTab[0].click()
    //this.updatePriceForBriefs();
  }
  // Update briefs list in order details

  updateBriefsListInOrderDetails() {

    const briefsContainers = document.querySelectorAll('[data-briefs-checkout="briefs-order-details"]');
    if (!briefsContainers.length) return;

    // Process all briefs containers
    briefsContainers.forEach(briefsContainer => {
      // Find the template brief-flex-wrapper (the one with hide class)
      const templateBrief = briefsContainer.querySelector('.brief-flex-wrapper.hide');
      if (!templateBrief) return;

      // Clear existing briefs (except the template)
      const existingBriefs = briefsContainer.querySelectorAll('.brief-flex-wrapper:not(.hide)');
      existingBriefs.forEach(brief => {
        brief.remove();
      });

      // Add selected briefs to this container
      this.selectedBriefs.forEach(brief => {
        const briefElement = document.createElement('div');
        briefElement.className = 'brief-flex-wrapper';
        briefElement.innerHTML = `
                      <p class="main-text order-details-price-no-strike">${brief.topicName} (${brief.version === 'full' ? 'Full' : 'Light'})</p>
                      <p class="main-text order-details-price-no-strike" data-stripe="brief-price" data-stripe-price="${brief.price}">$${parseFloat(brief.price).toFixed(2)}</p>
                  `;
        briefsContainer.insertBefore(briefElement, templateBrief.nextSibling);
      });
    });

    // Update total
    this.updateOrderTotal();
  }
  // Update total
  updateTotal() {
    // Calculate total from selected briefs
    const total = this.selectedBriefs.reduce((sum, brief) => {
      return sum + (parseFloat(brief.price) || 0);
    }, 0);

    // Update order details sidebar
    this.updateBriefsListInOrderDetails();

    this.updateAmount(total)

  }

  // Update total
  updateOrderTotal() {
    const totalElements = document.querySelectorAll('[data-briefs-checkout="briefs-order-details"] .total-price-bold');
    if (totalElements.length > 0) {
      const total = this.selectedBriefs.reduce((sum, brief) => {
        return sum + (parseFloat(brief.price) || 0);
      }, 0);

      totalElements.forEach(totalElement => {
        totalElement.textContent = `$${this.trimToTwoDecimals(total)}`;
      });
    }
  }



  showLoading() {
    const container = document.querySelector('[data-briefs-checkout="select-briefs"]');
    if (container) {
      container.innerHTML = `
          <div style="text-align: center; padding: 40px; color: #666; grid-column: 1 / 4">
              <div style="display: inline-block; width: 40px; height: 40px; border: 4px solid #f3f3f3; border-top: 4px solid #d38d97; border-radius: 50%; animation: spin 1s linear infinite;"></div>
              <p style="margin-top: 20px;">Loading briefs...</p>
          </div>
          <style>
              @keyframes spin {
                  0% { transform: rotate(0deg); }
                  100% { transform: rotate(360deg); }
              }
          </style>
      `;
    }
  }

  showError(message) {
    const container = document.querySelector('[data-briefs-checkout="select-briefs"]');
    if (container) {
      container.innerHTML = `
          <div style="text-align: center; padding: 20px; color: #666;">
              <p>${message}</p>
          </div>
      `;
    }
  }

  displayTopicData(display = "none") {
    const topicContainer = document.querySelectorAll('.add-supplimental-pdf-container');
    // if(this.isMobile()){
    // topicContainer = document.querySelectorAll('.add-supplimental-pdf-container-mobile');
    // }
    if (display == "none") {
      topicContainer.forEach(container => {
        container.style.display = 'none';
      });
    } else {
      topicContainer.forEach(container => {
        container.style.display = 'block';
      });
    }
  }

  updateDepositePriceForBundle() {
    const defaultOrderSummaries = document.querySelectorAll('.bundle-order-details-old-div');

    defaultOrderSummaries.forEach(defaultOrderSummary => {
      const total_price = defaultOrderSummary.querySelector('.total_price');
      const totalStripePrice = defaultOrderSummary.querySelector('[data-stripe="totalDepositPrice"]');
      const addonStripePrice = defaultOrderSummary.querySelector('[data-stripe="addon-deposit-price"]');

      if (this.$isCheckoutFlow === "Bundle-Purchase") {
        total_price.classList.remove('order-details-price-no-strike');
        total_price.classList.add('order-details-price');
        addonStripePrice.classList.remove('order-details-price-no-strike');
        addonStripePrice.classList.add('order-details-price');
        totalStripePrice.innerHTML = "Free";
      } else {
        total_price.classList.remove('order-details-price');
        total_price.classList.add('order-details-price-no-strike');
        addonStripePrice.classList.remove('order-details-price');
        addonStripePrice.classList.add('order-details-price-no-strike');
        addonStripePrice.classList.remove('order-details');
        totalStripePrice.innerHTML = totalStripePrice.getAttribute("data-stripe-price");
      }
    });
  }

  /**
   * Check if the current viewport is mobile (width <= 766px)
   * @returns {boolean} True if mobile viewport
   */
  static isMobile() {
    return window.innerWidth <= 766;
  }
}

// Shared helpers + bootstrap for the pre-registration UI (guard/loader + state).

const BDC_YEAR_LONG_BUNDLE_API_BASE = window.BDC_API.class;

// Anti-flicker: hide all three checkout states until the API resolves which one
// to show. Injected before paint; the shared #half-circle-spinner is the loader.
(function bdcInstallCheckoutGuard() {
  if (typeof document === "undefined") return;
  if (document.getElementById("bdc-checkout-guard")) return;
  var style = document.createElement("style");
  style.id = "bdc-checkout-guard";
  style.textContent =
    "[data-checkout='registration'],[data-checkout='pre-registration'],[data-checkout='pre-registration-soon']{display:none !important;}";
  (document.head || document.documentElement).appendChild(style);
})();

// Show the shared page spinner while the checkout state is being resolved.
function bdcShowCheckoutLoader() {
  if (!document.getElementById("bdc-checkout-guard")) return; // already resolved
  var spinner = document.getElementById("half-circle-spinner");
  if (spinner) spinner.style.display = "block";
}

// Reveal the resolved state: drop the guard and hide the spinner so the inline
// display values set by the flows take effect.
function bdcResolveCheckoutGuard() {
  var guard = document.getElementById("bdc-checkout-guard");
  if (guard && guard.parentNode) guard.parentNode.removeChild(guard);
  var spinner = document.getElementById("half-circle-spinner");
  if (spinner) spinner.style.display = "none";
}

// Show the spinner as soon as the DOM is available.
if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", bdcShowCheckoutLoader);
} else {
  bdcShowCheckoutLoader();
}

// Safety net: if nothing resolved the guard, fall back to the create-account
// (registration) state so visitors are never stuck on the loader.
setTimeout(function () {
  if (document.getElementById("bdc-checkout-guard")) {
    bdcSetDisplayAll(document.querySelectorAll("[data-checkout='registration']"), "grid");
    bdcResolveCheckoutGuard();
  }
}, 8000);

// Toggle display on every node in a NodeList.
function bdcSetDisplayAll(nodeList, value) {
  if (!nodeList) return;
  nodeList.forEach((el) => {
    el.style.display = value;
  });
}

// Render the pre-registration countdown + "Regular registration will begin on"
// date into all matching nodes. Used by both classDetailsStripe.updateCountdown
// and the standalone bootstrap.
function bdcWritePreRegCountdown(countdownTargetDate, registrationBeginDate, preRegistrationBeginDate) {
  // Convert UTC date string (e.g., "2025-10-08 03:45:00") to ISO + Z
  const toUtcIso = (dateStr) => {
    if (typeof dateStr === "string" && dateStr.indexOf(" ") > -1 && dateStr.indexOf("T") === -1) {
      return dateStr.replace(" ", "T") + "Z";
    }
    return dateStr;
  };

  countdownTargetDate = toUtcIso(countdownTargetDate);
  // "Regular registration will begin on" — defaults to countdown target when not provided
  registrationBeginDate = toUtcIso(registrationBeginDate || countdownTargetDate);

  const now = new Date().getTime();
  const registrationDate = new Date(countdownTargetDate).getTime();
  const timeLeft = registrationDate - now;

  const setCountdownText = (attr, value) => {
    document.querySelectorAll(`[data-countdown="${attr}"]`).forEach((el) => {
      el.textContent = value;
    });
  };

  const options = {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZoneName: 'short'
  };

  // Format and update the "Regular registration will begin on" date
  const registrationDateTime = new Date(registrationBeginDate);
  const formattedDate = registrationDateTime.toLocaleDateString('en-US', options);
  document.querySelectorAll('[data-registration-begin="date"]').forEach((el) => {
    el.textContent = formattedDate;
  });

  // Pre-registration-soon only: "Pre registration will begin on" date
  // (preRegistrationStartDate). Only written when explicitly provided.
  if (preRegistrationBeginDate) {
    const preRegBeginDateTime = new Date(toUtcIso(preRegistrationBeginDate));
    const preRegFormattedDate = preRegBeginDateTime.toLocaleDateString('en-US', options);
    document.querySelectorAll('[data-pre-registration-begin="date"]').forEach((el) => {
      el.textContent = preRegFormattedDate;
    });
  }

  // If countdown is over, set all to 0
  if (timeLeft < 0) {
    setCountdownText("days", "0");
    setCountdownText("hours", "0");
    setCountdownText("minutes", "0");
    setCountdownText("seconds", "0");
    return;
  }

  // Calculate time units
  const days = Math.floor(timeLeft / (1000 * 60 * 60 * 24));
  const hours = Math.floor((timeLeft % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
  const minutes = Math.floor((timeLeft % (1000 * 60 * 60)) / (1000 * 60));
  const seconds = Math.floor((timeLeft % (1000 * 60)) / 1000);

  // Update DOM elements (all matching nodes — hero + coming-soon sections)
  setCountdownText("days", days);
  setCountdownText("hours", hours);
  setCountdownText("minutes", minutes);
  setCountdownText("seconds", seconds);
}

// Same fixed new student fee the checkbox handler has always added to Semester Tuition
var BDC_NEW_STUDENT_FEE = 100;
var bdcInvoiceRates = null;
var bdcInvoiceRatesPromise = null;

// One public getInvoiceRates call per page; resolves null on failure so Webflow's static copy stays.
function bdcFetchInvoiceRates() {
  if (!bdcInvoiceRatesPromise) {
    bdcInvoiceRatesPromise = bdcFetch(window.BDC_API.class + "getInvoiceRates")
      .then((response) => {
        if (!response.ok) {
          throw new Error("getInvoiceRates returned " + response.status);
        }
        return response.json();
      })
      .then((rates) => {
        bdcInvoiceRates = rates;
        return rates;
      })
      .catch((error) => {
        console.error("[invoice-rates] fetch failed:", error);
        return null;
      });
  }
  return bdcInvoiceRatesPromise;
}

// "$2,500" for whole dollars, "$1,750.50" otherwise; null when not a number.
function bdcFormatRateMoney(value) {
  const amount = parseFloat(value);
  if (isNaN(amount)) return null;
  const digits = Number.isInteger(amount) ? 0 : 2;
  return "$" + amount.toLocaleString("en-US", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

// API sends the stored UTC time with no zone; pin it to UTC before parsing.
function bdcParseRateDate(value) {
  if (!value) return null;
  let iso = String(value).replace(" ", "T");
  if (!/(Z|[+-]\d{2}:?\d{2})$/.test(iso)) {
    iso += "Z";
  }
  const date = new Date(iso);
  return isNaN(date.getTime()) ? null : date;
}

/**
 * Single early-bird rule for every price on the page.
 * Active only when there is a positive discount, a valid deadline, and now < deadline.
 * Both sides are UTC instants, so the visitor's own timezone can't shift the cutoff;
 * exactly at the deadline counts as expired. Returns null when there is no base price.
 */
function bdcGetEarlyBirdState(rates) {
  if (!rates) return null;
  const base = parseFloat(rates.basePrice);
  if (isNaN(base)) return null;
  const discount = parseFloat(rates.earlyBirdsDiscount);
  const deadline = bdcParseRateDate(rates.earlyBirdDeadlineDate);
  const active =
    !isNaN(discount) && discount > 0 && !!deadline && Date.now() < deadline.getTime();
  return { base, discount: active ? discount : 0, deadline, active };
}

/**
 * Write the base price into el and, while early bird is active, strike it and show
 * base - discount in a sibling .bdc-early-bird-price. el itself never holds the
 * discounted amount, so code that reads its text still gets the base price.
 */
function bdcPaintEarlyBirdPrice(el, baseAmount, state) {
  el.textContent = bdcFormatRateMoney(baseAmount);
  const next = el.nextElementSibling;
  let discountedEl = next && next.classList.contains("bdc-early-bird-price") ? next : null;
  // .total_price sits alone in a w-embed cell; right-align the pair there so it lines up with the other prices
  const holder = el.classList.contains("total_price") ? el.parentElement : null;

  if (state.active) {
    el.style.textDecoration = "line-through";
    el.style.opacity = "0.6";
    if (holder) {
      holder.style.display = "flex";
      holder.style.justifyContent = "flex-end";
      holder.style.alignItems = "baseline";
    }
    if (!discountedEl) {
      discountedEl = document.createElement("span");
      discountedEl.className = "main-text order-details-price-no-strike bdc-early-bird-price";
      discountedEl.style.marginLeft = "6px";
      el.insertAdjacentElement("afterend", discountedEl);
    }
    discountedEl.textContent = bdcFormatRateMoney(Math.max(baseAmount - state.discount, 0));
  } else {
    // Expired or no early bird: plain base price, Webflow's own styling back in charge
    el.style.textDecoration = "";
    el.style.opacity = "";
    if (holder) {
      holder.style.display = "";
      holder.style.justifyContent = "";
      holder.style.alignItems = "";
    }
    if (discountedEl) {
      discountedEl.remove();
    }
  }
}

// One timer per page: repaint the moment the deadline passes so an open tab drops early bird.
var bdcEarlyBirdExpiryTimer = null;
function bdcScheduleEarlyBirdExpiry(state) {
  if (bdcEarlyBirdExpiryTimer || !state || !state.active) return;
  const msLeft = state.deadline.getTime() - Date.now();
  // setTimeout tops out near 24.8 days; farther deadlines are handled on a later page load
  if (msLeft > 2147483647) return;
  bdcEarlyBirdExpiryTimer = setTimeout(() => {
    bdcRenderInvoiceRates(bdcInvoiceRates);
  }, msLeft + 50);
}

// Paint [data-invoice-rate="<key>"] nodes, early-bird blocks, and Semester Tuition from the rate sheet.
function bdcRenderInvoiceRates(rates) {
  const state = bdcGetEarlyBirdState(rates);
  if (!state) return;
  const siblingPct = parseFloat(rates.siblingDiscPercentage);
  const values = {
    sessionName: rates.sessionName || null,
    yearId: rates.yearId != null ? String(rates.yearId) : null,
    basePrice: bdcFormatRateMoney(state.base),
    depositAmount: bdcFormatRateMoney(rates.depositAmount),
    siblingDiscPercentage: isNaN(siblingPct) ? null : siblingPct + "%",
  };
  // Early-bird-only values; hidden entirely once early bird is off
  const earlyBirdValues = {
    earlyBirdsDiscount: bdcFormatRateMoney(state.discount),
    earlyBirdPrice: bdcFormatRateMoney(Math.max(state.base - state.discount, 0)),
    // BDC runs on Eastern time, so show the deadline's ET calendar date
    earlyBirdDeadlineDate: state.deadline
      ? state.deadline.toLocaleDateString("en-US", {
          month: "long",
          day: "numeric",
          year: "numeric",
          timeZone: "America/New_York",
        })
      : null,
  };

  document.querySelectorAll("[data-invoice-rate]").forEach((el) => {
    const key = el.getAttribute("data-invoice-rate");
    // Struck base + discounted pair, same rule as Semester Tuition
    if (key === "tuition") {
      bdcPaintEarlyBirdPrice(el, state.base, state);
      return;
    }
    if (key in earlyBirdValues) {
      if (state.active && earlyBirdValues[key] != null) {
        el.textContent = earlyBirdValues[key];
        el.style.display = "";
      } else {
        el.style.display = "none";
      }
      return;
    }
    // Unknown keys or missing values leave Webflow's text alone
    const value = values[key];
    if (value != null) {
      el.textContent = value;
    }
  });

  // Early-bird copy only shows while early bird is active
  bdcSetDisplayAll(
    document.querySelectorAll('[data-invoice-rate-show="early-bird"]'),
    state.active ? "" : "none"
  );

  // Semester Tuition row (.total_price) follows the same rule
  bdcRenderTuitionPrice();
  bdcScheduleEarlyBirdExpiry(state);
}

/**
 * Paint every .total_price (Semester Tuition) with the early-bird rule.
 * The fixed $100 new student fee is added when its checkbox is on, exactly as before.
 * Returns false when rates are not loaded so callers keep their old fallback.
 */
function bdcRenderTuitionPrice(addNewStudentFee) {
  const state = bdcGetEarlyBirdState(bdcInvoiceRates);
  if (!state) return false;

  // No explicit flag means "use whatever the fee checkbox says right now"
  if (addNewStudentFee === undefined) {
    addNewStudentFee = Array.from(document.querySelectorAll(".prev_student_checkbox"))
      .some((checkbox) => checkbox.checked);
  }
  const fee = addNewStudentFee ? BDC_NEW_STUDENT_FEE : 0;

  document.querySelectorAll(".total_price").forEach((el) => {
    bdcPaintEarlyBirdPrice(el, state.base + fee, state);
  });
  return true;
}

// Returns the logged-in Memberstack member id, or null when logged out.
function bdcGetLoggedInMemberId() {
  try {
    if (window.globalMemberId) return window.globalMemberId;
    const raw = localStorage.getItem("memberstack");
    if (!raw) return null;
    const data = JSON.parse(raw);
    return (data && data.information && data.information.id) || null;
  } catch (e) {
    return null;
  }
}

// Resolve the checkout state when no classDetailsStripe instance exists (logged-out); bails out when one does.
async function bdcInitCheckoutState() {
  const registrationEls = document.querySelectorAll("[data-checkout='registration']");
  const preRegistrationEls = document.querySelectorAll("[data-checkout='pre-registration']");
  const soonEls = document.querySelectorAll("[data-checkout='pre-registration-soon']");

  // No checkout blocks on this page — nothing to manage.
  if (!registrationEls.length && !preRegistrationEls.length && !soonEls.length) return;

  // Logged-in visitors are already handled by the classDetailsStripe instance.
  if (bdcGetLoggedInMemberId()) return;

  let data = {};
  try {
    const response = await bdcFetch(
      BDC_YEAR_LONG_BUNDLE_API_BASE + "getYearLongBundleDetails"
    );
    if (!response.ok) {
      throw new Error("Network response was not ok");
    }
    data = await response.json();
  } catch (error) {
    console.error("[pre-registration] fetch failed:", error);
    // Fall through — default to the create-account/registration state below.
  }

  if ((data.message || "") === "Pre-registration is coming soon") {
    // Coming soon: show only the pre-registration-soon banner.
    bdcSetDisplayAll(soonEls, "block");
    bdcSetDisplayAll(preRegistrationEls, "none");
    bdcSetDisplayAll(registrationEls, "none");

    if (data.upcomingSessionName) {
      document.querySelectorAll('[data-name="session-tittle"]').forEach((el) => {
        el.textContent = data.upcomingSessionName;
      });
    }

    const countdownTarget = data.preRegistrationStartDate || data.preRegistrationEndDate;
    const registrationBegin = data.preRegistrationEndDate || countdownTarget;
    const preRegistrationBegin = data.preRegistrationStartDate;
    if (countdownTarget) {
      bdcWritePreRegCountdown(countdownTarget, registrationBegin, preRegistrationBegin);
      setInterval(() => {
        bdcWritePreRegCountdown(countdownTarget, registrationBegin, preRegistrationBegin);
      }, 1000);
    }
  } else {
    // Default: show the create-account / registration form.
    bdcSetDisplayAll(soonEls, "none");
    bdcSetDisplayAll(preRegistrationEls, "none");
    bdcSetDisplayAll(registrationEls, "grid");
  }

  // State resolved — drop the loader so the chosen block can render.
  bdcResolveCheckoutGuard();
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", bdcInitCheckoutState);
} else {
  bdcInitCheckoutState();
}

// Start the rate request now (logged in or out); paint once the DOM is ready
bdcFetchInvoiceRates();
if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", () => {
    bdcFetchInvoiceRates().then(bdcRenderInvoiceRates);
  });
} else {
  bdcFetchInvoiceRates().then(bdcRenderInvoiceRates);
}
