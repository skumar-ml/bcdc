/*
Purpose: Prev/next navigation for the public /summer-catalog grade circles.

Brief Logic: Moves the active .circle-container.class-catalog, shows the matching
description panel, and updates the "you are here" labels. Grade and semester
selects stay in the existing summer catalog page script.

Are there any dependent JS files: No
*/
(function () {
  function catalogItems() {
    return Array.prototype.slice.call(
      document.querySelectorAll(".circle-container.class-catalog")
    );
  }

  function gradeNumber(item) {
    var gradeEl = item && item.querySelector(".grade-num");
    return gradeEl ? parseInt(gradeEl.textContent.trim(), 10) : NaN;
  }

  function setActiveLink(link) {
    document.querySelectorAll(".prev-link, .next-link").forEach(function (navLink) {
      navLink.classList.remove("active");
    });
    link.classList.add("active");
  }

  function navigate(direction) {
    var activeItem = document.querySelector(".circle-container.class-catalog.active");
    if (!activeItem) return;

    var allItems = catalogItems();
    var activeGradeNumber = gradeNumber(activeItem);
    var targetGradeNumber = activeGradeNumber;

    if (direction === "prev") {
      targetGradeNumber = activeGradeNumber - 1;
      // Wrap from the first circle back to the last
      if (targetGradeNumber < 1) targetGradeNumber = allItems.length;
    } else if (direction === "next") {
      targetGradeNumber = activeGradeNumber + 1;
      if (targetGradeNumber > allItems.length) targetGradeNumber = 1;
    }

    var targetItem = allItems.find(function (item) {
      return gradeNumber(item) === targetGradeNumber;
    });
    if (!targetItem) return;

    allItems.forEach(function (item) {
      item.classList.remove("active");
    });
    targetItem.classList.add("active");

    document.querySelectorAll('[id^="description-div"]').forEach(function (descriptionDiv) {
      descriptionDiv.style.display = "none";
    });

    var newActiveGradeNumber = gradeNumber(targetItem);
    var matchingDescriptionDiv = document.querySelector(
      '[id^="description-div"][grade-description="' + newActiveGradeNumber + '"]'
    );

    if (matchingDescriptionDiv) {
      var gradeMainText = (targetItem.querySelector(".grade_main-text") || {}).textContent || "";
      var gradeSubText = (targetItem.querySelector(".grade_sub-text") || {}).textContent || "";
      var semesterText = (targetItem.querySelector(".semester-text") || {}).textContent || "";
      var headerTextElement = matchingDescriptionDiv.querySelector(".header-text");
      if (headerTextElement) {
        headerTextElement.textContent =
          gradeMainText.trim() + ", " + gradeSubText.trim() + " - " + semesterText.trim();
      }
      matchingDescriptionDiv.style.display = "block";
    }

    // Live markup uses both hyphen and underscore class names on the bottom label
    document
      .querySelectorAll(".active-class_text-div, .active-class_text_div.bottom")
      .forEach(function (div) {
        div.style.display = "none";
      });

    var gradeTopDiv = targetItem.querySelector(".grade_top-div");
    var gradeBottomDiv = targetItem.querySelector(".grade_bottom-div");
    var activeTextDiv = targetItem.querySelector(".active-class_text-div");
    var activeTextDivBottom = targetItem.querySelector(".active-class_text-div.bottom");

    if (gradeTopDiv && gradeTopDiv.style.display === "flex" && activeTextDiv) {
      activeTextDiv.style.display = "block";
    }
    if (gradeBottomDiv && gradeBottomDiv.style.display === "flex" && activeTextDivBottom) {
      activeTextDivBottom.style.display = "block";
    }
  }

  function initNavigation() {
    // Other pages do not have these circles, so skip quietly if the file is loaded site-wide
    if (!catalogItems().length) return;

    document.querySelectorAll(".prev-link").forEach(function (prevLink) {
      prevLink.addEventListener("click", function (event) {
        event.preventDefault();
        setActiveLink(prevLink);
        navigate("prev");
      });
    });

    document.querySelectorAll(".next-link").forEach(function (nextLink) {
      nextLink.addEventListener("click", function (event) {
        event.preventDefault();
        setActiveLink(nextLink);
        navigate("next");
      });
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initNavigation);
  } else {
    initNavigation();
  }
})();
