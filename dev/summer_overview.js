// Initialize the accordion for the summer program catalog
document.addEventListener('DOMContentLoaded', function () {
  initializeSummerCatalogFAQAccordion();
  initializeSummerProgramFAQAccordion();
});

function initializeSummerProgramFAQAccordion() {
  const faqHeaders = document.querySelectorAll('.faq-header_pricing');

  faqHeaders.forEach(faqHeader => {
    faqHeader.addEventListener('click', function () {
      const faqBody = this.nextElementSibling;
      const faqItem = this.closest('.faq-item_pricing');
      const expandButton = this.querySelector('#summer-tuition-view');

      faqItem.classList.toggle('open');

      if (expandButton) {
        if (faqItem.classList.contains('open')) {
          // Force reflow before measuring height
          faqBody.style.maxHeight = 'none';
          const fullHeight = faqBody.scrollHeight;
          faqBody.style.maxHeight = fullHeight + 'px';

          expandButton.textContent = 'Collapse';
        } else {
          faqBody.style.maxHeight = '0';
          expandButton.textContent = 'Expand';
        }
      }
    });
  });
}

function initializeSummerCatalogFAQAccordion() {
  const faqItems = document.querySelectorAll('.faq-item');
  const allCollectionItems = document.querySelectorAll('.collection-item-2.w-dyn-item');

  faqItems.forEach(item => {
    const header = item.querySelector('.faq-header');
    const body = item.querySelector('.faq-body');
    const mainParentElm = item.closest('.collection-item-2.w-dyn-item'); // Find the closest parent .collection-item-2 element
    const previousSiblingElm = mainParentElm.previousElementSibling; // The previous .collection-item-2 element

    header.addEventListener('click', function () {
      if (item.classList.contains('open')) {
        // Close the current item
        item.classList.remove('open');
        body.style.maxHeight = '0';
        mainParentElm.style.borderBottom = "1px solid rgba(116, 65, 65, 0.5)";
        mainParentElm.style.marginBottom = "0";

        if (previousSiblingElm) {
          previousSiblingElm.style.borderBottom = "1px solid rgba(116, 65, 65, 0.5)";
        }
      } else {
        // Close any other open FAQ items
        faqItems.forEach(faq => {
          faq.classList.remove('open');
          faq.querySelector('.faq-body').style.maxHeight = '0';
        });

        allCollectionItems.forEach(collectionItem => {
          collectionItem.style.borderBottom = "1px solid rgba(116, 65, 65, 0.5)";
          collectionItem.style.marginBottom = "0";
        });

        // Open the clicked item
        item.classList.add('open');
        body.style.maxHeight = body.scrollHeight + 'px'; // Set max-height dynamically based on content height
        mainParentElm.style.borderBottom = "unset"; // Remove border for the current element
        mainParentElm.style.marginBottom = "10px";

        if (previousSiblingElm) {
          previousSiblingElm.style.borderBottom = "unset"; // Remove border for the previous element
        }
      }
    });
  });
}

/*
Renders the summer program catalog on the summer overview page.
Loads every program from getSummerOffering and clones the Webflow card
template once per program. The card uses the same classes as the class
overview page (class-detail-wrapper, class-level-text, class-header-text,
location-dropdown-day-time), so this only fills those nodes.
*/

class SummerOverview {
  constructor(baseUrl) {
    this.baseUrl = baseUrl;
    this.DAY_MS = 24 * 60 * 60 * 1000;

    // Same display order as the location-page summer catalog.
    // Anything not listed keeps its original relative order at the end.
    this.PROGRAM_ORDER = [102, 104, 103, 106, 101, 105];
    this.PROGRAM_SLUG_OVERRIDES = {
      'Model UN + Young Entrepreneurship': 'full-day'
    };

    this.root = this.getCatalogRoot();
    this.spinner = null;
    this.loaderRow = null;
  }

  getCatalogRoot() {
    return (
      document.querySelector('.section-classes-overview_class-details-new') ||
      document.querySelector('.class-detail-wrapper')?.parentElement ||
      document.body
    );
  }

