/*
  Summer overview must hide the Webflow CMS card before first paint, then
  reveal the API list. Run: node summer_overview_guard_selftest.js
*/
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const fails = [];
function check(label, cond) {
  console.log((cond ? "PASS " : "FAIL ") + label);
  if (!cond) fails.push(label);
}

function loadAuth(file, pathname) {
  const src = fs.readFileSync(path.join(__dirname, file), "utf8");
  const styles = [];
  const document = {
    cookie: "",
    head: {
      appendChild: function (el) { styles.push(el); },
    },
    documentElement: {
      appendChild: function (el) { styles.push(el); },
    },
    querySelectorAll: function () { return []; },
    getElementById: function (id) {
      return styles.find(function (el) { return el.id === id; }) || null;
    },
    addEventListener: function () {},
    createElement: function () {
      return { id: "", textContent: "", parentNode: { removeChild: function () {} } };
    },
  };
  const window = {
    location: { hostname: "www.bergendebate.com", pathname: pathname },
    document: document,
    BDC_API: null,
    setTimeout: function () { return 1; },
  };
  window.window = window;
  vm.runInNewContext(src, {
    window: window,
    document: document,
    location: window.location,
    fetch: function () { return Promise.resolve({ ok: true, json: async function () { return {}; } }); },
    setTimeout: window.setTimeout,
  });
  return { window: window, styles: styles };
}

["dev/bdc-auth.js", "bdc-auth.js"].forEach(function (file) {
  const overview = loadAuth(file, "/summer-overview");
  check(file + " hides the CMS card on summer overview",
    overview.styles.some(function (el) {
      return el.id === "bdc-summer-overview-guard" &&
        String(el.textContent).indexOf("class-detail-wrapper") >= 0 &&
        String(el.textContent).indexOf("!important") >= 0;
    }));
  check(file + " starts getSummerOffering from head",
    !!(overview.window.BDCAuth && overview.window.BDCAuth.summerOfferingPromise));
  check(file + " watches for the API list before revealing",
    fs.readFileSync(path.join(__dirname, file), "utf8").indexOf("watchSummerOverviewReveal") >= 0);

  const other = loadAuth(file, "/summer/full-day");
  check(file + " does not hide cards on summer checkout",
    other.styles.every(function (el) { return el.id !== "bdc-summer-overview-guard"; }));
});

["summer_overview.js", "dev/summer_overview.js"].forEach(function (file) {
  const src = fs.readFileSync(path.join(__dirname, file), "utf8");
  check(file + " installs the CMS hide guard", src.indexOf("installSummerOverviewGuard()") >= 0);
  check(file + " reuses the head getSummerOffering request", src.indexOf("summerOfferingPromise") >= 0);
  check(file + " reveals the catalog after render", src.indexOf("revealSummerOverviewCatalog()") >= 0);
  check(file + " hide CSS beats inline display", src.indexOf("display:none !important") >= 0);
});

if (fails.length) {
  console.error("\n" + fails.length + " failed");
  process.exit(1);
}
console.log("\nAll checks passed");
