/*

Purpose: Renders the per-location class catalog on program location pages (Fort Lee, Westchester, Online, Livingston, Glen Rock, etc). Fetches class details for one location from the API, clones a Webflow template card once per class, fills in schedule/timing/prerequisite data, powers the syllabus preview modal, sets the catalog heading from getCurrentYearAndSession, renders the Summer offering cards, and drives the location detail dropdown toggle.

Brief Logic: Reads the target location's ID from window.CATALOG_LOCATION_ID (set per-page before this script loads), activates the first schedule tab, shows the site spinner while getClassDetails loads, clones the static catalog card template in each grades tab (5–8 vs 9+), fills in times/labels/register links, and wires up the syllabus modal. Separately fetches getSummerOffering for the same location and clones the summer catalog card template once per program. Also wires up the collapsible .location-header-dropdown-wapper toggle for the location detail grid.

Are there any dependent JS files: Loads lazy-load-video for the location page player. Expects getMemberstackToken/window.BDC_API/bdcFetch from Webflow's site-wide Head code, and window.CATALOG_LOCATION_ID to be set by a small inline script on each location page before this file loads.

*/

// Location pages used to load the video player from a Webflow embed.
// Inject the same stylesheet and lazy-load-video script from this file.
(function loadLocationPageVideoPlayer() {
  if (!document.getElementById("bdc-plyr-style")) {
    const style = document.createElement("style");
    style.id = "bdc-plyr-style";
    style.textContent = ":root{--plyr-color-main:var(--colors--player-color)}.plyr{border-radius:8px!important}";
    document.head.appendChild(style);
  }

  if (document.querySelector('script[src*="lazy-load-video"]')) {
    return;
  }

  const script = document.createElement("script");
  script.src = "https://cdn.jsdelivr.net/npm/lazy-load-video@latest/dist/custom-video.js";
  script.async = true;
  document.head.appendChild(script);
})();

