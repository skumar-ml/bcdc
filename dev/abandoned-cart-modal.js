/*

Purpose: Displays a modal to prompt users to recover abandoned checkout carts. Validates cart age, program start dates, and respects user dismissal preferences before showing the modal. Also fills the header cart with the latest semester and summer checkouts.

Brief Logic: Checks localStorage or fetches cart data from API. Validates that cart is older than configured hours but less than 5 months, program hasn't started, and 7-day cooldown period has passed. If all conditions pass, displays modal. The header cart reads semesterCartData and summerCartData, then asks the API so a purchased cart that now returns empty is cleared from localStorage.

Are there any dependent JS files: No

*/
class AbandonedCartModal {
  // Initializes the abandoned cart modal with data and sets up event listeners
  constructor(data) {
    this.data = data;
    this.baseUrl = data.baseUrl;
    this.memberId = data.memberId;
    this.modalId = data.modalId;
    this.modal = document.getElementById(this.modalId);
    this.locations = [{"locationId":1,"locationName":"Glen Rock", "slug": "glen-rock"},{"locationId":3,"locationName":"Online", "slug": "online"},{"locationId":2,"locationName":"Fort Lee", "slug": "fort-lee"},{"locationId":4,"locationName":"Livingston", "slug": "livingston"},{"locationId":5,"locationName":"Other", "slug": "other"},{"locationId":6,"locationName":"White Plains", "slug": "white-plains"}];
    this.closeButtons = this.modal?.querySelectorAll(".continue-browse, .close-abandoned");
    this.cartAnimationStarted = false;
    this.init();
  }

  // Sets up event listeners for modal close buttons and checks if modal should be displayed
  init() {
    if (this.modal && this.closeButtons) {
      this.closeButtons.forEach((button) => {
        button.addEventListener("click", () => {
          this.closeModal();
          this.setModelDisplay();
          
        });
      });
    }
    this.bindNewCartMenu();
    this.checkAndDisplayModal();
  }
  // Checks if a given date is within the past week
  isWithinAWeek(dateString) {
    const date = new Date(dateString);
    const now = new Date();
    const oneWeekAgo = new Date();
    oneWeekAgo.setDate(now.getDate() - 7);
    return date >= oneWeekAgo && date <= now;
  }
  // Validates if selling session has started based on cart creation date
  checkSellingSession(cartData){
        if(!cartData){
            return false;
        }
        var data = null;
        try {
            data = typeof cartData === "string" ? JSON.parse(cartData) : cartData;
        } catch (e) {
            return false;
        }
        if(!data){
            return false;
        }
        var is_selling_started = true;
        if (!data.levelId || !data.createdOn) {
            return true;
        }
        const createdOnDate = new Date(data.createdOn);
         // Condition 2.5: If createdOnDate is less than September 29th AND September 29th is greater than current date OR createdOnDate is greater than current date
         const currentYear = new Date().getFullYear();
         const sellingStartDate = new Date(currentYear, 8, 29); // Month is 0-indexed, so 8 = September
         const currentDate = new Date();
         if (createdOnDate < sellingStartDate && sellingStartDate <= currentDate) {
           localStorage.removeItem("semesterCartData");
           var activeCheckout = this.readStoredCart("checkOutData");
           if (activeCheckout && activeCheckout.levelId) {
             localStorage.removeItem("checkOutData");
           }
           is_selling_started = false;
         }
         return is_selling_started;
    }

