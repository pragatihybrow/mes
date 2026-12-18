/* Admin-only initialization for the OEE operator selector. */
(function () {
    "use strict";
    // OEE_ADMIN_SHARED_OPERATOR_NAV_V3
    // This asset is loaded by base.html ONLY for admin sessions.
    // Reuse the same human-operator control as zone workstations.
    window.NMTG_OEE_ADMIN_ENTRY_V3 = true;
    // Repair a possible initialization race if this deferred asset loads
    // after the page's 100ms Zone-only operator initialization.
    window.setTimeout(function () {
        if (window.location.pathname.indexOf("/oee-machine/operator") !== 0) { return; }
        if (document.getElementById("machine-oee-operator-search-v130")) { return; }
        if (typeof window.machineOeeInitActualOperatorV1 === "function") {
            window.machineOeeInitActualOperatorV1();
        }
    }, 250);
})();