  // ---- API ---------------------------------------------------------------
  async fetchData(endpoint) {
    if (endpoint === 'getSummerOffering' && window.BDCAuth && window.BDCAuth.summerOfferingPromise) {
      try {
        return await window.BDCAuth.summerOfferingPromise;
      } catch (e) {
        window.BDCAuth.summerOfferingPromise = null;
      }
    }
    const doFetch = (typeof bdcFetch === 'function') ? bdcFetch : fetch;
    const response = await doFetch(`${this.baseUrl}${endpoint}`);
    if (!response.ok) throw new Error('Network response was not ok');
    return await response.json();
  }

  ensureSpinner() {
    let spinner = document.getElementById('half-circle-spinner');
    if (spinner) return spinner;

    spinner = document.createElement('div');
    spinner.id = 'half-circle-spinner';
    spinner.className = 'half-circle-spinner';
    spinner.innerHTML = '<div class="circle circle-1"></div><div class="circle circle-2"></div>';
    document.body.appendChild(spinner);
    return spinner;
  }

  cardRows() {
    if (!this.root) return [];
    return Array.from(this.root.querySelectorAll('.class-detail-wrapper')).map((wrapper) => {
      return wrapper.closest('.w-dyn-item') || wrapper;
    });
  }

  setCardsHidden(hidden) {
    this.cardRows().forEach((row) => {
      row.style.display = hidden ? 'none' : '';
    });
  }

  showLoader() {
    this.setCardsHidden(true);

    const host = this.root;
    const spinner = this.spinner || this.ensureSpinner();
    this.spinner = spinner;
    if (!host || !spinner) return;

    if (!this.loaderRow) {
      this.loaderRow = document.createElement('div');
      this.loaderRow.id = 'summer-overview-loader';
      this.loaderRow.setAttribute('aria-live', 'polite');
      this.loaderRow.setAttribute('aria-busy', 'true');
      this.loaderRow.style.cssText =
        'width:100%;display:flex;justify-content:center;align-items:center;min-height:140px;padding:32px 0;box-sizing:border-box;';
    }

    this.loaderRow.style.display = 'flex';
    this.loaderRow.appendChild(spinner);
    // Keep the "Summer Catalog" title above the spinner. The title is the
    // first child of the section, so inserting at the top puts the loader
    // on top of it.
    const title = host.querySelector('.class-detail_title-wrapper');
    if (title) {
      title.insertAdjacentElement('afterend', this.loaderRow);
    } else {
      const list = host.querySelector('.collection-list');
      if (list && list.parentElement) {
        list.parentElement.insertBefore(this.loaderRow, list);
      } else {
        host.appendChild(this.loaderRow);
      }
    }

    spinner.style.display = 'block';
    spinner.style.position = 'relative';
    spinner.style.top = 'auto';
    spinner.style.left = 'auto';
    spinner.style.transform = 'none';
    spinner.style.margin = '0';
  }

  hideLoader() {
    if (this.loaderRow) {
      this.loaderRow.style.display = 'none';
      this.loaderRow.setAttribute('aria-busy', 'false');
    }
    const spinner = this.spinner || document.getElementById('half-circle-spinner');
    if (spinner) {
      spinner.style.display = 'none';
      spinner.style.position = '';
      spinner.style.top = '';
      spinner.style.left = '';
      spinner.style.transform = '';
      spinner.style.margin = '';
    }
    this.setCardsHidden(false);
  }