  expireStaleSemesterCart() {
    var semesterCart = localStorage.getItem("semesterCartData");
    if (semesterCart) this.checkSellingSession(semesterCart);
  }
  // Main method to check cart data and display modal if conditions are met
  checkAndDisplayModal() {
    var $this = this;
    if (
      window.location.pathname.includes("/cart/") ||
      window.location.pathname.includes("log-in")
    ) {
      return;
    }
    
    $this.expireStaleSemesterCart();
    var cartData = localStorage.getItem("checkOutData");
    var is_selling_started = cartData ? $this.checkSellingSession(cartData) : true;
    if (cartData && !is_selling_started) {
      cartData = localStorage.getItem("checkOutData");
    }
    $this.syncHeaderCartsFromCheckout();
    try {
      $this.displayCartMenuData();
    } catch (e) {
      console.error("Error displaying cart menu:", e);
    }

    var popupData = $this.getPopupCheckoutData();
    if (popupData?.createdOn && popupData?.levelId && is_selling_started) {
      $this.checkAndDisplayModals(popupData).then(() => {
        $this.openModal();
        $this.addLinkTOViewCartBtn();
      }).catch((error) => {
        console.error("Error displaying modal:", error);
      });
    }

    // Checkout pages keep a local cart that the API may not have saved yet.
    // Other pages ask the API so a completed purchase can clear leftover carts.
    if ($this.isCheckoutPage() && cartData && is_selling_started && !$this.missingHeaderCartKey()) {
      return;
    }

    this.fetchCartDataFromAPI()
      .then((data) => {
        $this.applyApiCartResponse(data);
        if (!localStorage.getItem("checkOutData") && data?.createdOn) {
          try {
            localStorage.setItem("checkOutData", JSON.stringify(data));
            $this.syncHeaderCartsFromCheckout();
          } catch (e) {
            console.warn("Failed to save API checkout:", e);
          }
        }
        $this.displayCartMenuData();
        var fetchedPopupData = $this.getPopupCheckoutData(data);
        if ((!cartData || !is_selling_started) && fetchedPopupData?.createdOn) {
          return $this.checkAndDisplayModals(fetchedPopupData);
        }
      }).then((result) => {
        if (!result) return;
        $this.openModal();
        $this.addLinkTOViewCartBtn();
      }).catch((error) => {
        try { $this.displayCartMenuData(); } catch (e) {}
        console.error("Error fetching cart data:", error);
      });
  }
  // Validates cart age and cooldown period before displaying modal
  checkAndDisplayModals(data) {
    return new Promise((resolve, reject) => {
      const createdOnDate = new Date(data.createdOn);
      const sixHoursAgo = new Date(Date.now() - this.data.hour * 60 * 60 * 1000);
      // Condition 1: If abandoned cart happened less than 6 hours ago
      if (createdOnDate > sixHoursAgo) {
          reject(`Fetched cart data is less than ${this.data.hour} hours old, not displaying modal.`);
        return;
      }

      const fiveMonthsAgo = new Date();
      fiveMonthsAgo.setMonth(fiveMonthsAgo.getMonth() - 5);

      // Condition 2: If abandoned cart happened 5 months ago
      if (createdOnDate < fiveMonthsAgo) {
        reject("Fetched cart data is older than 5 months, not displaying modal.");
        return;
      }
      
      // Condition 4: If user closes pop-up with “Continue Browsing” or cross button, show it again after 7 days
      const isAbandonedModalOpen = localStorage.getItem("isAbandonedModalOpen");
      if (isAbandonedModalOpen === "true") {
        const lastOpenedDate = new Date(localStorage.getItem("lastModalClosedDate"));
        const now = new Date();
        const sevenDaysLater = new Date(lastOpenedDate);
        sevenDaysLater.setDate(lastOpenedDate.getDate() + 7);

        if (now < sevenDaysLater) {
          reject("Modal was closed less than 7 days ago, not displaying modal.");
          return;
        }
      }

      // If all conditions pass, resolve to display the modal
      resolve("All conditions passed, displaying modal.");
    });
  }
  // Sets the modal display flag and last closed date in localStorage
  setModelDisplay() {
    localStorage.setItem("isAbandonedModalOpen", true);
    localStorage.setItem(
      "lastModalClosedDate",
      new Date().toISOString()
    );  
  }

  // Fetches cart data from API endpoint using member ID
  async fetchCartDataFromAPI() {
    if (!this.baseUrl || !this.memberId || typeof bdcFetch !== "function") {
      throw new Error("Cart API is not available");
    }
    const response = await bdcFetch(
      `${this.baseUrl}` + "getCheckoutUrlByMemberId/" + this.memberId
    );
    if (!response?.ok || typeof response.json !== "function") {
      throw new Error("Network response was not ok");
    }
    const data = await response.json();
    return data && typeof data === "object" && !Array.isArray(data) ? data : {};
  }
  // Opens the abandoned cart modal by adding show class and setting display
  openModal() {
    if (this.modal) {
      this.modal.classList.add("show");
      this.modal.style.display = "flex";
    }
  }

  // Closes the abandoned cart modal by removing show class and hiding display
  closeModal() {
    if (this.modal) {
      this.modal.classList.remove("show");
      this.modal.style.display = "none";
    }
  }

  // Handles clicking outside the modal to close it
  handleOutsideClick(event) {
    if (event.target === this.modal) {
      this.closeModal();
    }
  }

