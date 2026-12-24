/*
  Portal summer hide uses sessionId 2, not only the old 106 id.
  Run: node summer_upsell_hide_selftest.js
*/
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const src = fs.readFileSync(path.join(__dirname, "portal_upsell_program.js"), "utf8");
const fails = [];

function check(label, cond) {
  console.log((cond ? "PASS " : "FAIL ") + label);
  if (!cond) fails.push(label);
}

check("old 106-only hide is gone", !src.includes("ids.includes(106) && student.isSummerProgram"));
check("hide uses selectedIncludesSummerUpsell", src.includes("this.selectedIncludesSummerUpsell(ids) && student.isSummerProgram"));

const sandbox = {
  console,
  document: {
    getElementById: () => null,
    querySelector: () => null,
    querySelectorAll: () => [],
  },
};
vm.createContext(sandbox);
vm.runInContext(src + "\nthis.DisplaySuppProgram = DisplaySuppProgram;", sandbox);

const page = Object.create(sandbox.DisplaySuppProgram.prototype);
page.$bundleData = [{ upsellProgramId: 110, sessionId: 2, label: "Summer 2027" }];
page.$suppPro = [];
check("Summer 2027 id is treated as summer", page.selectedIncludesSummerUpsell([110]) === true);
check("Fall 109 is not treated as summer", page.selectedIncludesSummerUpsell([109]) === false);
check("legacy 106 still counts as summer", page.selectedIncludesSummerUpsell([106]) === true);

page.$bundleData = [];
page.$suppPro = [
  {
    sessionId: 1,
    upsellPrograms: [{ upsellProgramId: 110, sessionId: 2 }],
  },
];
check("nested portal summer block still matches", page.selectedIncludesSummerUpsell([110]) === true);

if (fails.length) {
  console.log("FAILED:", fails.join(", "));
  process.exit(1);
}
console.log("ALL PASS");
