/*
  Abandoned-cart resume lands on ?returnType=back. The student list should
  paint once, without a second page loader covering it.
  Run: node abandoned_cart_resume_selftest.js
*/
const fs = require("fs");
const path = require("path");

const fails = [];
function check(label, cond) {
  console.log((cond ? "PASS " : "FAIL ") + label);
  if (!cond) fails.push(label);
}

["dev/class_details_stripe_bundle.js", "class_details_stripe_bundle.js"].forEach(function (file) {
  const src = fs.readFileSync(path.join(__dirname, file), "utf8");
  const bundleStart = src.indexOf("async checkBundleProgram()");
  const bundleEnd = src.indexOf("viewClassLocations(data)", bundleStart);
  const bundle = src.slice(bundleStart, bundleEnd);
  check(file + " waits for the student list before dropping the first loader",
    bundle.indexOf("await this.renderCheckoutStudentProfileCards()") >= 0 &&
    bundle.indexOf("await this.renderCheckoutStudentProfileCards()") < bundle.indexOf("bdcResolveCheckoutGuard()"));

  const backStart = src.indexOf("setUpBackButtonTab()");
  const backEnd = src.indexOf("resetSubmitClassButtons()", backStart);
  const back = src.slice(backStart, backEnd);
  check(file + " does not always cover a painted student list with the loader",
    back.indexOf("listAlreadyVisible") >= 0 &&
    back.indexOf('this.spinner.style.display = "block"') > back.indexOf("listAlreadyVisible"));

  const pageshowStart = src.indexOf("attachChromeBackRestoreHandler()");
  const pageshowEnd = src.indexOf("updateBundleProgram(paymentData)", pageshowStart);
  const pageshow = src.slice(pageshowStart, pageshowEnd);
  check(file + " does not re-run abandoned-cart restore on the first pageshow",
    pageshow.indexOf("isRestoreNav") >= 0 &&
    pageshow.indexOf('returnType === "back" || ((event.persisted || isHistoryNav)') < 0);
});

const modal = fs.readFileSync(path.join(__dirname, "abandoned-cart-modal.js"), "utf8");
check("abandoned cart resume still opens semester checkout with returnType=back",
  modal.indexOf("?returnType=back") >= 0);

if (fails.length) {
  console.error("\n" + fails.length + " failed");
  process.exit(1);
}
console.log("\nAll checks passed");
