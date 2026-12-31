/*
Purpose: Boots semester class checkout on Webflow program pages.

Brief Logic: Reads CMS deposit price and level id from window.BDC_CHECKOUT,
starts classDetailsStripe for a logged-in member, and otherwise only turns on
tooltips. Load after utils.js and class_details_stripe_bundle.js.

Are there any dependent JS files: bdc-auth.js, utils.js, class_details_stripe_bundle.js
*/
(function () {
  function readMember() {
    try {
      var raw = localStorage.getItem("memberstack");
      var data = raw ? JSON.parse(raw) : null;
      var info = data && (data.information || data.customFields) ? (data.information || data.customFields) : null;
      var memberId = (info && info.id) || (data && data.id) || "";
      if (!memberId) return null;
      return {
        id: memberId,
        email: data.email || (data.auth && data.auth.email) || "",
        firstName: (info && info["first-name"]) || "",
        lastName: (info && info["last-name"]) || "",
        accountType: (info && info["account-type"]) || "",
      };
    } catch (e) {
      return null;
    }
  }

  function checkoutConfig() {
    var cfg = window.BDC_CHECKOUT || {};
    // Empty CMS level-id used to fall back to 2D on the old inline boot
    var levelId = cfg.levelId || "2D";
    return {
      depositPrice: cfg.depositPrice || "",
      levelId: levelId,
    };
  }

  // Logged-out visitors still need the info tips on the program page
  function initializeToolTips() {
    var elements = document.querySelectorAll("[tip]");
    Array.prototype.forEach.call(elements, function (el) {
      var tip = document.createElement("div");
      tip.innerHTML = "";
      tip.classList.add("tooltip");
      tip.textContent = el.getAttribute("tip");
      var x = el.hasAttribute("tip-left") ? "calc(-100% - 5px)" : "16px";
      var y = el.hasAttribute("tip-top") ? "-100%" : "0";
      tip.style.transform = "translate(" + x + ", " + y + ")";
      el.appendChild(tip);
      el.onpointermove = function (e) {
        if (e.target !== e.currentTarget) return;
        var rect = tip.getBoundingClientRect();
        var rectWidth = rect.width + 16;
        var vWidth = window.innerWidth - rectWidth;
        var rectX = el.hasAttribute("tip-left")
          ? e.clientX - rectWidth
          : e.clientX + rectWidth;
        var minX = el.hasAttribute("tip-left") ? 0 : rectX;
        var maxX = el.hasAttribute("tip-left") ? vWidth : window.innerWidth;
        var nextX = rectX < minX ? rectWidth : rectX > maxX ? vWidth : e.clientX;
        tip.style.left = nextX + "px";
        tip.style.top = e.clientY + "px";
      };
    });
  }

  function initLightbox() {
    if (typeof IframeLightbox !== "function") return;
    Array.prototype.forEach.call(
      document.getElementsByClassName("iframe-lightbox-link"),
      function (el) {
        el.lightbox = new IframeLightbox(el);
      }
    );
  }

  function bootClassDetails() {
    if (typeof handleSelectedParentData === "function") {
      handleSelectedParentData();
    }

    initLightbox();

    var member = readMember();
    if (!member) {
      initializeToolTips();
      return;
    }

    if (!window.BDC_API || typeof classDetailsStripe !== "function") {
      console.error("class-details-boot.js needs bdc-auth.js and class_details_stripe_bundle.js");
      return;
    }

    // parentLogin reads this global when the checkout class is constructed
    window.parentDataApiBaseUrl = window.BDC_API.member;

    var cfg = checkoutConfig();
    localStorage.removeItem("selectedParentData");
    new classDetailsStripe(
      window.BDC_API.class,
      member.id,
      member.email,
      cfg.levelId,
      (member.firstName + " " + member.lastName).trim(),
      cfg.depositPrice,
      window.BDC_API.reporting,
      window.BDC_API.referral,
      member.accountType
    );
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", bootClassDetails);
  } else {
    bootClassDetails();
  }
})();
