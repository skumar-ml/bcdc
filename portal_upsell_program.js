/*
 
Purpose: Supplementary program carousel/slider that fetches offerings, handles payments, and updates student pricing. Displays upsell programs and manages bundle program selection.

Brief Logic: Fetches supplementary programs from API, displays programs in carousel/slider format, handles program selection, calculates pricing with discounts for old students, processes payment through checkout API, and manages bundle program creation.

Are there any dependent JS files: Yes
Utils.js provides common functionality for modal management, credit data fetching, and API calls.

*/
var PORTAL_UPSELL_STRIPE_CANCEL_URL_KEY = "portalUpsell_stripeCancelUrl_v1";


class DisplaySuppProgram {
  $selectedProgram = [];
  $suppPro = [];
  $bundleData = [];
  $previousStudents = [];
  $allStudentHistory = [];
  /** False when selling API has no students so upsell shell stays hidden. */
  $portalStudentDataAvailable = null;
  // Initializes the class with member data
  constructor(memberData) {
    this.spinner = document.getElementById("half-circle-spinner");
    this.upSellEls = document.querySelectorAll(".bundle-sem-rounded-red-div");
    // Keep shell hidden until student eligibility + programs are both evaluated (avoids load flash)
    this.upSellEls.forEach((el) => {
      el.style.setProperty("display", "none", "important");
    });
    this.memberData = memberData;
    // console.log("Constructor initialized", {
      // memberId: memberData && memberData.memberId,
      // baseUrl: memberData && memberData.baseUrl,
    // });
    this.displaySupplementaryProgram();
    this.updateOldStudentList();
    this.handlePaymentEvents();
    this.attachBackRestoreHandler();
    this.discount_amount = parseInt(memberData.amount);
    
  }
  /** Hide upsell wrapper when student API has no usable data. */
  hidePortalUpsellSection() {
    this.upSellEls.forEach((el) => {
      el.style.setProperty("display", "none", "important");
    });
  }
  logDebug(message, payload) {
    if (payload !== undefined) {
      // console.log("[PortalUpsell]", message, payload);
      return;
    }
    // console.log("[PortalUpsell]", message);
  }
  /**
   *
   * @param name - HTML element name
   * @param className - HTML element class attribute
   * @param idName - HTML element id attribute
   */
  // Helper function to create a DOM element with optional class and ID
  creEl(name, className, idName) {
    var el = document.createElement(name);
    if (className) {
      el.className = className;
    }
    if (idName) {
      el.setAttribute("id", idName);
    }
    return el;
  }
  // Toggle checkbox when container row is clicked.
  attachCheckboxRowToggle(rowEl, inputEl) {
    if (!rowEl || !inputEl) {
      return;
    }
    rowEl.addEventListener("click", (event) => {
      if (event.target === inputEl) {
        return;
      }
      inputEl.checked = !inputEl.checked;
      inputEl.dispatchEvent(new Event("change", { bubbles: true }));
    });
  }
  // Fetches data from the specified API endpoint
  async fetchData(endpoint, baseUrl) {
    // console.log("Fetching data", { endpoint: endpoint, baseUrl: baseUrl });
    try {
      const response = await bdcFetch(`${baseUrl}${endpoint}`);
      if (!response.ok) {
        throw new Error("Network response was not ok");
      }
      const text = await response.text();
      let data;
      try {
        data = JSON.parse(text);
      } catch (parseError) {
        // Selling student list returns plain-text "No data Found" when the family has no purchases yet
        if (text.trim() === "No data Found") {
          return "No data Found";
        }
        throw parseError;
      }
      // console.log("Fetch success", {
        // endpoint: endpoint,
        // count: Array.isArray(data) ? data.length : undefined,
      // });
      return data;
    } catch (error) {
      console.error("Error fetching data:", error);
      throw error;
    }
  }
  // Fetches and displays supplementary programs
  async displaySupplementaryProgram() {
    // console.log("displaySupplementaryProgram started");
    try {
      //this.spinner.style.display = "block";
      this.$suppPro = await this.fetchData("getUpsellProgram?type=portal", this.memberData.baseUrl);
      // console.log("Upsell programs loaded", { totalGroups: this.$suppPro.length });
      this.handleClickEvents();
      this.closeIconEvent();
      if (this.$suppPro.length === 0) {
        // console.log("No supplementary programs returned");
       // this.spinner.style.display = "none";
      } else {
        // console.log("Creating bundle program UI");
        this.createBundleProgram();
        //this.spinner.style.display = "none";
      }
    } catch (error) {
      console.error("Error in displaySupplementaryProgram:", error);
      // console.log("displaySupplementaryProgram failed", { error: error.message });
      //this.spinner.style.display = "none";
    }
  }
  // Creates bundle program cards
  createBundleProgram() {
    // console.log("createBundleProgram started");
    const cardContainer = document.querySelector(
      "[data-upSell='card-container']"
    );
    const modalCardContainer = document.querySelector(
      "[data-upSell='modal-card-container']"
    );
    if (!cardContainer) {
      // console.log("Card container missing; abort createBundleProgram");
      return;
    }
    if (!modalCardContainer) {
      // console.log("Modal card container missing; abort createBundleProgram");
      return;
    }
    modalCardContainer.innerHTML = ""; // Clear existing content
    cardContainer.innerHTML = ""; // Clear existing content
    // remove remove session data based on summerSessionId 2
    var academicData = this.$suppPro.filter((item) => {
      return item.sessionId !== 2;
    });
    // console.log("Academic data prepared", { groups: academicData.length });

    academicData.forEach((item) => {
      var currentSessionId = item.sessionId;
      // remove current Session Data based on summerSessionId item.
      var bundleData = item.upsellPrograms.filter(
        (bundle) => bundle.sessionId !== currentSessionId
      );
      // console.log("Bundle data calculated", {
        // currentSessionId: currentSessionId,
        // bundleCount: bundleData.length,
      // });
      // if bundle data empty hide upSellEls
      if(bundleData.length == 0){
        this.upSellEls.forEach((el) => {
          el.style.setProperty("display", "none", "important");
        });
      }
      // Do not show shell here — wait for syncUpsellRoundedShellVisibility after student API + eligibility
      bundleData.forEach((singleBundleData) => {
        var card = this.createBundleCard(singleBundleData);
        cardContainer.appendChild(card);
        var modelCard = this.createModelBundleCard(singleBundleData);
        modalCardContainer.appendChild(modelCard);
      });
      this.displayTotalDiscount(bundleData)
      this.$bundleData = bundleData;
      this.renderPayNowModalCards();
    });
    this.disableEnableBuyNowButton();
    // Per-program visibility when student list loaded before or after this build
    this.syncPerProgramCardVisibility();
  }
  // Displays the total discount amount
  displayTotalDiscount(bundleData){
    const totalDiscount = bundleData.reduce((acc, bundle) => {
        const amount = Number(bundle.portal_amount) || 0;
        const discAmount = Number(bundle.portal_disc_amount) || 0;
        return acc + (discAmount - amount);
      }, 0);
    const discountEl = document.querySelectorAll('[data-addon="discount"]')
    discountEl.forEach(el=>{
      el.innerHTML = "$"+this.numberWithCommas(totalDiscount);
    })
    // console.log("Total discount updated", { totalDiscount: totalDiscount });
  }
  // Creates a single bundle program card for the main display
  createBundleCard(singleBundleData) {
    var $this = this;
    const upSellAmount = document.querySelectorAll(
      "[data-cart-total='cart-total-price']"
    );
    // Create the label with required classes
    const label = this.creEl("label", "bundle-sem-content-block");
    label.setAttribute("data-upsell-program-card", singleBundleData.upsellProgramId);
    // Checkbox container
    const checkboxDiv = this.creEl("div");
    const input = this.creEl("input", "bundle-sem-checkbox");
    input.type = "checkbox";
    input.name = "bundle-sem";
    input.setAttribute("data-upsell-program-id", singleBundleData.upsellProgramId);
    input.value = singleBundleData.label || "";
    checkboxDiv.appendChild(input);

    input.addEventListener("change", (event) => {
      // console.log("Main card checkbox changed", {
        // programId: singleBundleData.upsellProgramId,
        // checked: event.target.checked,
      // });
      if (event.target.checked) {
        if (!this.$selectedProgram.includes(singleBundleData)) {
          this.$selectedProgram.push(singleBundleData);
          this.renderPayNowModalCards()
        }
      } else {
        this.$selectedProgram = this.$selectedProgram.filter(
          (program) =>
            program.upsellProgramId !== singleBundleData.upsellProgramId
        );
        this.renderPayNowModalCards()
      }
      // update amount in data-cart-total="cart-total-price" html element
      if (upSellAmount.length > 0) {
        upSellAmount.forEach((up_Sell_price) => {
          if (this.$selectedProgram.length === 0) {
            up_Sell_price.innerHTML = "$0";
            $this.updateCreditModalAmount(0.00);
          } else {
            const totalAmount = this.$selectedProgram.reduce(
              (acc, program) => acc + program.portal_amount,
              0
            );
            up_Sell_price.innerHTML = "$" + this.numberWithCommas(totalAmount);
            $this.updateCreditModalAmount(totalAmount);
          }
        });
      }
      // checked and unchecked all elements based on data-upsell-program-id
      const allCheckboxes = document.querySelectorAll("[data-upsell-program-id]");
      allCheckboxes.forEach((checkbox) => {
        if (
          checkbox.getAttribute("data-upsell-program-id") ==
          singleBundleData.upsellProgramId
        ) {
          checkbox.checked = event.target.checked;
          checkbox.parentElement.parentElement.classList.toggle("border-brown-red", event.target.checked);
        }
      });
      $this.disableEnableBuyNowButton();
      // console.log("Main card selection updated", {
        // selectedCount: this.$selectedProgram.length,
      // });
    });

    // Content container
    const contentDiv = this.creEl("div");
    // Title
    const titleP = this.creEl("p", "bundle-sem-title");
    titleP.textContent = `${singleBundleData.label || "Winter/Spring"} (${singleBundleData.yearId || "2026"})`;
    // Price flex container
    const priceFlexDiv = this.creEl("div", "bundle-sem-price-flex-div");
    const discountPriceDiv = this.creEl("div", "bundle-sem-price-text-large");
    discountPriceDiv.setAttribute("data-addon", "discount-price");
    discountPriceDiv.textContent = singleBundleData.portal_amount
      ? `$${this.numberWithCommas(singleBundleData.portal_amount)}`
      : "$3,350";
    const priceDiv = this.creEl("div", "bundle-sem-price-gray");
    priceDiv.setAttribute("data-addon", "price");
    priceDiv.textContent = singleBundleData.portal_disc_amount
      ? `$${this.numberWithCommas(singleBundleData.portal_disc_amount)}`
      : "$3,770";
    priceFlexDiv.appendChild(discountPriceDiv);
    priceFlexDiv.appendChild(priceDiv);

    // Subtext
    const subtextDiv = this.creEl("div", "dm-sans bundle-sem-text-block");
    subtextDiv.innerHTML =
      (singleBundleData.desc
        ? singleBundleData.desc
        : "Last Year's Locked-In Tuition + Early Bird") + "<br />";

    // Assemble content
    contentDiv.appendChild(titleP);
    contentDiv.appendChild(priceFlexDiv);
    contentDiv.appendChild(subtextDiv);

    // Assemble label
    label.appendChild(checkboxDiv);
    label.appendChild(contentDiv);

     // Checkbox event: toggle border-brown-red
     input.addEventListener("change", (event) => {
      if (input.checked) {
        label.classList.add("border-brown-red");
      } else {
        label.classList.remove("border-brown-red");
      }
      // ... your selection logic ...
    });
    // Optionally, set initial state if checked
    if (input.checked) {
      label.classList.add("border-brown-red");
    }

    return label;
  }

