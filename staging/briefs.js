/*
Purpose: Public /briefs catalog. Loads topic cards, prices, and PDF previews.

Brief Logic: Fetches getTopicsDetails, renders the briefs grid, and opens the
preview modal. Uses bdcFetch so a logged-in Memberstack session is sent when present.

Are there any dependent JS files: bdc-auth.js (window.BDC_API, bdcFetch)
*/
(function () {
  function bootBriefsCatalog() {
    var grid = document.querySelector(".section-briefs .briefs-grid-container");
    // Other pages do not have this grid, so skip quietly if the file is loaded site-wide
    if (!grid) return;

    if (!window.BDC_API || !window.BDC_API.class) {
      console.error("briefs.js needs window.BDC_API.class from bdc-auth.js");
      return;
    }

    new BriefsCatalog({
      apiBaseURL: window.BDC_API.class,
    });
  }

  class BriefsCatalog {
    constructor(data) {
      this.data = data;
      this.spinner = document.getElementById("half-circle-spinner");
      this.modal = document.getElementById("briefs-preview-modal");
      this.iframe = document.getElementById("preview-frame");
      this.closeBtn = document.getElementById("close-preview");
      this.addCloseModalHandler();
      this.getBriefs();
    }

    addCloseModalHandler() {
      if (!this.closeBtn) return;
      this.closeBtn.addEventListener("click", () => {
        if (this.modal) this.modal.style.display = "none";
        if (this.iframe) this.iframe.src = "";
      });
    }

    showLoading() {
      if (!this.spinner) return;
      this.spinner.style.display = "block";
      if (this.spinner.parentElement) {
        this.spinner.parentElement.style.display = "block";
      }
    }

    hideLoading() {
      if (this.spinner) this.spinner.style.display = "none";
    }

    async fetchData(endpoint, memberId) {
      try {
        var url = this.data.apiBaseURL + endpoint;
        if (memberId) url += "/" + memberId;

        // Catalog stays public when logged out; bdcFetch adds the token only if present
        var response = await bdcFetch(url);
        if (!response.ok) throw new Error("Network response was not ok");
        return await response.json();
      } catch (error) {
        console.error("API error:", error);
        return null;
      }
    }

    async getBriefs() {
      this.showLoading();
      try {
        // fetchData returns parsed JSON; bdcFetch itself returns a Response
        var response = await this.fetchData("getTopicsDetails");
        if (response && Array.isArray(response.topics) && response.topics.length > 0) {
          this.renderBriefs(response.topics);
          this.attachPreviewHandlers(response.topics);
        } else {
          this.showError("No briefs are currently available.");
        }
      } catch (error) {
        console.error("Error fetching briefs:", error);
        this.showError("Network error. Please check your connection and try again.");
      } finally {
        this.hideLoading();
      }
    }

    renderBriefs(briefs) {
      var container = document.querySelector(".section-briefs .briefs-grid-container");
      if (!container) {
        console.error("Div not found");
        return;
      }

      container.innerHTML = "";
      briefs
        .slice()
        .sort(function (a, b) {
          return (a.topic_order || 0) - (b.topic_order || 0);
        })
        .forEach((brief) => {
          container.appendChild(this.createBriefCard(brief));
        });
    }

    createBriefCard(brief) {
      var card = document.createElement("div");
      card.className = "brief-card";

      var full = brief.full_version || {};
      var light = brief.light_version || {};
      var fullPrice = full.price != null ? Number(full.price).toFixed(2) : "0.00";
      var lightPrice = light.price != null ? Number(light.price).toFixed(2) : "0.00";

      card.innerHTML =
        '<div class="brief-outer-flex-block">' +
          '<div class="briefs-title">' + (brief.topicName || "") + "</div>" +
          '<div class="brief-inner-flex-block">' +
            '<a href="' + (full.pdf_url || "#") + '" target="_blank" class="button view-brief w-button" data-topic-id="' + (brief.topicId || "") + '">Preview</a>' +
            '<a href="/briefs-checkout" target="_blank" class="button wine-red get-briefs w-button">Purchase</a>' +
          "</div>" +
        "</div>" +
        '<p class="dm-sans brief-text">' + (brief.headings || "") + "</p>" +
        '<img src="' + (brief.topic_image || "") + '" loading="lazy" alt="' + (brief.topicName || "") + '" class="brief-image">' +
        '<div class="brief-info-flex-container">' +
          '<div class="brief-version-info">' +
            '<div class="recommended-tag-text brief-card">Recommended</div>' +
            "<div>" +
              '<div class="brief-version-title">' +
                '<div class="brief-version-title-flex"><div class="briefs-pricing-title">Full Version</div></div>' +
                '<div class="brief-info-wrapper">' +
                  '<img src="https://cdn.prod.website-files.com/64091ce7166e6d5fb836545e/68d12df293ed238fb7b07265_Info.svg" loading="lazy" alt="info" class="brief-info-icon">' +
                  "<div><p class=\"dm-sans brief-tooltip\">" + (full.description || "No description available.") + "</p></div>" +
                "</div>" +
              "</div>" +
              '<div class="brief-price">$' + fullPrice + "</div>" +
            "</div>" +
          "</div>" +
          '<div class="brief-version-info">' +
            "<div>" +
              '<div class="brief-version-title">' +
                '<div class="brief-version-title-flex"><div class="briefs-pricing-title">Light Version</div></div>' +
                '<div class="brief-info-wrapper">' +
                  '<img src="https://cdn.prod.website-files.com/64091ce7166e6d5fb836545e/68d12df293ed238fb7b07265_Info.svg" loading="lazy" alt="info" class="brief-info-icon">' +
                  "<div><p class=\"dm-sans brief-tooltip\">" + (light.description || "No description available.") + "</p></div>" +
                "</div>" +
              "</div>" +
              '<div class="brief-price">$' + lightPrice + "</div>" +
            "</div>" +
          "</div>" +
        "</div>";

      return card;
    }

    showError(msg) {
      console.error(msg);
    }

    attachPreviewHandlers(briefs) {
      var self = this;
      document.querySelectorAll(".button.view-brief").forEach(function (button) {
        button.addEventListener("click", function (e) {
          e.preventDefault();

          var topicId = button.dataset.topicId;
          var brief = briefs.find(function (item) {
            return item.topicId == topicId;
          });
          if (!brief) return;

          var originalText = button.textContent;
          self.showLoading();

          var pdfUrl =
            (brief.full_version && brief.full_version.preview_pdf_url) ||
            (brief.light_version && brief.light_version.preview_pdf_url);

          if (pdfUrl && self.modal && self.iframe) {
            self.modal.style.display = "flex";
            self.iframe.src = pdfUrl;
            self.iframe.onload = function () {
              button.textContent = originalText;
              button.disabled = false;
              self.hideLoading();
            };
          } else {
            button.textContent = "Not Available";
            setTimeout(function () {
              button.textContent = originalText;
              button.disabled = false;
              self.hideLoading();
            }, 2000);
          }
        });
      });
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", bootBriefsCatalog);
  } else {
    bootBriefsCatalog();
  }
})();
