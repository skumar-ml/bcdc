/**
 * Empty getCreditBalance payloads must read as $0, not as a broken credits object.
 * Run: node credit_balance_selftest.js
 */
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const fails = [];
function check(label, cond) {
  console.log((cond ? "PASS " : "FAIL ") + label);
  if (!cond) fails.push(label);
}

function jsonResponse(body) {
  const text = JSON.stringify(body);
  return {
    ok: true,
    status: 200,
    text: async () => text,
    json: async () => JSON.parse(text),
  };
}

function loadUtils(body, extras = {}) {
  const errors = [];
  const logs = [];
  const amountEl = { textContent: extras.amountText || "sample" };
  const modal = {
    classList: { add() { modal.shown = true; }, remove() {} },
    style: {},
    shown: false,
  };
  const applyButton = {
    addEventListener(type, fn) { applyButton.click = fn; },
    removeEventListener() {},
  };
  const noButton = {
    addEventListener(type, fn) { noButton.click = fn; },
    removeEventListener() {},
  };
  const sandbox = {
    window: {},
    console: {
      log: (...args) => logs.push(args),
      error: (...args) => errors.push(args),
      warn() {},
    },
    document: {
      getElementById: (id) => (id === "bergen-credits-modal" ? modal : id === "bergen-credits-modal-bg" ? { setAttribute() {}, onclick: null } : id === "bergen-credits-modal-close" ? { style: {}, onclick: null } : null),
      querySelectorAll: (sel) => (sel === "[data-credit='amount']" ? [amountEl] : []),
      querySelector: (sel) => {
        if (sel === '[data-credit="apply"]') return extras.buttons === false ? null : applyButton;
        if (sel === '[data-credit="no"]') return extras.buttons === false ? null : noButton;
        return null;
      },
    },
    setTimeout: (fn) => setTimeout(fn, 0),
    bdcFetch: async () => jsonResponse(body),
    fetch: async () => jsonResponse(body),
  };
  sandbox.window = sandbox;
  sandbox.BDC_API = { referral: "https://api.bergendebate.com/referral/" };
  sandbox.window.BDC_API = sandbox.BDC_API;
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(__dirname, "utils.js"), "utf8"), sandbox);
  sandbox.Utils = vm.runInContext("Utils", sandbox);
  return { sandbox, errors, logs, amountEl, modal, applyButton, noButton };
}

(async () => {
  const missing = { message: "Credit balance not found", creditBalance: null };

  let page = loadUtils(missing);
  check("missing wallet reads as 0", page.sandbox.Utils.readCreditAmount(missing) === 0);
  await page.sandbox.Utils.handleBergenCreditsModal("m1");
  await new Promise((r) => setTimeout(r, 10));
  check("portal credit load writes 0 for a missing wallet", page.amountEl.textContent === 0);
  check("missing wallet is not logged as an invalid credits object",
    !page.errors.some((args) => String(args[0]).includes("Invalid credits data structure")));

  page = loadUtils(missing);
  const skipped = await page.sandbox.Utils.waitForCreditApplicationChoice("m1");
  check("checkout skips the credit modal when the wallet is missing", skipped === false && page.modal.shown === false);

  page = loadUtils({ creditBalance: { creditBalance: 0 } });
  const zero = await page.sandbox.Utils.waitForCreditApplicationChoice("m1");
  check("checkout skips the credit modal when the balance is 0", zero === false && page.modal.shown === false);

  page = loadUtils({ creditBalance: { creditBalance: 25.5 } });
  await page.sandbox.Utils.handleBergenCreditsModal("m1");
  check("a real balance still updates the credit amount", page.amountEl.textContent === 25.5);

  page = loadUtils({ creditBalance: { creditBalance: 25.5 } });
  const choicePromise = page.sandbox.Utils.waitForCreditApplicationChoice("m1");
  await new Promise((r) => setTimeout(r, 10));
  check("a real balance still opens the credit modal", page.modal.shown === true);
  page.noButton.click({ preventDefault() {} });
  check("choosing not to apply credits still returns false", (await choicePromise) === false);

  page = loadUtils({ creditBalance: { creditBalance: 25.5 } });
  const applyPromise = page.sandbox.Utils.waitForCreditApplicationChoice("m1");
  await new Promise((r) => setTimeout(r, 10));
  page.applyButton.click({ preventDefault() {} });
  check("choosing to apply credits still returns true", (await applyPromise) === true);

  page = loadUtils({ creditBalance: { creditBalance: "bad" } });
  check("an unreadable amount stays invalid", page.sandbox.Utils.readCreditAmount({ creditBalance: { creditBalance: "bad" } }) === null);
  page.sandbox.Utils.updateCreditData({ creditBalance: { creditBalance: "bad" } });
  check("an unreadable amount still logs the invalid structure",
    page.errors.some((args) => String(args[0]).includes("Invalid credits data structure")));
  check("an unreadable amount does not overwrite the credit field", page.amountEl.textContent === "sample");

  if (fails.length) {
    console.log("FAILED:", fails.join(", "));
    process.exit(1);
  }
  console.log("ALL PASS");
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
