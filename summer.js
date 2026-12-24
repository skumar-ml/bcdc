/*
Purpose: Makes 1-week / 2-week session tabs work, and keeps Camp Details tabs working on the same page.

Brief Logic: Week tab menus have no Webflow panes, which stops Webflow from initializing later tab groups. This script adds hidden dummy panes, restarts Webflow tabs, then shows the matching week panel inside each session card. Camp Details stays on native Webflow switching. ?tab= opens the matching Camp Details tab.

Are there any dependent JS files: No. Place this embed after Webflow's JS, or leave it in the footer.
*/
document.addEventListener("DOMContentLoaded", function () {
  repairWeekTabMarkup();
  reinitWebflowTabs();
  initSummerWeekTabs();
  activateCampDetailsTabFromUrl();
});

function repairWeekTabMarkup() {
  document.querySelectorAll(".class_card_container .w-tabs").forEach(function (tabsEl) {
    if (tabsEl.querySelector(":scope > .w-tab-content")) return;

    var content = document.createElement("div");
    content.className = "w-tab-content";
    content.setAttribute("aria-hidden", "true");
    content.style.display = "none";

    tabsEl.querySelectorAll(":scope > .w-tab-menu > .w-tab-link").forEach(function (link) {
      var pane = document.createElement("div");
      pane.className = "w-tab-pane";
      pane.setAttribute("data-w-tab", link.getAttribute("data-w-tab") || "");
      content.appendChild(pane);
    });

    tabsEl.appendChild(content);
  });
}

function reinitWebflowTabs() {
  if (!window.Webflow || typeof Webflow.require !== "function") return;

  var tabs = Webflow.require("tabs");
  if (!tabs) return;

  if (typeof tabs.destroy === "function") tabs.destroy();
  if (typeof tabs.ready === "function") tabs.ready();
}

function initSummerWeekTabs() {
  document.querySelectorAll(".class_card_container").forEach(function (card) {
    var week1 = card.querySelector('[id$="-week-1"]');
    var week2 = card.querySelector('[id$="-week-2"]');
    var tabLinks = card.querySelectorAll(".class_tab-button.w-tab-link");

    if (!week1 || !week2 || !tabLinks.length) return;

    function showWeek(weekNumber) {
      var showWeek1 = weekNumber === 1;

      week1.classList.toggle("hide", !showWeek1);
      week2.classList.toggle("hide", showWeek1);

      tabLinks.forEach(function (link) {
        var isWeek1Tab = link.getAttribute("data-w-tab") === "Tab 1";
        link.classList.toggle("w--current", showWeek1 ? isWeek1Tab : !isWeek1Tab);
      });
    }

    showWeek(1);

    tabLinks.forEach(function (link) {
      link.addEventListener("click", function (event) {
        event.preventDefault();
        var isWeek2 = link.getAttribute("data-w-tab") === "Tab 2";
        showWeek(isWeek2 ? 2 : 1);
      });
    });
  });
}

function activateCampDetailsTabFromUrl() {
  var params = new URLSearchParams(window.location.search);
  var activeTab = params.get("tab");
  if (!activeTab) return;

  var aliases = {
    debate: "intro-debate",
    "intro-to-debate": "intro-debate",
    workshops: "summer-workshops",
    "pf-labs": "summer-pf-labs",
    august: "august-intensive"
  };
  var tabKey = aliases[activeTab] || activeTab;

  var group = document.querySelector('[data-tab-group="camp-details"]');
  if (!group) return;

  var link = group.querySelector('.camp-details-tab-item[data-tab="' + tabKey + '"]');
  if (link) link.click();
}
