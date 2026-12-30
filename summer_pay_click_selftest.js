/*
  Summer card/bank click: credit prefetch, Processing stays until Stripe, failures restore Checkout.
  Run: node summer_pay_click_selftest.js
*/
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const fails = [];
function check(label, cond) {
  console.log((cond ? "PASS " : "FAIL ") + label);
  if (!cond) fails.push(label);
}

function btn() {
  return { innerHTML: "Checkout", style: { pointerEvents: "auto" }, disabled: false };
}

function loadCheckout(file) {
  const src = fs.readFileSync(path.join(__dirname, file), "utf8");
  const start = src.indexOf("class CheckOutWebflow");
  const end = src.indexOf("\nclass ", start + 1);
  return src.slice(start, end === -1 ? src.length : end);
}

async function runCase(file, opts) {
  const card = btn();
  const ach = btn();
  const later = btn();
  const store = {
    checkOutData: JSON.stringify({
      checkoutData: { checkoutId: "chk_1", cardUrl: "https://stripe.test/old-card", achUrl: "https://stripe.test/old-ach" },
    }),
  };
  const calls = [];
  const redirects = [];
  const creditCalls = [];
  let currentHref = "";
  const loc = {
    origin: "https://www.bergendebate.com",
    pathname: "/summer/full-day",
    get href() { return currentHref; },
    set href(v) { currentHref = String(v); redirects.push(currentHref); },
  };
  const win = {
    BDC_API: {
      paymentCheckout: "https://api.bergendebate.com/payment/",
      referral: "https://api.bergendebate.com/referral/",
    },
    localStorage: {
      getItem: (k) => (k in store ? store[k] : null),
      setItem: (k, v) => { store[k] = String(v); },
    },
  };
  // Browsers treat window.location = url as a navigation.
  Object.defineProperty(win, "location", {
    get() { return loc; },
    set(v) { currentHref = String(v); redirects.push(currentHref); },
  });
  const context = {
    window: win,
    document: {
      getElementById: (id) => ({ ach_payment: ach, card_payment: card, paylater_payment: later }[id] || null),
      querySelector: () => null,
    },
    localStorage: win.localStorage,
    URL,
    console: { error() {}, log() {} },
    Utils: {
      sharedJsonGet: async (url) => {
        creditCalls.push(url);
        if (opts.creditFail) throw new Error("credit down");
        return { ok: true, data: { creditBalance: { creditBalance: opts.creditBalance || 0 } } };
      },
      waitForCreditApplicationChoice: async () => !!opts.applyCredit,
    },
    bdcFetch: async (url, init) => {
      calls.push({ url, body: JSON.parse(init.body) });
      if (opts.fetchFail) throw new Error("network");
      const body = opts.response;
      return { json: async () => body };
    },
  };
  vm.createContext(context);
  vm.runInContext(loadCheckout(file) + "\nthis.CheckOutWebflow = CheckOutWebflow;", context);

  const checkout = Object.create(context.CheckOutWebflow.prototype);
  checkout.memberData = { memberId: "m1", programName: "Model UN" };
  checkout.$checkoutData = {
    checkoutId: "chk_1",
    cardUrl: "https://stripe.test/old-card",
    achUrl: "https://stripe.test/old-ach",
  };
  checkout.$selectedProgram = opts.upsells || [];
  checkout.$coreData = { upsellProgramId: 104, label: "Model UN" };
  checkout.getDisplayedCheckoutAmount = () => 1175;
  checkout.setCreditModalBaseAmount = () => {};
  checkout.getRequestAmounts = () => opts.amounts || { ach: 1175, card: 1210.1, hasUpsells: false };

  checkout.prefetchCreditBalance();
  await new Promise((r) => setTimeout(r, 0));

  const paymentType = opts.paymentType || "card_payment";
  const startUrl = paymentType === "ach_payment" ? checkout.$checkoutData.achUrl : checkout.$checkoutData.cardUrl;
  await checkout.updateClickEventInDB(startUrl, paymentType);
  await new Promise((r) => setTimeout(r, 20));

  return { card, ach, later, calls, redirects, creditCalls, href: currentHref || loc.href };
}

