/**
 * Family page boot must not require the dashboard Portal class.
 * Run: node portal_family_boot_selftest.js
 */
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const fails = [];
function check(label, cond) {
  console.log((cond ? "PASS " : "FAIL ") + label);
  if (!cond) fails.push(label);
}

function boot(opts) {
  const listeners = [];
  const redirects = [];
  const credits = [];
  let portalStarts = 0;
  let checkStarts = 0;
  const welcome = { textContent: "" };
  const sandbox = {
    window: {},
    location: {
      origin: "https://www.bergendebate.com",
      search: "",
      set href(v) { redirects.push(v); },
      get href() { return redirects[redirects.length - 1] || "https://www.bergendebate.com/portal/family-members"; },
    },
    localStorage: {
      getItem: () => opts.memberstack || null,
    },
    document: {
      addEventListener: (type, fn) => { if (type === "DOMContentLoaded") listeners.push(fn); },
      querySelector: (sel) => (opts.dashboardShell && sel === ".portal-info-wrapper" ? {} : null),
      querySelectorAll: (sel) => (sel === ".portal-node-title.welcome" ? [welcome] : []),
      getElementById: (id) => (opts.checkFields && id === "exists_in_memberstack" ? {} : null),
    },
    URLSearchParams,
    BDC_API: {
      communication: "https://api.bergendebate.com/communication/",
      member: "https://api.bergendebate.com/member/",
    },
    Utils: {
      handleBergenCreditsModal: (id) => credits.push(id),
    },
    Portal: opts.portal ? function Portal() { portalStarts += 1; } : undefined,
    checkMember: opts.checkMember ? function checkMember() { checkStarts += 1; } : undefined,
  };
  sandbox.window = sandbox;
  sandbox.window.globalMemberId = opts.memberId;
  sandbox.window.globalAccountEmail = "parent@example.com";
  sandbox.window.location = sandbox.location;
  sandbox.window.localStorage = sandbox.localStorage;
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(__dirname, "portal_family.js"), "utf8"), sandbox);
  let thrown = null;
  try {
    listeners[0]();
  } catch (err) {
    thrown = err;
  }
  return { thrown, redirects, credits, portalStarts, checkStarts, welcome };
}

const loggedIn = {
  memberId: "m1",
  memberstack: JSON.stringify({ information: { "first-name": "Pat", "last-name": "Lee" } }),
};

let r = boot(loggedIn);
check("family boot does not throw when Portal is missing", !r.thrown);
check("family boot still loads the credits modal", r.credits[0] === "m1");
check("family boot still sets the welcome name", r.welcome.textContent === "Welcome, Pat Lee");
check("family boot does not start dashboard Portal", r.portalStarts === 0);

r = boot({ ...loggedIn, portal: true, checkMember: true });
check("Portal class alone does not start dashboard render on the family page", r.portalStarts === 0 && r.checkStarts === 0 && !r.thrown);

r = boot({ ...loggedIn, portal: true, dashboardShell: true, checkMember: true, checkFields: true });
check("dashboard shell can still start Portal and checkMember", r.portalStarts === 1 && r.checkStarts === 1);

r = boot({});
check("logged-out family page still redirects to login", r.redirects[0] === "https://www.bergendebate.com/log-in" && r.credits.length === 0);

if (fails.length) {
  console.log("FAILED:", fails.join(", "));
  process.exit(1);
}
console.log("ALL PASS");