  // Adds cart URL link to the view cart button based on stored cart data
  addLinkTOViewCartBtn() {
    const viewCartBtn = document.getElementById("view-cart-btn");
    const parsedCartData = this.getPopupCheckoutData();
    if (viewCartBtn && parsedCartData?.levelId) {
        const levelId = String(parsedCartData.levelId).toLowerCase().replace(/\s+/g, '-');
        viewCartBtn.href = `${window.location.origin}/programs/level-${levelId}?returnType=back`;
    }
    // Add event listener to viewCartBtn
  }
  readStoredCart(key) {
    try {
      var raw = localStorage.getItem(key);
      if (!raw) return null;
      var data = JSON.parse(raw);
      return data && typeof data === "object" ? data : null;
    } catch (e) {
      return null;
    }
  }

  decodeHtmlEntities(value) {
    if (value == null || value === "") return value;
    return String(value)
      .replace(/&amp;/g, "&")
      .replace(/&#38;/g, "&")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'");
  }

  cleanStoredCartLabel(key, data) {
    if (!data || !data.label) return data;
    var decoded = this.decodeHtmlEntities(data.label);
    if (decoded === data.label) return data;
    data.label = decoded;
    try {
      localStorage.setItem(key, JSON.stringify(data));
    } catch (e) {
      console.warn("Failed to rewrite cart label:", e);
    }
    return data;
  }

  isSummerCart(data) {
    if (!data || data.levelId) return false;
    return !!(data.programId || data.summerSessionId || data.updateData || data.cartType === "summer" || (data.successUrl && String(data.successUrl).indexOf("type=Summer") !== -1));
  }

  isSemesterCart(data) {
    return !!(data && data.levelId && (data.firstName || data.studentName));
  }

  getPopupCheckoutData(source) {
    var data = source && typeof source === "object" ? source : this.readStoredCart("checkOutData");
    if (this.isSemesterCart(data)) return data;
    var semester = data?.semesterCart;
    if (!this.isSemesterCart(semester)) return null;
    return Object.assign({}, semester, { createdOn: data.createdOn || semester.createdOn });
  }

  isValidHeaderCart(cart, type) {
    if (type === "semester") return this.isSemesterCart(cart);
    return !!(this.isSummerCart(cart) && (cart?.firstName || cart?.studentName));
  }

  missingHeaderCartKey() {
    return !this.isValidHeaderCart(this.readStoredCart("semesterCartData"), "semester")
      || !this.isValidHeaderCart(this.readStoredCart("summerCartData"), "summer");
  }

  isCheckoutPage() {
    var path = window.location.pathname || "";
    return path.indexOf("/programs/") === 0 || /^\/summer\/[^/?#]+/.test(path);
  }

  apiHeaderCart(data, type) {
    var nested = type === "summer" ? data?.summerCart : data?.semesterCart;
    if (this.isValidHeaderCart(nested, type)) return nested;
    return this.isValidHeaderCart(data, type) ? data : null;
  }

  saveApiHeaderCart(key, cart, type) {
    if (!cart || typeof cart !== "object") return;
    if (this.isValidHeaderCart(this.readStoredCart(key), type) || !this.isValidHeaderCart(cart, type)) return;
    if (type === "summer" && cart.label) {
      cart = Object.assign({}, cart);
      cart.label = this.decodeHtmlEntities(cart.label);
    }
    try {
      localStorage.setItem(key, JSON.stringify(cart));
    } catch (e) {
      console.warn("Failed to save API cart:", e);
    }
  }

  // Missing semesterCart or summerCart is the same as null, so one absent cart
  // does not block the other header card. After purchase the API returns {},
  // and leftover local carts are removed except on the checkout page itself.
  applyApiCartResponse(data) {
    try {
      if (!data || typeof data !== "object") return;
      this.syncApiHeaderCart("semesterCartData", this.apiHeaderCart(data, "semester"), "semester");
      this.syncApiHeaderCart("summerCartData", this.apiHeaderCart(data, "summer"), "summer");
      if (!this.isCheckoutPage()) this.clearStaleCheckoutData();
    } catch (e) {
      console.warn("Failed to apply API carts:", e);
    }
  }

  syncApiHeaderCart(key, cart, type) {
    if (cart) {
      this.saveApiHeaderCart(key, cart, type);
      return;
    }
    if (this.isCheckoutPage()) return;
    try {
      localStorage.removeItem(key);
    } catch (e) {
      console.warn("Failed to clear API cart:", e);
    }
  }

  clearStaleCheckoutData() {
    var checkout = this.readStoredCart("checkOutData");
    if (!checkout) return;
    var semesterOk = this.isValidHeaderCart(this.readStoredCart("semesterCartData"), "semester");
    var summerOk = this.isValidHeaderCart(this.readStoredCart("summerCartData"), "summer");
    var popup = this.getPopupCheckoutData(checkout);
    if ((!semesterOk && !summerOk) || (popup && !semesterOk) || (this.isSummerCart(checkout) && !summerOk)) {
      try {
        localStorage.removeItem("checkOutData");
      } catch (e) {
        console.warn("Failed to clear stale checkout:", e);
      }
    }
  }

  // Copies the active checkout into the matching header-cart key when that key is empty.
  syncHeaderCartsFromCheckout() {
    var checkout = this.readStoredCart("checkOutData");
    if (!checkout) return;
    if (this.isSummerCart(checkout)) this.cleanStoredCartLabel("checkOutData", checkout);
    if (this.isSemesterCart(checkout) && this.shouldReplaceSavedCart("semesterCartData", checkout)) {
      localStorage.setItem("semesterCartData", JSON.stringify(checkout));
    }
    if (this.isSummerCart(checkout) && this.shouldReplaceSavedCart("summerCartData", checkout)) {
      localStorage.setItem("summerCartData", JSON.stringify(checkout));
    }
  }

  shouldReplaceSavedCart(key, checkout) {
    var saved = this.readStoredCart(key);
    if (!saved) return true;
    var type = key === "summerCartData" ? "summer" : "semester";
    if (this.isValidHeaderCart(saved, type)) {
      if (!this.isValidHeaderCart(checkout, type) || !saved.createdOn || !checkout?.createdOn) return false;
      return checkout.createdOn >= saved.createdOn;
    }
    if (!saved.createdOn) return true;
    if (!checkout?.createdOn) return false;
    return checkout.createdOn >= saved.createdOn;
  }

  studentDisplayName(cart) {
    if (!cart) return "";
    if (cart.lastName) return ((cart.firstName || "") + " " + cart.lastName).trim();
    if (cart.studentName) return cart.studentName;
    return cart.firstName || "";
  }

  locationDisplayName(cart) {
    if (!cart) return "";
    var locationId = cart.locationId || cart.updateData?.locationId;
    if (locationId) {
      var byId = this.locations.find(function (loc) { return loc.locationId === Number(locationId); });
      if (byId) return byId.locationName;
    }
    if (cart.location) {
      var bySlug = this.locations.find(function (loc) { return loc.slug === cart.location; });
      if (bySlug) return bySlug.locationName;
    }
    return "";
  }

  semesterLevelLabel(cart) {
    var id = String(cart?.levelId || "");
    var special = {
      competitivetrack: "Competitive Track",
      customizedtrack: "Customized Track",
      worldschools: "World Schools"
    };
    if (special[id.toLowerCase()]) return special[id.toLowerCase()];
    if (cart?.levelName) return cart.levelName;
    if (/^\d/.test(id)) return "Level " + id;
    return id;
  }

  formatClassTime(text) {
    if (!text) return "";
    var value = String(text).replace(/\s+-\s+/g, "–");
    if (value.indexOf(",") === -1) value = value.replace(/^(\S+)\s+/, "$1, ");
    return value;
  }

  parseCartDate(value) {
    if (!value) return null;
    var match = String(value).match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (match) return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
    var date = new Date(value);
    return isNaN(date.getTime()) ? null : date;
  }

  formatShortDate(value) {
    var date = this.parseCartDate(value);
    if (!date) return "";
    return date.toLocaleDateString("en-US", { month: "short", day: "numeric" });
  }

  semesterBundleText(cart) {
    var programs = Array.isArray(cart?.selectedProgram) ? cart.selectedProgram : [];
    var labels = programs.map(function (program) { return program && program.label; }).filter(Boolean);
    if (!labels.length) return "";
    if (labels.length > 1) return "Year-Long Bundle · " + labels.join(" + ");
    return labels[0];
  }

  cartCheckoutUrl(cart, type) {
    var baseUrl = window.location.origin;
    if (type === "summer") {
      var summerPath = cart?.checkoutPath || "/summer-camps";
      return baseUrl + summerPath + (summerPath.indexOf("?") === -1 ? "?" : "&") + "returnType=back";
    }
    if (cart?.checkoutPath && cart.checkoutPath.indexOf("/programs/") === 0) {
      return baseUrl + cart.checkoutPath + "?returnType=back";
    }
    var levelId = String(cart?.levelId || "").toLowerCase().replace(/\s+/g, "-");
    return baseUrl + "/programs/level-" + levelId + "?returnType=back";
  }

  setCartTitle(element, name, detail) {
    if (!element) return;
    element.replaceChildren();
    var strong = document.createElement("strong");
    strong.textContent = name;
    element.appendChild(strong);
    element.appendChild(document.createTextNode("  ·  " + detail));
  }

  fillProgramCard(card, cart, type) {
    if (!card) return;
    if (!cart) {
      card.style.display = "none";
      return;
    }
    card.style.display = "";
    var title = card.querySelector(".ab_card-level-info-wrapper .dm-sans");
    var detail = card.querySelector(":scope > p.dm-sans");
    var note = card.querySelector(":scope > p.brown-text");
    var checkout = card.querySelector("a.button");
    var name = this.studentDisplayName(cart);
    var location = this.locationDisplayName(cart);

    if (type === "semester") {
      this.setCartTitle(title, name, this.semesterLevelLabel(cart));
      if (detail) detail.textContent = [location, this.formatClassTime(cart.timingText)].filter(Boolean).join("  ·  ");
      var bundle = this.semesterBundleText(cart);
      if (note) {
        note.textContent = bundle;
        note.style.display = bundle ? "" : "none";
      }
    } else {
      this.setCartTitle(title, name, this.decodeHtmlEntities(cart.label) || "Summer");
      if (detail) detail.textContent = [location, cart.sessionName].filter(Boolean).join("  ·  ");
      var start = this.formatShortDate(cart.sessionStartDate);
      var end = this.formatShortDate(cart.sessionEndDate);
      var dates = start && end ? start + " – " + end : "";
      if (note) {
        note.textContent = dates;
        note.style.display = dates ? "" : "none";
      }
    }

    if (checkout) {
      checkout.href = this.cartCheckoutUrl(cart, type);
      checkout.onclick = () => {
        try {
          localStorage.setItem("checkOutData", JSON.stringify(cart));
        } catch (e) {
          console.warn("Failed to restore checkout from cart:", e);
        }
      };
    }
  }

  bindNewCartMenu() {
    var menu = document.querySelector(".card-detail-rounded-div-new");
    if (!menu || menu.dataset.cartBound === "true") return;
    menu.dataset.cartBound = "true";
    menu.style.display = "none";

    var trigger = document.querySelector('.cart-icon-rounded-div[data-ms-content="members"]');
    if (trigger) {
      trigger.addEventListener("click", function () {
        menu.style.display = menu.style.display === "block" ? "none" : "block";
      });
    }

    var closeLink = document.getElementById("ab_close_link");
    if (closeLink) {
      closeLink.addEventListener("click", function () {
        menu.style.display = "none";
      });
    }
    var semesterCard = document.getElementById("semester_card");
    var summerCard = document.getElementById("summer_card");
    var bindRemove = (card, key) => {
      if (!card) return;
      var remove = card.querySelector(".ab_card-remove-text");
      if (!remove) return;
      remove.addEventListener("click", () => {
        localStorage.removeItem(key);
        var checkout = this.readStoredCart("checkOutData");
        if (key === "semesterCartData" && this.isSemesterCart(checkout)) localStorage.removeItem("checkOutData");
        if (key === "summerCartData" && this.isSummerCart(checkout)) localStorage.removeItem("checkOutData");
        this.displayCartMenuData();
      });
    };
    bindRemove(semesterCard, "semesterCartData");
    bindRemove(summerCard, "summerCartData");
    this.displayCartMenuData();
  }

  renderNewCartMenu() {
    var menu = document.querySelector(".card-detail-rounded-div-new");
    if (!menu) return false;
    var semesterCart = this.readStoredCart("semesterCartData");
    var summerCart = this.cleanStoredCartLabel("summerCartData", this.readStoredCart("summerCartData"));
    if (!this.isValidHeaderCart(semesterCart, "semester")) semesterCart = null;
    if (!this.isValidHeaderCart(summerCart, "summer")) summerCart = null;

    var semesterCard = document.getElementById("semester_card");
    var summerCard = document.getElementById("summer_card");
    var emptyCard = document.getElementById("empty_card");
    this.fillProgramCard(semesterCard, semesterCart, "semester");
    this.fillProgramCard(summerCard, summerCart, "summer");

    var count = (semesterCart ? 1 : 0) + (summerCart ? 1 : 0);
    var header = menu.querySelector(".ab_card-header-text");
    if (header) header.textContent = "Your cart (" + count + ")";
    if (summerCard) summerCard.classList.toggle("border-top", !!(semesterCart && summerCart));
    if (emptyCard) emptyCard.style.display = count ? "none" : "";

    var wrapper = menu.querySelector(".checkout-detail-wrapper");
    if (wrapper) wrapper.style.display = "";

    var cartRedIcons = document.querySelectorAll("[data-cart-menu='red-icon']");
    cartRedIcons.forEach(function (icon) { icon.style.display = count ? "block" : "none"; });
    if (count) this.setCartAnimation();
    return true;
  }

   // Displays cart information in the menu sidebar with program details and student name
   displayCartMenuData() {
    try {
    this.expireStaleSemesterCart();
    this.syncHeaderCartsFromCheckout();
    var renderedNewCart = this.renderNewCartMenu();
    // Keep the previous cart menu in sync when that markup is still on the page.
    // get checkOutData from local storage
    const noRecordsDivs = document.querySelectorAll("[data-cart-menu='no-records-div']");
    const cartDataDivs = document.querySelectorAll("[data-cart-menu='cart-data-div']:not(.card-detail-rounded-div-new)");
    const cartRedIcons = document.querySelectorAll("[data-cart-menu='red-icon']");
    if(!noRecordsDivs.length && !cartDataDivs.length) {
        if (!renderedNewCart) console.error("No elements found with data-cart-menu attributes.");
        return;
    }
    const checkOutData = this.getPopupCheckoutData();
    if (!checkOutData) {
        noRecordsDivs.forEach(div => div.style.display = "block");
        cartDataDivs.forEach(div => div.style.display = "none");
        return;
    }
    // Display block cart red icons
    cartRedIcons.forEach(icon => { icon.style.display = "block"; });
    
    const programNameElements = document.querySelectorAll("[data-cart-menu='programName']")
    if(programNameElements.length > 0){
        programNameElements.forEach((element) => {
            element.innerHTML = (checkOutData.levelId != "competitivetrack")? "Level " + checkOutData.levelId : "Competitive Track";
        });
    }
    
    const programDateElements = document.querySelectorAll("[data-cart-menu='programDate']")
    if(programDateElements.length > 0){
        programDateElements.forEach((element) => {
            const locationId = checkOutData.locationId;
            const location = checkOutData.location;
            if(locationId) {
              const location = this.locations.find(loc => loc.locationId === locationId);
              if(location) {
                element.style.display = "block";
                element.innerHTML = location.locationName;
              } else {
                element.style.display = "none";
              }
            } else if(location) {
              const location = this.locations.find(loc => loc.slug === checkOutData.location);
              if(location) {
                element.style.display = "block";
                element.innerHTML = location.locationName;
              } else {
                element.style.display = "none";
              }
            }else {
              element.style.display = "none";
            }

        });
    }

    const studentNameElements = document.querySelectorAll("[data-cart-menu='studentName']")
    if(studentNameElements.length > 0){
        studentNameElements.forEach((element) => {
            if(checkOutData.lastName){
                element.innerHTML = checkOutData.firstName + " " + checkOutData.lastName;
            }else if(checkOutData.studentName){
                element.innerHTML = checkOutData.studentName;
            }else {
                element.innerHTML = checkOutData.firstName;
            }
            
        });
    }

    const baseUrl = window.location.origin;
    // convert levelId in lover case and remove spaces
    const levelId = String(checkOutData.levelId).toLowerCase().replace(/\s+/g, '-');
    var cart_url = `${baseUrl}/programs/level-${levelId}?returnType=back`;

    const checkoutLinkElements = document.querySelectorAll("[data-cart-menu='checkoutLink']")
    if(checkoutLinkElements.length > 0){
        checkoutLinkElements.forEach((element) => {
                element.href = cart_url;
        });
    }
    this.setCartAnimation();
    cartDataDivs.forEach(div => div.style.display = "block");
    noRecordsDivs.forEach(div => div.style.display = "none");
    } catch (e) {
      console.error("Error displaying cart menu:", e);
    }
  }
  // Sets up a repeating animation for the cart icon to draw attention
  setCartAnimation(){
    const cartDiv = document.querySelector('.cart-icon-rounded-div');
    if (!cartDiv || this.cartAnimationStarted) return;
    this.cartAnimationStarted = true;
    var intervalId = setInterval(() => {
      cartDiv.classList.add('wiggle');
      setTimeout(() => cartDiv.classList.remove('wiggle'), 700);
      // Clear the interval after 3 seconds
      //clearInterval(intervalId);
    }, 45000);
  }
}