(async () => {
  for (const file of ["dev/checkout_summer_bundle.js", "checkout_summer_bundle.js"]) {
    const prefix = file + ": ";

    let r = await runCase(file, {
      response: "stripe_checkout_customer updated successfully summer_payment_details",
    });
    check(prefix + "page load prefetches credit balance",
      r.creditCalls[0] === "https://api.bergendebate.com/referral/getCreditBalance/m1");
    check(prefix + "core card click posts the same summer rebuild payload",
      r.calls.length === 1 &&
      r.calls[0].url === "https://api.bergendebate.com/payment/checkoutUrlForStandard" &&
      r.calls[0].body.isSummerData === true &&
      r.calls[0].body.has_fee === true &&
      r.calls[0].body.applyCredit === false &&
      r.calls[0].body.amount === 121010);
    check(prefix + "core card success keeps Processing and opens the existing Stripe URL",
      r.card.innerHTML === "Processing..." && r.href === "https://stripe.test/old-card");

    r = await runCase(file, {
      paymentType: "ach_payment",
      response: "stripe_checkout_customer updated successfully summer_payment_details",
    });
    check(prefix + "bank click keeps Processing and opens the existing ACH URL",
      r.ach.innerHTML === "Processing..." && r.href === "https://stripe.test/old-ach" &&
      r.calls[0].body.has_fee === false && r.calls[0].body.amount === 117500);

    r = await runCase(file, {
      applyCredit: true,
      creditBalance: 25,
      response: { success: true, cardUrl: "https://stripe.test/credit-card", achUrl: "https://stripe.test/credit-ach" },
    });
    check(prefix + "credit choice still rebuilds checkout and uses the new card URL",
      r.calls[0].body.applyCredit === true && r.href === "https://stripe.test/credit-card" &&
      r.card.innerHTML === "Processing...");

    r = await runCase(file, {
      upsells: [{ upsellProgramId: 110, label: "Summer 2027", amount: 100 }],
      amounts: {
        ach: 1275, card: 1310.1, hasUpsells: true,
        achBaseAmount: 1175, cardBaseAmount: 1210.1, achUpsellAmount: 100, cardUpsellAmount: 103.3,
      },
      response: { success: true, cardUrl: "https://stripe.test/upsell-card", achUrl: "https://stripe.test/upsell-ach" },
    });
    check(prefix + "upsell click still sends the add-on breakdown and new URL",
      r.calls[0].body.upsellProgramIds.indexOf(110) !== -1 &&
      r.calls[0].body.achUpsellAmount === 100 &&
      r.href === "https://stripe.test/upsell-card");

    r = await runCase(file, { response: { success: false } });
    check(prefix + "failed rebuild restores Checkout and does not redirect",
      r.card.innerHTML === "Checkout" && r.ach.innerHTML === "Checkout" && !r.href);

    r = await runCase(file, { response: { success: true, cardUrl: "", achUrl: "" } });
    check(prefix + "missing Stripe URL restores Checkout",
      r.card.innerHTML === "Checkout" && !r.href);

    r = await runCase(file, { fetchFail: true, response: null });
    check(prefix + "network failure restores Checkout",
      r.card.innerHTML === "Checkout" && r.card.style.pointerEvents === "auto" && !r.href);

    r = await runCase(file, { creditFail: true, response: "updated successfully" });
    check(prefix + "credit prefetch failure does not block the later pay click",
      r.calls.length === 1 && r.href === "https://stripe.test/old-card");
  }

  const summer = fs.readFileSync(path.join(__dirname, "dev/checkout_summer_bundle.js"), "utf8");
  check("payment step prefetches credit again",
    summer.includes("this.prefetchCreditBalance();\n\t\t\t\t$this.updateStudentDataInDB()") ||
    summer.includes("$this.prefetchCreditBalance();\n\t\t\t\t$this.updateStudentDataInDB();"));

  if (fails.length) {
    console.log("FAILED:", fails.join(", "));
    process.exit(1);
  }
  console.log("ALL PASS");
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
