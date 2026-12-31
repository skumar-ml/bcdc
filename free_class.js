/*
Free trial class page: loads the Acuity scheduler for the selected grade and location.
Keeps the same location across the Grades 5-6 and Grades 7-8 tabs, and remembers it
in sessionStorage for the current browser tab.
*/

/* Enable Crazy Egg Recording */
(window.CE_API || (window.CE_API = [])).push(function () {
      CE2.startRecording();
});

// Acuity appointment URLs keyed by grade band, then location slug.
const acuityUrls = {
  "5-6": { glenrock: "https://BergenDebate.as.me/?appointmentType=83452450", fortlee: "https://BergenDebate.as.me/?appointmentType=83452731", livingston: "https://BergenDebate.as.me/?appointmentType=83453130", whiteplains: "https://BergenDebate.as.me/?appointmentType=90831606", online: "https://BergenDebate.as.me/?appointmentType=75627558" },
  "7-8": { glenrock: "https://BergenDebate.as.me/?appointmentType=83452597", fortlee: "https://BergenDebate.as.me/?appointmentType=83452869", livingston: "https://BergenDebate.as.me/?appointmentType=83453184", whiteplains: "https://BergenDebate.as.me/?appointmentType=90831606", online: "https://BergenDebate.as.me/?appointmentType=75626636" }
};

document.addEventListener("DOMContentLoaded", () => {
  const spinnerHtml = '<div class="loader"></div>';

  let userClicked = false;
  // Restore the last location chosen in this tab, if any.
  let globalLocation = sessionStorage.getItem("selectedLocation") || null;

  // Replace the pane scheduler with a spinner, then the matching Acuity iframe.
  function loadAcuity(container, grade, location) {
    const url = acuityUrls?.[grade]?.[location];
    if (!url) return console.warn("No URL for", grade, location);
    container.innerHTML = spinnerHtml;

    const iframe = document.createElement("iframe");
    iframe.src = url;
    iframe.width = "100%";
    iframe.height = "800";
    iframe.frameBorder = "0";

    iframe.onload = () => {
      const spinner = container.querySelector(".loader");
      if (spinner) spinner.remove(); 
    };

    container.appendChild(iframe);
  }

  // Mark one location button active in a grade tab and optionally reload Acuity.
  function setActiveLocationInPane(pane, location, load = true) {
    if (!pane) return;
    const btn = pane.querySelector(`.location-btn[data-location="${CSS.escape(location)}"]`);
    // If this pane has no matching location, fall back to its first button.
    const targetBtn = btn || pane.querySelector(".location-btn");
    if (!targetBtn) return;
    // Update classes directly so this does not re-fire the click handlers.
    pane.querySelectorAll(".location-btn").forEach(b => b.classList.remove("active"));
    targetBtn.classList.add("active");

    if (load) {
      // Prefer the active grade button in this pane, else the location button's grade.
      const grade = pane.querySelector(".grade-btn.active")?.dataset.grade || targetBtn.dataset.grade;
      const container = pane.querySelector(".acuity-container");
      if (container && grade) loadAcuity(container, grade, targetBtn.dataset.location);
    }
  }

  // Location click: save the choice and apply it to every grade tab.
  document.querySelectorAll(".location-btn").forEach(btn => {
    btn.addEventListener("click", function (e) {
      e.preventDefault();
      userClicked = true;
      globalLocation = this.dataset.location;
      sessionStorage.setItem("selectedLocation", globalLocation);

      document.querySelectorAll(".w-tab-pane").forEach(pane => {
        setActiveLocationInPane(pane, globalLocation, true);
      });
    });
  });

  // Grade click: switch grade in this pane and keep the current location.
  document.querySelectorAll(".grade-btn").forEach(gbtn => {
    gbtn.addEventListener("click", function (e) {
      e.preventDefault();
      const pane = this.closest(".w-tab-pane");
      if (!pane) return;
      pane.querySelectorAll(".grade-btn").forEach(b => b.classList.remove("active"));
      this.classList.add("active");

      const newGrade = this.dataset.grade;
      // Prefer the active location, then the saved location, then the first button.
      const locBtn = pane.querySelector(".location-btn.active") || (globalLocation ? pane.querySelector(`.location-btn[data-location="${CSS.escape(globalLocation)}"]`) : null) || pane.querySelector(".location-btn");
      if (!locBtn) return;
      const container = pane.querySelector(".acuity-container");
      loadAcuity(container, newGrade, locBtn.dataset.location);
    });
  });

  // First paint: reuse the saved location, otherwise default to the first location.
  const panes = Array.from(document.querySelectorAll(".w-tab-pane"));
  if (globalLocation) {
    panes.forEach(pane => setActiveLocationInPane(pane, globalLocation, true));
  } else {
    const firstPane = panes[0];
    const firstBtn = firstPane?.querySelector(".location-btn");
    if (firstBtn) {
      globalLocation = firstBtn.dataset.location;
      sessionStorage.setItem("selectedLocation", globalLocation);
      panes.forEach(pane => setActiveLocationInPane(pane, globalLocation, true));
    }
  }
});