   // Creates a single bundle program card for the modal display
   createModelBundleCard(singleBundleData) {
    var $this = this;
    const upSellAmount = document.querySelectorAll(
      "[data-cart-total='cart-total-price']"
    );
    // Outer grid div
    const grid = this.creEl("div", "bundle-sem-content-flex-container");
    grid.setAttribute("data-upsell-program-card", singleBundleData.upsellProgramId);
    // Checkbox
    const textWithCheckbox = this.creEl("div", "bundle-sem-text-with-checkbox")
    const checkboxDiv = this.creEl("div", "w-embed");
    const input = this.creEl("input", "bundle-sem-checkbox");
    input.type = "checkbox";
    input.name = "bundle-sem";
    input.value = singleBundleData.label || "";
    input.setAttribute("data-upsell-program-id", singleBundleData.upsellProgramId);
    input.addEventListener("change", (event) => {
      // console.log("Modal card checkbox changed", {
        // programId: singleBundleData.upsellProgramId,
        // checked: event.target.checked,
      // });
      if (event.target.checked) {
        if (!this.$selectedProgram.includes(singleBundleData)) {
          this.$selectedProgram.push(singleBundleData);
          this.renderPayNowModalCards()
        }
      } else {
        this.$selectedProgram = this.$selectedProgram.filter(
          (program) =>
            program.upsellProgramId !== singleBundleData.upsellProgramId
        );
        this.renderPayNowModalCards()
      }
      // update amount in data-cart-total="cart-total-price" html element
      if (upSellAmount.length > 0) {
        upSellAmount.forEach((up_Sell_price) => {
          if (this.$selectedProgram.length === 0) {
            up_Sell_price.innerHTML = "$0";
            $this.updateCreditModalAmount(0.00);
          } else {
            const totalAmount = this.$selectedProgram.reduce(
              (acc, program) => acc + program.portal_amount,
              0
            );
            up_Sell_price.innerHTML = "$" + this.numberWithCommas(totalAmount);
            $this.updateCreditModalAmount(totalAmount);
          }
        });
      }
      // checked and unchecked all elements based on data-upsell-program-id
      const allCheckboxes = document.querySelectorAll("[data-upsell-program-id]");
      allCheckboxes.forEach((checkbox) => {
        if (
          checkbox.getAttribute("data-upsell-program-id") ==
          singleBundleData.upsellProgramId
        ) {
          checkbox.checked = event.target.checked;
          checkbox.parentElement.parentElement.classList.toggle("border-brown-red", event.target.checked);
        }
      });
      $this.disableEnableBuyNowButton();
      // console.log("Modal card selection updated", {
        // selectedCount: this.$selectedProgram.length,
      // });
    });
    checkboxDiv.appendChild(input);
    const headingWrapper = this.creEl("div")
    // Title
    const title = this.creEl("p", "bundle-sem-title");
    title.textContent = `${singleBundleData.label || "Winter/Spring"} (${singleBundleData.yearId || "2026"})`;
    const desc = this.creEl("p", "bundle-sem-info");
    desc.textContent = singleBundleData.desc;
    headingWrapper.appendChild(title)
    headingWrapper.appendChild(desc)
    // Price wrapper
    const priceWrapper = this.creEl("div");
    const priceFlex = this.creEl("div", "bundle-sem-popup-price-flex-wrapper");
    const price = this.creEl("div", "bundle-sem-popup-price-gray small");
    price.setAttribute("data-addon", "price");
    price.textContent = singleBundleData.portal_disc_amount
      ? `$${this.numberWithCommas(singleBundleData.portal_disc_amount)}`
      : "$3,770";
    const discountPrice = this.creEl("div", "bundle-sem-pop-up-price-text");
    discountPrice.setAttribute("data-addon", "discount-price");
    discountPrice.textContent = singleBundleData.portal_amount
      ? `$${this.numberWithCommas(singleBundleData.portal_amount)}`
      : "$3,350";
    priceFlex.appendChild(price);
    priceFlex.appendChild(discountPrice);
    priceWrapper.appendChild(priceFlex);

    // Assemble
    textWithCheckbox.appendChild(checkboxDiv);
    textWithCheckbox.appendChild(headingWrapper);
    this.attachCheckboxRowToggle(textWithCheckbox, input);
    grid.appendChild(textWithCheckbox);
    grid.appendChild(priceWrapper);

     // Checkbox event: toggle border-brown-red
     input.addEventListener("change", (event) => {
      if (input.checked) {
        grid.classList.add("border-brown-red");
      } else {
        grid.classList.remove("border-brown-red");
      }
      // ... your selection logic ...
    });
    // Optionally, set initial state if checked
    if (input.checked) {
      grid.classList.add("border-brown-red");
    }

    return grid;
  }
  // Sets up event listeners for modal interactions
  handleClickEvents() {
    var $this = this;
    const semesterBundleModal = document.getElementById(
      "semester-bundle-modal"
    );

    const closeLinks = document.querySelectorAll(".upsell-close-link");
    // Add click event listener to the close links
    closeLinks.forEach(function (closeLink) {
      closeLink.addEventListener("click", function (event) {
        event.preventDefault();
        // console.log("Semester modal close clicked");
        $this.hideModal(semesterBundleModal);
        window.scrollTo({ top: 0, behavior: "smooth" });
      });
    });

    let closeModal = document.querySelectorAll("[data-modal='close']");
    if (closeModal.length > 0) {
      closeModal.forEach((close_modal_link) => {
        close_modal_link.addEventListener("click", function (event) {
          event.preventDefault();
          // console.log("Modal close element clicked");
          $this.hideModal(semesterBundleModal);
          window.scrollTo({ top: 0, behavior: "smooth" });
        });
      });
    }

    const allLearnMore = document.querySelector("[data-upSell='learn-more']");
    // Add click event listener to the learn more button
    allLearnMore.addEventListener("click", function (event) {
      event.preventDefault();
      // console.log("Learn more clicked; opening semester modal");
      semesterBundleModal.classList.add("show");
      semesterBundleModal.style.display = "flex";
    });
    $this.addToCart();
  }

