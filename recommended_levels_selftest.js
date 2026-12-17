/*
 * Recommended-level display, URL, and purchase-filter checks for the parent portal.
 * Run: node recommended_levels_selftest.js
 */
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const FAILS = [];
function check(label, cond, detail) {
  console.log((cond ? "PASS " : "FAIL ") + label + (!cond && detail ? "  (" + detail + ")" : ""));
  if (!cond) FAILS.push(label);
}

function loadPortal(file) {
  const src = fs.readFileSync(path.join(__dirname, file), "utf8");
  const sandbox = {
    console,
    document: {
      getElementById: () => null,
      querySelector: () => null,
      querySelectorAll: () => [],
      addEventListener: () => {},
    },
  };
  vm.createContext(sandbox);
  vm.runInContext(src + "\nthis.Portal = Portal;", sandbox);
  return Object.create(sandbox.Portal.prototype);
}

function purchased(levelId, classLevel, sessionName) {
  return {
    futureSession: [{
      classId: "C1",
      isRefunded: false,
      sessionName,
      classDetail: { classLevel },
    }],
  };
}

for (const file of ["portal_new_ui.js", "portal_staging.js"]) {
  const portal = loadPortal(file);
  const rec = {
    session: "Winter/Spring",
    year: 2027,
    level: "Level X",
    levels: [
      { id: "X", name: "Level X", url: "https://www.bergendebate.com/programs/level-x" },
      { id: "customizedtrack", name: "Customized Track", url: "https://www.bergendebate.com/programs/customized-learning" },
      { id: "2A", name: "Level 2A", url: "https://www.bergendebate.com/programs/level-2a" },
    ],
  };

  const one = portal.recommendedLevelOptions({ level: "Level 2C" });
  check(file + " single legacy recommendation", one.length === 1 && one[0].name === "Level 2C");
  check(file + " single headline stays the level name", portal.recommendedLevelLabel(one) === "Level 2C");
  check(file + " Level 2C URL", one[0].url === "https://www.bergendebate.com/programs/level-2c");

  const two = portal.recommendedLevelOptions({
    level: "Level X",
    levels: rec.levels.slice(0, 2),
  });
  check(file + " two recommendations keep order", two.map((o) => o.id).join(",") === "X,customizedtrack");
  check(file + " two-level headline", portal.recommendedLevelLabel(two) === "Level X or Customized Track");
  check(file + " Level X URL", two[0].url === "https://www.bergendebate.com/programs/level-x");
  check(file + " Customized Track URL", two[1].url === "https://www.bergendebate.com/programs/customized-learning");

  const three = portal.recommendedLevelOptions(rec);
  check(file + " three-level headline",
    portal.recommendedLevelLabel(three) === "Level X or Customized Track or Level 2A");
  check(file + " dropdown urls stay in order",
    three.map((o) => o.url).join("|") === [
      "https://www.bergendebate.com/programs/level-x",
      "https://www.bergendebate.com/programs/customized-learning",
      "https://www.bergendebate.com/programs/level-2a",
    ].join("|"));

  const none = portal.unpurchasedRecommendedLevels(rec, { futureSession: [] });
  check(file + " none purchased keeps all three", none.map((o) => o.id).join(",") === "X,customizedtrack,2A");

  const first = portal.unpurchasedRecommendedLevels(rec, purchased("X", "Level X", "Winter/Spring 2027"));
  check(file + " first recommendation purchased", first.map((o) => o.id).join(",") === "customizedtrack,2A");

  const middle = portal.unpurchasedRecommendedLevels(
    rec, purchased("customizedtrack", "Level customizedtrack", "Winter/Spring 2027")
  );
  check(file + " middle recommendation purchased", middle.map((o) => o.id).join(",") === "X,2A");

  const twoBought = portal.unpurchasedRecommendedLevels(rec, {
    futureSession: [
      purchased("X", "Level X", "Winter/Spring 2027").futureSession[0],
      purchased("customizedtrack", "Level customizedtrack", "Winter/Spring 2027").futureSession[0],
    ],
  });
  check(file + " two recommendations purchased", twoBought.map((o) => o.id).join(",") === "2A");

  const allBought = portal.unpurchasedRecommendedLevels(rec, {
    futureSession: [
      purchased("X", "Level X", "Winter/Spring 2027").futureSession[0],
      purchased("customizedtrack", "Level customizedtrack", "Winter/Spring 2027").futureSession[0],
      purchased("2A", "Level 2A", "Winter/Spring 2027").futureSession[0],
    ],
  });
  check(file + " all recommendations purchased", allBought.length === 0);

  const otherTerm = portal.unpurchasedRecommendedLevels(rec, purchased("X", "Level X", "Fall 2027"));
  check(file + " purchase in another session/year is ignored",
    otherTerm.map((o) => o.id).join(",") === "X,customizedtrack,2A");

  check(file + " stored array is not mutated", rec.levels.length === 3);
  check(file + " active offer keeps the early-bird sentence",
    portal.recommendedEnrollSentence(true) === "It's time to enroll in the next semester. Lock in your spot early and save with our Early Bird Discounts.");
  check(file + " ended offer keeps the enroll line without the discount claim",
    portal.recommendedEnrollSentence(false) === "It's time to enroll in the next semester.");
}

console.log(FAILS.length ? FAILS.length + " FAILED" : "ALL PASS");
process.exit(FAILS.length ? 1 : 0);
