/*
  Restored family students must post prevStudent=Yes, and an empty
  Create New Student form must not call checkout.
  Run: node create_checkout_prev_student_selftest.js
*/
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const fails = [];
function check(label, cond) {
  console.log((cond ? "PASS " : "FAIL ") + label);
  if (!cond) fails.push(label);
}

function extractHelpers(file, startMarker, endMarker) {
  const src = fs.readFileSync(path.join(__dirname, file), "utf8");
  const start = src.indexOf(startMarker);
  const end = src.indexOf(endMarker, start);
  if (start < 0 || end < 0) {
    throw new Error("Could not extract helpers from " + file);
  }
  return src.slice(start, end);
}

function makeDoc(values) {
  const nodes = {};
  Object.keys(values).forEach(function (id) {
    if (id === "heading" || id === "profiles") return;
    nodes[id] = { value: values[id] };
  });
  if (values.heading != null) {
    nodes["form-heading"] = { textContent: values.heading };
  }
  nodes["existing-students"] = { _filterData: values.profiles || [] };
  return {
    getElementById: function (id) {
      return nodes[id] || null;
    },
    nodes: nodes,
  };
}

function loadInstance(file, startMarker, endMarker, doc) {
  const helpers = extractHelpers(file, startMarker, endMarker);
  const context = { document: doc, T: null };
  vm.runInNewContext("class T {\n" + helpers + "\n}\nthis.T = T;", context);
  return new context.T();
}

const filled = {
  "Student-First-Name": "Anaya",
  "Student-Last-Name": "R",
  "Student-Email": "anaya.r@gmail.com",
  "Student-Grade": "6th grade",
  "Student-School": "Lincoln",
  "Student-Gender": "Female",
  prevStudent: "No",
  "prevStudent-2": "No",
  heading: "Create New Student Profile",
  profiles: [{ studentEmail: "anaya.r@gmail.com", studentName: "Anaya R" }],
};

const empty = {
  "Student-First-Name": "",
  "Student-Last-Name": "",
  "Student-Email": "",
  "Student-Grade": "",
  "Student-School": "",
  "Student-Gender": "",
  prevStudent: "",
  "prevStudent-2": "",
  heading: "Create New Student Profile",
  profiles: [{ studentEmail: "anaya.r@gmail.com", studentName: "Anaya R" }],
};

const fresh = {
  "Student-First-Name": "New",
  "Student-Last-Name": "Kid",
  "Student-Email": "new.kid@example.com",
  "Student-Grade": "6th grade",
  "Student-School": "Lincoln",
  "Student-Gender": "Female",
  prevStudent: "No",
  "prevStudent-2": "No",
  heading: "Create New Student Profile",
  profiles: [{ studentEmail: "anaya.r@gmail.com", studentName: "Anaya R" }],
};

[
  ["dev/class_details_stripe_bundle.js", "_savedCheckoutStudentProfiles()", "async AddStudentData()", "prevStudent"],
  ["class_details_stripe_bundle.js", "_savedCheckoutStudentProfiles()", "async AddStudentData()", "prevStudent"],
  ["class_details_stripe_staging.js", "_savedCheckoutStudentProfiles()", "AddStudentData()", "prevStudent"],
  ["dev/checkout_summer_bundle.js", "_savedCheckoutStudentProfiles()", "_checkoutErrorMessage(responseText)", "prevStudent-2"],
  ["checkout_summer_bundle.js", "_savedCheckoutStudentProfiles()", "_checkoutErrorMessage(responseText)", "prevStudent-2"],
].forEach(function (row) {
  const file = row[0];
  const startMarker = row[1];
  const endMarker = row[2];
  const prevId = row[3];

  const restoredDoc = makeDoc(filled);
  const restored = loadInstance(file, startMarker, endMarker, restoredDoc);
  restored._editingExistingStudent = false;
  restored._checkoutStudentProfiles = filled.profiles;
  check(file + " restored family email posts Yes", restored._resolvePrevStudentValue() === "Yes");
  check(file + " restored family email writes Yes", restoredDoc.nodes[prevId].value === "Yes");

  const emptyDoc = makeDoc(empty);
  const emptyInst = loadInstance(file, startMarker, endMarker, emptyDoc);
  emptyInst._editingExistingStudent = false;
  emptyInst._checkoutStudentProfiles = empty.profiles;
  check(file + " empty create-new form is blocked", emptyInst._studentFormMissingRequired() === true);

  const freshDoc = makeDoc(fresh);
  const freshInst = loadInstance(file, startMarker, endMarker, freshDoc);
  freshInst._editingExistingStudent = false;
  freshInst._checkoutStudentProfiles = fresh.profiles;
  check(file + " new unique email keeps No", freshInst._resolvePrevStudentValue() === "No");
  check(file + " filled new student form is complete", freshInst._studentFormMissingRequired() === false);
});

[
  "dev/class_details_stripe_bundle.js",
  "class_details_stripe_bundle.js",
  "class_details_stripe_staging.js",
].forEach(function (file) {
  const src = fs.readFileSync(path.join(__dirname, file), "utf8");
  check(file + " posts resolved prevStudent", /prevStudent:\s*prevStudentValue/.test(src));
  check(file + " no longer posts raw prevStudent.value", !/prevStudent:\s*prevStudent\.value/.test(src));
});

[
  "dev/checkout_summer_bundle.js",
  "checkout_summer_bundle.js",
].forEach(function (file) {
  const src = fs.readFileSync(path.join(__dirname, file), "utf8");
  check(file + " summer Next still resolves prevStudent", src.indexOf("this._resolvePrevStudentValue()") >= 0);
  check(file + " summer empty form skips checkoutUrlForSummer", src.indexOf("Empty Create New Student must not hit checkoutUrlForSummer") >= 0);
});

if (fails.length) {
  console.error("\n" + fails.length + " failed");
  process.exit(1);
}
console.log("\nAll checks passed");
