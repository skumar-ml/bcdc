/*
  Early loading and short-lived caching of checkout student profiles.
  Run: node checkout_profiles_prefetch_selftest.js
*/
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const read = (f) => fs.readFileSync(path.join(__dirname, "dev", f), "utf8");
const src = read("bdc-auth.js");
const fails = [];
const KEY = "bdcCheckoutProfiles";
const API = "https://api.bergendebate.com/reporting/";
const A = [{ _id: "1", studentName: "Ann Lee" }];
const B = [{ _id: "1", studentName: "Ann Lee" }, { _id: "2", studentName: "Bo Lee" }];

function check(label, cond) {
  console.log((cond ? "PASS " : "FAIL ") + label);
  if (!cond) fails.push(label);
}
const tick = (ms = 5) => new Promise((r) => setTimeout(r, ms));
function store() {
  const m = {};
  return { m, getItem: (k) => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); }, removeItem: (k) => { delete m[k]; } };
}
const jwt = (id, exp = Date.now() / 1000 + 3600) => "h." + Buffer.from(JSON.stringify({ id, exp })).toString("base64url") + ".s";
function seeded(profiles, over = {}) {
  const s = store();
  s.setItem(KEY, JSON.stringify({ memberId: "m1", api: API, savedAt: Date.now(), profiles, ...over }));
  return s;
}

function open(url, o = {}) {
  const u = new URL(url, "https://www.bergendebate.com");
  const calls = [], listeners = {};
  const local = store();
  local.setItem("memberstack", JSON.stringify({ information: { id: o.storedId || "m1" } }));
  const select = { value: "", classList: { remove() {} }, cloneNode() { return { ...this }; }, closest() { return null; }, parentNode: { replaceChild() { page.replaced = true; } } };
  const card = { style: { display: "block" }, querySelector: (q) => (q.includes("checked") ? (o.picked ? {} : null) : {}) };
  const page = { calls, session: o.session || store() };
  const win = {
    location: u, localStorage: local, sessionStorage: page.session, atob, Promise, Date, JSON,
    setTimeout: (fn) => setTimeout(fn, 0),
    addEventListener() {},
    document: {
      cookie: o.token === null ? "" : "__ms=" + (o.token || jwt("m1")),
      readyState: "complete",
      addEventListener: (t, fn) => { listeners[t] = fn; },
      getElementById: (id) => (id === "choose-student-card" ? card : select),
    },
    fetch: async (target) => {
      calls.push(target);
      await tick(o.delay || 1);
      return { ok: !o.fail, json: async () => o.body || A };
    },
  };
  win.window = win;
  vm.createContext(win);
  vm.runInContext(src, win);
  page.win = win;
  page.auth = win.BDCAuth;
  page.logout = () => listeners.click({ target: { closest: () => ({}) } });
  return page;
}