  // ---- Dates / copy ------------------------------------------------------
  parseApiDate(rawDate) {
    if (!rawDate || typeof rawDate !== 'string') return null;
    const parts = rawDate.trim().split(' ')[0].split('-').map(Number);
    if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) return null;
    const [year, month, day] = parts;
    return new Date(year, month - 1, day);
  }

  formatMonthDay(date) {
    if (!date) return '';
    return `${date.getMonth() + 1}/${date.getDate()}`;
  }

  formatDateRange(startRaw, endRaw) {
    const start = this.parseApiDate(startRaw);
    const end = this.parseApiDate(endRaw);
    if (!start || !end) return '';
    return `${this.formatMonthDay(start)} - ${this.formatMonthDay(end)}`;
  }

  formatSessionLine(session) {
    const name = String(session.summerSessionName || '').trim();
    const range = this.formatDateRange(session.startDate, session.endDate);
    if (name && range) return `${name}: ${range}`;
    return name || range;
  }

  escapeHtml(value) {
    return String(value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  // A subsession replaces the parent dates. "Session 1" + subsession 7/3-7/7
  // renders as "Session 1: 7/3 - 7/7", with no parent range and no subsession name.
  sessionBlockMarkup(session) {
    const name = String(session.summerSessionName || '').trim();
    const subRanges = (Array.isArray(session.subsessions) ? session.subsessions : [])
      .map((subsession) => this.formatDateRange(subsession && subsession.startDate, subsession && subsession.endDate))
      .filter(Boolean);

    const lines = subRanges.length
      ? subRanges.map((range) => (name ? `${name}: ${range}` : range))
      : [this.formatSessionLine(session)].filter(Boolean);

    return lines.map((line) => (
      `<div class="summer-session-line" style="margin:0;">${this.escapeHtml(line)}</div>`
    )).join('');
  }

  programSessions(program) {
    if (Array.isArray(program && program.sessions)) return program.sessions;
    if (Array.isArray(program && program.sessionDetails)) return program.sessionDetails;
    return [];
  }

  // "two-week" -> "2 Weeks", "one-week" -> "1 Week". Missing values stay "2 Weeks".
  formatWeekLabel(weekLength) {
    const raw = String(weekLength || '').trim().toLowerCase();
    const words = { one: '1', two: '2', three: '3', four: '4', five: '5', six: '6' };
    const numbered = raw.match(/(\d+)/);
    const word = raw.match(/\b(one|two|three|four|five|six)\b/);
    const count = numbered ? numbered[1] : (word ? words[word[1]] : '2');
    return Number(count) === 1 ? '1 Week' : `${count} Weeks`;
  }

  slugifyProgramName(name) {
    return String(name || '')
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
  }

  getRegisterUrl(programName) {
    const slug = this.PROGRAM_SLUG_OVERRIDES[programName] || this.slugifyProgramName(programName);
    return slug ? `/summer/${slug}` : '/summer-camps';
  }

  sortPrograms(programs) {
    const orderIndex = new Map(this.PROGRAM_ORDER.map((id, index) => [id, index]));
    const rank = (program) => {
      const id = Number(program.programId);
      return orderIndex.has(id) ? orderIndex.get(id) : this.PROGRAM_ORDER.length;
    };
    return [...programs].sort((a, b) => rank(a) - rank(b));
  }

  sessionsForLocation(sessionDetails) {
    const grouped = new Map();
    (Array.isArray(sessionDetails) ? sessionDetails : []).forEach((session) => {
      const location = String(session && session.location || '').trim();
      if (!location) return;
      if (!grouped.has(location)) grouped.set(location, []);
      grouped.get(location).push(session);
    });

    grouped.forEach((sessions, location) => {
      const seen = new Set();
      const unique = sessions.filter((session) => {
        const subKey = (Array.isArray(session.subsessions) ? session.subsessions : [])
          .map((sub) => `${sub.summerSessionId}|${sub.startDate}|${sub.endDate}`)
          .join(',');
        const key = `${session.summerSessionId}|${session.startDate}|${session.endDate}|${subKey}`;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
      unique.sort((a, b) => {
        const startA = this.parseApiDate(a.startDate);
        const startB = this.parseApiDate(b.startDate);
        if (startA && startB && startA.getTime() !== startB.getTime()) {
          return startA.getTime() - startB.getTime();
        }
        return Number(a.summerSessionId || 0) - Number(b.summerSessionId || 0);
      });
      grouped.set(location, unique);
    });

    return grouped;
  }

  slotLocationName(slot) {
    const fromAttr = String(slot.getAttribute('location') || '').trim();
    if (fromAttr) return fromAttr;

    const column = slot.closest('.location-detail') || slot.parentElement;
    const nameEl = column && column.querySelector('.class-text-block, .location-name');
    if (!nameEl) return '';
    return nameEl.textContent.replace(/\u200d/g, '').trim();
  }

  locationColumn(slot) {
    return (
      slot.closest('[class*="location-detail-"]') ||
      slot.closest('.location-detail') ||
      slot.parentElement
    );
  }

  // ---- Card population ---------------------------------------------------
  fillHeaderBlocks(card, program) {
    card.querySelectorAll('.class-prerequisite, .class-detail-header-text, .class-timing').forEach((block) => {
      const cells = block.querySelectorAll('.class-header-text');
      if (cells.length < 2) return;

      const label = (cells[0].textContent || '').toLowerCase();
      let value = null;
      if (label.includes('time') || label.includes('prereq')) {
        value = program.timing || '';
        if (label.includes('prereq')) cells[0].textContent = 'Time:';
      } else if (label.includes('suggest') || label.includes('grade')) {
        value = program.suggest_grade || '';
      }
      if (value === null) return;

      for (let i = 1; i < cells.length; i++) cells[i].textContent = value;
    });
  }

  fillLocations(card, program) {
    const byLocation = this.sessionsForLocation(this.programSessions(program));

    card.querySelectorAll('.location-dropdown-day-time').forEach((slot) => {
      const locationName = this.slotLocationName(slot);
      const sessions = byLocation.get(locationName) || [];
      const column = this.locationColumn(slot);

      if (sessions.length === 0) {
        slot.innerHTML = '';
        if (column) column.style.display = 'none';
        return;
      }

      slot.classList.remove('w-dyn-bind-empty');
      slot.innerHTML = sessions.map((session) => this.sessionBlockMarkup(session)).join('');
      if (column) column.style.display = '';
    });
  }

  fillLinks(card, program) {
    const registerUrl = this.getRegisterUrl(program.programName);
    card.querySelectorAll('a.main-button').forEach((btn) => {
      const text = (btn.textContent || '').toLowerCase();
      const isLearnMore = btn.classList.contains('learn-more-btn') || text.includes('learn');
      if (isLearnMore) {
        const href = btn.getAttribute('href');
        if (!href || href === '#') btn.setAttribute('href', '/summer-camps');
        return;
      }

      const isRegister = btn.classList.contains('reg-now') || text.includes('register');
      if (!isRegister) return;
      btn.setAttribute('href', registerUrl);
      if (program.programId != null) btn.setAttribute('programId', program.programId);
    });
  }

  fillCard(card, program) {
    if (program.programId != null) card.setAttribute('programId', program.programId);

    const nameEl = card.querySelector('.class-level-text');
    if (nameEl) nameEl.textContent = program.programName || '';

    // summer-week-label sits beside .class-level in the header, not inside it.
    const level = card.querySelector('.class-level');
    const header = level && level.parentElement;
    const weekEl = (header && header.querySelector(':scope > .summer-week-label'))
      || card.querySelector('.summer-week-label');
    if (weekEl) {
      weekEl.classList.remove('w-dyn-bind-empty');
      weekEl.textContent = this.formatWeekLabel(program.weekLength);
    }

    this.fillHeaderBlocks(card, program);
    this.fillLocations(card, program);
    this.fillLinks(card, program);

    // Summer offering has no syllabus payload. Hide the class-overview trigger.
    card.querySelectorAll('.syllabus-content-div').forEach((el) => {
      el.style.display = 'none';
    });
  }

  // ---- Accordion ---------------------------------------------------------
  // Cloned cards miss the page's original FAQ binding. Delegate from the
  // catalog root so both the class-overview and summer card structures open.
  closeItem(item) {
    item.classList.remove('open');
    const body = item.querySelector('.class-detail-faq-body, .faq-body');
    if (body) body.style.maxHeight = '0';

    const parent = item.closest('.w-dyn-item') || item.closest('.collection-item') || item.closest('.class-detail-wrapper');
    if (parent) {
      parent.style.borderBottom = '1px solid rgba(116, 65, 65, 0.5)';
      parent.style.marginBottom = '0';
    }
    if (parent && parent.previousElementSibling && parent.classList.contains('w-dyn-item')) {
      parent.previousElementSibling.style.borderBottom = '1px solid rgba(116, 65, 65, 0.5)';
    }
  }

  initAccordion() {
    if (!this.root || this.root.dataset.summerAccordion === '1') return;
    this.root.dataset.summerAccordion = '1';

    this.root.addEventListener('click', (event) => {
      if (event.target.closest('a, button')) return;

      const header = event.target.closest('.class-detail-faq-header, .faq-header');
      if (!header || !this.root.contains(header)) return;
      if (header.classList.contains('faq-header_pricing')) return;

      const item = header.closest('.class-detail-faq-item, .faq-item');
      if (!item || item.classList.contains('faq-item_pricing')) return;

      event.preventDefault();
      event.stopPropagation();

      const wasOpen = item.classList.contains('open');
      this.root.querySelectorAll('.class-detail-faq-item.open, .faq-item.open').forEach((openItem) => {
        if (!openItem.classList.contains('faq-item_pricing')) this.closeItem(openItem);
      });
      if (wasOpen) return;

      item.classList.add('open');
      const body = item.querySelector('.class-detail-faq-body, .faq-body');
      if (body) body.style.maxHeight = body.scrollHeight + 'px';

      const parent = item.closest('.w-dyn-item') || item.closest('.collection-item') || item.closest('.class-detail-wrapper');
      if (parent) {
        parent.style.borderBottom = 'unset';
        parent.style.marginBottom = '10px';
      }
      if (parent && parent.previousElementSibling && parent.classList.contains('w-dyn-item')) {
        parent.previousElementSibling.style.borderBottom = 'unset';
      }
    }, true);
  }

  // ---- Render ------------------------------------------------------------
  async render() {
    const templates = this.root
      ? Array.from(this.root.querySelectorAll('.class-detail-wrapper'))
      : [];
    if (templates.length === 0) {
      console.error('No .class-detail-wrapper template found on the summer overview page.');
      revealSummerOverviewCatalog();
      return;
    }

    const templateRow = templates[0].closest('.w-dyn-item') || templates[0];
    const container = templateRow.parentElement;
    if (!container) {
      revealSummerOverviewCatalog();
      return;
    }

    try {
      this.showLoader();
      const data = await this.fetchData('getSummerOffering');
      const programs = this.sortPrograms(
        Array.isArray(data.summerOfferingData) ? data.summerOfferingData : []
      );

      programs.forEach((program) => {
        const row = templateRow.cloneNode(true);
        row.style.display = '';
        const card = row.classList.contains('class-detail-wrapper')
          ? row
          : row.querySelector('.class-detail-wrapper');
        if (card) this.fillCard(card, program);
        container.appendChild(row);
      });

      const staleRows = new Set(
        templates.map((wrapper) => wrapper.closest('.w-dyn-item') || wrapper)
      );
      staleRows.forEach((row) => row.remove());

      this.root.querySelectorAll('.w-dyn-empty').forEach((el) => {
        el.style.display = 'none';
      });

      this.initAccordion();
    } catch (error) {
      console.error('Failed to render summer overview:', error);
    } finally {
      this.hideLoader();
      revealSummerOverviewCatalog();
    }
  }
}

function installSummerOverviewGuard() {
  if (document.getElementById('bdc-summer-overview-guard')) return;
  const style = document.createElement('style');
  style.id = 'bdc-summer-overview-guard';
  // Footer script can still beat a slow first paint; keep the CMS card hidden.
  style.textContent = '.section-classes-overview_class-details-new .class-detail-wrapper{display:none !important;}';
  (document.head || document.documentElement).appendChild(style);
}

function revealSummerOverviewCatalog() {
  const guard = document.getElementById('bdc-summer-overview-guard');
  if (guard && guard.parentNode) guard.parentNode.removeChild(guard);
}

installSummerOverviewGuard();

(function startSummerOverview() {
  const boot = () => {
    const apiBaseUrl = window.BDC_API && window.BDC_API.class;
    if (!apiBaseUrl) {
      console.error('window.BDC_API.class is required before summer-overview.js');
      revealSummerOverviewCatalog();
      return;
    }
    new SummerOverview(apiBaseUrl).render();
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
    return;
  }
  boot();
})();