(function classCatalogByLocationRenderer() {
  const API_BASE_URL = window.BDC_API.class;
  const LOCATION_ID = window.CATALOG_LOCATION_ID;
  if (!LOCATION_ID) {
    console.error("window.CATALOG_LOCATION_ID must be set before loading class-catalog-by-location.js");
    return;
  }
  const CLASS_DETAILS_ENDPOINT = `getClassDetails?locationId=${LOCATION_ID}`;
  const CARD_CLASS = "fort-lee_catalog-wapper";
  const DETAIL_WRAPPER_SELECTOR = ".class-detail-wrapper";
  const TIME_WRAPPER_CLASS = "fort-lee_time-wapper";
  const SYLLABUS_TRIGGER_CLASS = "fort-lee_syllabus-content-div";

  let cachedApiData = null;
  let syllabusDataLoaded = false;
  let catalogSpinner = null;
  let catalogLoaderRow = null;

  const DAY_SELECTOR_MAP = {
    Sunday: [".class-sun"],
    Monday: [".class-mon"],
    Tuesday: [".class-tue"],
    Wednesday: [".class-wed"],
    Thursday: [".class-thu"],
    Friday: [".class-fri"],
    Saturday: [".class-sat"]
  };
  const DAY_ORDER = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

  // getClassDetails sessionId → catalog label.
  const SESSION_NAME_BY_ID = {
    1: "Winter/Spring",
    2: "Summer",
    3: "Fall"
  };

  // Show the site spinner in the catalog tabs while class data loads.
  function ensureSpinner() {
    let spinner = document.getElementById("half-circle-spinner");
    if (spinner) return spinner;

    spinner = document.createElement("div");
    spinner.id = "half-circle-spinner";
    spinner.className = "half-circle-spinner";
    spinner.innerHTML = '<div class="circle circle-1"></div><div class="circle circle-2"></div>';
    document.body.appendChild(spinner);
    return spinner;
  }

  function getLoaderHost() {
    const root =
      document.querySelector(".schedule_tab-container") ||
      document.querySelector(".schedule-tab-container");
    if (!root) return null;

    return root.querySelector(".tabs-content") || root.querySelector(".w-tab-content");
  }

  function setCatalogCardsHidden(hidden) {
    document.querySelectorAll(`.${CARD_CLASS}`).forEach((el) => {
      const row = el.closest(".collection-item-fort-lee") || el.closest(DETAIL_WRAPPER_SELECTOR) || el;
      row.style.display = hidden ? "none" : "";
    });
  }

  function showCatalogLoader() {
    setCatalogCardsHidden(true);

    const host = getLoaderHost();
    const spinner = catalogSpinner || ensureSpinner();
    catalogSpinner = spinner;
    if (!host || !spinner) return;

    if (!catalogLoaderRow) {
      catalogLoaderRow = document.createElement("div");
      catalogLoaderRow.id = "class-catalog-loader";
      catalogLoaderRow.setAttribute("aria-live", "polite");
      catalogLoaderRow.setAttribute("aria-busy", "true");
      catalogLoaderRow.style.cssText =
        "width:100%;display:flex;justify-content:center;align-items:center;min-height:140px;padding:32px 0;box-sizing:border-box;";
    }

    catalogLoaderRow.style.display = "flex";
    catalogLoaderRow.appendChild(spinner);
    if (catalogLoaderRow.parentElement !== host) {
      host.insertBefore(catalogLoaderRow, host.firstChild);
    }

    // Site CSS parks the spinner as a fixed overlay. Override so it sits
    // inline in the catalog row (full-width, centered).
    spinner.style.display = "block";
    spinner.style.position = "relative";
    spinner.style.top = "auto";
    spinner.style.left = "auto";
    spinner.style.transform = "none";
    spinner.style.margin = "0";
  }

  function hideCatalogLoader() {
    if (catalogLoaderRow) {
      catalogLoaderRow.style.display = "none";
      catalogLoaderRow.setAttribute("aria-busy", "false");
    }
    const spinner = catalogSpinner || document.getElementById("half-circle-spinner");
    if (spinner) {
      spinner.style.display = "none";
      spinner.style.position = "";
      spinner.style.top = "";
      spinner.style.left = "";
      spinner.style.transform = "";
      spinner.style.margin = "";
    }
    setCatalogCardsHidden(false);
  }

  // Activate the first schedule tab (same on every location page).
  function activateFirstTab() {
    const tabs = document.querySelectorAll('.tab-button_location');
    const panes = document.querySelectorAll('.w-tab-pane');

    if (tabs.length > 0 && panes.length > 0) {
      tabs.forEach((tab) => tab.classList.remove('w--current'));
      panes.forEach((pane) => pane.classList.remove('w--tab-active'));

      tabs[0].classList.add('w--current');
      panes[0].classList.add('w--tab-active');
    }
  }

  // Format API time values for display.
  function normalizeTime(rawTime) {
    if (!rawTime || typeof rawTime !== "string") {
      return "";
    }

    return rawTime.trim().replace(/^0(\d:)/, "$1");
  }

  /**
   * Expect API `day` values as full English weekday names (e.g. "Tuesday").
   * Lowercase key → canonical name used by DAY_ORDER / DAY_SELECTOR_MAP.
   */
  function normalizeDay(dayValue) {
    if (!dayValue || typeof dayValue !== "string") {
      return "";
    }

    const normalized = dayValue.trim().toLowerCase();
    const dayMap = {
      sunday: "Sunday",
      monday: "Monday",
      tuesday: "Tuesday",
      wednesday: "Wednesday",
      thursday: "Thursday",
      friday: "Friday",
      saturday: "Saturday"
    };

    return dayMap[normalized] || "";
  }

  /** Used for tab bucketing: levelId like "3B" → 3 (grades 9+ vs 5–8 tabs). */
  function getLevelNumber(levelId) {
    if (!levelId || typeof levelId !== "string") {
      return 0;
    }

    const match = levelId.match(/\d+/);
    return match ? Number(match[0]) : 0;
  }


  function isUnnumberedLevel(levelId) {
    return !/\d/.test(String(levelId || ""));
  }

  function clearTemplatePlaceholders(cardEl) {
    const timeWrappers = cardEl.querySelectorAll(`.${TIME_WRAPPER_CLASS}`);
    timeWrappers.forEach((wrapper) => {
      const oldRows = wrapper.querySelectorAll("p");
      oldRows.forEach((row) => row.remove());
    });
  }

  /** Safe DOM update — avoids errors if Webflow renames a nested class. */
  function setTextIfFound(rootEl, selector, textValue) {
    const target = rootEl.querySelector(selector);
    if (target) {
      target.textContent = textValue || "";
    }
  }

  // Prerequisite / suggested-grade classnames repeat in the header and the expanded detail row.
  function setAllTextIfFound(rootEl, selector, textValue) {
    rootEl.querySelectorAll(selector).forEach((target) => {
      target.textContent = textValue || "";
    });
  }

  // Point every Register button on the card at the API registerLink (same tab).
  // Webflow names this element as a class (`fort-lee_register-btn`), not an ID.
  function applyRegisterLinks(rootEl, registerLink) {
    const url = typeof registerLink === "string" ? registerLink.trim() : "";
    if (!url) {
      return;
    }

    rootEl.querySelectorAll(".fort-lee_register-btn, #fort-lee_register-btn").forEach((btn) => {
      btn.setAttribute("href", url);
      btn.removeAttribute("target");
      if (btn.dataset.registerBound === "true") {
        return;
      }
      btn.dataset.registerBound = "true";
      btn.addEventListener("click", (event) => {
        // Keep the catalog header accordion from swallowing the click.
        event.stopPropagation();
      });
    });
  }

  // Match class-overview: hide syllabus triggers when API has no syllabus content.
  function applyEmptySyllabusRules(apiData) {
    if (!Array.isArray(apiData)) {
      return;
    }

    apiData.forEach((item) => {
      const isDescriptionEmpty = !Array.isArray(item.description) || item.description.length === 0;
      const isAccomplishmentsEmpty =
        !Array.isArray(item.accomplishments) || item.accomplishments.length === 0;

      if (isDescriptionEmpty && isAccomplishmentsEmpty) {
        const wrappers = document.querySelectorAll(
          `.${CARD_CLASS}[levelid="${CSS.escape(String(item.levelId || ""))}"]`
        );
        wrappers.forEach((wrapper) => {
          wrapper.querySelectorAll(`.${SYLLABUS_TRIGGER_CLASS}`).forEach((div) => {
            div.style.visibility = "hidden";
          });
        });
        console.warn(`Both description and accomplishments are empty for levelId: ${item.levelId}`);
      }
    });
  }

  // Append one time row into a day wrapper.
  function appendTimeRow(dayEl, textValue) {
    const row = document.createElement("p");
    row.className = "fort-lee_time-text";
    row.textContent = textValue;
    dayEl.appendChild(row);
  }

  // Render day-wise timings in the card.
  function renderTimes(cardEl, timings) {
    const normalizedTimings = Array.isArray(timings)
      ? timings
          .map((slot) => ({
            ...slot,
            normalizedDay: normalizeDay(slot.day)
          }))
          .filter((slot) => slot.normalizedDay)
      : [];

    const allTimeWrappers = Array.from(cardEl.querySelectorAll(`.${TIME_WRAPPER_CLASS}`));

    DAY_ORDER.forEach((dayName, dayIndex) => {
      const selectorList = DAY_SELECTOR_MAP[dayName] || [];
      let host = null;

      for (let i = 0; i < selectorList.length; i += 1) {
        const candidate = cardEl.querySelector(selectorList[i]);
        if (!candidate) {
          continue;
        }

        host = candidate.querySelector(`.${TIME_WRAPPER_CLASS}`) || candidate;
        break;
      }

      if (!host && allTimeWrappers[dayIndex]) {
        host = allTimeWrappers[dayIndex];
      }

      if (!host) {
        return;
      }

      const dayItems = normalizedTimings.filter((slot) => slot.normalizedDay === dayName);
      if (dayItems.length === 0) {
        return;
      }

      dayItems.forEach((slot) => {
        const start = normalizeTime(slot.startTime);
        const end = normalizeTime(slot.endTime);
        appendTimeRow(host, `${start}-${end}`);
      });
    });
  }

  function getSessionName(sessionId) {
    const id = Number(sessionId);
    return SESSION_NAME_BY_ID[id] || "";
  }

  // "#location-class-catalog-heading" → "{classSessionName} {classYearId} Class Catalog".
  async function renderCatalogHeading() {
    const heading = document.getElementById("location-class-catalog-heading");
    if (!heading) {
      return;
    }

    try {
      const { classSessionName, classYearId } = await fetchData("getCurrentYearAndSession");
      if (!classSessionName || classYearId == null) {
        return;
      }

      heading.textContent = `${classSessionName} ${classYearId} Class Catalog`;
    } catch (error) {
      console.error("Failed to render catalog heading:", error);
    }
  }

  // "Semester: Winter/Spring"
  function applySemesterLabel(cardEl, classItem, locationEntry) {
    const sessionId =
      (classItem && classItem.sessionId != null ? classItem.sessionId : null) ??
      (locationEntry && locationEntry.sessionId != null ? locationEntry.sessionId : null);
    const sessionName = getSessionName(sessionId);
    if (!sessionName) {
      return;
    }

    const semesterText = cardEl.querySelector(".fort-lee_semester-text");
    const nameEl = semesterText
      ? semesterText.querySelector(".fort-lee_semi-bold")
      : cardEl.querySelector(".fort-lee_semester-text .fort-lee_semi-bold, .fort-lee_semi-bold");
    if (nameEl) {
      nameEl.textContent = sessionName;
      return;
    }

    setTextIfFound(cardEl, ".semester-tab", `Semester: ${sessionName}`);
  }

  // Fill API-driven fields, including prerequisite and suggested grades from getClassDetails.
  function fillCard(cardEl, classItem, locationEntry) {
    const rootEl = getDetailWrapper(cardEl);

    setTextIfFound(cardEl, ".fort-lee_class-label", classItem.levelName || classItem.levelId || "");
    setTextIfFound(
      cardEl,
      ".fort-lee_schedule-text",
      `Weekly meeting times (${locationEntry.locationName || ""})`
    );
    applySemesterLabel(cardEl, classItem, locationEntry);
    setAllTextIfFound(rootEl, ".prerequisite-text", classItem.prerequisites || "");
    setAllTextIfFound(rootEl, ".suggested_grade-text", classItem.suggestGrade || classItem.suggest_grade || "");
    applyRegisterLinks(rootEl, classItem.registerLink);

    const levelId = classItem.levelId || "";
    [cardEl, rootEl, cardEl.closest(".collection-item-fort-lee")].forEach((el) => {
      if (!el) {
        return;
      }
      el.setAttribute("levelid", levelId);
      el.setAttribute("data-level-id", levelId);
    });

    clearTemplatePlaceholders(cardEl);
    renderTimes(cardEl, locationEntry.timing || []);
  }

  function getDetailWrapper(cardEl) {
    return cardEl.closest(DETAIL_WRAPPER_SELECTOR) || cardEl;
  }

  function getCloneRoot(cardEl) {
    return (
      cardEl.closest(".collection-item-fort-lee") ||
      cardEl.closest(DETAIL_WRAPPER_SELECTOR) ||
      cardEl
    );
  }

  function getCloneContainer(cloneRoot, pane) {
    return (
      cloneRoot.closest(".collection-list-fort-lee") ||
      cloneRoot.parentElement ||
      pane
    );
  }

  function getCatalogTabPanes() {
    const root = document.querySelector(".schedule-tab-container") || document;
    return Array.from(root.querySelectorAll(".w-tab-pane")).filter((pane) =>
      pane.querySelector(`.${CARD_CLASS}`)
    );
  }

  // First catalog tab is Grades 5–8 (levels 1–2); second tab is Grades 9+ (level 3+ and Level X).
  function belongsInCatalogPane(levelId, paneIndex, paneCount) {
    if (paneCount < 2) {
      return true;
    }
    const isNinePlus = getLevelNumber(levelId) >= 3 || isUnnumberedLevel(levelId);
    return paneIndex === 0 ? !isNinePlus : isNinePlus;
  }

  function sortCatalogEntries(entries) {
    return [...entries].sort((a, b) => {
      const aId = String(a.classItem.levelId || "");
      const bId = String(b.classItem.levelId || "");
      const aUnnumbered = isUnnumberedLevel(aId);
      const bUnnumbered = isUnnumberedLevel(bId);
      if (aUnnumbered !== bUnnumbered) {
        return aUnnumbered ? 1 : -1;
      }
      const aNum = getLevelNumber(aId);
      const bNum = getLevelNumber(bId);
      if (aNum !== bNum) {
        return aNum - bNum;
      }
      return aId.localeCompare(bId, undefined, { numeric: true, sensitivity: "base" });
    });
  }

  function collapseCardDetails(rootEl) {
    rootEl.querySelectorAll(".fort-lee_catalog-detail-wapper").forEach((detail) => {
      detail.style.display = "none";
    });
  }

  // Clone the static template card once per API class for this tab pane.
  function renderPaneFromTemplate(pane, entries) {
    const templateCards = Array.from(pane.querySelectorAll(`.${CARD_CLASS}`));
    if (!templateCards.length) {
      return;
    }

    const templateRoot = getCloneRoot(templateCards[0]);
    const container = getCloneContainer(templateRoot, pane);
    if (!templateRoot || !container) {
      return;
    }

    entries.forEach((entry) => {
      const cloneRoot = templateRoot.cloneNode(true);
      const cardEl = cloneRoot.classList.contains(CARD_CLASS)
        ? cloneRoot
        : cloneRoot.querySelector(`.${CARD_CLASS}`);
      if (!cardEl) {
        return;
      }

      cloneRoot.style.display = "";
      fillCard(cardEl, entry.classItem, entry.locationEntry);
      collapseCardDetails(cloneRoot);
      container.appendChild(cloneRoot);
    });

    templateCards.forEach((cardEl) => {
      const root = getCloneRoot(cardEl);
      if (root && root.parentElement) {
        root.remove();
      }
    });

    pane.querySelectorAll(".collection-list-fort-lee").forEach((list) => {
      if (!list.querySelector(`.${CARD_CLASS}`)) {
        list.style.display = "none";
      }
    });

    pane.querySelectorAll(".w-dyn-empty").forEach((emptyEl) => {
      emptyEl.style.display = "none";
    });
  }

  async function openSyllabusModal(levelId) {
    try {
      const allLevels = cachedApiData;
      if (!syllabusDataLoaded || !cachedApiData) {
        setTimeout(() => openSyllabusModal(levelId), 300);
        return;
      }

      const syllabusData = allLevels.find(
        (item) => String(item.levelId).toLowerCase() === String(levelId).toLowerCase()
      );

      if (!syllabusData) {
        console.warn(`No data found for levelId: ${levelId}`);
        return;
      }

      const registerBtn = document.querySelector(".main-button.white-rounded-button.w-button");
      if (registerBtn && levelId) {
        registerBtn.href = `/programs/level-${String(levelId).toLowerCase()}`;
      }

      const titleEl = document.querySelector(".syllabus-title-text");
      if (titleEl && syllabusData.levelName) {
        titleEl.textContent = syllabusData.levelName;
      }

      const descriptionEl = document.getElementById("syllabus-description-list");
      const accomplishmentsEl = document.getElementById("syllabus-accomplishments-list");

      if (!descriptionEl || !accomplishmentsEl) {
        console.warn("Syllabus modal list elements not found in the DOM.");
        return;
      }

      descriptionEl.innerHTML = "";
      accomplishmentsEl.innerHTML = "";

      if (Array.isArray(syllabusData.description)) {
        const ul = document.createElement("ul");
        syllabusData.description.forEach((item) => {
          const li = document.createElement("li");
          li.textContent = item;
          li.classList.add("DM-Sans");
          ul.appendChild(li);
        });
        descriptionEl.appendChild(ul);
      } else {
        console.warn("No description data or invalid format.");
        descriptionEl.textContent = "No description available.";
      }

      if (Array.isArray(syllabusData.accomplishments)) {
        const ul = document.createElement("ul");
        syllabusData.accomplishments.forEach((item) => {
          const li = document.createElement("li");
          li.textContent = item;
          li.classList.add("DM-Sans");
          ul.appendChild(li);
        });
        accomplishmentsEl.appendChild(ul);
      } else {
        console.warn("No accomplishments data or invalid format.");
        accomplishmentsEl.textContent = "No accomplishments available.";
      }

      const syllabusModal = document.querySelector(".syllabus-modal");
      const syllabusModalBackground = document.querySelector(".syllabus-modal-bg");
      if (syllabusModal) {
        syllabusModal.classList.add("show");
        if (syllabusModalBackground) {
          syllabusModalBackground.setAttribute("aria-hidden", "false");
        }
      }

      const syllabusCloseButton = document.querySelector(".close-link.syllabus");
      if (syllabusModal && syllabusCloseButton) {
        syllabusCloseButton.onclick = function (event) {
          event.preventDefault();
          syllabusModal.classList.remove("show");
          if (syllabusModalBackground) {
            syllabusModalBackground.setAttribute("aria-hidden", "true");
          }
        };
      }
    } catch (err) {
      console.error("Failed to load syllabus:", err);
    }
  }

  function initSyllabusModal() {
    document.addEventListener("click", (event) => {
      const trigger = event.target.closest(`.${SYLLABUS_TRIGGER_CLASS}`);
      if (!trigger) {
        return;
      }
      const wrapper = trigger.closest(DETAIL_WRAPPER_SELECTOR);
      const card = trigger.closest(`.${CARD_CLASS}`);
      let levelId = null;
      if (wrapper && wrapper.hasAttribute("levelid")) {
        levelId = wrapper.getAttribute("levelid");
      } else if (card && card.hasAttribute("levelid")) {
        levelId = card.getAttribute("levelid");
      }
      if (levelId) {
        openSyllabusModal(levelId);
      }
    });
  }

  // Function to fetch data from API
  async function fetchData(endpoint) {
    try {
      const response = await bdcFetch(`${API_BASE_URL}${endpoint}`);
      if (!response.ok) {
        throw new Error("Network response was not ok");
      }
      return await response.json();
    } catch (error) {
      console.error("Error fetching data:", error);
      throw error;
    }
  }

  // Map API rows to cards using the first location block (response is pre-filtered by locationId).
  function extractLocationClasses(apiData) {
    if (!Array.isArray(apiData)) {
      return [];
    }

    return apiData
      .map((classItem) => {
        const locations = Array.isArray(classItem.location) ? classItem.location : [];
        const locationEntry = locations[0];
        if (!locationEntry || !Array.isArray(locationEntry.timing) || locationEntry.timing.length === 0) {
          return null;
        }
        return { classItem, locationEntry };
      })
      .filter(Boolean);
  }

  // Clone the static template card in each grades tab once per matching API class.
  async function render() {
    showCatalogLoader();

    const templateCards = document.querySelectorAll(`.${CARD_CLASS}`);
    if (!templateCards.length) {
      hideCatalogLoader();
      console.error(`No .${CARD_CLASS} catalog card template found.`);
      return;
    }

    try {
      const apiData = await fetchData(CLASS_DETAILS_ENDPOINT);
      cachedApiData = apiData;
      syllabusDataLoaded = true;

      const entries = sortCatalogEntries(extractLocationClasses(apiData));
      const catalogPanes = getCatalogTabPanes();
      const panes = catalogPanes.length ? catalogPanes : [templateCards[0].closest(".w-tab-pane") || document];

      panes.forEach((pane, paneIndex) => {
        const paneEntries = entries.filter((entry) =>
          belongsInCatalogPane(entry.classItem.levelId, paneIndex, panes.length)
        );
        renderPaneFromTemplate(pane, paneEntries);
      });

      applyEmptySyllabusRules(apiData);
    } catch (error) {
      console.error("Failed to render class catalog cards:", error);
    } finally {
      hideCatalogLoader();
    }
  }

  activateFirstTab();
  initSyllabusModal();

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => {
      renderCatalogHeading();
      render();
    });
    return;
  }

  renderCatalogHeading();
  render();
})();

