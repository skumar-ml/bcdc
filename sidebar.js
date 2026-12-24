/*

Purpose: Sidebar navigation component for portal menu and navigation controls. Manages sidebar links, referrals access control, and announcement count updates.

Brief Logic: Checks referrals access based on localStorage and API data, shows/hides referral links accordingly, updates all portal links with test parameters if present, fetches announcements and updates count badge, and manages sidebar menu visibility.

Are there any dependent JS files: No

*/
class Sidebar {
  // Initializes the Sidebar instance
  constructor(data) {
    this.data = data;
    // Admin peek: keep sidebar APIs on the URL family, not Memberstack's logged-in id
    if (window.BdcPortalPeek && typeof window.BdcPortalPeek.applyPeekMemberIdToData === "function") {
      window.BdcPortalPeek.applyPeekMemberIdToData(this.data);
    } else {
      try {
        var peekId = new URLSearchParams(window.location.search).get("testMemberId");
        if (peekId) this.data.memberId = peekId;
      } catch (e) { /* keep embed memberId */ }
    }
    this.init();
    this.updateAllPortalLinks();
    // update count in sidebar
    this.fetchAnnouncements();
  }
  // Fetches portal detail from the portal API gateway
  async fetchPortalDetail() {
    if (window.__portalGetPortalDetailResponse) {
      return window.__portalGetPortalDetailResponse;
    }
    const portalBaseUrl = this.data.apiBaseURL || window.__portalApiBaseURL;
    if (!portalBaseUrl) return null;
    try {
      const url = `${portalBaseUrl}getPortalDetail/${this.data.memberId}`;
      // Join Portal's in-flight call when utils.js installed the page cache
      if (typeof window.bdcSharedJsonGet === "function") {
        const result = await window.bdcSharedJsonGet(url);
        if (!result.ok) throw new Error("Network response was not ok");
        return result.data;
      }
      const response = await bdcFetch(url);
      if (!response.ok) throw new Error("Network response was not ok");
      return response.json();
    } catch (error) {
      console.error("Fetch portal detail error:", error);
      return null;
    }
  }
  // Initializes sidebar access checks
  init() {
    this.checkReferralsAccess();
  }
  // Skips refunded sessions from referral access
  sessionQualifiesForReferral(session) {
    if (!session || session.isRefunded) return false;
    const hasClassDetail = session?.classDetail && Object.keys(session.classDetail).length > 0;
    const hasSummerProgram = session?.summerProgramDetail && Object.keys(session.summerProgramDetail).length > 0;
    return hasClassDetail || hasSummerProgram;
  }
  // Returns true when a student has a non-refunded current or future paid session
  studentHasReferralAccess(studentData) {
    const hasCurrentSession = Array.isArray(studentData?.currentSession) &&
      studentData.currentSession.some((session) => this.sessionQualifiesForReferral(session));
    const hasFutureSession = Array.isArray(studentData?.futureSession) &&
      studentData.futureSession.some((session) => this.sessionQualifiesForReferral(session));
    return hasCurrentSession || hasFutureSession;
  }
  // Shows or hides referral links in the sidebar
  setReferralsLinksVisibility(visible) {
    document.querySelectorAll('[sidebar-menu="referrals"]').forEach((referralsLink) => {
      referralsLink.style.display = visible ? "flex" : "none";
    });
  }
  // Checks and controls access to referral links
  checkReferralsAccess() {
    const cachedSession = this.getReferralSessionCache();
    const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    if (
      cachedSession &&
      cachedSession.hasCurrentSession &&
      cachedSession.memberId === this.data.memberId &&
      new Date(cachedSession.currentDateTime) > new Date(oneHourAgo)
    ) {
      this.setReferralsLinksVisibility(true);
      return;
    }

    // Stay hidden until API confirms current or future enrollment
    this.setReferralsLinksVisibility(false);

    this.fetchPortalDetail().then((data) => {
      const currentDateTime = new Date().toISOString();
      if (!data || data === "No data Found" || !Array.isArray(data) || data.length === 0) {
        this.setReferralsLinksVisibility(false);
        localStorage.setItem(
          "hasReferralSession",
          JSON.stringify({ hasCurrentSession: false, currentDateTime, memberId: this.data.memberId })
        );
        return;
      }

      let hasReferralAccess = false;
      data.forEach((studentObj) => {
        const studentName = Object.keys(studentObj)[0];
        const studentData = studentObj[studentName];
        if (this.studentHasReferralAccess(studentData)) {
          hasReferralAccess = true;
        }
      });

      this.setReferralsLinksVisibility(hasReferralAccess);
      localStorage.setItem(
        "hasReferralSession",
        JSON.stringify({ hasCurrentSession: hasReferralAccess, currentDateTime, memberId: this.data.memberId })
      );
    });
  }
  // Reads referral access cache from localStorage
  getReferralSessionCache() {
    try {
      const cached = localStorage.getItem("hasReferralSession");
      return cached ? JSON.parse(cached) : null;
    } catch (error) {
      return null;
    }
  }
  // Updates all portal links with test parameters if present
  updateAllPortalLinks() {
    const urlParams = new URLSearchParams(window.location.search);
    const testMemberId = urlParams.get('testMemberId');
    const testAccountEmail = urlParams.get('testAccountEmail');
    const testAccountType = urlParams.get('testAccountType');
    const peekToken = urlParams.get('peekToken');
    if(!testMemberId && !testAccountEmail && !testAccountType && !peekToken){
      return;
    }
    const allPortalLinks = document.querySelectorAll('a[href*="/portal/"]');
            
    allPortalLinks.forEach((link) => {
      const currentHref = link.getAttribute('href');
      
      // Skip if no href
      if (!currentHref) {
        return;
      }
      
      // Check if it's a portal URL (starts with /portal/ or contains /portal/)
      if (currentHref.startsWith('/portal/') || currentHref.includes('/portal/')) {
        try {
          // Create URL object
          const url = new URL(currentHref, window.location.origin);
          
          // Add or update testMemberId parameter
          if (testMemberId) url.searchParams.set('testMemberId', testMemberId);
          
          // Add or update testAccountEmail parameter
          if (testAccountEmail) url.searchParams.set('testAccountEmail', testAccountEmail);
          
          // Add or update testAccountType parameter
          if (testAccountType) url.searchParams.set('testAccountType', testAccountType);

          // Keep Admin peek session on in-portal navigation
          if (peekToken) url.searchParams.set('peekToken', peekToken);
          
          // Update the link
          link.setAttribute('href', url.pathname + url.search);
        } catch (error) {
          console.error('Error updating link:', error);
        }
      }
    });
  }

  // Fetches announcements and updates the count
  async fetchAnnouncements() {
      const url = `${this.data.bTypeApiBaseURL}getAnnouncement/${this.data.memberId}`;
      try {
          let data;
          if (typeof window.bdcSharedJsonGet === "function") {
              const result = await window.bdcSharedJsonGet(url);
              if (!result.ok) {
                  return [];
              }
              data = result.data;
          } else {
              const response = await bdcFetch(url);
              if (!response.ok) {
                  return [];
              }
              data = await response.json();
          }
          this.updateAnnouncement(data);
          return data;
      } catch (error) {
          console.error("Fetch announcements error:", error);
          return [];
      }
  }
  // Updates the announcement count badge in the sidebar
  updateAnnouncement(announcementData) {
      const rows = announcementData && Array.isArray(announcementData.announcement)
          ? announcementData.announcement
          : [];
      const announcementLength = rows.filter(ann => !ann.is_read && ann.emailId === this.data.accountEmail).length;
      const announcementDiv = document.querySelectorAll('[data-announcements="counts"]');
      if (announcementDiv) {
          announcementDiv.forEach(div => {
              div.textContent = announcementLength;
              div.parentElement.style.display = 'block';
          });
      }
  }
}




