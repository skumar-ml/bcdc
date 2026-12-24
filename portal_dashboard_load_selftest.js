/**
 * Local checks for dashboard GET sharing. Does not call production APIs.
 * Run: node portal_dashboard_load_selftest.js
 */
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const assert = require("assert");

function loadUtils(fetchImpl) {
    const sandbox = {
        window: {},
        console,
        bdcFetch: fetchImpl,
        fetch: fetchImpl,
    };
    sandbox.window = sandbox;
    vm.createContext(sandbox);
    vm.runInContext(fs.readFileSync(path.join(__dirname, "utils.js"), "utf8"), sandbox);
    sandbox.Utils = vm.runInContext("Utils", sandbox);
    return sandbox;
}

function jsonResponse(body, ok = true, status = 200) {
    const text = typeof body === "string" ? body : JSON.stringify(body);
    return {
        ok,
        status,
        text: async () => text,
        json: async () => JSON.parse(text),
    };
}

async function run() {
    let calls = 0;
    const sandbox = loadUtils(async (url) => {
        calls += 1;
        await new Promise((resolve) => setTimeout(resolve, 20));
        return jsonResponse({ url, n: calls });
    });

    const url = "https://api.bergendebate.com/member/getPortalDetail/abc";
    const [first, second] = await Promise.all([
        sandbox.Utils.sharedJsonGet(url),
        sandbox.window.bdcSharedJsonGet(url),
    ]);
    assert.strictEqual(calls, 1, "same URL must share one in-flight GET");
    assert.deepStrictEqual(first.data, second.data);

    const again = await sandbox.Utils.sharedJsonGet(url);
    assert.strictEqual(calls, 1, "resolved GET stays cached for this page load");
    assert.deepStrictEqual(again.data, first.data);

    let failCalls = 0;
    const failSandbox = loadUtils(async () => {
        failCalls += 1;
        throw new Error("network down");
    });
    await assert.rejects(() => failSandbox.Utils.sharedJsonGet(url));
    await assert.rejects(() => failSandbox.Utils.sharedJsonGet(url));
    assert.strictEqual(failCalls, 2, "failed GET must not stay cached");

    const emptySandbox = loadUtils(async () => jsonResponse("No data Found"));
    const empty = await emptySandbox.Utils.sharedJsonGet(url);
    assert.strictEqual(empty.ok, true);
    assert.strictEqual(empty.data, "No data Found");

    const portalSrc = fs.readFileSync(path.join(__dirname, "portal_new_ui.js"), "utf8");
    assert.ok(portalSrc.includes("bdcSharedJsonGet"), "portal joins the shared GET cache");
    assert.ok(portalSrc.includes("Promise.race"), "portal paints before millions/announcements finish");
    assert.ok(!portalSrc.includes("this.logPortalDetailDepositDates(apiData)"), "load path no longer dumps the full portal payload");
    assert.ok(!/setTimeout\(\(\) => \{\s*this\.spinner\.style\.display = "none";\s*\}, 500\);/.test(portalSrc), "spinner no longer waits an extra 500ms");

    const sidebarSrc = fs.readFileSync(path.join(__dirname, "sidebar.js"), "utf8");
    assert.ok(sidebarSrc.includes("bdcSharedJsonGet"), "sidebar joins the shared GET cache");

    const paymentSrc = fs.readFileSync(path.join(__dirname, "payment_history.js"), "utf8");
    assert.ok(paymentSrc.includes("bdcSharedJsonGet"), "payment history joins the shared GET cache");
    assert.ok(paymentSrc.includes("millionsPromise.then"), "payment history paints before millions finish");
    assert.ok(!/setTimeout\(\(\) => \{\s*if \(this\.spinner\) this\.spinner\.style\.display = "none";\s*\}, 500\);/.test(paymentSrc), "payment history spinner no longer waits an extra 500ms");

    const referralSrc = fs.readFileSync(path.join(__dirname, "referrals.js"), "utf8");
    assert.ok(referralSrc.includes("bdcSharedJsonGet"), "referral joins the shared GET cache");

    console.log("portal_dashboard_load_selftest: 10 checks passed");
}

run().catch((error) => {
    console.error(error);
    process.exit(1);
});