// Catalog card expand/collapse — shared classnames between Fall and Summer cards.
// Detail rows default to collapsed (display: none); clicking the header toggles them open.
(function initCatalogCardToggle() {
  const HEADER_CLASS = "fort-lee_catalog-header-wapper";
  const DETAIL_CLASS = "fort-lee_catalog-detail-wapper";

  document.querySelectorAll(`.${DETAIL_CLASS}`).forEach((detail) => {
    detail.style.display = "none";
  });

  document.addEventListener("click", (event) => {
    const header = event.target.closest(`.${HEADER_CLASS}`);
    if (!header) {
      return;
    }

    const card = header.parentElement;
    const detail = card ? card.querySelector(`.${DETAIL_CLASS}`) : null;
    if (!detail) {
      return;
    }

    detail.style.display = detail.style.display === "none" ? "" : "none";
  });
})();

// Location detail dropdown (collapsible session/timing info block).
(function initLocationDetailDropdown() {
  document.querySelectorAll(".location-header-dropdown-wapper").forEach((wrapper) => {
    wrapper.style.cursor = "pointer";
    const detailWapper = wrapper.parentElement;
    const detailGrid = detailWapper ? detailWapper.querySelector(".location-detail-grid") : null;
    // Default state is open — no classes added on init.

    wrapper.addEventListener("click", () => {
      const icon = wrapper.querySelector(".location-dropdown-icon");
      if (detailGrid) {
        detailGrid.classList.toggle("is-hidden");
      }
      if (detailWapper) {
        detailWapper.classList.toggle("padding-bottom-0");
      }
      if (icon) {
        icon.classList.toggle("is-rotated");
      }
    });
  });
})();