  // New Feature Add to Cart

  addToCart() {
    // Select all 'add-to-card' buttons
    const addToCartButtons = document.querySelectorAll(
      ".add-to-cart, .bundle-add-to-cart"
    );
    var $this = this;
    addToCartButtons.forEach((button) => {
      button.addEventListener("click", function (event) {
        event.preventDefault();
        // console.log("Add to cart clicked", {
          // selectedCount: $this.$selectedProgram.length,
        // });
        // $this.$selectedProgram = item;
        //$this.updatePayNowModelAmount();
        const buyNowModal = document.getElementById("buyNowModal");
        $this.renderPayNowModalCards()
        $this.showModal(buyNowModal);
      });
    });
  }

  // formatting price in comma based value
  numberWithCommas(x) {
    return x.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  }
  showModal(modal) {
    modal.classList.add("show");
    modal.style.display = "flex";
  }
  hideModal(modal) {
    modal.classList.remove("show");
    modal.style.display = "none";
  }
  closeIconEvent() {
    const closeLinks = document.querySelectorAll(
      ".upsell-close-link, .main-button.close, .upsell-buy-now-close-link"
    );
    closeLinks.forEach(function (closeLink) {
      closeLink.addEventListener("click", function (event) {
        event.preventDefault();
        event.stopPropagation(); // Prevent event bubbling
        // console.log("[PortalUpsell]", "Close icon clicked");

        // First, try getting the modal from `data-target`
        const targetModalId = closeLink.getAttribute("data-target");
        let targetModal = targetModalId
          ? document.getElementById(targetModalId)
          : null;

        // If no `data-target`, find the closest parent that is a modal (checking if it has inline `display: flex;`)
        if (!targetModal) {
          targetModal = closeLink.closest('[role="dialog"][aria-modal="true"]');
        }

        if (targetModal) {
          // console.log(`Closing ${targetModal.id}`);
          targetModal.classList.remove("show");
          targetModal.style.display = "none";
        }
      });
    });
  }
  //updateOldStudentList
  /** Returns all native selects for portal student (page + modal may duplicate id). */
  getPortalStudentSelectElements() {
    return Array.from(document.querySelectorAll("#portal-students")).filter(
      (el) => el && el.tagName === "SELECT"
    );
  }
  async updateOldStudentList() {
    // console.log("updateOldStudentList started", {
      // memberId: this.memberData.memberId,
    // });
    try {
      // Use selling endpoint and apply only selected-program conditions in UI
      const allStudentsResponse = await this.fetchData(
        "getAllPreviousStudents/" + this.memberData.memberId + "/selling",
        this.memberData.fTypeBaseUrl
      );
      const isNoDataMessage =
        allStudentsResponse === "No data Found" ||
        (typeof allStudentsResponse === "string" &&
          allStudentsResponse.toLowerCase().indexOf("no data") >= 0);
      if (isNoDataMessage) {
        // console.log("Student API returned no data; hiding portal upsell UI");
        this.$portalStudentDataAvailable = false;
        this.hidePortalUpsellSection();
        return;
      }
      const allStudents = Array.isArray(allStudentsResponse) ? allStudentsResponse : [];
      // Keep full API history rows for purchased-program checks
      this.$allStudentHistory = allStudents;
      if (allStudents.length === 0) {
        // console.log("No previous students found");
        this.$portalStudentDataAvailable = false;
        this.hidePortalUpsellSection();
        return;
      }
      // Find unique students and sort by studentName
      const filterData = this.getDedupedStudents(allStudents);
      this.$previousStudents = filterData;
      this.$portalStudentDataAvailable = true;
      // console.log("Student list prepared", {
        // totalStudents: allStudents.length,
        // uniqueStudents: filterData.length,
      // });
      this.refreshStudentListBySelectedProgram();
    } catch (error) {
      console.error("Error fetching API data:", error);
      // console.log("updateOldStudentList failed", { error: error.message });
      this.$portalStudentDataAvailable = false;
      this.hidePortalUpsellSection();

      // Handle errors (optional)
      this.getPortalStudentSelectElements().forEach((selectBox) => {
        selectBox.innerHTML =
          '<option value="">Student Details not available</option>';
      });
    }
  }
  getDedupedStudents(data) {
    return data
      .filter((item, index, self) => {
        // Same identity rule as purchase checks so siblings never collapse into one
        const dedupeKey = this.getStudentIdentityKey(item);
        return index === self.findIndex((obj) => this.getStudentIdentityKey(obj) === dedupeKey);
      })
      .sort(function (a, b) {
        return a.studentName.trim().localeCompare(b.studentName.trim());
      });
  }
  /** One key per student: member _id first, else email + name (siblings often share the parent's email). */
  getStudentIdentityKey(student) {
    if (student && student._id && String(student._id).trim()) {
      return `id:${String(student._id).trim()}`;
    }
    // String() guards against non-text values coming back from the API
    const email = student && student.studentEmail ? String(student.studentEmail).trim().toLowerCase() : "";
    const name = student && student.studentName ? String(student.studentName).trim().toLowerCase() : "";
    // Email alone is not unique per child, so pair it with the name
    if (email || name) {
      return `student:${email}|${name}`;
    }
    return `payment:${student && student.paymentId ? student.paymentId : ""}`;
  }
  /** Filter students using the same rules as current selection, for arbitrary upsell id list. */
  getEligibleStudentsBySelectedUpsellIds(students, selectedUpsellIds, quietLog) {
    const ids = (selectedUpsellIds || [])
      .map((id) => Number(id))
      .filter((id) => !Number.isNaN(id));
    if (ids.length === 0) {
      return students;
    }
    return students.filter((student) => {
      const hasSelectedProgramAlready = this.hasStudentPurchasedSelectedUpsell(
        student,
        ids
      );
      if (hasSelectedProgramAlready) {
        if (!quietLog) {
          // console.log("Excluding student: already purchased selected program", {
            // studentName: student.studentName,
            // paymentId: student.paymentId,
            // selectedUpsellIds: ids,
          // });
        }
        return false;
      }
      if (this.selectedIncludesSummerUpsell(ids) && student.isSummerProgram) {
        if (!quietLog) {
          // console.log("Excluding student: summer upsell selected with summer student", {
            // studentName: student.studentName,
            // paymentId: student.paymentId,
            // selectedUpsellIds: ids,
          // });
        }
        return false;
      }
      return true;
    });
  }
  /** True when the selected offer is the current Summer upsell (sessionId 2), not a hardcoded year id. */
  selectedIncludesSummerUpsell(selectedUpsellIds) {
    const ids = (selectedUpsellIds || [])
      .map((id) => Number(id))
      .filter((id) => !Number.isNaN(id));
    // 2026 portal hide used 106; keep it if that catalog row is missing sessionId
    if (ids.includes(106)) {
      return true;
    }
    const programs = [];
    (Array.isArray(this.$bundleData) ? this.$bundleData : []).forEach((program) => {
      programs.push(program);
    });
    // Portal getUpsellProgram returns session blocks; flatten so sessionId 2 is visible
    (Array.isArray(this.$suppPro) ? this.$suppPro : []).forEach((block) => {
      if (block && Array.isArray(block.upsellPrograms)) {
        block.upsellPrograms.forEach((program) => programs.push(program));
      } else if (block) {
        programs.push(block);
      }
    });
    return programs.some((program) => {
      return (
        ids.includes(Number(program.upsellProgramId)) &&
        Number(program.sessionId) === 2
      );
    });
  }
  hasStudentPurchasedSelectedUpsell(student, selectedUpsellIds) {
    if (!Array.isArray(selectedUpsellIds) || selectedUpsellIds.length === 0) {
      return false;
    }
    const identityKey = this.getStudentIdentityKey(student);
    const studentHistorySource =
      Array.isArray(this.$allStudentHistory) && this.$allStudentHistory.length > 0
        ? this.$allStudentHistory
        : this.$previousStudents || [];
    const studentHistory = studentHistorySource.filter(
      (item) => this.getStudentIdentityKey(item) === identityKey
    );
    return studentHistory.some((historyItem) => {
      const purchasedIds = Array.isArray(historyItem.upsellProgramIds)
        ? historyItem.upsellProgramIds.map((id) => Number(id))
        : [];
      return selectedUpsellIds.some((id) => purchasedIds.includes(id));
    });
  }
  getEligibleStudentsBySelectedProgram(students) {
    const selectedUpsellIds = this.$selectedProgram.map((program) =>
      Number(program.upsellProgramId)
    );
    // console.log("Selected upsell ids for student filter", selectedUpsellIds);
    return this.getEligibleStudentsBySelectedUpsellIds(
      students,
      selectedUpsellIds,
      false
    );
  }
  /** Show or hide each program card based on eligibility if only that program applied (on load / student refresh). */
  syncPerProgramCardVisibility() {
    if (!Array.isArray(this.$bundleData) || this.$bundleData.length === 0) {
      return;
    }
    if (!Array.isArray(this.$previousStudents) || this.$previousStudents.length === 0) {
      return;
    }
    this.$bundleData.forEach((program) => {
      const id = program.upsellProgramId;
      const eligible = this.getEligibleStudentsBySelectedUpsellIds(
        this.$previousStudents,
        [id],
        true
      );
      const show = eligible.length > 0;
      document.querySelectorAll(`[data-upsell-program-card="${id}"]`).forEach((el) => {
        if (show) {
          el.style.removeProperty("display");
        } else {
          el.style.setProperty("display", "none", "important");
        }
      });
    });
    this.syncUpsellRoundedShellVisibility();
  }
  /** Hide outer upsell wrapper when no program has any eligible student. */
  syncUpsellRoundedShellVisibility() {
    if (!Array.isArray(this.$bundleData) || this.$bundleData.length === 0) {
      return;
    }
    if (!Array.isArray(this.$previousStudents) || this.$previousStudents.length === 0) {
      return;
    }
    const anyProgramHasEligibleStudent = this.$bundleData.some((program) => {
      const eligible = this.getEligibleStudentsBySelectedUpsellIds(
        this.$previousStudents,
        [program.upsellProgramId],
        true
      );
      return eligible.length > 0;
    });
    if (!anyProgramHasEligibleStudent) {
      this.upSellEls.forEach((el) => {
        el.style.setProperty("display", "none", "important");
      });
      // console.log("[PortalUpsell] Hiding bundle-sem-rounded-red-div; no eligible students for any program");
      return;
    }
    if (this.$portalStudentDataAvailable !== false) {
      this.upSellEls.forEach((el) => {
        el.style.removeProperty("display");
      });
    }
  }
  /** Copy upsell id onto buy-now modal flex rows so show/hide matches Webflow layout. */
  hydrateBuyNowModalProgramRows() {
    const modal = document.getElementById("buyNowModal");
    if (!modal) {
      return;
    }
    modal.querySelectorAll(".bundle-sem-content-flex-wrapper").forEach((row) => {
      if (row.closest(".bundle-sem-content-inner-div[data-upsell-program-card]")) {
        return;
      }
      const input = row.querySelector("[data-upsell-program-id]");
      if (!input) {
        return;
      }
      const id = input.getAttribute("data-upsell-program-id");
      if (id !== null && id !== "") {
        row.setAttribute("data-upsell-program-card", id);
      }
    });
  }
  renderStudentOptions(students) {
    const selectBoxes = this.getPortalStudentSelectElements();
    if (!selectBoxes.length) {
      // console.log("portal-students select box not found");
      return;
    }
    const previousValue = selectBoxes[0].value;
    // Rebuild student options on every matching select (page + modal duplicates).
    selectBoxes.forEach((selectBox) => {
      selectBox.innerHTML = "";
      const defaultOption = document.createElement("option");
      defaultOption.value = "";
      defaultOption.textContent = "Select a student";
      selectBox.appendChild(defaultOption);
      students.forEach((item) => {
        const option = document.createElement("option");
        option.value = item.paymentId;
        option.textContent = `${item.studentName}`;
        if (students.length === 1) {
          option.selected = true;
        }
        selectBox.appendChild(option);
      });
    });
    const stillValid =
      previousValue &&
      students.some((s) => String(s.paymentId) === String(previousValue));
    const valueToSet = stillValid ? previousValue : "";
    selectBoxes.forEach((selectBox) => {
      selectBox.value = valueToSet;
      selectBox.dispatchEvent(new Event("change", { bubbles: true }));
      selectBox.dispatchEvent(new Event("input", { bubbles: true }));
    });
    // console.log("Rendered portal-students options", {
      // selectCount: selectBoxes.length,
      // students: students.map((s) => ({
        // studentName: s.studentName,
        // paymentId: s.paymentId,
        // isBundled: s.isBundled,
        // upsellProgramIds: s.upsellProgramIds,
      // })),
    // });
  }
  refreshStudentListBySelectedProgram() {
    if (!Array.isArray(this.$previousStudents) || this.$previousStudents.length === 0) {
      // console.log("No cached students available for filtering");
      return;
    }
    const eligibleStudents = this.getEligibleStudentsBySelectedProgram(this.$previousStudents);
    // console.log("Filtered student list by selected program", {
      // selectedProgramIds: this.$selectedProgram.map((p) => p.upsellProgramId),
      // totalStudents: this.$previousStudents.length,
      // eligibleStudents: eligibleStudents.length,
    // });
    this.renderStudentOptions(eligibleStudents);
    this.hydrateBuyNowModalProgramRows();
    this.syncPerProgramCardVisibility();
  }