(async () => {
  let p = open("/summer/camp");
  check("checkout starts the request from head", p.calls.length === 1 && p.calls[0] === API + "getCheckoutStudentProfiles/m1");
  check("checkout reuses that request", (await p.auth.loadCheckoutProfiles("m1")) === A && p.calls.length === 1);
  check("result is cached without the token", p.session.getItem(KEY) && !p.session.getItem(KEY).includes(jwt("m1").split(".")[1]));

  p = open("/portal/dashboard");
  await tick(20);
  check("dashboard prefetches", p.calls.length === 1 && !!p.session.getItem(KEY));
  p = open("/summer-overview");
  await tick(20);
  check("summer overview prefetches",
    p.calls.some((url) => url === API + "getCheckoutStudentProfiles/m1") &&
    p.calls.some((url) => String(url).indexOf("getSummerOffering") >= 0) &&
    !!p.session.getItem(KEY));
  p = open("/classes-overview", { session: p.session });
  await tick(20);
  check("fresh cache skips another prefetch", p.calls.length === 0);
  p = open("/about-us");
  await tick(20);
  check("unrelated pages do not prefetch", p.calls.length === 0);

  for (const [label, url, o] of [
    ["logged out", "/summer/camp", { token: null }],
    ["expired token", "/summer/camp", { token: jwt("m1", 1) }],
    ["different member", "/summer/camp", { token: jwt("m2") }],
    ["admin peek", "/portal/dashboard?peekToken=x", {}],
    ["payment confirmation", "/payment-confirmation", {}],
  ]) {
    p = open(url, { ...o, session: seeded(A) });
    check(label + " clears cache and sends nothing", !p.session.getItem(KEY) && p.calls.length === 0);
  }

  p = open("/summer/camp", { session: seeded(A), body: A, delay: 20 });
  let refreshed = null;
  check("cached list returns before the network", (await p.auth.loadCheckoutProfiles("m1", (f) => { refreshed = f; }))[0]._id === "1");
  await tick(50);
  check("unchanged list is not repainted", refreshed === null);

  p = open("/summer/camp", { session: seeded(A), body: B, delay: 10 });
  await p.auth.loadCheckoutProfiles("m1", (f) => { refreshed = f; });
  await tick(40);
  check("changed list repaints an untouched picker", refreshed === B && p.replaced);

  refreshed = null;
  p = open("/summer/camp", { session: seeded(A), body: B, delay: 10, picked: true });
  await p.auth.loadCheckoutProfiles("m1", (f) => { refreshed = f; });
  await tick(40);
  check("picked student is left alone", refreshed === null && JSON.parse(p.session.getItem(KEY)).profiles.length === 2);

  p = open("/summer/camp", { session: seeded(A, { savedAt: Date.now() - 6 * 60000 }), body: B });
  check("stale cache waits for the network", (await p.auth.loadCheckoutProfiles("m1")) === B);
  p = open("/summer/camp", { session: seeded(A, { memberId: "m2" }), body: B });
  check("another member's cache is ignored", (await p.auth.loadCheckoutProfiles("m1")) === B);
  p = open("/summer/camp", { session: seeded([]), body: B });
  check("empty cache waits for the network", (await p.auth.loadCheckoutProfiles("m1")) === B);

  p = open("/summer/camp", { session: seeded(A), delay: 10 });
  await p.win.bdcFetch("https://api.bergendebate.com/member/createAccount", { method: "POST" });
  await tick(20);
  check("profile edit clears cache and blocks the older response", !p.session.getItem(KEY));
  p = open("/about-us", { session: seeded(A) });
  await p.win.bdcFetch("https://api.bergendebate.com/member/signInActivity", { method: "POST" });
  check("sign-in logging keeps the cache", !!p.session.getItem(KEY));
  p.logout();
  check("logout clears the cache", !p.session.getItem(KEY));

  p = open("/programs/level-1a");
  p.auth.rememberPreRegistration(true);
  check("pre-registration skips the early semester request", open("/programs/level-1a", { session: p.session }).calls.length === 0);

  p = open("/summer/camp", { fail: true });
  await tick(10);
  let failed = false;
  await p.auth.loadCheckoutProfiles("m1").catch(() => { failed = true; });
  check("failed request rejects and is not cached", failed && !p.session.getItem(KEY));

  const summer = read("checkout_summer_bundle.js");
  const sessionFetch = summer.indexOf("fetchData('getSummerSessionDetails/");
  check("summer starts profiles before awaiting sessions",
    summer.indexOf("this.loadCheckoutStudentProfiles().catch") < sessionFetch);
  check("summer paints the student picker before waiting on sessions",
    summer.indexOf("await $this.renderCheckoutStudentProfileCards()") < sessionFetch);
  check("summer hides the student-page loader when the picker is ready",
    summer.indexOf("spinner.style.display = 'none'") < sessionFetch);
  check("next waits for catalog price",
    summer.includes("await $this._summerCatalogReady"));
  check("semester pre-registration bypasses the cache",
    read("class_details_stripe_bundle.js").includes("auth.loadCheckoutProfiles && !this.$isBundlePreRegistration"));

  if (fails.length) {
    console.log("FAILED:", fails.join(", "));
    process.exit(1);
  }
  console.log("ALL PASS");
})();