// Function to render the Summer offering catalog for the current location.
(function summerOfferingCatalogRenderer() {
  // Summer registration is over — do not fetch getSummerOffering. Set true to restore next season.
  const SUMMER_CATALOG_ENABLED = false;

  function hideSummerCatalog() {
    document.querySelectorAll(".location-page-summer-catalog, .summer-offering-catalog-wapper").forEach((el) => {
      el.style.display = "none";
    });
  }

  if (!SUMMER_CATALOG_ENABLED) {
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", hideSummerCatalog);
    } else {
      hideSummerCatalog();
    }
    return;
  }

  const API_BASE_URL = window.BDC_API.class;
  const LOCATION_ID = window.CATALOG_LOCATION_ID;
  if (!LOCATION_ID) {
    console.error("window.CATALOG_LOCATION_ID must be set before loading class-catalog-by-location.js");
    return;
  }
  const SUMMER_OFFERING_ENDPOINT = `getSummerOffering?locationId=${LOCATION_ID}`;
  const CARD_CLASS = "summer-offering-catalog-wapper";
  const GRID_CLASS = "summer-grid-wapper";
  const SESSION_CLASS = "location-session-wapper";

  const MS_PER_DAY = 24 * 60 * 60 * 1000;

  // API dates come as "YYYY-MM-DD HH:mm:ss" — parse the calendar date only, ignore time/timezone.
  function parseApiDate(rawDate) {
    if (!rawDate || typeof rawDate !== "string") {
      return null;
    }

    const datePart = rawDate.trim().split(" ")[0];
    const parts = datePart.split("-").map(Number);
    if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) {
      return null;
    }

    const [year, month, day] = parts;
    return new Date(year, month - 1, day);
  }

  function formatDateShort(date) {
    return date ? date.toLocaleDateString("en-US", { month: "short", day: "numeric" }) : "";
  }

  function formatDateRange(startRaw, endRaw) {
    const start = parseApiDate(startRaw);
    const end = parseApiDate(endRaw);
    if (!start || !end) {
      return "";
    }

    return `${formatDateShort(start)} - ${formatDateShort(end)}`;
  }

  function formatWeeks(startRaw, endRaw) {
    const start = parseApiDate(startRaw);
    const end = parseApiDate(endRaw);
    if (!start || !end) {
      return "";
    }

    const days = Math.round((end - start) / MS_PER_DAY);
    const weeks = Math.max(1, Math.round(days / 7));
    return `${weeks} week${weeks === 1 ? "" : "s"}`;
  }

  /** Safe DOM update — avoids errors if Webflow renames a nested class. */
  function setTextIfFound(rootEl, selector, textValue) {
    const target = rootEl.querySelector(selector);
    if (target) {
      target.textContent = textValue || "";
    }
  }

  // Timing/grade classnames repeat inside the card — once in the header, once in the mobile-only detail row.
  function setAllTextIfFound(rootEl, selector, textValue) {
    rootEl.querySelectorAll(selector).forEach((target) => {
      target.textContent = textValue || "";
    });
  }

  const PROGRAM_SLUG_OVERRIDES = {
    "Model UN + Young Entrepreneurship": "full-day"
  };

  function slugifyProgramName(name) {
    return String(name || "")
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "");
  }

  function getRegisterUrl(programName) {
    const slug = PROGRAM_SLUG_OVERRIDES[programName] || slugifyProgramName(programName);
    return `https://www.bergendebate.com/summer/${slug}`;
  }

  // Fixed display order for summer programs (by programId). Anything not listed falls to the end,
  // keeping its original relative order.
  const PROGRAM_ORDER = [102, 104, 103, 106, 101, 105];

  function sortProgramsByOrder(programs) {
    const orderIndex = new Map(PROGRAM_ORDER.map((id, index) => [id, index]));
    return [...programs].sort((a, b) => {
      const aIndex = orderIndex.has(a.programId) ? orderIndex.get(a.programId) : PROGRAM_ORDER.length;
      const bIndex = orderIndex.has(b.programId) ? orderIndex.get(b.programId) : PROGRAM_ORDER.length;
      return aIndex - bIndex;
    });
  }

  function fillSessionRow(sessionEl, session) {
    // Prefer Parent → Leaf when the API sends displaySessionName for sub-sessions.
    setTextIfFound(
      sessionEl,
      ".summer-offering-session-text",
      session.displaySessionName || session.summerSessionName || ""
    );
    setTextIfFound(sessionEl, ".session-timing-text", formatDateRange(session.startDate, session.endDate));
    setTextIfFound(sessionEl, ".summer-week-text", formatWeeks(session.startDate, session.endDate));
  }

  // Nested API: mains in sessions[], one-week leaves in sessions[].subsessions[].
  // Flatten so the existing single-row Webflow template can still render.
  function flattenOfferingSessions(sessions) {
    const rows = [];
    (Array.isArray(sessions) ? sessions : []).forEach((session) => {
      rows.push(session);
      (Array.isArray(session.subsessions) ? session.subsessions : []).forEach((sub) => {
        rows.push({
          summerSessionName: sub.summerSessionName
            ? `${session.summerSessionName || "Session"} → ${sub.summerSessionName}`
            : sub.date || "",
          startDate: sub.startDate,
          endDate: sub.endDate,
          summerSessionId: sub.summerSessionId,
          location: sub.location,
          leftSpot: sub.leftSpot,
        });
      });
    });
    return rows;
  }

  // Clone the single .location-session-wapper template once per session / subsession row.
  function renderSessions(cardEl, sessions) {
    const grid = cardEl.querySelector(`.${GRID_CLASS}`);
    const templateSession = grid ? grid.querySelector(`.${SESSION_CLASS}`) : null;
    if (!grid || !templateSession) {
      return;
    }

    flattenOfferingSessions(sessions).forEach((session) => {
      const sessionEl = templateSession.cloneNode(true);
      fillSessionRow(sessionEl, session);
      grid.appendChild(sessionEl);
    });

    templateSession.remove();
  }

  function fillCard(cardEl, program) {
    setTextIfFound(cardEl, ".class-level-text", program.programName || "");
    setAllTextIfFound(cardEl, ".summer-timing-text", `Timing : ${program.timing || ""}`);
    setAllTextIfFound(cardEl, ".summer-grade-text", `Suggested Grades: ${program.suggest_grade || ""}`);
    // Prefer nested sessions[]; keep sessionDetails for older offering responses.
    renderSessions(cardEl, program.sessions || program.sessionDetails);

    const registerBtn = cardEl.querySelector("#summer-register-btn");
    if (registerBtn) {
      registerBtn.setAttribute("href", getRegisterUrl(program.programName));
    }
  }

  async function fetchData(endpoint) {
    try {
      const response = await bdcFetch(`${API_BASE_URL}${endpoint}`);
      if (!response.ok) {
        throw new Error("Network response was not ok");
      }
      return await response.json();
    } catch (error) {
      console.error("Error fetching summer offering data:", error);
      throw error;
    }
  }

  // Clone the single .summer-offering-catalog-wapper template once per program in the API response.
  async function render() {
    const templateCard = document.querySelector(`.${CARD_CLASS}`);
    if (!templateCard) {
      console.error(`No .${CARD_CLASS} template found.`);
      return;
    }

    const container = templateCard.parentElement;
    if (!container) {
      return;
    }

    try {
      const apiData = await fetchData(SUMMER_OFFERING_ENDPOINT);
      // Nested shape is a program array. Older one-week/two-week object is flattened.
      // New shape: { "one-week": [...], "two-week": [...] }. Older flat arrays still work.
      const offering = apiData.summerOfferingData;
      let rawPrograms = [];
      if (Array.isArray(offering)) {
        rawPrograms = offering;
      } else if (offering && typeof offering === "object") {
        rawPrograms = []
          .concat(Array.isArray(offering["two-week"]) ? offering["two-week"] : [])
          .concat(Array.isArray(offering["one-week"]) ? offering["one-week"] : []);
      }
      const programs = sortProgramsByOrder(rawPrograms);

      programs.forEach((program) => {
        const cardEl = templateCard.cloneNode(true);
        fillCard(cardEl, program);
        container.appendChild(cardEl);
      });

      templateCard.remove();
    } catch (error) {
      console.error("Failed to render summer catalog cards:", error);
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", render);
    return;
  }

  render();
})();