  async initSupplementaryPayment(paymentId, upsellProgramId, programName, amount) {
    // console.log("initSupplementaryPayment started", {
      // paymentId: paymentId,
      // upsellProgramId: upsellProgramId,
      // amount: amount,
    // });

    // Open Bergen credits modal and wait for user's decision
    // This will show the modal, fetch credit data, and wait for user to choose apply/no
   const applyCredit = await Utils.waitForCreditApplicationChoice(this.memberData.memberId);
    
    // applyCredit is now set: true if "apply" was clicked, false if "no" was clicked
    // console.log("Apply credit:", applyCredit);
    // console.log("Credit application choice received", { applyCredit: applyCredit });
    // Must match Stripe session cancel_url. Chrome back follows history (often dashboard);
    // Stripe back uses cancel_url — same string we POST here. Restore full URL on pageshow via sessionStorage.
    var pathForCancel =
      this.memberData && this.memberData.stripeCancelPath
        ? (this.memberData.stripeCancelPath.indexOf("/") === 0
            ? this.memberData.stripeCancelPath
            : "/" + this.memberData.stripeCancelPath)
        : window.location.pathname;
    var cancelUrl = new URL(window.location.origin + pathForCancel);
    cancelUrl.searchParams.set("returnType", "back");
    cancelUrl.hash = "";
    try {
      sessionStorage.setItem(PORTAL_UPSELL_STRIPE_CANCEL_URL_KEY, cancelUrl.href);
    } catch (e) {}
    // Define the data to be sent in the POST request
    const data = {
      sessionId: "",
      paymentId: paymentId,
      //upsellProgramIds: [parseInt(upsellProgramId), 105, 106],
      upsellProgramIds: upsellProgramId.map((id) => parseInt(id)),
      successUrl:
        this.memberData.site_url +
        "portal/dashboard?success=true",
      cancelUrl: cancelUrl.href,
      label: programName,
      amount: parseFloat(amount * 100),
      source: "portal_page",
      has_fee: false,
      memberId: this.memberData.memberId,
      applyCredit: applyCredit,
    };
    // console.log("Checkout payload prepared", data);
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
        // console.log("Success:", data); // Handle the JSON data
        // console.log("Checkout API success response", data);
        if (data.success) {
          // console.log(data.cardUrl);
          window.location.href = data.cardUrl;
        } else {
          // console.log("Checkout API response marked unsuccessful");
          this.resetPaySuppProgramButton();
        }
      })
      .catch((error) => {
        console.error("There was a problem with the fetch operation:", error); // Handle errors
        // console.log("Checkout API request failed", { error: error.message });
        this.resetPaySuppProgramButton();
      });
  }
  resetPaySuppProgramButton() {
    const payBtn = document.getElementById("pay-supp-program");
    if (!payBtn) return;
    payBtn.innerHTML = "Pay Now";
    payBtn.style.pointerEvents = "auto";
    payBtn.disabled = false;
    // console.log("Pay button reset to default state");
  }
  attachBackRestoreHandler() {
    var $this = this;
    window.addEventListener("pageshow", function (event) {
      // console.log("pageshow triggered", { persisted: event.persisted });
      const navEntries = performance.getEntriesByType("navigation");
      const isHistoryNav =
        navEntries &&
        navEntries.length > 0 &&
        navEntries[0].type === "back_forward";
      if (!(event.persisted || isHistoryNav)) {
        // console.log("pageshow ignored; not a history navigation");
        return;
      }
      var stored = null;
      try {
        stored = sessionStorage.getItem(PORTAL_UPSELL_STRIPE_CANCEL_URL_KEY);
      } catch (e) {}
      if (stored) {
        // console.log("Found stored cancel URL", { stored: stored });
        try {
          var storedU = new URL(stored);
          var currentU = new URL(window.location.href);
          var storedKey = storedU.origin + storedU.pathname + storedU.search;
          var currentKey = currentU.origin + currentU.pathname + currentU.search;
          if (storedKey !== currentKey && storedU.origin === currentU.origin) {
            // console.log("Restoring page via stored cancel URL");
            window.location.replace(stored);
            return;
          }
        } catch (e2) {}
      }
      try {
        sessionStorage.removeItem(PORTAL_UPSELL_STRIPE_CANCEL_URL_KEY);
      } catch (e3) {}
      $this.resetPaySuppProgramButton();
    });
  }
  handlePaymentEvents() {
    var $this = this;
    const payBtn = document.getElementById("pay-supp-program");
    payBtn.addEventListener("click", function (event) {
      event.preventDefault();
      // console.log("Pay button clicked", {
        // selectedCount: $this.$selectedProgram.length,
      // });

      const portalSelects = $this.getPortalStudentSelectElements();
      const studentEl =
        portalSelects.find((el) => el.offsetParent !== null && el.value) ||
        portalSelects.find((el) => el.value) ||
        portalSelects[0];
      if (studentEl && studentEl.value) {
        payBtn.innerHTML = "Processing...";
        payBtn.style.pointerEvents = "none";
        payBtn.disabled = true;
        let programName = $this.$selectedProgram.map(
          (program) => program.label 
        ).join(", ");
        let upsellProgramId = $this.$selectedProgram.map(
          (program) => program.upsellProgramId
        );
        let amount = (
          $this.$selectedProgram.reduce((total, program) => total + program.portal_amount, 0) + $this.discount_amount
        ).toFixed(2);
        // Check if the program name, upsellProgramId, amount, and paymentId are defined
        let paymentId = studentEl.value;
        // console.log("Payment input prepared", {
          // paymentId: paymentId,
          // programName: programName,
          // amount: amount,
        // });
        if (programName && upsellProgramId && amount && paymentId) {
          $this.initSupplementaryPayment(
            paymentId,
            upsellProgramId,
            programName,
            amount
          );
        } else {
          // console.log("Payment blocked; missing required fields");
          $this.resetPaySuppProgramButton();
        }
      } else {
        // console.log("Payment blocked; student not selected");
        alert("Please select student");
        $this.resetPaySuppProgramButton();
      }
    });
  }
  updatePayNowModelAmount() {
    var $this = this;
    let upSellAmount = document.querySelectorAll(
      "[data-cart-total='cart-total-price']"
    );
    if (upSellAmount.length > 0) {
      upSellAmount.forEach((up_Sell_price) => {
        up_Sell_price.innerHTML =
          "$" + ($this.$selectedProgram.portal_amount + $this.discount_amount);
      });
    }

    // Update buy now modal title
    let upSellTitle = document.querySelectorAll("[data-cart='title']");
    if (upSellTitle.length > 0) {
      upSellTitle.forEach((up_Sell_title) => {
        up_Sell_title.innerHTML = $this.$selectedProgram.label;
      });
    }
  }
  disableEnableBuyNowButton() {
    // is selected program is empty then disable the buy now button
    const buyNowButton = document.querySelectorAll(".add-to-cart, .bundle-add-to-cart");
    if (this.$selectedProgram.length === 0) {
      buyNowButton.forEach((button) => {
        button.disabled = true; // Disable each button
        button.classList.add("disabled");
      });
      // console.log("Buy now buttons disabled");
    } else {
      buyNowButton.forEach((button) => {
        button.disabled = false; // Enable each button
        button.classList.remove("disabled");
      });
      // console.log("Buy now buttons enabled", {
        // selectedCount: this.$selectedProgram.length,
      // });
    }
    this.refreshStudentListBySelectedProgram();
  }
  // Generate a card for payNow-modal-card-container
  createPayNowModalCard(singleBundleData) {
    var $this = this;
    const upSellAmount = document.querySelectorAll(
      "[data-cart-total='cart-total-price']"
    );

    // Outer card wrapper — one data-upsell-program-card per pay-now program (matches hide scope)
    const wrapper = this.creEl("div", "bundle-sem-content-inner-div");
    wrapper.setAttribute("data-upsell-program-card", singleBundleData.upsellProgramId);
    const isSelected = this.$selectedProgram.find(
      (program) => program.upsellProgramId === singleBundleData.upsellProgramId
    );

    if (isSelected != undefined) {
      // Already selected program(s)
      const title = this.creEl("p", "bundle-sem-title-text");
      title.textContent = "Already selected program(s)";
      wrapper.appendChild(title);
      
      const flexWrapper = this.creEl("div", "bundle-sem-content-flex-wrapper");
      const nameText = this.creEl("p", "bundle-sem-name-text");
      nameText.textContent = `${singleBundleData.label || "Winter/Spring"} (${singleBundleData.yearId || "2026"})`;
      flexWrapper.appendChild(nameText);

      const priceWrapper = this.creEl("div", "bundle-sem-text-price-wrapper");
      const price = this.creEl("div", "bundle-sem-popup-price-gray small");
      price.setAttribute("data-addon", "price");
      price.innerHTML = singleBundleData.portal_disc_amount
        ? `$${this.numberWithCommas(singleBundleData.portal_disc_amount)}<br>`
        : "$3,770<br>";
      const discountPrice = this.creEl("div", "bundle-sem-price-text");
      discountPrice.setAttribute("data-addon", "discount-price");
      discountPrice.textContent = singleBundleData.portal_amount
        ? `$${this.numberWithCommas(singleBundleData.portal_amount)}`
        : "$3,350";
      priceWrapper.appendChild(price);
      priceWrapper.appendChild(discountPrice);

      flexWrapper.appendChild(priceWrapper);
      wrapper.appendChild(flexWrapper);
      return wrapper;
    } else {
      // You can also pre-register for
      const title = this.creEl("p", "bundle-sem-title-text");
      title.textContent = "You can also pre-register for";
      wrapper.appendChild(title);

      const flexWrapper = this.creEl("div", "bundle-sem-content-flex-wrapper");
      const textWithCheckbox = this.creEl("div", "bundle-sem-text-with-checkbox");
      const checkboxDiv = this.creEl("div", "w-embed");
      const input = this.creEl("input", "bundle-sem-checkbox");
      input.type = "checkbox";
      input.name = "bundle-sem";
      input.value = singleBundleData.label || "";
      input.setAttribute("data-upsell-program-id", singleBundleData.upsellProgramId);
      checkboxDiv.appendChild(input);
      textWithCheckbox.appendChild(checkboxDiv);

      const nameText = this.creEl("p", "bundle-sem-name-text");
      nameText.textContent = `${singleBundleData.label || "Winter/Spring"} (${singleBundleData.yearId || "2026"})`;
      textWithCheckbox.appendChild(nameText);
      this.attachCheckboxRowToggle(textWithCheckbox, input);

      flexWrapper.appendChild(textWithCheckbox);

      const priceWrapper = this.creEl("div", "bundle-sem-text-price-wrapper");
      const price = this.creEl("div", "bundle-sem-popup-price-gray small");
      price.setAttribute("data-addon", "price");
      price.innerHTML = singleBundleData.portal_disc_amount
        ? `$${this.numberWithCommas(singleBundleData.portal_disc_amount)}<br>`
        : "$3,770<br>";
      const discountPrice = this.creEl("div", "bundle-sem-price-text");
      discountPrice.setAttribute("data-addon", "discount-price");
      discountPrice.textContent = singleBundleData.portal_amount
        ? `$${this.numberWithCommas(singleBundleData.portal_amount)}`
        : "$3,350";
      priceWrapper.appendChild(price);
      priceWrapper.appendChild(discountPrice);

      flexWrapper.appendChild(priceWrapper);
      wrapper.appendChild(flexWrapper);

      // Add checkbox event logic
      input.addEventListener("change", (event) => {
        // console.log("Pay now modal checkbox changed", {
          // programId: singleBundleData.upsellProgramId,
          // checked: event.target.checked,
        // });
        if (event.target.checked) {
          if (!this.$selectedProgram.includes(singleBundleData)) {
            this.$selectedProgram.push(singleBundleData);
          }
        } else {
          this.$selectedProgram = this.$selectedProgram.filter(
            (program) =>
              program.upsellProgramId !== singleBundleData.upsellProgramId
          );
        }
        // update amount in data-cart-total="cart-total-price" html element
        if (upSellAmount.length > 0) {
          upSellAmount.forEach((up_Sell_price) => {
            if (this.$selectedProgram.length === 0) {
              up_Sell_price.innerHTML = "$0";
              this.updateCreditModalAmount(0.00);
            } else {
              const totalAmount = this.$selectedProgram.reduce(
                (acc, program) => acc + program.portal_amount,
                0
              );
              up_Sell_price.innerHTML = "$" + this.numberWithCommas(totalAmount);
              this.updateCreditModalAmount(totalAmount);
            }
          });
        }
        // checked and unchecked all elements based on data-upsell-program-id
        const allCheckboxes = document.querySelectorAll("[data-upsell-program-id]");
        allCheckboxes.forEach((checkbox) => {
          if (
            checkbox.getAttribute("data-upsell-program-id") ==
            singleBundleData.upsellProgramId
          ) {
            checkbox.checked = event.target.checked;
            checkbox.parentElement.parentElement.classList.toggle("border-brown-red", event.target.checked);
          }
        });
        this.disableEnableBuyNowButton();
        // console.log("Pay now modal selection updated", {
          // selectedCount: this.$selectedProgram.length,
        // });
      });

      return wrapper;
    }
    
  }
  // Render a list of cards in the payNow-modal-card-container
  renderPayNowModalCards() {
    var programs = this.$bundleData;
    const payNowContainer = document.querySelector("[data-upSell='payNow-modal-card-container']");
    if (!payNowContainer) return;
    // console.log("Rendering pay now modal cards", {
      // bundleCount: programs.length,
      // selectedCount: this.$selectedProgram.length,
    // });
    if (this.$selectedProgram.length == programs.length) {
      payNowContainer.innerHTML = "";
      const allPrograms = Array.isArray(this.$bundleData) ? this.$bundleData : programs;
      let isFirstCard = true;
      allPrograms.forEach((program) => {
        const card = this.createPayNowModalCard(program);
        if (!isFirstCard) {
          const titleEl = card.querySelector(".bundle-sem-title-text");
          if (titleEl) {
            titleEl.remove();
          }
        }
        isFirstCard = false;
        payNowContainer.appendChild(card);
      });
      // console.log("Pay now modal: all programs selected; rendered rows for hide sync", {
        // renderedCount: allPrograms.length,
      // });
      this.hydrateBuyNowModalProgramRows();
      this.syncPerProgramCardVisibility();
      return;
    }
    payNowContainer.innerHTML = "";
    // Sort programs: selected programs first, then the rest
    programs = [
      ...programs.filter(p => this.$selectedProgram.some(sel => sel.upsellProgramId === p.upsellProgramId)),
      ...programs.filter(p => !this.$selectedProgram.some(sel => sel.upsellProgramId === p.upsellProgramId))
    ];
    programs.forEach(program => {
      // Show "Already selected program(s)" title only once at the top if more than one program is selected
      const card = this.createPayNowModalCard(program);
      payNowContainer.appendChild(card);
    });
    // console.log("Pay now modal cards rendered", { renderedCount: programs.length });
    this.hydrateBuyNowModalProgramRows();
    this.syncPerProgramCardVisibility();
  }

  updateCreditModalAmount(amount) {
     // For the credit modal amount update
    // NEW — update .current-price-gray without changing any logic
    const grayElem = document.querySelector(".current-price-gray");
    if (grayElem) grayElem.innerHTML = `$${amount.toFixed(2)}`;
      // After deposit price is updated, now recalc the discount
    Utils.calculateDiscountPrice();
    // console.log("Credit modal amount updated", { amount: amount });
  }
}

